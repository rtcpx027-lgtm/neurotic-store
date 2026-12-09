import React, { useEffect, useState } from 'react';
import { Award, Check, Download, Heart, LogOut, MapPin, Package, Shield, Trash2, X } from 'lucide-react';
import { apiFetch, formatBRL } from '../lib/api';
import type { Product, UserProfile } from '../types';

interface AccountModalProps {
  open: boolean;
  initialTab?: string;
  user: UserProfile | null;
  products: Product[];
  favorites: number[];
  onClose: () => void;
  onAuthSuccess: () => Promise<void>;
  onApplyCoupon: (code: string) => Promise<void>;
  onOpenProduct: (slug: string) => void;
  onToggleFavorite: (productId: number) => void;
  onOpenAdmin: () => void;
}

interface OverviewResponse {
  profile: UserProfile & { phone: string; masked_cpf: string; created_at: string };
  addresses: Array<{
    id: number;
    label: string;
    recipient_name: string;
    cep: string;
    street: string;
    number: string;
    complement: string;
    neighborhood: string;
    city: string;
    state: string;
    is_default: number;
  }>;
  orders: Array<{
    id: number;
    order_number: string;
    total_cents: number;
    payment_method: string;
    payment_status: string;
    order_status: string;
    tracking_code: string;
    shipping_carrier: string;
    shipping_method: string;
    cancellation_requested: number;
    points_awarded: number;
    created_at: string;
    items: Array<{ product_name: string; size: string; color: string; quantity: number; unit_price_cents: number }>;
  }>;
  loyalty: {
    points: number;
    lifetime_points: number;
    tier: UserProfile['tier'];
    reward_catalog: Array<{
      id: string;
      title: string;
      description: string;
      points_cost: number;
      type: string;
      value: number;
      min_order_cents: number;
    }>;
    personal_coupons: Array<{
      id: number;
      code: string;
      description: string;
      uses_count: number;
      max_uses: number | null;
      active: number;
      expires_at: string | null;
    }>;
    ledger: Array<{ id: number; points_delta: number; reason: string; created_at: string }>;
  };
}

