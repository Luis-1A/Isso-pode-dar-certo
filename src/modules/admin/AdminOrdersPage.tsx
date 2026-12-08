import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  Printer,
  Search,
  MessageSquare,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { clsx } from 'clsx';
import { useAuth } from '../../app/providers/AuthProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { ordersService } from '../../services/orders/ordersService';
import { notifyOrderStatusChange } from '../../services/whatsapp/whatsappNotifyService';
import {
  orderAlertService,
  type OrderAlertState,
} from '../../services/notifications/orderAlertService';
import {
  buildOrderSlipData,
  dispatchToLocalBridge,
  printService,
  type FormattedPrintSlip,
} from '../../services/printing/printService';
import {
  chatService,
  deliverersService,
} from '../../services/optional/optionalModulesService';
import { ALLOWED_ORDER_TRANSITIONS, ORDER_STATUS_LABELS } from '../../utils/pricing';
import {
  DEFAULT_INVENTORY_CONFIG,
  DEFAULT_PRINTING_CONFIG,
} from '../../config/siteCustomization';
import {
  FINISHED_ORDER_RETENTION_DAYS,
  getOrderFinishedAtMs,
  getRemainingRetentionDays,
} from '../../utils/orderRetention';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import type {
  Deliverer,
  Order,
  OrderChatMessage,
  OrderStatus,
  PaymentMethod,
  PrintTemplate,
} from '../../types/domain';
import { OrderPrintSlip, triggerBrowserSlipPrint } from '../../components/printing/OrderPrintSlip';
import { Card, Badge, type BadgeProps } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { EmptyState, Skeleton, Tabs } from '../../components/ui/Feedback';
import { Select } from '../../components/ui/Input';

type OrderFilterId =
  | 'all'
  | 'received'
  | 'scheduled'
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled_group';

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

