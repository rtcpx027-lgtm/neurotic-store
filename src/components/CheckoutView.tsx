import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  CreditCard,
  Lock,
  MessageCircle,
  Minus,
  Plus,
  QrCode,
  ShieldCheck,
  Tag,
  Truck,
} from 'lucide-react';
import { apiFetch, formatBRL, trackEcommerceEvent } from '../lib/api';
import { useI18n } from '../i18n';
import type { CartState, Product, ShippingQuote, UserProfile } from '../types';

export interface DirectCheckoutItem {
  product_id: number;
  variant_id: number;
  quantity: number;
}

interface CheckoutViewProps {
  cart: CartState;
  user: UserProfile | null;
  products: Product[];
  directItems?: DirectCheckoutItem[] | null;
  onUpdateDirectItems?: (items: DirectCheckoutItem[] | null) => void;
  mercadoPagoLive: boolean;
  whatsappNumber?: string;
  onBack: () => void;
  onOrderCompleted: () => Promise<void>;
}

interface CheckoutResult {
  order: {
    id: number;
    order_number: string;
    total_cents: number;
    payment_status: string;
    order_status: string;
    points_awarded: number;
  };
  transaction: {
    external_id: string;
    status: string;
    pix_qr_code: string | null;
    pix_copy_paste: string | null;
    card_brand: string | null;
    card_last4: string | null;
    installments: number;
    is_sandbox: number;
  };
  message: string;
}

