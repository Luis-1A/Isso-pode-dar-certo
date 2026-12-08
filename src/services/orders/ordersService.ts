import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Timestamp,
  type Unsubscribe,
  type UpdateData,
} from 'firebase/firestore';
import { auth, db } from '../firebase/client';
import { OperationType, handleFirestoreError } from '../../core/errors/firestoreError';
import type {
  Address,
  CartItem,
  Combo,
  Coupon,
  DeliveryMode,
  LoyaltySettings,
  MonthlyRevenueSummary,
  Order,
  OrderStatus,
  OrderTrackingPublic,
  PaymentMethod,
  PaymentStatus,
  Product,
  Promotion,
  StoreSettings,
} from '../../types/domain';
import { createId, createTrackingCode, createTrackingToken } from '../../utils/formatters';
import {
  calculateCustomizedUnitPrice,
  canTransitionOrderStatus,
  isStoreCurrentlyOpen,
} from '../../utils/pricing';
import { evaluatePromotionsAndCombos } from '../../utils/promotionsEngine';
import { buildScheduledCountsBySlot, validateScheduledSlot } from '../../utils/scheduling';
import {
  DEFAULT_LOYALTY_SETTINGS,
  calculatePointsEarned,
  calculatePointsRedemptionDiscount,
} from '../../utils/loyaltyEngine';
import {
  ACTIVE_ORDER_STATUSES,
  FINISHED_ORDER_STATUSES,
  applyOrderToMonthlySummary,
  getOrderFinishedAtMs,
  isFinishedOrderExpired,
  isOrderFinished,
  toMonthKey,
} from '../../utils/orderRetention';
import { integrationsConfig } from '../../config/checkout';
import { businessConfig } from '../../config/business';
import { SEED_PRODUCTS } from '../seed/initialCatalog';
import { couponsService } from '../coupons/couponsService';
import { inventoryService } from '../inventory/inventoryService';
import { loyaltyService } from '../loyalty/loyaltyService';
import { cashRegisterService } from '../cashRegister/cashRegisterService';

const RECENT_ORDERS_STORAGE_KEY = 'pizza_suas_recent_orders';
let activeSyncPromise: Promise<{ settledCount: number; purgedCount: number }> | null = null;

export interface LocalRecentOrder {
  orderId: string;
  trackingCode: string;
  trackingToken: string;
  total: number;
  deliveryMode: DeliveryMode;
  createdAt: string;
  itemsSummary: Array<{
    productName: string;
    sizeLabel: string;
    quantity: number;
    flavors: string[];
  }>;
}

