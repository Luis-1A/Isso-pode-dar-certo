import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Award, Clock, Pizza } from 'lucide-react';
import {
  getLocalRecentOrders,
  ordersService,
  type LocalRecentOrder,
} from '../../services/orders/ordersService';
import { loyaltyService } from '../../services/loyalty/loyaltyService';
import { DEFAULT_LOYALTY_SETTINGS } from '../../utils/loyaltyEngine';
import { useAuth } from '../../app/providers/AuthProvider';
import { useStore } from '../../app/providers/StoreProvider';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import { getContextualStatusLabel } from '../../utils/trackingTimeline';
import type {
  DeliveryMode,
  LoyaltyAccount,
  LoyaltyLedgerEntry,
  LoyaltySettings,
  Order,
  OrderStatus,
  OrderTrackingPublic,
} from '../../types/domain';
import { pageVariants } from '../../customization/animations/presets';
import { Card, Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/Feedback';

interface DisplayOrderCard {
  trackingToken: string;
  trackingCode: string;
  createdAt: string;
  deliveryMode: DeliveryMode;
  total: number;
  status: OrderStatus;
  itemsSummary: Array<{
    productName: string;
    sizeLabel: string;
    quantity: number;
    flavors: string[];
  }>;
}

export function CustomerOrdersPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isModuleActive } = useStore();
  const loyaltyEnabled = isModuleActive('loyalty');

  const [localOrders] = useState<LocalRecentOrder[]>(() => getLocalRecentOrders());
  const [accountOrders, setAccountOrders] = useState<Order[]>([]);
  const [liveStatuses, setLiveStatuses] = useState<Record<string, OrderTrackingPublic>>({});
  const [loyaltySettings, setLoyaltySettings] = useState<LoyaltySettings>(DEFAULT_LOYALTY_SETTINGS);
  const [loyaltyAccount, setLoyaltyAccount] = useState<LoyaltyAccount | null>(null);
  const [loyaltyLedger, setLoyaltyLedger] = useState<LoyaltyLedgerEntry[]>([]);

  useEffect(() => {
    if (!user) {
      setAccountOrders([]);
      return;
    }
    const unsub = ordersService.subscribeCustomerOrders(user.uid, setAccountOrders);
    return () => unsub();
  }, [user]);

  useEffect(() => {
    if (!loyaltyEnabled || !user?.emailVerified) {
      setLoyaltyAccount(null);
      setLoyaltyLedger([]);
      return;
    }
    const uSet = loyaltyService.subscribeLoyaltySettings(setLoyaltySettings);
    const uAcc = loyaltyService.subscribeUserAccount(user.uid, setLoyaltyAccount);
    const uLed = loyaltyService.subscribeUserLedger(user.uid, setLoyaltyLedger);
    return () => {
      uSet();
      uAcc();
      uLed();
    };
  }, [loyaltyEnabled, user?.uid, user?.emailVerified]);

  useEffect(() => {
    if (localOrders.length === 0) return;
    const unsubs = localOrders.slice(0, 12).map((ord) =>
      ordersService.subscribePublicTracking(
        ord.trackingToken,
        (tracking) => {
          if (!tracking) return;
          setLiveStatuses((prev) => ({ ...prev, [ord.trackingToken]: tracking }));
        },
        () => {
          // ignore offline/expired tracking errors
        }
      )
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [localOrders]);

  const mergedOrders = useMemo<DisplayOrderCard[]>(() => {
    const byToken = new Map<string, DisplayOrderCard>();

    for (const o of accountOrders) {
      byToken.set(o.trackingToken, {
        trackingToken: o.trackingToken,
        trackingCode: o.trackingCode,
        createdAt: o.createdAt,
        deliveryMode: o.deliveryMode,
        total: o.total,
        status: o.status,
        itemsSummary: o.items.map((it) => ({
          productName: it.productName,
          sizeLabel: it.sizeLabel,
          quantity: it.quantity,
          flavors: it.flavors,
        })),
      });
    }

    for (const lo of localOrders) {
      const live = liveStatuses[lo.trackingToken];
      const existing = byToken.get(lo.trackingToken);
      if (existing) {
        if (live) existing.status = live.status;
        continue;
      }
      byToken.set(lo.trackingToken, {
        trackingToken: lo.trackingToken,
        trackingCode: lo.trackingCode,
        createdAt: lo.createdAt,
        deliveryMode: live?.deliveryMode ?? lo.deliveryMode,
        total: live?.total ?? lo.total,
        status: live?.status ?? 'received',
        itemsSummary: lo.itemsSummary,
      });
    }

    return Array.from(byToken.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [accountOrders, localOrders, liveStatuses]);

  const nextReward = useMemo(() => {
    const activeRewards = (loyaltySettings.rewards ?? [])
      .filter((r) => r.active)
      .sort((a, b) => a.pointsCost - b.pointsCost);
    if (activeRewards.length === 0) return null;
    const balance = loyaltyAccount?.pointsBalance ?? 0;
    return activeRewards.find((r) => r.pointsCost > balance) ?? activeRewards[activeRewards.length - 1];
  }, [loyaltySettings.rewards, loyaltyAccount?.pointsBalance]);

  const rewardProgressPercent = useMemo(() => {
    if (!nextReward || nextReward.pointsCost <= 0) return 0;
    const balance = loyaltyAccount?.pointsBalance ?? 0;
    return Math.min(100, Math.round((balance / nextReward.pointsCost) * 100));
  }, [nextReward, loyaltyAccount?.pointsBalance]);

  return (
    <motion.div
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#292524] dark:text-stone-100">
            Meus Pedidos
          </h1>
          <p className="text-sm text-[#78716C] mt-1">
            Pedidos recentes realizados neste dispositivo ou na sua conta com status ao vivo.
          </p>
        </div>
        <Link to="/rastrear">
          <Button variant="outline" size="sm">
            Rastrear por token
          </Button>
        </Link>
      </div>

      {loyaltyEnabled && user?.emailVerified && loyaltySettings.enabled && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-lg bg-[var(--color-cream,#FFF7ED)] dark:bg-orange-950/40 text-[var(--color-primary,#F97316)] flex items-center justify-center">
                <Award className="w-5 h-5" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-[#292524] dark:text-stone-100">
                  Programa de Fidelidade
                </h2>
                <p className="text-xs text-[#78716C]">
                  Ganhe {loyaltySettings.pointsPerReal} pt por real em pedidos entregues
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="font-mono-tabular text-xl font-bold text-[#292524] dark:text-stone-100">
                {loyaltyAccount?.pointsBalance ?? 0} pts
              </p>
              <p className="text-xs text-emerald-700 dark:text-emerald-400 font-mono-tabular">
                Equivale a{' '}
                {formatCurrency(
                  (loyaltyAccount?.pointsBalance ?? 0) * loyaltySettings.pointValueInReais
                )}
              </p>
            </div>
          </div>

          {nextReward && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#78716C]">
                <span>Próxima recompensa: {nextReward.title}</span>
                <span className="font-mono-tabular">
                  {loyaltyAccount?.pointsBalance ?? 0}/{nextReward.pointsCost} pts
                </span>
              </div>
              <div className="h-2 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
                <div
                  className="h-full bg-[var(--color-primary,#F97316)] transition-all"
                  style={{ width: `${rewardProgressPercent}%` }}
                />
              </div>
            </div>
          )}

          {loyaltyLedger.length > 0 && (
            <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-1.5">
              <p className="text-xs font-semibold text-[#292524] dark:text-stone-200">
                Histórico recente de pontos
              </p>
              <div className="divide-y divide-stone-100 dark:divide-stone-800">
                {loyaltyLedger.slice(0, 6).map((entry) => (
                  <div
                    key={entry.id}
                    className="py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="text-[#292524] dark:text-stone-200 truncate">
                        {entry.description}
                      </p>
                      <p className="text-[11px] text-[#78716C] font-mono-tabular">
                        {formatDateTime(entry.createdAt)}
                      </p>
                    </div>
                    <span
                      className={`font-mono-tabular font-bold shrink-0 ${
                        entry.points >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-[#DC2626]'
                      }`}
                    >
                      {entry.points >= 0 ? `+${entry.points}` : entry.points} pts
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {mergedOrders.length === 0 ? (
        <EmptyState
          icon={<Pizza className="w-5 h-5 text-[var(--color-primary,#F97316)]" />}
          title="Nenhum pedido encontrado por aqui"
          description="Faça seu pedido no cardápio ou acompanhe pelo token de rastreamento recebido na confirmação."
          actionLabel="Explorar cardápio"
          onAction={() => navigate('/')}
        />
      ) : (
        <div className="space-y-4">
          {mergedOrders.map((order) => {
            return (
              <Card key={order.trackingToken} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-100 dark:border-stone-800">
                  <div>
                    <span className="font-mono-tabular text-base font-bold text-[#292524] dark:text-stone-100">
                      {order.trackingCode}
                    </span>
                    <span className="ml-3 text-xs text-[#78716C] font-mono-tabular inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDateTime(order.createdAt)}
                    </span>
                  </div>
                  <Badge
                    tone={
                      order.status === 'delivered'
                        ? 'success'
                        : order.status === 'cancelled' || order.status === 'refused'
                          ? 'danger'
                          : 'accent'
                    }
                  >
                    {getContextualStatusLabel(order.status, order.deliveryMode)}
                  </Badge>
                </div>

                <div className="text-sm text-[#292524] dark:text-stone-300 space-y-1">
                  {order.itemsSummary.map((item, idx) => (
                    <p key={idx}>
                      {item.quantity}x{' '}
                      {item.flavors.length > 1 ? item.flavors.join(' + ') : item.productName} (
                      {item.sizeLabel})
                    </p>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100 dark:border-stone-800/80">
                  <div className="text-xs text-[#78716C]">
                    {order.deliveryMode === 'pickup' ? 'Retirada no balcão' : 'Entrega'} ·{' '}
                    <span className="font-mono-tabular text-sm font-bold text-[#292524] dark:text-stone-100">
                      {formatCurrency(order.total)}
                    </span>
                  </div>
                  <Link to={`/rastrear/${order.trackingToken}`}>
                    <Button size="sm" variant="outline">
                      Acompanhar ao vivo
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}
