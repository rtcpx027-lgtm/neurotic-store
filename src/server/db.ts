import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(BACKUP_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const DB_PATH = path.join(DATA_DIR, 'neurotic.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN ('customer', 'admin')),
      phone TEXT DEFAULT '',
      cpf_encrypted TEXT DEFAULT '',
      loyalty_points INTEGER NOT NULL DEFAULT 0,
      lifetime_points INTEGER NOT NULL DEFAULT 0,
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER DEFAULT NULL,
      lgpd_consent_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at INTEGER DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS addresses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT NOT NULL DEFAULT 'Principal',
      recipient_name TEXT NOT NULL,
      cep TEXT NOT NULL,
      street TEXT NOT NULL,
      number TEXT NOT NULL,
      complement TEXT DEFAULT '',
      neighborhood TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      category_slug TEXT NOT NULL,
      price_cents INTEGER NOT NULL,
      promo_price_cents INTEGER DEFAULT NULL,
      bundle_qty INTEGER DEFAULT NULL,
      bundle_price_cents INTEGER DEFAULT NULL,
      is_new_release INTEGER NOT NULL DEFAULT 0,
      is_best_seller INTEGER NOT NULL DEFAULT 0,
      is_exclusive INTEGER NOT NULL DEFAULT 0,
      is_featured INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      weight_grams INTEGER NOT NULL DEFAULT 420,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS product_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      url TEXT NOT NULL,
      alt TEXT DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS product_variants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      size TEXT NOT NULL,
      color TEXT NOT NULL,
      color_hex TEXT NOT NULL DEFAULT '#050505',
      stock INTEGER NOT NULL DEFAULT 0,
      sku_variant TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS carts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cart_token TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      coupon_code TEXT DEFAULT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cart_id INTEGER NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      variant_id INTEGER NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      UNIQUE(cart_id, variant_id)
    );

    CREATE TABLE IF NOT EXISTS favorites (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL CHECK(type IN ('percent', 'fixed', 'free_shipping')),
      value INTEGER NOT NULL DEFAULT 0,
      min_order_cents INTEGER NOT NULL DEFAULT 0,
      max_uses INTEGER DEFAULT NULL,
      uses_count INTEGER NOT NULL DEFAULT 0,
      owner_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      points_cost INTEGER NOT NULL DEFAULT 0,
      description TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS loyalty_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      order_id INTEGER DEFAULT NULL,
      points_delta INTEGER NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      shipping_cep TEXT NOT NULL,
      shipping_address_json TEXT NOT NULL,
      shipping_method TEXT NOT NULL,
      shipping_carrier TEXT NOT NULL,
      shipping_cents INTEGER NOT NULL DEFAULT 0,
      shipping_eta_days INTEGER NOT NULL DEFAULT 0,
      tracking_code TEXT DEFAULT '',
      subtotal_cents INTEGER NOT NULL,
      discount_cents INTEGER NOT NULL DEFAULT 0,
      coupon_code TEXT DEFAULT NULL,
      total_cents INTEGER NOT NULL,
      payment_method TEXT NOT NULL CHECK(payment_method IN ('pix', 'credit_card', 'debit_card')),
      payment_status TEXT NOT NULL DEFAULT 'pending' CHECK(payment_status IN ('pending', 'paid', 'failed', 'refunded', 'cancelled')),
      order_status TEXT NOT NULL DEFAULT 'awaiting_payment' CHECK(order_status IN ('awaiting_payment', 'confirmed', 'picking', 'shipped', 'delivered', 'cancelled')),
      cancellation_requested INTEGER NOT NULL DEFAULT 0,
      cancellation_reason TEXT DEFAULT '',
      points_awarded INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL,
      variant_id INTEGER NOT NULL,
      product_name TEXT NOT NULL,
      sku TEXT NOT NULL,
      size TEXT NOT NULL,
      color TEXT NOT NULL,
      unit_price_cents INTEGER NOT NULL,
      quantity INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      external_id TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      installments INTEGER NOT NULL DEFAULT 1,
      amount_cents INTEGER NOT NULL,
      status TEXT NOT NULL,
      pix_qr_code TEXT DEFAULT NULL,
      pix_copy_paste TEXT DEFAULT NULL,
      card_brand TEXT DEFAULT NULL,
      card_last4 TEXT DEFAULT NULL,
      is_sandbox INTEGER NOT NULL DEFAULT 1,
      raw_detail TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
      comment TEXT NOT NULL,
      photo_url TEXT DEFAULT '',
      verified_purchase INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'in_progress', 'resolved')),
      admin_reply TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      consent_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS store_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS security_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      user_id INTEGER DEFAULT NULL,
      ip_address TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      details_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS backups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const productCols = db.prepare(`PRAGMA table_info(products)`).all() as Array<{ name: string }>;
  if (!productCols.some((c) => c.name === 'bundle_qty')) {
    db.exec(`ALTER TABLE products ADD COLUMN bundle_qty INTEGER DEFAULT NULL`);
  }
  if (!productCols.some((c) => c.name === 'bundle_price_cents')) {
    db.exec(`ALTER TABLE products ADD COLUMN bundle_price_cents INTEGER DEFAULT NULL`);
  }

  seedInitialData();
}

