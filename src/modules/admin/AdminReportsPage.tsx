import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { ordersService } from '../../services/orders/ordersService';
import { ORDER_STATUS_LABELS } from '../../utils/pricing';
import { downloadCsv, formatCurrency, formatDateTime } from '../../utils/formatters';
import type { Order } from '../../types/domain';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';

export function AdminReportsPage() {
  const [orders, setOrders] = useState<Order[]>([]);

  useEffect(() => {
    const unsub = ordersService.subscribeAdminOrders(setOrders, 200);
    return () => unsub();
  }, []);

  const summary = useMemo(() => {
    const valid = orders.filter((o) => o.status !== 'cancelled' && o.status !== 'refused');
    const cancelled = orders.filter((o) => o.status === 'cancelled' || o.status === 'refused');

    const byPayment = new Map<string, { count: number; total: number }>();
    valid.forEach((o) => {
      const prev = byPayment.get(o.paymentMethod) ?? { count: 0, total: 0 };
      byPayment.set(o.paymentMethod, {
        count: prev.count + 1,
        total: prev.total + o.total,
      });
    });

    return {
      totalSales: valid.reduce((acc, o) => acc + o.total, 0),
      validCount: valid.length,
      cancelledCount: cancelled.length,
      byPayment: Array.from(byPayment.entries()),
    };
  }, [orders]);

  const handleExportCsv = () => {
    downloadCsv(
      `relatorio-vendas-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Codigo', 'Data', 'Cliente', 'Modalidade', 'Pagamento', 'Status', 'Total'],
      orders.map((o) => [
        o.trackingCode,
        formatDateTime(o.createdAt),
        o.customerName,
        o.deliveryMode,
        o.paymentMethod,
        ORDER_STATUS_LABELS[o.status],
        o.total.toFixed(2),
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Relatórios</h1>
          <p className="text-sm text-zinc-500">
            Vendas, pagamentos, cancelamentos e exportação em CSV.
          </p>
        </div>
        <Button variant="outline" onClick={handleExportCsv} disabled={orders.length === 0}>
          <Download className="w-4 h-4" />
          Exportar CSV
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card padding="sm">
          <span className="text-xs text-zinc-500">Receita válida</span>
          <p className="text-2xl font-bold font-mono-tabular mt-1">
            {formatCurrency(summary.totalSales)}
          </p>
        </Card>
        <Card padding="sm">
          <span className="text-xs text-zinc-500">Pedidos válidos</span>
          <p className="text-2xl font-bold font-mono-tabular mt-1">{summary.validCount}</p>
        </Card>
        <Card padding="sm">
          <span className="text-xs text-zinc-500">Cancelados / Recusados</span>
          <p className="text-2xl font-bold font-mono-tabular text-red-600 mt-1">
            {summary.cancelledCount}
          </p>
        </Card>
      </div>

      <Card>
        <h2 className="text-sm font-semibold mb-3">Por forma de pagamento</h2>
        <div className="divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
          {summary.byPayment.map(([method, stats]) => (
            <div key={method} className="py-2.5 flex justify-between">
              <span className="capitalize">{method.replace(/_/g, ' ')}</span>
              <span className="font-mono-tabular">
                {stats.count} pedidos · {formatCurrency(stats.total)}
              </span>
            </div>
          ))}
          {summary.byPayment.length === 0 && (
            <p className="text-xs text-zinc-500 py-3">Sem dados de pagamento ainda.</p>
          )}
        </div>
      </Card>
    </div>
  );
}
