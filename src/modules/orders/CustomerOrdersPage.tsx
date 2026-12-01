import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  getLocalRecentOrders,
  ordersService,
  type LocalRecentOrder,
} from '../../services/orders/ordersService';
import { ORDER_STATUS_LABELS } from '../../utils/pricing';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import type { OrderTrackingPublic } from '../../types/domain';
import { pageVariants } from '../../customization/animations/presets';
import { Card, Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/Feedback';

export function CustomerOrdersPage() {
  const navigate = useNavigate();
  const [recentOrders] = useState<LocalRecentOrder[]>(() => getLocalRecentOrders());
  const [liveStatuses, setLiveStatuses] = useState<Record<string, OrderTrackingPublic>>({});

  useEffect(() => {
    if (recentOrders.length === 0) return;
    const unsubs = recentOrders.slice(0, 10).map((ord) =>
      ordersService.subscribePublicTracking(
        ord.trackingToken,
        (tracking) => {
          if (!tracking) return;
          setLiveStatuses((prev) => ({ ...prev, [ord.trackingToken]: tracking }));
        },
        () => {
          // ignore offline/missing tracking errors
        }
      )
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [recentOrders]);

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
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-100">
            Meus Pedidos
          </h1>
          <p className="text-sm text-zinc-500 mt-1">
            Pedidos recentes realizados neste dispositivo com atualização em tempo real.
          </p>
        </div>
        <Link to="/rastrear">
          <Button variant="outline" size="sm">
            Rastrear por token
          </Button>
        </Link>
      </div>

      {recentOrders.length === 0 ? (
        <EmptyState
          title="Nenhum pedido encontrado neste dispositivo"
          description="Faça seu pedido no cardápio ou acompanhe pelo código de rastreamento recebido no checkout."
          actionLabel="Ver cardápio"
          onAction={() => navigate('/')}
        />
      ) : (
        <div className="space-y-4">
          {recentOrders.map((order) => {
            const live = liveStatuses[order.trackingToken];
            const status = live?.status ?? 'received';
            return (
              <Card key={order.trackingToken} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-zinc-800">
                  <div>
                    <span className="font-mono-tabular text-base font-bold text-zinc-900 dark:text-zinc-100">
                      {order.trackingCode}
                    </span>
                    <span className="ml-3 text-xs text-zinc-500 font-mono-tabular">
                      {formatDateTime(order.createdAt)}
                    </span>
                  </div>
                  <Badge
                    tone={
                      status === 'delivered'
                        ? 'success'
                        : status === 'cancelled' || status === 'refused'
                          ? 'danger'
                          : 'accent'
                    }
                  >
                    {ORDER_STATUS_LABELS[status]}
                  </Badge>
                </div>

                <div className="text-sm text-zinc-700 dark:text-zinc-300 space-y-1">
                  {order.itemsSummary.map((item, idx) => (
                    <p key={idx}>
                      {item.quantity}x{' '}
                      {item.flavors.length > 1 ? item.flavors.join(' + ') : item.productName} (
                      {item.sizeLabel})
                    </p>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <span className="font-mono-tabular text-base font-bold text-zinc-900 dark:text-zinc-100">
                    Total: {formatCurrency(order.total)}
                  </span>
                  <Link to={`/rastrear/${order.trackingToken}`}>
                    <Button size="sm" variant="outline">
                      Acompanhar pedido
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
