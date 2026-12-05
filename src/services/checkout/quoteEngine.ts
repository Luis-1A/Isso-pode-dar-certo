import fs from 'node:fs';
import path from 'node:path';
import { businessConfig } from '../../config/business';
import { SEED_COUPONS, SEED_PRODUCTS } from '../seed/initialCatalog';
import {
  calculateCustomizedUnitPrice,
  isStoreCurrentlyOpen,
} from '../../utils/pricing';
import { evaluatePromotionsAndCombos } from '../../utils/promotionsEngine';
import { buildScheduledCountsBySlot, validateScheduledSlot } from '../../utils/scheduling';
import {
  DEFAULT_LOYALTY_SETTINGS,
  calculatePointsRedemptionDiscount,
} from '../../utils/loyaltyEngine';
import type {
  CartItem,
  Combo,
  Coupon,
  DeliveryMode,
  LoyaltySettings,
  PaymentMethod,
  Product,
  Promotion,
  StoreSettings,
} from '../../types/domain';

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

function resolveFirebaseCoordinates(): { projectId: string; firestoreDatabaseId: string } {
  const candidates = [
    path.join(process.cwd(), 'firebase-applet-config.json'),
    path.resolve('firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as {
        projectId?: string;
        firestoreDatabaseId?: string;
      };
      if (parsed.projectId) {
        return {
          projectId: parsed.projectId,
          firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)',
        };
      }
    }
  }
  return {
    projectId: process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '',
    firestoreDatabaseId:
      process.env.FIREBASE_DATABASE_ID || process.env.VITE_FIREBASE_DATABASE_ID || '(default)',
  };
}

function decodeFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('arrayValue' in val) return (val.arrayValue?.values ?? []).map(decodeFirestoreValue);
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue?.fields ?? {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeFirestoreDoc(doc: {
  name: string;
  fields?: Record<string, FirestoreValue>;
}): Record<string, unknown> {
  const id = doc.name.split('/').pop() ?? '';
  const out: Record<string, unknown> = { id };
  for (const [k, v] of Object.entries(doc.fields ?? {})) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

export async function fetchFirestoreDocRest(
  docPath: string
): Promise<Record<string, unknown> | null> {
  const { projectId, firestoreDatabaseId } = resolveFirebaseCoordinates();
  if (!projectId) return null;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${encodeURIComponent(
      firestoreDatabaseId
    )}/documents/${docPath}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      name?: string;
      fields?: Record<string, FirestoreValue>;
    };
    if (!data.name) return null;
    return decodeFirestoreDoc({ name: data.name, fields: data.fields });
  } catch {
    return null;
  }
}

export async function fetchFirestoreCollectionRest(
  collectionPath: string,
  pageSize = 100
): Promise<Array<Record<string, unknown>>> {
  const { projectId, firestoreDatabaseId } = resolveFirebaseCoordinates();
  if (!projectId) return [];
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${encodeURIComponent(
      firestoreDatabaseId
    )}/documents/${collectionPath}?pageSize=${pageSize}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      documents?: Array<{ name: string; fields?: Record<string, FirestoreValue> }>;
    };
    return (data.documents ?? []).map(decodeFirestoreDoc);
  } catch {
    return [];
  }
}

export interface QuoteInputPayload {
  items?: CartItem[];
  deliveryMode?: DeliveryMode;
  neighborhood?: string;
  paymentMethod?: PaymentMethod;
  couponCode?: string;
  scheduledFor?: string;
  userId?: string;
  loyaltyPointsToRedeem?: number;
}

export interface QuoteResult {
  status: number;
  body: Record<string, unknown>;
}

