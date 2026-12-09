import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import {
  db,
  initDatabase,
  logSecurityEvent,
  createDatabaseBackup,
  getBackupFilePath,
  getLoyaltyTier,
  LOYALTY_REWARD_CATALOG,
} from './src/server/db.ts';
import {
  CART_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  type AuthenticatedRequest,
  clearSessionCookie,
  decryptSensitive,
  encryptSensitive,
  ensureCsrfCookie,
  getClientIp,
  hashPassword,
  isSecureRequest,
  requireCsrf,
  sanitizePlainText,
  setSessionCookie,
  signSessionToken,
  validateImageMagicBytes,
  verifyPassword,
  verifySessionToken,
} from './src/server/security.ts';
import { calculateShippingQuotes, lookupCepAddress, normalizeCep } from './src/server/shipping.ts';
import {
  createGatewayPayment,
  finalizeOrderPayment,
  isMercadoPagoConfigured,
  processOrderRefund,
  signWebhookPayload,
  verifyMercadoPagoWebhookSignature,
} from './src/server/payments.ts';
import { askNeuroticAssistant } from './src/server/ai.ts';

initDatabase();

const app = express();
const PORT = Number(process.env.PORT || 3000);
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);
app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));

// Attach authenticated user if session cookie is valid
app.use((req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  const payload = verifySessionToken(token);
  if (payload) {
    const user = db
      .prepare(`SELECT id, email, name, role, loyalty_points, lifetime_points FROM users WHERE id = ?`)
      .get(payload.uid) as AuthenticatedRequest['authUser'] | undefined;
    if (user) {
      req.authUser = user;
    }
  }
  next();
});

const apiLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 400,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Muitas requisições. Aguarde alguns instantes.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Muitas tentativas de autenticação. Tente novamente em 15 minutos.' },
});

const aiLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Limite de mensagens ao assistente atingido. Aguarde alguns minutos.' },
});

app.use('/api', apiLimiter);
app.use('/api', (req, res, next) => {
  ensureCsrfCookie(req, res);
  next();
});
app.use(requireCsrf);

// Static uploads serving with nosniff
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  })
);

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Autenticação necessária.' });
    return;
  }
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Autenticação necessária.' });
    return;
  }
  if (req.authUser.role !== 'admin') {
    logSecurityEvent('UNAUTHORIZED_ADMIN_ACCESS', req.authUser.id, getClientIp(req), req.headers['user-agent'] || '', {
      path: req.path,
    });
    res.status(403).json({ error: 'Acesso restrito a administradores.' });
    return;
  }
  next();
}

// Helper: hydrate products with images, variants, and real approved review ratings
function getHydratedProducts(filters?: {
  category?: string;
  search?: string;
  size?: string;
  color?: string;
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  filterTag?: string;
  includeInactive?: boolean;
}) {
  const rows = db
    .prepare(
      `SELECT * FROM products ${filters?.includeInactive ? '' : 'WHERE active = 1'} ORDER BY is_featured DESC, id DESC`
    )
    .all() as Array<{
    id: number;
    sku: string;
    name: string;
    slug: string;
    description: string;
    category_slug: string;
    price_cents: number;
    promo_price_cents: number | null;
    bundle_qty: number | null;
    bundle_price_cents: number | null;
    is_new_release: number;
    is_best_seller: number;
    is_exclusive: number;
    is_featured: number;
    active: number;
    weight_grams: number;
    created_at: string;
  }>;

  const images = db.prepare(`SELECT * FROM product_images ORDER BY sort_order ASC, id ASC`).all() as Array<{
    id: number;
    product_id: number;
    url: string;
    alt: string;
    sort_order: number;
  }>;

  const variants = db.prepare(`SELECT * FROM product_variants ORDER BY id ASC`).all() as Array<{
    id: number;
    product_id: number;
    size: string;
    color: string;
    color_hex: string;
    stock: number;
    sku_variant: string;
  }>;

  const reviewStats = db
    .prepare(
      `SELECT product_id, COUNT(*) as count, AVG(rating) as avg_rating
       FROM reviews WHERE status = 'approved' GROUP BY product_id`
    )
    .all() as Array<{ product_id: number; count: number; avg_rating: number }>;

  let hydrated = rows.map((p) => {
    const pImages = images.filter((i) => i.product_id === p.id);
    const pVars = variants.filter((v) => v.product_id === p.id);
    const totalStock = pVars.reduce((acc, v) => acc + v.stock, 0);
    const stats = reviewStats.find((s) => s.product_id === p.id);
    return {
      ...p,
      is_new_release: Boolean(p.is_new_release),
      is_best_seller: Boolean(p.is_best_seller),
      is_exclusive: Boolean(p.is_exclusive),
      is_featured: Boolean(p.is_featured),
      active: Boolean(p.active),
      images: pImages,
      variants: pVars,
      total_stock: totalStock,
      review_count: stats?.count || 0,
      avg_rating: stats ? Number(stats.avg_rating.toFixed(1)) : 0,
    };
  });

  if (filters) {
    if (filters.category && filters.category !== 'todos') {
      hydrated = hydrated.filter((p) => p.category_slug === filters.category);
    }
    if (filters.filterTag === 'lancamentos') {
      hydrated = hydrated.filter((p) => p.is_new_release);
    } else if (filters.filterTag === 'mais-vendidos') {
      hydrated = hydrated.filter((p) => p.is_best_seller);
    } else if (filters.filterTag === 'exclusiva') {
      hydrated = hydrated.filter((p) => p.is_exclusive || p.category_slug === 'colecao-exclusiva');
    } else if (filters.filterTag === 'promocoes') {
      hydrated = hydrated.filter((p) => p.promo_price_cents !== null);
    }
    if (filters.search) {
      const q = filters.search.toLowerCase().trim();
      hydrated = hydrated.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.category_slug.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q)
      );
    }
    if (filters.size) {
      hydrated = hydrated.filter((p) => p.variants.some((v) => v.size === filters.size && v.stock > 0));
    }
    if (filters.color) {
      const c = filters.color.toLowerCase();
      hydrated = hydrated.filter((p) => p.variants.some((v) => v.color.toLowerCase().includes(c) && v.stock > 0));
    }
    if (typeof filters.minPrice === 'number') {
      hydrated = hydrated.filter((p) => (p.promo_price_cents ?? p.price_cents) >= filters.minPrice!);
    }
    if (typeof filters.maxPrice === 'number') {
      hydrated = hydrated.filter((p) => (p.promo_price_cents ?? p.price_cents) <= filters.maxPrice!);
    }
    if (filters.inStock) {
      hydrated = hydrated.filter((p) => p.total_stock > 0);
    }
  }

  return hydrated;
}

// Persistent Cart Helper (uses HttpOnly cookie + linked user_id)
function getOrCreateCart(req: AuthenticatedRequest, res: Response): { id: number; cart_token: string; coupon_code: string | null } {
  const headerCartToken = typeof req.headers['x-cart-token'] === 'string' ? req.headers['x-cart-token'].trim() : '';
  let cartToken = req.cookies?.[CART_COOKIE_NAME] || (headerCartToken.length >= 16 ? headerCartToken : '');
  let cart = cartToken
    ? (db.prepare(`SELECT * FROM carts WHERE cart_token = ?`).get(cartToken) as
        | { id: number; cart_token: string; user_id: number | null; coupon_code: string | null }
        | undefined)
    : undefined;

  if (!cart && req.authUser) {
    cart = db
      .prepare(`SELECT * FROM carts WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1`)
      .get(req.authUser.id) as
      | { id: number; cart_token: string; user_id: number | null; coupon_code: string | null }
      | undefined;
    if (cart) {
      cartToken = cart.cart_token;
    }
  }

  if (!cart) {
    cartToken = crypto.randomUUID();
    const info = db
      .prepare(`INSERT INTO carts (cart_token, user_id) VALUES (?, ?)`)
      .run(cartToken, req.authUser?.id || null);
    cart = {
      id: Number(info.lastInsertRowid),
      cart_token: cartToken,
      user_id: req.authUser?.id || null,
      coupon_code: null,
    };
  } else if (req.authUser && !cart.user_id) {
    db.prepare(`UPDATE carts SET user_id = ?, updated_at = datetime('now') WHERE id = ?`).run(
      req.authUser.id,
      cart.id
    );
  }

  const secure = isSecureRequest(req);
  res.cookie(CART_COOKIE_NAME, cart.cart_token, {
    httpOnly: true,
    sameSite: secure ? 'none' : 'lax',
    secure,
    maxAge: 1000 * 60 * 60 * 24 * 30,
    path: '/',
  });

  return cart;
}

function evaluateCouponForCart(code: string, subtotalCents: number, userId?: number): {
  valid: boolean;
  reason?: string;
  discount_cents: number;
  free_shipping: boolean;
  coupon?: {
    id: number;
    code: string;
    type: 'percent' | 'fixed' | 'free_shipping';
    value: number;
    description: string;
  };
} {
  const normalized = code.trim().toUpperCase();
  const coupon = db.prepare(`SELECT * FROM coupons WHERE code = ? AND active = 1`).get(normalized) as
    | {
        id: number;
        code: string;
        type: 'percent' | 'fixed' | 'free_shipping';
        value: number;
        min_order_cents: number;
        max_uses: number | null;
        uses_count: number;
        owner_user_id: number | null;
        description: string;
        expires_at: string | null;
      }
    | undefined;

  if (!coupon) {
    return { valid: false, reason: 'Cupom não encontrado ou inativo.', discount_cents: 0, free_shipping: false };
  }
  if (coupon.expires_at && new Date(coupon.expires_at).getTime() < Date.now()) {
    return { valid: false, reason: 'Este cupom expirou.', discount_cents: 0, free_shipping: false };
  }
  if (coupon.max_uses !== null && coupon.uses_count >= coupon.max_uses) {
    return { valid: false, reason: 'Este cupom atingiu o limite máximo de utilizações.', discount_cents: 0, free_shipping: false };
  }
  if (coupon.owner_user_id !== null && coupon.owner_user_id !== userId) {
    return {
      valid: false,
      reason: 'Este cupom de fidelidade é pessoal e intransferível para outra conta.',
      discount_cents: 0,
      free_shipping: false,
    };
  }
  if (subtotalCents < coupon.min_order_cents) {
    return {
      valid: false,
      reason: `Pedido mínimo de R$ ${(coupon.min_order_cents / 100).toFixed(2).replace('.', ',')} para usar este cupom.`,
      discount_cents: 0,
      free_shipping: false,
    };
  }

  let discountCents = 0;
  let freeShipping = false;
  if (coupon.type === 'percent') {
    discountCents = Math.round((subtotalCents * coupon.value) / 100);
  } else if (coupon.type === 'fixed') {
    discountCents = Math.min(subtotalCents, coupon.value);
  } else if (coupon.type === 'free_shipping') {
    freeShipping = true;
  }

  return {
    valid: true,
    discount_cents: discountCents,
    free_shipping: freeShipping,
    coupon: {
      id: coupon.id,
      code: coupon.code,
      type: coupon.type,
      value: coupon.value,
      description: coupon.description,
    },
  };
}

