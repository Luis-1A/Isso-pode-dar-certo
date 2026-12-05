import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  ChefHat,
  Clock,
  Flame,
  History,
  Printer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { clsx } from 'clsx';
import { useAuth } from '../../app/providers/AuthProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { ordersService } from '../../services/orders/ordersService';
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
import { DEFAULT_INVENTORY_CONFIG, DEFAULT_PRINTING_CONFIG } from '../../config/siteCustomization';
import { OrderPrintSlip, triggerBrowserSlipPrint } from '../../components/printing/OrderPrintSlip';
import { Badge, Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { EmptyState, Skeleton, Tabs } from '../../components/ui/Feedback';
import { Modal } from '../../components/ui/Modal';
import type { Order, OrderStatus } from '../../types/domain';

type KdsModalityFilter = 'all' | 'delivery' | 'pickup' | 'scheduled';
type KdsSortOrder = 'oldest' | 'priority';

const KDS_COLUMNS: Array<{
  status: Extract<OrderStatus, 'received' | 'accepted' | 'preparing' | 'ready'>;
  title: string;
  nextStatus?: OrderStatus;
  actionLabel?: string;
}> = [
  { status: 'received', title: 'Novos', nextStatus: 'accepted', actionLabel: 'Aceitar pedido' },
  { status: 'accepted', title: 'Confirmados', nextStatus: 'preparing', actionLabel: 'Iniciar preparo' },
  { status: 'preparing', title: 'Em preparação', nextStatus: 'ready', actionLabel: 'Marcar pronto' },
  { status: 'ready', title: 'Prontos' },
];

export function AdminKdsPage() {
  const { user } = useAuth();
  const { settings, isModuleActive } = useStore();
  const { showToast } = useToast();

  const [activeOrders, setActiveOrders] = useState<Order[]>([]);
  const [readyHistory, setReadyHistory] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'board' | 'history'>('board');
  const [modality, setModality] = useState<KdsModalityFilter>('all');
  const [sortOrder, setSortOrder] = useState<KdsSortOrder>('oldest');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [alarmPromptOpen, setAlarmPromptOpen] = useState(true);
  const [alertState, setAlertState] = useState<OrderAlertState>(() =>
    orderAlertService.getState()
  );
  const [activeSlip, setActiveSlip] = useState<FormattedPrintSlip | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  const inventoryEnabled = isModuleActive('inventory');
  const printingEnabled = isModuleActive('printing');
  const printConfig = settings.printingConfig ?? DEFAULT_PRINTING_CONFIG;
  const invConfig = settings.inventoryConfig ?? DEFAULT_INVENTORY_CONFIG;

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    orderAlertService.resetSessionPermission();
    const unsub = orderAlertService.subscribe(setAlertState);
    void orderAlertService.verifyAudioFile();
    return () => {
      unsub();
      orderAlertService.resetSessionPermission();
    };
  }, []);

  useEffect(() => {
    let initial = true;
    const unsubActive = ordersService.subscribeActiveAdminOrders((list) => {
      const incomingIds = orderAlertService.processOrdersSnapshot(list, initial);
      if (!initial && incomingIds.length > 0) {
        showToastRef.current({
          tone: 'info',
          title:
            incomingIds.length === 1
              ? 'Novo pedido na cozinha'
              : `${incomingIds.length} novos pedidos na cozinha`,
        });
      }
      initial = false;
      setActiveOrders(list);
      setLoading(false);
    });

    const unsubFinished = ordersService.subscribeFinishedAdminOrders((list) => {
      setReadyHistory(list.filter((o) => o.status === 'delivered'));
    });

    return () => {
      unsubActive();
      unsubFinished();
    };
  }, []);

  const kdsFiltered = useMemo(() => {
    const base = activeOrders.filter((o) =>
      ['received', 'accepted', 'preparing', 'ready'].includes(o.status)
    );
    const filtered = base.filter((o) => {
      if (modality === 'delivery') return o.deliveryMode === 'delivery';
      if (modality === 'pickup') return o.deliveryMode === 'pickup';
      if (modality === 'scheduled') return Boolean(o.scheduledFor);
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortOrder === 'priority') {
        const aUrgent = a.scheduledFor ? 0 : 1;
        const bUrgent = b.scheduledFor ? 0 : 1;
        if (aUrgent !== bUrgent) return aUrgent - bUrgent;
      }
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
  }, [activeOrders, modality, sortOrder]);

  const receivedCount = useMemo(
    () => activeOrders.filter((o) => o.status === 'received').length,
    [activeOrders]
  );

  const handlePrintKitchenSlip = async (order: Order) => {
    if (!user) return;
    const slip = buildOrderSlipData(order, settings, 'kitchen');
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
        triggerBrowserSlipPrint();
      }
    } else {
      triggerBrowserSlipPrint();
    }

    await printService
      .registerPrintJob({
        order,
        template: 'kitchen',
        kind: 'manual',
        copies: printConfig.copies,
        paperWidth: printConfig.paperWidth,
        actorUid: user.uid,
        status,
        errorMessage,
      })
      .catch(() => undefined);
    await ordersService.markOrderPrinted(order.id).catch(() => undefined);
  };

  const handleAdvanceStatus = async (order: Order, nextStatus: OrderStatus) => {
    if (!user) return;
    setUpdatingId(order.id);
    try {
      await ordersService.updateOrderStatus({
        order,
        nextStatus,
        actorUid: user.uid,
        actorEmail: user.email ?? undefined,
        inventoryDeductOn: invConfig.deductOnStatus,
        inventoryEnabled,
      });
      showToast({
        tone: 'success',
        title: `Comanda ${order.trackingCode} atualizada`,
      });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Não foi possível avançar pedido',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleActivateAlarm = async () => {
    setAlarmPromptOpen(false);
    await orderAlertService.grantSessionPermission();
  };

  const handleToggleSound = () => {
    if (!alertState.sessionPermissionGranted) {
      setAlarmPromptOpen(true);
      return;
    }
    if (alertState.enabled && receivedCount > 0) {
      showToast({
        tone: 'info',
        title: 'Aceite os novos pedidos para desligar o alarme',
      });
      return;
    }
    orderAlertService.setEnabled(!alertState.enabled);
  };

  return (
    <div className="space-y-5">
      <OrderPrintSlip slip={activeSlip} paperWidth={printConfig.paperWidth} />

      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-orange-50 dark:bg-orange-950/50 text-[#F97316] flex items-center justify-center">
            <ChefHat className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
              Cozinha (KDS)
            </h1>
            <p className="text-xs text-[#78716C] dark:text-stone-400">
              Fila operacional em tempo real • Sem valores financeiros
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Tabs
            items={[
              { id: 'board', label: 'Fila ativa', count: kdsFiltered.length },
              { id: 'history', label: 'Preparados', count: readyHistory.length },
            ]}
            activeId={viewMode}
            onChange={(id) => setViewMode(id as 'board' | 'history')}
          />

          <button
            type="button"
            onClick={handleToggleSound}
            className={clsx(
              'inline-flex items-center gap-1.5 px-3 min-h-9 rounded-lg border text-xs font-medium cursor-pointer',
              alertState.enabled && alertState.sessionPermissionGranted
                ? 'border-orange-200 bg-orange-50/70 text-[#EA580C]'
                : 'border-[#E7E5E4] bg-white text-[#78716C] dark:border-stone-700 dark:bg-stone-900'
            )}
          >
            {alertState.enabled && alertState.sessionPermissionGranted ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
            <span>{receivedCount > 0 ? `Tocando (${receivedCount})` : 'Som'}</span>
          </button>
        </div>
      </div>

      {viewMode === 'board' && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'Todos'],
                ['delivery', 'Entrega'],
                ['pickup', 'Retirada'],
                ['scheduled', 'Agendados'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setModality(id)}
                className={clsx(
                  'px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer',
                  modality === id
                    ? 'border-[#F97316] bg-orange-50 text-[#EA580C]'
                    : 'border-[#E7E5E4] bg-white text-[#78716C] dark:bg-stone-900 dark:border-stone-800'
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#78716C]">Ordenação:</span>
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as KdsSortOrder)}
              aria-label="Ordenar pedidos da cozinha"
              className="rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs font-medium"
            >
              <option value="oldest">Mais antigos primeiro</option>
              <option value="priority">Agendados / Prioridade</option>
            </select>
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-64" />
          ))}
        </div>
      ) : viewMode === 'history' ? (
        readyHistory.length === 0 ? (
          <EmptyState
            icon={<History className="w-5 h-5" />}
            title="Nenhum pedido finalizado ainda"
            description="Pedidos entregues recentemente aparecem aqui para conferência rápida."
          />
        ) : (
          <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
            {readyHistory.slice(0, 30).map((order) => (
              <div key={order.id} className="p-4 flex items-center justify-between gap-3 text-sm">
                <div>
                  <span className="font-mono-tabular font-bold">{order.trackingCode}</span>
                  <span className="mx-2 text-[#78716C]">•</span>
                  <span className="font-medium">{order.customerName}</span>
                  <p className="text-xs text-[#78716C] mt-0.5">
                    {order.items
                      .map((it) => `${it.quantity}× ${it.flavors.join(' + ')} (${it.sizeLabel})`)
                      .join(', ')}
                  </p>
                </div>
                <Badge tone="success">Concluído</Badge>
              </div>
            ))}
          </Card>
        )
      ) : (
        <div className="no-print grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {KDS_COLUMNS.map((col) => {
            const colOrders = kdsFiltered.filter((o) => o.status === col.status);
            return (
              <div
                key={col.status}
                className="rounded-xl border border-[#E7E5E4] dark:border-stone-800 bg-[#F7F8FA] dark:bg-stone-950/60 p-3 space-y-3"
              >
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-xs font-bold uppercase tracking-wide text-[#292524] dark:text-stone-200">
                    {col.title}
                  </h2>
                  <span className="font-mono-tabular text-xs font-bold px-2 py-0.5 rounded bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800">
                    {colOrders.length}
                  </span>
                </div>

                {colOrders.length === 0 ? (
                  <p className="text-xs text-[#78716C] py-8 text-center">Sem comandas</p>
                ) : (
                  <div className="space-y-3">
                    {colOrders.map((order) => {
                      const ageMins = Math.max(
                        0,
                        Math.floor((nowMs - new Date(order.createdAt).getTime()) / 60000)
                      );
                      const isDelayed = ageMins >= 35;
                      const isWarning = ageMins >= 20 && ageMins < 35;

                      return (
                        <Card
                          key={order.id}
                          padding="sm"
                          className={clsx(
                            'space-y-3',
                            isDelayed && 'border-red-300 dark:border-red-900',
                            order.status === 'received' && 'border-orange-300 dark:border-orange-800'
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono-tabular font-bold text-sm text-[#292524] dark:text-stone-100">
                                  {order.trackingCode}
                                </span>
                                <Badge tone={order.deliveryMode === 'delivery' ? 'info' : 'neutral'}>
                                  {order.deliveryMode === 'delivery' ? 'Entrega' : 'Retirada'}
                                </Badge>
                              </div>
                              <p className="text-xs font-medium text-[#78716C] mt-0.5">
                                {order.customerName}
                              </p>
                            </div>

                            <div className="text-right">
                              <span
                                className={clsx(
                                  'inline-flex items-center gap-1 font-mono-tabular text-xs font-semibold',
                                  isDelayed
                                    ? 'text-[#DC2626]'
                                    : isWarning
                                      ? 'text-[#D97706]'
                                      : 'text-[#78716C]'
                                )}
                              >
                                <Clock className="w-3 h-3" />
                                {ageMins} min
                              </span>
                              <p className="text-[11px] font-mono-tabular text-[#78716C]">
                                {new Date(order.createdAt).toLocaleTimeString('pt-BR', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </p>
                            </div>
                          </div>

                          {order.scheduledFor && (
                            <div className="rounded-md bg-orange-50 dark:bg-orange-950/40 px-2.5 py-1 text-xs font-semibold text-[#EA580C] flex items-center gap-1.5">
                              <Flame className="w-3.5 h-3.5" />
                              Agendado:{' '}
                              {new Date(order.scheduledFor).toLocaleTimeString('pt-BR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          )}

                          <div className="space-y-2 border-t border-[#E7E5E4] dark:border-stone-800 pt-2.5">
                            {order.items.map((item, idx) => (
                              <div key={idx} className="text-xs space-y-0.5">
                                <p className="font-semibold text-[#292524] dark:text-stone-100">
                                  {item.quantity}×{' '}
                                  {item.flavors.length > 1
                                    ? item.flavors.join(' + ')
                                    : item.productName}{' '}
                                  <span className="text-[#78716C] font-normal">
                                    ({item.sizeLabel})
                                  </span>
                                </p>
                                {item.addons.length > 0 && (
                                  <p className="text-[#15803D] dark:text-emerald-400">
                                    + {item.addons.map((a) => `${a.quantity}× ${a.name}`).join(', ')}
                                  </p>
                                )}
                                {item.removedIngredients.length > 0 && (
                                  <p className="text-[#DC2626]">
                                    Sem: {item.removedIngredients.join(', ')}
                                  </p>
                                )}
                                {item.notes && (
                                  <p className="font-medium text-[#B45309] bg-amber-50 dark:bg-amber-950/30 px-2 py-1 rounded">
                                    Obs.: {item.notes}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>

                          {order.notes && (
                            <div className="rounded-md bg-amber-50 dark:bg-amber-950/30 px-2.5 py-1.5 text-xs font-medium text-[#B45309]">
                              Obs. pedido: {order.notes}
                            </div>
                          )}

                          <div className="flex items-center gap-2 pt-1">
                            {col.nextStatus && col.actionLabel && (
                              <Button
                                size="sm"
                                className="flex-1"
                                loading={updatingId === order.id}
                                onClick={() => void handleAdvanceStatus(order, col.nextStatus!)}
                              >
                                {col.actionLabel}
                              </Button>
                            )}
                            {printingEnabled && (
                              <Button
                                size="sm"
                                variant="outline"
                                aria-label="Imprimir comanda da cozinha"
                                onClick={() => void handlePrintKitchenSlip(order)}
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={alarmPromptOpen} onClose={() => {}} dismissible={false} maxWidthClass="max-w-md">
        <div className="p-6 space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-orange-50 text-[#F97316] flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-bold text-[#292524] dark:text-stone-100">
                Ativar alarme da cozinha
              </h2>
              <p className="text-sm text-[#78716C] dark:text-stone-300 leading-relaxed">
                O aviso sonoro tocará automaticamente sempre que houver pedidos novos aguardando aceite na cozinha.
              </p>
            </div>
          </div>
          <Button className="w-full" onClick={() => void handleActivateAlarm()}>
            <Volume2 className="w-4 h-4" />
            Ativar alarme
          </Button>
        </div>
      </Modal>
    </div>
  );
}
