import { describe, expect, it } from 'vitest';
import {
  FINISHED_ORDER_RETENTION_MS,
  applyOrderToMonthlySummary,
  getOrderFinishedAtMs,
  getRemainingRetentionDays,
  isFinishedOrderExpired,
  isOrderFinished,
  toMonthKey,
} from '../../src/utils/orderRetention';
import type { Order } from '../../src/types/domain';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ord_1',
    userId: 'guest_123456',
    trackingCode: 'SUAS-1001',
    trackingToken: 'tok_123456789012',
    idempotencyKey: 'idemp_1234567890',
    customerName: 'Cliente Teste',
    customerPhone: '00999999999',
    whatsappOptIn: true,
    deliveryMode: 'delivery',
    paymentMethod: 'pix',
    items: [],
    subtotal: 100,
    discount: 10,
    deliveryFee: 8,
    total: 98,
    status: 'delivered',
    statusHistory: [
      {
        status: 'received',
        changedAt: '2026-11-10T18:00:00.000Z',
        changedBy: 'guest_123456',
      },
      {
        status: 'delivered',
        changedAt: '2026-11-10T18:45:00.000Z',
        changedBy: 'admin_1',
      },
    ],
    createdAt: '2026-11-10T18:00:00.000Z',
    updatedAt: '2026-11-10T18:45:00.000Z',
    ...overrides,
  };
}

describe('Retenção de 7 dias e Resumo Mensal de Lucro', () => {
  it('identifica corretamente status finalizados vs em andamento', () => {
    expect(isOrderFinished('received')).toBe(false);
    expect(isOrderFinished('preparing')).toBe(false);
    expect(isOrderFinished('out_for_delivery')).toBe(false);
    expect(isOrderFinished('delivered')).toBe(true);
    expect(isOrderFinished('cancelled')).toBe(true);
    expect(isOrderFinished('refused')).toBe(true);
  });

  it('calcula expiração exatamente após 7 dias da finalização', () => {
    const order = makeOrder();
    const finishedAt = getOrderFinishedAtMs(order);

    expect(isFinishedOrderExpired(order, finishedAt + FINISHED_ORDER_RETENTION_MS - 1000)).toBe(false);
    expect(getRemainingRetentionDays(order, finishedAt + 2 * 86400_000)).toBe(5);
    expect(isFinishedOrderExpired(order, finishedAt + FINISHED_ORDER_RETENTION_MS)).toBe(true);
    expect(getRemainingRetentionDays(order, finishedAt + FINISHED_ORDER_RETENTION_MS)).toBe(0);
  });

  it('nunca expira pedidos ainda em andamento', () => {
    const activeOrder = makeOrder({
      status: 'preparing',
      statusHistory: [
        {
          status: 'received',
          changedAt: '2026-10-01T18:00:00.000Z',
          changedBy: 'guest_123456',
        },
      ],
      createdAt: '2026-10-01T18:00:00.000Z',
      updatedAt: '2026-10-01T18:00:00.000Z',
    });

    expect(isFinishedOrderExpired(activeOrder, Date.now())).toBe(false);
  });

  it('acumula lucro do mês por pagamento apenas para entregues e conta cancelados separado', () => {
    const monthKey = toMonthKey('2026-11-10T18:00:00.000Z');
    expect(monthKey).toBe('2026-11');

    const s1 = applyOrderToMonthlySummary(
      null,
      makeOrder({ status: 'delivered', paymentMethod: 'pix', subtotal: 100, discount: 10, deliveryFee: 8, total: 98 }),
      monthKey
    );
    const s2 = applyOrderToMonthlySummary(
      s1,
      makeOrder({ id: 'ord_2', status: 'delivered', paymentMethod: 'cash', subtotal: 60, discount: 0, deliveryFee: 0, total: 60 }),
      monthKey
    );
    const s3 = applyOrderToMonthlySummary(
      s2,
      makeOrder({ id: 'ord_3', status: 'refused', paymentMethod: 'card_on_delivery', total: 200 }),
      monthKey
    );

    expect(s3.totalRevenue).toBe(158);
    expect(s3.subtotalRevenue).toBe(160);
    expect(s3.totalDiscount).toBe(10);
    expect(s3.totalDeliveryFees).toBe(8);
    expect(s3.deliveredCount).toBe(2);
    expect(s3.cancelledCount).toBe(1);
    expect(s3.pixRevenue).toBe(98);
    expect(s3.pixCount).toBe(1);
    expect(s3.cashRevenue).toBe(60);
    expect(s3.cashCount).toBe(1);
    expect(s3.cardRevenue).toBe(0);
  });
});
