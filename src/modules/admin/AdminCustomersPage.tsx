import { useEffect, useMemo, useState } from 'react';
import { ordersService } from '../../services/orders/ordersService';
import { formatCurrency } from '../../utils/formatters';
import type { Order } from '../../types/domain';
import { Card } from '../../components/ui/Card';
import { EmptyState, LoadingState } from '../../components/ui/Feedback';

interface CustomerSummary {
  key: string;
  name: string;
  phone: string;
  neighborhood?: string;
  ordersCount: number;
  totalSpent: number;
}

export function AdminCustomersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = ordersService.subscribeAdminOrders((list) => {
      setOrders(list);
      setLoading(false);
    }, 150);
    return () => unsub();
  }, []);

  const customers = useMemo<CustomerSummary[]>(() => {
    const map = new Map<string, CustomerSummary>();
    for (const order of orders) {
      if (order.status === 'cancelled' || order.status === 'refused') continue;
      const phoneKey = order.customerPhone.replace(/\D/g, '') || order.userId;
      const existing = map.get(phoneKey);
      if (!existing) {
        map.set(phoneKey, {
          key: phoneKey,
          name: order.customerName,
          phone: order.customerPhone,
          neighborhood: order.address?.neighborhood,
          ordersCount: 1,
          totalSpent: order.total,
        });
      } else {
        existing.ordersCount += 1;
        existing.totalSpent += order.total;
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalSpent - a.totalSpent);
  }, [orders]);

  if (loading) return <LoadingState message="Carregando clientes..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Clientes</h1>
        <p className="text-sm text-zinc-500">
          Histórico de contatos, bairros atendidos e volume de pedidos realizados na loja.
        </p>
      </div>

      {customers.length === 0 ? (
        <EmptyState
          title="Nenhum cliente registrado ainda"
          description="Os clientes aparecerão aqui automaticamente assim que realizarem pedidos na loja."
        />
      ) : (
        <Card padding="none" className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500">
                <th className="py-3 px-4 font-medium">Cliente</th>
                <th className="py-3 px-4 font-medium">Contato</th>
                <th className="py-3 px-4 font-medium text-right">Pedidos</th>
                <th className="py-3 px-4 font-medium text-right">Total gasto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {customers.map((c) => (
                <tr key={c.key}>
                  <td className="py-3 px-4">
                    <p className="font-medium">{c.name}</p>
                    <p className="text-xs text-zinc-500">{c.neighborhood ?? 'Retirada no balcão'}</p>
                  </td>
                  <td className="py-3 px-4 text-xs font-mono-tabular text-zinc-600 dark:text-zinc-400">
                    {c.phone}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-tabular">
                    {c.ordersCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-tabular font-semibold">
                    {formatCurrency(c.totalSpent)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
