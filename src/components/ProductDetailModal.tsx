import React, { useEffect, useState } from 'react';
import { Check, Heart, MessageCircle, ShoppingBag, Star, Upload, X } from 'lucide-react';
import { apiFetch, formatBRL, trackEcommerceEvent } from '../lib/api';
import { useI18n } from '../i18n';
import type { Product, Review, UserProfile } from '../types';

interface ProductDetailModalProps {
  productSlug: string | null;
  user: UserProfile | null;
  favorites: number[];
  whatsappNumber?: string;
  onClose: () => void;
  onAddToCart: (productId: number, variantId: number, quantity: number) => Promise<void>;
  onBuyNow: (product: Product, variantId: number, quantity: number) => void;
  onToggleFavorite: (productId: number) => void;
  onSelectProduct: (slug: string) => void;
  onOpenAuth: () => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  productSlug,
  user,
  favorites,
  whatsappNumber = '352661339966',
  onClose,
  onAddToCart,
  onBuyNow,
  onToggleFavorite,
  onSelectProduct,
  onOpenAuth,
}) => {
  const { locale, t, tProduct, tProductDesc, tVariant } = useI18n();
  const [product, setProduct] = useState<Product | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [related, setRelated] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [feedback, setFeedback] = useState('');

  // Verified review submission state
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewPhotoUrl, setReviewPhotoUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [reviewMsg, setReviewMsg] = useState('');
  const [reviewErr, setReviewErr] = useState('');

  useEffect(() => {
    if (!productSlug) {
      setProduct(null);
      return;
    }
    let mounted = true;
    setLoading(true);
    setActiveImgIdx(0);
    setFeedback('');
    setReviewMsg('');
    setReviewErr('');

    apiFetch<{ product: Product; reviews: Review[]; related: Product[] }>(`/api/products/${productSlug}`)
      .then((data) => {
        if (!mounted) return;
        setProduct(data.product);
        setReviews(data.reviews);
        setRelated(data.related);
        const firstInStock = data.product.variants.find((v) => v.stock > 0) || data.product.variants[0];
        setSelectedVariantId(firstInStock ? firstInStock.id : null);
        trackEcommerceEvent('view_item', {
          currency: 'BRL',
          value: (data.product.promo_price_cents ?? data.product.price_cents) / 100,
          items: [{ item_id: data.product.sku, item_name: data.product.name }],
        });
      })
      .catch(() => {
        if (mounted) setProduct(null);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [productSlug]);

  if (!productSlug) return null;

  const selectedVariant = product?.variants.find((v) => v.id === selectedVariantId) || null;
  const isFav = product ? favorites.includes(product.id) : false;
  const effectivePrice = product ? product.promo_price_cents ?? product.price_cents : 0;
  const cleanWa = (whatsappNumber || '352661339966').replace(/\D/g, '') || '352661339966';

  const productWaUrl = product
    ? `https://wa.me/${cleanWa}?text=${encodeURIComponent(
        [
          `Olá NEURÓTIC STREETWEAR! Quero finalizar este pedido:`,
          `• Peça: ${product.name} (${product.sku})`,
          selectedVariant ? `• Opção: ${selectedVariant.size} / ${selectedVariant.color}` : '',
          `• Valor: ${formatBRL(effectivePrice)}`,
          product.bundle_qty && product.bundle_price_cents
            ? `• Combo disponível: ${product.bundle_qty} por ${formatBRL(product.bundle_price_cents)}`
            : '',
          locale !== 'pt' ? `• Idioma do cliente: ${locale.toUpperCase()}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      )}`
    : `https://wa.me/${cleanWa}`;

  const handleAdd = async (qty = 1) => {
    if (!product || !selectedVariant) return;
    setAdding(true);
    setFeedback('');
    try {
      await onAddToCart(product.id, selectedVariant.id, qty);
      setFeedback(qty > 1 ? `${qty} peças adicionadas com combo aplicado.` : t.modal_added);
      trackEcommerceEvent('add_to_cart', {
        currency: 'BRL',
        value: (effectivePrice * qty) / 100,
        items: [{ item_id: product.sku, item_name: product.name, variant: `${selectedVariant.size}/${selectedVariant.color}`, quantity: qty }],
      });
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao adicionar.');
    } finally {
      setAdding(false);
    }
  };

  const handleReviewPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setReviewErr('');
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await apiFetch<{ url: string }>('/api/upload', { method: 'POST', body: fd });
      setReviewPhotoUrl(res.url);
    } catch (err) {
      setReviewErr(err instanceof Error ? err.message : 'Erro ao enviar foto.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;
    setReviewMsg('');
    setReviewErr('');
    try {
      const res = await apiFetch<{ message: string }>('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({
          product_id: product.id,
          rating: reviewRating,
          comment: reviewComment,
          photo_url: reviewPhotoUrl,
        }),
      });
      setReviewMsg(res.message);
      setReviewComment('');
      setReviewPhotoUrl('');
    } catch (err) {
      setReviewErr(err instanceof Error ? err.message : 'Não foi possível enviar sua avaliação.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-0 sm:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={product?.name || 'Detalhes do produto'}
    >
      <div className="relative flex h-full w-full max-w-6xl flex-col overflow-y-auto border border-[#E5E5E5] bg-white text-[#141414] sm:max-h-[92vh] shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar detalhes"
          className="sticky top-4 right-4 z-20 ml-auto mr-4 mt-4 inline-flex h-10 w-10 items-center justify-center border border-[#E5E5E5] bg-white text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
        >
          <X className="h-4 w-4" />
        </button>

        {loading || !product ? (
          <div className="flex min-h-[420px] items-center justify-center p-12 text-sm text-[#666666]">
            {loading ? 'Carregando ficha técnica da peça...' : 'Peça não encontrada.'}
          </div>
        ) : (
          <div className="px-5 pb-10 sm:px-10">
            <script
              type="application/ld+json"
              dangerouslySetInnerHTML={{
                __html: JSON.stringify({
                  '@context': 'https://schema.org',
                  '@type': 'Product',
                  name: product.name,
                  sku: product.sku,
                  description: product.description,
                  offers: {
                    '@type': 'Offer',
                    priceCurrency: 'BRL',
                    price: (effectivePrice / 100).toFixed(2),
                    availability:
                      product.total_stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
                  },
                }),
              }}
            />

            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
              {/* Left: Gallery */}
              <div className="lg:col-span-7 flex flex-col gap-3">
                <div className="flex aspect-[3/4] max-h-[580px] w-full items-center justify-center overflow-hidden border border-[#E5E5E5] bg-[#EFEFEF]">
                  {product.images[activeImgIdx] ? (
                    <img
                      src={product.images[activeImgIdx].url}
                      alt={product.images[activeImgIdx].alt || product.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain object-center"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs uppercase tracking-widest text-[#888888]">
                      NEURÓTIC STUDIO
                    </div>
                  )}
                </div>
                {product.images.length > 1 && (
                  <div className="grid grid-cols-4 sm:grid-cols-5 gap-3">
                    {product.images.map((img, idx) => (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => setActiveImgIdx(idx)}
                        className={`aspect-[3/4] overflow-hidden border bg-[#EFEFEF] transition-colors ${
                          idx === activeImgIdx ? 'border-2 border-[#141414]' : 'border-[#E5E5E5] opacity-65 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={img.url}
                          alt={img.alt}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-contain object-center"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Right: Contiguous Purchase Module */}
              <div className="lg:col-span-5 flex flex-col">
                <div className="flex items-center gap-2 text-xs text-[#666666]">
                  <span className="uppercase tracking-wider">{product.category_slug}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{product.sku}</span>
                  {product.is_new_release && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#141414] font-semibold">Lançamento</span>
                    </>
                  )}
                  {product.promo_price_cents && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#141414] font-semibold">Oferta</span>
                    </>
                  )}
                </div>

                <h2 className="mt-2 font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight text-[#141414]">
                  {tProduct(product.name)}
                </h2>

                <div className="mt-4 flex items-baseline gap-3">
                  <span className="text-2xl font-bold text-[#141414] tabular-nums">{formatBRL(effectivePrice)}</span>
                  {product.promo_price_cents && (
                    <span className="text-sm text-[#888888] line-through tabular-nums">
                      {formatBRL(product.price_cents)}
                    </span>
                  )}
                  <span className="ml-auto text-xs text-[#666666] tabular-nums">
                    {t.modal_installments} {formatBRL(Math.round(effectivePrice / 6))}
                  </span>
                </div>

                {product.bundle_qty && product.bundle_price_cents && (
                  <div className="mt-3 border border-[#141414] bg-[#F5F5F5] px-3.5 py-2.5 text-xs text-[#444444]">
                    <strong className="text-[#141414] uppercase tracking-wider">{t.modal_combo_label}</strong>{' '}
                    <strong className="text-[#141414] tabular-nums">{product.bundle_qty}x</strong>{' '}
                    <strong className="text-[#141414] tabular-nums">{formatBRL(product.bundle_price_cents)}</strong>{' '}
                    <span className="text-[#666666]">{t.modal_combo_desc}</span>
                  </div>
                )}

                <p className="mt-5 text-sm leading-relaxed text-[#444444]">{tProductDesc(product.description)}</p>

                {/* Variants Matrix */}
                <div className="mt-6 border-t border-[#EFEFEF] pt-5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold uppercase tracking-wider text-[#141414]">{t.modal_size_color}</span>
                    <span className="text-[#666666] tabular-nums">
                      {selectedVariant ? `${selectedVariant.stock} ${t.modal_in_stock_count}` : t.modal_select}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {product.variants.map((v) => {
                      const active = v.id === selectedVariantId;
                      const out = v.stock <= 0;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          disabled={out}
                          onClick={() => setSelectedVariantId(v.id)}
                          className={`flex items-center justify-between border px-3 py-2.5 text-left text-xs transition-colors ${
                            active
                              ? 'border-[#141414] bg-[#141414] text-white font-semibold'
                              : out
                              ? 'border-[#EFEFEF] text-[#999999] line-through cursor-not-allowed'
                              : 'border-[#E5E5E5] bg-white text-[#141414] hover:border-[#141414]'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <span
                              className="inline-block h-3 w-3 border border-black/20 shrink-0"
                              style={{ backgroundColor: v.color_hex }}
                            />
                            <span>
                              {tVariant(v.size)} · {tVariant(v.color)}
                            </span>
                          </span>
                          <span className="font-mono text-[11px] tabular-nums opacity-75">{out ? '0' : v.stock}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Primary Actions */}
                <div className="mt-6 flex flex-col gap-2.5">
                  <div className="flex gap-3">
                    <button
                      type="button"
                      disabled={!selectedVariant || selectedVariant.stock <= 0 || adding}
                      onClick={() => {
                        if (product && selectedVariant) onBuyNow(product, selectedVariant.id, 1);
                      }}
                      className="flex-1 flex items-center justify-center gap-2 bg-[#141414] px-6 py-3.5 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#333333] disabled:opacity-40 transition-colors"
                    >
                      {!selectedVariant || selectedVariant.stock <= 0
                        ? t.btn_sold_out
                        : `${t.modal_buy_now_price} · ${formatBRL(effectivePrice)}`}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(product.id)}
                      aria-label={t.favorites}
                      className={`inline-flex w-12 items-center justify-center border transition-colors ${
                        isFav
                          ? 'border-[#141414] bg-[#141414] text-white'
                          : 'border-[#E5E5E5] bg-white text-[#141414] hover:border-[#141414]'
                      }`}
                    >
                      <Heart className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  {product.bundle_qty &&
                    product.bundle_price_cents &&
                    selectedVariant &&
                    selectedVariant.stock >= product.bundle_qty && (
                      <button
                        type="button"
                        disabled={adding}
                        onClick={() => onBuyNow(product, selectedVariant.id, product.bundle_qty!)}
                        className="w-full border border-[#141414] bg-[#141414] px-5 py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#333333] disabled:opacity-40 transition-colors"
                      >
                        {t.modal_buy_bundle
                          .replace('{qty}', String(product.bundle_qty))
                          .replace('{price}', formatBRL(product.bundle_price_cents))}
                      </button>
                    )}

                  <button
                    type="button"
                    disabled={!selectedVariant || selectedVariant.stock <= 0 || adding}
                    onClick={() => void handleAdd(1)}
                    className="w-full flex items-center justify-center gap-2 border border-[#141414] bg-white px-5 py-3 text-xs font-semibold uppercase tracking-wider text-[#141414] hover:bg-[#F5F5F5] disabled:opacity-40 transition-colors"
                  >
                    <ShoppingBag className="h-3.5 w-3.5" />
                    {adding ? t.modal_adding : t.modal_add_bag}
                  </button>

                  {selectedVariant && selectedVariant.stock > 0 && (
                    <a
                      href={productWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full flex items-center justify-center gap-2 border border-[#141414] bg-[#F5F5F5] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
                    >
                      <MessageCircle className="h-4 w-4 shrink-0" />
                      <span>{t.modal_buy_whatsapp}</span>
                    </a>
                  )}
                </div>

                {feedback && (
                  <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-[#141414]">
                    <Check className="h-3.5 w-3.5 text-[#141414]" /> {feedback}
                  </p>
                )}

                <div className="mt-6 border-t border-[#EFEFEF] pt-4 text-xs text-[#666666] space-y-1.5">
                  <p>{t.modal_payment_note}</p>
                  <p>
                    <span className="text-[#141414] font-semibold tabular-nums">
                      +{Math.floor((effectivePrice / 100) * (user?.tier.multiplier || 1))}
                    </span>{' '}
                    {t.modal_loyalty_earn}
                  </p>
                  <p>{t.modal_shipping_note}</p>
                </div>
              </div>
            </div>

            {/* Verified Reviews Section */}
            <div className="mt-12 border-t border-[#E5E5E5] pt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-xl font-bold uppercase text-[#141414]">
                    Avaliações de Clientes ({reviews.length})
                  </h3>
                  {product.review_count > 0 && (
                    <span className="text-xs text-[#666666] tabular-nums">Média {product.avg_rating} / 5.0</span>
                  )}
                </div>

                {reviews.length === 0 ? (
                  <p className="mt-4 text-sm text-[#666666]">
                    Ainda não há avaliações aprovadas para esta peça. Clientes com compra confirmada podem publicar a primeira avaliação verificada.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-[#EFEFEF]">
                    {reviews.map((rev) => (
                      <div key={rev.id} className="py-4">
                        <div className="flex items-center justify-between text-xs text-[#666666]">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#141414]">{rev.author_name}</span>
                            {rev.verified_purchase === 1 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 text-[#141414]">
                                  <Check className="h-3 w-3" /> Compra verificada
                                </span>
                              </>
                            )}
                          </div>
                          <span className="tabular-nums">{new Date(rev.created_at).toLocaleDateString('pt-BR')}</span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-1">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <Star
                              key={i}
                              className={`h-3.5 w-3.5 ${
                                i < rev.rating ? 'fill-[#141414] text-[#141414]' : 'text-[#E5E5E5]'
                              }`}
                            />
                          ))}
                        </div>
                        <p className="mt-2 text-sm text-[#444444]">{rev.comment}</p>
                        {rev.photo_url && (
                          <img
                            src={rev.photo_url}
                            alt="Foto enviada pelo cliente"
                            referrerPolicy="no-referrer"
                            className="mt-3 h-24 w-24 object-cover border border-[#E5E5E5]"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Submit Verified Review */}
              <div className="lg:col-span-5 border border-[#E5E5E5] bg-[#F5F5F5] p-5">
                <h4 className="font-display text-base font-bold uppercase tracking-wider text-[#141414]">
                  Enviar Avaliação Verificada
                </h4>
                {!user ? (
                  <div className="mt-3 text-xs text-[#666666] space-y-3">
                    <p>Entre na sua conta para avaliar peças adquiridas em seu histórico de pedidos.</p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAuth();
                      }}
                      className="border border-[#141414] bg-white px-4 py-2 text-xs font-semibold text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
                    >
                      Entrar na Conta
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleReviewSubmit} className="mt-4 space-y-3">
                    <div>
                      <label className="block text-xs text-[#666666] mb-1.5">Nota</label>
                      <div className="flex gap-1.5">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setReviewRating(n)}
                            className={`p-1.5 border ${
                              n <= reviewRating
                                ? 'border-[#141414] bg-[#141414] text-white'
                                : 'border-[#E5E5E5] bg-white text-[#888888]'
                            }`}
                          >
                            <Star className="h-3.5 w-3.5 fill-current" />
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-[#666666] mb-1.5">Comentário</label>
                      <textarea
                        required
                        minLength={5}
                        rows={3}
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder="Conte sobre o caimento, tecido e acabamento..."
                        className="w-full border border-[#E5E5E5] bg-white p-2.5 text-xs text-[#141414] placeholder:text-[#888888] focus:border-[#141414] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="inline-flex cursor-pointer items-center gap-2 border border-[#E5E5E5] bg-white px-3 py-2 text-xs text-[#141414] hover:border-[#141414]">
                        <Upload className="h-3.5 w-3.5" />
                        {uploadingPhoto
                          ? 'Enviando foto...'
                          : reviewPhotoUrl
                          ? 'Foto anexada ✓'
                          : 'Anexar foto do produto (opcional)'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleReviewPhotoUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                    {reviewErr && <p className="text-xs text-[#141414] border border-[#141414] bg-white p-2">{reviewErr}</p>}
                    {reviewMsg && <p className="text-xs text-[#141414] border border-[#141414] bg-white p-2">{reviewMsg}</p>}
                    <button
                      type="submit"
                      className="w-full bg-[#141414] py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#333333] transition-colors"
                    >
                      Publicar Avaliação
                    </button>
                  </form>
                )}
              </div>
            </div>

            {/* Related Products */}
            {related.length > 0 && (
              <div className="mt-10 border-t border-[#E5E5E5] pt-8">
                <h3 className="font-display text-xl font-bold uppercase text-[#141414] mb-4">Peças Relacionadas</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {related.map((rel) => (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => onSelectProduct(rel.slug)}
                      className="text-left group border border-[#E5E5E5] bg-white p-2.5 hover:border-[#141414] transition-colors"
                    >
                      <div className="aspect-[3/4] overflow-hidden bg-[#EFEFEF]">
                        {rel.images[0] && (
                          <img
                            src={rel.images[0].url}
                            alt={rel.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-contain object-center group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        )}
                      </div>
                      <p className="mt-2 text-xs font-semibold text-[#141414] truncate">{rel.name}</p>
                      <p className="mt-0.5 text-xs text-[#666666] tabular-nums">
                        {formatBRL(rel.promo_price_cents ?? rel.price_cents)}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
