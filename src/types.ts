export interface ProductImage {
  id: number;
  product_id: number;
  url: string;
  alt: string;
  sort_order: number;
}

export interface ProductVariant {
  id: number;
  product_id: number;
  size: string;
  color: string;
  color_hex: string;
  stock: number;
  sku_variant: string;
}

export interface Product {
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
  is_new_release: boolean;
  is_best_seller: boolean;
  is_exclusive: boolean;
  is_featured: boolean;
  active: boolean;
  weight_grams: number;
  images: ProductImage[];
  variants: ProductVariant[];
  total_stock: number;
  review_count: number;
  avg_rating: number;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string;
  sort_order: number;
}

export interface LoyaltyTier {
  name: 'Member' | 'Obsidian' | 'Monolith';
  multiplier: number;
  nextTier: string | null;
  pointsToNext: number;
  perk: string;
}

export interface UserProfile {
  id: number;
  name: string;
  email: string;
  role: 'customer' | 'admin';
  phone?: string;
  masked_cpf?: string;
  loyalty_points: number;
  lifetime_points: number;
  tier: LoyaltyTier;
}

export interface CartItem {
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

export interface CartState {
  items: CartItem[];
  total_quantity: number;
  subtotal_cents: number;
  total_weight_grams: number;
  bundle_discount_cents: number;
  coupon_discount_cents: number;
  discount_cents: number;
  free_shipping_eligible: boolean;
  coupon: {
    id: number;
    code: string;
    type: 'percent' | 'fixed' | 'free_shipping';
    value: number;
    description: string;
  } | null;
  coupon_error: string | null;
}

export interface ShippingQuote {
  id: string;
  carrier: string;
  service: string;
  price_cents: number;
  eta_days: number;
  provider: 'melhor_envio' | 'correios_estimado' | 'atelier_retirada';
}

export interface Review {
  id: number;
  product_id: number;
  rating: number;
  comment: string;
  photo_url?: string;
  verified_purchase: number;
  created_at: string;
  author_name: string;
  product_name?: string;
  product_slug?: string;
}

export interface BootstrapData {
  settings: Record<string, string>;
  categories: Category[];
  user: UserProfile | null;
  favorites: number[];
  cart: CartState;
  geo?: {
    country_code: string | null;
    detected_locale: string;
  };
  integrations: {
    mercado_pago_live: boolean;
    melhor_envio_live: boolean;
    gemini_configured: boolean;
    ga4_id: string;
    gtm_id: string;
    meta_pixel_id: string;
  };
}