export function AdminOrdersPage() {
  const { user, staffProfile, hasPermission } = useAuth();
  const { settings, isModuleActive } = useStore();
  const { showToast } = useToast();

  const [activeOrders, setActiveOrders] = useState<Order[]>([]);
  const [finishedOrders, setFinishedOrders] = useState<Order[]>([]);
  const [deliverers, setDeliverers] = useState<Deliverer[]>([]);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState<OrderFilterId>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [alarmPromptOpen, setAlarmPromptOpen] = useState(true);

  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [selectedDelivererId, setSelectedDelivererId] = useState('');
  const [pendingIrreversible, setPendingIrreversible] = useState<{
    order: Order;
    nextStatus: 'refused' | 'cancelled';
  } | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [confirmingPayId, setConfirmingPayId] = useState<string | null>(null);

  const [activeSlip, setActiveSlip] = useState<FormattedPrintSlip | null>(null);

  const [alertState, setAlertState] = useState<OrderAlertState>(() =>
    orderAlertService.getState()
  );

  const [chatMessages, setChatMessages] = useState<OrderChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  const deliveryEnabled = isModuleActive('deliveryManagement');
  const chatEnabled = isModuleActive('customerChat');
  const loyaltyEnabled = isModuleActive('loyalty');
  const inventoryEnabled = isModuleActive('inventory');
  const printingEnabled = isModuleActive('printing');
  const canConfirmPayment = hasPermission('cashRegister') || hasPermission('orders');

  const printConfig = settings.printingConfig ?? DEFAULT_PRINTING_CONFIG;
  const invConfig = settings.inventoryConfig ?? DEFAULT_INVENTORY_CONFIG;

  useEffect(() => {
    orderAlertService.resetSessionPermission();
    const unsub = orderAlertService.subscribe(setAlertState);
    void orderAlertService.verifyAudioFile();
    return () => {
      unsub();
      orderAlertService.resetSessionPermission();
    };
  }, []);

  const triggerPrint = async (
    order: Order,
    template: PrintTemplate,
    kind: 'auto' | 'manual'
  ) => {
    if (!user) return;
    const slip = buildOrderSlipData(order, settings, template);
    setActiveSlip(slip);

    let status: 'printed' | 'failed' = 'printed';
    let errorMessage: string | undefined;

    if (printConfig.bridgeWebhookUrl) {
      const bridgeRes = await dispatchToLocalBridge(
        printConfig.bridgeWebhookUrl,
        slip,
        printConfig.paperWidth,
        printConfig.copies
      );
      if (!bridgeRes.ok) {
        status = 'failed';
        errorMessage = bridgeRes.error;
        if (kind === 'manual') triggerBrowserSlipPrint();
      }
    } else if (kind === 'manual' || printConfig.autoPrintOnNewOrder || printConfig.autoPrintOnAccept) {
      triggerBrowserSlipPrint();
    }

    const res = await printService
      .registerPrintJob({
        order,
        template,
        kind,
        copies: printConfig.copies,
        paperWidth: printConfig.paperWidth,
        actorUid: user.uid,
        status,
        errorMessage,
      })
      .catch(() => ({ created: false, jobId: '' }));

    if (res.created) {
      await ordersService.markOrderPrinted(order.id).catch(() => undefined);
    }
  };

  useEffect(() => {
    let isInitialSnapshot = true;

    const unsubActive = ordersService.subscribeActiveAdminOrders((list) => {
      const newlyReceivedIds = orderAlertService.processOrdersSnapshot(
        list,
        isInitialSnapshot
      );
      if (!isInitialSnapshot && newlyReceivedIds.length > 0) {
        const count = newlyReceivedIds.length;
        showToastRef.current({
          tone: 'info',
          title:
            count === 1
              ? '1 novo pedido aguardando atendimento'
              : `${count} novos pedidos aguardando atendimento`,
        });

        if (printingEnabled && printConfig.autoPrintOnNewOrder) {
          const newOrders = list.filter((o) => newlyReceivedIds.includes(o.id));
          newOrders.forEach((o) => {
            void triggerPrint(o, printConfig.defaultTemplate, 'auto');
          });
        }
      }
      isInitialSnapshot = false;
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
  }, [deliveryEnabled, printingEnabled, printConfig.autoPrintOnNewOrder]);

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
    if (
      fresh.status !== selectedOrder.status ||
      fresh.updatedAt !== selectedOrder.updatedAt ||
      fresh.paymentStatus !== selectedOrder.paymentStatus
    ) {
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

  const counts = useMemo(() => {
    const c = {
      all: activeOrders.length,
      received: 0,
      scheduled: 0,
      preparing: 0,
      ready: 0,
      out_for_delivery: 0,
      delivered: 0,
      cancelled_group: 0,
    };

    for (const o of activeOrders) {
      if (o.scheduledFor) c.scheduled += 1;
      if (o.status === 'received') c.received += 1;
      else if (o.status === 'accepted' || o.status === 'preparing') c.preparing += 1;
      else if (o.status === 'ready') c.ready += 1;
      else if (o.status === 'out_for_delivery') c.out_for_delivery += 1;
    }

    for (const o of finishedOrders) {
      if (o.status === 'delivered') c.delivered += 1;
      else c.cancelled_group += 1;
    }

    return c;
  }, [activeOrders, finishedOrders]);

  useEffect(() => {
    const baseTitle = `Pedidos · ${settings.storeName}`;
    document.title = counts.received > 0 ? `(${counts.received}) ${baseTitle}` : baseTitle;
    return () => {
      document.title = settings.storeName;
    };
  }, [counts.received, settings.storeName]);

  const visibleOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const isFinishedFilter =
      statusFilter === 'delivered' || statusFilter === 'cancelled_group';
    const source = isFinishedFilter ? finishedOrders : activeOrders;

    const filtered = source.filter((o) => {
      if (statusFilter === 'received' && o.status !== 'received') return false;
      if (statusFilter === 'scheduled' && !o.scheduledFor) return false;
      if (
        statusFilter === 'preparing' &&
        o.status !== 'accepted' &&
        o.status !== 'preparing'
      ) {
        return false;
      }
      if (statusFilter === 'ready' && o.status !== 'ready') return false;
      if (statusFilter === 'out_for_delivery' && o.status !== 'out_for_delivery') return false;
      if (statusFilter === 'delivered' && o.status !== 'delivered') return false;
      if (
        statusFilter === 'cancelled_group' &&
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

    if (isFinishedFilter) return filtered;

    return [...filtered].sort((a, b) => {
      const rankA = a.status === 'received' ? 0 : 1;
      const rankB = b.status === 'received' ? 0 : 1;
      if (rankA !== rankB) return rankA - rankB;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
  }, [activeOrders, finishedOrders, statusFilter, searchTerm]);

  const handleActivateAlarmPermission = async () => {
    setAlarmPromptOpen(false);
    const ok = await orderAlertService.grantSessionPermission();
    if (!ok) {
      const latest = orderAlertService.getState();
      if (latest.statusMessage) {
        showToast({
          tone: 'error',
          title: 'Não foi possível iniciar o alarme',
          description: latest.statusMessage,
        });
      }
    }
  };

  const handleToggleSound = () => {
    if (!alertState.sessionPermissionGranted) {
      setAlarmPromptOpen(true);
      return;
    }

    if (alertState.enabled && counts.received > 0) {
      showToast({
        tone: 'info',
        title: 'Alarme bloqueado enquanto houver pedidos pendentes',
        description: 'Aceite ou recuse os pedidos recebidos para desligar o alarme.',
      });
      return;
    }

    const next = !alertState.enabled;
    const changed = orderAlertService.setEnabled(next);
    if (changed && next) {
      void orderAlertService.grantSessionPermission();
    }
  };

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
        actorEmail: user.email ?? undefined,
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
        inventoryDeductOn: invConfig.deductOnStatus,
        inventoryEnabled,
        loyaltyEnabled,
      });

      if (nextStatus === 'accepted' && printingEnabled && printConfig.autoPrintOnAccept) {
        void triggerPrint(order, printConfig.defaultTemplate, 'auto');
      }

      // Notifica o cliente no WhatsApp (somente com opt-in e provedor configurado).
      // Fire-and-forget: uma falha aqui não desfaz a atualização do pedido.
      void notifyOrderStatusChange(order, nextStatus);

      setCancelReason('');
      setPendingIrreversible(null);
      showToast({
        tone: 'success',
        title: `Pedido ${order.trackingCode} atualizado`,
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

  const handleConfirmPayment = async (order: Order) => {
    if (!user) return;
    setConfirmingPayId(order.id);
    try {
      await ordersService.confirmOrderPayment({
        order,
        actorUid: user.uid,
        actorName: staffProfile?.displayName || user.email || 'Operador',
        recordInCash: isModuleActive('cashRegister'),
      });
      showToast({
        tone: 'success',
        title: `Pagamento do pedido ${order.trackingCode} confirmado`,
      });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao confirmar pagamento',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setConfirmingPayId(null);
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

  const filterItems: Array<{ id: OrderFilterId; label: string; count: number }> = [
    { id: 'all', label: 'Todos', count: counts.all },
    { id: 'received', label: 'Novos', count: counts.received },
    { id: 'scheduled', label: 'Agendados', count: counts.scheduled },
    { id: 'preparing', label: 'Preparando', count: counts.preparing },
    { id: 'ready', label: 'Prontos', count: counts.ready },
    { id: 'out_for_delivery', label: 'Em entrega', count: counts.out_for_delivery },
    { id: 'delivered', label: 'Concluídos', count: counts.delivered },
    { id: 'cancelled_group', label: 'Cancelados', count: counts.cancelled_group },
  ];

  const isViewingFinished =
    statusFilter === 'delivered' || statusFilter === 'cancelled_group';
  const hasPendingReceived = counts.received > 0;

  return (
    <div className="space-y-5">
      <OrderPrintSlip slip={activeSlip} paperWidth={printConfig.paperWidth} />

      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
          Pedidos
        </h1>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar código ou cliente..."
              aria-label="Buscar pedido"
              className="w-full min-h-9 pl-9 pr-3 py-1.5 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-[#292524] dark:text-stone-100 placeholder:text-[#78716C]/70 focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316]"
            />
          </div>

          <button
            type="button"
            onClick={handleToggleSound}
            aria-pressed={alertState.enabled && alertState.sessionPermissionGranted}
            className={clsx(
              'inline-flex items-center gap-1.5 px-3 min-h-9 rounded-lg border text-xs font-medium transition-colors cursor-pointer shrink-0',
              alertState.enabled && alertState.sessionPermissionGranted
                ? 'border-orange-200 bg-orange-50/70 text-[#EA580C] dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300'
                : 'border-[#E7E5E4] bg-white text-[#78716C] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400'
            )}
          >
            {alertState.enabled && alertState.sessionPermissionGranted ? (
              <Volume2 className="w-4 h-4 shrink-0" />
            ) : (
              <VolumeX className="w-4 h-4 shrink-0" />
            )}
            <span className="hidden sm:inline">
              {hasPendingReceived && alertState.sessionPermissionGranted
                ? 'Tocando'
                : alertState.enabled && alertState.sessionPermissionGranted
                  ? 'Alarme ativo'
                  : 'Silenciado'}
            </span>
          </button>
        </div>
      </div>

      <div className="no-print overflow-x-auto">
        <Tabs
          items={filterItems}
          activeId={statusFilter}
          onChange={(id) => setStatusFilter(id as OrderFilterId)}
        />
      </div>

      {hasPendingReceived && (
        <div className="no-print rounded-lg border border-orange-200 dark:border-orange-900/60 bg-orange-50/70 dark:bg-orange-950/30 px-4 py-2.5 flex items-center justify-between gap-3 text-sm">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-[#EA580C] shrink-0" />
            <span className="font-medium text-[#292524] dark:text-stone-100 truncate">
              {counts.received === 1
                ? '1 novo pedido aguardando aceite ou recusa'
                : `${counts.received} novos pedidos aguardando aceite ou recusa`}
            </span>
          </div>
          {statusFilter !== 'received' && (
            <button
              type="button"
              onClick={() => setStatusFilter('received')}
              className="text-xs font-semibold text-[#EA580C] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ver novos
            </button>
          )}
        </div>
      )}

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, idx) => (
            <Skeleton key={idx} className="h-14" />
          ))}
        </div>
      ) : visibleOrders.length === 0 ? (
        <EmptyState
          title={
            isViewingFinished
              ? 'Nenhum pedido finalizado encontrado'
              : 'Nenhum pedido nesta fila'
          }
          description={
            isViewingFinished
              ? `Pedidos concluídos ou cancelados ficam disponíveis para consulta por até ${FINISHED_ORDER_RETENTION_DAYS} dias.`
              : 'Novos pedidos enviados pelos clientes aparecerão aqui em tempo real.'
          }
        />
      ) : (
        <>
          <Card padding="none" className="hidden md:block overflow-hidden no-print">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E7E5E4] dark:border-stone-800 bg-[#F7F8FA] dark:bg-stone-950/60 text-xs text-[#78716C]">
                  <th className="py-3 px-4 font-medium">Código</th>
                  <th className="py-3 px-4 font-medium">Cliente</th>
                  <th className="py-3 px-4 font-medium">Horário</th>
                  <th className="py-3 px-4 font-medium">Pagamento</th>
                  <th className="py-3 px-4 font-medium text-right">Total</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
                {visibleOrders.map((order) => (
                  <tr
                    key={order.id}
                    onClick={() => setSelectedOrder(order)}
                    className="hover:bg-[#F7F8FA] dark:hover:bg-stone-800/40 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-4 font-mono-tabular font-semibold text-xs text-[#292524] dark:text-stone-100">
                      <div>{order.trackingCode}</div>
                      {order.scheduledFor && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#EA580C]">
                          <CalendarClock className="w-3 h-3" />
                          Agendado
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-[#292524] dark:text-stone-100">
                      <span className="truncate block max-w-[200px]">{order.customerName}</span>
                    </td>
                    <td className="py-3.5 px-4 font-mono-tabular text-xs text-[#78716C]">
                      {new Date(order.createdAt).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3.5 px-4">
                      <Badge tone={order.paymentStatus === 'paid' ? 'success' : 'warning'}>
                        {order.paymentStatus === 'paid' ? 'Pago' : 'Pendente'}
                      </Badge>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-[#292524] dark:text-stone-100">
                      {formatCurrency(order.total)}
                    </td>
                    <td className="py-3.5 px-4">
                      <Badge tone={STATUS_BADGE_TONE[order.status]}>
                        {ORDER_STATUS_LABELS[order.status]}
                      </Badge>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <Button
                        size="sm"
                        variant={order.status === 'received' ? 'primary' : 'outline'}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedOrder(order);
                        }}
                      >
                        Detalhes
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <Card
            padding="none"
            className="md:hidden overflow-hidden no-print divide-y divide-[#E7E5E4] dark:divide-stone-800"
          >
            {visibleOrders.map((order) => (
              <div
                key={order.id}
                onClick={() => setSelectedOrder(order)}
                className="px-4 py-3.5 space-y-2 hover:bg-[#F7F8FA] dark:hover:bg-stone-800/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-xs font-bold text-[#292524] dark:text-stone-100">
                      {order.trackingCode}
                    </span>
                    <Badge tone={order.paymentStatus === 'paid' ? 'success' : 'warning'}>
                      {order.paymentStatus === 'paid' ? 'Pago' : 'Pendente'}
                    </Badge>
                  </div>
                  <Badge tone={STATUS_BADGE_TONE[order.status]}>
                    {ORDER_STATUS_LABELS[order.status]}
                  </Badge>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-[#292524] dark:text-stone-100 truncate">
                    {order.customerName}
                  </span>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-mono-tabular text-sm font-semibold text-[#292524] dark:text-stone-100">
                      {formatCurrency(order.total)}
                    </span>
                    <Button
                      size="sm"
                      variant={order.status === 'received' ? 'primary' : 'outline'}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedOrder(order);
                      }}
                    >
                      Detalhes
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </Card>

          {isViewingFinished && (
            <p className="no-print text-xs text-[#78716C] dark:text-stone-400">
              Pedidos finalizados permanecem disponíveis para consulta por {FINISHED_ORDER_RETENTION_DAYS} dias; os totais mensais seguem salvos em Relatórios.
            </p>
          )}
        </>
      )}

      <Modal open={alarmPromptOpen} onClose={() => {}} dismissible={false} maxWidthClass="max-w-md">
        <div className="p-6 space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-orange-50 dark:bg-orange-950/50 text-[#F97316] flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-bold text-[#292524] dark:text-stone-100">
                Ativar alarme de pedidos
              </h2>
              <p className="text-sm text-[#78716C] dark:text-stone-300 leading-relaxed">
                Ative o alarme ao abrir esta tela para receber o aviso sonoro sempre que chegar um novo pedido. Enquanto o pedido não for aceito ou recusado, o alarme continuará tocando.
              </p>
            </div>
          </div>

          <Button className="w-full" onClick={() => void handleActivateAlarmPermission()}>
            <Volume2 className="w-4 h-4" />
            Ativar alarme
          </Button>
        </div>
      </Modal>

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
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E7E5E4] dark:border-stone-800">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={STATUS_BADGE_TONE[selectedOrder.status]}>
                  {ORDER_STATUS_LABELS[selectedOrder.status]}
                </Badge>
                <Badge tone={selectedOrder.paymentStatus === 'paid' ? 'success' : 'warning'}>
                  {selectedOrder.paymentStatus === 'paid' ? 'Pagamento confirmado' : 'Pagamento pendente'}
                </Badge>
                {selectedOrder.scheduledFor && (
                  <Badge tone="accent">
                    Agendado: {formatDateTime(selectedOrder.scheduledFor)}
                  </Badge>
                )}
                <span className="text-xs text-[#78716C] font-mono-tabular">
                  {selectedOrder.deliveryMode === 'delivery' ? 'Entrega' : 'Retirada no balcão'}
                  {(selectedOrder.status === 'delivered' ||
                    selectedOrder.status === 'cancelled' ||
                    selectedOrder.status === 'refused') &&
                    ` · Expira em ${getRemainingRetentionDays(selectedOrder)}d (${formatDateTime(
                      new Date(getOrderFinishedAtMs(selectedOrder)).toISOString()
                    )})`}
                </span>
              </div>

              <div className="no-print flex flex-wrap gap-1.5">
                {printingEnabled ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void triggerPrint(selectedOrder, 'kitchen', 'manual')}
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Via Cozinha
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void triggerPrint(selectedOrder, 'customer', 'manual')}
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Via Cliente
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void triggerPrint(selectedOrder, 'cashier', 'manual')}
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Via Caixa
                    </Button>
                  </>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => window.print()}
                  >
                    <Printer className="w-4 h-4" />
                    Imprimir comanda
                  </Button>
                )}
              </div>
            </div>

            {selectedOrder.status === 'received' && (
              <div className="no-print rounded-lg border border-[#E7E5E4] dark:border-stone-800 bg-[#F7F8FA] dark:bg-stone-950/60 p-4 flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-medium text-[#292524] dark:text-stone-100">
                  Pedido aguardando resposta
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={updatingOrderId === selectedOrder.id}
                    onClick={() => requestStatusTransition(selectedOrder, 'refused')}
                  >
                    Recusar pedido
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    loading={updatingOrderId === selectedOrder.id}
                    onClick={() => void handleTransition(selectedOrder, 'accepted')}
                  >
                    Aceitar pedido
                  </Button>
                </div>
              </div>
            )}

            {canConfirmPayment &&
              selectedOrder.paymentStatus !== 'paid' &&
              !['cancelled', 'refused'].includes(selectedOrder.status) && (
                <div className="no-print rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs">
                    <p className="font-semibold text-[#292524] dark:text-stone-100">
                      Confirmar recebimento ({PAYMENT_LABELS[selectedOrder.paymentMethod]})
                    </p>
                    <p className="text-[#78716C]">
                      Atualiza o status financeiro para Pago e registra automaticamente no caixa aberto.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    loading={confirmingPayId === selectedOrder.id}
                    onClick={() => void handleConfirmPayment(selectedOrder)}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Confirmar pagamento
                  </Button>
                </div>
              )}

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
              Esta ação é irreversível, estorna automaticamente pontos e insumos baixados, e move o pedido para Cancelados.
            </p>
            <div className="space-y-1.5">
              <label
                htmlFor="cancel-reason-input"
                className="block text-xs font-semibold text-[#292524] dark:text-stone-200"
              >
                Motivo (opcional)
              </label>
              <input
                id="cancel-reason-input"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Ex.: fora da área de entrega ou solicitação do cliente"
                className="w-full min-h-10 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2 text-sm text-[#292524] dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316]"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <Button variant="outline" size="sm" onClick={() => setPendingIrreversible(null)}>
                Voltar
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={updatingOrderId === pendingIrreversible.order.id}
                onClick={() =>
                  void handleTransition(
                    pendingIrreversible.order,
                    pendingIrreversible.nextStatus,
                    cancelReason
                  )
                }
              >
                {pendingIrreversible.nextStatus === 'refused'
                  ? 'Confirmar recusa'
                  : 'Confirmar cancelamento'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
