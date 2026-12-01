import { useEffect, useMemo, useState } from 'react';
import { Search, UserRound } from 'lucide-react';
import { ordersService } from '../../services/orders/ordersService';
import { ORDER_STATUS_LABELS } from '../../utils/pricing';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import type { Order } from '../../types/domain';
import { Card, Badge } from '../../components/ui/Card';
import { Modal } from '../../components/ui/Modal';
import { EmptyState, Skeleton } from '../../components/ui/Feedback';

interface CustomerSummary {
  key: string;
  name: string;
  phone: string;
  neighborhood?: string;
  ordersCount: number;
  totalSpent: number;
  recentOrders: Order[];
}

export function AdminCustomersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerSummary | null>(null);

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
          recentOrders: [order],
        });
      } else {
        existing.ordersCount += 1;
        existing.totalSpent += order.total;
        if (!existing.neighborhood && order.address?.neighborhood) {
          existing.neighborhood = order.address.neighborhood;
        }
        existing.recentOrders.push(order);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalSpent - a.totalSpent);
  }, [orders]);

  const filteredCustomers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => {
      const hay = `${c.name} ${c.phone} ${c.neighborhood ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [customers, searchTerm]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
            Clientes
          </h1>
          <p className="text-sm text-[#78716C] dark:text-stone-400">
            Contatos, bairros atendidos, frequência de pedidos e total gasto na loja.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar cliente, telefone ou bairro..."
            aria-label="Buscar cliente"
            className="w-full min-h-10 pl-10 pr-3.5 py-2 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-[#292524] dark:text-stone-100 placeholder:text-[#78716C]/70 focus:outline-none focus:ring-2 focus:ring-[#F97316]/25 focus:border-[#F97316]"
          />
        </div>
      </div>

      {loading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 5 }).map((_, idx) => (
            <Skeleton key={idx} className="h-14" />
          ))}
        </div>
      ) : filteredCustomers.length === 0 ? (
        <EmptyState
          icon={<UserRound className="w-5 h-5" />}
          title="Nenhum cliente encontrado"
          description="Os clientes aparecerão aqui automaticamente assim que realizarem pedidos válidos na loja."
        />
      ) : (
        <>
          {/* Tabela Desktop */}
          <Card padding="none" className="hidden md:block overflow-hidden">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E7E5E4] dark:border-stone-800 bg-[#F3F4F6]/70 dark:bg-stone-950/60 text-xs text-[#78716C]">
                  <th className="py-3 px-4 font-medium">Nome</th>
                  <th className="py-3 px-4 font-medium">Contato</th>
                  <th className="py-3 px-4 font-medium">Bairro</th>
                  <th className="py-3 px-4 font-medium text-right">Pedidos</th>
                  <th className="py-3 px-4 font-medium text-right">Total gasto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
                {filteredCustomers.map((c) => (
                  <tr
                    key={c.key}
                    onClick={() => setSelectedCustomer(c)}
                    className="hover:bg-[#F7F8FA] dark:hover:bg-stone-800/40 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-4 font-medium text-[#292524] dark:text-stone-100">
                      {c.name}
                    </td>
                    <td className="py-3.5 px-4 font-mono-tabular text-xs text-[#78716C] dark:text-stone-300">
                      {c.phone}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#78716C] dark:text-stone-400">
                      {c.neighborhood ?? 'Retirada no balcão'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular">
                      {c.ordersCount}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-[#292524] dark:text-stone-100">
                      {formatCurrency(c.totalSpent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Lista Mobile agrupada */}
          <Card
            padding="none"
            className="md:hidden divide-y divide-[#E7E5E4] dark:divide-stone-800 overflow-hidden"
          >
            {filteredCustomers.map((c) => (
              <div
                key={c.key}
                onClick={() => setSelectedCustomer(c)}
                className="p-4 space-y-1.5 cursor-pointer hover:bg-[#F7F8FA] dark:hover:bg-stone-800/40 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm text-[#292524] dark:text-stone-100">
                      {c.name}
                    </p>
                    <p className="text-xs font-mono-tabular text-[#78716C]">{c.phone}</p>
                  </div>
                  <strong className="font-mono-tabular text-sm font-bold text-[#292524] dark:text-stone-100">
                    {formatCurrency(c.totalSpent)}
                  </strong>
                </div>
                <div className="flex items-center justify-between text-xs text-[#78716C]">
                  <span>{c.neighborhood ?? 'Retirada no balcão'}</span>
                  <span className="font-mono-tabular">
                    {c.ordersCount} {c.ordersCount === 1 ? 'pedido' : 'pedidos'}
                  </span>
                </div>
              </div>
            ))}
          </Card>
        </>
      )}

      {/* Detalhes do cliente selecionado */}
      <Modal
        open={Boolean(selectedCustomer)}
        onClose={() => setSelectedCustomer(null)}
        title={selectedCustomer?.name ?? 'Cliente'}
        subtitle={selectedCustomer?.phone}
        maxWidthClass="max-w-lg"
      >
        {selectedCustomer && (
          <div className="p-6 space-y-5">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg border border-[#E7E5E4] dark:border-stone-800 p-3">
                <span className="text-[11px] text-[#78716C] block">Pedidos</span>
                <strong className="text-lg font-mono-tabular text-[#292524] dark:text-stone-100">
                  {selectedCustomer.ordersCount}
                </strong>
              </div>
              <div className="rounded-lg border border-[#E7E5E4] dark:border-stone-800 p-3">
                <span className="text-[11px] text-[#78716C] block">Total gasto</span>
                <strong className="text-lg font-mono-tabular text-[#15803D]">
                  {formatCurrency(selectedCustomer.totalSpent)}
                </strong>
              </div>
              <div className="rounded-lg border border-[#E7E5E4] dark:border-stone-800 p-3">
                <span className="text-[11px] text-[#78716C] block">Região</span>
                <strong className="text-xs font-semibold text-[#292524] dark:text-stone-100 truncate block mt-1">
                  {selectedCustomer.neighborhood ?? 'Retirada'}
                </strong>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#78716C]">Pedidos recentes</p>
              <div className="rounded-xl border border-[#E7E5E4] dark:border-stone-800 divide-y divide-[#E7E5E4] dark:divide-stone-800 max-h-60 overflow-y-auto">
                {selectedCustomer.recentOrders.slice(0, 10).map((ord) => (
                  <div key={ord.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-mono-tabular font-semibold text-[#292524] dark:text-stone-100">
                        {ord.trackingCode}
                      </p>
                      <p className="text-[#78716C]">{formatDateTime(ord.createdAt)}</p>
                    </div>
                    <div className="text-right space-y-1">
                      <p className="font-mono-tabular font-semibold">
                        {formatCurrency(ord.total)}
                      </p>
                      <Badge tone="neutral">{ORDER_STATUS_LABELS[ord.status]}</Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
