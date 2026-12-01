import { useEffect, useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import {
  CalendarCheck2,
  CheckCircle2,
  Clock3,
  DollarSign,
  Receipt,
  ShoppingBag,
} from 'lucide-react';
import { ordersService } from '../../services/orders/ordersService';
import { formatCurrency } from '../../utils/formatters';
import { formatMonthKeyLabel, toMonthKey } from '../../utils/orderRetention';
import { ORDER_STATUS_LABELS } from '../../utils/pricing';
import type { MonthlyRevenueSummary, Order } from '../../types/domain';
import { Card } from '../../components/ui/Card';
import { Tabs, EmptyState, Skeleton } from '../../components/ui/Feedback';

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
    const pendingOrders = orders.filter((o) =>
      ['received', 'accepted', 'preparing', 'ready', 'out_for_delivery'].includes(o.status)
    );
    const completedOrders = filteredOrders.filter((o) => o.status === 'delivered');
    const revenue = validOrders.reduce((acc, o) => acc + o.total, 0);
    const avgTicket = validOrders.length > 0 ? revenue / validOrders.length : 0;

    return {
      totalReceived: filteredOrders.length,
      pendingCount: pendingOrders.length,
      completedCount: completedOrders.length,
      revenue,
      avgTicket,
    };
  }, [filteredOrders, orders]);

  const monthlyProfitValue = useMemo(() => {
    if (currentMonthSummary) return currentMonthSummary.totalRevenue;
    return orders
      .filter((o) => o.status === 'delivered' && toMonthKey(o.createdAt) === currentMonthKey)
      .reduce((acc, o) => acc + o.total, 0);
  }, [currentMonthSummary, orders, currentMonthKey]);

  const topProducts = useMemo(() => {
    const counts = new Map<string, { name: string; qty: number; revenue: number }>();
    filteredOrders
      .filter((o) => o.status !== 'cancelled' && o.status !== 'refused')
      .forEach((o) => {
        o.items.forEach((item) => {
          const prev = counts.get(item.productName) ?? {
            name: item.productName,
            qty: 0,
            revenue: 0,
          };
          counts.set(item.productName, {
            name: item.productName,
            qty: prev.qty + item.quantity,
            revenue: prev.revenue + item.lineTotal,
          });
        });
      });
    return Array.from(counts.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 6);
  }, [filteredOrders]);

  const dailyChartData = useMemo(() => {
    const map = new Map<string, { date: string; faturamento: number; pedidos: number }>();
    filteredOrders
      .filter((o) => o.status !== 'cancelled' && o.status !== 'refused')
      .forEach((o) => {
        const d = new Date(o.createdAt);
        const key = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
        const prev = map.get(key) ?? { date: key, faturamento: 0, pedidos: 0 };
        map.set(key, {
          date: key,
          faturamento: Number((prev.faturamento + o.total).toFixed(2)),
          pedidos: prev.pedidos + 1,
        });
      });
    return Array.from(map.values()).reverse().slice(-14);
  }, [filteredOrders]);

  const kpis = [
    {
      label: 'Pedidos recebidos',
      value: String(metrics.totalReceived),
      hint: period === '7d' ? 'Últimos 7 dias' : period === '30d' ? 'Últimos 30 dias' : 'Todo período',
      icon: <ShoppingBag className="w-4 h-4 text-[#78716C]" />,
      accentClass: 'text-[#292524] dark:text-stone-100',
    },
    {
      label: 'Pedidos em andamento',
      value: String(metrics.pendingCount),
      hint: 'Fila ativa agora',
      icon: <Clock3 className="w-4 h-4 text-[#F97316]" />,
      accentClass: 'text-[#EA580C] dark:text-orange-400',
    },
    {
      label: 'Pedidos concluídos',
      value: String(metrics.completedCount),
      hint: 'Entregues no filtro',
      icon: <CheckCircle2 className="w-4 h-4 text-[#15803D]" />,
      accentClass: 'text-[#15803D] dark:text-emerald-400',
    },
    {
      label: 'Faturamento',
      value: formatCurrency(metrics.revenue),
      hint: `Mês atual salvo: ${formatCurrency(monthlyProfitValue)}`,
      icon: <DollarSign className="w-4 h-4 text-[#15803D]" />,
      accentClass: 'text-[#292524] dark:text-stone-100',
    },
    {
      label: 'Ticket médio',
      value: formatCurrency(metrics.avgTicket),
      hint: 'Por pedido válido',
      icon: <Receipt className="w-4 h-4 text-[#78716C]" />,
      accentClass: 'text-[#292524] dark:text-stone-100',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
            Visão geral
          </h1>
          <p className="text-sm text-[#78716C] dark:text-stone-400">
            Acompanhamento operacional, faturamento diário e consolidado mensal salvo.
          </p>
        </div>
        <Tabs
          items={[
            { id: '7d', label: 'Últimos 7 dias' },
            { id: '30d', label: 'Últimos 30 dias' },
            { id: 'all', label: 'Todo período' },
          ]}
          activeId={period}
          onChange={(id) => setPeriod(id as '7d' | '30d' | 'all')}
        />
      </div>

      {/* 5 Indicadores com alturas iguais e responsividade confortável */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, idx) => (
            <Skeleton key={idx} className="h-28" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {kpis.map((kpi) => (
            <Card key={kpi.label} padding="sm" className="flex flex-col justify-between gap-3 h-full">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#78716C] dark:text-stone-400">
                  {kpi.label}
                </span>
                {kpi.icon}
              </div>
              <div className="space-y-1">
                <p className={`text-2xl font-bold font-mono-tabular ${kpi.accentClass}`}>
                  {kpi.value}
                </p>
                <p className="text-xs text-[#78716C] dark:text-stone-400 truncate">{kpi.hint}</p>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Gráficos + Produtos mais vendidos */}
      {!loading && filteredOrders.length === 0 ? (
        <EmptyState
          title="Nenhum pedido registrado neste período"
          description="Assim que os pedidos chegarem na loja, o gráfico de faturamento e os itens mais vendidos aparecerão aqui."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
                  Faturamento por dia
                </h2>
                <p className="text-xs text-[#78716C] dark:text-stone-400">
                  Valores em reais dos pedidos válidos nos últimos dias
                </p>
              </div>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyChartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 12, fill: '#78716C' }}
                    axisLine={{ stroke: '#E7E5E4' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 12, fill: '#78716C' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `R$ ${v}`}
                    width={64}
                  />
                  <Tooltip
                    formatter={(val) => [formatCurrency(Number(val ?? 0)), 'Faturamento']}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E7E5E4',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="faturamento" fill="#F97316" radius={[6, 6, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="lg:col-span-5 flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
                  Produtos mais vendidos
                </h2>
                <p className="text-xs text-[#78716C] dark:text-stone-400">
                  Itens com maior saída no período selecionado
                </p>
              </div>
              <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
                {topProducts.map((p) => (
                  <div key={p.name} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-[#292524] dark:text-stone-100 truncate">
                        {p.name}
                      </p>
                      <p className="text-xs text-[#78716C] font-mono-tabular">
                        {p.qty} {p.qty === 1 ? 'unidade' : 'unidades'}
                      </p>
                    </div>
                    <span className="font-mono-tabular font-semibold text-[#292524] dark:text-stone-100 shrink-0">
                      {formatCurrency(p.revenue)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            {filteredOrders[0] && (
              <div className="pt-3 border-t border-[#E7E5E4] dark:border-stone-800 text-xs text-[#78716C] flex items-center justify-between">
                <span>Último pedido</span>
                <span className="font-mono-tabular font-medium text-[#292524] dark:text-stone-200">
                  {filteredOrders[0].trackingCode} · {ORDER_STATUS_LABELS[filteredOrders[0].status]}
                </span>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Consolidado Mensal (Lucro do Mês preservado mesmo após exclusão dos pedidos > 7 dias) */}
      {monthlySummaries.length > 0 && (
        <Card padding="none" className="overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E7E5E4] dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarCheck2 className="w-4 h-4 text-[#15803D]" />
              <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
                Lucro mensal consolidado
              </h2>
            </div>
            <span className="text-xs text-[#78716C] dark:text-stone-400">
              Valores mantidos após a remoção automática de pedidos com mais de 7 dias
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E7E5E4] dark:border-stone-800 bg-[#F3F4F6]/60 dark:bg-stone-950/60 text-xs text-[#78716C]">
                  <th className="py-3 px-5 font-medium">Mês</th>
                  <th className="py-3 px-4 font-medium text-right">Entregues</th>
                  <th className="py-3 px-4 font-medium text-right">Cancelados</th>
                  <th className="py-3 px-4 font-medium text-right">Descontos</th>
                  <th className="py-3 px-4 font-medium text-right">Taxas entrega</th>
                  <th className="py-3 px-5 font-medium text-right">Total do mês</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
                {monthlySummaries.slice(0, 6).map((m) => (
                  <tr key={m.monthKey} className="hover:bg-[#F7F8FA] dark:hover:bg-stone-800/40">
                    <td className="py-3 px-5 font-medium text-[#292524] dark:text-stone-100">
                      {formatMonthKeyLabel(m.monthKey)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">{m.deliveredCount}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-[#78716C]">
                      {m.cancelledCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-[#78716C]">
                      {formatCurrency(m.totalDiscount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-[#78716C]">
                      {formatCurrency(m.totalDeliveryFees)}
                    </td>
                    <td className="py-3 px-5 text-right font-mono-tabular font-semibold text-[#15803D] dark:text-emerald-400">
                      {formatCurrency(m.totalRevenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
