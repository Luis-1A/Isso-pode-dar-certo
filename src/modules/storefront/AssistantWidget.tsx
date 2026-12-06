import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { MessageCircle, Send, ShoppingCart, Sparkles, X } from 'lucide-react';
import { useStore } from '../../app/providers/StoreProvider';
import { integrationsConfig } from '../../config/checkout';
import { popSpringTransition } from '../../customization/animations/presets';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const SUGGESTED_PROMPTS = [
  'Pizzas mais pedidas?',
  'Qual a taxa de entrega?',
  'Quais combos estão ativos?',
];

export function AssistantWidget() {
  const { settings } = useStore();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: `Olá! Sou o assistente da ${settings.storeName}. Posso responder dúvidas sobre sabores, tamanhos, combos, taxas de entrega e horários.`,
    },
  ]);

  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages]);

  const sendMessage = async (textToSend?: string) => {
    const cleanText = (textToSend ?? input).trim();
    if (!cleanText || loading) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: cleanText,
    };

    const historyForApi = messages
      .filter((m) => m.id !== 'welcome')
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput('');
    setLoading(true);

    try {
      const response = await fetch(`${integrationsConfig.apiBaseUrl}/assistant/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: cleanText,
          history: historyForApi,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        reply?: string;
        error?: string;
      };

      if (!response.ok || !data.reply) {
        throw new Error(data.error || 'Não consegui responder agora.');
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: data.reply as string,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content:
            err instanceof Error
              ? err.message
              : 'Desculpe, tive um problema ao consultar o cardápio. Tente novamente.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const goToCheckout = () => {
    setOpen(false);
    navigate('/checkout');
  };

  return (
    <div className="fixed bottom-20 right-4 sm:bottom-6 sm:right-6 z-40 no-print">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={popSpringTransition}
            className="mb-3 w-[calc(100vw-2rem)] sm:w-96 max-h-[75vh] rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 shadow-2xl flex flex-col overflow-hidden"
            role="dialog"
            aria-label={`Assistente ${settings.storeName}`}
          >
            <div className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 bg-[var(--color-cream,#FFF7ED)] dark:bg-stone-900 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-[var(--color-primary,#F97316)] text-white flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#292524] dark:text-stone-100 truncate">
                    Assistente {settings.storeName}
                  </p>
                  <p className="text-[11px] text-[#78716C] dark:text-stone-400 truncate">
                    Tire dúvidas sobre cardápio, combos e entregas
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fechar assistente"
                className="p-1.5 rounded-lg text-[#78716C] hover:text-[#292524] hover:bg-white/80 dark:hover:bg-stone-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F7F8FA] dark:bg-stone-950/60">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-[var(--color-primary,#F97316)] text-white rounded-br-sm'
                        : 'bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-[#292524] dark:text-stone-100 rounded-bl-sm'
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}

              {loading && (
                <div className="flex justify-start">
                  <div className="rounded-2xl rounded-bl-sm bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-3.5 py-2 text-xs text-[#78716C]">
                    Consultando cardápio...
                  </div>
                </div>
              )}

              {messages.length <= 2 && !loading && (
                <div className="pt-1 flex flex-wrap gap-1.5">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="text-[11px] font-medium px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-[#292524] dark:text-stone-200 hover:border-[var(--color-primary,#F97316)] hover:text-[var(--color-primary,#F97316)] transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}

              <div className="pt-1">
                <button
                  type="button"
                  onClick={goToCheckout}
                  className="w-full flex items-center justify-center gap-2 rounded-lg bg-[var(--color-primary,#F97316)] hover:bg-[var(--color-primary-hover,#EA580C)] text-white text-xs font-semibold px-3 py-2.5 cursor-pointer transition-colors"
                >
                  <ShoppingCart className="w-4 h-4" />
                  Ir para o checkout
                </button>
              </div>

              <div ref={listEndRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
              className="p-3 border-t border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value.slice(0, 400))}
                placeholder="Pergunte sobre pizzas, entrega, horários..."
                disabled={loading}
                className="flex-1 min-h-9 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#F7F8FA] dark:bg-stone-950 px-3 py-1.5 text-xs text-[#292524] dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary,#F97316)]/30"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Enviar mensagem"
                className="h-9 w-9 rounded-lg bg-[var(--color-primary,#F97316)] hover:bg-[var(--color-primary-hover,#EA580C)] disabled:opacity-50 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Fechar assistente de atendimento' : 'Abrir assistente de atendimento'}
        className="h-12 px-4 rounded-full bg-[var(--color-primary,#F97316)] hover:bg-[var(--color-primary-hover,#EA580C)] text-white shadow-lg flex items-center gap-2 text-xs font-semibold cursor-pointer transition-colors"
      >
        {open ? <X className="w-4 h-4" /> : <MessageCircle className="w-4 h-4" />}
        <span className="hidden sm:inline">{open ? 'Fechar ajuda' : 'Ajuda'}</span>
      </button>
    </div>
  );
}
