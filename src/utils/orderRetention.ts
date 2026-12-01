import type { MonthlyRevenueSummary, Order, OrderStatus } from '../types/domain';

export const FINISHED_ORDER_RETENTION_DAYS = 7;
export const FINISHED_ORDER_RETENTION_MS = FINISHED_ORDER_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export const ACTIVE_ORDER_STATUSES: OrderStatus[] = [
  'received',
  'accepted',
  'preparing',
  'ready',
  'out_for_delivery',
];

export const FINISHED_ORDER_STATUSES: OrderStatus[] = [
  'delivered',
  'refused',
  'cancelled',
];

export function isOrderFinished(status: OrderStatus): boolean {
  return FINISHED_ORDER_STATUSES.includes(status);
}

export function getOrderFinishedAtMs(
  order: Pick<Order, 'status' | 'statusHistory' | 'updatedAt' | 'createdAt'>
): number {
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  for (let i = history.length - 1; i >= 0; i--) {
    const entry = history[i];
    if (isOrderFinished(entry.status)) {
      const parsed = new Date(entry.changedAt).getTime();
      if (!Number.isNaN(parsed)) return parsed;
    }
  }
  const updated = new Date(order.updatedAt || order.createdAt).getTime();
  return Number.isNaN(updated) ? Date.now() : updated;
}

export function isFinishedOrderExpired(
  order: Pick<Order, 'status' | 'statusHistory' | 'updatedAt' | 'createdAt'>,
  nowMs = Date.now()
): boolean {
  if (!isOrderFinished(order.status)) return false;
  const finishedAt = getOrderFinishedAtMs(order);
  return nowMs - finishedAt >= FINISHED_ORDER_RETENTION_MS;
}

export function getRemainingRetentionDays(
  order: Pick<Order, 'status' | 'statusHistory' | 'updatedAt' | 'createdAt'>,
  nowMs = Date.now()
): number {
  const expiresAt = getOrderFinishedAtMs(order) + FINISHED_ORDER_RETENTION_MS;
  const remainingMs = Math.max(0, expiresAt - nowMs);
  return Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
}

export function toMonthKey(dateInput: string | Date = new Date()): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(safeDate);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    if (year && month) return `${year}-${month}`;
  } catch {
    // fallback to local calendar
  }
  const y = safeDate.getFullYear();
  const m = String(safeDate.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatMonthKeyLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const date = new Date(Date.UTC(year, monthIdx, 15));
  const formatted = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function createEmptyMonthlySummary(monthKey: string): MonthlyRevenueSummary {
  return {
    monthKey,
    totalRevenue: 0,
    subtotalRevenue: 0,
    totalDiscount: 0,
    totalDeliveryFees: 0,
    deliveredCount: 0,
    cancelledCount: 0,
    pixRevenue: 0,
    cardRevenue: 0,
    cashRevenue: 0,
    pixCount: 0,
    cardCount: 0,
    cashCount: 0,
  };
}

function round2(n: number): number {
  return Number((Number(n) || 0).toFixed(2));
}

export function applyOrderToMonthlySummary(
  current: MonthlyRevenueSummary | null,
  order: Pick<Order, 'status' | 'total' | 'subtotal' | 'discount' | 'deliveryFee' | 'paymentMethod'>,
  monthKey: string
): MonthlyRevenueSummary {
  const base = current ? { ...current } : createEmptyMonthlySummary(monthKey);

  if (order.status === 'delivered') {
    base.totalRevenue = round2(base.totalRevenue + order.total);
    base.subtotalRevenue = round2(base.subtotalRevenue + order.subtotal);
    base.totalDiscount = round2(base.totalDiscount + order.discount);
    base.totalDeliveryFees = round2(base.totalDeliveryFees + order.deliveryFee);
    base.deliveredCount += 1;

    if (order.paymentMethod === 'pix') {
      base.pixRevenue = round2(base.pixRevenue + order.total);
      base.pixCount += 1;
    } else if (order.paymentMethod === 'card_on_delivery') {
      base.cardRevenue = round2(base.cardRevenue + order.total);
      base.cardCount += 1;
    } else {
      base.cashRevenue = round2(base.cashRevenue + order.total);
      base.cashCount += 1;
    }
  } else if (order.status === 'cancelled' || order.status === 'refused') {
    base.cancelledCount += 1;
  }

  return base;
}