interface HydratedOrderItemRow {
  id: number;
  quantity: number;
  product_id: number;
  variant_id: number;
  name: string;
  slug: string;
  sku: string;
  price_cents: number;
  promo_price_cents: number | null;
  bundle_qty: number | null;
  bundle_price_cents: number | null;
  weight_grams: number;
  size: string;
  color: string;
  color_hex: string;
  stock: number;
  image_url: string | null;
}

function computeHydratedOrderSummary(
  items: HydratedOrderItemRow[],
  couponCode: string | null,
  user?: AuthenticatedRequest['authUser']
) {
  const subtotalCents = items.reduce(
    (sum, item) => sum + (item.promo_price_cents ?? item.price_cents) * item.quantity,
    0
  );
  const totalWeightGrams = items.reduce((sum, item) => sum + item.weight_grams * item.quantity, 0);
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);

  // Compute automatic multi-buy bundle discounts (e.g., 2 por R$ 100,00 across any model/color/size/unit price in the promo)
  const bundleGroups = new Map<
    string,
    { unitPrices: number[]; bundleQty: number; bundlePrice: number }
  >();
  for (const item of items) {
    if (!item.bundle_qty || item.bundle_qty <= 1 || !item.bundle_price_cents) continue;
    const unitPrice = item.promo_price_cents ?? item.price_cents;
    const key = `${item.bundle_qty}:${item.bundle_price_cents}`;
    let group = bundleGroups.get(key);
    if (!group) {
      group = {
        unitPrices: [],
        bundleQty: item.bundle_qty,
        bundlePrice: item.bundle_price_cents,
      };
      bundleGroups.set(key, group);
    }
    for (let i = 0; i < item.quantity; i += 1) {
      group.unitPrices.push(unitPrice);
    }
  }

  let bundleDiscountCents = 0;
  for (const entry of bundleGroups.values()) {
    if (entry.unitPrices.length >= entry.bundleQty) {
      entry.unitPrices.sort((a, b) => b - a);
      const bundles = Math.floor(entry.unitPrices.length / entry.bundleQty);
      for (let b = 0; b < bundles; b += 1) {
        let regularBundleTotal = 0;
        for (let k = 0; k < entry.bundleQty; k += 1) {
          regularBundleTotal += entry.unitPrices[b * entry.bundleQty + k];
        }
        if (regularBundleTotal > entry.bundlePrice) {
          bundleDiscountCents += regularBundleTotal - entry.bundlePrice;
        }
      }
    }
  }

  const subtotalAfterBundle = Math.max(0, subtotalCents - bundleDiscountCents);

  let couponEvaluation: ReturnType<typeof evaluateCouponForCart> | null = null;
  if (couponCode && items.length > 0) {
    couponEvaluation = evaluateCouponForCart(couponCode, subtotalAfterBundle, user?.id);
  }

  const couponDiscountCents = couponEvaluation?.valid ? couponEvaluation.discount_cents : 0;
  const totalDiscountCents = bundleDiscountCents + couponDiscountCents;

  const tier = user ? getLoyaltyTier(user.lifetime_points) : null;
  const freeShippingByTier =
    tier?.name === 'Monolith' || (tier?.name === 'Obsidian' && subtotalAfterBundle >= 29900);

  return {
    items,
    total_quantity: totalQuantity,
    subtotal_cents: subtotalCents,
    total_weight_grams: totalWeightGrams,
    bundle_discount_cents: bundleDiscountCents,
    coupon_discount_cents: couponDiscountCents,
    discount_cents: totalDiscountCents,
    free_shipping_eligible: Boolean(couponEvaluation?.valid && couponEvaluation.free_shipping) || freeShippingByTier,
    coupon: couponEvaluation?.valid ? couponEvaluation.coupon : null,
    coupon_error: couponCode && couponEvaluation && !couponEvaluation.valid ? couponEvaluation.reason : null,
  };
}

function hydrateCartPayload(cartId: number, couponCode: string | null, user?: AuthenticatedRequest['authUser']) {
  const items = db
    .prepare(
      `SELECT ci.id, ci.quantity, ci.product_id, ci.variant_id,
              p.name, p.slug, p.sku, p.price_cents, p.promo_price_cents, p.bundle_qty, p.bundle_price_cents, p.weight_grams,
              pv.size, pv.color, pv.color_hex, pv.stock,
              (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC, id ASC LIMIT 1) AS image_url
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       JOIN product_variants pv ON pv.id = ci.variant_id
       WHERE ci.cart_id = ? AND p.active = 1`
    )
    .all(cartId) as HydratedOrderItemRow[];

  return computeHydratedOrderSummary(items, couponCode, user);
}

function hydrateDirectItemsPayload(
  directItems: Array<{ product_id: number; variant_id: number; quantity: number }>,
  couponCode: string | null,
  user?: AuthenticatedRequest['authUser']
) {
  const items: HydratedOrderItemRow[] = [];
  const stmt = db.prepare(
    `SELECT p.id AS product_id, pv.id AS variant_id,
            p.name, p.slug, p.sku, p.price_cents, p.promo_price_cents, p.bundle_qty, p.bundle_price_cents, p.weight_grams,
            pv.size, pv.color, pv.color_hex, pv.stock,
            (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC, id ASC LIMIT 1) AS image_url
     FROM product_variants pv
     JOIN products p ON p.id = pv.product_id
     WHERE pv.id = ? AND p.id = ? AND p.active = 1`
  );

  directItems.forEach((entry, idx) => {
    const row = stmt.get(entry.variant_id, entry.product_id) as Omit<HydratedOrderItemRow, 'id' | 'quantity'> | undefined;
    if (!row) {
      throw new Error('Peça ou variação selecionada não está disponível.');
    }
    if (entry.quantity > row.stock) {
      throw new Error(`Estoque insuficiente para ${row.name} (${row.size}). Disponível: ${row.stock}.`);
    }
    items.push({
      ...row,
      id: -(idx + 1),
      quantity: entry.quantity,
    });
  });

  return computeHydratedOrderSummary(items, couponCode, user);
}

// ============================================================================
// SEO ROUTES (robots.txt + dynamic sitemap.xml)
// ============================================================================
app.get('/robots.txt', (req, res) => {
  const baseUrl = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
    ? process.env.APP_URL.replace(/\/$/, '')
    : `${req.protocol}://${req.get('host')}`;
  res.type('text/plain').send(
    `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nDisallow: /checkout\n\nSitemap: ${baseUrl}/sitemap.xml\n`
  );
});

