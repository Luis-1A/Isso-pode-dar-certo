import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Printer,
  Search,
  MessageSquare,
  Send,
  Volume2,
  VolumeX,
  Bike,
  Store,
  Eye,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import { clsx } from 'clsx';
import { useAuth } from '../../app/providers/AuthProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { ordersService } from '../../services/orders/ordersService';
import {
  chatService,
  deliverersService,
  loyaltyService,
} from '../../services/optional/optionalModulesService';
import { ALLOWED_ORDER_TRANSITIONS, ORDER_STATUS_LABELS } from '../../utils/pricing';
import {
  FINISHED_ORDER_RETENTION_DAYS,
  getOrderFinishedAtMs,
  getRemainingRetentionDays,
} from '../../utils/orderRetention';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import { integrationsConfig } from '../../config/checkout';
import type {
  Deliverer,
  Order,
  OrderChatMessage,
  OrderStatus,
  PaymentMethod,
} from '../../types/domain';
import { Card, Badge, type BadgeProps } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Alert, EmptyState, Skeleton, Tabs } from '../../components/ui/Feedback';
import { Select } from '../../components/ui/Input';

const OVERDUE_SECONDS = 180;

const STATUS_BADGE_TONE: Record<OrderStatus, BadgeProps['tone']> = {
  received: 'danger',
  accepted: 'warning',
  preparing: 'accent',
  ready: 'info',
  out_for_delivery: 'accent',
  delivered: 'success',
  cancelled: 'neutral',
  refused: 'neutral',
};

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  pix: 'Pix',
  card_on_delivery: 'Cartão na entrega',
  cash: 'Dinheiro',
};

