import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Bell,
  Bike,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  MapPin,
  PackageCheck,
  PartyPopper,
  Phone,
  Receipt,
  RefreshCw,
  Search,
  Store,
  XCircle,
} from 'lucide-react';
import {
  getLocalRecentOrders,
  ordersService,
  type LocalRecentOrder,
} from '../../services/orders/ordersService';
import { formatCurrency, formatDateTime, formatTimeOnly } from '../../utils/formatters';
import {
  getContextualStatusLabel,
  getStatusFriendlyMessage,
  getTrackingProgressPercent,
  getTrackingStages,
} from '../../utils/trackingTimeline';
import type { Order, OrderStatus, OrderTrackingPublic } from '../../types/domain';
import { useAuth } from '../../app/providers/AuthProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import {
  MOTION_EASE,
  pageVariants,
  popSpringTransition,
} from '../../customization/animations/presets';
import { Card, Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { EmptyState, LoadingState } from '../../components/ui/Feedback';

function getStageIcon(status: OrderStatus, deliveryMode: 'delivery' | 'pickup') {
  switch (status) {
    case 'received':
      return Receipt;
    case 'accepted':
      return CheckCircle2;
    case 'preparing':
      return ChefHat;
    case 'ready':
      return deliveryMode === 'pickup' ? Store : PackageCheck;
    case 'out_for_delivery':
      return Bike;
    case 'delivered':
      return PartyPopper;
    default:
      return XCircle;
  }
}

export function TrackingPage() {
  const { token } = useParams<{ token?: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { settings } = useStore();
  const { showToast } = useToast();

  const [tokenInput, setTokenInput] = useState(token ?? '');
  const [tracking, setTracking] = useState<OrderTrackingPublic | null>(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState(false);
  const [retryCounter, setRetryCounter] = useState(0);
  const [recentOrders, setRecentOrders] = useState<Order[]>([]);
  const [localOrders] = useState<LocalRecentOrder[]>(() => getLocalRecentOrders());

  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [notifBannerDismissed, setNotifBannerDismissed] = useState(false);

  const prevStatusRef = useRef<OrderStatus | null>(null);
  const prevTokenRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    setTokenInput(token ?? '');
  }, [token]);

  useEffect(() => {
    if (!token) {
      setTracking(null);
      setLoading(false);
      setErrorMsg(null);
      setConnectionError(false);
      prevStatusRef.current = null;
      return;
    }

    if (prevTokenRef.current !== token) {
      prevStatusRef.current = null;
      prevTokenRef.current = token;
    }

    setLoading(true);
    setErrorMsg(null);
    setConnectionError(false);

    const unsub = ordersService.subscribePublicTracking(
      token,
      (data) => {
        setTracking(data);
        setLoading(false);
        setConnectionError(false);
        if (!data) {
          setErrorMsg(
            'Nenhum pedido ativo localizado para este token. Pedidos finalizados permanecem disponíveis por até 7 dias.'
          );
        }
      },
      () => {
        setLoading(false);
        setConnectionError(true);
        setErrorMsg('Não foi possível conectar ao acompanhamento agora. Verifique sua conexão e tente novamente.');
      }
    );
    return () => unsub();
  }, [token, retryCounter]);

  // Dispara aviso discreto ao detectar mudança real de status via onSnapshot
  useEffect(() => {
    if (!tracking) return;
    const current = tracking.status;
    if (prevStatusRef.current && prevStatusRef.current !== current) {
      const msg = getStatusFriendlyMessage(current, tracking.deliveryMode);
      showToast({
        tone: current === 'cancelled' || current === 'refused' ? 'error' : 'success',
        title: `${tracking.trackingCode} · ${msg.title}`,
        description: msg.subtitle,
      });

      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(`${settings.storeName} · ${tracking.trackingCode}`, {
            body: `${msg.title}: ${msg.subtitle}`,
            tag: `order-${tracking.trackingCode}`,
          });
        } catch {
          // ignore browsers that disallow Notification constructor
        }
      }
    }
    prevStatusRef.current = current;
  }, [tracking, settings.storeName, showToast]);

  // Atualiza título da aba enquanto o cliente acompanha o pedido
  useEffect(() => {
    if (!tracking) return;
    const prevTitle = document.title;
    const statusLabel = getContextualStatusLabel(tracking.status, tracking.deliveryMode);
    document.title = `${tracking.trackingCode} · ${statusLabel} — ${settings.storeName}`;
    return () => {
      document.title = prevTitle;
    };
  }, [tracking, settings.storeName]);

  useEffect(() => {
    if (!user) {
      setRecentOrders([]);
      return;
    }
    const unsub = ordersService.subscribeCustomerOrders(user.uid, setRecentOrders);
    return () => unsub();
  }, [user]);

  const handleRequestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
      if (perm === 'granted') {
        showToast({
          tone: 'success',
          title: 'Avisos ativados',
          description: 'Você será notificado quando o status deste pedido mudar.',
        });
      }
    } catch {
      setNotifBannerDismissed(true);
    }
  };

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tokenInput.trim();
    if (cleaned.length < 10) {
      setErrorMsg('Informe o token completo de rastreamento recebido na confirmação.');
      return;
    }
    navigate(`/rastrear/${cleaned}`);
  };

  const stages = tracking ? getTrackingStages(tracking.deliveryMode) : [];
  const activeStepIndex = tracking
    ? stages.findIndex((s) => s.status === tracking.status)
    : -1;
  const progressPercent = tracking
    ? getTrackingProgressPercent(tracking.status, tracking.deliveryMode)
    : 0;
  const isFinalNegative =
    tracking?.status === 'cancelled' || tracking?.status === 'refused';
  const isFinished = isFinalNegative || tracking?.status === 'delivered';
  const lastHistoryReason =
    tracking?.statusHistory[tracking.statusHistory.length - 1]?.reason;
  const friendlyMessage = tracking
    ? getStatusFriendlyMessage(tracking.status, tracking.deliveryMode, lastHistoryReason)
    : null;

  return (
    <motion.div
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6"
    >
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#292524] dark:text-stone-100">
          Acompanhar Pedido
        </h1>
        <p className="text-sm text-[#78716C] mt-1">
          Acompanhe em tempo real cada etapa do preparo sem expor seus dados pessoais.
        </p>
      </div>

      <Card>
        <form onSubmit={handleLookup} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Cole o token de rastreamento (ex.: trk_...)"
              className="w-full min-h-10 pl-9 pr-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[var(--color-primary,#F97316)]/25"
            />
          </div>
          <Button type="submit">Acompanhar</Button>
        </form>
      </Card>

      {loading && <LoadingState message="Consultando status ao vivo do pedido..." />}

      {!loading && errorMsg && (
        <EmptyState
          title={connectionError ? 'Falha de conexão' : 'Pedido não localizado'}
          description={errorMsg}
          actionLabel={connectionError ? 'Tentar novamente' : 'Voltar ao cardápio'}
          onAction={() => {
            if (connectionError) setRetryCounter((c) => c + 1);
            else navigate('/');
          }}
        />
      )}

      {!loading && tracking && (
        <div className="space-y-4">
          {/* Pedido opcional de permissão de notificações apenas durante acompanhamento ativo */}
          {!isFinished && notifPermission === 'default' && !notifBannerDismissed && (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-[var(--color-cream,#FFF7ED)]/80 dark:bg-stone-900 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-[#292524] dark:text-stone-200">
                <Bell className="w-4 h-4 text-[var(--color-primary,#F97316)] shrink-0" />
                <span>Quer receber um aviso automático quando o status do pedido mudar?</span>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={() => void handleRequestNotifications()}>
                  Ativar avisos
                </Button>
                <button
                  type="button"
                  onClick={() => setNotifBannerDismissed(true)}
                  className="text-xs text-[#78716C] hover:underline px-2 py-1 cursor-pointer"
                >
                  Agora não
                </button>
              </div>
            </div>
          )}

          <Card padding="lg" className="space-y-6">
            {/* Cabeçalho do pedido */}
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-stone-200 dark:border-stone-800">
              <div className="space-y-1">
                <span className="text-xs text-[#78716C]">Código do pedido</span>
                <h2 className="font-mono-tabular text-2xl sm:text-3xl font-bold text-[#292524] dark:text-stone-100">
                  {tracking.trackingCode}
                </h2>
                <p className="text-xs text-[#78716C]">
                  {tracking.deliveryMode === 'pickup' ? 'Retirada no balcão' : 'Entrega no endereço'} ·{' '}
                  Recebido às {formatTimeOnly(tracking.createdAt)}
                </p>
              </div>

              <div className="text-left sm:text-right space-y-1.5">
                <motion.div
                  key={tracking.status}
                  initial={{ scale: 0.92 }}
                  animate={{ scale: 1 }}
                  transition={popSpringTransition}
                >
                  <Badge
                    tone={
                      tracking.status === 'delivered'
                        ? 'success'
                        : isFinalNegative
                          ? 'danger'
                          : 'accent'
                    }
                  >
                    {getContextualStatusLabel(tracking.status, tracking.deliveryMode)}
                  </Badge>
                </motion.div>
                {!isFinished && (
                  <p className="text-xs text-[#78716C] flex items-center sm:justify-end gap-1">
                    <Clock className="w-3.5 h-3.5 text-[var(--color-primary,#F97316)]" />
                    Previsão ~{tracking.estimatedMinutes} min
                  </p>
                )}
              </div>
            </div>

            {/* Mensagem amigável de status atual */}
            {friendlyMessage && (
              <motion.div
                key={tracking.status}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, ease: MOTION_EASE }}
                className={`rounded-xl border px-4 py-3.5 flex items-start gap-3 ${
                  isFinalNegative
                    ? 'border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 text-[#DC2626] dark:text-red-300'
                    : tracking.status === 'delivered'
                      ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                      : 'border-stone-200 dark:border-stone-800 bg-[var(--color-cream,#FFF7ED)] dark:bg-stone-800/70 text-[#292524] dark:text-stone-100'
                }`}
              >
                {(() => {
                  const ActiveIcon = getStageIcon(tracking.status, tracking.deliveryMode);
                  return (
                    <ActiveIcon
                      className={`w-5 h-5 shrink-0 mt-0.5 ${
                        isFinalNegative
                          ? 'text-[#DC2626]'
                          : tracking.status === 'delivered'
                            ? 'text-emerald-600'
                            : 'text-[var(--color-primary,#F97316)]'
                      }`}
                    />
                  );
                })()}
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold">{friendlyMessage.title}</p>
                  <p className="text-xs opacity-90 leading-relaxed">{friendlyMessage.subtitle}</p>
                </div>
              </motion.div>
            )}

            {/* Estado cancelado / recusado com contato real */}
            {isFinalNegative && (
              <div className="rounded-xl border border-stone-200 dark:border-stone-800 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5 text-[#78716C] dark:text-stone-400">
                  <p className="font-semibold text-[#292524] dark:text-stone-100">
                    Precisa de ajuda com este pedido?
                  </p>
                  <p className="flex items-center gap-1.5 font-mono-tabular">
                    <Phone className="w-3.5 h-3.5 text-[var(--color-primary,#F97316)]" />
                    {settings.phone} · WhatsApp {settings.whatsapp}
                  </p>
                </div>
                <Link to="/">
                  <Button size="sm" variant="outline">
                    Fazer novo pedido
                  </Button>
                </Link>
              </div>
            )}

            {/* Barra animada + Linha do tempo em tempo real */}
            {!isFinalNegative && (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[#78716C]">
                    <span>Progresso do pedido</span>
                    <span className="font-mono-tabular font-semibold">{progressPercent}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: Math.max(0.05, progressPercent / 100) }}
                      transition={{ duration: 0.45, ease: MOTION_EASE }}
                      style={{ transformOrigin: 'left' }}
                      className={`h-full w-full rounded-full ${
                        tracking.status === 'delivered'
                          ? 'bg-emerald-500'
                          : 'bg-[var(--color-primary,#F97316)]'
                      }`}
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  {stages.map((stage, idx) => {
                    const completed = activeStepIndex > idx || tracking.status === 'delivered';
                    const isCurrent = activeStepIndex === idx && tracking.status !== 'delivered';
                    const historyEntry = tracking.statusHistory.find(
                      (h) => h.status === stage.status
                    );
                    const StageIcon = getStageIcon(stage.status, tracking.deliveryMode);

                    return (
                      <div
                        key={stage.status}
                        className={`flex items-start gap-3.5 rounded-xl px-3 py-2.5 transition-colors ${
                          isCurrent
                            ? 'bg-[var(--color-cream,#FFF7ED)]/80 dark:bg-orange-950/20 border border-orange-200/70 dark:border-orange-900/40'
                            : ''
                        }`}
                      >
                        <motion.div
                          animate={isCurrent ? { scale: [1, 1.08, 1] } : { scale: 1 }}
                          transition={
                            isCurrent
                              ? { duration: 1.8, repeat: Infinity, ease: 'easeInOut' }
                              : undefined
                          }
                          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                            completed
                              ? 'bg-emerald-600 text-white'
                              : isCurrent
                                ? 'bg-[var(--color-primary,#F97316)] text-white'
                                : 'bg-stone-100 dark:bg-stone-800 text-stone-400'
                          }`}
                        >
                          {completed ? (
                            <Check className="w-4 h-4" />
                          ) : (
                            <StageIcon className="w-4 h-4" />
                          )}
                        </motion.div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 text-sm">
                            <span
                              className={
                                completed || isCurrent
                                  ? 'font-semibold text-[#292524] dark:text-stone-100'
                                  : 'text-[#78716C]/75'
                              }
                            >
                              {stage.label}
                            </span>
                            {historyEntry && (
                              <span className="text-xs font-mono-tabular text-[#78716C] shrink-0">
                                {formatTimeOnly(historyEntry.changedAt)}
                              </span>
                            )}
                          </div>
                          {(isCurrent || completed) && (
                            <p className="text-xs text-[#78716C] dark:text-stone-400 mt-0.5">
                              {stage.description}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Informações reais de retirada quando aplicável */}
            {tracking.deliveryMode === 'pickup' && !isFinalNegative && (
              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60 p-3.5 text-xs flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[var(--color-primary,#F97316)] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#292524] dark:text-stone-100">
                    Local para retirada: {settings.address}
                  </p>
                  {settings.pickupInstructions && (
                    <p className="text-[#78716C]">{settings.pickupInstructions}</p>
                  )}
                </div>
              </div>
            )}

            {/* Resumo dos itens sem PII */}
            <div className="pt-4 border-t border-stone-200 dark:border-stone-800 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#78716C] dark:text-stone-400">
                  Itens do pedido
                </h3>
                <span className="text-[11px] text-[#78716C] flex items-center gap-1">
                  <RefreshCw className="w-3 h-3" />
                  Atualizado em tempo real ({formatDateTime(tracking.updatedAt)})
                </span>
              </div>
              <ul className="space-y-1 text-sm text-[#292524] dark:text-stone-200">
                {tracking.itemsSummary.map((item, i) => (
                  <li key={i}>
                    {item.quantity}x{' '}
                    {item.flavors.length > 1 ? item.flavors.join(' + ') : item.productName} (
                    {item.sizeLabel})
                  </li>
                ))}
              </ul>
              <div className="pt-2 flex justify-between text-sm font-bold text-[#292524] dark:text-stone-100 border-t border-stone-100 dark:border-stone-800">
                <span>Total</span>
                <span className="font-mono-tabular">{formatCurrency(tracking.total)}</span>
              </div>
            </div>
          </Card>
        </div>
      )}

      {(recentOrders.length > 0 || localOrders.length > 0) && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-200">
            Seus pedidos recentes
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(recentOrders.length > 0 ? recentOrders : localOrders).slice(0, 4).map((o) => (
              <Link
                key={o.trackingToken}
                to={`/rastrear/${o.trackingToken}`}
                className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 hover:border-[var(--color-primary,#F97316)] transition-colors flex items-center justify-between"
              >
                <div>
                  <p className="font-mono-tabular text-sm font-bold text-[#292524] dark:text-stone-100">
                    {o.trackingCode}
                  </p>
                  <p className="text-xs text-[#78716C]">
                    {'status' in o
                      ? getContextualStatusLabel(o.status, o.deliveryMode)
                      : 'Acompanhar pedido'}
                  </p>
                </div>
                <span className="text-xs font-mono-tabular font-semibold text-[#292524] dark:text-stone-100">
                  {formatCurrency(o.total)}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
}