export const CheckoutView: React.FC<CheckoutViewProps> = ({
  cart,
  user,
  products,
  directItems,
  onUpdateDirectItems,
  mercadoPagoLive,
  whatsappNumber = '352661339966',
  onBack,
  onOrderCompleted,
}) => {
  const { locale, t, tProduct, tVariant } = useI18n();
  const isDirectMode = Boolean(directItems && directItems.length > 0);
  const [directPreview, setDirectPreview] = useState<CartState | null>(null);
  const [directCouponInput, setDirectCouponInput] = useState('');
  const [directCouponCode, setDirectCouponCode] = useState<string | null>(null);

  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [cep, setCep] = useState('');
  const [street, setStreet] = useState('');
  const [number, setNumber] = useState('');
  const [complement, setComplement] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [city, setCity] = useState('');
  const [stateUf, setStateUf] = useState('');

  const [quotes, setQuotes] = useState<ShippingQuote[]>([]);
  const [selectedQuoteId, setSelectedQuoteId] = useState<string>('');
  const [shippingLoading, setShippingLoading] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState<'pix' | 'credit_card' | 'debit_card'>('pix');
  const [installments, setInstallments] = useState(1);
  const [cardBrand, setCardBrand] = useState('VISA');
  const [cardHolder, setCardHolder] = useState(user?.name || '');
  const [cardLast4Input, setCardLast4Input] = useState('4242');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<CheckoutResult | null>(null);
  const [confirmedWaSummary, setConfirmedWaSummary] = useState<string>('');
  const [autoSendWhatsApp, setAutoSendWhatsApp] = useState(true);
  const [copiedWaSummary, setCopiedWaSummary] = useState(false);
  const [copiedPix, setCopiedPix] = useState(false);
  const [confirmingSandbox, setConfirmingSandbox] = useState(false);

  const localDirectCart = useMemo<CartState>(() => {
    if (!isDirectMode || !directItems) {
      return cart;
    }
    const items = directItems
      .map((di, idx) => {
        const prod = products.find((p) => p.id === di.product_id);
        if (!prod) return null;
        const variant = prod.variants.find((v) => v.id === di.variant_id) || prod.variants[0];
        if (!variant) return null;
        const qty = Math.max(1, Math.min(di.quantity, variant.stock || di.quantity));
        return {
          id: -(idx + 1),
          quantity: qty,
          product_id: prod.id,
          variant_id: variant.id,
          name: prod.name,
          slug: prod.slug,
          sku: prod.sku,
          price_cents: prod.price_cents,
          promo_price_cents: prod.promo_price_cents,
          bundle_qty: prod.bundle_qty ?? null,
          bundle_price_cents: prod.bundle_price_cents ?? null,
          weight_grams: prod.weight_grams,
          size: variant.size,
          color: variant.color,
          color_hex: variant.color_hex,
          stock: variant.stock,
          image_url: prod.images[0]?.url || null,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const subtotalCents = items.reduce(
      (sum, it) => sum + (it.promo_price_cents ?? it.price_cents) * it.quantity,
      0
    );
    const totalWeightGrams = items.reduce((sum, it) => sum + it.weight_grams * it.quantity, 0);
    const totalQuantity = items.reduce((sum, it) => sum + it.quantity, 0);

    const bundleGroups = new Map<string, { unitPrices: number[]; bundleQty: number; bundlePrice: number }>();
    for (const it of items) {
      if (!it.bundle_qty || it.bundle_qty <= 1 || !it.bundle_price_cents) continue;
      const unitPrice = it.promo_price_cents ?? it.price_cents;
      const key = `${it.bundle_qty}:${it.bundle_price_cents}`;
      let grp = bundleGroups.get(key);
      if (!grp) {
        grp = { unitPrices: [], bundleQty: it.bundle_qty, bundlePrice: it.bundle_price_cents };
        bundleGroups.set(key, grp);
      }
      for (let i = 0; i < it.quantity; i += 1) grp.unitPrices.push(unitPrice);
    }

    let bundleDiscountCents = 0;
    for (const entry of bundleGroups.values()) {
      if (entry.unitPrices.length >= entry.bundleQty) {
        entry.unitPrices.sort((a, b) => b - a);
        const bundles = Math.floor(entry.unitPrices.length / entry.bundleQty);
        for (let b = 0; b < bundles; b += 1) {
          let sum = 0;
          for (let k = 0; k < entry.bundleQty; k += 1) sum += entry.unitPrices[b * entry.bundleQty + k];
          if (sum > entry.bundlePrice) bundleDiscountCents += sum - entry.bundlePrice;
        }
      }
    }

    return {
      items,
      total_quantity: totalQuantity,
      subtotal_cents: subtotalCents,
      total_weight_grams: totalWeightGrams,
      bundle_discount_cents: bundleDiscountCents,
      coupon_discount_cents: 0,
      discount_cents: bundleDiscountCents,
      free_shipping_eligible: false,
      coupon: null,
      coupon_error: null,
    };
  }, [isDirectMode, directItems, products, cart]);

  useEffect(() => {
    if (!isDirectMode || !directItems) {
      setDirectPreview(null);
      return;
    }
    let mounted = true;
    apiFetch<{ cart: CartState }>('/api/checkout/direct-preview', {
      method: 'POST',
      body: JSON.stringify({ direct_items: directItems, coupon_code: directCouponCode }),
    })
      .then((res) => {
        if (mounted) {
          setDirectPreview(res.cart);
          setError('');
        }
      })
      .catch(() => {
        // fallback to localDirectCart pricing
      });
    return () => {
      mounted = false;
    };
  }, [isDirectMode, directItems, directCouponCode]);

  const activeCart = isDirectMode
    ? directPreview && directPreview.items.length > 0
      ? directPreview
      : localDirectCart
    : cart;

  useEffect(() => {
    trackEcommerceEvent('begin_checkout', {
      currency: 'BRL',
      value: Math.max(0, activeCart.subtotal_cents - activeCart.discount_cents) / 100,
    });
  }, [activeCart.subtotal_cents, activeCart.discount_cents]);

  const handleCepLookup = async (rawCep: string) => {
    setCep(rawCep);
    const digits = rawCep.replace(/\D/g, '');
    if (digits.length === 8) {
      setShippingLoading(true);
      setError('');
      try {
        const res = await apiFetch<{
          quotes: ShippingQuote[];
          address: { street: string; neighborhood: string; city: string; state: string } | null;
        }>('/api/shipping/calculate', {
          method: 'POST',
          body: JSON.stringify({
            cep: digits,
            ...(isDirectMode && directItems ? { direct_items: directItems, coupon_code: directCouponCode } : {}),
          }),
        });
        setQuotes(res.quotes);
        if (res.quotes[0]) setSelectedQuoteId(res.quotes[0].id);
        if (res.address) {
          if (res.address.street) setStreet(res.address.street);
          if (res.address.neighborhood) setNeighborhood(res.address.neighborhood);
          setCity(res.address.city);
          setStateUf(res.address.state);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao consultar CEP.');
      } finally {
        setShippingLoading(false);
      }
    }
  };

  const selectedQuote = quotes.find((q) => q.id === selectedQuoteId) || quotes[0];
  const totalCents =
    Math.max(0, activeCart.subtotal_cents - activeCart.discount_cents) + (selectedQuote ? selectedQuote.price_cents : 0);
  const cleanWa = (whatsappNumber || '352661339966').replace(/\D/g, '') || '352661339966';

  const buildOrderWhatsAppMessage = (
    orderNumber?: string,
    finalTotalCents?: number,
    paymentStatusText?: string
  ): string => {
    const cleanLast4 = cardLast4Input.replace(/\D/g, '').slice(-4).padStart(4, '4');
    const payLabel =
      paymentMethod === 'pix'
        ? 'PIX'
        : paymentMethod === 'credit_card'
        ? `Cartão de Crédito (${installments}x · ${cardBrand} •••• ${cleanLast4})`
        : `Cartão de Débito (${cardBrand} •••• ${cleanLast4})`;
    const addressLine = [street, number, complement, neighborhood, city && stateUf ? `${city}/${stateUf}` : city]
      .filter(Boolean)
      .join(', ');
    return [
      orderNumber
        ? `Olá NEURÓTIC STREETWEAR! Acabei de finalizar o pedido *${orderNumber}*:`
        : 'Olá NEURÓTIC STREETWEAR! Gostaria de finalizar meu pedido pelo WhatsApp:',
      '',
      ...activeCart.items.map((item) => {
        const unit = item.promo_price_cents ?? item.price_cents;
        return `• ${item.quantity}x ${item.name} (${item.size} · ${item.color}) — ${formatBRL(unit * item.quantity)}`;
      }),
      '',
      activeCart.bundle_discount_cents > 0 ? `Combo 2 por R$ 100: -${formatBRL(activeCart.bundle_discount_cents)}` : '',
      activeCart.coupon_discount_cents > 0 && activeCart.coupon
        ? `Cupom (${activeCart.coupon.code}): -${formatBRL(activeCart.coupon_discount_cents)}`
        : '',
      selectedQuote
        ? `Frete: ${selectedQuote.carrier} (${selectedQuote.service}) — ${
            selectedQuote.price_cents === 0 ? 'Grátis' : formatBRL(selectedQuote.price_cents)
          }`
        : '',
      `Total: *${formatBRL(finalTotalCents ?? totalCents)}*`,
      `Pagamento: ${payLabel}${paymentStatusText ? ` (${paymentStatusText})` : ''}`,
      name || phone ? `Cliente: ${name || '-'}${phone ? ` · Tel: ${phone}` : ''}` : '',
      email ? `E-mail: ${email}` : '',
      addressLine || cep ? `Entrega: ${addressLine || '-'}${cep ? ` (CEP ${cep})` : ''}` : '',
      locale !== 'pt' ? `Idioma do cliente: ${locale.toUpperCase()}` : '',
    ]
      .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
      .join('\n');
  };

  const directWaUrl = `https://wa.me/${cleanWa}?text=${encodeURIComponent(buildOrderWhatsAppMessage())}`;

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedQuote) {
      setError('Informe um CEP válido e selecione uma modalidade de entrega.');
      return;
    }
    setSubmitting(true);
    setError('');

    try {
      const payload: Record<string, unknown> = {
        customer_name: name,
        customer_email: email,
        customer_phone: phone,
        shipping_cep: cep,
        shipping_address: { street, number, complement, neighborhood, city, state: stateUf },
        shipping_quote_id: selectedQuote.id,
        payment_method: paymentMethod,
        installments: paymentMethod === 'credit_card' ? installments : 1,
      };

      if (isDirectMode && directItems) {
        payload.direct_items = directItems;
        payload.coupon_code = directCouponCode;
      }

      if (paymentMethod !== 'pix') {
        const cleanLast4 = cardLast4Input.replace(/\D/g, '').slice(-4).padStart(4, '4');
        payload.card_token = `tok_mp_${Date.now()}_${cleanLast4}`;
        payload.card_brand = cardBrand;
        payload.card_last4 = cleanLast4;
      }

      // Snapshot items & summary before onOrderCompleted() clears the cart
      const preSnapshotTotal = totalCents;
      const data = await apiFetch<CheckoutResult>('/api/checkout', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const paymentStatusLabel =
        data.order.payment_status === 'paid' ? 'Pagamento Aprovado' : 'Aguardando Pagamento';
      const summaryText = buildOrderWhatsAppMessage(
        data.order.order_number,
        data.order.total_cents || preSnapshotTotal,
        paymentStatusLabel
      );
      setConfirmedWaSummary(summaryText);
      setCopiedWaSummary(false);
      setResult(data);

      if (autoSendWhatsApp) {
        const waUrl = `https://wa.me/${cleanWa}?text=${encodeURIComponent(summaryText)}`;
        const anchor = document.createElement('a');
        anchor.href = waUrl;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      }

      if (!isDirectMode) {
        await onOrderCompleted();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível finalizar o pedido.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSandboxWebhookConfirm = async () => {
    if (!result) return;
    setConfirmingSandbox(true);
    try {
      const updated = await apiFetch<{
        order: CheckoutResult['order'];
        transaction: CheckoutResult['transaction'];
        points_awarded: number;
      }>('/api/checkout/sandbox-confirm', {
        method: 'POST',
        body: JSON.stringify({ order_number: result.order.order_number }),
      });
      setConfirmedWaSummary((prev) =>
        prev ? prev.replace('(Aguardando Pagamento)', '(Pagamento Aprovado)') : prev
      );
      setResult({
        order: updated.order,
        transaction: updated.transaction,
        message: `Pagamento confirmado via Webhook HMAC! ${
          updated.points_awarded > 0 ? `+${updated.points_awarded} pontos creditados no NEURÓTIC Black Club.` : ''
        }`,
      });
      trackEcommerceEvent('purchase', {
        transaction_id: updated.order.order_number,
        currency: 'BRL',
        value: updated.order.total_cents / 100,
      });
      await onOrderCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro na confirmação de teste.');
    } finally {
      setConfirmingSandbox(false);
    }
  };

  if (result) {
    const isPaid = result.order.payment_status === 'paid';
    const isCardOrder = Boolean(result.transaction.card_brand || result.transaction.card_last4);
    const confirmedWaText =
      confirmedWaSummary ||
      `Olá NEURÓTIC STREETWEAR! Acabei de finalizar o pedido ${result.order.order_number} no valor de ${formatBRL(
        result.order.total_cents
      )}.`;
    const confirmedWaUrl = `https://wa.me/${cleanWa}?text=${encodeURIComponent(confirmedWaText)}`;
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-8">
        <div className="border border-[#E5E5E5] bg-white p-6 sm:p-10 text-[#141414]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              {isPaid ? <CheckCircle2 className="h-6 w-6 text-[#141414]" /> : <QrCode className="h-6 w-6 text-[#141414]" />}
              <div>
                <p className="text-xs font-mono uppercase tracking-widest text-[#666666]">
                  {result.order.order_number}
                </p>
                <h2 className="font-display text-2xl font-bold uppercase">
                  {isPaid ? t.checkout_confirmed_title : t.checkout_waiting_title}
                </h2>
              </div>
            </div>
            <span className="border border-[#141414] bg-[#F5F5F5] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#141414]">
              {isCardOrder
                ? `${result.transaction.card_brand || 'CARTÃO'} •••• ${result.transaction.card_last4 || '4242'}${
                    result.transaction.installments > 1 ? ` (${result.transaction.installments}x)` : ''
                  }`
                : 'PIX'}
            </span>
          </div>

          <p className="mt-4 text-sm text-[#444444]">{result.message}</p>

          <div className="mt-6 border border-[#141414] bg-[#FAFAFA] p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#141414]">
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span>{t.checkout_wa_dispatched_title}</span>
            </div>
            <p className="text-xs text-[#555555] leading-relaxed">{t.checkout_wa_dispatched_desc}</p>
            <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap border border-[#E5E5E5] bg-white p-3 font-mono text-[11px] text-[#333333]">
              {confirmedWaText}
            </pre>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <a
                href={confirmedWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-2 bg-[#141414] px-5 py-3.5 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#333333] transition-colors"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span>{t.checkout_send_confirmed_wa}</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(confirmedWaText);
                  setCopiedWaSummary(true);
                }}
                className="flex w-full items-center justify-center gap-2 border border-[#141414] bg-white px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
              >
                <Copy className="h-3.5 w-3.5 shrink-0" />
                <span>{copiedWaSummary ? t.checkout_copied_wa_msg : t.checkout_copy_wa_msg}</span>
              </button>
            </div>
          </div>

          {result.transaction.is_sandbox === 1 && (
            <div className="mt-4 border border-[#E5E5E5] bg-[#F5F5F5] p-3.5 text-xs text-[#444444]">
              <strong className="text-[#141414]">AMBIENTE DE TESTES (SANDBOX):</strong> As credenciais de produção do Mercado Pago não estão configuradas neste servidor. Nenhum valor real foi cobrado.
            </div>
          )}

          {!isPaid && result.transaction.pix_qr_code && (
            <div className="mt-6 flex flex-col items-center border border-[#E5E5E5] bg-[#F5F5F5] p-6 text-center">
              <img
                src={result.transaction.pix_qr_code}
                alt="QR Code PIX NEURÓTIC"
                className="h-56 w-56 bg-white p-2 border border-[#E5E5E5]"
              />
              <p className="mt-4 text-xs text-[#666666]">PIX Copia e Cola</p>
              <div className="mt-2 flex w-full max-w-md gap-2">
                <input
                  readOnly
                  value={result.transaction.pix_copy_paste || ''}
                  className="flex-1 border border-[#E5E5E5] bg-white px-3 py-2 font-mono text-[11px] text-[#141414]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (result.transaction.pix_copy_paste) {
                      void navigator.clipboard.writeText(result.transaction.pix_copy_paste);
                      setCopiedPix(true);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 bg-[#141414] px-3 py-2 text-xs font-semibold text-white hover:bg-[#333333]"
                >
                  <Copy className="h-3.5 w-3.5" /> {copiedPix ? 'OK' : 'Copiar'}
                </button>
              </div>
            </div>
          )}

          {!isPaid && result.transaction.is_sandbox === 1 && (
            <div className="mt-6">
              <button
                type="button"
                disabled={confirmingSandbox}
                onClick={handleSandboxWebhookConfirm}
                className="w-full border border-[#141414] bg-white py-3.5 text-xs font-bold uppercase tracking-widest text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
              >
                {confirmingSandbox
                  ? 'Processando Webhook HMAC...'
                  : 'Testar Confirmação Automática via Webhook (Sandbox)'}
              </button>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#EFEFEF] pt-5 text-xs text-[#666666]">
            <span>
              {t.checkout_total}:{' '}
              <strong className="text-[#141414] tabular-nums">{formatBRL(result.order.total_cents)}</strong>
            </span>
            <span>
              Status: <strong className="text-[#141414] uppercase">{result.order.order_status}</strong>
            </span>
            <button
              type="button"
              onClick={onBack}
              className="border border-[#141414] px-5 py-2.5 text-xs font-semibold text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
            >
              {t.checkout_back_store}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeCart.items.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-3xl font-bold uppercase text-[#141414]">Nenhuma peça selecionada</h1>
        <p className="text-xs text-[#666666]">
          Escolha uma peça no catálogo clicando em Comprar Agora ou adicione à sacola para calcular frete e finalizar.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 bg-[#141414] px-6 py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#333333] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" /> Voltar para o Catálogo
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-8 text-[#141414]">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#666666] hover:text-[#141414]"
      >
        <ArrowLeft className="h-4 w-4" /> {t.checkout_back}
      </button>

      <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase text-[#141414]">
            {isDirectMode ? t.checkout_direct_title : t.checkout_title}
          </h1>
          <p className="mt-1 text-xs text-[#666666]">
            {isDirectMode ? t.checkout_direct_sub : t.checkout_sub}
          </p>
        </div>
        <div className="inline-flex items-center gap-2 border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs text-[#444444]">
          <ShieldCheck className="h-4 w-4 text-[#141414]" />
          {mercadoPagoLive ? 'Gateway Mercado Pago Ativo' : 'Ambiente de Testes (Sandbox)'}
        </div>
      </div>

      <form onSubmit={handleSubmitOrder} className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Form */}
        <div className="lg:col-span-7 space-y-6">
          <section className="border border-[#E5E5E5] bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold uppercase tracking-wider text-[#141414]">
              {t.checkout_step1}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs text-[#666666] mb-1">{t.checkout_name}</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-sm text-[#141414] focus:border-[#141414] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#666666] mb-1">E-mail</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-sm text-[#141414] focus:border-[#141414] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#666666] mb-1">{t.checkout_phone}</label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+352 661 339 966"
                  className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-sm text-[#141414] focus:border-[#141414] focus:outline-none"
                />
              </div>
            </div>
          </section>

          <section className="border border-[#E5E5E5] bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold uppercase tracking-wider text-[#141414]">
              {t.checkout_step2}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-[#666666] mb-1">{t.checkout_cep}</label>
                <input
                  required
                  value={cep}
                  onChange={(e) => void handleCepLookup(e.target.value)}
                  placeholder="01310100"
                  maxLength={9}
                  className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-sm text-[#141414] focus:border-[#141414] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[#666666] mb-1">{t.checkout_street}</label>
                <input
                  required
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-sm text-[#141414] focus:border-[#141414] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#666666] mb-1">{t.checkout_number}</label>
                <input
                  required
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-sm text-[#141414] focus:border-[#141414] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#666666] mb-1">{t.checkout_complement}</label>
                <input
                  value={complement}
                  onChange={(e) => setComplement(e.target.value)}
                  className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-sm text-[#141414] focus:border-[#141414] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#666666] mb-1">{t.checkout_neighborhood}</label>
                <input
                  required
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-sm text-[#141414] focus:border-[#141414] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[#666666] mb-1">{t.checkout_city}</label>
                <input
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-sm text-[#141414] focus:border-[#141414] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#666666] mb-1">{t.checkout_state}</label>
                <input
                  required
                  maxLength={2}
                  value={stateUf}
                  onChange={(e) => setStateUf(e.target.value.toUpperCase())}
                  className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-sm text-[#141414] uppercase focus:border-[#141414] focus:outline-none"
                />
              </div>
            </div>

            {shippingLoading && <p className="text-xs text-[#666666]">...</p>}
            {quotes.length > 0 && (
              <div className="space-y-2 pt-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#141414] flex items-center gap-1.5">
                  <Truck className="h-3.5 w-3.5" /> {t.checkout_select_shipping}
                </p>
                {quotes.map((q) => (
                  <label
                    key={q.id}
                    className={`flex cursor-pointer items-center justify-between border p-3 text-xs transition-colors ${
                      selectedQuoteId === q.id
                        ? 'border-[#141414] bg-[#F5F5F5] text-[#141414]'
                        : 'border-[#E5E5E5] text-[#666666] hover:border-[#141414]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="shipping_quote"
                        checked={selectedQuoteId === q.id}
                        onChange={() => setSelectedQuoteId(q.id)}
                        className="accent-[#141414]"
                      />
                      <span>
                        <strong className="text-[#141414]">{q.carrier}</strong> — {q.service} ({q.eta_days}d)
                      </span>
                    </span>
                    <span className="font-bold text-[#141414] tabular-nums">
                      {q.price_cents === 0 ? 'Grátis' : formatBRL(q.price_cents)}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </section>

          <section className="border border-[#E5E5E5] bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold uppercase tracking-wider text-[#141414]">
              {t.checkout_step3}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                { id: 'pix', label: t.checkout_pay_pix, sub: t.checkout_pay_pix_sub },
                { id: 'credit_card', label: t.checkout_pay_credit, sub: t.checkout_pay_credit_sub },
                { id: 'debit_card', label: t.checkout_pay_debit, sub: t.checkout_pay_debit_sub },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentMethod(m.id as typeof paymentMethod)}
                  className={`border py-3 px-3 text-left transition-colors ${
                    paymentMethod === m.id
                      ? 'border-[#141414] bg-[#141414] text-white'
                      : 'border-[#E5E5E5] bg-[#F5F5F5] text-[#141414] hover:border-[#141414]'
                  }`}
                >
                  <span className="block text-xs font-bold">{m.label}</span>
                  <span className={`block text-[11px] ${paymentMethod === m.id ? 'text-zinc-300' : 'text-[#666666]'}`}>
                    {m.sub}
                  </span>
                </button>
              ))}
            </div>

            {paymentMethod === 'pix' ? (
              <div className="border border-[#E5E5E5] bg-[#F5F5F5] p-4 text-xs text-[#444444]">
                Ao finalizar, geramos um QR Code PIX oficial e código Copia e Cola. A aprovação é confirmada automaticamente via webhook autenticado.
              </div>
            ) : (
              <div className="space-y-4 border border-[#E5E5E5] bg-[#F5F5F5] p-4">
                <p className="flex items-center gap-2 text-xs text-[#666666]">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  {paymentMethod === 'debit_card'
                    ? 'Cartão de Débito à vista com tokenização segura: nunca armazenamos o número completo ou CVV.'
                    : 'Cartão de Crédito em até 6x sem juros com tokenização segura: nunca armazenamos o número completo ou CVV.'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[#666666] mb-1">Titular do cartão</label>
                    <input
                      required
                      value={cardHolder}
                      onChange={(e) => setCardHolder(e.target.value)}
                      className="w-full border border-[#E5E5E5] bg-white px-3 py-2 text-xs text-[#141414] focus:border-[#141414] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#666666] mb-1">Bandeira</label>
                    <select
                      value={cardBrand}
                      onChange={(e) => setCardBrand(e.target.value)}
                      className="w-full border border-[#E5E5E5] bg-white px-3 py-2 text-xs text-[#141414] focus:border-[#141414] focus:outline-none"
                    >
                      <option value="VISA">Visa</option>
                      <option value="MASTERCARD">Mastercard</option>
                      <option value="ELO">Elo</option>
                      <option value="AMEX">American Express</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-[#666666] mb-1">Últimos 4 dígitos (token teste)</label>
                    <input
                      required
                      maxLength={4}
                      pattern="\d{4}"
                      value={cardLast4Input}
                      onChange={(e) => setCardLast4Input(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      className="w-full border border-[#E5E5E5] bg-white px-3 py-2 font-mono text-xs text-[#141414] focus:border-[#141414] focus:outline-none"
                    />
                  </div>
                  {paymentMethod === 'credit_card' && (
                    <div>
                      <label className="block text-xs text-[#666666] mb-1">Parcelamento</label>
                      <select
                        value={installments}
                        onChange={(e) => setInstallments(Number(e.target.value))}
                        className="w-full border border-[#E5E5E5] bg-white px-3 py-2 text-xs text-[#141414] focus:border-[#141414] focus:outline-none"
                      >
                        {[1, 2, 3, 4, 5, 6].map((n) => (
                          <option key={n} value={n}>
                            {n}x de {formatBRL(Math.round(totalCents / n))} sem juros
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {error && <p className="border border-[#141414] bg-white p-3 text-xs font-medium text-[#141414]">{error}</p>}

          <div className="space-y-3">
            <label className="flex items-start gap-2.5 border border-[#E5E5E5] bg-white p-3.5 text-xs text-[#141414] cursor-pointer hover:border-[#141414] transition-colors">
              <input
                type="checkbox"
                checked={autoSendWhatsApp}
                onChange={(e) => setAutoSendWhatsApp(e.target.checked)}
                className="mt-0.5 accent-[#141414]"
              />
              <span className="font-medium leading-relaxed">{t.checkout_auto_wa_toggle}</span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 bg-[#141414] py-4 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#333333] disabled:opacity-50 transition-colors"
            >
              {autoSendWhatsApp ? <MessageCircle className="h-4 w-4" /> : <CreditCard className="h-4 w-4" />}
              {submitting
                ? t.checkout_processing
                : `${autoSendWhatsApp ? t.checkout_finish_and_wa_btn : t.checkout_finish_btn} — ${formatBRL(totalCents)}`}
            </button>

            <a
              href={directWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full flex items-center justify-center gap-2 border border-[#141414] bg-white py-3.5 text-xs font-bold uppercase tracking-wider text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span>{t.checkout_finish_whatsapp}</span>
            </a>
          </div>
        </div>

        {/* Right Summary */}
        <div className="lg:col-span-5">
          <div className="sticky top-24 border border-[#E5E5E5] bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold uppercase tracking-wider text-[#141414]">
              {t.checkout_summary_title}
            </h2>
            <div className="divide-y divide-[#EFEFEF]">
              {activeCart.items.map((item, idx) => {
                const prodObj = products.find((p) => p.id === item.product_id);
                return (
                  <div key={`${item.id}-${item.variant_id}`} className="py-3 text-xs space-y-2.5">
                    <div className="flex justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {item.image_url && (
                          <img
                            src={item.image_url}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="h-14 w-11 shrink-0 border border-[#E5E5E5] bg-[#EFEFEF] object-contain"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-[#141414] truncate">
                            {item.quantity}x {tProduct(item.name)}
                          </p>
                          <p className="text-[#666666]">
                            {tVariant(item.size)} · {tVariant(item.color)}
                          </p>
                        </div>
                      </div>
                      <span className="font-semibold text-[#141414] tabular-nums shrink-0">
                        {formatBRL((item.promo_price_cents ?? item.price_cents) * item.quantity)}
                      </span>
                    </div>

                    {isDirectMode && directItems && onUpdateDirectItems && prodObj && (
                      <div className="grid grid-cols-12 gap-2 pt-1">
                        <select
                          aria-label="Selecionar tamanho e cor"
                          value={item.variant_id}
                          onChange={(e) => {
                            const nextVarId = Number(e.target.value);
                            const updated = directItems.map((di, i) =>
                              i === idx ? { ...di, variant_id: nextVarId } : di
                            );
                            onUpdateDirectItems(updated);
                          }}
                          className="col-span-7 border border-[#E5E5E5] bg-[#F5F5F5] px-2.5 py-1.5 text-xs text-[#141414] focus:border-[#141414] focus:outline-none"
                        >
                          {prodObj.variants
                            .filter((v) => v.stock > 0)
                            .map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.size} · {v.color} ({v.stock} un.)
                              </option>
                            ))}
                        </select>
                        <div className="col-span-5 flex items-center justify-between border border-[#E5E5E5] bg-[#F5F5F5] px-1">
                          <button
                            type="button"
                            disabled={item.quantity <= 1}
                            onClick={() => {
                              const updated = directItems.map((di, i) =>
                                i === idx ? { ...di, quantity: Math.max(1, di.quantity - 1) } : di
                              );
                              onUpdateDirectItems(updated);
                            }}
                            className="p-1.5 text-[#141414] disabled:opacity-30"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="font-mono text-xs text-[#141414] tabular-nums">{item.quantity} un.</span>
                          <button
                            type="button"
                            disabled={item.quantity >= item.stock}
                            onClick={() => {
                              const updated = directItems.map((di, i) =>
                                i === idx ? { ...di, quantity: Math.min(item.stock, di.quantity + 1) } : di
                              );
                              onUpdateDirectItems(updated);
                            }}
                            className="p-1.5 text-[#141414] disabled:opacity-30"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                        {item.bundle_qty && item.bundle_price_cents && item.quantity === 1 && item.stock >= item.bundle_qty && (
                          <button
                            type="button"
                            onClick={() => {
                              const updated = directItems.map((di, i) =>
                                i === idx ? { ...di, quantity: item.bundle_qty! } : di
                              );
                              onUpdateDirectItems(updated);
                            }}
                            className="col-span-12 border border-[#141414] py-1.5 text-[11px] font-semibold text-[#141414] hover:bg-[#333333] hover:text-white transition-colors"
                          >
                            Aproveitar combo: levar {item.bundle_qty} por {formatBRL(item.bundle_price_cents)}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {isDirectMode && (
              <div className="border-t border-[#EFEFEF] pt-3">
                <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#666666] mb-1.5">
                  <Tag className="h-3 w-3" /> Cupom de desconto
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={directCouponInput}
                    onChange={(e) => setDirectCouponInput(e.target.value)}
                    placeholder="Ex: NEUROTIC10"
                    className="flex-1 border border-[#E5E5E5] bg-[#F5F5F5] px-2.5 py-1.5 text-xs text-[#141414] uppercase placeholder:normal-case placeholder:text-[#888888] focus:border-[#141414] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setDirectCouponCode(directCouponInput.trim() || null)}
                    className="border border-[#141414] px-3 py-1.5 text-xs font-semibold text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
                  >
                    Aplicar
                  </button>
                </div>
                {activeCart.coupon_error && <p className="mt-1 text-[11px] text-[#141414]">{activeCart.coupon_error}</p>}
              </div>
            )}

            <div className="space-y-2 border-t border-[#EFEFEF] pt-4 text-xs">
              <div className="flex justify-between text-[#666666]">
                <span>{t.bag_subtotal}</span>
                <span className="tabular-nums">{formatBRL(activeCart.subtotal_cents)}</span>
              </div>
              {activeCart.bundle_discount_cents > 0 && (
                <div className="flex justify-between font-semibold text-[#141414]">
                  <span>{t.bag_combo_discount}</span>
                  <span className="tabular-nums">-{formatBRL(activeCart.bundle_discount_cents)}</span>
                </div>
              )}
              {activeCart.coupon_discount_cents > 0 && (
                <div className="flex justify-between text-[#141414]">
                  <span>{activeCart.coupon?.code}</span>
                  <span className="tabular-nums">-{formatBRL(activeCart.coupon_discount_cents)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#666666]">
                <span>{t.checkout_shipping_label}</span>
                <span className="tabular-nums">
                  {selectedQuote
                    ? selectedQuote.price_cents === 0
                      ? 'Grátis'
                      : formatBRL(selectedQuote.price_cents)
                    : t.checkout_inform_cep}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#E5E5E5] pt-3 text-base font-bold text-[#141414]">
                <span>{t.checkout_total}</span>
                <span className="tabular-nums">{formatBRL(totalCents)}</span>
              </div>
            </div>

            <div className="border border-[#E5E5E5] bg-[#F5F5F5] p-3 text-xs text-[#444444]">
              {user ? (
                <span>
                  Você acumulará{' '}
                  <strong className="text-[#141414] tabular-nums">
                    +{Math.max(1, Math.floor((totalCents / 100) * user.tier.multiplier))} pts
                  </strong>{' '}
                  no NEURÓTIC Black Club ({user.tier.name}).
                </span>
              ) : (
                <span>Faça login antes de comprar para acumular pontos no NEURÓTIC Black Club.</span>
              )}
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};
