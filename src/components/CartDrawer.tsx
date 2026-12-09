import React, { useState } from 'react';
import { MessageCircle, Minus, Plus, Tag, Trash2, Truck, X } from 'lucide-react';
import { apiFetch, formatBRL } from '../lib/api';
import { useI18n } from '../i18n';
import type { CartState, ShippingQuote } from '../types';

interface CartDrawerProps {
  open: boolean;
  cart: CartState;
  whatsappNumber?: string;
  onClose: () => void;
  onUpdateQuantity: (itemId: number, quantity: number) => Promise<void>;
  onRemoveItem: (itemId: number) => Promise<void>;
  onApplyCoupon: (code: string | null) => Promise<void>;
  onCheckout: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  open,
  cart,
  whatsappNumber = '352661339966',
  onClose,
  onUpdateQuantity,
  onRemoveItem,
  onApplyCoupon,
  onCheckout,
}) => {
  const { locale, t, tProduct, tVariant } = useI18n();
  const [couponInput, setCouponInput] = useState('');
  const [couponError, setCouponError] = useState('');
  const [cepInput, setCepInput] = useState('');
  const [quotes, setQuotes] = useState<ShippingQuote[]>([]);
  const [shippingCity, setShippingCity] = useState('');
  const [shippingLoading, setShippingLoading] = useState(false);
  const [shippingErr, setShippingErr] = useState('');

  if (!open) return null;

  const handleCouponSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCouponError('');
    try {
      await onApplyCoupon(couponInput.trim());
      setCouponInput('');
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : 'Cupom inválido.');
    }
  };

  const handleCalculateShipping = async (e: React.FormEvent) => {
    e.preventDefault();
    setShippingErr('');
    setShippingLoading(true);
    try {
      const res = await apiFetch<{
        quotes: ShippingQuote[];
        address: { city: string; state: string } | null;
      }>('/api/shipping/calculate', {
        method: 'POST',
        body: JSON.stringify({ cep: cepInput }),
      });
      setQuotes(res.quotes);
      if (res.address) {
        setShippingCity(`${res.address.city} / ${res.address.state}`);
      }
    } catch (err) {
      setShippingErr(err instanceof Error ? err.message : 'CEP inválido.');
    } finally {
      setShippingLoading(false);
    }
  };

  const cheapestShipping = quotes.length > 0 ? Math.min(...quotes.map((q) => q.price_cents)) : 0;
  const totalEstimate = Math.max(0, cart.subtotal_cents - cart.discount_cents) + cheapestShipping;
  const cleanWa = (whatsappNumber || '352661339966').replace(/\D/g, '') || '352661339966';

  const bagWaLines = [
    'Olá NEURÓTIC STREETWEAR! Quero finalizar meu pedido pelo WhatsApp:',
    '',
    ...cart.items.map((item) => {
      const unit = item.promo_price_cents ?? item.price_cents;
      return `• ${item.quantity}x ${item.name} (${item.size} · ${item.color}) — ${formatBRL(unit * item.quantity)}`;
    }),
    '',
    `Subtotal: ${formatBRL(cart.subtotal_cents)}`,
    cart.bundle_discount_cents > 0 ? `Desconto Combo: -${formatBRL(cart.bundle_discount_cents)}` : '',
    cart.coupon_discount_cents > 0 && cart.coupon
      ? `Cupom (${cart.coupon.code}): -${formatBRL(cart.coupon_discount_cents)}`
      : '',
    shippingCity ? `Entrega calculada: CEP ${cepInput} (${shippingCity})` : '',
    `Total estimado: ${formatBRL(totalEstimate)}`,
    locale !== 'pt' ? `Idioma do cliente: ${locale.toUpperCase()}` : '',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');

  const bagWaUrl = `https://wa.me/${cleanWa}?text=${encodeURIComponent(bagWaLines)}`;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t.bag_title}
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#E5E5E5] bg-white text-[#141414] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4">
          <h2 className="font-display text-lg font-extrabold uppercase tracking-wider text-[#141414]">
            {t.bag_title} ({cart.total_quantity})
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.bag_title}
            className="inline-flex h-9 w-9 items-center justify-center border border-[#E5E5E5] text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Items */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {cart.items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center py-12">
              <p className="text-sm text-[#666666]">{t.bag_empty}</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-4 bg-[#141414] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#333333] transition-colors"
              >
                {t.bag_continue}
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#EFEFEF]">
              {cart.items.map((item) => {
                const unitPrice = item.promo_price_cents ?? item.price_cents;
                return (
                  <div key={item.id} className="flex gap-4 py-4">
                    <div className="h-24 w-20 shrink-0 overflow-hidden border border-[#E5E5E5] bg-[#EFEFEF]">
                      {item.image_url && (
                        <img
                          src={item.image_url}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-contain object-center"
                        />
                      )}
                    </div>
                    <div className="flex flex-1 flex-col justify-between min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-[#141414] truncate">{tProduct(item.name)}</h3>
                          <p className="mt-0.5 text-xs text-[#666666]">
                            {tVariant(item.size)} · {tVariant(item.color)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.id)}
                          aria-label={`Remover ${item.name}`}
                          className="text-[#888888] hover:text-[#141414] transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-3 flex items-center justify-between">
                        <div className="inline-flex items-center border border-[#E5E5E5] bg-[#F5F5F5]">
                          <button
                            type="button"
                            onClick={() => onUpdateQuantity(item.id, item.quantity - 1)}
                            aria-label="Diminuir quantidade"
                            className="h-7 w-7 flex items-center justify-center text-[#141414] hover:bg-[#141414] hover:text-white"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="px-2.5 text-xs font-mono tabular-nums text-[#141414]">{item.quantity}</span>
                          <button
                            type="button"
                            disabled={item.quantity >= item.stock}
                            onClick={() => onUpdateQuantity(item.id, item.quantity + 1)}
                            aria-label="Aumentar quantidade"
                            className="h-7 w-7 flex items-center justify-center text-[#141414] hover:bg-[#141414] hover:text-white disabled:opacity-30"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                        <span className="text-sm font-bold text-[#141414] tabular-nums">
                          {formatBRL(unitPrice * item.quantity)}
                        </span>
                      </div>
                      {item.bundle_qty && item.bundle_price_cents && (
                        <p className="mt-1.5 text-[11px] font-medium text-[#141414]">
                          Promoção {item.bundle_qty} por {formatBRL(item.bundle_price_cents)} ativa na sacola
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {cart.items.length > 0 && (
            <div className="mt-4 space-y-5 border-t border-[#E5E5E5] pt-5">
              {/* Coupon Code */}
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#141414] mb-2">
                  <Tag className="h-3.5 w-3.5" /> Cupom Promocional ou de Fidelidade
                </label>
                {cart.coupon ? (
                  <div className="flex items-center justify-between border border-[#141414] bg-[#F5F5F5] px-3 py-2 text-xs">
                    <div>
                      <span className="font-mono font-bold text-[#141414]">{cart.coupon.code}</span>
                      <span className="ml-2 text-[#666666]">{cart.coupon.description}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onApplyCoupon(null)}
                      className="text-[#141414] hover:text-[#141414] underline ml-2"
                    >
                      Remover
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleCouponSubmit} className="flex gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value)}
                      placeholder="Ex: NEUROTIC10 ou NEURO-..."
                      className="flex-1 border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2 text-xs text-[#141414] uppercase placeholder:normal-case placeholder:text-[#888888] focus:border-[#141414] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="border border-[#141414] px-4 py-2 text-xs font-semibold text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
                    >
                      Aplicar
                    </button>
                  </form>
                )}
                {(couponError || cart.coupon_error) && (
                  <p className="mt-1.5 text-xs text-[#141414]">{couponError || cart.coupon_error}</p>
                )}
              </div>

              {/* Quick Shipping Calculator */}
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#141414] mb-2">
                  <Truck className="h-3.5 w-3.5" /> Calcular Frete e Prazo
                </label>
                <form onSubmit={handleCalculateShipping} className="flex gap-2">
                  <input
                    type="text"
                    value={cepInput}
                    onChange={(e) => setCepInput(e.target.value)}
                    placeholder="Digite seu CEP (ex: 01310-100)"
                    maxLength={9}
                    className="flex-1 border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2 text-xs text-[#141414] placeholder:text-[#888888] focus:border-[#141414] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={shippingLoading}
                    className="border border-[#141414] px-4 py-2 text-xs font-semibold text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
                  >
                    {shippingLoading ? '...' : 'Calcular'}
                  </button>
                </form>
                {shippingErr && <p className="mt-1.5 text-xs text-[#141414]">{shippingErr}</p>}
                {quotes.length > 0 && (
                  <div className="mt-2.5 space-y-1.5 border border-[#E5E5E5] bg-[#F5F5F5] p-3 text-xs">
                    {shippingCity && <p className="text-[#666666] mb-1">Destino: {shippingCity}</p>}
                    {quotes.map((q) => (
                      <div key={q.id} className="flex justify-between text-[#141414]">
                        <span>
                          {q.carrier} · {q.service} ({q.eta_days}d úteis)
                        </span>
                        <span className="font-semibold tabular-nums">
                          {q.price_cents === 0 ? 'Grátis' : formatBRL(q.price_cents)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Totals */}
        {cart.items.length > 0 && (
          <div className="border-t border-[#E5E5E5] bg-[#F5F5F5] px-6 py-5 space-y-3">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-[#666666]">
                <span>{t.bag_subtotal}</span>
                <span className="tabular-nums">{formatBRL(cart.subtotal_cents)}</span>
              </div>
              {cart.bundle_discount_cents > 0 && (
                <div className="flex justify-between font-semibold text-[#141414]">
                  <span>{t.bag_combo_discount}</span>
                  <span className="tabular-nums">-{formatBRL(cart.bundle_discount_cents)}</span>
                </div>
              )}
              {cart.coupon_discount_cents > 0 && (
                <div className="flex justify-between text-[#141414]">
                  <span>{cart.coupon?.code}</span>
                  <span className="tabular-nums">-{formatBRL(cart.coupon_discount_cents)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[#E5E5E5] pt-2 text-sm font-bold text-[#141414]">
                <span>{t.bag_total_estimate}</span>
                <span className="tabular-nums">{formatBRL(totalEstimate)}</span>
              </div>
            </div>

            <p className="text-[11px] text-[#666666]">{t.bag_pay_note}</p>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="border border-[#141414] bg-white py-3 text-xs font-semibold uppercase tracking-wider text-[#141414] hover:bg-[#EFEFEF] transition-colors"
              >
                {t.bag_btn_continue}
              </button>
              <button
                type="button"
                onClick={onCheckout}
                className="bg-[#141414] py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#333333] transition-colors"
              >
                {t.bag_btn_checkout}
              </button>
            </div>

            <a
              href={bagWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full items-center justify-center gap-2 border border-[#141414] bg-white py-3 text-xs font-bold uppercase tracking-wider text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span>{t.bag_btn_whatsapp}</span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
};
