import React, { useEffect, useRef, useState } from 'react';
import { Bot, Download, ExternalLink, MessageCircle, Send, WifiOff, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface AssistantAndWhatsAppProps {
  whatsappNumber: string;
  whatsappMessage: string;
}

function renderFormattedMessage(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const QUICK_PROMPTS = [
  'Qual foi a história da NEURÓTIC?',
  'Como funciona o combo 2 por R$ 100?',
  'Quais formas de pagamento aceitam?',
];

export const AssistantAndWhatsApp: React.FC<AssistantAndWhatsAppProps> = ({
  whatsappNumber,
  whatsappMessage,
}) => {
  const [chatOpen, setChatOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string; waUrl?: string }>>([
    {
      role: 'assistant',
      text: 'Olá! Sou a **NEURÓTIC IA** da NEURÓTIC STREETWEAR. Posso contar a história da marca (de Itararé/ES ao mundo), consultar tamanhos em estoque, explicar o combo 2 por R$ 100 ou tirar dúvidas sobre PIX, crédito e débito.',
    },
  ]);
  const [sending, setSending] = useState(false);
  const isOnline = useOnlineStatus();
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (chatOpen && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [chatOpen, messages, sending]);

  const cleanWa = (whatsappNumber || '5511999990000').replace(/\D/g, '');
  const waHref = `https://wa.me/${cleanWa}?text=${encodeURIComponent(
    whatsappMessage || 'Olá! Gostaria de falar com a equipe NEURÓTIC.'
  )}`;

  const sendMessage = async (rawText: string) => {
    if (!rawText.trim() || sending) return;
    const userMsg = rawText.trim().slice(0, 2000);
    setInput('');
    const nextHistory = [...messages, { role: 'user' as const, text: userMsg }];
    setMessages(nextHistory);
    setSending(true);

    try {
      const res = await apiFetch<{ reply: string; whatsappUrl: string }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: userMsg,
          history: nextHistory.slice(-8).map((m) => ({
            role: m.role,
            text: m.text.slice(0, 3500),
          })),
        }),
      });
      setMessages((prev) => [...prev, { role: 'assistant', text: res.reply, waUrl: res.whatsappUrl }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Erro ao consultar assistente. Fale conosco pelo WhatsApp.',
          waUrl: waHref,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendMessage(input);
  };

  return (
    <>
      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 border border-[#141414] bg-white px-3 py-2 text-xs text-[#141414] shadow-md">
          <WifiOff className="h-3.5 w-3.5" /> Modo offline — catálogo em cache
        </div>
      )}

      {/* Floating Action Buttons (kept compact under mobile height cap) */}
      <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2">
        <button
          type="button"
          onClick={() => setChatOpen((v) => !v)}
          aria-label="Abrir NEURÓTIC IA"
          className="inline-flex h-11 items-center gap-2 border border-[#141414] bg-white px-4 text-xs font-semibold tracking-wider text-[#141414] shadow-lg hover:bg-[#141414] hover:text-white transition-colors"
        >
          <Bot className="h-4 w-4" />
          <span className="hidden sm:inline">NEURÓTIC IA</span>
        </button>

        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Atendimento via WhatsApp NEURÓTIC"
          className="inline-flex h-11 items-center gap-2 bg-[#141414] px-4 text-xs font-bold tracking-wider text-white shadow-lg hover:bg-[#333333] transition-colors"
        >
          <MessageCircle className="h-4 w-4" />
          <span className="hidden sm:inline">WhatsApp</span>
        </a>
      </div>

      {/* AI Concierge Drawer */}
      {chatOpen && (
        <div className="fixed bottom-20 right-5 z-50 flex h-[480px] w-[calc(100vw-2.5rem)] max-w-sm flex-col border border-[#141414] bg-white text-[#141414] shadow-2xl">
          <div className="flex items-center justify-between border-b border-[#E5E5E5] bg-[#141414] px-4 py-3 text-white">
            <div>
              <h3 className="font-display text-sm font-bold uppercase tracking-widest">NEURÓTIC IA</h3>
              <p className="text-[11px] text-zinc-300">História, catálogo e atendimento instantâneo</p>
            </div>
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              aria-label="Fechar NEURÓTIC IA"
              className="text-zinc-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto bg-[#F5F5F5] p-4 space-y-3 text-xs">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-3 leading-relaxed ${
                  m.role === 'user'
                    ? 'ml-8 bg-[#141414] text-white'
                    : 'mr-6 border border-[#E5E5E5] bg-white text-[#141414]'
                }`}
              >
                <p className="whitespace-pre-line">{m.role === 'assistant' ? renderFormattedMessage(m.text) : m.text}</p>
                {m.waUrl && (
                  <a
                    href={m.waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1 border border-[#141414] px-2.5 py-1 text-[11px] font-semibold text-[#141414] hover:bg-[#141414] hover:text-white"
                  >
                    Falar no WhatsApp <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            ))}

            {messages.length <= 2 && !sending && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendMessage(q)}
                    className="border border-[#E5E5E5] bg-white px-2.5 py-1.5 text-left text-[11px] text-[#141414] hover:border-[#141414] transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {sending && <p className="text-[11px] text-[#666666]">Consultando NEURÓTIC IA...</p>}
          </div>

          <form onSubmit={handleSend} className="flex border-t border-[#E5E5E5] bg-white p-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pergunte a história, tamanhos ou frete..."
              className="flex-1 bg-transparent px-2.5 py-2 text-xs text-[#141414] placeholder:text-[#888888] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending}
              aria-label="Enviar mensagem"
              className="inline-flex h-9 w-9 items-center justify-center bg-[#141414] text-white hover:bg-[#333333] disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-2 border border-[#141414] px-3 py-1.5 text-xs font-semibold text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
      >
        <Download className="h-3.5 w-3.5" /> Instalar App NEURÓTIC
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 border border-[#141414] px-3 py-1.5 text-xs font-semibold text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
        >
          <Download className="h-3.5 w-3.5" /> Instalar no iPhone
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-sm border border-[#E5E5E5] bg-white p-6 text-xs text-[#444444] space-y-3 shadow-2xl">
              <h4 className="font-display text-base font-bold uppercase text-[#141414]">Instalar App NEURÓTIC no iOS</h4>
              <p>1. Toque no botão Compartilhar na barra do Safari.</p>
              <p>2. Role e toque em &ldquo;Adicionar à Tela de Início&rdquo;.</p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full bg-[#141414] py-2 font-bold text-white"
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
