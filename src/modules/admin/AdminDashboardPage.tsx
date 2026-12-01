import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { ordersService } from '../../services/orders/ordersService';
import { formatCurrency } from '../../utils/formatters';
import { formatMonthKeyLabel, toMonthKey } from '../../utils/orderRetention';
import { ORDER_STATUS_LABELS } from '../../utils/pricing';
import type { MonthlyRevenueSummary, Order } from '../../types/domain';
import { Badge, Card, type BadgeProps } from '../../components/ui/Card';
import { EmptyState, Skeleton, Tabs } from '../../components/ui/Feedback';

const STATUS_TONE: Record<Order['status'], BadgeProps['tone']> = {
  received: 'danger',
  accepted: 'warning',
  preparing: 'accent',
  ready: 'info',
  out_for_delivery: 'accent',
  delivered: 'success',
  cancelled: 'neutral',
  refused: 'neutral',
};

export function AdminDashboardPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [monthlySummaries, setMonthlySummaries] = useState<MonthlyRevenueSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<'7d' | '30d' | 'all'>('7d');

  useEffect(() => {
    const unsubOrders = ordersService.subscribeAdminOrders((list) => {
      setOrders(list);
      setLoading(false);
    }, 120);
    const unsubMonths = ordersService.subscribeMonthlySummaries(setMonthlySummaries);
    return () => {
      unsubOrders();
      unsubMonths();
    };
  }, []);

  const currentMonthKey = toMonthKey();
  const currentMonthSummary = useMemo(
    () => monthlySummaries.find((m) => m.monthKey === currentMonthKey) ?? null,
    [monthlySummaries, currentMonthKey]
  );

  const filteredOrders = useMemo(() => {
    if (period === 'all') return orders;
    const days = period === '7d' ? 7 : 30;
    const cutoff = Date.now() - days * 86400_000;
    return orders.filter((o) => new Date(o.createdAt).getTime() >= cutoff);
  }, [orders, period]);

  const metrics = useMemo(() => {
    const validOrders = filteredOrders.filter(
      (o) => o.status !== 'cancelled' && o.status !== 'refused'
    );
    const activeCount = orders.filter((o) =>
      ['received', 'accepted', 'preparing', 'ready', 'out_for_delivery'].includes(o.status)
    ).length;
    const revenue = validOrders.reduce((acc, o) => acc + o.total, 0);

    return {
      receivedCount: filteredOrders.length,
      activeCount,
      revenue,
    };
  }, [filteredOrders, orders]);

  const monthlyProfitValue = useMemo(() => {
    if (currentMonthSummary) return currentMonthSummary.totalRevenue;
    return orders
      .filter((o) => o.status === 'delivered' && toMonthKey(o.createdAt) === currentMonthKey)
      .reduce((acc, o) => acc + o.total, 0);
  }, [currentMonthSummary, orders, currentMonthKey]);

  const recentOrders = useMemo(() => orders.slice(0, 8), [orders]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
          Visão geral
        </h1>
        <Tabs
          items={[
            { id: '7d', label: '7 dias' },
            { id: '30d', label: '30 dias' },
            { id: 'all', label: 'Todo período' },
          ]}
          activeId={period}
          onChange={(id) => setPeriod(id as '7d' | '30d' | 'all')}
        />
      </div>

      {/* 3 métricas principais agrupadas em um único painel limpo */}
      {loading ? (
        <Skeleton className="h-28" />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#E7E5E4] dark:divide-stone-800">
            <div className="p-5 space-y-1">
              <span className="text-xs font-medium text-[#78716C] dark:text-stone-400">
                Pedidos recebidos
              </span>
              <p className="text-2xl font-bold font-mono-tabular text-[#292524] dark:text-stone-100">
                {metrics.receivedCount}
              </p>
            </div>

            <div className="p-5 space-y-1">
              <span className="text-xs font-medium text-[#78716C] dark:text-stone-400">
                Pedidos em andamento
              </span>
              <p
                className={`text-2xl font-bold font-mono-tabular ${
                  metrics.activeCount > 0
                    ? 'text-[#EA580C] dark:text-orange-400'
                    : 'text-[#292524] dark:text-stone-100'
                }`}
              >
                {metrics.activeCount}
              </p>
            </div>

            <div className="p-5 space-y-1">
              <span className="text-xs font-medium text-[#78716C] dark:text-stone-400">
                Faturamento
              </span>
              <p className="text-2xl font-bold font-mono-tabular text-[#292524] dark:text-stone-100">
                {formatCurrency(metrics.revenue)}
              </p>
              <p className="text-xs text-[#78716C] dark:text-stone-400 font-mono-tabular">
                Mês atual salvo: {formatCurrency(monthlyProfitValue)}
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Resumo das atividades recentes */}
      <Card padding="none" className="overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E7E5E4] dark:border-stone-800 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
            Atividades recentes
          </h2>
          <Link
            to="/admin/pedidos"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#EA580C] hover:underline"
          >
            Abrir central de pedidos
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="p-5 space-y-2.5">
            {Array.from({ length: 4 }).map((_, idx) => (
              <Skeleton key={idx} className="h-10" />
            ))}
          </div>
        ) : recentOrders.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="Nenhuma atividade recente"
              description="Quando novos pedidos forem enviados pelos clientes, eles aparecerão aqui."
            />
          </div>
        ) : (
          <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
            {recentOrders.map((order) => (
              <div
                key={order.id}
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono-tabular font-semibold text-xs text-[#292524] dark:text-stone-100 shrink-0">
                    {order.trackingCode}
                  </span>
                  <span className="text-[#292524] dark:text-stone-200 truncate">
                    {order.customerName}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs font-mono-tabular text-[#78716C]">
                    {new Date(order.createdAt).toLocaleTimeString('pt-BR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <span className="font-mono-tabular font-semibold text-[#292524] dark:text-stone-100">
                    {formatCurrency(order.total)}
                  </span>
                  <Badge tone={STATUS_TONE[order.status]}>
                    {ORDER_STATUS_LABELS[order.status]}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Consolidado Mensal (mantido para transparência do lucro após retenção de 7 dias) */}
      {monthlySummaries.length > 0 && (
        <Card padding="none" className="overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E7E5E4] dark:border-stone-800 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-[#292524] dark:text-stone-100">
              Lucro mensal salvo
            </h2>
            <Link
              to="/admin/relatorios"
              className="text-xs font-semibold text-[#EA580C] hover:underline"
            >
              Ver relatórios
            </Link>
          </div>
          <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
            {monthlySummaries.slice(0, 4).map((m) => (
              <div
                key={m.monthKey}
                className="px-5 py-3 flex items-center justify-between gap-3 text-sm"
              >
                <div>
                  <span className="font-medium text-[#292524] dark:text-stone-100">
                    {formatMonthKeyLabel(m.monthKey)}
                  </span>
                  <span className="text-xs text-[#78716C] ml-2 font-mono-tabular">
                    {m.deliveredCount} entregues
                  </span>
                </div>
                <span className="font-mono-tabular font-semibold text-[#15803D] dark:text-emerald-400">
                  {formatCurrency(m.totalRevenue)}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
