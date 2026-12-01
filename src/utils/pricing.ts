import type {
  CartItem,
  Coupon,
  DeliveryMode,
  OrderStatus,
  Product,
  StoreSettings,
} from '../types/domain';

export const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  received: ['accepted', 'refused', 'cancelled'],
  accepted: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['out_for_delivery', 'delivered', 'cancelled'],
  out_for_delivery: ['delivered', 'cancelled'],
  delivered: [],
  refused: [],
  cancelled: [],
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  received: 'Recebido',
  accepted: 'Aceito',
  preparing: 'Em preparação',
  ready: 'Pronto',
  out_for_delivery: 'Saiu para entrega',
  delivered: 'Entregue',
  refused: 'Recusado',
  cancelled: 'Cancelado',
};

export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return false;
  return ALLOWED_ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

export function buildCartItemKey(
  productId: string,
  sizeId: string,
  flavorIds: string[],
  addons: Array<{ id: string; quantity: number }>,
  removedIngredients: string[],
  notes: string
): string {
  const sortedFlavors = [...flavorIds].sort().join(',');
  const sortedAddons = [...addons]
    .filter((a) => a.quantity > 0)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((a) => `${a.id}:${a.quantity}`)
    .join(',');
  const sortedRemoved = [...removedIngredients].sort().join(',');
  return `${productId}|${sizeId}|${sortedFlavors}|${sortedAddons}|${sortedRemoved}|${notes.trim()}`;
}

export function calculateCustomizedUnitPrice(
  baseProduct: Product,
  sizeId: string,
  flavorProducts: Product[],
  addons: Array<{ id: string; quantity: number }>
): number {
  const selectedFlavors = flavorProducts.length > 0 ? flavorProducts : [baseProduct];
  const sizePrices = selectedFlavors.map((flavor) => {
    const matchedSize = flavor.sizes.find((s) => s.id === sizeId);
    return matchedSize ? matchedSize.price : flavor.basePrice;
  });

  let baseSizePrice = sizePrices[0] ?? baseProduct.basePrice;
  if (selectedFlavors.length > 1) {
    if (baseProduct.flavorPricingRule === 'average') {
      baseSizePrice = sizePrices.reduce((acc, p) => acc + p, 0) / sizePrices.length;
    } else {
      baseSizePrice = Math.max(...sizePrices);
    }
  }

  const addonsTotal = addons.reduce((acc, item) => {
    const addonDef = baseProduct.addons.find((a) => a.id === item.id);
    if (!addonDef || item.quantity <= 0) return acc;
    const clampedQty = Math.min(item.quantity, addonDef.maxQty);
    return acc + addonDef.price * clampedQty;
  }, 0);

  return Number((baseSizePrice + addonsTotal).toFixed(2));
}

export function calculateCouponDiscount(subtotal: number, coupon: Coupon | null | undefined): number {
  if (!coupon || !coupon.active) return 0;
  if (coupon.usedCount >= coupon.maxUses) return 0;
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < Date.now()) return 0;
  if (subtotal < coupon.minOrderValue) return 0;

  const rawDiscount =
    coupon.discountType === 'percentage'
      ? (subtotal * coupon.value) / 100
      : coupon.value;

  return Number(Math.min(subtotal, Math.max(0, rawDiscount)).toFixed(2));
}

export function calculateCartTotals(
  items: CartItem[],
  deliveryMode: DeliveryMode,
  deliveryFee: number,
  coupon?: Coupon | null
): {
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
} {
  const subtotal = Number(
    items.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0).toFixed(2)
  );
  const discount = calculateCouponDiscount(subtotal, coupon);
  const effectiveFee = deliveryMode === 'delivery' && items.length > 0 ? deliveryFee : 0;
  const total = Number(Math.max(0, subtotal - discount + effectiveFee).toFixed(2));

  return {
    subtotal,
    discount,
    deliveryFee: effectiveFee,
    total,
  };
}

export function isStoreCurrentlyOpen(settings: StoreSettings, now = new Date()): {
  isOpen: boolean;
  reason: string;
} {
  if (settings.isOpenOverride === 'open') {
    return { isOpen: true, reason: 'Aberta agora' };
  }
  if (settings.isOpenOverride === 'closed') {
    return { isOpen: false, reason: 'Fechada temporariamente pelo estabelecimento' };
  }

  const day = now.getDay();
  const schedule = settings.openingHours.find((h) => h.dayOfWeek === day);
  if (!schedule || schedule.closed) {
    return { isOpen: false, reason: 'Fechada hoje conforme horário de funcionamento' };
  }

  const [openH, openM] = schedule.openTime.split(':').map(Number);
  const [closeH, closeM] = schedule.closeTime.split(':').map(Number);
  const currentMins = now.getHours() * 60 + now.getMinutes();
  const openMins = openH * 60 + openM;
  const closeMins = closeH * 60 + closeM;

  const isOpen =
    closeMins >= openMins
      ? currentMins >= openMins && currentMins <= closeMins
      : currentMins >= openMins || currentMins <= closeMins;

  return isOpen
    ? { isOpen: true, reason: `Aberta até ${schedule.closeTime}` }
    : { isOpen: false, reason: `Abre às ${schedule.openTime}` };
}
