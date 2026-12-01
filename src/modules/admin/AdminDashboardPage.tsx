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
import { ordersService } from '../../services/orders/ordersService';
import { formatCurrency } from '../../utils/formatters';
import { ORDER_STATUS_LABELS } from '../../utils/pricing';
import type { Order } from '../../types/domain';
import { Card } from '../../components/ui/Card';
import { Tabs, EmptyState } from '../../components/ui/Feedback';

export function AdminDashboardPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [period, setPeriod] = useState<'7d' | '30d' | 'all'>('30d');

  useEffect(() => {
    const unsub = ordersService.subscribeAdminOrders(setOrders, 100);
    return () => unsub();
  }, []);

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
    const pendingOrders = filteredOrders.filter((o) =>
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
  }, [filteredOrders]);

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
      .slice(0, 5);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Visão Geral</h1>
          <p className="text-sm text-zinc-500">Indicadores operacionais e faturamento real.</p>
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

      {/* KPIs principais */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Card padding="sm">
          <span className="text-xs text-zinc-500">Pedidos recebidos</span>
          <p className="text-2xl font-bold font-mono-tabular mt-1">{metrics.totalReceived}</p>
        </Card>
        <Card padding="sm">
          <span className="text-xs text-zinc-500">Em andamento</span>
          <p className="text-2xl font-bold font-mono-tabular text-orange-600 mt-1">
            {metrics.pendingCount}
          </p>
        </Card>
        <Card padding="sm">
          <span className="text-xs text-zinc-500">Concluídos</span>
          <p className="text-2xl font-bold font-mono-tabular text-emerald-600 mt-1">
            {metrics.completedCount}
          </p>
        </Card>
        <Card padding="sm">
          <span className="text-xs text-zinc-500">Faturamento</span>
          <p className="text-2xl font-bold font-mono-tabular mt-1">
            {formatCurrency(metrics.revenue)}
          </p>
        </Card>
        <Card padding="sm">
          <span className="text-xs text-zinc-500">Ticket médio</span>
          <p className="text-2xl font-bold font-mono-tabular mt-1">
            {formatCurrency(metrics.avgTicket)}
          </p>
        </Card>
      </div>

      {filteredOrders.length === 0 ? (
        <EmptyState
          title="Nenhum pedido registrado neste período"
          description="Assim que os clientes finalizarem pedidos na loja, os gráficos e rankings aparecerão aqui automaticamente."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-7 space-y-4">
            <h2 className="text-sm font-semibold">Faturamento por dia</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.18)" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip
                    formatter={(val) => formatCurrency(Number(val ?? 0))}
                  />
                  <Bar dataKey="faturamento" fill="#EA580C" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="lg:col-span-5 space-y-4">
            <h2 className="text-sm font-semibold">Produtos mais vendidos</h2>
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {topProducts.map((p) => (
                <div key={p.name} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium">{p.name}</p>
                    <p className="text-xs text-zinc-500 font-mono-tabular">{p.qty} unidades</p>
                  </div>
                  <span className="font-mono-tabular font-semibold">
                    {formatCurrency(p.revenue)}
                  </span>
                </div>
              ))}
            </div>
            <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs text-zinc-500">
              Último pedido: {filteredOrders[0]?.trackingCode} (
              {ORDER_STATUS_LABELS[filteredOrders[0]?.status]})
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
