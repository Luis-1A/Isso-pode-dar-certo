import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { businessConfig } from '../../src/config/business';
import { SEED_CATEGORIES, SEED_COUPONS, SEED_PRODUCTS } from '../../src/services/seed/initialCatalog';
import {
  buildLowStockAlerts,
  computeOrderStockRequirements,
} from '../../src/services/inventory/inventoryService';
import { computeCashSessionSummary } from '../../src/services/cashRegister/cashRegisterService';
import { evaluatePromotionsAndCombos } from '../../src/utils/promotionsEngine';
import {
  DEFAULT_LOYALTY_SETTINGS,
  applyLoyaltyDeltaSafe,
  calculatePointsEarned,
  calculatePointsRedemptionDiscount,
} from '../../src/utils/loyaltyEngine';
import { generateAvailableSlots, validateScheduledSlot } from '../../src/utils/scheduling';
import { buildAutoPrintJobId, buildOrderSlipData } from '../../src/services/printing/printService';
import {
  evaluateOperationalAlerts,
  sanitizeNotificationDocId,
} from '../../src/services/notifications/notificationsService';
import {
  getDefaultAdminLandingRoute,
  getEffectiveStaffPermissions,
  hasStaffPermission,
} from '../../src/utils/rbac';
import { buildAssistantGroundTruthContext } from '../../api/assistant/chat';
import type {
  CartItem,
  CashMovement,
  Combo,
  Coupon,
  Ingredient,
  Order,
  ProductRecipe,
  Promotion,
} from '../../src/types/domain';

function collectCodeFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectCodeFiles(full));
    } else if (/\.(ts|tsx|js|jsx|css|html)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('Módulos Operacionais — PIZZA SUAS', () => {
  it('calcula baixa proporcional de estoque para múltiplos sabores e gera alertas com produtos impactados', () => {
    const p1 = SEED_PRODUCTS[0];
    const p2 = SEED_PRODUCTS[1] ?? SEED_PRODUCTS[0];
    const recipes: ProductRecipe[] = [
      {
        productId: p1.id,
        productName: p1.name,
        items: [{ ingredientId: 'ing-mussarela', ingredientName: 'Mussarela', quantityPerUnit: 200, unit: 'g' as const }],
      },
      ...(p2.id !== p1.id
        ? [
            {
              productId: p2.id,
              productName: p2.name,
              items: [{ ingredientId: 'ing-calabresa', ingredientName: 'Calabresa', quantityPerUnit: 160, unit: 'g' as const }],
            },
          ]
        : []),
    ];

    const productsByName = new Map(SEED_PRODUCTS.map((p) => [p.name.trim().toLowerCase(), p]));
    const multiOrder: Pick<Order, 'items'> = {
      items: [
        {
          productId: p1.id,
          productName: p1.name,
          sizeLabel: 'Grande',
          flavors: [p1.name, p2.name],
          addons: [],
          removedIngredients: [],
          notes: '',
          quantity: 2,
          unitPrice: 60,
          lineTotal: 120,
        },
      ],
    };

    const reqs = computeOrderStockRequirements(multiOrder, recipes, productsByName);
    expect(reqs.get('ing-mussarela')).toBe(200); // 2 * (200 / 2)
    if (p2.id !== p1.id) {
      expect(reqs.get('ing-calabresa')).toBe(160); // 2 * (160 / 2)
    }

    const ingredients: Ingredient[] = [
      {
        id: 'ing-mussarela',
        name: 'Mussarela',
        category: 'Queijos',
        unit: 'g',
        quantityAvailable: 0,
        minStock: 500,
        unitCost: 0.04,
        supplier: 'Laticínio Sul',
        status: 'active',
      },
    ];
    const alerts = buildLowStockAlerts(ingredients, recipes, SEED_PRODUCTS);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].severity).toBe('zero');
    expect(alerts[0].impactedProductNames).toContain(p1.name);
  });

  it('reconcilia caixa separando vendas confirmadas, pendentes (Pix/COD) e diferença da gaveta', () => {
    const openedAt = '2026-06-01T17:00:00.000Z';
    const movements: CashMovement[] = [
      {
        id: 'm1',
        sessionId: 's1',
        orderId: 'ord-1',
        type: 'sale',
        paymentMethod: 'cash',
        amount: 80,
        category: 'Pedido',
        description: 'Pedido 1',
        confirmed: true,
        actorUid: 'u1',
        actorName: 'Caixa',
        createdAt: '2026-06-01T18:00:00.000Z',
      },
      {
        id: 'm2',
        sessionId: 's1',
        orderId: 'ord-2',
        type: 'sale',
        paymentMethod: 'pix',
        amount: 65,
        category: 'Pedido',
        description: 'Pedido 2',
        confirmed: true,
        actorUid: 'u1',
        actorName: 'Caixa',
        createdAt: '2026-06-01T18:20:00.000Z',
      },
      {
        id: 'm3',
        sessionId: 's1',
        type: 'withdrawal',
        paymentMethod: 'cash',
        amount: 20,
        category: 'Sangria',
        description: 'Sangria cofre',
        confirmed: true,
        actorUid: 'u1',
        actorName: 'Caixa',
        createdAt: '2026-06-01T19:00:00.000Z',
      },
    ];

    const pendingOrder: Order = {
      id: 'ord-3',
      userId: 'guest_1',
      trackingCode: 'SUAS-9999',
      trackingToken: 'tok-9999',
      idempotencyKey: 'idem-9',
      customerName: 'Ana',
      customerPhone: '11999999999',
      whatsappOptIn: true,
      deliveryMode: 'delivery',
      paymentMethod: 'pix',
      paymentStatus: 'pending',
      items: [],
      subtotal: 50,
      discount: 0,
      deliveryFee: 5,
      total: 55,
      status: 'preparing',
      statusHistory: [],
      createdAt: '2026-06-01T19:15:00.000Z',
      updatedAt: '2026-06-01T19:15:00.000Z',
    };

    const summary = computeCashSessionSummary({
      session: { openingBalance: 100, openedAt },
      movements,
      ordersInWindow: [pendingOrder],
      countedCash: 158,
    });

    expect(summary.cashSalesConfirmed).toBe(80);
    expect(summary.pixSalesConfirmed).toBe(65);
    expect(summary.confirmedSalesTotal).toBe(145);
    expect(summary.withdrawalsTotal).toBe(20);
    expect(summary.pendingOrdersTotal).toBe(55);
    expect(summary.expectedCash).toBe(160); // 100 + 80 - 20
    expect(summary.difference).toBe(-2); // 158 - 160
  });

  it('aplica descontos de combo e impede empilhamento indevido entre promoção exclusiva e cupom', () => {
    const p1 = SEED_PRODUCTS[0];
    const items: CartItem[] = [
      {
        itemKey: 'k1',
        productId: p1.id,
        productName: p1.name,
        imageUrl: p1.imageUrl,
        quantity: 2,
        unitPrice: 50,
        comboId: 'cmb-1',
        customization: {
          sizeId: 'g',
          sizeLabel: 'Grande',
          flavorIds: [p1.id],
          flavorNames: [p1.name],
          addons: [],
          removedIngredients: [],
          notes: '',
        },
      },
    ];
    const combos: Combo[] = [
      {
        id: 'cmb-1',
        title: 'Combo Duplo',
        description: '2 pizzas grandes',
        imageUrl: '',
        items: [{ productId: p1.id, productName: p1.name, sizeLabel: 'Grande', quantity: 2 }],
        regularPrice: 100,
        promoPrice: 80,
        active: true,
        maxUses: 10,
        usedCount: 0,
      },
    ];
    const promotions: Promotion[] = [
      {
        id: 'prm-exclusiva',
        name: 'Terça 25%',
        description: '',
        type: 'percentage',
        value: 25,
        targetProductIds: [],
        targetCategoryIds: [],
        minOrderValue: 40,
        stackable: false,
        active: true,
        daysOfWeek: [],
        maxUses: 100,
        usedCount: 0,
      },
    ];
    const coupon: Coupon = {
      id: 'c1',
      code: 'PIZZA10',
      discountType: 'fixed',
      value: 10,
      minOrderValue: 20,
      maxUses: 10,
      usedCount: 0,
      active: true,
    };

    const res = evaluatePromotionsAndCombos({
      items,
      products: SEED_PRODUCTS,
      combos,
      promotions,
      subtotal: 100,
      coupon,
    });

    expect(res.comboDiscount).toBe(20);
    // após combo, subtotal = 80 -> 25% = 20 > cupom de 10 -> promoção exclusiva substitui o cupom
    expect(res.promoDiscount).toBe(20);
    expect(res.couponDiscount).toBe(0);
    expect(res.appliedCouponCode).toBeUndefined();
    expect(res.totalDiscount).toBe(40);
  });

  it('protege saldo de fidelidade contra negatividade, valida resgate mínimo e calcula pontos ganhos', () => {
    expect(calculatePointsEarned(99.9, DEFAULT_LOYALTY_SETTINGS)).toBe(99);

    const invalidMin = calculatePointsRedemptionDiscount(20, 100, 80, DEFAULT_LOYALTY_SETTINGS);
    expect(invalidMin.valid).toBe(false);

    const validRes = calculatePointsRedemptionDiscount(100, 150, 50, DEFAULT_LOYALTY_SETTINGS);
    expect(validRes.valid).toBe(true);
    expect(validRes.discount).toBe(10);

    expect(() =>
      applyLoyaltyDeltaSafe({ pointsBalance: 40, totalEarned: 40, totalRedeemed: 0 }, 50, 'redeem')
    ).toThrow();

    const reversed = applyLoyaltyDeltaSafe(
      { pointsBalance: 30, totalEarned: 80, totalRedeemed: 50 },
      50,
      'reverse'
    );
    expect(reversed.pointsBalance).toBe(0);
    expect(reversed.totalEarned).toBe(30);
  });

  it('gera horários válidos de agendamento e rejeita dia fechado, antecedência curta e lotação', () => {
    const customSettings = {
      ...businessConfig,
      openingHours: businessConfig.openingHours.map((h) =>
        h.dayOfWeek === 1 ? { ...h, closed: true } : { ...h, closed: false, openTime: '18:00', closeTime: '01:00' }
      ),
      schedulingConfig: {
        enabled: true,
        slotIntervalMinutes: 30,
        minLeadMinutes: 45,
        maxOrdersPerSlot: 2,
        maxDaysAhead: 2,
      },
    };

    // Terça-feira 16:00 local -> horários de terça >= 18:00 estarão disponíveis
    const tuesdayAfternoon = new Date(2026, 5, 2, 16, 0, 0);
    const slots = generateAvailableSlots(customSettings, {}, tuesdayAfternoon);
    expect(slots.length).toBeGreaterThan(0);

    // Segunda-feira 19:00 está fechada
    const mondayNight = new Date(2026, 5, 8, 19, 0, 0);
    const closedValidation = validateScheduledSlot(mondayNight.toISOString(), customSettings, {}, tuesdayAfternoon);
    expect(closedValidation.valid).toBe(false);

    // Horário da madrugada (00:30 de quarta faz parte do expediente overnight de terça 18:00-01:00)
    const overnightSlot = new Date(2026, 5, 3, 0, 30, 0);
    const overnightCheck = validateScheduledSlot(overnightSlot.toISOString(), customSettings, {}, tuesdayAfternoon);
    expect(overnightCheck.valid).toBe(true);

    // Capacidade esgotada no slot
    const fullKey = slots[0].dateKey;
    const capacityCheck = validateScheduledSlot(
      slots[0].iso,
      customSettings,
      { [fullKey]: 2 },
      tuesdayAfternoon
    );
    expect(capacityCheck.valid).toBe(false);
  });

  it('gera chaves determinísticas de auto-impressão e omite valores financeiros na via da cozinha', () => {
    expect(buildAutoPrintJobId('ord_123', 'kitchen')).toBe('auto_ord_123_kitchen');
    const order: Order = {
      id: 'ord_1',
      userId: 'u1',
      trackingCode: 'SUAS-1001',
      trackingToken: 'tok-1',
      idempotencyKey: 'idem-1',
      customerName: 'Carlos',
      customerPhone: '11988887777',
      whatsappOptIn: true,
      deliveryMode: 'delivery',
      address: {
        id: 'a1',
        label: 'Casa',
        street: 'Rua A',
        number: '10',
        neighborhood: 'Centro',
        city: 'Campinas',
        zipCode: '13000-000',
      },
      paymentMethod: 'cash',
      paymentStatus: 'pending',
      changeFor: 100,
      items: [
        {
          productId: 'p1',
          productName: 'Calabresa',
          sizeLabel: 'Grande',
          flavors: ['Calabresa'],
          addons: [],
          removedIngredients: ['Cebola'],
          notes: 'Bem assada',
          quantity: 1,
          unitPrice: 60,
          lineTotal: 60,
        },
      ],
      subtotal: 60,
      discount: 0,
      deliveryFee: 5,
      total: 65,
      status: 'accepted',
      statusHistory: [],
      createdAt: '2026-06-01T18:00:00.000Z',
      updatedAt: '2026-06-01T18:00:00.000Z',
    };

    const kitchenSlip = buildOrderSlipData(order, businessConfig, 'kitchen');
    expect(kitchenSlip.financialLines).toBeUndefined();
    expect(kitchenSlip.items[0].lineTotalFormatted).toBeUndefined();

    const cashierSlip = buildOrderSlipData(order, businessConfig, 'cashier');
    expect(cashierSlip.financialLines?.some((l) => l.includes('TOTAL:'))).toBe(true);
    expect(cashierSlip.addressText).toContain('Rua A, 10');
  });

  it('gera e deduplica alertas operacionais por eventKey estável', () => {
    const nowMs = new Date('2026-06-01T19:00:00.000Z').getTime();
    const lateOrder: Order = {
      id: 'ord_late',
      userId: 'u1',
      trackingCode: 'SUAS-55',
      trackingToken: 'tok-55',
      idempotencyKey: 'idem-55',
      customerName: 'Marcos',
      customerPhone: '11977776666',
      whatsappOptIn: false,
      deliveryMode: 'pickup',
      paymentMethod: 'pix',
      paymentStatus: 'pending',
      items: [],
      subtotal: 50,
      discount: 0,
      deliveryFee: 0,
      total: 50,
      status: 'preparing',
      statusHistory: [],
      createdAt: '2026-06-01T18:10:00.000Z',
      updatedAt: '2026-06-01T18:10:00.000Z',
    };

    const drafts = evaluateOperationalAlerts({
      orders: [lateOrder],
      ingredients: [
        {
          id: 'ing1',
          name: 'Molho',
          category: 'Base',
          unit: 'ml',
          quantityAvailable: 100,
          minStock: 200,
          unitCost: 0.01,
          supplier: 'Forn',
          status: 'active',
        },
      ],
      nowMs,
    });

    const keys = drafts.map((d) => d.eventKey);
    expect(keys).toContain('late:ord_late');
    expect(keys).toContain('paypending:ord_late');
    expect(keys).toContain('lowstock:ing1');
    expect(sanitizeNotificationDocId('late:ord_late')).toBe('late_ord_late');
  });

  it('aplica isolamento RBAC estrito para equipe da cozinha', () => {
    const kitchenStaff = { role: 'kitchen' as const, permissions: ['kitchen', 'cashRegister', 'settings', 'staff'] as never[] };
    const effective = getEffectiveStaffPermissions(kitchenStaff);
    expect(effective).toContain('kitchen');
    expect(effective).not.toContain('cashRegister');
    expect(effective).not.toContain('settings');
    expect(effective).not.toContain('staff');
    expect(hasStaffPermission(kitchenStaff, 'reports')).toBe(false);
    expect(getDefaultAdminLandingRoute(kitchenStaff)).toBe('/admin/cozinha');
  });

  it('constrói contexto do assistente apenas com catálogo disponível e zero dados pessoais', () => {
    const unavailableProd = { ...SEED_PRODUCTS[0], id: 'hidden-prod', name: 'Pizza Pausada', available: false };
    const ctx = buildAssistantGroundTruthContext({
      settings: businessConfig,
      categories: SEED_CATEGORIES,
      products: [...SEED_PRODUCTS, unavailableProd],
      combos: [],
      promotions: [],
      coupons: SEED_COUPONS,
    });
    expect(ctx.products.some((p) => p.name === 'Pizza Pausada')).toBe(false);
    expect(JSON.stringify(ctx)).not.toContain('customerPhone');
    expect(JSON.stringify(ctx)).not.toContain('userId');
  });

  it('garante ausência total de QR Code em todo o código de produção (src/ e api/)', () => {
    const files = [
      ...collectCodeFiles(path.resolve(process.cwd(), 'src')),
      ...collectCodeFiles(path.resolve(process.cwd(), 'api')),
    ];
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf-8');
      expect(content).not.toMatch(/qrcode/i);
    }
  });
});