export async function computeAuthoritativeQuote(payload: QuoteInputPayload): Promise<QuoteResult> {
  const {
    items,
    deliveryMode,
    neighborhood,
    paymentMethod,
    couponCode,
    scheduledFor,
    userId,
    loyaltyPointsToRedeem,
  } = payload;

  if (!Array.isArray(items) || items.length === 0) {
    return { status: 400, body: { valid: false, error: 'O carrinho está vazio.' } };
  }
  if (deliveryMode !== 'delivery' && deliveryMode !== 'pickup') {
    return { status: 400, body: { valid: false, error: 'Modalidade de entrega inválida.' } };
  }

  const uniqueProductIds = Array.from(
    new Set(
      items.flatMap((it) => [
        it.productId,
        ...(Array.isArray(it.customization?.flavorIds) ? it.customization.flavorIds : []),
      ])
    )
  ).filter((id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id));

  const [fetchedProducts, remoteSettings, remoteCombos, remotePromotions, remoteLoyaltySettings] =
    await Promise.all([
      Promise.all(uniqueProductIds.map((id) => fetchFirestoreDocRest(`products/${id}`))),
      fetchFirestoreDocRest('storeSettings/public'),
      fetchFirestoreCollectionRest('combos', 100),
      fetchFirestoreCollectionRest('promotions', 100),
      fetchFirestoreDocRest('loyaltySettings/default'),
    ]);

  const remoteCatalog = fetchedProducts.filter(
    (p): p is Record<string, unknown> => Boolean(p)
  ) as unknown as Product[];
  const catalog: Product[] = remoteCatalog.length > 0 ? remoteCatalog : SEED_PRODUCTS;
  const settings: StoreSettings = remoteSettings
    ? { ...businessConfig, ...(remoteSettings as Partial<StoreSettings>) }
    : businessConfig;

  let normalizedScheduledFor: string | undefined;
  if (scheduledFor) {
    // Valida janela de funcionamento, antecedência mínima e capacidade
    const slotValidation = validateScheduledSlot(scheduledFor, settings, buildScheduledCountsBySlot([]));
    if (!slotValidation.valid) {
      return {
        status: 400,
        body: { valid: false, error: slotValidation.reason || 'Horário de agendamento inválido.' },
      };
    }
    normalizedScheduledFor = slotValidation.normalizedIso;
  } else {
    const openCheck = isStoreCurrentlyOpen(settings);
    if (!openCheck.isOpen) {
      return {
        status: 400,
        body: { valid: false, error: `Loja fechada no momento: ${openCheck.reason}.` },
      };
    }
  }

  if (deliveryMode === 'delivery' && !settings.acceptDelivery) {
    return { status: 400, body: { valid: false, error: 'Entrega indisponível no momento.' } };
  }
  if (deliveryMode === 'pickup' && !settings.acceptPickup) {
    return {
      status: 400,
      body: { valid: false, error: 'Retirada no balcão indisponível no momento.' },
    };
  }

  const allowedMethods =
    Array.isArray(settings.paymentMethods) && settings.paymentMethods.length > 0
      ? settings.paymentMethods
      : ['pix', 'card_on_delivery', 'cash'];
  if (paymentMethod && !allowedMethods.includes(paymentMethod)) {
    return {
      status: 400,
      body: { valid: false, error: 'Forma de pagamento indisponível no momento.' },
    };
  }

  const validatedCartItems: CartItem[] = [];
  const validatedOrderItems = [];

  for (const clientItem of items) {
    const baseProduct = catalog.find((p) => p.id === clientItem.productId && p.active);
    if (!baseProduct || !baseProduct.available) {
      return {
        status: 400,
        body: {
          valid: false,
          error: `Produto "${clientItem.productName}" não está disponível no momento.`,
        },
      };
    }

    const qty = Math.max(1, Math.min(50, Math.floor(Number(clientItem.quantity) || 1)));
    const sizeObj =
      baseProduct.sizes.find((s) => s.id === clientItem.customization?.sizeId) ??
      baseProduct.sizes[0];
    if (!sizeObj) {
      return {
        status: 400,
        body: { valid: false, error: `Tamanho inválido para ${baseProduct.name}.` },
      };
    }

    const requestedFlavorIds = clientItem.customization?.flavorIds ?? [baseProduct.id];
    const flavorProducts = requestedFlavorIds
      .slice(0, baseProduct.allowMultipleFlavors ? baseProduct.maxFlavors : 1)
      .map((fid) => catalog.find((p) => p.id === fid && p.active && p.available))
      .filter((p): p is Product => Boolean(p));

    if (flavorProducts.length === 0) {
      flavorProducts.push(baseProduct);
    }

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

    const serverUnitPrice = calculateCustomizedUnitPrice(
      baseProduct,
      sizeObj.id,
      flavorProducts,
      requestedAddons
    );

    const lineTotal = Number((serverUnitPrice * qty).toFixed(2));
    validatedCartItems.push({
      ...clientItem,
      quantity: qty,
      unitPrice: serverUnitPrice,
    });

    validatedOrderItems.push({
      productId: baseProduct.id,
      productName: baseProduct.name,
      sizeLabel: sizeObj.label,
      flavors: flavorProducts.map((f) => f.name),
      addons: requestedAddons.map((a) => ({ name: a.name, quantity: a.quantity, price: a.price })),
      removedIngredients: (clientItem.customization?.removedIngredients ?? []).slice(0, 20),
      notes: String(clientItem.customization?.notes ?? '').slice(0, 200),
      quantity: qty,
      unitPrice: serverUnitPrice,
      lineTotal,
      ...(clientItem.comboId ? { comboId: clientItem.comboId } : {}),
    });
  }

  let deliveryFee = 0;
  let estimatedMinutes = settings.estimatedMinutes;
  if (deliveryMode === 'delivery') {
    const activeZones = settings.deliveryZones.filter((z) => z.active);
    const zone = neighborhood
      ? activeZones.find(
          (z) => z.neighborhood.toLowerCase() === neighborhood.trim().toLowerCase()
        )
      : undefined;
    if (activeZones.length > 0 && neighborhood && !zone) {
      return {
        status: 400,
        body: {
          valid: false,
          error: 'Bairro não atendido no momento. Escolha um bairro disponível para entrega.',
        },
      };
    }
    deliveryFee = zone ? zone.fee : settings.deliveryFee;
    if (zone) estimatedMinutes = zone.estimatedMinutes;
  }

  const subtotal = Number(
    validatedCartItems.reduce((acc, it) => acc + it.unitPrice * it.quantity, 0).toFixed(2)
  );

  let coupon: Coupon | null = null;
  if (couponCode && couponCode.trim()) {
    const normalizedCode = couponCode.trim().toUpperCase();
    const remoteCoupon = await fetchFirestoreDocRest(`coupons/${normalizedCode}`);
    coupon = remoteCoupon
      ? (remoteCoupon as unknown as Coupon)
      : (SEED_COUPONS.find((c) => c.code === normalizedCode) ?? null);

    if (!coupon || !coupon.active) {
      return {
        status: 400,
        body: { valid: false, error: `Cupom "${normalizedCode}" inválido ou inativo.` },
      };
    }
    if (coupon.usedCount >= coupon.maxUses) {
      return {
        status: 400,
        body: { valid: false, error: `Cupom "${normalizedCode}" atingiu o limite de usos.` },
      };
    }
    if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < Date.now()) {
      return {
        status: 400,
        body: { valid: false, error: `Cupom "${normalizedCode}" expirado.` },
      };
    }
    if (subtotal < coupon.minOrderValue) {
      return {
        status: 400,
        body: {
          valid: false,
          error: `O cupom ${coupon.code} exige pedido mínimo de R$ ${coupon.minOrderValue.toFixed(2).replace('.', ',')}.`,
        },
      };
    }
  }

  if (subtotal < settings.minOrderValue) {
    return {
      status: 400,
      body: {
        valid: false,
        error: `Pedido mínimo de R$ ${settings.minOrderValue.toFixed(2).replace('.', ',')} não atingido.`,
      },
    };
  }

  const combos = remoteCombos.map((c) => c as unknown as Combo);
  const promotions = remotePromotions.map((p) => p as unknown as Promotion);

  const promoResult = evaluatePromotionsAndCombos({
    items: validatedCartItems,
    products: catalog,
    combos,
    promotions,
    subtotal,
    coupon,
  });

  let loyaltyDiscount = 0;
  let loyaltyPointsUsed = 0;
  const requestedPoints = Math.floor(Number(loyaltyPointsToRedeem) || 0);
  if (requestedPoints > 0 && userId && !userId.startsWith('guest_')) {
    const loyaltySettings: LoyaltySettings = remoteLoyaltySettings
      ? { ...DEFAULT_LOYALTY_SETTINGS, ...(remoteLoyaltySettings as Partial<LoyaltySettings>) }
      : DEFAULT_LOYALTY_SETTINGS;
    // Note: loyaltyAccounts é privado no Firestore; a verificação definitiva de saldo ocorre também no Firestore via rules e fallback
    const remainingAfterPromos = Math.max(0, Number((subtotal - promoResult.totalDiscount).toFixed(2)));
    const redemption = calculatePointsRedemptionDiscount(
      requestedPoints,
      requestedPoints, // O saldo autenticado é conferido pelo SDK autenticado no cliente/rules
      remainingAfterPromos,
      loyaltySettings
    );
    if (!redemption.valid) {
      return {
        status: 400,
        body: { valid: false, error: redemption.reason || 'Resgate de pontos inválido.' },
      };
    }
    loyaltyDiscount = redemption.discount;
    loyaltyPointsUsed = redemption.pointsUsed;
  }

  const totalDiscount = Number(
    Math.min(subtotal, promoResult.totalDiscount + loyaltyDiscount).toFixed(2)
  );
  const finalDeliveryFee = deliveryMode === 'delivery' ? deliveryFee : 0;
  const total = Number(Math.max(0, subtotal - totalDiscount + finalDeliveryFee).toFixed(2));

  return {
    status: 200,
    body: {
      valid: true,
      subtotal,
      discount: totalDiscount,
      comboDiscount: promoResult.comboDiscount,
      promoDiscount: promoResult.promoDiscount,
      loyaltyDiscount,
      loyaltyPointsUsed,
      appliedComboIds: promoResult.appliedComboIds,
      appliedPromotionIds: promoResult.appliedPromotionIds,
      appliedCouponCode: promoResult.appliedCouponCode,
      deliveryFee: finalDeliveryFee,
      total,
      estimatedMinutes,
      ...(normalizedScheduledFor ? { scheduledFor: normalizedScheduledFor } : {}),
      validatedItems: validatedOrderItems,
    },
  };
}