app.get('/sitemap.xml', (req, res) => {
  const baseUrl = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
    ? process.env.APP_URL.replace(/\/$/, '')
    : `${req.protocol}://${req.get('host')}`;
  const products = db.prepare(`SELECT slug, updated_at FROM products WHERE active = 1`).all() as Array<{
    slug: string;
    updated_at: string;
  }>;
  const urls = [
    `<url><loc>${baseUrl}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`,
    ...products.map(
      (p) =>
        `<url><loc>${baseUrl}/?produto=${encodeURIComponent(p.slug)}</loc><lastmod>${p.updated_at.slice(
          0,
          10
        )}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`
    ),
  ].join('');
  res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`
  );
});

// ============================================================================
// PUBLIC BOOTSTRAP, STORE SETTINGS, CATALOG & REVIEWS
// ============================================================================
app.get('/api/bootstrap', (req: AuthenticatedRequest, res) => {
  const settingsRows = db.prepare(`SELECT key, value FROM store_settings`).all() as Array<{ key: string; value: string }>;
  const settings = Object.fromEntries(settingsRows.map((r) => [r.key, r.value]));
  const categories = db.prepare(`SELECT * FROM categories ORDER BY sort_order ASC`).all();
  const cart = getOrCreateCart(req, res);
  const cartData = hydrateCartPayload(cart.id, cart.coupon_code, req.authUser);

  let favorites: number[] = [];
  let userProfile = null;
  if (req.authUser) {
    const favRows = db.prepare(`SELECT product_id FROM favorites WHERE user_id = ?`).all(req.authUser.id) as Array<{
      product_id: number;
    }>;
    favorites = favRows.map((f) => f.product_id);
    const tier = getLoyaltyTier(req.authUser.lifetime_points);
    userProfile = { ...req.authUser, tier };
  }

  const csrfToken = ensureCsrfCookie(req, res);

  const rawCountryHeader =
    req.headers['cf-ipcountry'] ||
    req.headers['x-vercel-ip-country'] ||
    req.headers['x-appengine-country'] ||
    req.headers['cloudfront-viewer-country'] ||
    req.headers['fly-client-country'] ||
    req.headers['x-country-code'] ||
    '';
  const countryCode =
    typeof rawCountryHeader === 'string' && /^[A-Za-z]{2}$/.test(rawCountryHeader.trim())
      ? rawCountryHeader.trim().toUpperCase()
      : null;

  const countryLocaleMap: Record<string, string> = {
    BR: 'pt', PT: 'pt', AO: 'pt', MZ: 'pt', CV: 'pt',
    US: 'en', GB: 'en', CA: 'en', AU: 'en', NZ: 'en', IE: 'en',
    RU: 'ru', BY: 'ru', KZ: 'ru', KG: 'ru',
    FR: 'fr', LU: 'fr', BE: 'fr', MC: 'fr',
    ES: 'es', MX: 'es', AR: 'es', CO: 'es', CL: 'es', UY: 'es',
    DE: 'de', AT: 'de', CH: 'de',
    IT: 'it',
  };
  let detectedLocale = (countryCode && countryLocaleMap[countryCode]) || '';
  if (!detectedLocale) {
    const acceptLang = String(req.headers['accept-language'] || '').toLowerCase();
    if (acceptLang.startsWith('ru')) detectedLocale = 'ru';
    else if (acceptLang.startsWith('fr')) detectedLocale = 'fr';
    else if (acceptLang.startsWith('de')) detectedLocale = 'de';
    else if (acceptLang.startsWith('es')) detectedLocale = 'es';
    else if (acceptLang.startsWith('it')) detectedLocale = 'it';
    else if (acceptLang.startsWith('en')) detectedLocale = 'en';
    else detectedLocale = 'pt';
  }

  res.json({
    csrf_token: csrfToken,
    cart_token: cart.cart_token,
    settings,
    categories,
    user: userProfile,
    favorites,
    cart: cartData,
    geo: {
      country_code: countryCode,
      detected_locale: detectedLocale,
    },
    integrations: {
      mercado_pago_live: isMercadoPagoConfigured(),
      melhor_envio_live: Boolean(process.env.MELHOR_ENVIO_TOKEN?.trim()),
      gemini_configured: Boolean(process.env.GEMINI_API_KEY?.trim() && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      ga4_id: process.env.GA4_MEASUREMENT_ID || '',
      gtm_id: process.env.GTM_CONTAINER_ID || '',
      meta_pixel_id: process.env.META_PIXEL_ID || '',
    },
  });
});

app.get('/api/products', (req, res) => {
  const q = req.query;
  const products = getHydratedProducts({
    category: typeof q.category === 'string' ? q.category : undefined,
    search: typeof q.search === 'string' ? q.search : undefined,
    size: typeof q.size === 'string' ? q.size : undefined,
    color: typeof q.color === 'string' ? q.color : undefined,
    minPrice: typeof q.minPrice === 'string' && q.minPrice ? Number(q.minPrice) : undefined,
    maxPrice: typeof q.maxPrice === 'string' && q.maxPrice ? Number(q.maxPrice) : undefined,
    inStock: q.inStock === 'true',
    filterTag: typeof q.filter === 'string' ? q.filter : undefined,
  });
  res.json({ products });
});

app.get('/api/products/:slug', (req, res) => {
  const all = getHydratedProducts();
  const product = all.find((p) => p.slug === req.params.slug || String(p.id) === req.params.slug);
  if (!product) {
    res.status(404).json({ error: 'Produto não encontrado.' });
    return;
  }
  const reviews = db
    .prepare(
      `SELECT r.id, r.rating, r.comment, r.photo_url, r.verified_purchase, r.created_at, u.name AS author_name
       FROM reviews r
       JOIN users u ON u.id = r.user_id
       WHERE r.product_id = ? AND r.status = 'approved'
       ORDER BY r.id DESC`
    )
    .all(product.id);
  const related = all.filter((p) => p.id !== product.id && p.category_slug === product.category_slug).slice(0, 4);
  res.json({ product, reviews, related });
});

app.get('/api/reviews/highlights', (_req, res) => {
  const reviews = db
    .prepare(
      `SELECT r.id, r.rating, r.comment, r.photo_url, r.verified_purchase, r.created_at,
              u.name AS author_name, p.name AS product_name, p.slug AS product_slug
       FROM reviews r
       JOIN users u ON u.id = r.user_id
       JOIN products p ON p.id = r.product_id
       WHERE r.status = 'approved' AND r.verified_purchase = 1
       ORDER BY r.id DESC LIMIT 6`
    )
    .all();
  res.json({ reviews });
});

// ============================================================================
// AUTHENTICATION & LGPD ACCOUNT MANAGEMENT
// ============================================================================
const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email().max(160),
  password: z.string().min(8).max(128),
  phone: z.string().max(30).optional(),
  lgpd_consent: z.literal(true),
});

app.post('/api/auth/register', authLimiter, async (req: AuthenticatedRequest, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Verifique os dados informados. Senha mínima de 8 caracteres e aceite LGPD obrigatório.' });
    return;
  }
  const email = parsed.data.email.toLowerCase().trim();
  const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
  if (existing) {
    res.status(409).json({ error: 'Já existe uma conta cadastrada com este e-mail.' });
    return;
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const name = sanitizePlainText(parsed.data.name, 100);
  const phone = sanitizePlainText(parsed.data.phone || '', 30);

  // Award 50 welcome points on registration in NEURÓTIC Black Club
  const info = db
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, phone, loyalty_points, lifetime_points, lgpd_consent_at)
       VALUES (?, ?, ?, 'customer', ?, 50, 50, datetime('now'))`
    )
    .run(name, email, passwordHash, phone);
  const userId = Number(info.lastInsertRowid);

  db.prepare(`INSERT INTO loyalty_ledger (user_id, points_delta, reason) VALUES (?, 50, 'Bônus de boas-vindas NEURÓTIC Black Club')`).run(
    userId
  );

  // Bind guest cart to new user if present
  const cartToken = req.cookies?.[CART_COOKIE_NAME];
  if (cartToken) {
    db.prepare(`UPDATE carts SET user_id = ? WHERE cart_token = ? AND user_id IS NULL`).run(userId, cartToken);
  }

  const token = signSessionToken({ uid: userId, role: 'customer' });
  setSessionCookie(req, res, token);
  logSecurityEvent('USER_REGISTERED', userId, getClientIp(req), req.headers['user-agent'] || '');

  res.status(201).json({
    user: {
      id: userId,
      name,
      email,
      role: 'customer',
      loyalty_points: 50,
      lifetime_points: 50,
      tier: getLoyaltyTier(50),
    },
  });
});

app.post('/api/auth/login', authLimiter, async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    email: z.string().email(),
    password: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'E-mail e senha são obrigatórios.' });
    return;
  }

  const email = parsed.data.email.toLowerCase().trim();
  const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email) as
    | {
        id: number;
        name: string;
        email: string;
        password_hash: string;
        role: 'customer' | 'admin';
        loyalty_points: number;
        lifetime_points: number;
        failed_login_attempts: number;
        locked_until: number | null;
      }
    | undefined;

  const ip = getClientIp(req);
  const ua = req.headers['user-agent'] || '';

  if (!user) {
    logSecurityEvent('LOGIN_FAILED_UNKNOWN_EMAIL', null, ip, ua, { email });
    res.status(401).json({ error: 'Credenciais inválidas.' });
    return;
  }

  if (user.locked_until && user.locked_until > Date.now()) {
    const minsLeft = Math.ceil((user.locked_until - Date.now()) / 60000);
    logSecurityEvent('LOGIN_BLOCKED_LOCKED', user.id, ip, ua);
    res.status(429).json({
      error: `Conta temporariamente bloqueada por segurança após tentativas inválidas. Tente novamente em ${minsLeft} min.`,
    });
    return;
  }

  const ok = await verifyPassword(parsed.data.password, user.password_hash);
  if (!ok) {
    const attempts = user.failed_login_attempts + 1;
    const lockUntil = attempts >= 5 ? Date.now() + 15 * 60 * 1000 : null;
    db.prepare(`UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?`).run(
      attempts,
      lockUntil,
      user.id
    );
    logSecurityEvent('LOGIN_FAILED_PASSWORD', user.id, ip, ua, { attempts });
    res.status(401).json({ error: 'Credenciais inválidas.' });
    return;
  }

  db.prepare(`UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?`).run(user.id);

  // Merge guest cart into authenticated user if needed
  const cartToken = req.cookies?.[CART_COOKIE_NAME];
  if (cartToken) {
    db.prepare(`UPDATE carts SET user_id = ? WHERE cart_token = ? AND user_id IS NULL`).run(user.id, cartToken);
  }

  const token = signSessionToken({ uid: user.id, role: user.role });
  setSessionCookie(req, res, token);
  logSecurityEvent('LOGIN_SUCCESS', user.id, ip, ua, { role: user.role });

  res.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      loyalty_points: user.loyalty_points,
      lifetime_points: user.lifetime_points,
      tier: getLoyaltyTier(user.lifetime_points),
    },
  });
});

