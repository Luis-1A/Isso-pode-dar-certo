import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Clock, CheckCircle2, Search } from 'lucide-react';
import { getLocalRecentOrders, ordersService, type LocalRecentOrder } from '../../services/orders/ordersService';
import { ORDER_STATUS_LABELS } from '../../utils/pricing';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import type { Order, OrderStatus, OrderTrackingPublic } from '../../types/domain';
import { useAuth } from '../../app/providers/AuthProvider';
import { pageVariants } from '../../customization/animations/presets';
import { Card, Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { EmptyState, LoadingState } from '../../components/ui/Feedback';

const DELIVERY_STEPS: OrderStatus[] = [
  'received',
  'accepted',
  'preparing',
  'ready',
  'out_for_delivery',
  'delivered',
];

const PICKUP_STEPS: OrderStatus[] = ['received', 'accepted', 'preparing', 'ready', 'delivered'];

export function TrackingPage() {
  const { token } = useParams<{ token?: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [tokenInput, setTokenInput] = useState(token ?? '');
  const [tracking, setTracking] = useState<OrderTrackingPublic | null>(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recentOrders, setRecentOrders] = useState<Order[]>([]);
  const [localOrders] = useState<LocalRecentOrder[]>(() => getLocalRecentOrders());

  useEffect(() => {
    if (!token) {
      setTracking(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    const unsub = ordersService.subscribePublicTracking(
      token,
      (data) => {
        setTracking(data);
        setLoading(false);
        if (!data) setErrorMsg('Nenhum pedido encontrado para este token de rastreamento.');
      },
      () => {
        setLoading(false);
        setErrorMsg('Token de rastreamento inválido ou indisponível.');
      }
    );
    return () => unsub();
  }, [token]);

  useEffect(() => {
    if (!user) {
      setRecentOrders([]);
      return;
    }
    const unsub = ordersService.subscribeCustomerOrders(user.uid, setRecentOrders);
    return () => unsub();
  }, [user]);

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tokenInput.trim();
    if (cleaned.length < 12) {
      setErrorMsg('Informe o token completo de rastreamento recebido no checkout.');
      return;
    }
    navigate(`/rastrear/${cleaned}`);
  };

  const timelineSteps = tracking?.deliveryMode === 'pickup' ? PICKUP_STEPS : DELIVERY_STEPS;
  const activeStepIndex = tracking ? timelineSteps.indexOf(tracking.status) : -1;

  return (
    <motion.div
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6"
    >
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-100">
          Rastreamento de Pedido
        </h1>
        <p className="text-sm text-zinc-500 mt-1">
          Acompanhe em tempo real o preparo e a saída do seu pedido sem expor dados pessoais.
        </p>
      </div>

      <Card>
        <form onSubmit={handleLookup} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Cole o token de rastreamento (ex.: trk_...)"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono-tabular"
            />
          </div>
          <Button type="submit">Acompanhar</Button>
        </form>
      </Card>

      {loading && <LoadingState message="Consultando status do pedido..." />}

      {!loading && errorMsg && (
        <EmptyState title="Pedido não localizado" description={errorMsg} />
      )}

      {!loading && tracking && (
        <Card padding="lg" className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
            <div>
              <span className="text-xs text-zinc-500">Código do pedido</span>
              <h2 className="font-mono-tabular text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                {tracking.trackingCode}
              </h2>
            </div>
            <div className="text-right space-y-1">
              <Badge
                tone={
                  tracking.status === 'delivered'
                    ? 'success'
                    : tracking.status === 'cancelled' || tracking.status === 'refused'
                      ? 'danger'
                      : 'accent'
                }
              >
                {ORDER_STATUS_LABELS[tracking.status]}
              </Badge>
              <p className="text-xs text-zinc-500 flex items-center justify-end gap-1">
                <Clock className="w-3.5 h-3.5" />
                Previsão ~{tracking.estimatedMinutes} min
              </p>
            </div>
          </div>

          {/* Linha do tempo */}
          {tracking.status !== 'cancelled' && tracking.status !== 'refused' && (
            <div className="space-y-3">
              {timelineSteps.map((stepStatus, idx) => {
                const done = activeStepIndex >= idx;
                const historyEntry = tracking.statusHistory.find((h) => h.status === stepStatus);
                return (
                  <div key={stepStatus} className="flex items-start gap-3">
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        done
                          ? 'bg-orange-600 text-white'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </div>
                    <div className="flex-1 flex items-center justify-between gap-2 text-sm">
                      <span
                        className={
                          done
                            ? 'font-semibold text-zinc-900 dark:text-zinc-100'
                            : 'text-zinc-400'
                        }
                      >
                        {ORDER_STATUS_LABELS[stepStatus]}
                      </span>
                      {historyEntry && (
                        <span className="text-xs font-mono-tabular text-zinc-500">
                          {formatDateTime(historyEntry.changedAt)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Resumo dos itens sem PII */}
          <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
            <h3 className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
              Itens do pedido
            </h3>
            <ul className="space-y-1 text-sm text-zinc-800 dark:text-zinc-200">
              {tracking.itemsSummary.map((item, i) => (
                <li key={i}>
                  {item.quantity}x {item.flavors.length > 1 ? item.flavors.join(' + ') : item.productName} ({item.sizeLabel})
                </li>
              ))}
            </ul>
            <div className="pt-2 flex justify-between text-sm font-bold text-zinc-900 dark:text-zinc-100">
              <span>Total</span>
              <span className="font-mono-tabular">{formatCurrency(tracking.total)}</span>
            </div>
          </div>
        </Card>
      )}

      {(recentOrders.length > 0 || localOrders.length > 0) && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
            Seus pedidos recentes
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(recentOrders.length > 0 ? recentOrders : localOrders).slice(0, 4).map((o) => (
              <Link
                key={o.trackingToken}
                to={`/rastrear/${o.trackingToken}`}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 hover:border-orange-500 transition-colors flex items-center justify-between"
              >
                <div>
                  <p className="font-mono-tabular text-sm font-bold">{o.trackingCode}</p>
                  <p className="text-xs text-zinc-500">
                    {'status' in o ? ORDER_STATUS_LABELS[o.status] : 'Acompanhar pedido'}
                  </p>
                </div>
                <span className="text-xs font-mono-tabular font-semibold">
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