function formatElapsed(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${String(mins % 60).padStart(2, '0')}m`;
}

function getPrimaryAction(order: Order): { nextStatus: OrderStatus; label: string } | null {
  switch (order.status) {
    case 'received':
      return { nextStatus: 'accepted', label: 'Aceitar' };
    case 'accepted':
      return { nextStatus: 'preparing', label: 'Preparar' };
    case 'preparing':
      return { nextStatus: 'ready', label: 'Pronto' };
    case 'ready':
      return order.deliveryMode === 'pickup'
        ? { nextStatus: 'delivered', label: 'Concluir retirada' }
        : { nextStatus: 'out_for_delivery', label: 'Saiu p/ entrega' };
    case 'out_for_delivery':
      return { nextStatus: 'delivered', label: 'Concluir' };
    default:
      return null;
  }
}

function playBeep(ctx: AudioContext) {
  try {
    [0, 0.22].forEach((delay, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = idx === 0 ? 784 : 988;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + 0.16);
    });
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([180, 90, 180]);
    }
  } catch {
    // ignore audio restrictions
  }
}

export function AdminOrdersPage() {
  const { user } = useAuth();
  const { settings, isModuleActive } = useStore();
  const { showToast } = useToast();

  const [activeOrders, setActiveOrders] = useState<Order[]>([]);
  const [finishedOrders, setFinishedOrders] = useState<Order[]>([]);
  const [deliverers, setDeliverers] = useState<Deliverer[]>([]);
  const [loading, setLoading] = useState(true);

  const [queueTab, setQueueTab] = useState<'active' | 'finished'>('active');
  const [activeStageFilter, setActiveStageFilter] = useState<string>('all');
  const [finishedFilter, setFinishedFilter] = useState<'all' | 'delivered' | 'cancelled_group'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [selectedDelivererId, setSelectedDelivererId] = useState('');
  const [pendingIrreversible, setPendingIrreversible] = useState<{
    order: Order;
    nextStatus: 'refused' | 'cancelled';
  } | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [chatMessages, setChatMessages] = useState<OrderChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');

  const audioCtxRef = useRef<AudioContext | null>(null);
  const knownReceivedIdsRef = useRef<Set<string> | null>(null);

  const deliveryEnabled = isModuleActive('deliveryManagement');
  const chatEnabled = isModuleActive('customerChat');
  const loyaltyEnabled = isModuleActive('loyalty');

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const unsubActive = ordersService.subscribeActiveAdminOrders((list) => {
      const receivedIds = new Set(list.filter((o) => o.status === 'received').map((o) => o.id));
      if (knownReceivedIdsRef.current !== null) {
        const hasNewReceived = [...receivedIds].some((id) => !knownReceivedIdsRef.current!.has(id));
        if (hasNewReceived) {
          showToast({
            tone: 'info',
            title: 'Novo pedido recebido',
            description: 'Um novo pedido chegou na fila de atendimento.',
          });
        }
      }
      knownReceivedIdsRef.current = receivedIds;
      setActiveOrders(list);
      setLoading(false);
    });

    const unsubFinished = ordersService.subscribeFinishedAdminOrders((list) => {
      setFinishedOrders(list);
      setLoading(false);
    });

    let unsubDeliv = () => {};
    if (deliveryEnabled) {
      unsubDeliv = deliverersService.subscribeDeliverers(setDeliverers);
    }
    return () => {
      unsubActive();
      unsubFinished();
      unsubDeliv();
    };
  }, [deliveryEnabled]);

  useEffect(() => {
    if (!selectedOrder) return;
    const fresh =
      activeOrders.find((o) => o.id === selectedOrder.id) ??
      finishedOrders.find((o) => o.id === selectedOrder.id) ??
      null;
    if (!fresh) {
      setSelectedOrder(null);
      return;
    }
    if (fresh.status !== selectedOrder.status || fresh.updatedAt !== selectedOrder.updatedAt) {
      setSelectedOrder(fresh);
    }
  }, [activeOrders, finishedOrders, selectedOrder]);

  useEffect(() => {
    if (!selectedOrder) {
      setChatMessages([]);
      return;
    }
    setSelectedDelivererId(selectedOrder.delivererId ?? '');
    if (!chatEnabled) return;
    const unsub = chatService.subscribeOrderMessages(selectedOrder.id, setChatMessages);
    return () => unsub();
  }, [selectedOrder, chatEnabled]);

  const activeCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: activeOrders.length,
      received: 0,
      accepted: 0,
      preparing: 0,
      ready: 0,
      out_for_delivery: 0,
    };
    for (const o of activeOrders) {
      if (o.status in counts) counts[o.status]++;
    }
    return counts;
  }, [activeOrders]);

  const finishedCounts = useMemo(() => {
    let delivered = 0;
    let cancelledGroup = 0;
    for (const o of finishedOrders) {
      if (o.status === 'delivered') delivered++;
      else cancelledGroup++;
    }
    return {
      all: finishedOrders.length,
      delivered,
      cancelled_group: cancelledGroup,
    };
  }, [finishedOrders]);

  useEffect(() => {
    const baseTitle = `Pedidos · ${settings.storeName}`;
    document.title =
      activeCounts.received > 0 ? `(${activeCounts.received}) ${baseTitle}` : baseTitle;
    return () => {
      document.title = settings.storeName;
    };
  }, [activeCounts.received, settings.storeName]);

  useEffect(() => {
    if (!soundEnabled || activeCounts.received === 0) return;
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume();
    playBeep(ctx);
    const interval = window.setInterval(() => {
      playBeep(ctx);
    }, 3000);
    return () => window.clearInterval(interval);
  }, [soundEnabled, activeCounts.received]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    if (next) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx && !audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current?.state === 'suspended') {
        void audioCtxRef.current.resume();
      }
      if (audioCtxRef.current && activeCounts.received === 0) {
        playBeep(audioCtxRef.current);
      }
    }
    setSoundEnabled(next);
  };

  const visibleActiveOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = activeOrders.filter((o) => {
      if (activeStageFilter !== 'all' && o.status !== activeStageFilter) return false;
      if (q) {
        const hay = `${o.trackingCode} ${o.customerName} ${o.customerPhone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      const rankA = a.status === 'received' ? 0 : 1;
      const rankB = b.status === 'received' ? 0 : 1;
      if (rankA !== rankB) return rankA - rankB;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
  }, [activeOrders, activeStageFilter, searchTerm]);

  const visibleFinishedOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return finishedOrders.filter((o) => {
      if (finishedFilter === 'delivered' && o.status !== 'delivered') return false;
      if (
        finishedFilter === 'cancelled_group' &&
        o.status !== 'cancelled' &&
        o.status !== 'refused'
      ) {
        return false;
      }
      if (q) {
        const hay = `${o.trackingCode} ${o.customerName} ${o.customerPhone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [finishedOrders, finishedFilter, searchTerm]);

  const requestStatusTransition = (order: Order, nextStatus: OrderStatus) => {
    if (nextStatus === 'refused' || nextStatus === 'cancelled') {
      setCancelReason('');
      setPendingIrreversible({ order, nextStatus });
      return;
    }
    void handleTransition(order, nextStatus);
  };

  const handleTransition = async (
    order: Order,
    nextStatus: OrderStatus,
    reasonOverride?: string
  ) => {
    if (!user) return;
    setUpdatingOrderId(order.id);
    try {
      await ordersService.updateOrderStatus({
        order,
        nextStatus,
        actorUid: user.uid,
        reason:
          nextStatus === 'cancelled' || nextStatus === 'refused'
            ? (reasonOverride ?? cancelReason).trim() ||
              (nextStatus === 'refused'
                ? 'Recusado pelo estabelecimento'
                : 'Cancelado pelo administrador')
            : undefined,
        delivererId:
          selectedOrder?.id === order.id && selectedDelivererId
            ? selectedDelivererId
            : order.delivererId,
      });

      if (nextStatus === 'delivered' && loyaltyEnabled) {
        const points = Math.floor(order.total * integrationsConfig.loyaltyPointsPerReal);
        if (points > 0) {
          await loyaltyService.grantPointsForOrder({
            userId: order.userId,
            orderId: order.id,
            points,
            description: `Pedido ${order.trackingCode} concluído`,
          });
        }
      }

      setCancelReason('');
      setPendingIrreversible(null);
      showToast({
        tone: 'success',
        title: `Pedido ${order.trackingCode} → ${ORDER_STATUS_LABELS[nextStatus]}`,
      });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao atualizar pedido',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedOrder || !chatInput.trim()) return;
    await chatService.sendMessage(selectedOrder.id, {
      senderUid: user.uid,
      senderRole: 'store',
      senderName: 'Atendimento',
      text: chatInput,
    });
    setChatInput('');
  };

  const activeFilterItems = [
    { id: 'all', label: 'Todos', count: activeCounts.all },
    { id: 'received', label: 'Recebidos', count: activeCounts.received },
    { id: 'accepted', label: 'Aceitos', count: activeCounts.accepted },
    { id: 'preparing', label: 'Em preparo', count: activeCounts.preparing },
    { id: 'ready', label: 'Prontos', count: activeCounts.ready },
    { id: 'out_for_delivery', label: 'Em entrega', count: activeCounts.out_for_delivery },
  ];

  const finishedFilterItems = [
    { id: 'all', label: 'Todos', count: finishedCounts.all },
    { id: 'delivered', label: 'Concluídos', count: finishedCounts.delivered },
    { id: 'cancelled_group', label: 'Cancelados', count: finishedCounts.cancelled_group },
  ];

  const visibleList = queueTab === 'active' ? visibleActiveOrders : visibleFinishedOrders;

  return (
    <div className="space-y-6">
      {/* Alerta compacto de novos pedidos pendentes */}
      {activeCounts.received > 0 && (
        <div className="no-print sticky top-18 z-20 rounded-xl bg-[#DC2626] text-white px-4 py-2.5 shadow-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Bell className="w-4 h-4 shrink-0" />
            <span className="text-xs sm:text-sm font-semibold truncate">
              {activeCounts.received === 1
                ? '1 pedido novo aguardando aceite'
                : `${activeCounts.received} pedidos novos aguardando aceite`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setQueueTab('active');
              setActiveStageFilter('received');
            }}
            className="px-3 py-1 rounded-lg bg-white text-[#DC2626] text-xs font-bold hover:bg-red-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Ver recebidos
          </button>
        </div>
      )}

      {/* Cabeçalho */}
      <div className="no-print flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
            Pedidos
          </h1>
          <p className="text-sm text-[#78716C] dark:text-stone-400">
            {activeCounts.all > 0
              ? `${activeCounts.all} ${activeCounts.all === 1 ? 'pedido em aberto' : 'pedidos em aberto'} no momento.`
              : 'Nenhum pedido pendente na fila atual.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Tabs
            items={[
              { id: 'active', label: 'Pedidos do momento', count: activeCounts.all },
              {
                id: 'finished',
                label: `Finalizados (${FINISHED_ORDER_RETENTION_DAYS}d)`,
                count: finishedCounts.all,
              },
            ]}
            activeId={queueTab}
            onChange={(id) => setQueueTab(id as 'active' | 'finished')}
          />

          <Button
            size="sm"
            variant={soundEnabled ? 'primary' : 'outline'}
            onClick={handleToggleSound}
            aria-pressed={soundEnabled}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            {soundEnabled ? 'Alerta ligado' : 'Alerta mudo'}
          </Button>
        </div>
      </div>

      {/* Barra de busca e filtros por status */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="overflow-x-auto pb-0.5">
          <Tabs
            items={queueTab === 'active' ? activeFilterItems : finishedFilterItems}
            activeId={queueTab === 'active' ? activeStageFilter : finishedFilter}
            onChange={(id) => {
              if (queueTab === 'active') setActiveStageFilter(id);
              else setFinishedFilter(id as 'all' | 'delivered' | 'cancelled_group');
            }}
          />
        </div>

        <div className="relative w-full lg:w-72 shrink-0">
          <Search className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar código, cliente ou telefone..."
            aria-label="Buscar pedido"
            className="w-full min-h-10 pl-10 pr-3.5 py-2 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-[#292524] dark:text-stone-100 placeholder:text-[#78716C]/70 focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316]"
          />
        </div>
      </div>

      {queueTab === 'finished' && (
        <Alert
          tone="info"
          className="no-print"
          description={`Pedidos finalizados ficam disponíveis para consulta por até ${FINISHED_ORDER_RETENTION_DAYS} dias e são removidos automaticamente após esse período. Os valores permanecem salvos no lucro do mês em Visão geral e Relatórios.`}
        />
      )}

      {/* Carregamento / Lista */}
      {loading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 5 }).map((_, idx) => (
            <Skeleton key={idx} className="h-16" />
          ))}
        </div>
      ) : visibleList.length === 0 ? (
        <EmptyState
          title={
            queueTab === 'active'
              ? 'Nenhum pedido do momento neste filtro'
              : 'Nenhum pedido finalizado nos últimos 7 dias'
          }
          description={
            queueTab === 'active'
              ? 'Novos pedidos enviados pelos clientes aparecerão aqui em tempo real.'
              : 'Pedidos entregues, recusados ou cancelados ficam disponíveis aqui por 7 dias.'
          }
        />
      ) : (
        <>
          {/* Tabela Desktop (sem rolagem horizontal forçada) */}
          <Card padding="none" className="hidden md:block overflow-hidden no-print">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E7E5E4] dark:border-stone-800 bg-[#F3F4F6]/70 dark:bg-stone-950/60 text-xs text-[#78716C]">
                  <th className="py-3 px-4 font-medium">Código</th>
                  <th className="py-3 px-4 font-medium">Cliente</th>
                  <th className="py-3 px-4 font-medium">Horário</th>
                  <th className="py-3 px-4 font-medium">Modalidade</th>
                  <th className="py-3 px-4 font-medium text-right">Total</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
                {visibleList.map((order) => {
                  const elapsedSec = Math.floor((nowMs - new Date(order.createdAt).getTime()) / 1000);
                  const isNew = order.status === 'received';
                  const isOverdue = isNew && elapsedSec >= OVERDUE_SECONDS;
                  const primaryAction = getPrimaryAction(order);
                  const isBusy = updatingOrderId === order.id;
                  const remainingDays = getRemainingRetentionDays(order, nowMs);
                  const finishedAtIso = new Date(getOrderFinishedAtMs(order)).toISOString();

                  return (
                    <tr
                      key={order.id}
                      className={clsx(
                        'transition-colors hover:bg-[#F7F8FA] dark:hover:bg-stone-800/40',
                        isOverdue && 'bg-red-50/60 dark:bg-red-950/20'
                      )}
                    >
                      <td className="py-3.5 px-4 align-middle">
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(order)}
                          className="font-mono-tabular font-semibold text-xs text-[#292524] dark:text-stone-100 hover:text-[#EA580C] cursor-pointer"
                        >
                          {order.trackingCode}
                        </button>
                        <p className="text-xs text-[#78716C] truncate max-w-[160px] mt-0.5">
                          {order.items.length} {order.items.length === 1 ? 'item' : 'itens'}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 align-middle">
                        <p className="font-medium text-[#292524] dark:text-stone-100 truncate max-w-[190px]">
                          {order.customerName}
                        </p>
                        <p className="text-xs text-[#78716C] font-mono-tabular">
                          {order.customerPhone}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 align-middle text-xs">
                        {queueTab === 'active' ? (
                          <div className="space-y-0.5">
                            <span className="font-mono-tabular text-[#292524] dark:text-stone-200 block">
                              {new Date(order.createdAt).toLocaleTimeString('pt-BR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            <span
                              className={clsx(
                                'inline-flex items-center gap-1 font-mono-tabular',
                                isOverdue
                                  ? 'text-[#DC2626] font-semibold'
                                  : 'text-[#78716C]'
                              )}
                            >
                              {isOverdue ? (
                                <AlertTriangle className="w-3 h-3" />
                              ) : (
                                <Clock className="w-3 h-3" />
                              )}
                              há {formatElapsed(elapsedSec)}
                            </span>
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <span className="font-mono-tabular text-[#292524] dark:text-stone-200 block">
                              {formatDateTime(finishedAtIso)}
                            </span>
                            <span className="text-[#78716C]">
                              {remainingDays <= 1 ? 'Expira hoje' : `Expira em ${remainingDays}d`}
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-middle text-xs">
                        <div className="inline-flex items-center gap-1.5 font-medium text-[#292524] dark:text-stone-200">
                          {order.deliveryMode === 'delivery' ? (
                            <>
                              <Bike className="w-3.5 h-3.5 text-[#78716C]" />
                              <span>
                                Entrega
                                {order.address?.neighborhood ? ` · ${order.address.neighborhood}` : ''}
                              </span>
                            </>
                          ) : (
                            <>
                              <Store className="w-3.5 h-3.5 text-[#78716C]" />
                              <span>Retirada</span>
                            </>
                          )}
                        </div>
                        <p className="text-[#78716C] mt-0.5">{PAYMENT_LABELS[order.paymentMethod]}</p>
                      </td>

                      <td className="py-3.5 px-4 align-middle text-right font-mono-tabular font-semibold text-[#292524] dark:text-stone-100">
                        {formatCurrency(order.total)}
                      </td>

                      <td className="py-3.5 px-4 align-middle">
                        <Badge tone={STATUS_BADGE_TONE[order.status]}>
                          {isOverdue ? 'Atrasado' : ORDER_STATUS_LABELS[order.status]}
                        </Badge>
                      </td>

                      <td className="py-3.5 px-4 align-middle text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {primaryAction && (
                            <Button
                              size="sm"
                              variant={isNew ? 'primary' : 'outline'}
                              disabled={isBusy}
                              onClick={() => void handleTransition(order, primaryAction.nextStatus)}
                            >
                              {primaryAction.label}
                            </Button>
                          )}
                          {isNew && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={isBusy}
                              onClick={() => requestStatusTransition(order, 'refused')}
                              className="text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30"
                            >
                              Recusar
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setSelectedOrder(order)}
                            aria-label={`Ver detalhes de ${order.trackingCode}`}
                          >
                            <Eye className="w-4 h-4 text-[#78716C]" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          {/* Cards Compactos Mobile (< md) */}
          <div className="md:hidden space-y-3 no-print">
            {visibleList.map((order) => {
              const elapsedSec = Math.floor((nowMs - new Date(order.createdAt).getTime()) / 1000);
              const isNew = order.status === 'received';
              const isOverdue = isNew && elapsedSec >= OVERDUE_SECONDS;
              const primaryAction = getPrimaryAction(order);
              const isBusy = updatingOrderId === order.id;
              const remainingDays = getRemainingRetentionDays(order, nowMs);

              return (
                <Card
                  key={order.id}
                  padding="sm"
                  className={clsx(
                    'space-y-3',
                    isOverdue && 'border-[#DC2626] bg-red-50/40 dark:bg-red-950/20'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-xs font-bold text-[#292524] dark:text-stone-100">
                      {order.trackingCode}
                    </span>
                    <Badge tone={STATUS_BADGE_TONE[order.status]}>
                      {isOverdue ? 'Atrasado' : ORDER_STATUS_LABELS[order.status]}
                    </Badge>
                  </div>

                  <div>
                    <p className="font-semibold text-sm text-[#292524] dark:text-stone-100">
                      {order.customerName}
                    </p>
                    <p className="text-xs text-[#78716C] mt-0.5">
                      {order.deliveryMode === 'delivery'
                        ? `Entrega${order.address?.neighborhood ? ` · ${order.address.neighborhood}` : ''}`
                        : 'Retirada'}{' '}
                      · {PAYMENT_LABELS[order.paymentMethod]} ·{' '}
                      {queueTab === 'active'
                        ? `há ${formatElapsed(elapsedSec)}`
                        : remainingDays <= 1
                          ? 'Expira hoje'
                          : `Expira em ${remainingDays}d`}
                    </p>
                  </div>

                  <p className="text-xs text-[#78716C] dark:text-stone-300 bg-[#F3F4F6] dark:bg-stone-800/70 rounded-lg px-3 py-2">
                    {order.items
                      .map(
                        (i) =>
                          `${i.quantity}× ${
                            i.flavors.length > 1 ? i.flavors.join(' + ') : i.productName
                          } (${i.sizeLabel})`
                      )
                      .join(', ')}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <strong className="font-mono-tabular text-base font-bold text-[#292524] dark:text-stone-100">
                      {formatCurrency(order.total)}
                    </strong>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSelectedOrder(order)}
                      >
                        Detalhes
                      </Button>
                      {isNew && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={isBusy}
                          onClick={() => requestStatusTransition(order, 'refused')}
                          className="text-[#DC2626]"
                        >
                          Recusar
                        </Button>
                      )}
                      {primaryAction && (
                        <Button
                          size="sm"
                          variant={isNew ? 'primary' : 'outline'}
                          disabled={isBusy}
                          onClick={() => void handleTransition(order, primaryAction.nextStatus)}
                        >
                          {primaryAction.label}
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* Modal de Detalhes Estruturado (9 seções claras) */}
      <Modal
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={selectedOrder ? `Pedido ${selectedOrder.trackingCode}` : 'Pedido'}
        subtitle={
          selectedOrder
            ? `Registrado em ${formatDateTime(selectedOrder.createdAt)}`
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {selectedOrder && (
          <div className="p-5 sm:p-6 space-y-6">
            {/* 1. Identificação + Imprimir */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E7E5E4] dark:border-stone-800">
              <div className="flex items-center gap-2.5">
                <Badge tone={STATUS_BADGE_TONE[selectedOrder.status]}>
                  {ORDER_STATUS_LABELS[selectedOrder.status]}
                </Badge>
                <span className="text-xs text-[#78716C] font-mono-tabular">
                  {selectedOrder.deliveryMode === 'delivery' ? 'Entrega' : 'Retirada no balcão'}
                </span>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => window.print()}
                className="no-print"
              >
                <Printer className="w-4 h-4" />
                Imprimir comanda
              </Button>
            </div>

            {/* 2. Informações do cliente & 3. Endereço / Retirada */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#78716C]">Cliente</p>
                <p className="font-semibold text-[#292524] dark:text-stone-100">
                  {selectedOrder.customerName}
                </p>
                <p className="text-xs font-mono-tabular text-[#78716C]">
                  {selectedOrder.customerPhone}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#78716C]">
                  {selectedOrder.deliveryMode === 'delivery' ? 'Endereço de entrega' : 'Retirada'}
                </p>
                {selectedOrder.deliveryMode === 'delivery' && selectedOrder.address ? (
                  <p className="text-xs text-[#292524] dark:text-stone-200 leading-relaxed">
                    {selectedOrder.address.street}, {selectedOrder.address.number}
                    {selectedOrder.address.complement ? ` (${selectedOrder.address.complement})` : ''}
                    <br />
                    {selectedOrder.address.neighborhood} — {selectedOrder.address.city} · CEP{' '}
                    <span className="font-mono-tabular">{selectedOrder.address.zipCode}</span>
                    {selectedOrder.address.reference ? ` · Ref.: ${selectedOrder.address.reference}` : ''}
                  </p>
                ) : (
                  <p className="text-xs text-[#292524] dark:text-stone-200">
                    Cliente retirará no balcão
                  </p>
                )}
              </div>
            </div>

            {/* 4. Itens e 5. Personalizações */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#78716C]">Itens e personalizações</p>
              <div className="rounded-xl border border-[#E7E5E4] dark:border-stone-800 divide-y divide-[#E7E5E4] dark:divide-stone-800">
                {selectedOrder.items.map((item, idx) => (
                  <div key={idx} className="p-3.5 flex justify-between gap-4 text-sm">
                    <div className="space-y-0.5">
                      <p className="font-medium text-[#292524] dark:text-stone-100">
                        {item.quantity}×{' '}
                        {item.flavors.length > 1 ? item.flavors.join(' + ') : item.productName} (
                        {item.sizeLabel})
                      </p>
                      {item.addons.length > 0 && (
                        <p className="text-xs text-[#78716C]">
                          Adicionais:{' '}
                          {item.addons.map((a) => `${a.quantity}× ${a.name}`).join(', ')}
                        </p>
                      )}
                      {item.removedIngredients.length > 0 && (
                        <p className="text-xs text-[#78716C]">
                          Sem: {item.removedIngredients.join(', ')}
                        </p>
                      )}
                      {item.notes && (
                        <p className="text-xs text-[#B45309] italic">Observação: “{item.notes}”</p>
                      )}
                    </div>
                    <span className="font-mono-tabular font-semibold shrink-0">
                      {formatCurrency(item.lineTotal)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 6. Pagamento & 7. Valores */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#E7E5E4] dark:border-stone-800 text-sm">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#78716C]">Pagamento e observações</p>
                <p className="font-medium text-[#292524] dark:text-stone-100">
                  {PAYMENT_LABELS[selectedOrder.paymentMethod]}
                  {selectedOrder.changeFor
                    ? ` (troco para ${formatCurrency(selectedOrder.changeFor)})`
                    : ''}
                </p>
                {selectedOrder.notes && (
                  <p className="text-xs text-[#78716C]">Obs. gerais: {selectedOrder.notes}</p>
                )}
              </div>

              <div className="space-y-1 text-xs">
                <div className="flex justify-between text-[#78716C]">
                  <span>Subtotal</span>
                  <span className="font-mono-tabular">{formatCurrency(selectedOrder.subtotal)}</span>
                </div>
                {selectedOrder.discount > 0 && (
                  <div className="flex justify-between text-[#15803D]">
                    <span>
                      Desconto {selectedOrder.couponCode ? `(${selectedOrder.couponCode})` : ''}
                    </span>
                    <span className="font-mono-tabular">
                      -{formatCurrency(selectedOrder.discount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-[#78716C]">
                  <span>Taxa de entrega</span>
                  <span className="font-mono-tabular">
                    {formatCurrency(selectedOrder.deliveryFee)}
                  </span>
                </div>
                <div className="flex justify-between text-sm font-bold text-[#292524] dark:text-stone-100 pt-1 border-t border-[#E7E5E4] dark:border-stone-800">
                  <span>Total</span>
                  <span className="font-mono-tabular">{formatCurrency(selectedOrder.total)}</span>
                </div>
              </div>
            </div>

            {/* Entregador (quando aplicável) */}
            {deliveryEnabled &&
              selectedOrder.deliveryMode === 'delivery' &&
              ALLOWED_ORDER_TRANSITIONS[selectedOrder.status].length > 0 && (
                <div className="no-print">
                  <Select
                    label="Entregador atribuído"
                    value={selectedDelivererId}
                    onChange={(e) => setSelectedDelivererId(e.target.value)}
                    options={[
                      { value: '', label: 'Não atribuído' },
                      ...deliverers
                        .filter((d) => d.active)
                        .map((d) => ({ value: d.id, label: `${d.name} (${d.vehicle})` })),
                    ]}
                  />
                </div>
              )}

            {/* 8. Histórico de status */}
            <div className="space-y-2 pt-3 border-t border-[#E7E5E4] dark:border-stone-800">
              <p className="text-xs font-semibold text-[#78716C]">Histórico de status</p>
              <div className="space-y-1.5 text-xs text-[#78716C]">
                {selectedOrder.statusHistory.map((h, idx) => (
                  <div key={idx} className="flex justify-between gap-2">
                    <span className="text-[#292524] dark:text-stone-200">
                      {ORDER_STATUS_LABELS[h.status]}
                      {h.reason ? ` — ${h.reason}` : ''}
                    </span>
                    <span className="font-mono-tabular shrink-0">{formatDateTime(h.changedAt)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* 9. Ações de atualização */}
            {ALLOWED_ORDER_TRANSITIONS[selectedOrder.status].length > 0 && (
              <div className="space-y-3 pt-3 border-t border-[#E7E5E4] dark:border-stone-800 no-print">
                <p className="text-xs font-semibold text-[#78716C]">Atualizar status do pedido</p>
                <div className="flex flex-wrap gap-2">
                  {ALLOWED_ORDER_TRANSITIONS[selectedOrder.status].map((next) => (
                    <Button
                      key={next}
                      size="sm"
                      variant={next === 'cancelled' || next === 'refused' ? 'danger' : 'primary'}
                      loading={updatingOrderId === selectedOrder.id}
                      onClick={() => requestStatusTransition(selectedOrder, next)}
                    >
                      {ORDER_STATUS_LABELS[next]}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {/* Chat com o cliente (módulo opcional) */}
            {chatEnabled && (
              <div className="space-y-3 pt-3 border-t border-[#E7E5E4] dark:border-stone-800 no-print">
                <span className="text-xs font-semibold flex items-center gap-1.5 text-[#292524] dark:text-stone-200">
                  <MessageSquare className="w-3.5 h-3.5 text-[#F97316]" />
                  Chat com o cliente
                </span>
                <div className="max-h-36 overflow-y-auto space-y-2 bg-[#F3F4F6] dark:bg-stone-950 p-3 rounded-lg">
                  {chatMessages.map((m) => (
                    <div key={m.id} className="text-xs">
                      <span className="font-semibold">{m.senderName}: </span>
                      <span>{m.text}</span>
                    </div>
                  ))}
                  {chatMessages.length === 0 && (
                    <p className="text-xs text-[#78716C]">Nenhuma mensagem neste pedido.</p>
                  )}
                </div>
                <form onSubmit={(e) => void handleSendChat(e)} className="flex gap-2">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Responder cliente..."
                    className="flex-1 min-h-9 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316]"
                  />
                  <Button type="submit" size="sm">
                    <Send className="w-3.5 h-3.5" />
                  </Button>
                </form>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Modal de confirmação para ações irreversíveis (Recusar / Cancelar) */}
      <Modal
        open={Boolean(pendingIrreversible)}
        onClose={() => setPendingIrreversible(null)}
        title={
          pendingIrreversible?.nextStatus === 'refused'
            ? `Recusar pedido ${pendingIrreversible.order.trackingCode}`
            : `Cancelar pedido ${pendingIrreversible?.order.trackingCode ?? ''}`
        }
        maxWidthClass="max-w-md"
      >
        {pendingIrreversible && (
          <div className="p-6 space-y-4">
            <p className="text-sm text-[#78716C] dark:text-stone-300 leading-relaxed">
              Esta ação é irreversível e moverá o pedido para <strong>Finalizados</strong>. Deseja
              informar um motivo para o cliente?
            </p>
            <input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Motivo opcional (ex.: fora da área de entrega)"
              aria-label="Motivo da recusa ou cancelamento"
              className="w-full min-h-10 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2 text-sm text-[#292524] dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316]"
            />
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPendingIrreversible(null)}
                disabled={updatingOrderId === pendingIrreversible.order.id}
              >
                Voltar
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={updatingOrderId === pendingIrreversible.order.id}
                onClick={() =>
                  void handleTransition(
                    pendingIrreversible.order,
                    pendingIrreversible.nextStatus
                  )
                }
              >
                Confirmar {ORDER_STATUS_LABELS[pendingIrreversible.nextStatus].toLowerCase()}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