app.post('/api/auth/logout', (req: AuthenticatedRequest, res) => {
  if (req.authUser) {
    logSecurityEvent('LOGOUT', req.authUser.id, getClientIp(req), req.headers['user-agent'] || '');
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.post('/api/auth/forgot-password', authLimiter, (req, res) => {
  const schema = z.object({ email: z.string().email() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Informe um e-mail válido.' });
    return;
  }
  const email = parsed.data.email.toLowerCase().trim();
  const user = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email) as { id: number } | undefined;

  let devPreviewToken: string | undefined;
  if (user) {
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = Date.now() + 30 * 60 * 1000;
    db.prepare(`INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)`).run(
      user.id,
      tokenHash,
      expiresAt
    );
    logSecurityEvent('PASSWORD_RESET_REQUESTED', user.id, getClientIp(req), req.headers['user-agent'] || '');
    // In local dev/test environment without SMTP provider, expose preview reset token transparently
    if (!process.env.SMTP_HOST) {
      devPreviewToken = rawToken;
    }
  }

  res.json({
    message:
      'Se o e-mail estiver cadastrado, um código seguro de recuperação com validade de 30 minutos foi gerado.',
    sandbox_reset_token: devPreviewToken,
  });
});

app.post('/api/auth/reset-password', authLimiter, async (req, res) => {
  const schema = z.object({
    token: z.string().min(16),
    new_password: z.string().min(8).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Token ou nova senha inválidos (mínimo 8 caracteres).' });
    return;
  }

  const tokenHash = crypto.createHash('sha256').update(parsed.data.token.trim()).digest('hex');
  const resetRow = db
    .prepare(`SELECT * FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?`)
    .get(tokenHash, Date.now()) as { id: number; user_id: number } | undefined;

  if (!resetRow) {
    res.status(400).json({ error: 'Token inválido ou expirado.' });
    return;
  }

  const hash = await hashPassword(parsed.data.new_password);
  db.transaction(() => {
    db.prepare(`UPDATE users SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL WHERE id = ?`).run(
      hash,
      resetRow.user_id
    );
    db.prepare(`UPDATE password_resets SET used_at = ? WHERE id = ?`).run(Date.now(), resetRow.id);
  })();

  logSecurityEvent('PASSWORD_RESET_COMPLETED', resetRow.user_id, getClientIp(req), req.headers['user-agent'] || '');
  res.json({ message: 'Senha redefinida com sucesso. Você já pode acessar sua conta.' });
});

// ============================================================================
// PERSISTENT CART & COUPONS
// ============================================================================
app.get('/api/cart', (req: AuthenticatedRequest, res) => {
  const cart = getOrCreateCart(req, res);
  res.json({ cart: hydrateCartPayload(cart.id, cart.coupon_code, req.authUser) });
});

app.post('/api/cart/items', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    product_id: z.number().int().positive(),
    variant_id: z.number().int().positive(),
    quantity: z.number().int().min(1).max(20).default(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados do produto inválidos.' });
    return;
  }

  const variant = db
    .prepare(
      `SELECT pv.*, p.active FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       WHERE pv.id = ? AND pv.product_id = ?`
    )
    .get(parsed.data.variant_id, parsed.data.product_id) as { id: number; stock: number; active: number } | undefined;

  if (!variant || !variant.active) {
    res.status(404).json({ error: 'Variação indisponível.' });
    return;
  }

  const cart = getOrCreateCart(req, res);
  const existing = db
    .prepare(`SELECT id, quantity FROM cart_items WHERE cart_id = ? AND variant_id = ?`)
    .get(cart.id, variant.id) as { id: number; quantity: number } | undefined;

  const targetQty = (existing?.quantity || 0) + parsed.data.quantity;
  if (targetQty > variant.stock) {
    res.status(400).json({ error: `Estoque insuficiente. Disponível: ${variant.stock} unidade(s).` });
    return;
  }

  if (existing) {
    db.prepare(`UPDATE cart_items SET quantity = ? WHERE id = ?`).run(targetQty, existing.id);
  } else {
    db.prepare(`INSERT INTO cart_items (cart_id, product_id, variant_id, quantity) VALUES (?, ?, ?, ?)`).run(
      cart.id,
      parsed.data.product_id,
      variant.id,
      parsed.data.quantity
    );
  }
  db.prepare(`UPDATE carts SET updated_at = datetime('now') WHERE id = ?`).run(cart.id);

  res.json({ cart: hydrateCartPayload(cart.id, cart.coupon_code, req.authUser) });
});

app.patch('/api/cart/items/:id', (req: AuthenticatedRequest, res) => {
  const itemId = Number(req.params.id);
  const schema = z.object({ quantity: z.number().int().min(0).max(50) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Quantidade inválida.' });
    return;
  }

  const cart = getOrCreateCart(req, res);
  const item = db
    .prepare(
      `SELECT ci.id, pv.stock FROM cart_items ci
       JOIN product_variants pv ON pv.id = ci.variant_id
       WHERE ci.id = ? AND ci.cart_id = ?`
    )
    .get(itemId, cart.id) as { id: number; stock: number } | undefined;

  if (!item) {
    res.status(404).json({ error: 'Item não encontrado no carrinho.' });
    return;
  }

  if (parsed.data.quantity === 0) {
    db.prepare(`DELETE FROM cart_items WHERE id = ?`).run(item.id);
  } else {
    if (parsed.data.quantity > item.stock) {
      res.status(400).json({ error: `Máximo disponível em estoque: ${item.stock}.` });
      return;
    }
    db.prepare(`UPDATE cart_items SET quantity = ? WHERE id = ?`).run(parsed.data.quantity, item.id);
  }
  db.prepare(`UPDATE carts SET updated_at = datetime('now') WHERE id = ?`).run(cart.id);

  res.json({ cart: hydrateCartPayload(cart.id, cart.coupon_code, req.authUser) });
});

app.delete('/api/cart/items/:id', (req: AuthenticatedRequest, res) => {
  const cart = getOrCreateCart(req, res);
  db.prepare(`DELETE FROM cart_items WHERE id = ? AND cart_id = ?`).run(Number(req.params.id), cart.id);
  db.prepare(`UPDATE carts SET updated_at = datetime('now') WHERE id = ?`).run(cart.id);
  res.json({ cart: hydrateCartPayload(cart.id, cart.coupon_code, req.authUser) });
});

app.post('/api/cart/coupon', (req: AuthenticatedRequest, res) => {
  const schema = z.object({ code: z.string().max(40).nullable() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Código de cupom inválido.' });
    return;
  }

  const cart = getOrCreateCart(req, res);
  if (!parsed.data.code) {
    db.prepare(`UPDATE carts SET coupon_code = NULL WHERE id = ?`).run(cart.id);
    res.json({ cart: hydrateCartPayload(cart.id, null, req.authUser) });
    return;
  }

  const current = hydrateCartPayload(cart.id, null, req.authUser);
  const netSubtotal = Math.max(0, current.subtotal_cents - current.bundle_discount_cents);
  const evalRes = evaluateCouponForCart(parsed.data.code, netSubtotal, req.authUser?.id);
  if (!evalRes.valid) {
    res.status(400).json({ error: evalRes.reason || 'Cupom inválido.' });
    return;
  }

  const codeUpper = parsed.data.code.trim().toUpperCase();
  db.prepare(`UPDATE carts SET coupon_code = ?, updated_at = datetime('now') WHERE id = ?`).run(codeUpper, cart.id);
  res.json({ cart: hydrateCartPayload(cart.id, codeUpper, req.authUser) });
});

// ============================================================================
// SHIPPING & CEP LOOKUP
// ============================================================================
app.get('/api/shipping/cep/:cep', async (req, res) => {
  const address = await lookupCepAddress(req.params.cep);
  if (!address) {
    res.status(400).json({ error: 'CEP inválido. Informe 8 dígitos.' });
    return;
  }
  res.json({ address });
});

const directItemSchema = z.object({
  product_id: z.number().int().positive(),
  variant_id: z.number().int().positive(),
  quantity: z.number().int().min(1).max(20),
});

app.post('/api/shipping/calculate', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    cep: z.string().min(8).max(12),
    weight_grams: z.number().int().positive().optional(),
    direct_items: z.array(directItemSchema).min(1).max(10).optional(),
    coupon_code: z.string().max(40).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'CEP inválido.' });
    return;
  }

  let orderSummary;
  if (parsed.data.direct_items && parsed.data.direct_items.length > 0) {
    try {
      orderSummary = hydrateDirectItemsPayload(
        parsed.data.direct_items,
        parsed.data.coupon_code || null,
        req.authUser
      );
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Item indisponível.' });
      return;
    }
  } else {
    const cart = getOrCreateCart(req, res);
    orderSummary = hydrateCartPayload(cart.id, cart.coupon_code, req.authUser);
  }

  try {
    const result = await calculateShippingQuotes({
      cep: parsed.data.cep,
      weightGrams: parsed.data.weight_grams || Math.max(400, orderSummary.total_weight_grams),
      subtotalCents: orderSummary.subtotal_cents,
      freeShippingByLoyaltyOrCoupon: orderSummary.free_shipping_eligible,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao calcular frete.' });
  }
});

app.post('/api/checkout/direct-preview', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    direct_items: z.array(directItemSchema).min(1).max(10),
    coupon_code: z.string().max(40).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados da compra direta inválidos.' });
    return;
  }
  try {
    const summary = hydrateDirectItemsPayload(
      parsed.data.direct_items,
      parsed.data.coupon_code || null,
      req.authUser
    );
    res.json({ cart: summary });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Peça indisponível.' });
  }
});

// ============================================================================
// CHECKOUT, MERCADO PAGO PAYMENTS & AUTHENTICATED WEBHOOKS
// ============================================================================
const checkoutSchema = z.object({
  customer_name: z.string().min(2).max(120),
  customer_email: z.string().email().max(160),
  customer_phone: z.string().min(8).max(30),
  shipping_cep: z.string().min(8).max(12),
  shipping_address: z.object({
    street: z.string().min(2).max(150),
    number: z.string().min(1).max(30),
    complement: z.string().max(80).optional(),
    neighborhood: z.string().min(2).max(100),
    city: z.string().min(2).max(100),
    state: z.string().min(2).max(4),
  }),
  shipping_quote_id: z.string().min(2).max(60),
  payment_method: z.enum(['pix', 'credit_card', 'debit_card']),
  installments: z.number().int().min(1).max(6).default(1),
  // Optional direct purchase items (bypasses cart completely)
  direct_items: z.array(directItemSchema).min(1).max(10).optional(),
  coupon_code: z.string().max(40).nullable().optional(),
  // Strictly tokenized card metadata — NEVER accepts raw card number or CVV
  card_token: z.string().max(120).optional(),
  card_brand: z.string().max(30).optional(),
  card_last4: z.string().regex(/^\d{4}$/).optional(),
});

app.post('/api/checkout', async (req: AuthenticatedRequest, res) => {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Preencha todos os dados de entrega e pagamento corretamente.' });
    return;
  }

  const isDirectCheckout = Boolean(parsed.data.direct_items && parsed.data.direct_items.length > 0);
  let cart: { id: number; cart_token: string; coupon_code: string | null } | null = null;
  let cartData;

  if (isDirectCheckout) {
    try {
      cartData = hydrateDirectItemsPayload(
        parsed.data.direct_items!,
        parsed.data.coupon_code || null,
        req.authUser
      );
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Produto indisponível.' });
      return;
    }
  } else {
    cart = getOrCreateCart(req, res);
    cartData = hydrateCartPayload(cart.id, cart.coupon_code, req.authUser);
  }

  if (cartData.items.length === 0) {
    res.status(400).json({ error: 'Seu carrinho está vazio.' });
    return;
  }

  // Re-calculate shipping server-side (never trust client-supplied shipping price!)
  const shippingRes = await calculateShippingQuotes({
    cep: parsed.data.shipping_cep,
    weightGrams: Math.max(400, cartData.total_weight_grams),
    subtotalCents: cartData.subtotal_cents,
    freeShippingByLoyaltyOrCoupon: cartData.free_shipping_eligible,
  });

  const selectedQuote =
    shippingRes.quotes.find((q) => q.id === parsed.data.shipping_quote_id) || shippingRes.quotes[0];
  if (!selectedQuote) {
    res.status(400).json({ error: 'Modalidade de frete indisponível.' });
    return;
  }

  const totalCents = Math.max(0, cartData.subtotal_cents - cartData.discount_cents) + selectedQuote.price_cents;
  const orderNumber = `NRT-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  let createdOrderId = 0;
  try {
    const createOrderTx = db.transaction(() => {
      // Atomic stock verification & deduction
      for (const item of cartData.items) {
        const currentVar = db
          .prepare(`SELECT stock FROM product_variants WHERE id = ?`)
          .get(item.variant_id) as { stock: number } | undefined;
        if (!currentVar || currentVar.stock < item.quantity) {
          throw new Error(`Estoque insuficiente para ${item.name} (${item.size}).`);
        }
        db.prepare(`UPDATE product_variants SET stock = stock - ? WHERE id = ?`).run(
          item.quantity,
          item.variant_id
        );
      }

      if (cartData.coupon) {
        db.prepare(`UPDATE coupons SET uses_count = uses_count + 1 WHERE id = ?`).run(cartData.coupon.id);
      }

      const orderRes = db
        .prepare(
          `INSERT INTO orders (
            order_number, user_id, customer_name, customer_email, customer_phone,
            shipping_cep, shipping_address_json, shipping_method, shipping_carrier,
            shipping_cents, shipping_eta_days, subtotal_cents, discount_cents, coupon_code,
            total_cents, payment_method, payment_status, order_status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'awaiting_payment')`
        )
        .run(
          orderNumber,
          req.authUser?.id || null,
          sanitizePlainText(parsed.data.customer_name, 120),
          parsed.data.customer_email.toLowerCase().trim(),
          sanitizePlainText(parsed.data.customer_phone, 30),
          normalizeCep(parsed.data.shipping_cep),
          JSON.stringify(parsed.data.shipping_address),
          selectedQuote.service,
          selectedQuote.carrier,
          selectedQuote.price_cents,
          selectedQuote.eta_days,
          cartData.subtotal_cents,
          cartData.discount_cents,
          cartData.coupon?.code || null,
          totalCents,
          parsed.data.payment_method
        );

      createdOrderId = Number(orderRes.lastInsertRowid);

      const insertOrderItem = db.prepare(
        `INSERT INTO order_items (order_id, product_id, variant_id, product_name, sku, size, color, unit_price_cents, quantity)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const item of cartData.items) {
        insertOrderItem.run(
          createdOrderId,
          item.product_id,
          item.variant_id,
          item.name,
          item.sku,
          item.size,
          item.color,
          item.promo_price_cents ?? item.price_cents,
          item.quantity
        );
      }

      // Clear cart only when checking out from the persistent cart
      if (!isDirectCheckout && cart) {
        db.prepare(`DELETE FROM cart_items WHERE cart_id = ?`).run(cart.id);
        db.prepare(`UPDATE carts SET coupon_code = NULL, updated_at = datetime('now') WHERE id = ?`).run(cart.id);
      }
    });
    createOrderTx();
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao reservar estoque.' });
    return;
  }

  try {
    const payment = await createGatewayPayment({
      orderId: createdOrderId,
      orderNumber,
      amountCents: totalCents,
      paymentMethod: parsed.data.payment_method,
      installments: parsed.data.installments,
      customerEmail: parsed.data.customer_email,
      customerName: parsed.data.customer_name,
      cardToken: parsed.data.card_token,
      cardBrand: parsed.data.card_brand,
      cardLast4: parsed.data.card_last4,
    });

    db.prepare(
      `INSERT INTO payment_transactions (
        order_id, provider, external_id, payment_method, installments, amount_cents,
        status, pix_qr_code, pix_copy_paste, card_brand, card_last4, is_sandbox, raw_detail
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      createdOrderId,
      payment.provider,
      payment.external_id,
      parsed.data.payment_method,
      payment.installments,
      totalCents,
      payment.status,
      payment.pix_qr_code,
      payment.pix_copy_paste,
      payment.card_brand,
      payment.card_last4,
      payment.is_sandbox ? 1 : 0,
      payment.message
    );

    if (payment.status === 'approved') {
      finalizeOrderPayment(createdOrderId, payment.external_id, 'Aprovação instantânea pelo gateway');
    }

    const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(createdOrderId);
    const txRecord = db
      .prepare(`SELECT * FROM payment_transactions WHERE order_id = ? ORDER BY id DESC LIMIT 1`)
      .get(createdOrderId);

    res.status(201).json({ order, transaction: txRecord, message: payment.message });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Erro no gateway de pagamento.' });
  }
});

// Authenticated Mercado Pago Webhook endpoint (validates HMAC x-signature)
app.post('/api/webhooks/mercadopago', (req, res) => {
  const xSignature = req.headers['x-signature'] as string | undefined;
  const xRequestId = req.headers['x-request-id'] as string | undefined;
  const dataId = String(req.body?.data?.id || req.query['data.id'] || '');
  const action = String(req.body?.action || req.body?.type || 'payment.updated');

  if (!verifyMercadoPagoWebhookSignature({ xSignature, xRequestId, dataId })) {
    logSecurityEvent('WEBHOOK_INVALID_SIGNATURE', null, getClientIp(req), req.headers['user-agent'] || '', {
      dataId,
    });
    res.status(401).json({ error: 'Assinatura do webhook inválida.' });
    return;
  }

  const txRow = db
    .prepare(`SELECT order_id, external_id FROM payment_transactions WHERE external_id = ?`)
    .get(dataId) as { order_id: number; external_id: string } | undefined;

  if (!txRow) {
    res.status(404).json({ error: 'Transação não encontrada.' });
    return;
  }

  if (action.includes('payment') || req.body?.status === 'approved') {
    const result = finalizeOrderPayment(txRow.order_id, txRow.external_id, 'Confirmado via webhook autenticado');
    logSecurityEvent('WEBHOOK_PAYMENT_CONFIRMED', null, getClientIp(req), req.headers['user-agent'] || '', {
      order_id: txRow.order_id,
      external_id: txRow.external_id,
      pointsAwarded: result.pointsAwarded,
    });
    res.json({ ok: true, ...result });
    return;
  }

  res.json({ ok: true });
});

// Sandbox test helper: dispatches a genuine HMAC-signed webhook confirmation ONLY for sandbox transactions
app.post('/api/checkout/sandbox-confirm', (req: AuthenticatedRequest, res) => {
  const schema = z.object({ order_number: z.string().min(4) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Número do pedido inválido.' });
    return;
  }

  const order = db.prepare(`SELECT id, user_id, order_number FROM orders WHERE order_number = ?`).get(
    parsed.data.order_number
  ) as { id: number; user_id: number | null; order_number: string } | undefined;

  if (!order) {
    res.status(404).json({ error: 'Pedido não encontrado.' });
    return;
  }

  if (order.user_id && req.authUser && order.user_id !== req.authUser.id && req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Acesso negado a este pedido.' });
    return;
  }

  const txRow = db
    .prepare(`SELECT external_id, is_sandbox FROM payment_transactions WHERE order_id = ? ORDER BY id DESC LIMIT 1`)
    .get(order.id) as { external_id: string; is_sandbox: number } | undefined;

  if (!txRow || !txRow.is_sandbox) {
    res.status(400).json({ error: 'Aprovação de teste disponível apenas para transações em Modo Sandbox.' });
    return;
  }

  const ts = String(Math.floor(Date.now() / 1000));
  const reqId = crypto.randomUUID();
  const sig = signWebhookPayload(txRow.external_id, reqId, ts);
  const valid = verifyMercadoPagoWebhookSignature({
    xSignature: sig,
    xRequestId: reqId,
    dataId: txRow.external_id,
  });
  if (!valid) {
    res.status(500).json({ error: 'Falha interna ao assinar webhook de teste.' });
    return;
  }

  const result = finalizeOrderPayment(order.id, txRow.external_id, 'Confirmado em Ambiente Sandbox via Webhook HMAC');
  const updatedOrder = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(order.id);
  const updatedTx = db.prepare(`SELECT * FROM payment_transactions WHERE order_id = ? ORDER BY id DESC LIMIT 1`).get(order.id);

  res.json({
    ok: true,
    order: updatedOrder,
    transaction: updatedTx,
    points_awarded: result.pointsAwarded,
  });
});

// Public Order Tracking (returns strictly non-PII status & tracking info by order_number + email)
app.post('/api/orders/track', (req, res) => {
  const schema = z.object({
    order_number: z.string().min(4).max(40),
    email: z.string().email(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Informe número do pedido e e-mail cadastrado.' });
    return;
  }

  const order = db
    .prepare(
      `SELECT order_number, shipping_carrier, shipping_method, shipping_eta_days, tracking_code,
              payment_status, order_status, total_cents, created_at
       FROM orders WHERE order_number = ? AND lower(customer_email) = ?`
    )
    .get(parsed.data.order_number.trim().toUpperCase(), parsed.data.email.toLowerCase().trim());

  if (!order) {
    res.status(404).json({ error: 'Pedido não localizado com os dados informados.' });
    return;
  }
  res.json({ order });
});

// ============================================================================
// CUSTOMER AREA, FAVORITES, ADDRESSES, LOYALTY & VERIFIED REVIEWS (STRICT ISOLATION)
// ============================================================================
app.get('/api/account/overview', requireAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.authUser!.id;
  const userRow = db
    .prepare(`SELECT id, name, email, role, phone, cpf_encrypted, loyalty_points, lifetime_points, created_at FROM users WHERE id = ?`)
    .get(uid) as {
    id: number;
    name: string;
    email: string;
    role: string;
    phone: string;
    cpf_encrypted: string;
    loyalty_points: number;
    lifetime_points: number;
    created_at: string;
  };

  const cpfDecrypted = decryptSensitive(userRow.cpf_encrypted);
  const maskedCpf = cpfDecrypted.length === 11 ? `***.${cpfDecrypted.slice(3, 6)}.${cpfDecrypted.slice(6, 9)}-**` : '';

  const addresses = db.prepare(`SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC`).all(uid);
  const orders = db.prepare(`SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC`).all(uid) as Array<{ id: number }>;
  const hydratedOrders = orders.map((o) => ({
    ...o,
    items: db.prepare(`SELECT * FROM order_items WHERE order_id = ?`).all(o.id),
    transaction: db
      .prepare(
        `SELECT provider, payment_method, installments, amount_cents, status, pix_qr_code, pix_copy_paste, card_brand, card_last4, is_sandbox
         FROM payment_transactions WHERE order_id = ? ORDER BY id DESC LIMIT 1`
      )
      .get(o.id),
  }));

  const personalCoupons = db
    .prepare(`SELECT * FROM coupons WHERE owner_user_id = ? ORDER BY id DESC`)
    .all(uid);
  const ledger = db
    .prepare(`SELECT * FROM loyalty_ledger WHERE user_id = ? ORDER BY id DESC LIMIT 30`)
    .all(uid);
  const tickets = db
    .prepare(`SELECT * FROM support_tickets WHERE user_id = ? ORDER BY id DESC`)
    .all(uid);

  res.json({
    profile: {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role,
      phone: userRow.phone,
      masked_cpf: maskedCpf,
      loyalty_points: userRow.loyalty_points,
      lifetime_points: userRow.lifetime_points,
      tier: getLoyaltyTier(userRow.lifetime_points),
      created_at: userRow.created_at,
    },
    addresses,
    orders: hydratedOrders,
    loyalty: {
      points: userRow.loyalty_points,
      lifetime_points: userRow.lifetime_points,
      tier: getLoyaltyTier(userRow.lifetime_points),
      reward_catalog: LOYALTY_REWARD_CATALOG,
      personal_coupons: personalCoupons,
      ledger,
    },
    tickets,
  });
});

app.put('/api/account/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(100),
    phone: z.string().max(30),
    cpf: z.string().max(18).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }

  const uid = req.authUser!.id;
  const cleanCpf = (parsed.data.cpf || '').replace(/\D/g, '');
  if (cleanCpf && cleanCpf.length !== 11) {
    res.status(400).json({ error: 'CPF deve conter 11 dígitos.' });
    return;
  }

  if (cleanCpf) {
    db.prepare(`UPDATE users SET name = ?, phone = ?, cpf_encrypted = ?, updated_at = datetime('now') WHERE id = ?`).run(
      sanitizePlainText(parsed.data.name, 100),
      sanitizePlainText(parsed.data.phone, 30),
      encryptSensitive(cleanCpf),
      uid
    );
  } else {
    db.prepare(`UPDATE users SET name = ?, phone = ?, updated_at = datetime('now') WHERE id = ?`).run(
      sanitizePlainText(parsed.data.name, 100),
      sanitizePlainText(parsed.data.phone, 30),
      uid
    );
  }

  res.json({ ok: true });
});

app.post('/api/account/addresses', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    label: z.string().min(1).max(40),
    recipient_name: z.string().min(2).max(100),
    cep: z.string().min(8).max(12),
    street: z.string().min(2).max(150),
    number: z.string().min(1).max(30),
    complement: z.string().max(80).optional(),
    neighborhood: z.string().min(2).max(100),
    city: z.string().min(2).max(100),
    state: z.string().min(2).max(4),
    is_default: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Preencha o endereço completo.' });
    return;
  }

  const uid = req.authUser!.id;
  db.transaction(() => {
    if (parsed.data.is_default) {
      db.prepare(`UPDATE addresses SET is_default = 0 WHERE user_id = ?`).run(uid);
    }
    db.prepare(
      `INSERT INTO addresses (user_id, label, recipient_name, cep, street, number, complement, neighborhood, city, state, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      uid,
      sanitizePlainText(parsed.data.label, 40),
      sanitizePlainText(parsed.data.recipient_name, 100),
      normalizeCep(parsed.data.cep),
      sanitizePlainText(parsed.data.street, 150),
      sanitizePlainText(parsed.data.number, 30),
      sanitizePlainText(parsed.data.complement || '', 80),
      sanitizePlainText(parsed.data.neighborhood, 100),
      sanitizePlainText(parsed.data.city, 100),
      sanitizePlainText(parsed.data.state.toUpperCase(), 4),
      parsed.data.is_default ? 1 : 0
    );
  })();

  res.status(201).json({ addresses: db.prepare(`SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC`).all(uid) });
});

