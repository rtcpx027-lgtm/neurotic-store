import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Heart,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Tag,
  Truck,
} from 'lucide-react';
import { apiFetch, formatBRL } from './lib/api';
import type { BootstrapData, Product, Review } from './types';
import { Header } from './components/Header';
import { ProductDetailModal } from './components/ProductDetailModal';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutView } from './components/CheckoutView';
import { AccountModal } from './components/AccountModal';
import { AdminPanel } from './components/AdminPanel';
import { AssistantAndWhatsApp } from './components/AssistantAndWhatsApp';
import { FooterAndLegal } from './components/FooterAndLegal';
import { PhotoCarouselGallery } from './components/PhotoCarouselGallery';

type ActiveView = 'storefront' | 'checkout' | 'admin' | 'not_found';

export default function App() {
  const [bootstrap, setBootstrap] = useState<BootstrapData | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [highlightReviews, setHighlightReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Navigation & Modal states
  const [view, setView] = useState<ActiveView>(() => {
    const p = window.location.pathname;
    if (p === '/admin') return 'admin';
    if (p === '/checkout') return 'checkout';
    if (p !== '/' && p !== '') return 'not_found';
    return 'storefront';
  });
  const [selectedProductSlug, setSelectedProductSlug] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('produto');
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountTab, setAccountTab] = useState<string>('overview');
  const [trackingOpen, setTrackingOpen] = useState(false);
  const [heroSlideIdx, setHeroSlideIdx] = useState(0);
  const [directCheckoutItems, setDirectCheckoutItems] = useState<
    Array<{ product_id: number; variant_id: number; quantity: number }> | null
  >(null);

  // Catalog Filters
  const [activeCollection, setActiveCollection] = useState<string>('todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [sizeFilter, setSizeFilter] = useState('');
  const [colorFilter, setColorFilter] = useState('');
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [maxPriceReais, setMaxPriceReais] = useState<number>(1000);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  // Newsletter state
  const [newsEmail, setNewsEmail] = useState('');
  const [newsConsent, setNewsConsent] = useState(true);
  const [newsNotice, setNewsNotice] = useState('');

  const loadStorefront = useCallback(async () => {
    try {
      const [boot, prods, revs] = await Promise.all([
        apiFetch<BootstrapData>('/api/bootstrap'),
        apiFetch<{ products: Product[] }>('/api/products'),
        apiFetch<{ reviews: Review[] }>('/api/reviews/highlights'),
      ]);
      setBootstrap(boot);
      setProducts(prods.products);
      setHighlightReviews(revs.reviews);
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Erro ao carregar a loja NEURÓTIC.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStorefront();
  }, [loadStorefront]);

  // Keep browser URL synced cleanly
  useEffect(() => {
    const pathMap: Record<ActiveView, string> = {
      storefront: '/',
      checkout: '/checkout',
      admin: '/admin',
      not_found: window.location.pathname,
    };
    if (view !== 'not_found' && window.location.pathname !== pathMap[view]) {
      window.history.replaceState({}, '', pathMap[view]);
    }
  }, [view]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (activeCollection === 'lancamentos' && !p.is_new_release) return false;
      else if (activeCollection === 'mais-vendidos' && !p.is_best_seller) return false;
      else if (
        activeCollection === 'colecao-exclusiva' &&
        !p.is_exclusive &&
        p.category_slug !== 'colecao-exclusiva'
      )
        return false;
      else if (
        !['todos', 'lancamentos', 'mais-vendidos', 'colecao-exclusiva'].includes(activeCollection) &&
        p.category_slug !== activeCollection
      ) {
        return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const match =
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.category_slug.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q);
        if (!match) return false;
      }

      if (sizeFilter && !p.variants.some((v) => v.size === sizeFilter && v.stock > 0)) return false;
      if (colorFilter && !p.variants.some((v) => v.color.toLowerCase().includes(colorFilter.toLowerCase()) && v.stock > 0))
        return false;
      if (onlyInStock && p.total_stock <= 0) return false;

      const effectiveReais = (p.promo_price_cents ?? p.price_cents) / 100;
      if (effectiveReais > maxPriceReais) return false;

      return true;
    });
  }, [products, activeCollection, searchQuery, sizeFilter, colorFilter, onlyInStock, maxPriceReais]);

  const handleNavigateSection = (sectionId: string, preset?: string) => {
    if (view !== 'storefront') {
      setView('storefront');
    }
    if (preset) {
      setActiveCollection(preset);
    }
    setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  const handleAddToCart = async (productId: number, variantId: number, quantity: number) => {
    const res = await apiFetch<{ cart: BootstrapData['cart'] }>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ product_id: productId, variant_id: variantId, quantity }),
    });
    setBootstrap((prev) => (prev ? { ...prev, cart: res.cart } : prev));
    setCartOpen(true);
  };

  const handleDirectBuy = (product: Product, variantId?: number, quantity = 1) => {
    const chosen =
      (variantId ? product.variants.find((v) => v.id === variantId && v.stock > 0) : null) ||
      product.variants.find((v) => v.stock > 0);
    if (!chosen) {
      setSelectedProductSlug(product.slug);
      return;
    }
    setDirectCheckoutItems([
      { product_id: product.id, variant_id: chosen.id, quantity: Math.min(quantity, chosen.stock) },
    ]);
    setSelectedProductSlug(null);
    setCartOpen(false);
    setView('checkout');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUpdateCartQuantity = async (itemId: number, quantity: number) => {
    const res = await apiFetch<{ cart: BootstrapData['cart'] }>(`/api/cart/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    });
    setBootstrap((prev) => (prev ? { ...prev, cart: res.cart } : prev));
  };

  const handleRemoveCartItem = async (itemId: number) => {
    const res = await apiFetch<{ cart: BootstrapData['cart'] }>(`/api/cart/items/${itemId}`, {
      method: 'DELETE',
    });
    setBootstrap((prev) => (prev ? { ...prev, cart: res.cart } : prev));
  };

  const handleApplyCoupon = async (code: string | null) => {
    const res = await apiFetch<{ cart: BootstrapData['cart'] }>('/api/cart/coupon', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
    setBootstrap((prev) => (prev ? { ...prev, cart: res.cart } : prev));
  };

  const handleToggleFavorite = async (productId: number) => {
    if (!bootstrap?.user) {
      setAccountTab('favorites');
      setAccountOpen(true);
      return;
    }
    const res = await apiFetch<{ favorites: number[] }>('/api/favorites/toggle', {
      method: 'POST',
      body: JSON.stringify({ product_id: productId }),
    });
    setBootstrap((prev) => (prev ? { ...prev, favorites: res.favorites } : prev));
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-white text-[#141414]">
        <span className="font-display text-3xl font-extrabold tracking-[0.22em]">NEURÓTIC</span>
        <p className="mt-2 text-xs uppercase tracking-widest text-[#666666]">Carregando coleção...</p>
      </div>
    );
  }

  if (loadError || !bootstrap) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-white p-6 text-center text-[#141414]">
        <h1 className="font-display text-3xl font-extrabold tracking-tight">NEURÓTIC</h1>
        <p className="mt-3 text-sm text-[#666666]">{loadError || 'Não foi possível conectar ao servidor.'}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-6 bg-[#141414] px-6 py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#333333]"
        >
          Tentar Novamente
        </button>
      </div>
    );
  }

  if (view === 'not_found') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-white p-6 text-center text-[#141414]">
        <p className="font-mono text-xs uppercase tracking-widest text-[#666666]">Erro 404</p>
        <h1 className="mt-2 font-display text-4xl font-extrabold tracking-tight">Página Não Encontrada</h1>
        <p className="mt-3 max-w-md text-sm text-[#666666]">
          O endereço solicitado não existe ou foi movido para outro drop da coleção NEURÓTIC.
        </p>
        <button
          type="button"
          onClick={() => setView('storefront')}
          className="mt-6 bg-[#141414] px-6 py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#333333]"
        >
          Voltar para a Loja
        </button>
      </div>
    );
  }

  if (view === 'admin') {
    return (
      <AdminPanel
        user={bootstrap.user}
        onBack={() => setView('storefront')}
        onStoreChanged={loadStorefront}
      />
    );
  }

  const settings = bootstrap.settings;
  const heroSlides = [
    {
      image: settings.hero_image || '/assets/aistudio/5-RNF_5152_b29550e2.jpg',
      alt: 'Campanha Oficial NEURÓTIC Streetwear',
      title: settings.hero_title || 'MODA DE RUA ORIGINAL',
      subtitle: settings.hero_subtitle || 'Camisetas R$ 59,99 · 2 por R$ 100 · Bucket Hat R$ 75',
      cta: settings.hero_cta || 'COMPRAR AGORA',
      target: 'catalogo' as const,
      preset: 'todos',
    },
    {
      image: settings.promo_banner_image || '/assets/aistudio/7-RNF_5141_resized_657d723a.jpg',
      alt: 'Tropa NEURÓTIC — Coleção Brasil Europa',
      title: settings.promo_banner_title || 'TROPA NEURÓTIC 2026',
      subtitle: 'Da comunidade de Itararé/ES para o circuito internacional',
      cta: 'CONFERIR GALERIA',
      target: 'galeria-neurotic' as const,
      preset: undefined,
    },
  ];
  const activeHero = heroSlides[heroSlideIdx % heroSlides.length];

  return (
    <div id="top" className="min-h-screen bg-white text-[#141414]">
      <Header
        cartCount={bootstrap.cart.total_quantity}
        favoritesCount={bootstrap.favorites.length}
        userName={bootstrap.user?.name}
        userRole={bootstrap.user?.role}
        searchQuery={searchQuery}
        onSearchChange={(q) => {
          setSearchQuery(q);
        }}
        onNavigateSection={handleNavigateSection}
        onOpenSearch={() => handleNavigateSection('catalogo')}
        onOpenAccount={(tab) => {
          setAccountTab(tab || 'overview');
          setAccountOpen(true);
        }}
        onOpenAdmin={() => setView('admin')}
        onOpenCart={() => setCartOpen(true)}
        onOpenTracking={() => setTrackingOpen(true)}
      />

      {view === 'checkout' ? (
        <CheckoutView
          cart={bootstrap.cart}
          user={bootstrap.user}
          products={products}
          directItems={directCheckoutItems}
          onUpdateDirectItems={setDirectCheckoutItems}
          mercadoPagoLive={bootstrap.integrations.mercado_pago_live}
          onBack={() => {
            setDirectCheckoutItems(null);
            setView('storefront');
          }}
          onOrderCompleted={async () => {
            setDirectCheckoutItems(null);
            await loadStorefront();
          }}
        />
      ) : (
        <main>
          {/* 1. CLEAN STORE V2 STUDIO GRAY HERO + FLOATING BLACK BOX */}
          <section className="relative border-b border-[#E5E5E5] bg-gradient-to-r from-[#E3E3E3] via-[#F2F2F2] to-[#DCDCDC]">
            <div className="mx-auto grid max-w-[1440px] grid-cols-1 lg:grid-cols-12 items-center">
              {/* Campaign Model Photography */}
              <div className="lg:col-span-6 relative h-[320px] sm:h-[400px] lg:h-[460px] overflow-hidden bg-[#EAEAEA]">
                <img
                  src={activeHero.image}
                  alt={activeHero.alt}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-[center_18%]"
                />
              </div>

              {/* Centered Solid Black Framed Card (Clean Store V2 Signature) */}
              <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10 lg:p-14">
                <div className="w-full max-w-md bg-[#141414] p-7 sm:p-10 text-center text-white border border-white/25 outline outline-4 outline-[#141414] shadow-xl">
                  <div className="flex items-center justify-center gap-3 mb-4">
                    <img
                      src="/assets/aistudio/IMG-20261112-WA0019_4924fc8c.jpg"
                      alt="Brasão Coroa N NEURÓTIC"
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 object-contain invert mix-blend-screen"
                    />
                  </div>
                  <h1 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-[0.14em] leading-tight">
                    {activeHero.title}
                  </h1>
                  <div className="mx-auto my-4 h-px w-20 bg-white/30" />
                  <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">{activeHero.subtitle}</p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleNavigateSection(activeHero.target, activeHero.preset)}
                      className="border border-white/70 bg-transparent px-7 py-2.5 text-xs font-bold uppercase tracking-[0.18em] text-white hover:bg-white hover:text-[#141414] transition-colors whitespace-nowrap"
                    >
                      {activeHero.cta}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Subtle Clean Store Carousel Controls */}
            <button
              type="button"
              onClick={() => setHeroSlideIdx((v) => (v - 1 + heroSlides.length) % heroSlides.length)}
              aria-label="Banner anterior"
              className="hidden sm:inline-flex absolute left-3 top-1/2 -translate-y-1/2 h-9 w-9 items-center justify-center bg-white/80 text-[#141414] border border-[#E5E5E5] hover:bg-[#141414] hover:text-white transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setHeroSlideIdx((v) => (v + 1) % heroSlides.length)}
              aria-label="Próximo banner"
              className="hidden sm:inline-flex absolute right-3 top-1/2 -translate-y-1/2 h-9 w-9 items-center justify-center bg-white/80 text-[#141414] border border-[#E5E5E5] hover:bg-[#141414] hover:text-white transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <div className="flex justify-center gap-2 pb-3 pt-1 lg:pt-0">
              {heroSlides.map((sl, idx) => (
                <button
                  key={sl.title}
                  type="button"
                  onClick={() => setHeroSlideIdx(idx)}
                  aria-label={`Slide hero ${idx + 1}`}
                  className={`h-2 w-2 rounded-full transition-colors ${
                    heroSlideIdx % heroSlides.length === idx ? 'bg-[#141414]' : 'bg-[#BDBDBD]'
                  }`}
                />
              ))}
            </div>
          </section>

          {/* 2. 4-COLUMN HORIZONTAL BENEFITS BAR */}
          <section className="border-b border-[#E5E5E5] bg-white">
            <div className="mx-auto grid max-w-[1440px] grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-[#EDEDED] px-4 sm:px-8">
              <div className="flex items-center justify-center gap-3 py-4 px-2">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#141414] text-white">
                  <Tag className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#141414]">
                    Combo 2 por R$ 100
                  </p>
                  <p className="text-[11px] text-[#666666] truncate">Misture camisetas e regatas</p>
                </div>
              </div>

              <div className="flex items-center justify-center gap-3 py-4 px-2">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#141414] text-white">
                  <Truck className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#141414]">
                    Envio Todo Brasil
                  </p>
                  <p className="text-[11px] text-[#666666] truncate">Rastreio Correios &amp; Express</p>
                </div>
              </div>

              <div className="flex items-center justify-center gap-3 py-4 px-2">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#141414] text-white">
                  <CreditCard className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#141414]">
                    PIX ou 6x Sem Juros
                  </p>
                  <p className="text-[11px] text-[#666666] truncate">Crédito, Débito &amp; QR Code</p>
                </div>
              </div>

              <div className="flex items-center justify-center gap-3 py-4 px-2">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#141414] text-white">
                  <Award className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#141414]">
                    Clube Black Club
                  </p>
                  <p className="text-[11px] text-[#666666] truncate">Acumule pontos por compra</p>
                </div>
              </div>
            </div>
          </section>

          {/* 3. 3-COLUMN CATEGORY QUICK CARDS (Clean Store Signature) */}
          <section className="mx-auto max-w-[1440px] px-4 pt-8 pb-6 sm:px-8">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
              {[
                {
                  title: 'CAMISETAS',
                  subtitle: '1 por R$ 59,99 · 2 por R$ 100',
                  image: '/assets/aistudio/Screenshot_2026-12-03-12-57-15-093-edit_com.android.chrome_1da05549.jpg',
                  preset: 'camisetas',
                },
                {
                  title: 'BUCKET HATS',
                  subtitle: 'Coleção Original 2020 · R$ 75',
                  image: '/assets/aistudio/Screenshot_2026-12-03-12-56-01-585-edit_com.android.chrome_92bf10e6.jpg',
                  preset: 'acessorios',
                },
                {
                  title: 'COLEÇÃO EXCLUSIVA',
                  subtitle: 'Drops & Regatas NRC',
                  image: '/assets/aistudio/Screenshot_2026-12-03-12-54-51-918-edit_com.android.chrome_7016ec19.jpg',
                  preset: 'colecao-exclusiva',
                },
              ].map((cat) => (
                <button
                  key={cat.title}
                  type="button"
                  onClick={() => handleNavigateSection('catalogo', cat.preset)}
                  className="group relative flex h-56 sm:h-64 w-full items-center overflow-hidden border border-[#E5E5E5] bg-[#EFEFEF] text-left hover:border-[#141414] transition-colors"
                >
                  <img
                    src={cat.image}
                    alt={cat.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-1/2 object-cover object-top transition-transform duration-500 group-hover:scale-[1.04]"
                  />
                  <div className="flex w-1/2 flex-col items-center justify-center bg-white/95 h-full p-4 text-center border-l border-[#E5E5E5]">
                    <span className="font-display text-base sm:text-lg font-extrabold uppercase tracking-wider text-[#141414]">
                      {cat.title}
                    </span>
                    <span className="mt-1 text-[11px] text-[#666666]">{cat.subtitle}</span>
                    <span className="mt-4 inline-block border border-[#141414] px-4 py-1.5 text-[10px] font-bold uppercase tracking-widest text-[#141414] group-hover:bg-[#141414] group-hover:text-white transition-colors">
                      CONFERIR
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* 4. GALERIA DE FOTOS NEURÓTIC — NA FRENTE DO SITE COM CARROSSEL LATERAL */}
          <section className="mx-auto max-w-[1440px] border-b border-[#E5E5E5] px-4 py-10 sm:px-8">
            <PhotoCarouselGallery onSelectProductSlug={(slug) => setSelectedProductSlug(slug)} />
          </section>

          {/* 5. CATALOG SHOWCASE & FILTERS */}
          <section id="catalogo" className="mx-auto max-w-[1440px] px-4 py-12 sm:px-8">
            <div className="flex flex-col gap-5 border-b border-[#E5E5E5] pb-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#666666]">
                    Destaques da Loja
                  </p>
                  <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight text-[#141414]">
                    Catálogo Oficial NEURÓTIC
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative w-48 sm:w-64">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#666666]" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filtrar por nome ou SKU..."
                      className="w-full border border-[#E5E5E5] bg-white py-2.5 pl-9 pr-3 text-xs text-[#141414] placeholder:text-[#888888] focus:border-[#141414] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAdvancedFilters((v) => !v)}
                    className={`inline-flex items-center gap-1.5 border px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      showAdvancedFilters
                        ? 'border-[#141414] bg-[#141414] text-white'
                        : 'border-[#E5E5E5] bg-white text-[#141414] hover:border-[#141414]'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" /> Filtros
                  </button>
                </div>
              </div>

              {/* Category Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { slug: 'todos', label: 'Todos' },
                    { slug: 'lancamentos', label: 'Lançamentos' },
                    { slug: 'mais-vendidos', label: 'Mais Vendidos' },
                    { slug: 'colecao-exclusiva', label: 'Coleção Exclusiva' },
                    ...bootstrap.categories
                      .filter((c) => c.slug !== 'colecao-exclusiva')
                      .map((c) => ({ slug: c.slug, label: c.name })),
                  ].map((tab) => (
                    <button
                      key={tab.slug}
                      type="button"
                      onClick={() => setActiveCollection(tab.slug)}
                      className={`border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        activeCollection === tab.slug
                          ? 'border-[#141414] bg-[#141414] text-white'
                          : 'border-[#E5E5E5] bg-white text-[#555555] hover:border-[#141414] hover:text-[#141414]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <p className="text-xs font-medium text-[#141414]">
                  Promoção ativa: <strong className="tabular-nums">2 camisetas ou regatas por R$ 100,00</strong>
                </p>
              </div>

              {/* Advanced Filters Row */}
              {showAdvancedFilters && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 border border-[#E5E5E5] bg-[#FAFAFA] p-4 text-xs">
                  <div>
                    <label className="block text-[#555555] font-medium mb-1.5">Tamanho</label>
                    <select
                      value={sizeFilter}
                      onChange={(e) => setSizeFilter(e.target.value)}
                      className="w-full border border-[#E5E5E5] bg-white px-2.5 py-2 text-[#141414]"
                    >
                      <option value="">Todos os tamanhos</option>
                      {['P', 'M', 'G', 'GG', 'Único'].map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#555555] font-medium mb-1.5">Cor</label>
                    <select
                      value={colorFilter}
                      onChange={(e) => setColorFilter(e.target.value)}
                      className="w-full border border-[#E5E5E5] bg-white px-2.5 py-2 text-[#141414]"
                    >
                      <option value="">Todas as cores</option>
                      <option value="Preto">Preto</option>
                      <option value="Grafite">Grafite</option>
                      <option value="Branco">Branco</option>
                      <option value="Vermelho">Vermelho</option>
                      <option value="Xadrez">Xadrez</option>
                      <option value="Off-White">Off-White</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#555555] font-medium mb-1.5">
                      Preço máximo: <strong className="text-[#141414] tabular-nums">R$ {maxPriceReais}</strong>
                    </label>
                    <input
                      type="range"
                      min={150}
                      max={1000}
                      step={50}
                      value={maxPriceReais}
                      onChange={(e) => setMaxPriceReais(Number(e.target.value))}
                      className="w-full accent-[#141414]"
                    />
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer py-2 text-[#141414]">
                      <input
                        type="checkbox"
                        checked={onlyInStock}
                        onChange={(e) => setOnlyInStock(e.target.checked)}
                        className="accent-[#141414]"
                      />
                      <span>Somente em estoque</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setSizeFilter('');
                        setColorFilter('');
                        setOnlyInStock(false);
                        setMaxPriceReais(1000);
                        setSearchQuery('');
                        setActiveCollection('todos');
                      }}
                      className="text-[#555555] underline hover:text-[#141414] py-2"
                    >
                      Limpar
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Product Grid */}
            {filteredProducts.length === 0 ? (
              <div className="py-16 text-center bg-white border border-[#E5E5E5] mt-8">
                <p className="text-sm text-[#666666]">Nenhuma peça encontrada para os filtros selecionados.</p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCollection('todos');
                    setSearchQuery('');
                    setSizeFilter('');
                    setColorFilter('');
                    setOnlyInStock(false);
                    setMaxPriceReais(1000);
                  }}
                  className="mt-4 bg-[#141414] px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#333333]"
                >
                  Mostrar Todas as Peças
                </button>
              </div>
            ) : (
              <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredProducts.map((product) => {
                  const effectivePrice = product.promo_price_cents ?? product.price_cents;
                  const isFav = bootstrap.favorites.includes(product.id);
                  const promoNote =
                    product.bundle_qty && product.bundle_price_cents
                      ? `${product.bundle_qty} por ${formatBRL(product.bundle_price_cents)}`
                      : product.promo_price_cents
                      ? 'Oferta'
                      : product.is_new_release
                      ? 'Lançamento'
                      : product.is_exclusive
                      ? 'Exclusivo'
                      : null;

                  return (
                    <article
                      key={product.id}
                      className="group flex flex-col border border-[#E5E5E5] bg-white transition-all duration-200 hover:-translate-y-0.5 hover:border-[#141414]"
                    >
                      <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#F5F5F5]">
                        <button
                          type="button"
                          onClick={() => setSelectedProductSlug(product.slug)}
                          className="flex h-full w-full items-center justify-center text-left"
                        >
                          {product.images[0] ? (
                            <img
                              src={product.images[0].url}
                              alt={product.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-contain object-center transition-transform duration-500 group-hover:scale-[1.03]"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-xs tracking-widest text-[#888888]">
                              NEURÓTIC
                            </div>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleToggleFavorite(product.id)}
                          aria-label={`Favoritar ${product.name}`}
                          className={`absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center border transition-colors ${
                            isFav
                              ? 'border-[#141414] bg-[#141414] text-white'
                              : 'border-[#E5E5E5] bg-white/95 text-[#141414] hover:border-[#141414]'
                          }`}
                        >
                          <Heart className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                        </button>
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-5 border-t border-[#E5E5E5]">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] uppercase tracking-wider text-[#666666]">
                            <span>{product.category_slug}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{product.sku}</span>
                            {promoNote && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-bold text-[#141414]">{promoNote}</span>
                              </>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedProductSlug(product.slug)}
                            className="mt-1.5 block text-left font-display text-lg sm:text-xl font-bold uppercase tracking-tight text-[#141414] hover:underline underline-offset-4"
                          >
                            {product.name}
                          </button>
                        </div>

                        <div className="mt-4 flex flex-col gap-3 border-t border-[#EDEDED] pt-3.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <div className="flex items-baseline gap-2">
                              <span className="text-lg font-bold text-[#141414] tabular-nums">
                                {formatBRL(effectivePrice)}
                              </span>
                              {product.promo_price_cents && (
                                <span className="text-xs text-[#888888] line-through tabular-nums">
                                  {formatBRL(product.price_cents)}
                                </span>
                              )}
                            </div>
                            {product.bundle_qty && product.bundle_price_cents && (
                              <span className="text-xs font-semibold text-[#141414] tabular-nums">
                                {product.bundle_qty} por {formatBRL(product.bundle_price_cents)}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={product.total_stock <= 0}
                              onClick={() => handleDirectBuy(product)}
                              className="bg-[#141414] px-3 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#333333] disabled:opacity-40 transition-colors whitespace-nowrap"
                            >
                              {product.total_stock > 0 ? 'Comprar Agora' : 'Esgotado'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedProductSlug(product.slug)}
                              className="border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-xs font-semibold text-[#141414] hover:border-[#141414] hover:bg-white transition-colors whitespace-nowrap"
                            >
                              Ver Peça
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* 6. HISTÓRIA & ORIGEM NEURÓTIC — CLEAN CONTRAST BAND */}
          <section id="historia" className="bg-[#141414] text-white border-y border-[#141414]">
            <div className="mx-auto grid max-w-[1440px] grid-cols-1 lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-6 p-6 sm:p-12 lg:p-16 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <img
                      src="/assets/aistudio/IMG-20261112-WA0019_4924fc8c.jpg"
                      alt="Brasão Coroa N NEURÓTIC"
                      referrerPolicy="no-referrer"
                      className="h-11 w-11 object-contain invert mix-blend-screen"
                    />
                    <span className="text-xs font-semibold uppercase tracking-[0.22em] text-zinc-400">
                      Nossa História · Brazil Connection Europe
                    </span>
                  </div>

                  <h2 className="font-display text-3xl sm:text-5xl font-extrabold uppercase leading-[1.04] tracking-tight text-white">
                    Da Comunidade de Itararé para o Mundo
                  </h2>

                  <p className="text-sm text-zinc-300 leading-relaxed">
                    A <strong className="text-white">NEURÓTIC STREETWEAR</strong> nasceu nas ruas da comunidade de Itararé, no Espírito Santo, através da trajetória de <strong className="text-white">Roni (Coni Barbeiro / Roni do Corte)</strong>. Frente às poucas oportunidades da periferia, sua escolha foi trabalhar, persistir e levar sua visão até a Europa — conectando o Brasil inteiro a Portugal, Luxemburgo e Alemanha.
                  </p>

                  <p className="text-xs uppercase tracking-[0.18em] text-zinc-400 pt-1">
                    Não é sobre vestir uma etiqueta. É sobre vestir uma história.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => handleNavigateSection('catalogo', 'colecao-exclusiva')}
                    className="inline-flex items-center gap-2 bg-white px-6 py-3 text-xs font-bold uppercase tracking-widest text-[#141414] hover:bg-zinc-200 transition-colors"
                  >
                    {settings.promo_banner_title || 'COLEÇÃO EXCLUSIVA'} <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavigateSection('fidelidade')}
                    className="border border-white/30 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-white hover:border-white transition-colors"
                  >
                    Black Club Fidelidade
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6 relative min-h-[340px] lg:min-h-[480px] overflow-hidden bg-[#1D1D1D]">
                <img
                  src={settings.promo_banner_image || '/assets/aistudio/7-RNF_5141_resized_657d723a.jpg'}
                  alt="Tropa NEURÓTIC — Brasil conectado à Europa"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-[center_22%]"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-6">
                  <p className="font-mono text-xs uppercase tracking-widest text-zinc-200">
                    Espírito Santo · Rio · São Paulo ↔ Portugal · Luxemburgo · Alemanha
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* 7. LOYALTY PROGRAM, VERIFIED REVIEWS & NEWSLETTER */}
          <section id="fidelidade" className="mx-auto max-w-[1440px] px-4 py-14 sm:px-8 space-y-14">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-5 space-y-4">
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#555555]">
                  <Award className="h-4 w-4 text-[#141414]" /> Programa de Fidelidade
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase text-[#141414]">
                  NEURÓTIC Black Club · Cupons por Pontos
                </h2>
                <p className="text-sm leading-relaxed text-[#555555]">
                  Cada R$ 1,00 confirmado em pedidos gera pontos automaticamente. Troque seu saldo por cupons de desconto ou frete grátis direto na Área do Cliente.
                </p>
                <div className="space-y-1.5 border-t border-[#E5E5E5] pt-4 text-xs text-[#555555]">
                  <p><strong className="text-[#141414]">Member (0 – 999 pts):</strong> 1x pontos por real + +50 pts ao criar conta.</p>
                  <p><strong className="text-[#141414]">Obsidian (1.000+ pts):</strong> 1.25x pontos + frete grátis acima de R$ 299.</p>
                  <p><strong className="text-[#141414]">Monolith (3.000+ pts):</strong> 1.5x pontos + frete grátis nacional ilimitado.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAccountTab('loyalty');
                    setAccountOpen(true);
                  }}
                  className="inline-flex items-center gap-2 bg-[#141414] px-6 py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#333333] transition-colors"
                >
                  {bootstrap.user ? `Meus Pontos (${bootstrap.user.loyalty_points} pts)` : 'Participar & Resgatar Cupons'}
                </button>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  { pts: '200 pts', title: 'Cupom 10% OFF', desc: 'Aplicável em qualquer peça do catálogo (mín. R$ 150).' },
                  { pts: '300 pts', title: 'Frete Grátis Nacional', desc: 'Zera o frete PAC/Express do seu próximo pedido.' },
                  { pts: '450 pts', title: 'Vale R$ 50,00 OFF', desc: 'Desconto direto para pedidos a partir de R$ 250.' },
                  { pts: '800 pts', title: 'Cupom Black 20% OFF', desc: '20% de desconto exclusivo em todo o carrinho.' },
                ].map((tier) => (
                  <div key={tier.title} className="border border-[#E5E5E5] bg-[#FAFAFA] p-5 flex flex-col justify-between">
                    <div>
                      <span className="font-mono text-xs font-bold text-[#141414] tabular-nums">{tier.pts}</span>
                      <h3 className="mt-1.5 font-display text-xl font-bold uppercase text-[#141414]">{tier.title}</h3>
                      <p className="mt-1 text-xs text-[#666666]">{tier.desc}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountTab('loyalty');
                        setAccountOpen(true);
                      }}
                      className="mt-4 text-left text-xs font-semibold text-[#141414] underline underline-offset-4 hover:opacity-75"
                    >
                      Resgatar na Área do Cliente →
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Verified Customer Reviews */}
            <div className="border-t border-[#E5E5E5] pt-12">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#666666]">Avaliações Reais</p>
                  <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold uppercase text-[#141414]">
                    Clientes Verificados
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs text-[#666666]">
                  <ShieldCheck className="h-4 w-4 text-[#141414]" /> Apenas compras confirmadas e moderadas
                </span>
              </div>

              {highlightReviews.length === 0 ? (
                <div className="border border-[#E5E5E5] bg-[#FAFAFA] p-6 text-xs text-[#666666]">
                  As avaliações exibidas aqui são publicadas exclusivamente por clientes com pedido confirmado após moderação. Finalize um pedido para avaliar sua peça com fotos reais.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {highlightReviews.map((rev) => (
                    <div key={rev.id} className="border border-[#E5E5E5] bg-white p-5 space-y-3">
                      <div className="flex items-center justify-between text-xs text-[#666666]">
                        <span className="font-semibold text-[#141414]">{rev.author_name}</span>
                        <span className="inline-flex items-center gap-1 text-[#141414]">
                          <Check className="h-3 w-3" /> Verificado
                        </span>
                      </div>
                      <div className="flex gap-1">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={`h-3.5 w-3.5 ${i < rev.rating ? 'fill-[#141414] text-[#141414]' : 'text-[#E5E5E5]'}`}
                          />
                        ))}
                      </div>
                      <p className="text-xs text-[#555555] leading-relaxed">{rev.comment}</p>
                      {rev.product_name && (
                        <button
                          type="button"
                          onClick={() => rev.product_slug && setSelectedProductSlug(rev.product_slug)}
                          className="text-[11px] text-[#666666] underline hover:text-[#141414]"
                        >
                          {rev.product_name}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Newsletter Drop List */}
            <div className="border border-[#141414] bg-[#F5F5F5] p-6 sm:p-10">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                <div className="lg:col-span-6">
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#555555]">Drop List Privada</p>
                  <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold uppercase text-[#141414]">
                    Acesso Antecipado aos Próximos Lançamentos
                  </h2>
                  <p className="mt-2 text-xs text-[#555555]">
                    Use o cupom <strong className="font-mono text-[#141414]">NEUROTIC10</strong> para 10% OFF na sua primeira compra acima de R$ 150.
                  </p>
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setNewsNotice('');
                    try {
                      const res = await apiFetch<{ message: string }>('/api/newsletter', {
                        method: 'POST',
                        body: JSON.stringify({ email: newsEmail, lgpd_consent: newsConsent }),
                      });
                      setNewsNotice(res.message);
                      setNewsEmail('');
                    } catch (err) {
                      setNewsNotice(err instanceof Error ? err.message : 'Erro ao inscrever.');
                    }
                  }}
                  className="lg:col-span-6 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      required
                      type="email"
                      value={newsEmail}
                      onChange={(e) => setNewsEmail(e.target.value)}
                      placeholder="seu@email.com"
                      className="flex-1 border border-[#E5E5E5] bg-white px-4 py-3 text-xs text-[#141414] placeholder:text-[#888888] focus:border-[#141414] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="bg-[#141414] px-6 py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#333333] transition-colors whitespace-nowrap shrink-0"
                    >
                      Inscrever
                    </button>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-[#555555] cursor-pointer">
                    <input
                      type="checkbox"
                      required
                      checked={newsConsent}
                      onChange={(e) => setNewsConsent(e.target.checked)}
                      className="accent-[#141414]"
                    />
                    <span>Autorizo o envio de comunicados sobre lançamentos NEURÓTIC (LGPD).</span>
                  </label>
                  {newsNotice && <p className="text-xs font-medium text-[#141414]">{newsNotice}</p>}
                </form>
              </div>
            </div>
          </section>
        </main>
      )}

      <FooterAndLegal
        whatsappNumber={settings.whatsapp_number || '5511999990000'}
        trackingOpen={trackingOpen}
        onCloseTracking={() => setTrackingOpen(false)}
      />

      <AssistantAndWhatsApp
        whatsappNumber={settings.whatsapp_number || '5511999990000'}
        whatsappMessage={settings.whatsapp_message || ''}
      />

      <ProductDetailModal
        productSlug={selectedProductSlug}
        user={bootstrap.user}
        favorites={bootstrap.favorites}
        onClose={() => setSelectedProductSlug(null)}
        onAddToCart={handleAddToCart}
        onBuyNow={handleDirectBuy}
        onToggleFavorite={handleToggleFavorite}
        onSelectProduct={(slug) => setSelectedProductSlug(slug)}
        onOpenAuth={() => {
          setAccountTab('overview');
          setAccountOpen(true);
        }}
      />

      <CartDrawer
        open={cartOpen}
        cart={bootstrap.cart}
        onClose={() => setCartOpen(false)}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveCartItem}
        onApplyCoupon={handleApplyCoupon}
        onCheckout={() => {
          setDirectCheckoutItems(null);
          setCartOpen(false);
          setView('checkout');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <AccountModal
        open={accountOpen}
        initialTab={accountTab}
        user={bootstrap.user}
        products={products}
        favorites={bootstrap.favorites}
        onClose={() => setAccountOpen(false)}
        onAuthSuccess={loadStorefront}
        onApplyCoupon={handleApplyCoupon}
        onOpenProduct={(slug) => setSelectedProductSlug(slug)}
        onToggleFavorite={handleToggleFavorite}
        onOpenAdmin={() => setView('admin')}
      />
    </div>
  );
}