export const AccountModal: React.FC<AccountModalProps> = ({
  open,
  initialTab = 'overview',
  user,
  products,
  favorites,
  onClose,
  onAuthSuccess,
  onApplyCoupon,
  onOpenProduct,
  onToggleFavorite,
  onOpenAdmin,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot' | 'reset'>('login');
  const [tab, setTab] = useState<string>(initialTab);

  // Auth form states
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [lgpdConsent, setLgpdConsent] = useState(true);
  const [resetToken, setResetToken] = useState('');
  const [authMsg, setAuthMsg] = useState('');
  const [authErr, setAuthErr] = useState('');
  const [loading, setLoading] = useState(false);

  // Account overview data
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCpf, setEditCpf] = useState('');
  const [addrLabel, setAddrLabel] = useState('Casa');
  const [addrRecipient, setAddrRecipient] = useState('');
  const [addrCep, setAddrCep] = useState('');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrNum, setAddrNum] = useState('');
  const [addrComp, setAddrComp] = useState('');
  const [addrNeigh, setAddrNeigh] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrState, setAddrState] = useState('');
  const [actionNotice, setActionNotice] = useState('');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadOverview = async () => {
    if (!user) return;
    try {
      const data = await apiFetch<OverviewResponse>('/api/account/overview');
      setOverview(data);
      setEditName(data.profile.name);
      setEditPhone(data.profile.phone || '');
      setAddrRecipient(data.profile.name);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (open && user) {
      void loadOverview();
    }
  }, [open, user]);

  if (!open) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setAuthErr('');
    setAuthMsg('');
    try {
      await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      await onAuthSuccess();
      setPassword('');
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Erro ao entrar.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setAuthErr('');
    try {
      await apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password, phone, lgpd_consent: lgpdConsent }),
      });
      await onAuthSuccess();
      setPassword('');
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Erro ao cadastrar.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setAuthErr('');
    setAuthMsg('');
    try {
      const res = await apiFetch<{ message: string; sandbox_reset_token?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setAuthMsg(res.message);
      if (res.sandbox_reset_token) {
        setResetToken(res.sandbox_reset_token);
        setAuthMode('reset');
      }
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Erro ao solicitar recuperação.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setAuthErr('');
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: resetToken, new_password: password }),
      });
      setAuthMsg(res.message);
      setAuthMode('login');
      setPassword('');
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Token inválido ou expirado.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setOverview(null);
    await onAuthSuccess();
    onClose();
  };

  const handleRedeemReward = async (rewardId: string) => {
    setActionNotice('');
    try {
      const res = await apiFetch<{ coupon: { code: string; title: string } }>('/api/loyalty/redeem', {
        method: 'POST',
        body: JSON.stringify({ reward_id: rewardId }),
      });
      setActionNotice(`Cupom ${res.coupon.code} (${res.coupon.title}) resgatado com sucesso!`);
      await onAuthSuccess();
      await loadOverview();
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Erro ao resgatar cupom.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionNotice('');
    try {
      await apiFetch('/api/account/profile', {
        method: 'PUT',
        body: JSON.stringify({ name: editName, phone: editPhone, cpf: editCpf || undefined }),
      });
      setEditCpf('');
      setActionNotice('Dados cadastrais atualizados com segurança.');
      await onAuthSuccess();
      await loadOverview();
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Erro ao atualizar perfil.');
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/account/addresses', {
        method: 'POST',
        body: JSON.stringify({
          label: addrLabel,
          recipient_name: addrRecipient,
          cep: addrCep,
          street: addrStreet,
          number: addrNum,
          complement: addrComp,
          neighborhood: addrNeigh,
          city: addrCity,
          state: addrState,
          is_default: true,
        }),
      });
      setAddrCep('');
      setAddrStreet('');
      setAddrNum('');
      setAddrComp('');
      setAddrNeigh('');
      setAddrCity('');
      setAddrState('');
      await loadOverview();
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Erro ao salvar endereço.');
    }
  };

  const handleLgpdExport = async () => {
    const data = await apiFetch<Record<string, unknown>>('/api/account/lgpd-export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `neurotic-dados-lgpd-${user?.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLgpdDelete = async () => {
    try {
      await apiFetch('/api/account/lgpd-delete', { method: 'DELETE' });
      await onAuthSuccess();
      onClose();
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Erro ao excluir conta.');
    }
  };

  const handleCancelOrder = async (orderId: number) => {
    try {
      await apiFetch(`/api/account/orders/${orderId}/cancel-request`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Solicitação de cancelamento pelo titular da conta.' }),
      });
      setActionNotice('Solicitação de cancelamento registrada para análise.');
      await loadOverview();
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Não foi possível solicitar cancelamento.');
    }
  };

  const favProducts = products.filter((p) => favorites.includes(p.id));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-0 sm:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Área do Cliente"
    >
      <div className="relative flex h-full w-full max-w-5xl flex-col overflow-y-auto border border-[#E5E5E5] bg-white text-[#141414] sm:max-h-[92vh] shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E5E5E5] bg-white px-6 py-4">
          <h2 className="font-display text-lg font-extrabold uppercase tracking-wider text-[#141414]">
            {user ? `Área do Cliente · ${user.name}` : 'Acesso NEURÓTIC'}
          </h2>
          <div className="flex items-center gap-2">
            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAdmin();
                }}
                className="border border-[#141414] px-3 py-1.5 text-xs font-semibold text-[#141414] hover:bg-[#141414] hover:text-white"
              >
                Abrir Admin
              </button>
            )}
            {user && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 border border-[#E5E5E5] px-3 py-1.5 text-xs text-[#444444] hover:border-[#141414] hover:text-[#141414]"
              >
                <LogOut className="h-3.5 w-3.5" /> Sair
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="inline-flex h-9 w-9 items-center justify-center border border-[#E5E5E5] text-[#141414] hover:bg-[#141414] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {!user ? (
          <div className="mx-auto w-full max-w-md px-6 py-10">
            <div className="mb-6 flex border-b border-[#E5E5E5] text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthErr('');
                }}
                className={`flex-1 pb-3 uppercase tracking-wider ${
                  authMode === 'login' ? 'border-b-2 border-[#141414] text-[#141414]' : 'text-[#888888]'
                }`}
              >
                Entrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthErr('');
                }}
                className={`flex-1 pb-3 uppercase tracking-wider ${
                  authMode === 'register' ? 'border-b-2 border-[#141414] text-[#141414]' : 'text-[#888888]'
                }`}
              >
                Criar Conta
              </button>
            </div>

            {authErr && <p className="mb-4 border border-[#141414] bg-[#F5F5F5] p-3 text-xs text-[#141414]">{authErr}</p>}
            {authMsg && <p className="mb-4 border border-[#141414] bg-[#F5F5F5] p-3 text-xs text-[#141414]">{authMsg}</p>}

            {authMode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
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
                  <label className="block text-xs text-[#666666] mb-1">Senha</label>
                  <input
                    required
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-sm text-[#141414] focus:border-[#141414] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-[#141414] py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#333333]"
                >
                  {loading ? 'Autenticando...' : 'Entrar'}
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('forgot')}
                  className="block w-full text-center text-xs text-[#666666] hover:text-[#141414] underline pt-1"
                >
                  Esqueci minha senha
                </button>
              </form>
            )}

            {authMode === 'register' && (
              <form onSubmit={handleRegister} className="space-y-4">
                <p className="border border-[#E5E5E5] bg-[#F5F5F5] p-3 text-xs text-[#444444]">
                  Cadastre-se e ganhe <strong className="text-[#141414]">+50 pontos</strong> de boas-vindas no NEURÓTIC Black Club.
                </p>
                <div>
                  <label className="block text-xs text-[#666666] mb-1">Nome completo</label>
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
                  <label className="block text-xs text-[#666666] mb-1">WhatsApp / Telefone</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-sm text-[#141414] focus:border-[#141414] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#666666] mb-1">Senha (mínimo 8 caracteres)</label>
                  <input
                    required
                    minLength={8}
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-sm text-[#141414] focus:border-[#141414] focus:outline-none"
                  />
                </div>
                <label className="flex items-start gap-2.5 text-xs text-[#666666] cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={lgpdConsent}
                    onChange={(e) => setLgpdConsent(e.target.checked)}
                    className="mt-0.5 accent-[#141414]"
                  />
                  <span>Concordo com a Política de Privacidade e tratamento dos meus dados pessoais conforme a LGPD.</span>
                </label>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-[#141414] py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#333333]"
                >
                  {loading ? 'Criando Conta...' : 'Cadastrar'}
                </button>
              </form>
            )}

            {authMode === 'forgot' && (
              <form onSubmit={handleForgot} className="space-y-4">
                <p className="text-xs text-[#666666]">
                  Informe o e-mail cadastrado para gerar um código seguro de redefinição de senha.
                </p>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-sm text-[#141414] focus:border-[#141414] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-[#141414] py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#333333]"
                >
                  Gerar Código de Recuperação
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('reset')}
                  className="block w-full text-center text-xs text-[#666666] underline"
                >
                  Já tenho um código de recuperação
                </button>
              </form>
            )}

            {authMode === 'reset' && (
              <form onSubmit={handleReset} className="space-y-4">
                <div>
                  <label className="block text-xs text-[#666666] mb-1">Código de recuperação</label>
                  <input
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 font-mono text-xs text-[#141414]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#666666] mb-1">Nova senha (mínimo 8 caracteres)</label>
                  <input
                    required
                    minLength={8}
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-sm text-[#141414]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-[#141414] py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#333333]"
                >
                  Redefinir Senha
                </button>
              </form>
            )}
          </div>
        ) : (
          <div className="p-6 space-y-6">
            {/* Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-[#E5E5E5] pb-4">
              {[
                { id: 'overview', label: 'Pedidos & Rastreio', icon: Package },
                { id: 'loyalty', label: `Fidelidade (${user.loyalty_points} pts)`, icon: Award },
                { id: 'favorites', label: `Favoritos (${favorites.length})`, icon: Heart },
                { id: 'addresses', label: 'Endereços & LGPD', icon: MapPin },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`inline-flex items-center gap-2 border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      tab === t.id
                        ? 'border-[#141414] bg-[#141414] text-white'
                        : 'border-[#E5E5E5] bg-[#F5F5F5] text-[#444444] hover:border-[#141414]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {actionNotice && (
              <div className="flex items-center justify-between border border-[#141414] bg-[#F5F5F5] px-4 py-3 text-xs text-[#141414]">
                <span>{actionNotice}</span>
                <button type="button" onClick={() => setActionNotice('')} className="underline ml-4">
                  Fechar
                </button>
              </div>
            )}

            {/* Tab: Orders */}
            {tab === 'overview' && (
              <div className="space-y-4">
                {!overview || overview.orders.length === 0 ? (
                  <p className="text-sm text-[#666666]">Você ainda não realizou nenhum pedido.</p>
                ) : (
                  overview.orders.map((ord) => (
                    <div key={ord.id} className="border border-[#E5E5E5] bg-[#F5F5F5] p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E5E5] pb-3 text-xs">
                        <div>
                          <span className="font-mono font-bold text-[#141414]">{ord.order_number}</span>
                          <span className="mx-2 text-[#999999]">·</span>
                          <span className="text-[#666666]">{new Date(ord.created_at).toLocaleDateString('pt-BR')}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="uppercase text-[#444444]">Pagamento: {ord.payment_status}</span>
                          <span className="border border-[#141414] bg-white px-2 py-0.5 uppercase font-semibold text-[#141414]">
                            {ord.order_status}
                          </span>
                        </div>
                      </div>
                      <div className="space-y-1 text-xs text-[#444444]">
                        {ord.items.map((it, idx) => (
                          <div key={idx} className="flex justify-between">
                            <span>
                              {it.quantity}x {it.product_name} ({it.size} · {it.color})
                            </span>
                            <span className="tabular-nums">{formatBRL(it.unit_price_cents * it.quantity)}</span>
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E5E5] pt-3 text-xs">
                        <span className="text-[#666666]">
                          Envio: {ord.shipping_carrier} · {ord.shipping_method}
                          {ord.tracking_code && (
                            <strong className="ml-2 font-mono text-[#141414]">Rastreio: {ord.tracking_code}</strong>
                          )}
                        </span>
                        <div className="flex items-center gap-3">
                          <span className="text-sm font-bold text-[#141414] tabular-nums">
                            {formatBRL(ord.total_cents)}
                          </span>
                          {ord.order_status !== 'cancelled' &&
                            ord.order_status !== 'delivered' &&
                            ord.cancellation_requested === 0 && (
                              <button
                                type="button"
                                onClick={() => handleCancelOrder(ord.id)}
                                className="border border-[#E5E5E5] bg-white px-3 py-1 text-[11px] text-[#444444] hover:border-[#141414] hover:text-[#141414]"
                              >
                                Solicitar Cancelamento
                              </button>
                            )}
                          {ord.cancellation_requested === 1 && (
                            <span className="text-[#666666]">Cancelamento em análise</span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Tab: Loyalty Coupon Program */}
            {tab === 'loyalty' && overview && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="border border-[#E5E5E5] bg-[#F5F5F5] p-5">
                    <p className="text-xs uppercase tracking-wider text-[#666666]">Saldo Disponível</p>
                    <p className="mt-2 font-display text-3xl font-extrabold text-[#141414] tabular-nums">
                      {overview.loyalty.points} pts
                    </p>
                  </div>
                  <div className="border border-[#E5E5E5] bg-[#F5F5F5] p-5">
                    <p className="text-xs uppercase tracking-wider text-[#666666]">Nível Atual</p>
                    <p className="mt-2 font-display text-2xl font-extrabold text-[#141414]">
                      {overview.loyalty.tier.name} ({overview.loyalty.tier.multiplier}x)
                    </p>
                    <p className="mt-1 text-xs text-[#666666]">{overview.loyalty.tier.perk}</p>
                  </div>
                  <div className="border border-[#E5E5E5] bg-[#F5F5F5] p-5">
                    <p className="text-xs uppercase tracking-wider text-[#666666]">Progresso de Nível</p>
                    <p className="mt-2 text-sm text-[#141414] tabular-nums">
                      {overview.loyalty.tier.nextTier
                        ? `Faltam ${overview.loyalty.tier.pointsToNext} pts acumulados para ${overview.loyalty.tier.nextTier}`
                        : 'Nível máximo Monolith alcançado'}
                    </p>
                  </div>
                </div>

                <div>
                  <h3 className="font-display text-base font-bold uppercase tracking-wider text-[#141414] mb-3">
                    Trocar Pontos por Cupons Exclusivos
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {overview.loyalty.reward_catalog.map((rew) => {
                      const canRedeem = overview.loyalty.points >= rew.points_cost;
                      return (
                        <div key={rew.id} className="flex flex-col justify-between border border-[#E5E5E5] bg-[#F5F5F5] p-4">
                          <div>
                            <div className="flex items-center justify-between">
                              <h4 className="font-semibold text-sm text-[#141414]">{rew.title}</h4>
                              <span className="font-mono text-xs font-bold text-[#141414] tabular-nums">
                                {rew.points_cost} pts
                              </span>
                            </div>
                            <p className="mt-1.5 text-xs text-[#666666]">{rew.description}</p>
                          </div>
                          <button
                            type="button"
                            disabled={!canRedeem}
                            onClick={() => handleRedeemReward(rew.id)}
                            className="mt-4 w-full bg-[#141414] py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#333333] disabled:bg-[#EFEFEF] disabled:text-[#888888] transition-colors"
                          >
                            {canRedeem ? 'Resgatar Cupom Agora' : `Faltam ${rew.points_cost - overview.loyalty.points} pts`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h3 className="font-display text-base font-bold uppercase tracking-wider text-[#141414] mb-3">
                    Meus Cupons de Fidelidade ({overview.loyalty.personal_coupons.length})
                  </h3>
                  {overview.loyalty.personal_coupons.length === 0 ? (
                    <p className="text-xs text-[#666666]">
                      Você ainda não resgatou cupons. Acumule pontos comprando na loja e resgate acima.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {overview.loyalty.personal_coupons.map((c) => {
                        const used = c.max_uses !== null && c.uses_count >= c.max_uses;
                        return (
                          <div
                            key={c.id}
                            className="flex flex-wrap items-center justify-between gap-3 border border-[#E5E5E5] bg-[#F5F5F5] px-4 py-3 text-xs"
                          >
                            <div>
                              <span className="font-mono font-bold text-[#141414]">{c.code}</span>
                              <span className="mx-2 text-[#999999]">·</span>
                              <span className="text-[#444444]">{c.description}</span>
                            </div>
                            {used ? (
                              <span className="inline-flex items-center gap-1 text-[#888888]">
                                <Check className="h-3.5 w-3.5" /> Utilizado
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={async () => {
                                  await onApplyCoupon(c.code);
                                  setActionNotice(`Cupom ${c.code} aplicado à sua sacola!`);
                                }}
                                className="border border-[#141414] bg-white px-3 py-1.5 text-xs font-semibold text-[#141414] hover:bg-[#141414] hover:text-white"
                              >
                                Aplicar na Sacola
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="font-display text-base font-bold uppercase tracking-wider text-[#141414] mb-3">
                    Extrato de Pontos
                  </h3>
                  <div className="border border-[#E5E5E5] divide-y divide-[#EFEFEF] text-xs bg-white">
                    {overview.loyalty.ledger.map((row) => (
                      <div key={row.id} className="flex items-center justify-between px-4 py-2.5">
                        <span className="text-[#444444]">{row.reason}</span>
                        <span className="font-mono font-semibold text-[#141414] tabular-nums">
                          {row.points_delta > 0 ? `+${row.points_delta}` : row.points_delta} pts
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Tab: Favorites */}
            {tab === 'favorites' && (
              <div>
                {favProducts.length === 0 ? (
                  <p className="text-sm text-[#666666]">Nenhuma peça salva nos favoritos ainda.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {favProducts.map((p) => (
                      <div key={p.id} className="border border-[#E5E5E5] bg-white p-3">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenProduct(p.slug);
                          }}
                          className="w-full text-left"
                        >
                          <div className="aspect-[3/4] overflow-hidden bg-[#EFEFEF]">
                            {p.images[0] && (
                              <img
                                src={p.images[0].url}
                                alt={p.name}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-contain"
                              />
                            )}
                          </div>
                          <p className="mt-2.5 text-sm font-semibold text-[#141414] truncate">{p.name}</p>
                          <p className="text-xs text-[#666666] tabular-nums">
                            {formatBRL(p.promo_price_cents ?? p.price_cents)}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(p.id)}
                          className="mt-3 w-full border border-[#E5E5E5] py-1.5 text-xs text-[#666666] hover:border-[#141414] hover:text-[#141414]"
                        >
                          Remover dos Favoritos
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tab: Addresses & LGPD */}
            {tab === 'addresses' && overview && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="space-y-6">
                  <form onSubmit={handleSaveProfile} className="border border-[#E5E5E5] bg-[#F5F5F5] p-5 space-y-3">
                    <h3 className="font-display text-base font-bold uppercase tracking-wider text-[#141414]">
                      Meus Dados Cadastrais
                    </h3>
                    <div>
                      <label className="block text-xs text-[#666666] mb-1">Nome</label>
                      <input
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full border border-[#E5E5E5] bg-white px-3 py-2 text-xs text-[#141414]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#666666] mb-1">Telefone</label>
                      <input
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        className="w-full border border-[#E5E5E5] bg-white px-3 py-2 text-xs text-[#141414]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#666666] mb-1">
                        CPF (Criptografado AES-256) {overview.profile.masked_cpf ? `· Atual: ${overview.profile.masked_cpf}` : ''}
                      </label>
                      <input
                        value={editCpf}
                        onChange={(e) => setEditCpf(e.target.value)}
                        placeholder="Informe apenas para atualizar"
                        className="w-full border border-[#E5E5E5] bg-white px-3 py-2 text-xs text-[#141414]"
                      />
                    </div>
                    <button type="submit" className="bg-[#141414] px-4 py-2 text-xs font-bold uppercase text-white hover:bg-[#333333]">
                      Salvar Alterações
                    </button>
                  </form>

                  <div className="border border-[#E5E5E5] bg-[#F5F5F5] p-5 space-y-3">
                    <h3 className="flex items-center gap-2 font-display text-base font-bold uppercase tracking-wider text-[#141414]">
                      <Shield className="h-4 w-4" /> Privacidade e Direitos (LGPD)
                    </h3>
                    <p className="text-xs text-[#666666]">
                      Você pode exportar todos os seus dados pessoais armazenados ou solicitar a exclusão/anonimização definitiva da sua conta.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleLgpdExport}
                        className="inline-flex items-center gap-1.5 border border-[#141414] bg-white px-3 py-2 text-xs font-semibold text-[#141414] hover:bg-[#141414] hover:text-white"
                      >
                        <Download className="h-3.5 w-3.5" /> Exportar Meus Dados (JSON)
                      </button>
                      {user.role !== 'admin' && (
                        <button
                          type="button"
                          onClick={handleLgpdDelete}
                          className="inline-flex items-center gap-1.5 border border-[#141414] bg-white px-3 py-2 text-xs text-[#141414] hover:bg-[#333333] hover:text-white"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Excluir Minha Conta (LGPD)
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="border border-[#E5E5E5] bg-[#F5F5F5] p-5 space-y-3">
                    <h3 className="font-display text-base font-bold uppercase tracking-wider text-[#141414]">
                      Endereços Salvos
                    </h3>
                    {overview.addresses.map((a) => (
                      <div key={a.id} className="flex items-start justify-between border border-[#E5E5E5] bg-white p-3 text-xs">
                        <div>
                          <p className="font-semibold text-[#141414]">
                            {a.label} · {a.recipient_name}
                          </p>
                          <p className="text-[#666666]">
                            {a.street}, {a.number} {a.complement} — {a.neighborhood}, {a.city}/{a.state} · CEP {a.cep}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/account/addresses/${a.id}`, { method: 'DELETE' });
                            await loadOverview();
                          }}
                          className="text-[#888888] hover:text-[#141414]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <form onSubmit={handleAddAddress} className="border border-[#E5E5E5] bg-[#F5F5F5] p-5 space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#141414]">Novo Endereço</h4>
                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <input
                        required
                        placeholder="Identificação (ex: Casa)"
                        value={addrLabel}
                        onChange={(e) => setAddrLabel(e.target.value)}
                        className="border border-[#E5E5E5] bg-white px-2.5 py-2 text-[#141414]"
                      />
                      <input
                        required
                        placeholder="Destinatário"
                        value={addrRecipient}
                        onChange={(e) => setAddrRecipient(e.target.value)}
                        className="border border-[#E5E5E5] bg-white px-2.5 py-2 text-[#141414]"
                      />
                      <input
                        required
                        placeholder="CEP"
                        value={addrCep}
                        onChange={(e) => setAddrCep(e.target.value)}
                        className="border border-[#E5E5E5] bg-white px-2.5 py-2 text-[#141414]"
                      />
                      <input
                        required
                        placeholder="Rua"
                        value={addrStreet}
                        onChange={(e) => setAddrStreet(e.target.value)}
                        className="border border-[#E5E5E5] bg-white px-2.5 py-2 text-[#141414]"
                      />
                      <input
                        required
                        placeholder="Número"
                        value={addrNum}
                        onChange={(e) => setAddrNum(e.target.value)}
                        className="border border-[#E5E5E5] bg-white px-2.5 py-2 text-[#141414]"
                      />
                      <input
                        placeholder="Complemento"
                        value={addrComp}
                        onChange={(e) => setAddrComp(e.target.value)}
                        className="border border-[#E5E5E5] bg-white px-2.5 py-2 text-[#141414]"
                      />
                      <input
                        required
                        placeholder="Bairro"
                        value={addrNeigh}
                        onChange={(e) => setAddrNeigh(e.target.value)}
                        className="border border-[#E5E5E5] bg-white px-2.5 py-2 text-[#141414]"
                      />
                      <div className="flex gap-2">
                        <input
                          required
                          placeholder="Cidade"
                          value={addrCity}
                          onChange={(e) => setAddrCity(e.target.value)}
                          className="flex-1 border border-[#E5E5E5] bg-white px-2.5 py-2 text-[#141414]"
                        />
                        <input
                          required
                          maxLength={2}
                          placeholder="UF"
                          value={addrState}
                          onChange={(e) => setAddrState(e.target.value.toUpperCase())}
                          className="w-14 border border-[#E5E5E5] bg-white px-2.5 py-2 text-[#141414]"
                        />
                      </div>
                    </div>
                    <button type="submit" className="bg-[#141414] px-4 py-2 text-xs font-bold uppercase text-white hover:bg-[#333333]">
                      Adicionar Endereço
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
