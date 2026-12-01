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
  Ban,
  CalendarCheck2,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Download,
  Receipt,
} from 'lucide-react';
import { ordersService } from '../../services/orders/ordersService';
import { ORDER_STATUS_LABELS } from '../../utils/pricing';
import {
  createEmptyMonthlySummary,
  formatMonthKeyLabel,
  toMonthKey,
} from '../../utils/orderRetention';
import { downloadCsv, formatCurrency, formatDateTime } from '../../utils/formatters';
import type { MonthlyRevenueSummary, Order } from '../../types/domain';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { EmptyState, Skeleton, Tabs } from '../../components/ui/Feedback';

export function AdminReportsPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [monthlySummaries, setMonthlySummaries] = useState<MonthlyRevenueSummary[]>([]);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => toMonthKey());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubOrders = ordersService.subscribeAdminOrders(setOrders, 200);
    const unsubMonths = ordersService.subscribeMonthlySummaries((list) => {
      setMonthlySummaries(list);
      setLoading(false);
    });
    return () => {
      unsubOrders();
      unsubMonths();
    };
  }, []);

  const availableMonths = useMemo(() => {
    const keys = new Set<string>([toMonthKey()]);
    monthlySummaries.forEach((m) => keys.add(m.monthKey));
    return Array.from(keys).sort((a, b) => b.localeCompare(a));
  }, [monthlySummaries]);

  const activeSummary = useMemo(() => {
    return (
      monthlySummaries.find((m) => m.monthKey === selectedMonth) ??
      createEmptyMonthlySummary(selectedMonth)
    );
  }, [monthlySummaries, selectedMonth]);

  const handleExportMonthlyCsv = () => {
    const rows = monthlySummaries.length > 0 ? monthlySummaries : [activeSummary];
    downloadCsv(
      `lucro-mensal-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Mes',
        'Receita_Total',
        'Subtotal',
        'Descontos',
        'Taxas_Entrega',
        'Entregues',
        'Cancelados_Recusados',
        'Pix',
        'Cartao',
        'Dinheiro',
      ],
      rows.map((m) => [
        m.monthKey,
        m.totalRevenue.toFixed(2),
        m.subtotalRevenue.toFixed(2),
        m.totalDiscount.toFixed(2),
        m.totalDeliveryFees.toFixed(2),
        String(m.deliveredCount),
        String(m.cancelledCount),
        m.pixRevenue.toFixed(2),
        m.cardRevenue.toFixed(2),
        m.cashRevenue.toFixed(2),
      ])
    );
  };

  const handleExportRecentOrdersCsv = () => {
    downloadCsv(
      `pedidos-ultimos-7-dias-${new Date().toISOString().slice(0, 10)}.csv`,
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

  const paymentRows = [
    { label: 'Pix', count: activeSummary.pixCount, total: activeSummary.pixRevenue },
    {
      label: 'Cartão na entrega',
      count: activeSummary.cardCount,
      total: activeSummary.cardRevenue,
    },
    { label: 'Dinheiro', count: activeSummary.cashCount, total: activeSummary.cashRevenue },
  ];

  const hasPaymentChartData = paymentRows.some((r) => r.total > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
            Relatórios e Lucro Mensal
          </h1>
          <p className="text-sm text-[#78716C] dark:text-stone-400">
            Os totais mensais ficam salvos permanentemente, mesmo após os pedidos finalizados serem removidos após 7 dias.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExportMonthlyCsv}>
            <Download className="w-4 h-4" />
            Exportar lucro mensal
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportRecentOrdersCsv}
            disabled={orders.length === 0}
          >
            <Download className="w-4 h-4" />
            Exportar pedidos recentes
          </Button>
        </div>
      </div>

      {/* Seletor de mês */}
      <Tabs
        items={availableMonths.map((monthKey) => ({
          id: monthKey,
          label: formatMonthKeyLabel(monthKey),
        }))}
        activeId={selectedMonth}
        onChange={setSelectedMonth}
      />

      {/* Resumo Financeiro */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Skeleton key={idx} className="h-28" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card padding="sm" className="flex flex-col justify-between gap-3 h-full">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#78716C] dark:text-stone-400">
                Lucro / Receita do mês
              </span>
              <DollarSign className="w-4 h-4 text-[#15803D]" />
            </div>
            <div className="space-y-1">
              <p className="text-2xl font-bold font-mono-tabular text-[#15803D] dark:text-emerald-400">
                {formatCurrency(activeSummary.totalRevenue)}
              </p>
              <p className="text-xs text-[#78716C] dark:text-stone-400">
                {formatMonthKeyLabel(activeSummary.monthKey)}
              </p>
            </div>
          </Card>

          <Card padding="sm" className="flex flex-col justify-between gap-3 h-full">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#78716C] dark:text-stone-400">
                Pedidos entregues
              </span>
              <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
            </div>
            <div className="space-y-1">
              <p className="text-2xl font-bold font-mono-tabular text-[#292524] dark:text-stone-100">
                {activeSummary.deliveredCount}
              </p>
              <p className="text-xs text-[#78716C] dark:text-stone-400 font-mono-tabular">
                Subtotal itens: {formatCurrency(activeSummary.subtotalRevenue)}
              </p>
            </div>
          </Card>

          <Card padding="sm" className="flex flex-col justify-between gap-3 h-full">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#78716C] dark:text-stone-400">
                Taxas e descontos
              </span>
              <Receipt className="w-4 h-4 text-[#F97316]" />
            </div>
            <div className="space-y-1">
              <p className="text-2xl font-bold font-mono-tabular text-[#292524] dark:text-stone-100">
                +{formatCurrency(activeSummary.totalDeliveryFees)}
              </p>
              <p className="text-xs text-[#78716C] dark:text-stone-400 font-mono-tabular">
                Descontos: -{formatCurrency(activeSummary.totalDiscount)}
              </p>
            </div>
          </Card>

          <Card padding="sm" className="flex flex-col justify-between gap-3 h-full">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#78716C] dark:text-stone-400">
                Cancelados / Recusados
              </span>
              <Ban className="w-4 h-4 text-[#DC2626]" />
            </div>
            <div className="space-y-1">
              <p className="text-2xl font-bold font-mono-tabular text-[#DC2626] dark:text-red-400">
                {activeSummary.cancelledCount}
              </p>
              <p className="text-xs text-[#78716C] dark:text-stone-400">Não somados na receita</p>
            </div>
          </Card>
        </div>
      )}

      {/* Breakdown por pagamento + Histórico preservado */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
                Por forma de pagamento
              </h2>
              <p className="text-xs text-[#78716C] dark:text-stone-400">
                {formatMonthKeyLabel(activeSummary.monthKey)}
              </p>
            </div>
            <CreditCard className="w-4 h-4 text-[#78716C]" />
          </div>

          {hasPaymentChartData && (
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={paymentRows} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#78716C' }}
                    axisLine={{ stroke: '#E7E5E4' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#78716C' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `R$ ${v}`}
                    width={58}
                  />
                  <Tooltip
                    formatter={(val) => [formatCurrency(Number(val ?? 0)), 'Receita']}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E7E5E4',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="total" fill="#F97316" radius={[6, 6, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800 text-sm">
            {paymentRows.map((row) => (
              <div key={row.label} className="py-2.5 flex items-center justify-between gap-3">
                <span className="font-medium text-[#292524] dark:text-stone-200">{row.label}</span>
                <div className="text-right font-mono-tabular">
                  <span className="font-semibold text-[#292524] dark:text-stone-100">
                    {formatCurrency(row.total)}
                  </span>
                  <span className="text-xs text-[#78716C] ml-2">
                    ({row.count} {row.count === 1 ? 'pedido' : 'pedidos'})
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card padding="none" className="lg:col-span-7 overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E7E5E4] dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarCheck2 className="w-4 h-4 text-[#15803D]" />
              <h2 className="text-base font-semibold text-[#292524] dark:text-stone-100">
                Histórico de meses salvos
              </h2>
            </div>
            <span className="text-xs text-[#78716C] dark:text-stone-400">
              Registros preservados permanentemente
            </span>
          </div>

          {monthlySummaries.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="Nenhum mês consolidado ainda"
                description="Assim que pedidos forem concluídos, os totais mensais ficarão salvos aqui."
              />
            </div>
          ) : (
            <>
              {/* Tabela Desktop */}
              <div className="hidden md:block">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#E7E5E4] dark:border-stone-800 bg-[#F3F4F6]/60 dark:bg-stone-950/60 text-xs text-[#78716C]">
                      <th className="py-3 px-5 font-medium">Mês</th>
                      <th className="py-3 px-4 font-medium text-right">Entregues</th>
                      <th className="py-3 px-4 font-medium text-right">Cancelados</th>
                      <th className="py-3 px-4 font-medium text-right">Taxas</th>
                      <th className="py-3 px-5 font-medium text-right">Receita líquida</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
                    {monthlySummaries.map((m) => (
                      <tr
                        key={m.monthKey}
                        onClick={() => setSelectedMonth(m.monthKey)}
                        className="hover:bg-[#F7F8FA] dark:hover:bg-stone-800/40 cursor-pointer"
                      >
                        <td className="py-3 px-5 font-medium text-[#292524] dark:text-stone-100">
                          {formatMonthKeyLabel(m.monthKey)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular">{m.deliveredCount}</td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-[#78716C]">
                          {m.cancelledCount}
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

              {/* Lista Mobile */}
              <div className="md:hidden divide-y divide-[#E7E5E4] dark:divide-stone-800">
                {monthlySummaries.map((m) => (
                  <button
                    key={m.monthKey}
                    type="button"
                    onClick={() => setSelectedMonth(m.monthKey)}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F7F8FA] dark:hover:bg-stone-800/40"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#292524] dark:text-stone-100">
                        {formatMonthKeyLabel(m.monthKey)}
                      </p>
                      <p className="text-xs text-[#78716C] font-mono-tabular">
                        {m.deliveredCount} entregues · {m.cancelledCount} cancelados
                      </p>
                    </div>
                    <span className="font-mono-tabular font-semibold text-[#15803D] dark:text-emerald-400">
                      {formatCurrency(m.totalRevenue)}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