app.delete('/api/account/addresses/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare(`DELETE FROM addresses WHERE id = ? AND user_id = ?`).run(Number(req.params.id), req.authUser!.id);
  res.json({ ok: true });
});

app.post('/api/account/orders/:id/cancel-request', requireAuth, (req: AuthenticatedRequest, res) => {
  const orderId = Number(req.params.id);
  const schema = z.object({ reason: z.string().min(5).max(300) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Informe o motivo do cancelamento (mínimo 5 caracteres).' });
    return;
  }

  const order = db
    .prepare(`SELECT id, order_status FROM orders WHERE id = ? AND user_id = ?`)
    .get(orderId, req.authUser!.id) as { id: number; order_status: string } | undefined;

  if (!order) {
    res.status(404).json({ error: 'Pedido não encontrado.' });
    return;
  }
  if (order.order_status === 'cancelled') {
    res.status(400).json({ error: 'Este pedido já foi cancelado.' });
    return;
  }

  db.prepare(
    `UPDATE orders SET cancellation_requested = 1, cancellation_reason = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(sanitizePlainText(parsed.data.reason, 300), orderId);

  res.json({ ok: true });
});

// Loyalty Coupon Redemption (atomic transaction)
app.post('/api/loyalty/redeem', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({ reward_id: z.string() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Recompensa inválida.' });
    return;
  }

  const reward = LOYALTY_REWARD_CATALOG.find((r) => r.id === parsed.data.reward_id);
  if (!reward) {
    res.status(404).json({ error: 'Recompensa não encontrada.' });
    return;
  }

  const uid = req.authUser!.id;
  try {
    const redeemed = db.transaction(() => {
      const user = db.prepare(`SELECT loyalty_points FROM users WHERE id = ?`).get(uid) as { loyalty_points: number };
      if (user.loyalty_points < reward.points_cost) {
        throw new Error(`Saldo insuficiente. Necessário ${reward.points_cost} pontos.`);
      }

      const code = `NEURO-${reward.type === 'free_shipping' ? 'FRETE' : reward.value}-${crypto
        .randomBytes(3)
        .toString('hex')
        .toUpperCase()}`;
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

      db.prepare(`UPDATE users SET loyalty_points = loyalty_points - ?, updated_at = datetime('now') WHERE id = ?`).run(
        reward.points_cost,
        uid
      );

      db.prepare(
        `INSERT INTO coupons (code, type, value, min_order_cents, max_uses, owner_user_id, points_cost, description, active, expires_at)
         VALUES (?, ?, ?, ?, 1, ?, ?, ?, 1, ?)`
      ).run(code, reward.type, reward.value, reward.min_order_cents, uid, reward.points_cost, reward.title, expiresAt);

      db.prepare(`INSERT INTO loyalty_ledger (user_id, points_delta, reason) VALUES (?, ?, ?)`).run(
        uid,
        -reward.points_cost,
        `Resgate: ${reward.title} (${code})`
      );

      return { code, expires_at: expiresAt, title: reward.title };
    })();

    res.status(201).json({ coupon: redeemed });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao resgatar cupom.' });
  }
});

// LGPD Data Export & Account Anonymization/Deletion
app.get('/api/account/lgpd-export', requireAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.authUser!.id;
  const user = db
    .prepare(`SELECT id, name, email, phone, loyalty_points, lifetime_points, lgpd_consent_at, created_at FROM users WHERE id = ?`)
    .get(uid);
  const addresses = db.prepare(`SELECT * FROM addresses WHERE user_id = ?`).all(uid);
  const orders = db.prepare(`SELECT id, order_number, total_cents, payment_status, order_status, created_at FROM orders WHERE user_id = ?`).all(uid);
  const ledger = db.prepare(`SELECT * FROM loyalty_ledger WHERE user_id = ?`).all(uid);

  logSecurityEvent('LGPD_DATA_EXPORTED', uid, getClientIp(req), req.headers['user-agent'] || '');
  res.json({ exported_at: new Date().toISOString(), user, addresses, orders, loyalty_ledger: ledger });
});

app.delete('/api/account/lgpd-delete', requireAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.authUser!.id;
  if (req.authUser!.role === 'admin') {
    res.status(400).json({ error: 'Contas administrativas não podem ser excluídas diretamente pelo painel do cliente.' });
    return;
  }

  db.transaction(() => {
    // Preserve fiscal orders anonymized per Brazilian tax law while deleting PII
    db.prepare(
      `UPDATE orders SET user_id = NULL, customer_name = 'Titular Excluído (LGPD)', customer_email = 'anon@lgpd.local', customer_phone = '0000000000' WHERE user_id = ?`
    ).run(uid);
    db.prepare(`DELETE FROM users WHERE id = ?`).run(uid);
  })();

  logSecurityEvent('LGPD_ACCOUNT_DELETED', uid, getClientIp(req), req.headers['user-agent'] || '');
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// Favorites
app.post('/api/favorites/toggle', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({ product_id: z.number().int().positive() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Produto inválido.' });
    return;
  }
  const uid = req.authUser!.id;
  const exists = db
    .prepare(`SELECT 1 FROM favorites WHERE user_id = ? AND product_id = ?`)
    .get(uid, parsed.data.product_id);
  if (exists) {
    db.prepare(`DELETE FROM favorites WHERE user_id = ? AND product_id = ?`).run(uid, parsed.data.product_id);
  } else {
    db.prepare(`INSERT INTO favorites (user_id, product_id) VALUES (?, ?)`).run(uid, parsed.data.product_id);
  }
  const favRows = db.prepare(`SELECT product_id FROM favorites WHERE user_id = ?`).all(uid) as Array<{
    product_id: number;
  }>;
  res.json({ favorites: favRows.map((f) => f.product_id) });
});

// Verified Product Reviews
app.post('/api/reviews', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    product_id: z.number().int().positive(),
    rating: z.number().int().min(1).max(5),
    comment: z.string().min(5).max(800),
    photo_url: z.string().max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Informe nota (1 a 5) e comentário com pelo menos 5 caracteres.' });
    return;
  }

  const uid = req.authUser!.id;
  // Check if the customer has a paid order containing this product
  const verifiedOrder = db
    .prepare(
      `SELECT o.id FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       WHERE o.user_id = ? AND oi.product_id = ? AND o.payment_status = 'paid'
       ORDER BY o.id DESC LIMIT 1`
    )
    .get(uid, parsed.data.product_id) as { id: number } | undefined;

  if (!verifiedOrder) {
    res.status(403).json({
      error: 'Apenas clientes com compra confirmada deste produto podem enviar uma avaliação verificada.',
    });
    return;
  }

  db.prepare(
    `INSERT INTO reviews (product_id, user_id, order_id, rating, comment, photo_url, verified_purchase, status)
     VALUES (?, ?, ?, ?, ?, ?, 1, 'pending')`
  ).run(
    parsed.data.product_id,
    uid,
    verifiedOrder.id,
    parsed.data.rating,
    sanitizePlainText(parsed.data.comment, 800),
    parsed.data.photo_url || ''
  );

  res.status(201).json({
    message: 'Avaliação verificada enviada para moderação. Obrigado pelo seu feedback.',
  });
});

// Support Tickets & Newsletter
app.post('/api/support', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(100),
    email: z.string().email().max(160),
    subject: z.string().min(3).max(120),
    message: z.string().min(10).max(1500),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Preencha todos os campos do atendimento.' });
    return;
  }

  db.prepare(
    `INSERT INTO support_tickets (user_id, name, email, subject, message) VALUES (?, ?, ?, ?, ?)`
  ).run(
    req.authUser?.id || null,
    sanitizePlainText(parsed.data.name, 100),
    parsed.data.email.toLowerCase().trim(),
    sanitizePlainText(parsed.data.subject, 120),
    sanitizePlainText(parsed.data.message, 1500)
  );
  res.status(201).json({ message: 'Solicitação registrada. Nossa equipe responderá em breve.' });
});

app.post('/api/newsletter', (req, res) => {
  const schema = z.object({
    email: z.string().email().max(160),
    lgpd_consent: z.literal(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Informe um e-mail válido e aceite a política de privacidade.' });
    return;
  }
  const email = parsed.data.email.toLowerCase().trim();
  db.prepare(`INSERT OR IGNORE INTO newsletter_subscribers (email, consent_at) VALUES (?, datetime('now'))`).run(email);
  res.status(201).json({ message: 'Inscrição confirmada no Drop List NEURÓTIC.' });
});

// ============================================================================
// SERVER-SIDE GEMINI AI ASSISTANT
// ============================================================================
app.post('/api/ai/chat', aiLimiter, async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    message: z.string().min(1).max(3000),
    locale: z.string().max(10).optional(),
    history: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          text: z.string().max(6000),
        })
      )
      .max(16)
      .default([]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Mensagem inválida. Envie uma pergunta mais objetiva.' });
    return;
  }

  try {
    const result = await askNeuroticAssistant({
      message: sanitizePlainText(parsed.data.message, 3000),
      history: parsed.data.history.map((h) => ({
        role: h.role,
        text: sanitizePlainText(h.text, 4000),
      })),
      userId: req.authUser?.id,
      locale: parsed.data.locale,
    });
    res.json(result);
  } catch (err) {
    console.error('Gemini assistant error:', err);
    res.status(500).json({
      error: 'Não consegui responder agora. Tente novamente em instantes ou fale pelo WhatsApp.',
    });
  }
});

// ============================================================================
// SECURE IMAGE UPLOAD (Admin & Verified Buyers)
// ============================================================================
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.jpg';
      cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    cb(null, allowed.includes(file.mimetype));
  },
});

app.post('/api/upload', requireAuth, upload.single('image'), (req: AuthenticatedRequest, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Envie uma imagem JPEG, PNG ou WEBP de até 5MB.' });
    return;
  }
  if (!validateImageMagicBytes(req.file.path)) {
    fs.unlinkSync(req.file.path);
    logSecurityEvent('MALICIOUS_UPLOAD_BLOCKED', req.authUser!.id, getClientIp(req), req.headers['user-agent'] || '', {
      originalname: req.file.originalname,
    });
    res.status(400).json({ error: 'Arquivo inválido. Assinatura binária não corresponde a uma imagem válida.' });
    return;
  }
  res.status(201).json({ url: `/uploads/${req.file.filename}` });
});

// ============================================================================
// ADMIN PANEL ROUTES (STRICTLY PROTECTED BY requireAdmin)
// ============================================================================
app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
  const revenueRow = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN total_cents ELSE 0 END), 0) AS total_revenue_cents,
        COALESCE(SUM(CASE WHEN payment_status = 'paid' AND date(created_at) = date('now') THEN total_cents ELSE 0 END), 0) AS today_revenue_cents,
        COALESCE(SUM(CASE WHEN payment_status = 'paid' AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now') THEN total_cents ELSE 0 END), 0) AS month_revenue_cents,
        COUNT(*) AS total_orders,
        COUNT(CASE WHEN payment_status = 'paid' THEN 1 END) AS paid_orders
       FROM orders`
    )
    .get() as {
    total_revenue_cents: number;
    today_revenue_cents: number;
    month_revenue_cents: number;
    total_orders: number;
    paid_orders: number;
  };

  const customerCount = (
    db.prepare(`SELECT COUNT(*) AS count FROM users WHERE role = 'customer'`).get() as { count: number }
  ).count;

  const avgTicketCents =
    revenueRow.paid_orders > 0 ? Math.round(revenueRow.total_revenue_cents / revenueRow.paid_orders) : 0;

  const lowStock = db
    .prepare(
      `SELECT pv.id, p.name AS product_name, p.sku, pv.size, pv.color, pv.stock
       FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       WHERE p.active = 1 AND pv.stock <= 5
       ORDER BY pv.stock ASC LIMIT 12`
    )
    .all();

  const topProducts = db
    .prepare(
      `SELECT oi.product_name, oi.sku, SUM(oi.quantity) AS units_sold, SUM(oi.unit_price_cents * oi.quantity) AS revenue_cents
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.payment_status = 'paid'
       GROUP BY oi.product_id
       ORDER BY units_sold DESC LIMIT 5`
    )
    .all();

  const dailyChart = db
    .prepare(
      `SELECT date(created_at) AS day,
              COUNT(*) AS orders_count,
              COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN total_cents ELSE 0 END), 0) AS revenue_cents
       FROM orders
       WHERE created_at >= datetime('now', '-14 days')
       GROUP BY date(created_at)
       ORDER BY day ASC`
    )
    .all();

  res.json({
    metrics: {
      ...revenueRow,
      avg_ticket_cents: avgTicketCents,
      customer_count: customerCount,
    },
    low_stock: lowStock,
    top_products: topProducts,
    daily_chart: dailyChart,
  });
});

app.get('/api/admin/products', requireAdmin, (_req, res) => {
  res.json({
    products: getHydratedProducts({ includeInactive: true }),
    categories: db.prepare(`SELECT * FROM categories ORDER BY sort_order ASC`).all(),
  });
});

app.post('/api/admin/categories', requireAdmin, (req, res) => {
  const schema = z.object({ name: z.string().min(2).max(60), description: z.string().max(200).optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Nome de categoria inválido.' });
    return;
  }
  const slug = parsed.data.name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  db.prepare(`INSERT OR IGNORE INTO categories (name, slug, description) VALUES (?, ?, ?)`).run(
    sanitizePlainText(parsed.data.name, 60),
    slug,
    sanitizePlainText(parsed.data.description || '', 200)
  );
  res.status(201).json({ categories: db.prepare(`SELECT * FROM categories ORDER BY sort_order ASC`).all() });
});

const adminProductSchema = z.object({
  sku: z.string().min(2).max(40),
  name: z.string().min(2).max(140),
  description: z.string().min(5).max(2000),
  category_slug: z.string().min(2).max(60),
  price_cents: z.number().int().positive(),
  promo_price_cents: z.number().int().positive().nullable().optional(),
  bundle_qty: z.number().int().min(2).max(50).nullable().optional(),
  bundle_price_cents: z.number().int().positive().nullable().optional(),
  is_new_release: z.boolean().default(false),
  is_best_seller: z.boolean().default(false),
  is_exclusive: z.boolean().default(false),
  is_featured: z.boolean().default(false),
  active: z.boolean().default(true),
  weight_grams: z.number().int().min(50).max(20000).default(450),
  images: z.array(z.string().min(1)).min(1),
  variants: z
    .array(
      z.object({
        id: z.number().int().optional(),
        size: z.string().min(1).max(20),
        color: z.string().min(1).max(40),
        color_hex: z.string().max(16).default('#050505'),
        stock: z.number().int().min(0),
      })
    )
    .min(1),
});

app.post('/api/admin/products', requireAdmin, (req: AuthenticatedRequest, res) => {
  const parsed = adminProductSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Verifique todos os campos obrigatórios do produto.' });
    return;
  }

  const d = parsed.data;
  const slug =
    d.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') +
    '-' +
    crypto.randomBytes(2).toString('hex');

  try {
    const newId = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO products (sku, name, slug, description, category_slug, price_cents, promo_price_cents, bundle_qty, bundle_price_cents, is_new_release, is_best_seller, is_exclusive, is_featured, active, weight_grams)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          d.sku.toUpperCase().trim(),
          sanitizePlainText(d.name, 140),
          slug,
          sanitizePlainText(d.description, 2000),
          d.category_slug,
          d.price_cents,
          d.promo_price_cents ?? null,
          d.bundle_qty ?? null,
          d.bundle_price_cents ?? null,
          d.is_new_release ? 1 : 0,
          d.is_best_seller ? 1 : 0,
          d.is_exclusive ? 1 : 0,
          d.is_featured ? 1 : 0,
          d.active ? 1 : 0,
          d.weight_grams
        );
      const pid = Number(info.lastInsertRowid);
      d.images.forEach((url, idx) => {
        db.prepare(`INSERT INTO product_images (product_id, url, alt, sort_order) VALUES (?, ?, ?, ?)`).run(
          pid,
          url,
          d.name,
          idx
        );
      });
      d.variants.forEach((v, idx) => {
        const skuVar = `${d.sku.toUpperCase().trim()}-${v.size.toUpperCase()}-${idx + 1}-${crypto
          .randomBytes(2)
          .toString('hex')}`;
        db.prepare(
          `INSERT INTO product_variants (product_id, size, color, color_hex, stock, sku_variant) VALUES (?, ?, ?, ?, ?, ?)`
        ).run(pid, v.size, v.color, v.color_hex, v.stock, skuVar);
      });
      return pid;
    })();
    logSecurityEvent('ADMIN_PRODUCT_CREATED', req.authUser!.id, getClientIp(req), req.headers['user-agent'] || '', {
      product_id: newId,
    });
    res.status(201).json({ id: newId });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao criar produto (SKU duplicado?).' });
  }
});