export function getLocalRecentOrders(): LocalRecentOrder[] {
  try {
    const raw = localStorage.getItem(RECENT_ORDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalRecentOrder[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalRecentOrder(order: LocalRecentOrder): void {
  try {
    const current = getLocalRecentOrders().filter((o) => o.trackingToken !== order.trackingToken);
    localStorage.setItem(RECENT_ORDERS_STORAGE_KEY, JSON.stringify([order, ...current].slice(0, 20)));
  } catch {
    // ignore storage errors
  }
}

function normalizeTimestamp(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

function mapOrderDoc(id: string, data: Record<string, unknown>): Order {
  return {
    id,
    userId: String(data.userId ?? ''),
    trackingCode: String(data.trackingCode ?? ''),
    trackingToken: String(data.trackingToken ?? ''),
    idempotencyKey: String(data.idempotencyKey ?? ''),
    customerName: String(data.customerName ?? ''),
    customerPhone: String(data.customerPhone ?? ''),
    whatsappOptIn: data.whatsappOptIn === true,
    deliveryMode: (data.deliveryMode as DeliveryMode) ?? 'delivery',
    address: data.address as Address | undefined,
    paymentMethod: (data.paymentMethod as PaymentMethod) ?? 'pix',
    paymentStatus: (data.paymentStatus as PaymentStatus) ?? 'pending',
    paymentConfirmedAt: typeof data.paymentConfirmedAt === 'string' ? data.paymentConfirmedAt : undefined,
    paymentConfirmedBy: typeof data.paymentConfirmedBy === 'string' ? data.paymentConfirmedBy : undefined,
    changeFor: typeof data.changeFor === 'number' ? data.changeFor : undefined,
    items: (data.items as Order['items']) ?? [],
    subtotal: Number(data.subtotal ?? 0),
    discount: Number(data.discount ?? 0),
    comboDiscount: typeof data.comboDiscount === 'number' ? data.comboDiscount : 0,
    promoDiscount: typeof data.promoDiscount === 'number' ? data.promoDiscount : 0,
    loyaltyDiscount: typeof data.loyaltyDiscount === 'number' ? data.loyaltyDiscount : 0,
    loyaltyPointsUsed: typeof data.loyaltyPointsUsed === 'number' ? data.loyaltyPointsUsed : 0,
    appliedComboIds: Array.isArray(data.appliedComboIds) ? (data.appliedComboIds as string[]) : undefined,
    appliedPromotionIds: Array.isArray(data.appliedPromotionIds)
      ? (data.appliedPromotionIds as string[])
      : undefined,
    couponCode: typeof data.couponCode === 'string' ? data.couponCode : undefined,
    deliveryFee: Number(data.deliveryFee ?? 0),
    total: Number(data.total ?? 0),
    status: (data.status as OrderStatus) ?? 'received',
    statusHistory: (data.statusHistory as Order['statusHistory']) ?? [],
    scheduledFor: typeof data.scheduledFor === 'string' ? data.scheduledFor : undefined,
    isScheduled: typeof data.isScheduled === 'boolean' ? data.isScheduled : Boolean(data.scheduledFor),
    delivererId: typeof data.delivererId === 'string' ? data.delivererId : undefined,
    printedAt: typeof data.printedAt === 'string' ? data.printedAt : undefined,
    stockDeducted: Boolean(data.stockDeducted),
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    createdAt: normalizeTimestamp(data.createdAt),
    updatedAt: normalizeTimestamp(data.updatedAt),
  };
}

function mapMonthlySummaryDoc(id: string, data: Record<string, unknown>): MonthlyRevenueSummary {
  return {
    monthKey: String(data.monthKey ?? id),
    totalRevenue: Number(data.totalRevenue ?? 0),
    subtotalRevenue: Number(data.subtotalRevenue ?? 0),
    totalDiscount: Number(data.totalDiscount ?? 0),
    totalDeliveryFees: Number(data.totalDeliveryFees ?? 0),
    deliveredCount: Number(data.deliveredCount ?? 0),
    cancelledCount: Number(data.cancelledCount ?? 0),
    pixRevenue: Number(data.pixRevenue ?? 0),
    cardRevenue: Number(data.cardRevenue ?? 0),
    cashRevenue: Number(data.cashRevenue ?? 0),
    pixCount: Number(data.pixCount ?? 0),
    cardCount: Number(data.cardCount ?? 0),
    cashCount: Number(data.cashCount ?? 0),
    updatedAt: normalizeTimestamp(data.updatedAt),
  };
}

export interface CreateOrderInput {
  userId: string;
  idempotencyKey: string;
  customerName: string;
  customerPhone: string;
  /** LGPD: o cliente autorizou receber atualizações do pedido no WhatsApp. */
  whatsappOptIn?: boolean;
  deliveryMode: DeliveryMode;
  address?: Address;
  paymentMethod: PaymentMethod;
  changeFor?: number;
  items: CartItem[];
  couponCode?: string;
  loyaltyPointsToRedeem?: number;
  scheduledFor?: string;
  notes?: string;
  estimatedMinutes: number;
}

export interface ServerQuoteResponse {
  valid: boolean;
  subtotal: number;
  discount: number;
  comboDiscount?: number;
  promoDiscount?: number;
  loyaltyDiscount?: number;
  loyaltyPointsUsed?: number;
  appliedComboIds?: string[];
  appliedPromotionIds?: string[];
  deliveryFee: number;
  total: number;
  estimatedMinutes: number;
  appliedCouponCode?: string;
  scheduledFor?: string;
  validatedItems: Order['items'];
  error?: string;
}

async function computeFirestoreQuoteFallback(payload: {
  items: CartItem[];
  deliveryMode: DeliveryMode;
  neighborhood?: string;
  paymentMethod?: PaymentMethod;
  couponCode?: string;
  scheduledFor?: string;
  userId?: string;
  loyaltyPointsToRedeem?: number;
}): Promise<ServerQuoteResponse> {
  const [productsSnap, settingsSnap, combosSnap, promosSnap, loyaltySettingsSnap] =
    await Promise.all([
      getDocs(collection(db, 'products')),
      getDoc(doc(db, 'storeSettings', 'public')),
      getDocs(query(collection(db, 'combos'), where('active', '==', true))).catch(() => null),
      getDocs(query(collection(db, 'promotions'), where('active', '==', true))).catch(() => null),
      getDoc(doc(db, 'loyaltySettings', 'default')).catch(() => null),
    ]);

  const catalog: Product[] = productsSnap.empty
    ? SEED_PRODUCTS
    : productsSnap.docs.map((d) => ({ ...(d.data() as Omit<Product, 'id'>), id: d.id }));
  const settings: StoreSettings = settingsSnap.exists()
    ? { ...businessConfig, ...(settingsSnap.data() as Partial<StoreSettings>) }
    : businessConfig;

  let normalizedScheduledFor: string | undefined;
  if (payload.scheduledFor) {
    const slotRes = validateScheduledSlot(payload.scheduledFor, settings, buildScheduledCountsBySlot([]));
    if (!slotRes.valid) {
      throw new Error(slotRes.reason || 'Horário de agendamento inválido.');
    }
    normalizedScheduledFor = slotRes.normalizedIso;
  } else {
    const openCheck = isStoreCurrentlyOpen(settings);
    if (!openCheck.isOpen) {
      throw new Error(`Loja fechada no momento: ${openCheck.reason}.`);
    }
  }
  if (payload.deliveryMode === 'delivery' && !settings.acceptDelivery) {
    throw new Error('Entrega indisponível no momento.');
  }
  if (payload.deliveryMode === 'pickup' && !settings.acceptPickup) {
    throw new Error('Retirada no balcão indisponível no momento.');
  }
  const allowedMethods =
    Array.isArray(settings.paymentMethods) && settings.paymentMethods.length > 0
      ? settings.paymentMethods
      : (['pix', 'card_on_delivery', 'cash'] as PaymentMethod[]);
  if (payload.paymentMethod && !allowedMethods.includes(payload.paymentMethod)) {
    throw new Error('Forma de pagamento indisponível no momento.');
  }

  const validatedCartItems: CartItem[] = [];
  const validatedOrderItems: Order['items'] = [];

  for (const clientItem of payload.items) {
    const baseProduct = catalog.find((p) => p.id === clientItem.productId && p.active);
    if (!baseProduct || !baseProduct.available) {
      throw new Error(`Produto "${clientItem.productName}" não está disponível no momento.`);
    }

    const qty = Math.max(1, Math.min(50, Math.floor(Number(clientItem.quantity) || 1)));
    const sizeObj =
      baseProduct.sizes.find((s) => s.id === clientItem.customization?.sizeId) ??
      baseProduct.sizes[0];
    if (!sizeObj) {
      throw new Error(`Tamanho inválido para ${baseProduct.name}.`);
    }

    const requestedFlavorIds = clientItem.customization?.flavorIds ?? [baseProduct.id];
    const flavorProducts = requestedFlavorIds
      .slice(0, baseProduct.allowMultipleFlavors ? baseProduct.maxFlavors : 1)
      .map((fid) => catalog.find((p) => p.id === fid && p.active && p.available))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    if (flavorProducts.length === 0) flavorProducts.push(baseProduct);

    const requestedAddons = (clientItem.customization?.addons ?? [])
      .map((a) => {
        const def = baseProduct.addons.find((ad) => ad.id === a.id);
        if (!def || a.quantity <= 0) return null;
        return {
          id: def.id,
          name: def.name,
          price: def.price,
          quantity: Math.min(def.maxQty, Math.floor(a.quantity)),
        };
      })
      .filter((a): a is { id: string; name: string; price: number; quantity: number } => Boolean(a));

    const unitPrice = calculateCustomizedUnitPrice(
      baseProduct,
      sizeObj.id,
      flavorProducts,
      requestedAddons
    );

    validatedCartItems.push({ ...clientItem, quantity: qty, unitPrice });
    validatedOrderItems.push({
      productId: baseProduct.id,
      productName: baseProduct.name,
      sizeLabel: sizeObj.label,
      flavors: flavorProducts.map((f) => f.name),
      addons: requestedAddons.map((a) => ({ name: a.name, quantity: a.quantity, price: a.price })),
      removedIngredients: (clientItem.customization?.removedIngredients ?? []).slice(0, 20),
      notes: String(clientItem.customization?.notes ?? '').slice(0, 200),
      quantity: qty,
      unitPrice,
      lineTotal: Number((unitPrice * qty).toFixed(2)),
      ...(clientItem.comboId ? { comboId: clientItem.comboId } : {}),
    });
  }

  let deliveryFee = 0;
  let estimatedMinutes = settings.estimatedMinutes;
  if (payload.deliveryMode === 'delivery') {
    const activeZones = settings.deliveryZones.filter((z) => z.active);
    const zone = payload.neighborhood
      ? activeZones.find(
          (z) => z.neighborhood.toLowerCase() === payload.neighborhood!.trim().toLowerCase()
        )
      : undefined;
    if (activeZones.length > 0 && payload.neighborhood && !zone) {
      throw new Error('Bairro não atendido no momento. Escolha um bairro disponível para entrega.');
    }
    deliveryFee = zone ? zone.fee : settings.deliveryFee;
    if (zone) estimatedMinutes = zone.estimatedMinutes;
  }

  const subtotal = Number(
    validatedCartItems.reduce((acc, it) => acc + it.unitPrice * it.quantity, 0).toFixed(2)
  );
  if (subtotal < settings.minOrderValue) {
    throw new Error(
      `Pedido mínimo de R$ ${settings.minOrderValue.toFixed(2).replace('.', ',')} não atingido.`
    );
  }

  let coupon: Coupon | null = null;
  if (payload.couponCode?.trim()) {
    coupon = await couponsService.getCouponByCode(payload.couponCode);
    if (!coupon || !coupon.active) {
      throw new Error(`Cupom "${payload.couponCode.trim().toUpperCase()}" inválido ou inativo.`);
    }
    if (coupon.usedCount >= coupon.maxUses) {
      throw new Error(`Cupom "${coupon.code}" atingiu o limite de usos.`);
    }
    if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < Date.now()) {
      throw new Error(`Cupom "${coupon.code}" expirado.`);
    }
    if (subtotal < coupon.minOrderValue) {
      throw new Error(
        `O cupom ${coupon.code} exige pedido mínimo de R$ ${coupon.minOrderValue.toFixed(2).replace('.', ',')}.`
      );
    }
  }

  const combos: Combo[] = combosSnap
    ? combosSnap.docs.map((d) => ({ ...(d.data() as Omit<Combo, 'id'>), id: d.id }))
    : [];
  const promotions: Promotion[] = promosSnap
    ? promosSnap.docs.map((d) => ({ ...(d.data() as Omit<Promotion, 'id'>), id: d.id }))
    : [];

  const promoEval = evaluatePromotionsAndCombos({
    items: validatedCartItems,
    products: catalog,
    combos,
    promotions,
    subtotal,
    coupon,
  });

  let loyaltyDiscount = 0;
  let loyaltyPointsUsed = 0;
  const reqPoints = Math.floor(Number(payload.loyaltyPointsToRedeem) || 0);
  if (reqPoints > 0 && payload.userId && !payload.userId.startsWith('guest_')) {
    const loySettings: LoyaltySettings =
      loyaltySettingsSnap && loyaltySettingsSnap.exists()
        ? { ...DEFAULT_LOYALTY_SETTINGS, ...(loyaltySettingsSnap.data() as Partial<LoyaltySettings>) }
        : DEFAULT_LOYALTY_SETTINGS;
    let currentBalance = 0;
    if (auth.currentUser && auth.currentUser.uid === payload.userId) {
      const accSnap = await getDoc(doc(db, 'loyaltyAccounts', payload.userId)).catch(() => null);
      currentBalance = accSnap && accSnap.exists() ? Number(accSnap.data().pointsBalance ?? 0) : 0;
    }
    const remaining = Math.max(0, Number((subtotal - promoEval.totalDiscount).toFixed(2)));
    const redemption = calculatePointsRedemptionDiscount(reqPoints, currentBalance, remaining, loySettings);
    if (!redemption.valid) {
      throw new Error(redemption.reason || 'Resgate de pontos inválido.');
    }
    loyaltyDiscount = redemption.discount;
    loyaltyPointsUsed = redemption.pointsUsed;
  }

  const totalDiscount = Number(Math.min(subtotal, promoEval.totalDiscount + loyaltyDiscount).toFixed(2));
  const finalDeliveryFee = payload.deliveryMode === 'delivery' ? deliveryFee : 0;
  const total = Number(Math.max(0, subtotal - totalDiscount + finalDeliveryFee).toFixed(2));

  return {
    valid: true,
    subtotal,
    discount: totalDiscount,
    comboDiscount: promoEval.comboDiscount,
    promoDiscount: promoEval.promoDiscount,
    loyaltyDiscount,
    loyaltyPointsUsed,
    appliedComboIds: promoEval.appliedComboIds,
    appliedPromotionIds: promoEval.appliedPromotionIds,
    appliedCouponCode: promoEval.appliedCouponCode,
    deliveryFee: finalDeliveryFee,
    total,
    estimatedMinutes,
    ...(normalizedScheduledFor ? { scheduledFor: normalizedScheduledFor } : {}),
    validatedItems: validatedOrderItems,
  };
}

export const ordersService = {
  async validateOrderOnServer(payload: {
    items: CartItem[];
    deliveryMode: DeliveryMode;
    neighborhood?: string;
    paymentMethod?: PaymentMethod;
    couponCode?: string;
    scheduledFor?: string;
    userId?: string;
    loyaltyPointsToRedeem?: number;
  }): Promise<ServerQuoteResponse> {
    try {
      const response = await fetch(`${integrationsConfig.apiBaseUrl}/checkout/quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const rawText = await response.text();
      let data: ServerQuoteResponse | null = null;
      try {
        data = JSON.parse(rawText) as ServerQuoteResponse;
      } catch {
        data = null;
      }

      if (data) {
        if (!response.ok || !data.valid) {
          throw new Error(data.error || 'Não foi possível validar o pedido no servidor.');
        }
        return data;
      }
    } catch (err) {
      if (err instanceof Error && !err.message.includes('Failed to fetch')) {
        if (!err.message.includes('Unexpected token') && !err.message.includes('JSON')) {
          throw err;
        }
      }
    }

    return computeFirestoreQuoteFallback(payload);
  },

  async createOrder(
    input: CreateOrderInput
  ): Promise<{ orderId: string; trackingCode: string; trackingToken: string }> {
    const localIdempKey = `pizza_suas_idemp_done_${input.idempotencyKey}`;
    try {
      const cached = localStorage.getItem(localIdempKey);
      if (cached) {
        return JSON.parse(cached) as { orderId: string; trackingCode: string; trackingToken: string };
      }
    } catch {
      // ignore
    }

    if (auth.currentUser) {
      try {
        const existingQuery = query(
          collection(db, 'orders'),
          where('userId', '==', input.userId),
          where('idempotencyKey', '==', input.idempotencyKey),
          limit(1)
        );
        const existingSnap = await getDocs(existingQuery);
        if (!existingSnap.empty) {
          const docSnap = existingSnap.docs[0];
          const data = docSnap.data();
          return {
            orderId: docSnap.id,
            trackingCode: String(data.trackingCode),
            trackingToken: String(data.trackingToken),
          };
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    }

    const quote = await this.validateOrderOnServer({
      items: input.items,
      deliveryMode: input.deliveryMode,
      neighborhood: input.address?.neighborhood,
      paymentMethod: input.paymentMethod,
      couponCode: input.couponCode,
      scheduledFor: input.scheduledFor,
      userId: input.userId,
      loyaltyPointsToRedeem: input.loyaltyPointsToRedeem,
    });

    // Validação extra de saldo real no cliente autenticado antes de gravar o resgate
    let verifiedLoyaltyAccountData: { pointsBalance: number; totalRedeemed: number } | null = null;
    if ((quote.loyaltyPointsUsed ?? 0) > 0) {
      if (!auth.currentUser?.emailVerified || input.userId.startsWith('guest_')) {
        throw new Error('Faça login com e-mail verificado para resgatar pontos de fidelidade.');
      }
      const loyAccSnap = await getDoc(doc(db, 'loyaltyAccounts', input.userId));
      if (!loyAccSnap.exists()) {
        throw new Error('Você ainda não possui saldo de pontos disponível.');
      }
      const balance = Number(loyAccSnap.data().pointsBalance ?? 0);
      if (balance < (quote.loyaltyPointsUsed ?? 0)) {
        throw new Error('Saldo de pontos insuficiente para concluir este resgate.');
      }
      verifiedLoyaltyAccountData = {
        pointsBalance: balance,
        totalRedeemed: Number(loyAccSnap.data().totalRedeemed ?? 0),
      };
    }

    if (
      input.paymentMethod === 'cash' &&
      typeof input.changeFor === 'number' &&
      input.changeFor > 0 &&
      input.changeFor < quote.total
    ) {
      throw new Error('O valor informado para troco deve ser maior ou igual ao total do pedido.');
    }

    const safeIdempSuffix = input.idempotencyKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    const orderId = safeIdempSuffix ? `ord_${safeIdempSuffix}` : createId('ord');
    const trackingCode = createTrackingCode();
    const trackingToken = createTrackingToken();
    const nowIso = new Date().toISOString();

    const initialHistory = [
      {
        status: 'received' as const,
        changedAt: nowIso,
        changedBy: input.userId,
        reason: 'Pedido enviado pelo cliente',
      },
    ];

    const trackingHistory = [
      {
        status: 'received' as const,
        changedAt: nowIso,
        reason: 'Pedido recebido pela pizzaria',
      },
    ];

    const orderPayload: Record<string, unknown> = {
      userId: input.userId,
      trackingCode,
      trackingToken,
      idempotencyKey: input.idempotencyKey,
      customerName: input.customerName.trim(),
      customerPhone: input.customerPhone.trim(),
      whatsappOptIn: input.whatsappOptIn === true,
      deliveryMode: input.deliveryMode,
      paymentMethod: input.paymentMethod,
      paymentStatus: 'pending',
      items: quote.validatedItems,
      subtotal: quote.subtotal,
      discount: quote.discount,
      deliveryFee: quote.deliveryFee,
      total: quote.total,
      status: 'received',
      statusHistory: initialHistory,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if ((quote.comboDiscount ?? 0) > 0) orderPayload.comboDiscount = quote.comboDiscount;
    if ((quote.promoDiscount ?? 0) > 0) orderPayload.promoDiscount = quote.promoDiscount;
    if ((quote.loyaltyDiscount ?? 0) > 0) orderPayload.loyaltyDiscount = quote.loyaltyDiscount;
    if ((quote.loyaltyPointsUsed ?? 0) > 0) orderPayload.loyaltyPointsUsed = quote.loyaltyPointsUsed;
    if (quote.appliedComboIds && quote.appliedComboIds.length > 0) {
      orderPayload.appliedComboIds = quote.appliedComboIds;
    }
    if (quote.appliedPromotionIds && quote.appliedPromotionIds.length > 0) {
      orderPayload.appliedPromotionIds = quote.appliedPromotionIds;
    }
    if (input.deliveryMode === 'delivery' && input.address) {
      orderPayload.address = input.address;
    }
    if (input.paymentMethod === 'cash' && typeof input.changeFor === 'number' && input.changeFor > 0) {
      orderPayload.changeFor = input.changeFor;
    }
    if (quote.appliedCouponCode) {
      orderPayload.couponCode = quote.appliedCouponCode;
    }
    const finalScheduledFor = quote.scheduledFor || input.scheduledFor;
    if (finalScheduledFor) {
      orderPayload.scheduledFor = finalScheduledFor;
      orderPayload.isScheduled = true;
    }
    if (input.notes?.trim()) {
      orderPayload.notes = input.notes.trim();
    }

    const itemsSummary = quote.validatedItems.map((i) => ({
      productName: i.productName,
      sizeLabel: i.sizeLabel,
      quantity: i.quantity,
      flavors: i.flavors,
    }));

    const trackingPayload: Record<string, unknown> = {
      orderId,
      trackingCode,
      deliveryMode: input.deliveryMode,
      estimatedMinutes: quote.estimatedMinutes || input.estimatedMinutes,
      status: 'received',
      statusHistory: trackingHistory,
      itemsSummary,
      total: quote.total,
      ...(finalScheduledFor ? { scheduledFor: finalScheduledFor } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', orderId), orderPayload);
      batch.set(doc(db, 'orderTracking', trackingToken), trackingPayload);

      if (verifiedLoyaltyAccountData && (quote.loyaltyPointsUsed ?? 0) > 0) {
        const redeemPts = Number(quote.loyaltyPointsUsed);
        batch.update(doc(db, 'loyaltyAccounts', input.userId), {
          pointsBalance: verifiedLoyaltyAccountData.pointsBalance - redeemPts,
          totalRedeemed: verifiedLoyaltyAccountData.totalRedeemed + redeemPts,
          lastOrderId: orderId,
          lastRedeemPoints: redeemPts,
          updatedAt: serverTimestamp(),
        });
        const ledgerId = `red_${orderId.replace(/[^a-zA-Z0-9_-]/g, '')}`.slice(0, 128);
        batch.set(doc(db, 'loyaltyLedger', ledgerId), {
          userId: input.userId,
          orderId,
          points: -redeemPts,
          type: 'redeem',
          description: `Resgate no pedido ${trackingCode}`.slice(0, 160),
          createdAt: serverTimestamp(),
        });
      }

      if (auth.currentUser?.emailVerified) {
        if (quote.appliedCouponCode) {
          const couponRef = doc(db, 'coupons', quote.appliedCouponCode);
          const couponSnap = await getDoc(couponRef);
          if (couponSnap.exists() && Number(couponSnap.data().usedCount ?? 0) < Number(couponSnap.data().maxUses ?? 0)) {
            batch.update(couponRef, {
              usedCount: Number(couponSnap.data().usedCount ?? 0) + 1,
              updatedAt: serverTimestamp(),
            });
          }
        }
        for (const cid of quote.appliedComboIds ?? []) {
          const cRef = doc(db, 'combos', cid);
          const cSnap = await getDoc(cRef);
          if (cSnap.exists() && cSnap.data().active && Number(cSnap.data().usedCount ?? 0) < Number(cSnap.data().maxUses ?? 0)) {
            batch.update(cRef, {
              usedCount: Number(cSnap.data().usedCount ?? 0) + 1,
              updatedAt: serverTimestamp(),
            });
          }
        }
        for (const pid of quote.appliedPromotionIds ?? []) {
          const pRef = doc(db, 'promotions', pid);
          const pSnap = await getDoc(pRef);
          if (pSnap.exists() && pSnap.data().active && Number(pSnap.data().usedCount ?? 0) < Number(pSnap.data().maxUses ?? 0)) {
            batch.update(pRef, {
              usedCount: Number(pSnap.data().usedCount ?? 0) + 1,
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      await batch.commit();

      const result = { orderId, trackingCode, trackingToken };
      saveLocalRecentOrder({
        ...result,
        total: quote.total,
        deliveryMode: input.deliveryMode,
        createdAt: nowIso,
        itemsSummary,
      });
      try {
        localStorage.setItem(localIdempKey, JSON.stringify(result));
      } catch {
        // ignore
      }
      return result;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `orders/${orderId}`);
    }
  },

  subscribeCustomerOrders(userId: string, onData: (orders: Order[]) => void): Unsubscribe {
    const q = query(
      collection(db, 'orders'),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    return onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => mapOrderDoc(d.id, d.data())));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'orders')
    );
  },

  subscribeAdminOrders(onData: (orders: Order[]) => void, maxRows = 120): Unsubscribe {
    const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(maxRows));
    return onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => mapOrderDoc(d.id, d.data())));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'orders')
    );
  },

  subscribeActiveAdminOrders(onData: (orders: Order[]) => void, maxRows = 120): Unsubscribe {
    const q = query(
      collection(db, 'orders'),
      where('status', 'in', ACTIVE_ORDER_STATUSES),
      limit(maxRows)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => mapOrderDoc(d.id, d.data()))
          .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        onData(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'orders')
    );
  },

  subscribeFinishedAdminOrders(onData: (orders: Order[]) => void, maxRows = 150): Unsubscribe {
    const q = query(
      collection(db, 'orders'),
      where('status', 'in', FINISHED_ORDER_STATUSES),
      limit(maxRows)
    );
    return onSnapshot(
      q,
      (snap) => {
        const now = Date.now();
        const list = snap.docs
          .map((d) => mapOrderDoc(d.id, d.data()))
          .filter((o) => !isFinishedOrderExpired(o, now))
          .sort((a, b) => getOrderFinishedAtMs(b) - getOrderFinishedAtMs(a));
        onData(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'orders')
    );
  },

  subscribeMonthlySummaries(onData: (summaries: MonthlyRevenueSummary[]) => void, maxMonths = 24): Unsubscribe {
    const q = query(
      collection(db, 'monthlyRevenueSummaries'),
      orderBy('monthKey', 'desc'),
      limit(maxMonths)
    );
    return onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => mapMonthlySummaryDoc(d.id, d.data())));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'monthlyRevenueSummaries')
    );
  },

  subscribePublicTracking(
    trackingToken: string,
    onData: (tracking: OrderTrackingPublic | null) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    const ref = doc(db, 'orderTracking', trackingToken);
    return onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          onData(null);
          return;
        }
        const d = snap.data();
        onData({
          orderId: String(d.orderId),
          trackingCode: String(d.trackingCode),
          deliveryMode: d.deliveryMode as DeliveryMode,
          estimatedMinutes: Number(d.estimatedMinutes ?? 40),
          status: d.status as OrderStatus,
          statusHistory: (d.statusHistory as OrderTrackingPublic['statusHistory']) ?? [],
          itemsSummary: (d.itemsSummary as OrderTrackingPublic['itemsSummary']) ?? [],
          total: Number(d.total ?? 0),
          scheduledFor: typeof d.scheduledFor === 'string' ? d.scheduledFor : undefined,
          createdAt: normalizeTimestamp(d.createdAt),
          updatedAt: normalizeTimestamp(d.updatedAt),
        });
      },
      (error) => {
        if (onError) onError(error);
        else handleFirestoreError(error, OperationType.GET, `orderTracking/${trackingToken}`);
      }
    );
  },

  async updateOrderStatus(params: {
    order: Order;
    nextStatus: OrderStatus;
    actorUid: string;
    actorEmail?: string;
    reason?: string;
    delivererId?: string;
    inventoryDeductOn?: 'accepted' | 'preparing';
    inventoryEnabled?: boolean;
    loyaltyEnabled?: boolean;
  }): Promise<void> {
    const {
      order,
      nextStatus,
      actorUid,
      actorEmail,
      reason,
      delivererId,
      inventoryDeductOn = 'accepted',
      inventoryEnabled = true,
      loyaltyEnabled = true,
    } = params;
    if (!canTransitionOrderStatus(order.status, nextStatus)) {
      throw new Error(`Transição inválida de "${order.status}" para "${nextStatus}".`);
    }

    const nowIso = new Date().toISOString();
    const nextHistory = [
      ...order.statusHistory,
      {
        status: nextStatus,
        changedAt: nowIso,
        changedBy: actorUid,
        ...(reason ? { reason } : {}),
      },
    ];

    const trackingHistory = nextHistory.map((h) => ({
      status: h.status,
      changedAt: h.changedAt,
      ...(h.reason ? { reason: h.reason } : {}),
    }));

    try {
      const batch = writeBatch(db);
      const orderUpdate: UpdateData<DocumentData> = {
        status: nextStatus,
        statusHistory: nextHistory,
        updatedAt: serverTimestamp(),
      };
      if (delivererId !== undefined) {
        orderUpdate.delivererId = delivererId;
      }
      if (inventoryEnabled && nextStatus === inventoryDeductOn) {
        orderUpdate.stockDeducted = true;
      }

      batch.update(doc(db, 'orders', order.id), orderUpdate);
      batch.update(doc(db, 'orderTracking', order.trackingToken), {
        status: nextStatus,
        statusHistory: trackingHistory,
        updatedAt: serverTimestamp(),
      });

      const logId = createId('log');
      batch.set(doc(db, 'auditLogs', logId), {
        actorUid,
        action: `order.status.${nextStatus}`,
        targetType: 'order',
        targetId: order.id,
        summary: `Pedido ${order.trackingCode} atualizado para ${nextStatus}${reason ? `: ${reason}` : ''}`,
        createdAt: serverTimestamp(),
      });

      await batch.commit();

      // Baixa automática de estoque (idempotente)
      if (inventoryEnabled && nextStatus === inventoryDeductOn) {
        await inventoryService
          .applyOrderStockDeduction({ order, actorUid, actorEmail })
          .catch(() => undefined);
      }

      // Estorno automático de estoque e fidelidade ao recusar ou cancelar
      if (nextStatus === 'cancelled' || nextStatus === 'refused') {
        if (inventoryEnabled) {
          await inventoryService
            .reverseOrderStockDeduction({ order, actorUid, actorEmail })
            .catch(() => undefined);
        }
        await loyaltyService
          .reversePointsForOrder({
            userId: order.userId,
            orderId: order.id,
            trackingCode: order.trackingCode,
          })
          .catch(() => undefined);
      }

      if (isOrderFinished(nextStatus)) {
        const finalizedOrder: Order = {
          ...order,
          status: nextStatus,
          statusHistory: nextHistory,
          updatedAt: nowIso,
        };
        await this.recordOrderInMonthlySummary(finalizedOrder).catch(() => undefined);

        if (nextStatus === 'delivered' && loyaltyEnabled && !order.userId.startsWith('guest_')) {
          const loySnap = await getDoc(doc(db, 'loyaltySettings', 'default')).catch(() => null);
          const loySettings: LoyaltySettings =
            loySnap && loySnap.exists()
              ? { ...DEFAULT_LOYALTY_SETTINGS, ...(loySnap.data() as Partial<LoyaltySettings>) }
              : DEFAULT_LOYALTY_SETTINGS;
          const pts = calculatePointsEarned(order.total, loySettings);
          if (pts > 0) {
            await loyaltyService
              .grantPointsForOrder({
                userId: order.userId,
                orderId: order.id,
                points: pts,
                description: `Pontos ganhos no pedido ${order.trackingCode}`,
              })
              .catch(() => undefined);
          }
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `orders/${order.id}`);
    }
  },

  async confirmOrderPayment(params: {
    order: Order;
    actorUid: string;
    actorName: string;
    recordInCash?: boolean;
    sessionId?: string;
  }): Promise<void> {
    const { order, actorUid, actorName, recordInCash = true, sessionId } = params;
    const nowIso = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        paymentStatus: 'paid',
        paymentConfirmedAt: nowIso,
        paymentConfirmedBy: actorUid,
        updatedAt: serverTimestamp(),
      });

      if (recordInCash) {
        await cashRegisterService
          .recordConfirmedOrderPayment({
            order: { ...order, paymentStatus: 'paid' },
            actorUid,
            actorName,
            sessionId,
          })
          .catch(() => undefined);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  },

  async markOrderPrinted(orderId: string): Promise<void> {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        printedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
    }
  },

  async recordOrderInMonthlySummary(order: Order): Promise<boolean> {
    if (!isOrderFinished(order.status)) return false;

    const monthKey = toMonthKey(order.createdAt);
    const summaryRef = doc(db, 'monthlyRevenueSummaries', monthKey);
    const settledRef = doc(db, 'monthlyRevenueSummaries', monthKey, 'settledOrders', order.id);

    try {
      let didSettle = false;
      await runTransaction(db, async (tx) => {
        const [settledSnap, summarySnap] = await Promise.all([
          tx.get(settledRef),
          tx.get(summaryRef),
        ]);
        if (settledSnap.exists()) {
          return;
        }

        const currentSummary = summarySnap.exists()
          ? mapMonthlySummaryDoc(monthKey, summarySnap.data())
          : null;
        const nextSummary = applyOrderToMonthlySummary(currentSummary, order, monthKey);
        const { updatedAt: _omitUpdatedAt, ...numericFields } = nextSummary;

        if (summarySnap.exists()) {
          const { monthKey: _omitMonthKey, ...updateFields } = numericFields;
          tx.update(summaryRef, {
            ...updateFields,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(summaryRef, {
            ...numericFields,
            updatedAt: serverTimestamp(),
          });
        }

        tx.set(settledRef, {
          orderId: order.id,
          monthKey,
          trackingCode: order.trackingCode,
          status: order.status,
          paymentMethod: order.paymentMethod,
          subtotal: Number(order.subtotal ?? 0),
          discount: Number(order.discount ?? 0),
          deliveryFee: Number(order.deliveryFee ?? 0),
          total: Number(order.total ?? 0),
          orderCreatedAt: order.createdAt,
          recordedAt: serverTimestamp(),
        });
        didSettle = true;
      });
      return didSettle;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `monthlyRevenueSummaries/${monthKey}`);
    }
  },

  async syncAndPurgeFinishedOrders(
    actorUid: string
  ): Promise<{ settledCount: number; purgedCount: number }> {
    if (activeSyncPromise) return activeSyncPromise;

    activeSyncPromise = (async () => {
      let settledCount = 0;
      let purgedCount = 0;

      const snap = await getDocs(
        query(
          collection(db, 'orders'),
          where('status', 'in', FINISHED_ORDER_STATUSES),
          limit(200)
        )
      );

      const now = Date.now();
      for (const docSnap of snap.docs) {
        const order = mapOrderDoc(docSnap.id, docSnap.data());
        const settledNow = await this.recordOrderInMonthlySummary(order);
        if (settledNow) settledCount += 1;

        if (!isFinishedOrderExpired(order, now)) {
          continue;
        }

        const monthKey = toMonthKey(order.createdAt);
        const settledRef = doc(db, 'monthlyRevenueSummaries', monthKey, 'settledOrders', order.id);
        const settledCheck = await getDoc(settledRef);
        if (!settledCheck.exists()) {
          continue;
        }

        const batch = writeBatch(db);
        batch.delete(doc(db, 'orders', order.id));

        if (order.trackingToken) {
          const trackingRef = doc(db, 'orderTracking', order.trackingToken);
          const trackingSnap = await getDoc(trackingRef);
          if (
            trackingSnap.exists() &&
            isOrderFinished(String(trackingSnap.data().status ?? '') as OrderStatus)
          ) {
            batch.delete(trackingRef);
          }
        }

        batch.set(doc(db, 'auditLogs', createId('log')), {
          actorUid,
          action: 'order.retention.purge',
          targetType: 'order',
          targetId: order.id,
          summary: `Pedido finalizado ${order.trackingCode} apagado após 7 dias (valores preservados em ${monthKey})`,
          createdAt: serverTimestamp(),
        });

        await batch.commit();
        purgedCount += 1;
      }

      return { settledCount, purgedCount };
    })().finally(() => {
      activeSyncPromise = null;
    });

    return activeSyncPromise;
  },

  async cancelOrderByCustomer(order: Order, userId: string, reason = 'Cancelado pelo cliente'): Promise<void> {
    if (!['received', 'accepted'].includes(order.status)) {
      throw new Error('Pedidos já em preparação não podem ser cancelados online.');
    }
    const nowIso = new Date().toISOString();
    const nextHistory = [
      ...order.statusHistory,
      { status: 'cancelled' as const, changedAt: nowIso, changedBy: userId, reason },
    ];
    const trackingHistory = nextHistory.map((h) => ({
      status: h.status,
      changedAt: h.changedAt,
      ...(h.reason ? { reason: h.reason } : {}),
    }));

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'orders', order.id), {
        status: 'cancelled',
        statusHistory: nextHistory,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'orderTracking', order.trackingToken), {
        status: 'cancelled',
        statusHistory: trackingHistory,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  },
};
