import { useEffect, useMemo, useState } from 'react';
import { CalendarCheck2, Download, Printer, Sparkles, TrendingUp } from 'lucide-react';
import { useStore } from '../../app/providers/StoreProvider';
import { ordersService } from '../../services/orders/ordersService';
import { cashRegisterService } from '../../services/cashRegister/cashRegisterService';
import { computeOrderStockRequirements, inventoryService } from '../../services/inventory/inventoryService';
import { ORDER_STATUS_LABELS } from '../../utils/pricing';
import {
  createEmptyMonthlySummary,
  formatMonthKeyLabel,
  toMonthKey,
} from '../../utils/orderRetention';
import { downloadCsv, formatCurrency, formatDateTime, paymentMethodLabel } from '../../utils/formatters';
import type {
  CashMovement,
  Ingredient,
  MonthlyRevenueSummary,
  Order,
  ProductRecipe,
} from '../../types/domain';
import { Badge, Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { EmptyState, Skeleton, Tabs } from '../../components/ui/Feedback';

type ReportPreset = 'today' | 'yesterday' | '7d' | '30d' | 'this_month' | 'last_month' | 'custom';

function computeRange(preset: ReportPreset, customStart: string, customEnd: string): { startMs: number; endMs: number } {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (preset === 'today') {
    return { startMs: startOfToday.getTime(), endMs: endOfToday.getTime() };
  }
  if (preset === 'yesterday') {
    const s = new Date(startOfToday);
    s.setDate(s.getDate() - 1);
    const e = new Date(endOfToday);
    e.setDate(e.getDate() - 1);
    return { startMs: s.getTime(), endMs: e.getTime() };
  }
  if (preset === '7d') {
    const s = new Date(startOfToday);
    s.setDate(s.getDate() - 6);
    return { startMs: s.getTime(), endMs: endOfToday.getTime() };
  }
  if (preset === '30d') {
    const s = new Date(startOfToday);
    s.setDate(s.getDate() - 29);
    return { startMs: s.getTime(), endMs: endOfToday.getTime() };
  }
  if (preset === 'this_month') {
    const s = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    return { startMs: s.getTime(), endMs: endOfToday.getTime() };
  }
  if (preset === 'last_month') {
    const s = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    const e = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    return { startMs: s.getTime(), endMs: e.getTime() };
  }

  const cs = customStart ? new Date(`${customStart}T00:00:00`).getTime() : startOfToday.getTime();
  const ce = customEnd ? new Date(`${customEnd}T23:59:59`).getTime() : endOfToday.getTime();
  return {
    startMs: Number.isNaN(cs) ? startOfToday.getTime() : cs,
    endMs: Number.isNaN(ce) ? endOfToday.getTime() : ce,
  };
}

export function AdminReportsPage() {
  const { isModuleActive, products } = useStore();
  const [orders, setOrders] = useState<Order[]>([]);
  const [cashMovements, setCashMovements] = useState<CashMovement[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [recipes, setRecipes] = useState<ProductRecipe[]>([]);
  const [monthlySummaries, setMonthlySummaries] = useState<MonthlyRevenueSummary[]>([]);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => toMonthKey());
  const [preset, setPreset] = useState<ReportPreset>('7d');
  const [customStart, setCustomStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);

  const cashEnabled = isModuleActive('cashRegister');
  const inventoryEnabled = isModuleActive('inventory');

  useEffect(() => {
    const unsubOrders = ordersService.subscribeAdminOrders(setOrders, 250);
    const unsubMonths = ordersService.subscribeMonthlySummaries((list) => {
      setMonthlySummaries(list);
      setLoading(false);
    });
    const unsubCash = cashEnabled ? cashRegisterService.subscribeAllMovements(setCashMovements) : () => {};
    const unsubIng = inventoryEnabled ? inventoryService.subscribeIngredients(setIngredients) : () => {};
    const unsubRec = inventoryEnabled ? inventoryService.subscribeRecipes(setRecipes) : () => {};
    return () => {
      unsubOrders();
      unsubMonths();
      unsubCash();
      unsubIng();
      unsubRec();
    };
  }, [cashEnabled, inventoryEnabled]);

  const { startMs, endMs } = useMemo(
    () => computeRange(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const periodAnalytics = useMemo(() => {
    const inPeriod = orders.filter((o) => {
      const t = new Date(o.createdAt).getTime();
      return !Number.isNaN(t) && t >= startMs && t <= endMs;
    });

    const validOrders = inPeriod.filter((o) => !['cancelled', 'refused'].includes(o.status));
    const cancelledOrders = inPeriod.filter((o) => ['cancelled', 'refused'].includes(o.status));

    const grossRevenue = validOrders.reduce((acc, o) => acc + o.total, 0);
    const avgTicket = validOrders.length > 0 ? grossRevenue / validOrders.length : 0;

    // Ranking de produtos + combos/promoções
    const itemStats = new Map<string, { name: string; qty: number; revenue: number }>();
    let comboOrdersCount = 0;
    let promoDiscountsTotal = 0;

    const customerCounts = new Map<string, number>();
    const paymentBreakdown = {
      pix: { count: 0, total: 0 },
      card_on_delivery: { count: 0, total: 0 },
      cash: { count: 0, total: 0 },
    };

    const productsByName = new Map(products.map((p) => [p.name.trim().toLowerCase(), p]));
    const ingredientsById = new Map(ingredients.map((i) => [i.id, i]));
    let estimatedIngredientCost = 0;

    for (const o of validOrders) {
      if ((o.appliedComboIds?.length ?? 0) > 0 || (o.comboDiscount ?? 0) > 0) comboOrdersCount += 1;
      promoDiscountsTotal += Number(o.discount ?? 0);
      customerCounts.set(o.customerPhone, (customerCounts.get(o.customerPhone) ?? 0) + 1);

      paymentBreakdown[o.paymentMethod].count += 1;
      paymentBreakdown[o.paymentMethod].total += o.total;

      for (const it of o.items) {
        const cur = itemStats.get(it.productName) ?? { name: it.productName, qty: 0, revenue: 0 };
        cur.qty += it.quantity;
        cur.revenue += it.lineTotal;
        itemStats.set(it.productName, cur);
      }

      if (recipes.length > 0) {
        const reqs = computeOrderStockRequirements(o, recipes, productsByName);
        for (const [ingId, qtyNeeded] of reqs.entries()) {
          const ing = ingredientsById.get(ingId);
          if (ing) {
            estimatedIngredientCost += qtyNeeded * ing.unitCost;
          }
        }
      }
    }

    const sortedItems = Array.from(itemStats.values()).sort((a, b) => b.qty - a.qty);
    const topItems = sortedItems.slice(0, 5);
    const bottomItems = [...sortedItems].reverse().slice(0, 5);
    const repeatCustomers = Array.from(customerCounts.values()).filter((cnt) => cnt > 1).length;

    const cashExpenses = cashMovements
      .filter((m) => {
        const t = new Date(m.createdAt).getTime();
        return (
          !Number.isNaN(t) &&
          t >= startMs &&
          t <= endMs &&
          (m.type === 'exit' || m.type === 'refund' || m.type === 'withdrawal')
        );
      })
      .reduce((acc, m) => acc + m.amount, 0);

    const estimatedProfit = grossRevenue - cashExpenses - estimatedIngredientCost;

    // Insights baseados exclusivamente nos dados reais observados
    const insights: string[] = [];
    if (validOrders.length > 0) {
      insights.push(
        `Ticket médio no período foi de ${formatCurrency(avgTicket)} em ${validOrders.length} pedido(s) válido(s).`
      );
    }
    if (topItems[0]) {
      insights.push(
        `Item líder de vendas: ${topItems[0].name} (${topItems[0].qty} unidade(s), ${formatCurrency(topItems[0].revenue)}).`
      );
    }
    if (cancelledOrders.length > 0 && inPeriod.length > 0) {
      const rate = ((cancelledOrders.length / inPeriod.length) * 100).toFixed(1);
      insights.push(
        `Taxa de cancelamento/recusa no período: ${rate}% (${cancelledOrders.length} pedido(s)).`
      );
    }
    if (repeatCustomers > 0) {
      insights.push(
        `${repeatCustomers} cliente(s) recorrente(s) realizaram mais de 1 pedido no período.`
      );
    }
    if (insights.length === 0) {
      insights.push('Ainda não há pedidos no intervalo selecionado para gerar recomendações.');
    }

    return {
      totalOrders: validOrders.length,
      cancelledCount: cancelledOrders.length,
      grossRevenue,
      avgTicket,
      comboOrdersCount,
      promoDiscountsTotal,
      repeatCustomers,
      topItems,
      bottomItems,
      paymentBreakdown,
      cashExpenses,
      estimatedIngredientCost,
      estimatedProfit,
      insights,
      inPeriod,
    };
  }, [orders, cashMovements, ingredients, recipes, products, startMs, endMs]);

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

  const handleExportPeriodCsv = () => {
    downloadCsv(
      `relatorio-pedidos-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Codigo', 'Data', 'Cliente', 'Modalidade', 'Pagamento', 'Status_Pgto', 'Status', 'Total'],
      periodAnalytics.inPeriod.map((o) => [
        o.trackingCode,
        formatDateTime(o.createdAt),
        o.customerName,
        o.deliveryMode,
        paymentMethodLabel(o.paymentMethod),
        o.paymentStatus === 'paid' ? 'Pago' : 'Pendente',
        ORDER_STATUS_LABELS[o.status],
        o.total.toFixed(2),
      ])
    );
  };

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

  const paymentRows = [
    { label: 'Pix', count: activeSummary.pixCount, total: activeSummary.pixRevenue },
    {
      label: 'Cartão na entrega',
      count: activeSummary.cardCount,
      total: activeSummary.cardRevenue,
    },
    { label: 'Dinheiro', count: activeSummary.cashCount, total: activeSummary.cashRevenue },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
            Relatórios Inteligentes
          </h1>
          <p className="text-sm text-[#78716C] dark:text-stone-400">
            Faturamento, produtos líderes, custos estimados de insumos, caixa e histórico mensal permanente.
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="w-4 h-4" />
            Imprimir / PDF
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportPeriodCsv}>
            <Download className="w-4 h-4" />
            Exportar período (CSV)
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportMonthlyCsv}>
            <Download className="w-4 h-4" />
            Resumo mensal (CSV)
          </Button>
        </div>
      </div>

      {/* Filtros de período */}
      <Card padding="sm" className="no-print space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['today', 'Hoje'],
              ['yesterday', 'Ontem'],
              ['7d', 'Últimos 7 dias'],
              ['30d', 'Últimos 30 dias'],
              ['this_month', 'Este mês'],
              ['last_month', 'Mês passado'],
              ['custom', 'Personalizado'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setPreset(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                preset === id
                  ? 'border-[#F97316] bg-orange-50 text-[#EA580C]'
                  : 'border-[#E7E5E4] text-[#78716C] hover:bg-[#F7F8FA] dark:border-stone-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-2">
              <span>De:</span>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-lg border border-[#E7E5E4] px-2.5 py-1"
              />
            </label>
            <label className="flex items-center gap-2">
              <span>Até:</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-lg border border-[#E7E5E4] px-2.5 py-1"
              />
            </label>
          </div>
        )}
      </Card>

      {/* Indicadores do período */}
      <Card padding="none" className="overflow-hidden">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E7E5E4] dark:divide-stone-800">
          <div className="p-5 space-y-1">
            <span className="text-xs font-medium text-[#78716C]">Receita do período</span>
            <p className="text-2xl font-bold font-mono-tabular text-[#15803D]">
              {formatCurrency(periodAnalytics.grossRevenue)}
            </p>
            <p className="text-xs text-[#78716C] font-mono-tabular">
              Ticket médio: {formatCurrency(periodAnalytics.avgTicket)}
            </p>
          </div>

          <div className="p-5 space-y-1">
            <span className="text-xs font-medium text-[#78716C]">Pedidos e recorrência</span>
            <p className="text-2xl font-bold font-mono-tabular">
              {periodAnalytics.totalOrders}
            </p>
            <p className="text-xs text-[#78716C]">
              {periodAnalytics.repeatCustomers} cliente(s) recorrente(s) · {periodAnalytics.cancelledCount} cancelado(s)
            </p>
          </div>

          <div className="p-5 space-y-1">
            <span className="text-xs font-medium text-[#78716C]">Combos e promoções</span>
            <p className="text-2xl font-bold font-mono-tabular">
              {periodAnalytics.comboOrdersCount}
            </p>
            <p className="text-xs text-[#78716C] font-mono-tabular">
              Descontos concedidos: -{formatCurrency(periodAnalytics.promoDiscountsTotal)}
            </p>
          </div>

          <div className="p-5 space-y-1">
            <span className="text-xs font-medium text-[#78716C]">Lucro estimado líquido</span>
            <p
              className={`text-2xl font-bold font-mono-tabular ${
                periodAnalytics.estimatedProfit >= 0 ? 'text-[#15803D]' : 'text-[#DC2626]'
              }`}
            >
              {formatCurrency(periodAnalytics.estimatedProfit)}
            </p>
            <p className="text-xs text-[#78716C] font-mono-tabular">
              Insumos: -{formatCurrency(periodAnalytics.estimatedIngredientCost)} · Caixa: -{formatCurrency(periodAnalytics.cashExpenses)}
            </p>
          </div>
        </div>
      </Card>

      {/* Insights objetivos + Produtos mais e menos vendidos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-5 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#F97316]" />
            <h2 className="text-sm font-bold">Leituras operacionais do período</h2>
          </div>
          <ul className="space-y-2 text-xs text-[#292524] dark:text-stone-200 leading-relaxed">
            {periodAnalytics.insights.map((line, i) => (
              <li key={i} className="flex items-start gap-2">
                <TrendingUp className="w-3.5 h-3.5 text-[#F97316] shrink-0 mt-0.5" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card padding="none" className="lg:col-span-7 overflow-hidden">
          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#E7E5E4] dark:divide-stone-800">
            <div className="p-4 space-y-2.5">
              <p className="text-xs font-bold text-[#15803D]">Mais vendidos</p>
              {periodAnalytics.topItems.length === 0 ? (
                <p className="text-xs text-[#78716C]">Sem vendas no período.</p>
              ) : (
                periodAnalytics.topItems.map((it) => (
                  <div key={it.name} className="flex justify-between text-xs">
                    <span className="truncate font-medium">{it.name}</span>
                    <span className="font-mono-tabular shrink-0 ml-2">
                      {it.qty}× ({formatCurrency(it.revenue)})
                    </span>
                  </div>
                ))
              )}
            </div>
            <div className="p-4 space-y-2.5">
              <p className="text-xs font-bold text-[#78716C]">Menor saída no período</p>
              {periodAnalytics.bottomItems.length === 0 ? (
                <p className="text-xs text-[#78716C]">Sem dados suficientes.</p>
              ) : (
                periodAnalytics.bottomItems.map((it) => (
                  <div key={it.name} className="flex justify-between text-xs">
                    <span className="truncate font-medium">{it.name}</span>
                    <span className="font-mono-tabular shrink-0 ml-2">
                      {it.qty}× ({formatCurrency(it.revenue)})
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </Card>
      </div>

      {/* Histórico mensal consolidado permanente (retenção 7 dias) */}
      <div className="space-y-4 pt-2 border-t border-[#E7E5E4] dark:border-stone-800">
        <Tabs
          items={availableMonths.map((monthKey) => ({
            id: monthKey,
            label: formatMonthKeyLabel(monthKey),
          }))}
          activeId={selectedMonth}
          onChange={setSelectedMonth}
        />

        {loading ? (
          <Skeleton className="h-28" />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card padding="none" className="lg:col-span-5 overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E7E5E4] dark:border-stone-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold">
                  Consolidado · {formatMonthKeyLabel(activeSummary.monthKey)}
                </h2>
                <Badge tone="success">{formatCurrency(activeSummary.totalRevenue)}</Badge>
              </div>

              <div className="divide-y divide-[#E7E5E4] dark:divide-stone-800 text-sm">
                {paymentRows.map((row) => (
                  <div key={row.label} className="px-5 py-3 flex items-center justify-between gap-3">
                    <span className="font-medium">{row.label}</span>
                    <div className="text-right font-mono-tabular">
                      <span className="font-semibold">{formatCurrency(row.total)}</span>
                      <span className="text-xs text-[#78716C] ml-2">({row.count})</span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card padding="none" className="lg:col-span-7 overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E7E5E4] dark:border-stone-800 flex items-center gap-2">
                <CalendarCheck2 className="w-4 h-4 text-[#15803D]" />
                <h2 className="text-sm font-semibold">Histórico de meses salvos</h2>
              </div>

              {monthlySummaries.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="Nenhum mês consolidado ainda"
                    description="Assim que pedidos forem concluídos, os totais mensais ficarão salvos aqui."
                  />
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#E7E5E4] dark:border-stone-800 bg-[#F7F8FA] dark:bg-stone-950/60 text-xs text-[#78716C]">
                      <th className="py-3 px-5 font-medium">Mês</th>
                      <th className="py-3 px-4 font-medium text-right">Entregues</th>
                      <th className="py-3 px-4 font-medium text-right">Cancelados</th>
                      <th className="py-3 px-5 font-medium text-right">Receita</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E5E4] dark:divide-stone-800">
                    {monthlySummaries.map((m) => (
                      <tr
                        key={m.monthKey}
                        onClick={() => setSelectedMonth(m.monthKey)}
                        className="hover:bg-[#F7F8FA] dark:hover:bg-stone-800/40 cursor-pointer"
                      >
                        <td className="py-3 px-5 font-medium">{formatMonthKeyLabel(m.monthKey)}</td>
                        <td className="py-3 px-4 text-right font-mono-tabular">{m.deliveredCount}</td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-[#78716C]">
                          {m.cancelledCount}
                        </td>
                        <td className="py-3 px-5 text-right font-mono-tabular font-semibold text-[#15803D]">
                          {formatCurrency(m.totalRevenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