app.put('/api/admin/products/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
  const pid = Number(req.params.id);
  const parsed = adminProductSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados do produto inválidos.' });
    return;
  }
  const d = parsed.data;

  db.transaction(() => {
    db.prepare(
      `UPDATE products SET sku = ?, name = ?, description = ?, category_slug = ?, price_cents = ?, promo_price_cents = ?,
       bundle_qty = COALESCE(?, bundle_qty), bundle_price_cents = COALESCE(?, bundle_price_cents),
       is_new_release = ?, is_best_seller = ?, is_exclusive = ?, is_featured = ?, active = ?, weight_grams = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      d.sku.toUpperCase().trim(),
      sanitizePlainText(d.name, 140),
      sanitizePlainText(d.description, 2000),
      d.category_slug,
      d.price_cents,
      d.promo_price_cents ?? null,
      d.bundle_qty ?? null,
      d.bundle_price_cents ?? null,
      d.is_new_release ? 1 : 0,
      d.is_best_seller ? 1 : 0,
      d.is_exclusive ? 1 : 0,
      d.is_featured ? 1 : 0,
      d.active ? 1 : 0,
      d.weight_grams,
      pid
    );

    db.prepare(`DELETE FROM product_images WHERE product_id = ?`).run(pid);
    d.images.forEach((url, idx) => {
      db.prepare(`INSERT INTO product_images (product_id, url, alt, sort_order) VALUES (?, ?, ?, ?)`).run(
        pid,
        url,
        d.name,
        idx
      );
    });

    const keepIds: number[] = [];
    d.variants.forEach((v, idx) => {
      if (v.id) {
        db.prepare(`UPDATE product_variants SET size = ?, color = ?, color_hex = ?, stock = ? WHERE id = ? AND product_id = ?`).run(
          v.size,
          v.color,
          v.color_hex,
          v.stock,
          v.id,
          pid
        );
        keepIds.push(v.id);
      } else {
        const skuVar = `${d.sku.toUpperCase().trim()}-${v.size.toUpperCase()}-${idx + 1}-${crypto
          .randomBytes(2)
          .toString('hex')}`;
        const r = db
          .prepare(
            `INSERT INTO product_variants (product_id, size, color, color_hex, stock, sku_variant) VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(pid, v.size, v.color, v.color_hex, v.stock, skuVar);
        keepIds.push(Number(r.lastInsertRowid));
      }
    });
    if (keepIds.length > 0) {
      db.prepare(`DELETE FROM product_variants WHERE product_id = ? AND id NOT IN (${keepIds.map(() => '?').join(',')})`).run(
        pid,
        ...keepIds
      );
    }
  })();

  res.json({ ok: true });
});

