import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Database,
  Download,
  Megaphone,
  Package,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { apiFetch, formatBRL } from '../lib/api';
import type { Category, Product, UserProfile } from '../types';

interface AdminPanelProps {
  user: UserProfile | null;
  onBack: () => void;
  onStoreChanged: () => Promise<void>;
}

interface DashboardData {
  metrics: {
    total_revenue_cents: number;
    today_revenue_cents: number;
    month_revenue_cents: number;
    total_orders: number;
    paid_orders: number;
    avg_ticket_cents: number;
    customer_count: number;
  };
  low_stock: Array<{ id: number; product_name: string; sku: string; size: string; color: string; stock: number }>;
  top_products: Array<{ product_name: string; sku: string; units_sold: number; revenue_cents: number }>;
  daily_chart: Array<{ day: string; orders_count: number; revenue_cents: number }>;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ user, onBack, onStoreChanged }) => {
  const [section, setSection] = useState<'dashboard' | 'products' | 'orders' | 'customers' | 'marketing' | 'security'>('dashboard');
  const [dash, setDash] = useState<DashboardData | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<
    Array<{
      id: number;
      order_number: string;
      customer_name: string;
      customer_email: string;
      total_cents: number;
      payment_method: string;
      payment_status: string;
      order_status: string;
      tracking_code: string;
      cancellation_requested: number;
      created_at: string;
    }>
  >([]);
  const [customersData, setCustomersData] = useState<{
    customers: Array<{
      id: number;
      name: string;
      email: string;
      phone: string;
      loyalty_points: number;
      orders_count: number;
      total_spent_cents: number;
    }>;
    tickets: Array<{ id: number; name: string; email: string; subject: string; message: string; status: string; admin_reply: string }>;
    reviews: Array<{ id: number; product_name: string; author_name: string; rating: number; comment: string; status: string }>;
  } | null>(null);
  const [marketing, setMarketing] = useState<{
    coupons: Array<{ id: number; code: string; type: string; value: number; uses_count: number; max_uses: number | null; active: number; owner_email?: string; description: string }>;
    subscribers: Array<{ id: number; email: string; consent_at: string }>;
    settings: Record<string, string>;
  } | null>(null);
  const [secData, setSecData] = useState<{
    logs: Array<{ id: number; event_type: string; ip_address: string; details_json: string; created_at: string }>;
    backups: Array<{ id: number; filename: string; size_bytes: number; created_by: string; created_at: string }>;
  } | null>(null);

  const [notice, setNotice] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);

  // Product Form State
  const [pSku, setPSku] = useState('');
  const [pName, setPName] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pCat, setPCat] = useState('camisetas');
  const [pPriceReais, setPPriceReais] = useState('59.90');
  const [pPromoReais, setPPromoReais] = useState('');
  const [pBundleQty, setPBundleQty] = useState('2');
  const [pBundlePriceReais, setPBundlePriceReais] = useState('100.00');
  const [pWeight, setPWeight] = useState('450');
  const [pNew, setPNew] = useState(true);
  const [pBest, setPBest] = useState(false);
  const [pExcl, setPExcl] = useState(false);
  const [pFeatured, setPFeatured] = useState(true);
  const [pImages, setPImages] = useState<string[]>([]);
  const [pVariants, setPVariants] = useState<Array<{ id?: number; size: string; color: string; color_hex: string; stock: number }>>([
    { size: 'M', color: 'Preto', color_hex: '#050505', stock: 10 },
    { size: 'G', color: 'Preto', color_hex: '#050505', stock: 10 },
  ]);
  const [newCatName, setNewCatName] = useState('');

  // Coupon Form State
  const [cCode, setCCode] = useState('');
  const [cType, setCType] = useState<'percent' | 'fixed' | 'free_shipping'>('percent');
  const [cValue, setCValue] = useState('15');
  const [cMinReais, setCMinReais] = useState('200');
  const [cDesc, setCDesc] = useState('');

  // Settings form
  const [settingsForm, setSettingsForm] = useState<Record<string, string>>({});

  const loadAll = async () => {
    try {
      const [d, p, o, c, m, s] = await Promise.all([
        apiFetch<DashboardData>('/api/admin/dashboard'),
        apiFetch<{ products: Product[]; categories: Category[] }>('/api/admin/products'),
        apiFetch<{ orders: typeof orders }>('/api/admin/orders'),
        apiFetch<NonNullable<typeof customersData>>('/api/admin/customers'),
        apiFetch<NonNullable<typeof marketing>>('/api/admin/marketing'),
        apiFetch<NonNullable<typeof secData>>('/api/admin/security-backups'),
      ]);
      setDash(d);
      setProducts(p.products);
      setCategories(p.categories);
      setOrders(o.orders);
      setCustomersData(c);
      setMarketing(m);
      setSettingsForm(m.settings);
      setSecData(s);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Erro ao carregar painel administrativo.');
    }
  };

  useEffect(() => {
    if (user?.role === 'admin') {
      void loadAll();
    }
  }, [user]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-bold text-white">Acesso Restrito ao Administrador</h1>
        <p className="mt-3 text-sm text-zinc-400">
          Esta área é protegida por controle de função (RBAC). Entre com uma conta de administrador autorizada.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-6 border border-white px-6 py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-white hover:text-[#050505]"
        >
          Voltar para a Loja
        </button>
      </div>
    );
  }

  const handleUploadProductImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await apiFetch<{ url: string }>('/api/upload', { method: 'POST', body: fd });
      setPImages((prev) => [...prev, res.url]);
      setNotice('Imagem enviada e validada com sucesso.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Erro no upload.');
    }
  };

  const resetProductForm = () => {
    setEditingId(null);
    setPSku('');
    setPName('');
    setPDesc('');
    setPPriceReais('59.90');
    setPPromoReais('');
    setPBundleQty('2');
    setPBundlePriceReais('100.00');
    setPWeight('450');
    setPImages([]);
    setPVariants([
      { size: 'P', color: 'Branco', color_hex: '#FFFFFF', stock: 15 },
      { size: 'M', color: 'Branco', color_hex: '#FFFFFF', stock: 20 },
      { size: 'G', color: 'Branco', color_hex: '#FFFFFF', stock: 18 },
      { size: 'GG', color: 'Branco', color_hex: '#FFFFFF', stock: 12 },
    ]);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedBundleQty = pBundleQty.trim() ? Number(pBundleQty) : null;
    const parsedBundlePrice = pBundlePriceReais.trim()
      ? Math.round(Number(pBundlePriceReais.replace(',', '.')) * 100)
      : null;

    const payload = {
      sku: pSku,
      name: pName,
      description: pDesc,
      category_slug: pCat,
      price_cents: Math.round(Number(pPriceReais.replace(',', '.')) * 100),
      promo_price_cents: pPromoReais ? Math.round(Number(pPromoReais.replace(',', '.')) * 100) : null,
      bundle_qty: parsedBundleQty && parsedBundleQty > 1 ? parsedBundleQty : null,
      bundle_price_cents: parsedBundleQty && parsedBundleQty > 1 && parsedBundlePrice ? parsedBundlePrice : null,
      weight_grams: Number(pWeight) || 450,
      is_new_release: pNew,
      is_best_seller: pBest,
      is_exclusive: pExcl,
      is_featured: pFeatured,
      active: true,
      images: pImages.filter(Boolean),
      variants: pVariants,
    };

    try {
      if (editingId) {
        await apiFetch(`/api/admin/products/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) });
        setNotice('Produto atualizado com sucesso.');
      } else {
        await apiFetch('/api/admin/products', { method: 'POST', body: JSON.stringify(payload) });
        setNotice('Produto cadastrado com sucesso.');
      }
      resetProductForm();
      await loadAll();
      await onStoreChanged();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Erro ao salvar produto.');
    }
  };

  const startEditProduct = (prod: Product) => {
    setEditingId(prod.id);
    setPSku(prod.sku);
    setPName(prod.name);
    setPDesc(prod.description);
    setPCat(prod.category_slug);
    setPPriceReais((prod.price_cents / 100).toFixed(2));
    setPPromoReais(prod.promo_price_cents ? (prod.promo_price_cents / 100).toFixed(2) : '');
    setPBundleQty(prod.bundle_qty ? String(prod.bundle_qty) : '');
    setPBundlePriceReais(prod.bundle_price_cents ? (prod.bundle_price_cents / 100).toFixed(2) : '');
    setPWeight(String(prod.weight_grams));
    setPNew(prod.is_new_release);
    setPBest(prod.is_best_seller);
    setPExcl(prod.is_exclusive);
    setPFeatured(prod.is_featured);
    setPImages(prod.images.map((i) => i.url));
    setPVariants(
      prod.variants.map((v) => ({
        id: v.id,
        size: v.size,
        color: v.color,
        color_hex: v.color_hex,
        stock: v.stock,
      }))
    );
  };

  const maxChartRev = Math.max(100, ...(dash?.daily_chart.map((d) => d.revenue_cents) || [100]));

  return (
    <div className="min-h-screen bg-[#050505] text-white">
      {/* Top Bar */}
      <div className="border-b border-white/10 bg-[#0D0D0F] px-4 py-4 sm:px-8">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 border border-white/20 px-3 py-1.5 text-xs font-semibold hover:bg-white hover:text-[#050505]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Loja
            </button>
            <h1 className="font-display text-lg font-bold tracking-wider">PAINEL ADMINISTRATIVO NEURÓTIC</h1>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 border border-white/15 px-3 py-1.5 text-xs text-zinc-300 hover:border-white hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Atualizar Dados
          </button>
        </div>
      </div>

      <div className="mx-auto grid max-w-[1440px] grid-cols-1 lg:grid-cols-12">
        {/* Sidebar */}
        <aside className="border-b border-white/10 lg:border-b-0 lg:border-r lg:col-span-2 p-4 flex lg:flex-col gap-1.5 overflow-x-auto">
          {[
            { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
            { id: 'products', label: 'Produtos', icon: ShoppingBag },
            { id: 'orders', label: 'Pedidos', icon: Package },
            { id: 'customers', label: 'Clientes & Feedback', icon: Users },
            { id: 'marketing', label: 'Marketing & Loja', icon: Megaphone },
            { id: 'security', label: 'Segurança & Backups', icon: ShieldAlert },
          ].map((nav) => {
            const Icon = nav.icon;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => setSection(nav.id as typeof section)}
                className={`flex items-center gap-2.5 px-3 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  section === nav.id ? 'bg-white text-[#050505]' : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon className="h-4 w-4" />
                {nav.label}
              </button>
            );
          })}
        </aside>

        {/* Main Workspace */}
        <main className="lg:col-span-10 p-6 sm:p-8 space-y-6">
          {notice && (
            <div className="flex items-center justify-between border border-white/30 bg-[#0D0D0F] px-4 py-3 text-xs">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice('')} className="underline">
                Fechar
              </button>
            </div>
          )}

          {/* DASHBOARD */}
          {section === 'dashboard' && dash && (
            <div className="space-y-8">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: 'Faturamento Total', val: formatBRL(dash.metrics.total_revenue_cents) },
                  { label: 'Vendas Hoje', val: formatBRL(dash.metrics.today_revenue_cents) },
                  { label: 'Vendas no Mês', val: formatBRL(dash.metrics.month_revenue_cents) },
                  { label: 'Ticket Médio', val: formatBRL(dash.metrics.avg_ticket_cents) },
                  { label: 'Pedidos Pagos / Total', val: `${dash.metrics.paid_orders} / ${dash.metrics.total_orders}` },
                  { label: 'Clientes Cadastrados', val: String(dash.metrics.customer_count) },
                ].map((kpi) => (
                  <div key={kpi.label} className="border border-white/10 bg-[#0D0D0F] p-5">
                    <p className="text-xs text-zinc-400">{kpi.label}</p>
                    <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">{kpi.val}</p>
                  </div>
                ))}
              </div>

              {/* Monochrome Performance Bar Chart */}
              <div className="border border-white/10 bg-[#0D0D0F] p-6">
                <h2 className="font-display text-sm font-bold uppercase tracking-wider mb-4">
                  Desempenho dos Últimos 14 Dias
                </h2>
                {dash.daily_chart.length === 0 ? (
                  <p className="text-xs text-zinc-400">Nenhuma venda registrada nos últimos 14 dias ainda.</p>
                ) : (
                  <div className="flex h-44 items-end gap-2 border-b border-white/15 pb-2">
                    {dash.daily_chart.map((d) => {
                      const pct = Math.max(6, Math.round((d.revenue_cents / maxChartRev) * 100));
                      return (
                        <div key={d.day} className="flex flex-1 flex-col items-center gap-1.5">
                          <div className="w-full bg-white/90 transition-all" style={{ height: `${pct}%` }} title={`${d.day}: ${formatBRL(d.revenue_cents)}`} />
                          <span className="font-mono text-[10px] text-zinc-400">{d.day.slice(5)}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="border border-white/10 bg-[#0D0D0F] p-5">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider mb-3">
                    Alertas de Estoque Baixo (&le; 5 un.)
                  </h3>
                  {dash.low_stock.length === 0 ? (
                    <p className="text-xs text-zinc-400">Todos os itens com estoque saudável.</p>
                  ) : (
                    <div className="divide-y divide-white/10 text-xs">
                      {dash.low_stock.map((v) => (
                        <div key={v.id} className="flex justify-between py-2">
                          <span>
                            {v.product_name} ({v.size}/{v.color})
                          </span>
                          <span className="font-mono font-bold text-white tabular-nums">{v.stock} un.</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="border border-white/10 bg-[#0D0D0F] p-5">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider mb-3">
                    Produtos Mais Vendidos
                  </h3>
                  {dash.top_products.length === 0 ? (
                    <p className="text-xs text-zinc-400">Aguardando primeiras vendas confirmadas.</p>
                  ) : (
                    <div className="divide-y divide-white/10 text-xs">
                      {dash.top_products.map((tp) => (
                        <div key={tp.sku} className="flex justify-between py-2">
                          <span>
                            {tp.product_name} <span className="text-zinc-500">({tp.units_sold} un.)</span>
                          </span>
                          <span className="font-mono font-semibold tabular-nums">{formatBRL(tp.revenue_cents)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* PRODUCTS */}
          {section === 'products' && (
            <div className="space-y-8">
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                <form onSubmit={handleSaveProduct} className="xl:col-span-5 border border-white/10 bg-[#0D0D0F] p-5 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-bold uppercase tracking-wider">
                      {editingId ? 'Editar Produto' : 'Cadastrar Novo Produto'}
                    </h2>
                    {editingId && (
                      <button type="button" onClick={resetProductForm} className="underline text-zinc-400">
                        Novo
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      required
                      placeholder="SKU (ex: NRT-TS-099)"
                      value={pSku}
                      onChange={(e) => setPSku(e.target.value)}
                      className="border border-white/15 bg-[#050505] px-2.5 py-2 text-white"
                    />
                    <select
                      value={pCat}
                      onChange={(e) => setPCat(e.target.value)}
                      className="border border-white/15 bg-[#050505] px-2.5 py-2 text-white"
                    >
                      {categories.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    required
                    placeholder="Nome da peça"
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    className="w-full border border-white/15 bg-[#050505] px-2.5 py-2 text-white"
                  />
                  <textarea
                    required
                    rows={3}
                    placeholder="Descrição técnica detalhada"
                    value={pDesc}
                    onChange={(e) => setPDesc(e.target.value)}
                    className="w-full border border-white/15 bg-[#050505] px-2.5 py-2 text-white"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-zinc-400 mb-1">Preço (R$)</label>
                      <input
                        required
                        value={pPriceReais}
                        onChange={(e) => setPPriceReais(e.target.value)}
                        className="w-full border border-white/15 bg-[#050505] px-2.5 py-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-zinc-400 mb-1">Promo (R$)</label>
                      <input
                        value={pPromoReais}
                        onChange={(e) => setPPromoReais(e.target.value)}
                        placeholder="Opcional"
                        className="w-full border border-white/15 bg-[#050505] px-2.5 py-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-zinc-400 mb-1">Peso (g)</label>
                      <input
                        value={pWeight}
                        onChange={(e) => setPWeight(e.target.value)}
                        className="w-full border border-white/15 bg-[#050505] px-2.5 py-2 text-white"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-zinc-400 mb-1">Qtd Combo (ex: 2)</label>
                      <input
                        type="number"
                        min={2}
                        value={pBundleQty}
                        onChange={(e) => setPBundleQty(e.target.value)}
                        placeholder="Opcional (ex: 2)"
                        className="w-full border border-white/15 bg-[#050505] px-2.5 py-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-zinc-400 mb-1">Preço Combo (R$)</label>
                      <input
                        value={pBundlePriceReais}
                        onChange={(e) => setPBundlePriceReais(e.target.value)}
                        placeholder="Opcional (ex: 100.00)"
                        className="w-full border border-white/15 bg-[#050505] px-2.5 py-2 text-white"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 pt-1">
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={pNew} onChange={(e) => setPNew(e.target.checked)} /> Lançamento
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={pBest} onChange={(e) => setPBest(e.target.checked)} /> Mais Vendido
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={pExcl} onChange={(e) => setPExcl(e.target.checked)} /> Exclusivo
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={pFeatured} onChange={(e) => setPFeatured(e.target.checked)} /> Destaque
                    </label>
                  </div>

                  {/* Images Upload */}
                  <div className="border-t border-white/10 pt-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">Imagens ({pImages.length})</span>
                      <label className="inline-flex cursor-pointer items-center gap-1 border border-white/25 px-2.5 py-1 hover:bg-white hover:text-[#050505]">
                        <Upload className="h-3 w-3" /> Subir Foto
                        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleUploadProductImage} className="hidden" />
                      </label>
                    </div>
                    {pImages.length === 0 && (
                      <p className="text-[11px] text-zinc-400">Clique em &ldquo;Subir Foto&rdquo; para enviar a arte inteira sem cortes.</p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {pImages.map((img, i) => (
                        <div key={i} className="relative h-20 w-16 border border-white/20 bg-[#050505]">
                          <img src={img} alt="" className="h-full w-full object-contain" />
                          <button
                            type="button"
                            onClick={() => setPImages((prev) => prev.filter((_, idx) => idx !== i))}
                            className="absolute -right-1 -top-1 bg-black px-1 text-[10px] border border-white/40"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Variants Matrix */}
                  <div className="border-t border-white/10 pt-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">Grade &amp; Estoque</span>
                      <button
                        type="button"
                        onClick={() =>
                          setPVariants((prev) => [...prev, { size: 'G', color: 'Preto', color_hex: '#050505', stock: 5 }])
                        }
                        className="inline-flex items-center gap-1 border border-white/25 px-2 py-1"
                      >
                        <Plus className="h-3 w-3" /> Variação
                      </button>
                    </div>
                    {pVariants.map((v, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                        <input
                          value={v.size}
                          onChange={(e) =>
                            setPVariants((prev) => prev.map((it, i) => (i === idx ? { ...it, size: e.target.value } : it)))
                          }
                          placeholder="Tam"
                          className="col-span-3 border border-white/15 bg-[#050505] px-2 py-1 text-white"
                        />
                        <input
                          value={v.color}
                          onChange={(e) =>
                            setPVariants((prev) => prev.map((it, i) => (i === idx ? { ...it, color: e.target.value } : it)))
                          }
                          placeholder="Cor"
                          className="col-span-4 border border-white/15 bg-[#050505] px-2 py-1 text-white"
                        />
                        <input
                          type="number"
                          min={0}
                          value={v.stock}
                          onChange={(e) =>
                            setPVariants((prev) =>
                              prev.map((it, i) => (i === idx ? { ...it, stock: Number(e.target.value) } : it))
                            )
                          }
                          placeholder="Qtd"
                          className="col-span-3 border border-white/15 bg-[#050505] px-2 py-1 text-white tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => setPVariants((prev) => prev.filter((_, i) => i !== idx))}
                          className="col-span-2 text-zinc-400 hover:text-white text-center"
                        >
                          <Trash2 className="h-3.5 w-3.5 mx-auto" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <button type="submit" className="w-full bg-white py-2.5 font-bold uppercase tracking-wider text-[#050505]">
                    {editingId ? 'Salvar Alterações' : 'Publicar Produto'}
                  </button>
                </form>

                <div className="xl:col-span-7 space-y-4">
                  {/* New Category */}
                  <div className="flex gap-2 border border-white/10 bg-[#0D0D0F] p-4 text-xs">
                    <input
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="Nova categoria (ex: Jaquetas)"
                      className="flex-1 border border-white/15 bg-[#050505] px-3 py-2 text-white"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!newCatName.trim()) return;
                        await apiFetch('/api/admin/categories', {
                          method: 'POST',
                          body: JSON.stringify({ name: newCatName }),
                        });
                        setNewCatName('');
                        await loadAll();
                      }}
                      className="border border-white px-4 py-2 font-semibold hover:bg-white hover:text-[#050505]"
                    >
                      Criar Categoria
                    </button>
                  </div>

                  {/* Product List */}
                  <div className="border border-white/10 bg-[#0D0D0F] divide-y divide-white/10 text-xs">
                    {products.map((prod) => (
                      <div key={prod.id} className="flex items-center justify-between gap-4 p-3.5">
                        <div className="flex items-center gap-3 min-w-0">
                          {prod.images[0] && (
                            <img src={prod.images[0].url} alt="" className="h-14 w-11 object-contain bg-[#050505] border border-white/10 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-white truncate">{prod.name}</p>
                            <p className="text-zinc-400">
                              <span className="font-mono">{prod.sku}</span> · {formatBRL(prod.promo_price_cents ?? prod.price_cents)} ·{' '}
                              <span className="tabular-nums">{prod.total_stock} un.</span>
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditProduct(prod)}
                            className="border border-white/25 px-3 py-1.5 hover:bg-white hover:text-[#050505]"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/products/${prod.id}`, { method: 'DELETE' });
                              await loadAll();
                              await onStoreChanged();
                            }}
                            className="border border-white/15 px-2.5 py-1.5 text-zinc-400 hover:text-white"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ORDERS */}
          {section === 'orders' && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-bold">Gestão de Pedidos &amp; Logística</h2>
              {orders.length === 0 ? (
                <p className="text-sm text-zinc-400">Nenhum pedido registrado ainda.</p>
              ) : (
                <div className="space-y-3">
                  {orders.map((ord) => (
                    <div key={ord.id} className="border border-white/10 bg-[#0D0D0F] p-4 text-xs space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-bold text-white">{ord.order_number}</span>
                          <span className="mx-2 text-zinc-500">·</span>
                          <span>{ord.customer_name} ({ord.customer_email})</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="tabular-nums font-bold text-white">{formatBRL(ord.total_cents)}</span>
                          <span className="border border-white/20 px-2 py-0.5 uppercase">{ord.payment_status}</span>
                          <span className="border border-white/40 px-2 py-0.5 uppercase">{ord.order_status}</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                        <select
                          defaultValue={ord.order_status}
                          onChange={async (e) => {
                            await apiFetch(`/api/admin/orders/${ord.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ order_status: e.target.value }),
                            });
                            await loadAll();
                          }}
                          className="border border-white/20 bg-[#050505] px-2.5 py-1.5 text-white"
                        >
                          <option value="awaiting_payment">Aguardando Pagamento</option>
                          <option value="confirmed">Confirmado</option>
                          <option value="picking">Em Separação</option>
                          <option value="shipped">Enviado</option>
                          <option value="delivered">Entregue</option>
                          <option value="cancelled">Cancelado</option>
                        </select>
                        <input
                          defaultValue={ord.tracking_code}
                          placeholder="Código de rastreio"
                          onBlur={async (e) => {
                            if (e.target.value !== ord.tracking_code) {
                              await apiFetch(`/api/admin/orders/${ord.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ tracking_code: e.target.value }),
                              });
                              await loadAll();
                            }
                          }}
                          className="border border-white/20 bg-[#050505] px-2.5 py-1.5 font-mono text-white"
                        />
                        {ord.payment_status === 'pending' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/orders/${ord.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ confirm_payment: true }),
                              });
                              await loadAll();
                            }}
                            className="bg-white px-3 py-1.5 font-bold text-[#050505]"
                          >
                            Confirmar Pagamento
                          </button>
                        )}
                        {ord.payment_status === 'paid' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/orders/${ord.id}/refund`, {
                                method: 'POST',
                                body: JSON.stringify({ reason: 'Reembolso processado pelo painel' }),
                              });
                              await loadAll();
                            }}
                            className="border border-white/25 px-3 py-1.5 text-zinc-300 hover:border-white hover:text-white"
                          >
                            Reembolsar Pedido
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* CUSTOMERS, REVIEWS & TICKETS */}
          {section === 'customers' && customersData && (
            <div className="space-y-8 text-xs">
              <div>
                <h2 className="font-display text-sm font-bold uppercase tracking-wider mb-3">
                  Clientes Cadastrados ({customersData.customers.length})
                </h2>
                <div className="overflow-x-auto border border-white/10 bg-[#0D0D0F]">
                  <table className="w-full text-left">
                    <thead className="border-b border-white/10 text-zinc-400">
                      <tr>
                        <th className="p-3">Nome</th>
                        <th className="p-3">E-mail</th>
                        <th className="p-3 text-right">Pedidos</th>
                        <th className="p-3 text-right">Total Gasto</th>
                        <th className="p-3 text-right">Fidelidade</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {customersData.customers.map((c) => (
                        <tr key={c.id}>
                          <td className="p-3 font-semibold text-white">{c.name}</td>
                          <td className="p-3 text-zinc-300">{c.email}</td>
                          <td className="p-3 text-right tabular-nums">{c.orders_count}</td>
                          <td className="p-3 text-right tabular-nums">{formatBRL(c.total_spent_cents)}</td>
                          <td className="p-3 text-right font-mono tabular-nums">{c.loyalty_points} pts</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h2 className="font-display text-sm font-bold uppercase tracking-wider mb-3">
                  Moderação de Avaliações ({customersData.reviews.length})
                </h2>
                {customersData.reviews.length === 0 ? (
                  <p className="text-zinc-400">Nenhuma avaliação enviada para moderação.</p>
                ) : (
                  <div className="space-y-2">
                    {customersData.reviews.map((rev) => (
                      <div key={rev.id} className="flex flex-wrap items-center justify-between gap-3 border border-white/10 bg-[#0D0D0F] p-3.5">
                        <div>
                          <p className="font-semibold text-white">
                            {rev.product_name} · {rev.rating}★ por {rev.author_name}
                          </p>
                          <p className="text-zinc-300 mt-0.5">{rev.comment}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="uppercase text-zinc-400 mr-2">{rev.status}</span>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/reviews/${rev.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ status: 'approved' }),
                              });
                              await loadAll();
                            }}
                            className="bg-white px-3 py-1 font-bold text-[#050505]"
                          >
                            Aprovar
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/reviews/${rev.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ status: 'rejected' }),
                              });
                              await loadAll();
                            }}
                            className="border border-white/25 px-3 py-1 text-zinc-300"
                          >
                            Rejeitar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* MARKETING & STORE SETTINGS */}
          {section === 'marketing' && marketing && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
              <div className="space-y-6">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await apiFetch('/api/admin/coupons', {
                      method: 'POST',
                      body: JSON.stringify({
                        code: cCode,
                        type: cType,
                        value: cType === 'fixed' ? Math.round(Number(cValue) * 100) : Number(cValue),
                        min_order_cents: Math.round(Number(cMinReais) * 100),
                        description: cDesc || `Cupom ${cCode.toUpperCase()}`,
                      }),
                    });
                    setCCode('');
                    setCDesc('');
                    await loadAll();
                  }}
                  className="border border-white/10 bg-[#0D0D0F] p-5 space-y-3"
                >
                  <h2 className="font-display text-sm font-bold uppercase tracking-wider">Criar Cupom de Marketing</h2>
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      required
                      placeholder="Código (ex: DROP20)"
                      value={cCode}
                      onChange={(e) => setCCode(e.target.value.toUpperCase())}
                      className="border border-white/15 bg-[#050505] px-2.5 py-2 text-white uppercase"
                    />
                    <select
                      value={cType}
                      onChange={(e) => setCType(e.target.value as typeof cType)}
                      className="border border-white/15 bg-[#050505] px-2.5 py-2 text-white"
                    >
                      <option value="percent">Porcentagem (%)</option>
                      <option value="fixed">Valor Fixo (R$)</option>
                      <option value="free_shipping">Frete Grátis</option>
                    </select>
                    <input
                      required
                      placeholder="Valor (% ou R$)"
                      value={cValue}
                      onChange={(e) => setCValue(e.target.value)}
                      className="border border-white/15 bg-[#050505] px-2.5 py-2 text-white"
                    />
                    <input
                      required
                      placeholder="Pedido mínimo (R$)"
                      value={cMinReais}
                      onChange={(e) => setCMinReais(e.target.value)}
                      className="border border-white/15 bg-[#050505] px-2.5 py-2 text-white"
                    />
                  </div>
                  <input
                    placeholder="Descrição do cupom"
                    value={cDesc}
                    onChange={(e) => setCDesc(e.target.value)}
                    className="w-full border border-white/15 bg-[#050505] px-2.5 py-2 text-white"
                  />
                  <button type="submit" className="bg-white px-4 py-2 font-bold uppercase text-[#050505]">
                    Criar Cupom
                  </button>
                </form>

                <div className="border border-white/10 bg-[#0D0D0F] p-5 space-y-2">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider">
                    Cupons Ativos &amp; Fidelidade ({marketing.coupons.length})
                  </h3>
                  <div className="divide-y divide-white/10 max-h-64 overflow-y-auto">
                    {marketing.coupons.map((c) => (
                      <div key={c.id} className="flex items-center justify-between py-2">
                        <div>
                          <span className="font-mono font-bold text-white">{c.code}</span>
                          {c.owner_email && <span className="ml-2 text-zinc-400">({c.owner_email})</span>}
                          <p className="text-zinc-400">{c.description}</p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/coupons/${c.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ active: !c.active }),
                            });
                            await loadAll();
                          }}
                          className="border border-white/20 px-2.5 py-1"
                        >
                          {c.active ? 'Ativo' : 'Inativo'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-6">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await apiFetch('/api/admin/settings', {
                      method: 'PUT',
                      body: JSON.stringify(settingsForm),
                    });
                    setNotice('Configurações da loja atualizadas.');
                    await onStoreChanged();
                  }}
                  className="border border-white/10 bg-[#0D0D0F] p-5 space-y-3"
                >
                  <h2 className="font-display text-sm font-bold uppercase tracking-wider">
                    WhatsApp, Banners &amp; Fidelidade
                  </h2>
                  <div>
                    <label className="block text-zinc-400 mb-1">Número WhatsApp (somente dígitos com DDI, ex: 352661339966)</label>
                    <input
                      value={settingsForm.whatsapp_number || ''}
                      onChange={(e) => setSettingsForm((s) => ({ ...s, whatsapp_number: e.target.value }))}
                      className="w-full border border-white/15 bg-[#050505] px-2.5 py-2 font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-zinc-400 mb-1">Mensagem inicial automática WhatsApp</label>
                    <input
                      value={settingsForm.whatsapp_message || ''}
                      onChange={(e) => setSettingsForm((s) => ({ ...s, whatsapp_message: e.target.value }))}
                      className="w-full border border-white/15 bg-[#050505] px-2.5 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-zinc-400 mb-1">Título do Banner Principal</label>
                    <input
                      value={settingsForm.hero_title || ''}
                      onChange={(e) => setSettingsForm((s) => ({ ...s, hero_title: e.target.value }))}
                      className="w-full border border-white/15 bg-[#050505] px-2.5 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-zinc-400 mb-1">Pontos por R$ 1,00 (Fidelidade)</label>
                    <input
                      type="number"
                      min={1}
                      value={settingsForm.loyalty_points_per_real || '1'}
                      onChange={(e) => setSettingsForm((s) => ({ ...s, loyalty_points_per_real: e.target.value }))}
                      className="w-full border border-white/15 bg-[#050505] px-2.5 py-2 text-white"
                    />
                  </div>
                  <label className="flex items-center gap-2 pt-1">
                    <input
                      type="checkbox"
                      checked={settingsForm.pickup_enabled === 'true'}
                      onChange={(e) =>
                        setSettingsForm((s) => ({ ...s, pickup_enabled: e.target.checked ? 'true' : 'false' }))
                      }
                    />
                    Habilitar Retirada Gratuita no Atelier
                  </label>
                  <button type="submit" className="bg-white px-4 py-2 font-bold uppercase text-[#050505]">
                    Salvar Configurações
                  </button>
                </form>

                <div className="border border-white/10 bg-[#0D0D0F] p-5">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider mb-2">
                    Newsletter ({marketing.subscribers.length} inscritos)
                  </h3>
                  <div className="max-h-40 overflow-y-auto divide-y divide-white/10">
                    {marketing.subscribers.map((sub) => (
                      <div key={sub.id} className="flex justify-between py-1.5 text-zinc-300">
                        <span>{sub.email}</span>
                        <span className="text-zinc-500">{new Date(sub.consent_at).toLocaleDateString('pt-BR')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECURITY & BACKUPS */}
          {section === 'security' && secData && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
              <div className="border border-white/10 bg-[#0D0D0F] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider">
                    <Database className="h-4 w-4" /> Backups Automáticos &amp; Manuais
                  </h2>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch('/api/admin/backups', { method: 'POST' });
                      setNotice('Backup íntegro do banco de dados gerado.');
                      await loadAll();
                    }}
                    className="bg-white px-3 py-1.5 font-bold uppercase text-[#050505]"
                  >
                    Gerar Backup Agora
                  </button>
                </div>
                <div className="divide-y divide-white/10">
                  {secData.backups.map((b) => (
                    <div key={b.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-mono text-white">{b.filename}</p>
                        <p className="text-zinc-400">
                          {Math.round(b.size_bytes / 1024)} KB · Por {b.created_by}
                        </p>
                      </div>
                      <a
                        href={`/api/admin/backups/${b.id}/download`}
                        className="inline-flex items-center gap-1 border border-white/25 px-2.5 py-1 hover:bg-white hover:text-[#050505]"
                      >
                        <Download className="h-3 w-3" /> Baixar
                      </a>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border border-white/10 bg-[#0D0D0F] p-5 space-y-3">
                <h2 className="font-display text-sm font-bold uppercase tracking-wider">
                  Logs de Auditoria de Segurança (Últimos 50)
                </h2>
                <div className="max-h-96 overflow-y-auto divide-y divide-white/10">
                  {secData.logs.map((l) => (
                    <div key={l.id} className="py-2">
                      <div className="flex justify-between">
                        <span className="font-mono font-semibold text-white">{l.event_type}</span>
                        <span className="text-zinc-500">{l.ip_address}</span>
                      </div>
                      <p className="text-zinc-400 text-[11px]">{l.created_at}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
