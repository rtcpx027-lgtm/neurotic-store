import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch, formatBRL, getCookieConsent, saveCookieConsent } from '../lib/api';
import { PWAInstallButton } from './AssistantAndWhatsApp';

interface FooterAndLegalProps {
  whatsappNumber: string;
  trackingOpen: boolean;
  onCloseTracking: () => void;
}

export const FooterAndLegal: React.FC<FooterAndLegalProps> = ({
  whatsappNumber,
  trackingOpen,
  onCloseTracking,
}) => {
  const [legalDoc, setLegalDoc] = useState<
    'historia' | 'privacidade' | 'termos' | 'trocas' | 'entrega' | 'pagamento' | 'contato' | null
  >(null);
  const [showConsentBanner, setShowConsentBanner] = useState(false);

  // Order Tracking modal state
  const [trackNum, setTrackNum] = useState('');
  const [trackEmail, setTrackEmail] = useState('');
  const [trackResult, setTrackResult] = useState<{
    order_number: string;
    shipping_carrier: string;
    shipping_method: string;
    shipping_eta_days: number;
    tracking_code: string;
    payment_status: string;
    order_status: string;
    total_cents: number;
  } | null>(null);
  const [trackErr, setTrackErr] = useState('');

  // Support ticket state
  const [supName, setSupName] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supSubj, setSupSubj] = useState('');
  const [supMsg, setSupMsg] = useState('');
  const [supNotice, setSupNotice] = useState('');

  useEffect(() => {
    const existing = getCookieConsent();
    if (!existing) {
      setShowConsentBanner(true);
    }
  }, []);

  const cleanWa = (whatsappNumber || '5511999990000').replace(/\D/g, '');

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackErr('');
    setTrackResult(null);
    try {
      const res = await apiFetch<{ order: NonNullable<typeof trackResult> }>('/api/orders/track', {
        method: 'POST',
        body: JSON.stringify({ order_number: trackNum, email: trackEmail }),
      });
      setTrackResult(res.order);
    } catch (err) {
      setTrackErr(err instanceof Error ? err.message : 'Pedido não encontrado.');
    }
  };

  return (
    <>
      <footer className="border-t border-[#E5E5E5] bg-white px-4 py-14 sm:px-8">
        <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-10 md:grid-cols-4">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <img
                src="/assets/aistudio/IMG-20261112-WA0019_4924fc8c.jpg"
                alt="Brasão N NEURÓTIC"
                referrerPolicy="no-referrer"
                className="h-10 w-10 object-contain mix-blend-multiply shrink-0"
              />
              <span className="font-display text-2xl font-extrabold tracking-[0.18em] text-[#141414]">NEURÓTIC</span>
            </div>
            <p className="text-xs leading-relaxed text-[#666666]">
              Moda de rua e streetwear autêntico. Da comunidade de Itararé/ES ao circuito europeu com peças exclusivas de alta gramatura.
            </p>
            <PWAInstallButton />
          </div>

          <div className="space-y-2.5 text-xs">
            <h4 className="font-display text-sm font-bold uppercase tracking-wider text-[#141414]">
              Atendimento &amp; Canais
            </h4>
            <ul className="space-y-2 text-[#666666]">
              <li>
                <a
                  href={`https://wa.me/${cleanWa}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#141414]"
                >
                  WhatsApp Oficial
                </a>
              </li>
              <li>
                <a href="https://instagram.com" target="_blank" rel="noopener noreferrer" className="hover:text-[#141414]">
                  Instagram (@neurotic.atelier)
                </a>
              </li>
              <li>
                <a href="https://tiktok.com" target="_blank" rel="noopener noreferrer" className="hover:text-[#141414]">
                  TikTok (@neurotic.atelier)
                </a>
              </li>
              <li>
                <button type="button" onClick={() => setLegalDoc('historia')} className="hover:text-[#141414] text-left">
                  Nossa História (Itararé/ES → Europa)
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setLegalDoc('contato')} className="hover:text-[#141414]">
                  Fale Conosco / Suporte
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5 text-xs">
            <h4 className="font-display text-sm font-bold uppercase tracking-wider text-[#141414]">
              Políticas &amp; LGPD
            </h4>
            <ul className="space-y-2 text-[#666666]">
              <li>
                <button type="button" onClick={() => setLegalDoc('privacidade')} className="hover:text-[#141414]">
                  Política de Privacidade (LGPD)
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setLegalDoc('termos')} className="hover:text-[#141414]">
                  Termos de Uso
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setLegalDoc('trocas')} className="hover:text-[#141414]">
                  Trocas e Devoluções
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setLegalDoc('entrega')} className="hover:text-[#141414]">
                  Política de Entrega
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setShowConsentBanner(true)} className="hover:text-[#141414]">
                  Preferências de Cookies
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5 text-xs">
            <h4 className="font-display text-sm font-bold uppercase tracking-wider text-[#141414]">Pagamento Seguro</h4>
            <p className="text-[#666666] leading-relaxed">
              PIX com QR Code instantâneo, Cartão de Crédito em até 6x sem juros e Cartão de Débito processados via ambiente certificado.
            </p>
            <button
              type="button"
              onClick={() => setLegalDoc('pagamento')}
              className="text-[#141414] underline hover:text-[#141414]"
            >
              Ver Formas de Pagamento
            </button>
          </div>
        </div>

        <div className="mx-auto mt-12 flex max-w-[1440px] flex-col sm:flex-row items-center justify-between gap-4 border-t border-[#EFEFEF] pt-6 text-xs text-[#888888]">
          <span>© {new Date().getFullYear()} NEURÓTIC STREETWEAR. Todos os direitos reservados.</span>
          <span>Itararé, ES · Brasil ↔ Europa (Portugal · Luxemburgo · Alemanha)</span>
        </div>
      </footer>

      {/* LGPD Cookie Banner */}
      {showConsentBanner && (
        <div className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-3xl border border-[#141414] bg-white p-4 shadow-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
            <p className="text-[#444444] leading-relaxed">
              Utilizamos cookies estritamente necessários para manter sua sacola e sessão seguras, e cookies opcionais de métricas (GA4 / Meta Pixel) mediante seu consentimento conforme a LGPD.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  saveCookieConsent({ analytics: false, marketing: false });
                  setShowConsentBanner(false);
                }}
                className="border border-[#E5E5E5] px-3 py-2 text-[#141414] hover:border-[#141414] whitespace-nowrap"
              >
                Apenas Necessários
              </button>
              <button
                type="button"
                onClick={() => {
                  saveCookieConsent({ analytics: true, marketing: true });
                  setShowConsentBanner(false);
                }}
                className="bg-[#141414] px-4 py-2 font-bold text-white hover:bg-[#333333] whitespace-nowrap"
              >
                Aceitar Todos
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Tracking Modal */}
      {trackingOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md border border-[#E5E5E5] bg-white p-6 text-[#141414] shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold uppercase tracking-wider">Rastrear Pedido</h3>
              <button type="button" onClick={onCloseTracking} className="text-[#666666] hover:text-[#141414]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleTrack} className="space-y-3 text-xs">
              <input
                required
                value={trackNum}
                onChange={(e) => setTrackNum(e.target.value)}
                placeholder="Número do pedido (ex: NRT-2026-XXXXXX)"
                className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 font-mono text-[#141414]"
              />
              <input
                required
                type="email"
                value={trackEmail}
                onChange={(e) => setTrackEmail(e.target.value)}
                placeholder="E-mail da compra"
                className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2.5 text-[#141414]"
              />
              <button type="submit" className="w-full bg-[#141414] py-2.5 font-bold uppercase text-white hover:bg-[#333333]">
                Consultar Status
              </button>
            </form>
            {trackErr && <p className="mt-3 text-xs text-[#141414]">{trackErr}</p>}
            {trackResult && (
              <div className="mt-4 border border-[#E5E5E5] bg-[#F5F5F5] p-4 text-xs space-y-1.5">
                <p className="font-mono font-bold text-[#141414]">{trackResult.order_number}</p>
                <p>Status do Pedido: <strong className="uppercase">{trackResult.order_status}</strong></p>
                <p>Pagamento: <strong className="uppercase">{trackResult.payment_status}</strong></p>
                <p>Transportadora: {trackResult.shipping_carrier} ({trackResult.shipping_method})</p>
                <p>Total: <strong className="tabular-nums">{formatBRL(trackResult.total_cents)}</strong></p>
                {trackResult.tracking_code && (
                  <p className="font-mono text-[#141414] pt-1">Código de Rastreio: {trackResult.tracking_code}</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Legal & Contact Modal */}
      {legalDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto border border-[#E5E5E5] bg-white p-6 text-xs leading-relaxed text-[#444444] space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#EFEFEF] pb-3">
              <h3 className="font-display text-lg font-bold uppercase tracking-wider text-[#141414]">
                {legalDoc === 'historia' && 'NEURÓTIC STREETWEAR — Nossa História'}
                {legalDoc === 'privacidade' && 'Política de Privacidade (LGPD)'}
                {legalDoc === 'termos' && 'Termos de Uso'}
                {legalDoc === 'trocas' && 'Trocas e Devoluções'}
                {legalDoc === 'entrega' && 'Política de Entrega'}
                {legalDoc === 'pagamento' && 'Formas de Pagamento'}
                {legalDoc === 'contato' && 'Contato & Suporte'}
              </h3>
              <button type="button" onClick={() => setLegalDoc(null)} className="text-[#666666] hover:text-[#141414]">
                <X className="h-4 w-4" />
              </button>
            </div>

            {legalDoc === 'historia' && (
              <div className="space-y-3 text-[#444444]">
                <p className="font-semibold text-[#141414]">
                  Uma história de origem, resistência e conexão internacional.
                </p>
                <p>
                  Toda grande história começa de algum lugar. A da NEURÓTIC começou nas ruas da comunidade de Itararé, no Espírito Santo, através de um jovem chamado <strong className="text-[#141414]">Roni</strong>, conhecido como <strong className="text-[#141414]">Coni Barbeiro, o Roni do Corte</strong>.
                </p>
                <p>
                  Criado na realidade da periferia, Roni conheceu desde cedo as dificuldades que milhares de jovens brasileiros enfrentam diariamente, mas escolheu trabalhar, persistir, evoluir e não deixar que sua origem determinasse até onde poderia chegar. Com o tempo, a vida o levou para a Europa, onde construiu sua família e deu vida à <strong className="text-[#141414]">NEURÓTIC STREETWEAR</strong>.
                </p>
                <p>
                  Hoje conectamos o Brasil inteiro (do Espírito Santo ao Rio de Janeiro e São Paulo) à Europa (Portugal, Luxemburgo e Alemanha). Não importa seu CEP, seu passado ou de onde você veio — não é sobre vestir uma etiqueta, é sobre vestir uma história.
                </p>
                <p className="pt-1 font-bold uppercase tracking-wider text-[#141414]">
                  DA COMUNIDADE PARA O MUNDO · BRAZIL CONNECTION EUROPE
                </p>
              </div>
            )}

            {legalDoc === 'privacidade' && (
              <p>
                Em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018), a NEURÓTIC coleta apenas os dados estritamente necessários para processar pedidos, entregas e o programa de fidelidade. Senhas recebem hash criptográfico bcrypt, dados sensíveis utilizam AES-256 e nunca armazenamos números completos de cartão ou CVV. Você pode exportar ou excluir sua conta a qualquer momento na Área do Cliente.
              </p>
            )}
            {legalDoc === 'termos' && (
              <p>
                Ao navegar e efetuar compras na loja oficial NEURÓTIC, o cliente concorda com as regras de disponibilidade de estoque, prazos de aprovação de pagamento e política de uso dos cupons do programa NEURÓTIC Black Club.
              </p>
            )}
            {legalDoc === 'trocas' && (
              <p>
                O direito de arrependimento pode ser exercido em até 7 dias corridos após o recebimento (Art. 49 do CDC). Para troca de tamanho, oferecemos prazo estendido de 30 dias com peça sem uso e etiqueta intacta.
              </p>
            )}
            {legalDoc === 'entrega' && (
              <p>
                Os prazos e valores são calculados automaticamente pelo CEP via Correios ou Melhor Envio antes da finalização do pedido. Pedidos acima de R$ 499,00 ou membros do nível Monolith contam com frete gratuito elegível.
              </p>
            )}
            {legalDoc === 'pagamento' && (
              <p>
                Aceitamos PIX (QR Code instantâneo e Copia e Cola), Cartão de Crédito em até 6x sem juros e Cartão de Débito via gateway seguro, com confirmação automática autenticada por webhook.
              </p>
            )}
            {legalDoc === 'contato' && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiFetch<{ message: string }>('/api/support', {
                    method: 'POST',
                    body: JSON.stringify({ name: supName, email: supEmail, subject: supSubj, message: supMsg }),
                  });
                  setSupNotice(res.message);
                  setSupSubj('');
                  setSupMsg('');
                }}
                className="space-y-3"
              >
                <input
                  required
                  placeholder="Seu nome"
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2 text-[#141414]"
                />
                <input
                  required
                  type="email"
                  placeholder="Seu e-mail"
                  value={supEmail}
                  onChange={(e) => setSupEmail(e.target.value)}
                  className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2 text-[#141414]"
                />
                <input
                  required
                  placeholder="Assunto"
                  value={supSubj}
                  onChange={(e) => setSupSubj(e.target.value)}
                  className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2 text-[#141414]"
                />
                <textarea
                  required
                  rows={4}
                  placeholder="Descreva sua dúvida ou solicitação..."
                  value={supMsg}
                  onChange={(e) => setSupMsg(e.target.value)}
                  className="w-full border border-[#E5E5E5] bg-[#F5F5F5] px-3 py-2 text-[#141414]"
                />
                {supNotice && <p className="text-[#141414] border border-[#141414] p-2">{supNotice}</p>}
                <button type="submit" className="w-full bg-[#141414] py-2.5 font-bold uppercase text-white hover:bg-[#333333]">
                  Enviar Solicitação
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
};