app.delete('/api/admin/products/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
  db.prepare(`DELETE FROM products WHERE id = ?`).run(Number(req.params.id));
  logSecurityEvent('ADMIN_PRODUCT_DELETED', req.authUser!.id, getClientIp(req), req.headers['user-agent'] || '', {
    product_id: req.params.id,
  });
  res.json({ ok: true });
});

// Admin Orders Management
app.get('/api/admin/orders', requireAdmin, (_req, res) => {
  const orders = db.prepare(`SELECT * FROM orders ORDER BY id DESC`).all() as Array<{ id: number }>;
  const hydrated = orders.map((o) => ({
    ...o,
    items: db.prepare(`SELECT * FROM order_items WHERE order_id = ?`).all(o.id),
    transactions: db.prepare(`SELECT * FROM payment_transactions WHERE order_id = ? ORDER BY id DESC`).all(o.id),
  }));
  res.json({ orders: hydrated });
});

app.patch('/api/admin/orders/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
  const orderId = Number(req.params.id);
  const schema = z.object({
    order_status: z.enum(['awaiting_payment', 'confirmed', 'picking', 'shipped', 'delivered', 'cancelled']).optional(),
    tracking_code: z.string().max(60).optional(),
    confirm_payment: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }

  if (parsed.data.confirm_payment) {
    const txRow = db
      .prepare(`SELECT external_id FROM payment_transactions WHERE order_id = ? ORDER BY id DESC LIMIT 1`)
      .get(orderId) as { external_id: string } | undefined;
    if (txRow) {
      finalizeOrderPayment(orderId, txRow.external_id, 'Confirmação manual pelo administrador');
    }
  }

  if (parsed.data.order_status || parsed.data.tracking_code !== undefined) {
    const current = db.prepare(`SELECT order_status, tracking_code FROM orders WHERE id = ?`).get(orderId) as
      | { order_status: string; tracking_code: string }
      | undefined;
    if (!current) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    db.prepare(
      `UPDATE orders SET order_status = ?, tracking_code = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(
      parsed.data.order_status || current.order_status,
      parsed.data.tracking_code !== undefined ? sanitizePlainText(parsed.data.tracking_code, 60) : current.tracking_code,
      orderId
    );
  }

  logSecurityEvent('ADMIN_ORDER_UPDATED', req.authUser!.id, getClientIp(req), req.headers['user-agent'] || '', {
    order_id: orderId,
    ...parsed.data,
  });
  res.json({ ok: true });
});

app.post('/api/admin/orders/:id/refund', requireAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const result = await processOrderRefund(Number(req.params.id), sanitizePlainText(req.body?.reason || 'Reembolso solicitado', 200));
    logSecurityEvent('ADMIN_ORDER_REFUNDED', req.authUser!.id, getClientIp(req), req.headers['user-agent'] || '', {
      order_id: req.params.id,
      ...result,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Erro ao processar reembolso.' });
  }
});

// Admin Customers, Support Tickets & Review Moderation
app.get('/api/admin/customers', requireAdmin, (_req, res) => {
  const customers = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.phone, u.loyalty_points, u.lifetime_points, u.lgpd_consent_at, u.created_at,
              COUNT(o.id) AS orders_count,
              COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN o.total_cents ELSE 0 END), 0) AS total_spent_cents
       FROM users u
       LEFT JOIN orders o ON o.user_id = u.id
       WHERE u.role = 'customer'
       GROUP BY u.id
       ORDER BY u.id DESC`
    )
    .all();
  const tickets = db.prepare(`SELECT * FROM support_tickets ORDER BY id DESC`).all();
  const reviews = db
    .prepare(
      `SELECT r.*, u.name AS author_name, p.name AS product_name
       FROM reviews r
       JOIN users u ON u.id = r.user_id
       JOIN products p ON p.id = r.product_id
       ORDER BY r.id DESC`
    )
    .all();
  res.json({ customers, tickets, reviews });
});

app.patch('/api/admin/reviews/:id', requireAdmin, (req, res) => {
  const schema = z.object({ status: z.enum(['approved', 'rejected', 'pending']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Status inválido.' });
    return;
  }
  db.prepare(`UPDATE reviews SET status = ? WHERE id = ?`).run(parsed.data.status, Number(req.params.id));
  res.json({ ok: true });
});

app.patch('/api/admin/tickets/:id', requireAdmin, (req, res) => {
  const schema = z.object({
    status: z.enum(['open', 'in_progress', 'resolved']),
    admin_reply: z.string().max(1500),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }
  db.prepare(`UPDATE support_tickets SET status = ?, admin_reply = ?, updated_at = datetime('now') WHERE id = ?`).run(
    parsed.data.status,
    sanitizePlainText(parsed.data.admin_reply, 1500),
    Number(req.params.id)
  );
  res.json({ ok: true });
});

// Admin Marketing (Coupons, Newsletter, Banners & Settings)
app.get('/api/admin/marketing', requireAdmin, (_req, res) => {
  const coupons = db
    .prepare(
      `SELECT c.*, u.email AS owner_email
       FROM coupons c LEFT JOIN users u ON u.id = c.owner_user_id
       ORDER BY c.id DESC`
    )
    .all();
  const subscribers = db.prepare(`SELECT * FROM newsletter_subscribers ORDER BY id DESC`).all();
  const settingsRows = db.prepare(`SELECT key, value FROM store_settings`).all() as Array<{ key: string; value: string }>;
  res.json({
    coupons,
    subscribers,
    settings: Object.fromEntries(settingsRows.map((r) => [r.key, r.value])),
  });
});

app.post('/api/admin/coupons', requireAdmin, (req, res) => {
  const schema = z.object({
    code: z.string().min(3).max(30),
    type: z.enum(['percent', 'fixed', 'free_shipping']),
    value: z.number().int().min(0),
    min_order_cents: z.number().int().min(0).default(0),
    max_uses: z.number().int().positive().nullable().default(100),
    description: z.string().max(200).default(''),
    expires_at: z.string().nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados do cupom inválidos.' });
    return;
  }
  try {
    db.prepare(
      `INSERT INTO coupons (code, type, value, min_order_cents, max_uses, description, active, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      parsed.data.code.toUpperCase().trim(),
      parsed.data.type,
      parsed.data.value,
      parsed.data.min_order_cents,
      parsed.data.max_uses,
      sanitizePlainText(parsed.data.description, 200),
      parsed.data.expires_at || null
    );
    res.status(201).json({ ok: true });
  } catch {
    res.status(400).json({ error: 'Já existe um cupom com este código.' });
  }
});

app.patch('/api/admin/coupons/:id', requireAdmin, (req, res) => {
  const active = req.body?.active ? 1 : 0;
  db.prepare(`UPDATE coupons SET active = ? WHERE id = ?`).run(active, Number(req.params.id));
  res.json({ ok: true });
});

app.put('/api/admin/settings', requireAdmin, (req: AuthenticatedRequest, res) => {
  const allowedKeys = [
    'whatsapp_number',
    'whatsapp_message',
    'pickup_enabled',
    'pickup_address',
    'hero_title',
    'hero_subtitle',
    'hero_cta',
    'hero_image',
    'promo_banner_title',
    'promo_banner_subtitle',
    'promo_banner_image',
    'loyalty_points_per_real',
    'free_shipping_threshold_cents',
  ];
  const body = req.body as Record<string, unknown>;
  const upsert = db.prepare(
    `INSERT INTO store_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  db.transaction(() => {
    for (const k of allowedKeys) {
      if (typeof body[k] === 'string' || typeof body[k] === 'number' || typeof body[k] === 'boolean') {
        upsert.run(k, sanitizePlainText(String(body[k]), 500));
      }
    }
  })();
  logSecurityEvent('ADMIN_SETTINGS_UPDATED', req.authUser!.id, getClientIp(req), req.headers['user-agent'] || '');
  res.json({ ok: true });
});

// Admin Security Logs & Backups
app.get('/api/admin/security-backups', requireAdmin, (_req, res) => {
  const logs = db.prepare(`SELECT * FROM security_logs ORDER BY id DESC LIMIT 50`).all();
  const backups = db.prepare(`SELECT * FROM backups ORDER BY id DESC`).all();
  res.json({ logs, backups });
});

app.post('/api/admin/backups', requireAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const backup = await createDatabaseBackup(req.authUser!.email);
    logSecurityEvent('MANUAL_BACKUP_CREATED', req.authUser!.id, getClientIp(req), req.headers['user-agent'] || '', {
      filename: backup.filename,
    });
    res.status(201).json({ backup });
  } catch {
    res.status(500).json({ error: 'Falha ao gerar backup do banco de dados.' });
  }
});

app.get('/api/admin/backups/:id/download', requireAdmin, (req, res) => {
  const row = db.prepare(`SELECT filename FROM backups WHERE id = ?`).get(Number(req.params.id)) as
    | { filename: string }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Backup não encontrado.' });
    return;
  }
  const filePath = getBackupFilePath(row.filename);
  if (!filePath) {
    res.status(404).json({ error: 'Arquivo de backup não encontrado no disco.' });
    return;
  }
  res.download(filePath, row.filename);
});

// ============================================================================
// AUTOMATIC DATABASE BACKUP SCHEDULER (Every 12 hours + initial check)
// ============================================================================
const existingBackupsCount = (db.prepare(`SELECT COUNT(*) AS count FROM backups`).get() as { count: number }).count;
if (existingBackupsCount === 0) {
  void createDatabaseBackup('auto-startup').catch((err) => console.error('Initial backup error:', err));
}
const backupTimer = setInterval(() => {
  void createDatabaseBackup('auto-12h').catch((err) => console.error('Scheduled backup error:', err));
}, 1000 * 60 * 60 * 12);
backupTimer.unref();

// ============================================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC HOSTING
// ============================================================================
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: 'spa',
    });
    app.get('/@vite/client', (_req, res, next) => {
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res) as (
        chunk?: unknown,
        encodingOrCb?: BufferEncoding | (() => void),
        cb?: () => void
      ) => typeof res;
      const chunks: Buffer[] = [];
      let intercepted = false;

      res.write = ((chunk: unknown) => {
        intercepted = true;
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        return true;
      }) as typeof res.write;

      res.end = ((chunk?: unknown, encodingOrCb?: unknown, cb?: unknown) => {
        if (!intercepted && typeof chunk === 'undefined') {
          return origEnd(chunk, encodingOrCb as BufferEncoding, cb as () => void);
        }
        if (chunk && typeof chunk !== 'function') {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        res.write = origWrite;
        res.end = origEnd as typeof res.end;
        const body = Buffer.concat(chunks)
          .toString('utf8')
          .replace('transport.connect(createHMRHandler(handleMessage));', '/* HMR disabled */')
          .replace('throw new SendBeforeConnectError("send was called before connect");', 'return;')
          .replace('throw new SendBeforeConnectError("invoke was called before connect");', 'return;');
        res.setHeader('Content-Length', String(Buffer.byteLength(body)));
        return origEnd(body, 'utf8', typeof chunk === 'function' ? (chunk as () => void) : (cb as () => void));
      }) as typeof res.end;

      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NEURÓTIC Full-Stack Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NEURÓTIC server:', err);
  process.exit(1);
});