function seedInitialData(): void {
  // Seed Store Settings
  const defaultSettings: Record<string, string> = {
    whatsapp_number: '352661339966',
    whatsapp_message: 'Olá! Gostaria de falar com a equipe NEURÓTIC sobre uma peça da coleção.',
    pickup_enabled: 'true',
    pickup_address: 'Atelier NEURÓTIC — Rua Oscar Freire, 1080, Pinheiros, São Paulo - SP',
    hero_title: 'MODA DE RUA · STREETWEAR ORIGINAL',
    hero_subtitle: 'Cultura urbana autêntica, modelagens exclusivas e drops de alta qualidade com identidade própria.',
    hero_cta: 'COMPRAR AGORA',
    hero_image: '/assets/aistudio/5-RNF_5152_b29550e2.jpg',
    promo_banner_title: 'COLEÇÃO MONOLITH 2026',
    promo_banner_subtitle: 'Peças numeradas com pontos em dobro no NEURÓTIC Black Club.',
    promo_banner_image: '/assets/aistudio/7-RNF_5141_resized_657d723a.jpg',
    loyalty_points_per_real: '1',
    free_shipping_threshold_cents: '49900',
  };

  const insertSetting = db.prepare(`INSERT OR IGNORE INTO store_settings (key, value) VALUES (?, ?)`);
  for (const [key, val] of Object.entries(defaultSettings)) {
    insertSetting.run(key, val);
  }

  // Migrate legacy default settings on existing databases
  db.prepare(`UPDATE store_settings SET value = ?, updated_at = datetime('now') WHERE key = 'whatsapp_number' AND (value = '5511999990000' OR value = '')`).run(
    defaultSettings.whatsapp_number
  );
  db.prepare(`UPDATE store_settings SET value = ?, updated_at = datetime('now') WHERE key = 'hero_title' AND value LIKE '%PRETO E BRANCO%'`).run(
    defaultSettings.hero_title
  );
  db.prepare(`UPDATE store_settings SET value = ?, updated_at = datetime('now') WHERE key = 'hero_subtitle' AND value LIKE '%monocromático%'`).run(
    defaultSettings.hero_subtitle
  );
  db.prepare(`UPDATE store_settings SET value = ?, updated_at = datetime('now') WHERE key = 'hero_image' AND value LIKE '%hero_neurotic_campaign%'`).run(
    defaultSettings.hero_image
  );
  db.prepare(`UPDATE store_settings SET value = ?, updated_at = datetime('now') WHERE key = 'promo_banner_image' AND value LIKE '%editorial_promo_drop%'`).run(
    defaultSettings.promo_banner_image
  );

  // Bootstrap Admin User
  const adminEmail = (process.env.ADMIN_BOOTSTRAP_EMAIL || 'admin@neurotic.com.br').toLowerCase().trim();
  const existingAdmin = db.prepare(`SELECT id FROM users WHERE email = ?`).get(adminEmail);
  if (!existingAdmin) {
    const adminPass = process.env.ADMIN_BOOTSTRAP_PASSWORD || 'NeuroticAdmin!2026';
    const hash = bcrypt.hashSync(adminPass, 12);
    db.prepare(`
      INSERT INTO users (name, email, password_hash, role, loyalty_points, lifetime_points, lgpd_consent_at)
      VALUES (?, ?, ?, 'admin', 5000, 5000, datetime('now'))
    `).run('Diretor NEURÓTIC', adminEmail, hash);
  }

  // Seed Categories
  const categories = [
    { name: 'Coleção Exclusiva', slug: 'colecao-exclusiva', description: 'Peças numeradas e tecidos técnicos de alta gramatura.', sort_order: 1 },
    { name: 'Moletons', slug: 'moletons', description: 'Heavyweight hoodies 480gsm com modelagem boxy.', sort_order: 2 },
    { name: 'Camisetas', slug: 'camisetas', description: 'Algodão penteado 280gsm e estampas tipográficas.', sort_order: 3 },
    { name: 'Calças', slug: 'calcas', description: 'Cargos arquitetônicas e wide-leg em sarja pesada.', sort_order: 4 },
    { name: 'Acessórios', slug: 'acessorios', description: 'Bags balísticas, gorros canelados e ferragens em aço.', sort_order: 5 },
  ];
  const insertCat = db.prepare(`
    INSERT OR IGNORE INTO categories (name, slug, description, sort_order) VALUES (?, ?, ?, ?)
  `);
  for (const cat of categories) {
    insertCat.run(cat.name, cat.slug, cat.description, cat.sort_order);
  }

  // Seed Initial Products ONLY if empty
  const productCount = (db.prepare(`SELECT COUNT(*) AS count FROM products`).get() as { count: number }).count;
  if (productCount === 0) {
    const catalog = [
      {
        sku: 'NRT-HD-001',
        name: 'Hoodie Void Heavyweight 480g',
        slug: 'hoodie-void-heavyweight-480g',
        description:
          'Moletom canguru boxy confeccionado em moletom felpado 100% algodão 480gsm pré-encolhido. Capuz duplo estruturado sem cordão aparente e bordado tonal em alto relevo.',
        category_slug: 'moletons',
        price_cents: 44900,
        promo_price_cents: 38900,
        is_new_release: 1,
        is_best_seller: 1,
        is_exclusive: 0,
        is_featured: 1,
        weight_grams: 880,
        images: [
          '/src/assets/images/product_hoodie_void_1794521375019.jpg',
          '/src/assets/images/hero_neurotic_campaign_1794521374710.jpg',
        ],
        variants: [
          { size: 'P', color: 'Preto', color_hex: '#050505', stock: 8 },
          { size: 'M', color: 'Preto', color_hex: '#050505', stock: 14 },
          { size: 'G', color: 'Preto', color_hex: '#050505', stock: 12 },
          { size: 'GG', color: 'Preto', color_hex: '#050505', stock: 6 },
          { size: 'M', color: 'Grafite', color_hex: '#27272A', stock: 5 },
          { size: 'G', color: 'Grafite', color_hex: '#27272A', stock: 4 },
        ],
      },
      {
        sku: 'NRT-TS-002',
        name: 'Camiseta Monolith Boxy Contrast',
        slug: 'camiseta-monolith-boxy-contrast',
        description:
          'Camiseta oversized corte quadrado em malha 280gsm lavagem estonada. Mangas em contraste off-white, gola canelada de 3cm e serigrafia institucional nas costas.',
        category_slug: 'camisetas',
        price_cents: 21900,
        promo_price_cents: null,
        is_new_release: 1,
        is_best_seller: 1,
        is_exclusive: 0,
        is_featured: 1,
        weight_grams: 340,
        images: [
          '/src/assets/images/product_tee_monolith_1794521376163.jpg',
          '/src/assets/images/editorial_promo_drop_1794521377636.jpg',
        ],
        variants: [
          { size: 'P', color: 'Preto / Off-White', color_hex: '#18181B', stock: 10 },
          { size: 'M', color: 'Preto / Off-White', color_hex: '#18181B', stock: 18 },
          { size: 'G', color: 'Preto / Off-White', color_hex: '#18181B', stock: 15 },
          { size: 'GG', color: 'Preto / Off-White', color_hex: '#18181B', stock: 9 },
        ],
      },
      {
        sku: 'NRT-CG-003',
        name: 'Calça Cargo Obsidian Wide-Leg',
        slug: 'calca-cargo-obsidian-wide-leg',
        description:
          'Calça cargo de modelagem ampla e pregas frontais em sarja peletizada 390gsm. Bolsos laterais com zíper oculto em metal grafite e ajuste interno na barra.',
        category_slug: 'calcas',
        price_cents: 48900,
        promo_price_cents: null,
        is_new_release: 1,
        is_best_seller: 1,
        is_exclusive: 1,
        is_featured: 1,
        weight_grams: 760,
        images: [
          '/src/assets/images/product_cargo_obsidian_1794521376421.jpg',
          '/src/assets/images/hero_neurotic_campaign_1794521374710.jpg',
        ],
        variants: [
          { size: 'P', color: 'Preto', color_hex: '#050505', stock: 7 },
          { size: 'M', color: 'Preto', color_hex: '#050505', stock: 11 },
          { size: 'G', color: 'Preto', color_hex: '#050505', stock: 9 },
          { size: 'GG', color: 'Preto', color_hex: '#050505', stock: 4 },
        ],
      },
      {
        sku: 'NRT-AC-004',
        name: 'Crossbody Utility Bag Balística',
        slug: 'crossbody-utility-bag-balistica',
        description:
          'Bolsa transversal utilitária em nylon balístico 1680D resistente à água. Fivelas magnéticas de engate rápido, compartimento acolchoado e alça regulável.',
        category_slug: 'acessorios',
        price_cents: 32900,
        promo_price_cents: 27900,
        is_new_release: 1,
        is_best_seller: 0,
        is_exclusive: 0,
        is_featured: 1,
        weight_grams: 450,
        images: [
          '/src/assets/images/product_accessory_kit_1794521376718.jpg',
        ],
        variants: [
          { size: 'Único', color: 'Preto', color_hex: '#050505', stock: 15 },
        ],
      },
      {
        sku: 'NRT-EX-005',
        name: 'Trench Shell Monolith Numerado',
        slug: 'trench-shell-monolith-numerado',
        description:
          'Peça de edição limitada da Coleção Monolith 2026. Parka técnica em poliamida ripstop resinada com costuras seladas, lapelas duplas e numeração individual interna.',
        category_slug: 'colecao-exclusiva',
        price_cents: 89000,
        promo_price_cents: null,
        is_new_release: 1,
        is_best_seller: 0,
        is_exclusive: 1,
        is_featured: 1,
        weight_grams: 950,
        images: [
          '/src/assets/images/editorial_promo_drop_1794521377636.jpg',
          '/src/assets/images/hero_neurotic_campaign_1794521374710.jpg',
        ],
        variants: [
          { size: 'M', color: 'Preto', color_hex: '#050505', stock: 4 },
          { size: 'G', color: 'Preto', color_hex: '#050505', stock: 3 },
          { size: 'GG', color: 'Preto', color_hex: '#050505', stock: 2 },
        ],
      },
      {
        sku: 'NRT-TS-006',
        name: 'Camiseta Essential Raw Concrete',
        slug: 'camiseta-essential-raw-concrete',
        description:
          'Camiseta minimalista em algodão egípcio 260gsm com tingimento reativo fosco, ombros deslocados e etiqueta tecida em alta definição na barra.',
        category_slug: 'camisetas',
        price_cents: 18900,
        promo_price_cents: 15900,
        is_new_release: 0,
        is_best_seller: 1,
        is_exclusive: 0,
        is_featured: 0,
        weight_grams: 310,
        images: [
          '/src/assets/images/product_tee_monolith_1794521376163.jpg',
        ],
        variants: [
          { size: 'P', color: 'Branco', color_hex: '#F4F4F5', stock: 12 },
          { size: 'M', color: 'Branco', color_hex: '#F4F4F5', stock: 16 },
          { size: 'G', color: 'Preto', color_hex: '#050505', stock: 14 },
          { size: 'GG', color: 'Preto', color_hex: '#050505', stock: 8 },
        ],
      },
      {
        sku: 'NRT-HD-007',
        name: 'Moletom Zip Architectural Double',
        slug: 'moletom-zip-architectural-double',
        description:
          'Jaqueta com zíper bidirecional metálico escovado e moletom 450gsm sem felpa. Corte estruturado com bolsos embutidos e punhos reforçados.',
        category_slug: 'moletons',
        price_cents: 47900,
        promo_price_cents: null,
        is_new_release: 0,
        is_best_seller: 1,
        is_exclusive: 1,
        is_featured: 0,
        weight_grams: 820,
        images: [
          '/src/assets/images/product_hoodie_void_1794521375019.jpg',
        ],
        variants: [
          { size: 'P', color: 'Grafite', color_hex: '#27272A', stock: 6 },
          { size: 'M', color: 'Grafite', color_hex: '#27272A', stock: 9 },
          { size: 'G', color: 'Preto', color_hex: '#050505', stock: 7 },
        ],
      },
      {
        sku: 'NRT-AC-008',
        name: 'Gorro Canelado & Corrente Steel 07',
        slug: 'gorro-canelado-corrente-steel',
        description:
          'Kit de acessórios urbanos composto por gorro fisherman em tricô canelado de algodão e corrente de elos em aço inoxidável 316L com mosquetão gravado.',
        category_slug: 'acessorios',
        price_cents: 24900,
        promo_price_cents: null,
        is_new_release: 1,
        is_best_seller: 0,
        is_exclusive: 0,
        is_featured: 0,
        weight_grams: 280,
        images: [
          '/src/assets/images/product_accessory_kit_1794521376718.jpg',
        ],
        variants: [
          { size: 'Único', color: 'Preto / Prata', color_hex: '#18181B', stock: 20 },
        ],
      },
    ];

    const insertProd = db.prepare(`
      INSERT INTO products (sku, name, slug, description, category_slug, price_cents, promo_price_cents, is_new_release, is_best_seller, is_exclusive, is_featured, weight_grams)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertImg = db.prepare(`
      INSERT INTO product_images (product_id, url, alt, sort_order) VALUES (?, ?, ?, ?)
    `);
    const insertVar = db.prepare(`
      INSERT INTO product_variants (product_id, size, color, color_hex, stock, sku_variant) VALUES (?, ?, ?, ?, ?, ?)
    `);

    const seedTx = db.transaction(() => {
      for (const item of catalog) {
        const res = insertProd.run(
          item.sku,
          item.name,
          item.slug,
          item.description,
          item.category_slug,
          item.price_cents,
          item.promo_price_cents,
          item.is_new_release,
          item.is_best_seller,
          item.is_exclusive,
          item.is_featured,
          item.weight_grams
        );
        const prodId = Number(res.lastInsertRowid);
        item.images.forEach((url, idx) => {
          insertImg.run(prodId, url, `${item.name} - Vista ${idx + 1}`, idx);
        });
        item.variants.forEach((v, idx) => {
          const skuVar = `${item.sku}-${v.size.toUpperCase()}-${idx + 1}`;
          insertVar.run(prodId, v.size, v.color, v.color_hex, v.stock, skuVar);
        });
      }
    });
    seedTx();
  }

  // Ensure uploaded Camiseta NEURÓTIC Original Crown (R$ 59,90 un. / 2 por R$ 100,00) is always seeded
  const existingCrownTee = db.prepare(`SELECT id FROM products WHERE sku = 'NRT-TS-009'`).get() as
    | { id: number }
    | undefined;

  if (!existingCrownTee) {
    const crownTx = db.transaction(() => {
      const res = db
        .prepare(
          `INSERT INTO products (
            sku, name, slug, description, category_slug, price_cents, promo_price_cents,
            bundle_qty, bundle_price_cents, is_new_release, is_best_seller, is_exclusive, is_featured, weight_grams
          ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, 1, 1, 0, 1, 280)`
        )
        .run(
          'NRT-TS-009',
          'Camiseta NEURÓTIC Original Crown',
          'camiseta-neurotic-original-crown',
          'Camiseta NEURÓTIC Original em malha 100% algodão macia e encorpada, com estampa frontal do emblema N coroado e etiqueta bordada aplicada na barra. Moda de rua autêntica disponível nas cores Branca e Preta — R$ 59,90 a unidade ou 2 por R$ 100,00 (desconto automático na sacola).',
          'camisetas',
          5990,
          2,
          10000
        );
      const pid = Number(res.lastInsertRowid);
      db.prepare(`INSERT INTO product_images (product_id, url, alt, sort_order) VALUES (?, ?, ?, 0)`).run(
        pid,
        '/assets/aistudio/1794536732877_29f13550.jpg',
        'Camiseta NEURÓTIC Original Crown Branca e Preta'
      );

      const crownVariants = [
        { size: 'P', color: 'Branco', color_hex: '#FFFFFF', stock: 15 },
        { size: 'M', color: 'Branco', color_hex: '#FFFFFF', stock: 20 },
        { size: 'G', color: 'Branco', color_hex: '#FFFFFF', stock: 18 },
        { size: 'GG', color: 'Branco', color_hex: '#FFFFFF', stock: 12 },
        { size: 'P', color: 'Preto', color_hex: '#050505', stock: 15 },
        { size: 'M', color: 'Preto', color_hex: '#050505', stock: 20 },
        { size: 'G', color: 'Preto', color_hex: '#050505', stock: 18 },
        { size: 'GG', color: 'Preto', color_hex: '#050505', stock: 12 },
      ];
      const insVar = db.prepare(
        `INSERT INTO product_variants (product_id, size, color, color_hex, stock, sku_variant) VALUES (?, ?, ?, ?, ?, ?)`
      );
      crownVariants.forEach((v, idx) => {
        insVar.run(pid, v.size, v.color, v.color_hex, v.stock, `NRT-TS-009-${v.size}-${idx + 1}`);
      });
    });
    crownTx();
  }

  // Ensure uploaded Camiseta NEURÓTIC Original Swoosh NRTC (R$ 59,90 un. / 2 por R$ 100,00) is seeded
  const existingSwooshTee = db.prepare(`SELECT id FROM products WHERE sku = 'NRT-TS-010'`).get() as
    | { id: number }
    | undefined;

  if (!existingSwooshTee) {
    const swooshTx = db.transaction(() => {
      const res = db
        .prepare(
          `INSERT INTO products (
            sku, name, slug, description, category_slug, price_cents, promo_price_cents,
            bundle_qty, bundle_price_cents, is_new_release, is_best_seller, is_exclusive, is_featured, weight_grams
          ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, 1, 1, 0, 1, 280)`
        )
        .run(
          'NRT-TS-010',
          'Camiseta NEURÓTIC Original Swoosh NRTC',
          'camiseta-neurotic-original-swoosh-nrtc',
          'Camiseta NEURÓTIC Original branca em algodão macio com estampa frontal NEURÓTIC + monograma NRTC, detalhe NRTC nas costas e etiqueta tecida na barra. Moda de rua autêntica — R$ 59,90 a unidade ou 2 por R$ 100,00 (pode combinar com outras camisetas da promoção).',
          'camisetas',
          5990,
          2,
          10000
        );
      const pid = Number(res.lastInsertRowid);
      db.prepare(`INSERT INTO product_images (product_id, url, alt, sort_order) VALUES (?, ?, ?, 0)`).run(
        pid,
        '/assets/aistudio/IMG-20261112-WA0037_686f5662.jpg',
        'Camiseta NEURÓTIC Original Swoosh NRTC'
      );

      const swooshVariants = [
        { size: 'P', color: 'Branco', color_hex: '#FFFFFF', stock: 15 },
        { size: 'M', color: 'Branco', color_hex: '#FFFFFF', stock: 20 },
        { size: 'G', color: 'Branco', color_hex: '#FFFFFF', stock: 18 },
        { size: 'GG', color: 'Branco', color_hex: '#FFFFFF', stock: 12 },
      ];
      const insVar = db.prepare(
        `INSERT INTO product_variants (product_id, size, color, color_hex, stock, sku_variant) VALUES (?, ?, ?, ?, ?, ?)`
      );
      swooshVariants.forEach((v, idx) => {
        insVar.run(pid, v.size, v.color, v.color_hex, v.stock, `NRT-TS-010-${v.size}-${idx + 1}`);
      });
    });
    swooshTx();
  }

  // Ensure new drop tee (1794537828478_76c6af10.jpg) at R$ 59,99 / 2 por R$ 100,00 is always available idempotently
  const trapRacingTee = db.prepare(`SELECT id FROM products WHERE sku = ?`).get('NRT-TS-011') as
    | { id: number }
    | undefined;
  if (!trapRacingTee) {
    const trapTx = db.transaction(() => {
      const res = db
        .prepare(`
          INSERT INTO products
            (sku, name, slug, description, category_slug, price_cents, promo_price_cents, bundle_qty, bundle_price_cents, weight_grams, is_new_release, is_best_seller, is_exclusive, is_featured, active)
          VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, 280, 1, 1, 0, 1, 1)
        `)
        .run(
          'NRT-TS-011',
          'Camiseta NEURÓTIC Original Racing',
          'camiseta-neurotic-original-racing',
          'Camiseta NEURÓTIC Original branca em algodão penteado com estampa frontal geométrica multicolorida NEURÓTIC Original e etiqueta tecida na barra. Moda de rua — R$ 59,99 a unidade ou 2 por R$ 100,00 (pode combinar com outras camisetas da promoção).',
          'camisetas',
          5999,
          2,
          10000
        );
      const pid = Number(res.lastInsertRowid);
      db.prepare(`INSERT INTO product_images (product_id, url, alt, sort_order) VALUES (?, ?, ?, 0)`).run(
        pid,
        '/assets/aistudio/1794537828478_76c6af10.jpg',
        'Camiseta NEURÓTIC Original Racing'
      );

      const racingVariants = [
        { size: 'P', color: 'Branco', color_hex: '#FFFFFF', stock: 15 },
        { size: 'M', color: 'Branco', color_hex: '#FFFFFF', stock: 20 },
        { size: 'G', color: 'Branco', color_hex: '#FFFFFF', stock: 18 },
        { size: 'GG', color: 'Branco', color_hex: '#FFFFFF', stock: 12 },
      ];
      const insVar = db.prepare(
        `INSERT INTO product_variants (product_id, size, color, color_hex, stock, sku_variant) VALUES (?, ?, ?, ?, ?, ?)`
      );
      racingVariants.forEach((v, idx) => {
        insVar.run(pid, v.size, v.color, v.color_hex, v.stock, `NRT-TS-011-${v.size}-${idx + 1}`);
      });
    });
    trapTx();
  }

  // Ensure model drop tee (1794537711775_9ee6a5e7.jpg) at R$ 59,90 / 2 por R$ 100,00 is always available idempotently
  const trapModelTee = db.prepare(`SELECT id FROM products WHERE sku = ?`).get('NRT-TS-012') as
    | { id: number }
    | undefined;
  if (!trapModelTee) {
    const trapModelTx = db.transaction(() => {
      const res = db
        .prepare(`
          INSERT INTO products
            (sku, name, slug, description, category_slug, price_cents, promo_price_cents, bundle_qty, bundle_price_cents, weight_grams, is_new_release, is_best_seller, is_exclusive, is_featured, active)
          VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, 280, 1, 1, 0, 1, 1)
        `)
        .run(
          'NRT-TS-012',
          'Camiseta NEURÓTIC Original Trap NRTC',
          'camiseta-neurotic-original-trap-nrtc',
          'Camiseta NEURÓTIC Original branca em algodão macio com estampa frontal NEURÓTIC + monograma NRTC, detalhe NRTC nas costas e etiqueta tecida na barra. Moda de rua — R$ 59,90 a unidade ou 2 por R$ 100,00 (pode combinar com outras camisetas da promoção).',
          'camisetas',
          5990,
          2,
          10000
        );
      const pid = Number(res.lastInsertRowid);
      db.prepare(`INSERT INTO product_images (product_id, url, alt, sort_order) VALUES (?, ?, ?, 0)`).run(
        pid,
        '/assets/aistudio/1794537711775_9ee6a5e7.jpg',
        'Camiseta NEURÓTIC Original Trap NRTC'
      );

      const modelVariants = [
        { size: 'P', color: 'Branco', color_hex: '#FFFFFF', stock: 15 },
        { size: 'M', color: 'Branco', color_hex: '#FFFFFF', stock: 20 },
        { size: 'G', color: 'Branco', color_hex: '#FFFFFF', stock: 18 },
        { size: 'GG', color: 'Branco', color_hex: '#FFFFFF', stock: 12 },
      ];
      const insVar = db.prepare(
        `INSERT INTO product_variants (product_id, size, color, color_hex, stock, sku_variant) VALUES (?, ?, ?, ?, ?, ?)`
      );
      modelVariants.forEach((v, idx) => {
        insVar.run(pid, v.size, v.color, v.color_hex, v.stock, `NRT-TS-012-${v.size}-${idx + 1}`);
      });
    });
    trapModelTx();
  }

  // Enrich NRT-TS-011 gallery with model editorial shots if only 1 image exists
  const racingProdRow = db.prepare(`SELECT id FROM products WHERE sku = ?`).get('NRT-TS-011') as
    | { id: number }
    | undefined;
  if (racingProdRow) {
    const imgCount = (
      db.prepare(`SELECT COUNT(*) AS cnt FROM product_images WHERE product_id = ?`).get(racingProdRow.id) as { cnt: number }
    ).cnt;
    if (imgCount <= 1) {
      const insExtraImg = db.prepare(
        `INSERT INTO product_images (product_id, url, alt, sort_order) VALUES (?, ?, ?, ?)`
      );
      [
        '/assets/aistudio/Screenshot_2026-12-03-12-57-15-093-edit_com.android.chrome_1da05549.jpg',
        '/assets/aistudio/Screenshot_2026-12-03-12-55-44-726-edit_com.android.chrome_d04064aa.jpg',
        '/assets/aistudio/Screenshot_2026-12-03-12-55-24-840-edit_com.android.chrome_49a75a78.jpg',
      ].forEach((url, i) => {
        insExtraImg.run(racingProdRow.id, url, 'Camiseta NEURÓTIC Original Racing — detalhe e uso', i + 1);
      });
    }
  }

  // Ensure Regata NEURÓTIC Coleção Verão (NRT-TS-013) at R$ 59,99 / 2 por R$ 100,00
  const regataVerao = db.prepare(`SELECT id FROM products WHERE sku = ?`).get('NRT-TS-013') as
    | { id: number }
    | undefined;
  if (!regataVerao) {
    const regataTx = db.transaction(() => {
      const res = db
        .prepare(`
          INSERT INTO products
            (sku, name, slug, description, category_slug, price_cents, promo_price_cents, bundle_qty, bundle_price_cents, weight_grams, is_new_release, is_best_seller, is_exclusive, is_featured, active)
          VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, 220, 1, 1, 0, 1, 1)
        `)
        .run(
          'NRT-TS-013',
          'Regata NEURÓTIC Coleção Verão NRC',
          'regata-neurotic-colecao-verao-nrc',
          'Regata NEURÓTIC branca leve e respirável da Coleção Verão com estampa NRC frontal e etiqueta tecida Original 2020 na barra. R$ 59,99 a unidade ou 2 por R$ 100,00 (combina com todas as camisetas da promoção).',
          'camisetas',
          5999,
          2,
          10000
        );
      const pid = Number(res.lastInsertRowid);
      db.prepare(`INSERT INTO product_images (product_id, url, alt, sort_order) VALUES (?, ?, ?, 0)`).run(
        pid,
        '/assets/aistudio/IMG-20261126-WA0033_a48161f2.jpg',
        'Regata NEURÓTIC Coleção Verão NRC'
      );
      const insVar = db.prepare(
        `INSERT INTO product_variants (product_id, size, color, color_hex, stock, sku_variant) VALUES (?, ?, ?, ?, ?, ?)`
      );
      ['P', 'M', 'G', 'GG'].forEach((sz, idx) => {
        insVar.run(pid, sz, 'Branco', '#FFFFFF', 15, `NRT-TS-013-${sz}-${idx + 1}`);
      });
    });
    regataTx();
  }

  // Ensure Camiseta NEURÓTIC Coroa N Preto (NRT-TS-014) at R$ 59,99 / 2 por R$ 100,00
  const blackCrownTee = db.prepare(`SELECT id FROM products WHERE sku = ?`).get('NRT-TS-014') as
    | { id: number }
    | undefined;
  if (!blackCrownTee) {
    const blackCrownTx = db.transaction(() => {
      const res = db
        .prepare(`
          INSERT INTO products
            (sku, name, slug, description, category_slug, price_cents, promo_price_cents, bundle_qty, bundle_price_cents, weight_grams, is_new_release, is_best_seller, is_exclusive, is_featured, active)
          VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, 280, 1, 1, 0, 1, 1)
        `)
        .run(
          'NRT-TS-014',
          'Camiseta NEURÓTIC Coroa N Preto',
          'camiseta-neurotic-coroa-n-preto',
          'Camiseta preta NEURÓTIC com emblema Coroa N branco no peito e na manga. Algodão confortável para o dia a dia — R$ 59,99 a unidade ou 2 por R$ 100,00 (combina com outras camisetas/regatas da promoção).',
          'camisetas',
          5999,
          2,
          10000
        );
      const pid = Number(res.lastInsertRowid);
      const insImg = db.prepare(`INSERT INTO product_images (product_id, url, alt, sort_order) VALUES (?, ?, ?, ?)`);
      [
        '/assets/aistudio/Screenshot_2026-12-03-12-57-02-437-edit_com.android.chrome_2d8237ae.jpg',
        '/assets/aistudio/Screenshot_2026-12-03-12-54-51-918-edit_com.android.chrome_7016ec19.jpg',
        '/assets/aistudio/5-RNF_5152_b29550e2.jpg',
      ].forEach((url, i) => insImg.run(pid, url, 'Camiseta NEURÓTIC Coroa N Preto', i));

      const insVar = db.prepare(
        `INSERT INTO product_variants (product_id, size, color, color_hex, stock, sku_variant) VALUES (?, ?, ?, ?, ?, ?)`
      );
      ['P', 'M', 'G', 'GG'].forEach((sz, idx) => {
        insVar.run(pid, sz, 'Preto', '#050505', 18, `NRT-TS-014-${sz}-${idx + 1}`);
      });
    });
    blackCrownTx();
  }

  // Ensure Camiseta / Cropped NEURÓTIC Splash NRC Vermelho (NRT-TS-015) at R$ 59,99 / 2 por R$ 100,00
  const redSplashTee = db.prepare(`SELECT id FROM products WHERE sku = ?`).get('NRT-TS-015') as
    | { id: number }
    | undefined;
  if (!redSplashTee) {
    const redSplashTx = db.transaction(() => {
      const res = db
        .prepare(`
          INSERT INTO products
            (sku, name, slug, description, category_slug, price_cents, promo_price_cents, bundle_qty, bundle_price_cents, weight_grams, is_new_release, is_best_seller, is_exclusive, is_featured, active)
          VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, 260, 1, 1, 0, 1, 1)
        `)
        .run(
          'NRT-TS-015',
          'Camiseta / Cropped NEURÓTIC Splash NRC Vermelho',
          'camiseta-cropped-neurotic-splash-nrc-vermelho',
          'Peça preta NEURÓTIC com estampa NRC vermelho em destaque e etiqueta lateral original 2020. Disponível em corte camiseta/cropped — R$ 59,99 a unidade ou 2 por R$ 100,00.',
          'camisetas',
          5999,
          2,
          10000
        );
      const pid = Number(res.lastInsertRowid);
      const insImg = db.prepare(`INSERT INTO product_images (product_id, url, alt, sort_order) VALUES (?, ?, ?, ?)`);
      [
        '/assets/aistudio/Screenshot_2026-12-03-12-56-33-278-edit_com.android.chrome_1705c2b0.jpg',
        '/assets/aistudio/Screenshot_2026-12-03-12-56-44-287-edit_com.android.chrome_8b903e78.jpg',
        '/assets/aistudio/Screenshot_2026-12-03-12-56-18-259-edit_com.android.chrome_ed2a2b13.jpg',
        '/assets/aistudio/Screenshot_2026-12-03-12-55-08-033-edit_com.android.chrome_4df68d51.jpg',
      ].forEach((url, i) => insImg.run(pid, url, 'Camiseta / Cropped NEURÓTIC Splash NRC Vermelho', i));

      const insVar = db.prepare(
        `INSERT INTO product_variants (product_id, size, color, color_hex, stock, sku_variant) VALUES (?, ?, ?, ?, ?, ?)`
      );
      ['P', 'M', 'G', 'GG'].forEach((sz, idx) => {
        insVar.run(pid, sz, 'Preto / Estampa Vermelha', '#050505', 16, `NRT-TS-015-${sz}-${idx + 1}`);
      });
    });
    redSplashTx();
  }

  // Ensure Chapéu Bucket Hat NEURÓTIC Original 2020 (NRT-AC-016) at R$ 75,00
  const bucketHatProd = db.prepare(`SELECT id FROM products WHERE sku = ?`).get('NRT-AC-016') as
    | { id: number }
    | undefined;
  const bucketCloseUpImg = '/assets/aistudio/Screenshot_2026-11-26-17-02-54-848-edit_com.android.chrome_c711006e.jpg';
  if (!bucketHatProd) {
    const bucketTx = db.transaction(() => {
      const res = db
        .prepare(`
          INSERT INTO products
            (sku, name, slug, description, category_slug, price_cents, promo_price_cents, bundle_qty, bundle_price_cents, weight_grams, is_new_release, is_best_seller, is_exclusive, is_featured, active)
          VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 180, 1, 1, 0, 1, 1)
        `)
        .run(
          'NRT-AC-016',
          'Chapéu Bucket Hat NEURÓTIC 2020',
          'chapeu-bucket-hat-neurotic-2020',
          'Chapéu Bucket Hat oficial NEURÓTIC com patch bordado Original Desde 2020 e forro xadrez interno. Acabamento premium streetwear — disponível nas cores Vermelho, Preto e Xadrez Bege.',
          'acessorios',
          7500
        );
      const pid = Number(res.lastInsertRowid);
      const insImg = db.prepare(`INSERT INTO product_images (product_id, url, alt, sort_order) VALUES (?, ?, ?, ?)`);
      [
        '/assets/aistudio/Screenshot_2026-12-03-12-56-01-585-edit_com.android.chrome_92bf10e6.jpg',
        bucketCloseUpImg,
        '/assets/aistudio/Screenshot_2026-12-03-12-57-02-437-edit_com.android.chrome_2d8237ae.jpg',
        '/assets/aistudio/Screenshot_2026-12-03-12-57-31-411-edit_com.android.chrome_16a32721.jpg',
        '/assets/aistudio/Screenshot_2026-12-03-12-55-08-033-edit_com.android.chrome_4df68d51.jpg',
      ].forEach((url, i) => insImg.run(pid, url, 'Chapéu Bucket Hat NEURÓTIC 2020', i));

      const insVar = db.prepare(
        `INSERT INTO product_variants (product_id, size, color, color_hex, stock, sku_variant) VALUES (?, ?, ?, ?, ?, ?)`
      );
      [
        { color: 'Vermelho', hex: '#B91C1C', stock: 15 },
        { color: 'Preto', hex: '#050505', stock: 15 },
        { color: 'Xadrez Bege', hex: '#A1887F', stock: 12 },
      ].forEach((v, idx) => {
        insVar.run(pid, 'Único', v.color, v.hex, v.stock, `NRT-AC-016-UN-${idx + 1}`);
      });
    });
    bucketTx();
  } else {
    const hasCloseUp = db
      .prepare(`SELECT id FROM product_images WHERE product_id = ? AND url = ?`)
      .get(bucketHatProd.id, bucketCloseUpImg);
    if (!hasCloseUp) {
      db.prepare(`INSERT INTO product_images (product_id, url, alt, sort_order) VALUES (?, ?, ?, 4)`).run(
        bucketHatProd.id,
        bucketCloseUpImg,
        'Chapéu Bucket Hat NEURÓTIC 2020 — Grafite e Vermelho'
      );
    }
  }

  // Seed Public Welcome Coupon
  db.prepare(`
    INSERT OR IGNORE INTO coupons (code, type, value, min_order_cents, max_uses, description, active)
    VALUES ('NEUROTIC10', 'percent', 10, 15000, 1000, 'Cupom de boas-vindas NEURÓTIC — 10% OFF acima de R$ 150', 1)
  `).run();
}

export function logSecurityEvent(
  eventType: string,
  userId: number | null,
  ipAddress: string,
  userAgent: string,
  details: Record<string, unknown> = {}
): void {
  try {
    db.prepare(`
      INSERT INTO security_logs (event_type, user_id, ip_address, user_agent, details_json)
      VALUES (?, ?, ?, ?, ?)
    `).run(eventType, userId, ipAddress.slice(0, 100), userAgent.slice(0, 255), JSON.stringify(details));
  } catch (err) {
    console.error('Failed to write security log:', err);
  }
}

export async function createDatabaseBackup(createdBy = 'system'): Promise<{
  id: number;
  filename: string;
  size_bytes: number;
  created_at: string;
}> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `neurotic-backup-${stamp}-${crypto.randomBytes(3).toString('hex')}.db`;
  const dest = path.join(BACKUP_DIR, filename);
  await db.backup(dest);
  const stats = fs.statSync(dest);
  const res = db
    .prepare(`INSERT INTO backups (filename, size_bytes, created_by) VALUES (?, ?, ?)`)
    .run(filename, stats.size, createdBy);

  // Retain latest 14 backups on disk
  const oldBackups = db
    .prepare(`SELECT id, filename FROM backups ORDER BY id DESC LIMIT -1 OFFSET 14`)
    .all() as Array<{ id: number; filename: string }>;
  for (const b of oldBackups) {
    const filePath = path.join(BACKUP_DIR, b.filename);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    db.prepare(`DELETE FROM backups WHERE id = ?`).run(b.id);
  }

  return {
    id: Number(res.lastInsertRowid),
    filename,
    size_bytes: stats.size,
    created_at: new Date().toISOString(),
  };
}

export function getBackupFilePath(filename: string): string | null {
  const safeName = path.basename(filename);
  const fullPath = path.join(BACKUP_DIR, safeName);
  if (!fullPath.startsWith(BACKUP_DIR) || !fs.existsSync(fullPath)) return null;
  return fullPath;
}

export function getLoyaltyTier(lifetimePoints: number): {
  name: 'Member' | 'Obsidian' | 'Monolith';
  multiplier: number;
  nextTier: string | null;
  pointsToNext: number;
  perk: string;
} {
  if (lifetimePoints >= 3000) {
    return {
      name: 'Monolith',
      multiplier: 1.5,
      nextTier: null,
      pointsToNext: 0,
      perk: '1.5x pontos + Frete grátis em todos os pedidos + Drops antecipados',
    };
  }
  if (lifetimePoints >= 1000) {
    return {
      name: 'Obsidian',
      multiplier: 1.25,
      nextTier: 'Monolith',
      pointsToNext: 3000 - lifetimePoints,
      perk: '1.25x pontos + Frete grátis a partir de R$ 299',
    };
  }
  return {
    name: 'Member',
    multiplier: 1.0,
    nextTier: 'Obsidian',
    pointsToNext: 1000 - lifetimePoints,
    perk: '1 ponto por R$ 1,00 gasto — troque por cupons exclusivos',
  };
}

export const LOYALTY_REWARD_CATALOG = [
  {
    id: 'reward_10_off',
    title: 'Cupom 10% OFF',
    description: 'Desconto de 10% em qualquer peça do catálogo NEURÓTIC.',
    points_cost: 200,
    type: 'percent' as const,
    value: 10,
    min_order_cents: 15000,
  },
  {
    id: 'reward_free_ship',
    title: 'Cupom Frete Grátis Nacional',
    description: 'Zera o valor do frete PAC/Express em seu próximo pedido.',
    points_cost: 300,
    type: 'free_shipping' as const,
    value: 0,
    min_order_cents: 0,
  },
  {
    id: 'reward_50_brl',
    title: 'Vale R$ 50,00 OFF',
    description: 'Abatimento direto de R$ 50,00 para compras acima de R$ 250.',
    points_cost: 450,
    type: 'fixed' as const,
    value: 5000,
    min_order_cents: 25000,
  },
  {
    id: 'reward_20_off',
    title: 'Cupom Black 20% OFF',
    description: 'Desconto exclusivo de 20% em todo o carrinho.',
    points_cost: 800,
    type: 'percent' as const,
    value: 20,
    min_order_cents: 20000,
  },
];
