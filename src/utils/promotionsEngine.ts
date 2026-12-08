import { calculateCouponDiscount } from './pricing.js';
import type { CartItem, Combo, Coupon, Product, Promotion } from '../types/domain';

export interface EvaluatedPromotionsResult {
  comboDiscount: number;
  promoDiscount: number;
  couponDiscount: number;
  totalDiscount: number;
  appliedComboIds: string[];
  appliedPromotionIds: string[];
  appliedCouponCode?: string;
}

export function isWithinScheduleWindow(
  params: { startsAt?: string; endsAt?: string; daysOfWeek?: number[] },
  now = new Date()
): boolean {
  const nowMs = now.getTime();
  if (params.startsAt) {
    const startMs = new Date(params.startsAt).getTime();
    if (!Number.isNaN(startMs) && nowMs < startMs) return false;
  }
  if (params.endsAt) {
    const endMs = new Date(params.endsAt).getTime();
    if (!Number.isNaN(endMs) && nowMs > endMs) return false;
  }
  if (Array.isArray(params.daysOfWeek) && params.daysOfWeek.length > 0) {
    if (!params.daysOfWeek.includes(now.getDay())) return false;
  }
  return true;
}

export function isComboAvailableNow(combo: Combo, now = new Date()): boolean {
  if (!combo.active) return false;
  if (combo.usedCount >= combo.maxUses) return false;
  return isWithinScheduleWindow({ startsAt: combo.startsAt, endsAt: combo.endsAt }, now);
}

export function isPromotionEligibleNow(
  promo: Promotion,
  subtotal: number,
  now = new Date()
): boolean {
  if (!promo.active) return false;
  if (promo.usedCount >= promo.maxUses) return false;
  if (subtotal < promo.minOrderValue) return false;
  return isWithinScheduleWindow(
    { startsAt: promo.startsAt, endsAt: promo.endsAt, daysOfWeek: promo.daysOfWeek },
    now
  );
}

function round2(n: number): number {
  return Number((Number(n) || 0).toFixed(2));
}

export function computePromotionBenefit(
  promo: Promotion,
  items: CartItem[],
  productsById: Map<string, Product>,
  subtotal: number,
  now = new Date()
): number {
  if (!isPromotionEligibleNow(promo, subtotal, now)) return 0;

  if (promo.type === 'percentage') {
    return round2(Math.min(subtotal, Math.max(0, (subtotal * promo.value) / 100)));
  }

  if (promo.type === 'fixed') {
    return round2(Math.min(subtotal, Math.max(0, promo.value)));
  }

  if (promo.type === 'product') {
    const targets = new Set(promo.targetProductIds);
    const eligibleSubtotal = items.reduce((acc, item) => {
      if (targets.has(item.productId)) {
        return acc + item.unitPrice * item.quantity;
      }
      return acc;
    }, 0);
    if (eligibleSubtotal <= 0) return 0;
    return round2(Math.min(eligibleSubtotal, (eligibleSubtotal * promo.value) / 100));
  }

  if (promo.type === 'category') {
    const targets = new Set(promo.targetCategoryIds);
    const eligibleSubtotal = items.reduce((acc, item) => {
      const prod = productsById.get(item.productId);
      if (prod && targets.has(prod.categoryId)) {
        return acc + item.unitPrice * item.quantity;
      }
      return acc;
    }, 0);
    if (eligibleSubtotal <= 0) return 0;
    return round2(Math.min(eligibleSubtotal, (eligibleSubtotal * promo.value) / 100));
  }

  return 0;
}

export function evaluatePromotionsAndCombos(params: {
  items: CartItem[];
  products: Product[];
  combos: Combo[];
  promotions: Promotion[];
  subtotal: number;
  coupon?: Coupon | null;
  now?: Date;
}): EvaluatedPromotionsResult {
  const { items, products, combos, promotions, subtotal, coupon, now = new Date() } = params;
  const productsById = new Map(products.map((p) => [p.id, p]));

  // 1. Combos explicitamente presentes no carrinho (comboId) recebem diferença entre soma normal e promoPrice se aplicável
  let comboDiscount = 0;
  const appliedComboIds = new Set<string>();

  const combosById = new Map(combos.map((c) => [c.id, c]));
  const comboQtyMap = new Map<string, number>();
  for (const item of items) {
    if (item.comboId) {
      comboQtyMap.set(item.comboId, (comboQtyMap.get(item.comboId) ?? 0) + item.quantity);
    }
  }

  for (const [comboId, totalUnits] of comboQtyMap.entries()) {
    const combo = combosById.get(comboId);
    if (!combo || !isComboAvailableNow(combo, now)) continue;
    const expectedUnitsPerCombo = Math.max(
      1,
      combo.items.reduce((acc, ci) => acc + Math.max(1, ci.quantity), 0)
    );
    const comboSets = Math.floor(totalUnits / expectedUnitsPerCombo);
    if (comboSets <= 0) continue;
    const savingPerCombo = Math.max(0, combo.regularPrice - combo.promoPrice);
    if (savingPerCombo > 0) {
      comboDiscount = round2(comboDiscount + savingPerCombo * comboSets);
      appliedComboIds.add(combo.id);
    }
  }

  const afterCombosSubtotal = Math.max(0, round2(subtotal - comboDiscount));

  // 2. Avalia cupom e promoções automáticas evitando empilhamento indevido
  const couponDisc = calculateCouponDiscount(afterCombosSubtotal, coupon);
  const stackablePromos: Array<{ promo: Promotion; benefit: number }> = [];
  const exclusivePromos: Array<{ promo: Promotion; benefit: number }> = [];

  for (const promo of promotions) {
    const benefit = computePromotionBenefit(promo, items, productsById, afterCombosSubtotal, now);
    if (benefit <= 0) continue;
    if (promo.stackable) stackablePromos.push({ promo, benefit });
    else exclusivePromos.push({ promo, benefit });
  }

  const bestExclusive = exclusivePromos.sort((a, b) => b.benefit - a.benefit)[0];
  const combinedStackableBenefit = round2(
    Math.min(
      afterCombosSubtotal,
      stackablePromos.reduce((acc, p) => acc + p.benefit, 0)
    )
  );

  // Se o cliente informou um cupom válido, respeita o cupom + stackables se maior ou se exclusive não supera
  let promoDiscount: number;
  let finalCouponDiscount = couponDisc;
  let appliedPromotionIds: string[];
  let appliedCouponCode = coupon && couponDisc > 0 ? coupon.code : undefined;

  if (bestExclusive && bestExclusive.benefit > round2(combinedStackableBenefit + couponDisc)) {
    // Promoção exclusiva mais vantajosa substitui cupom/outras para proteger contra empilhamento
    promoDiscount = bestExclusive.benefit;
    finalCouponDiscount = 0;
    appliedCouponCode = undefined;
    appliedPromotionIds = [bestExclusive.promo.id];
  } else {
    promoDiscount = Math.min(
      Math.max(0, round2(afterCombosSubtotal - finalCouponDiscount)),
      combinedStackableBenefit
    );
    appliedPromotionIds = stackablePromos.map((p) => p.promo.id);
  }

  const totalDiscount = round2(
    Math.min(subtotal, comboDiscount + promoDiscount + finalCouponDiscount)
  );

  return {
    comboDiscount: round2(comboDiscount),
    promoDiscount: round2(promoDiscount),
    couponDiscount: round2(finalCouponDiscount),
    totalDiscount,
    appliedComboIds: Array.from(appliedComboIds),
    appliedPromotionIds,
    appliedCouponCode,
  };
}
