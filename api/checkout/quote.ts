import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

interface ProductSize {
  id: string;
  label: string;
  price: number;
}

interface ProductAddon {
  id: string;
  name: string;
  price: number;
  maxQty: number;
}

interface ProductRecord {
  id: string;
  name: string;
  basePrice: number;
  active: boolean;
  available: boolean;
  allowMultipleFlavors: boolean;
  maxFlavors: number;
  flavorPricingRule: 'highest' | 'average';
  sizes: ProductSize[];
  addons: ProductAddon[];
}

interface CouponRecord {
  code: string;
  discountType: 'percentage' | 'fixed';
  value: number;
  minOrderValue: number;
  maxUses: number;
  usedCount: number;
  active: boolean;
  expiresAt?: string;
}

interface DeliveryZoneRecord {
  neighborhood: string;
  fee: number;
  estimatedMinutes: number;
  active: boolean;
}

interface OpeningHourRecord {
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  closed: boolean;
}

interface SettingsRecord {
  minOrderValue: number;
  deliveryFee: number;
  estimatedMinutes: number;
  isOpenOverride: 'auto' | 'open' | 'closed';
  acceptPickup: boolean;
  acceptDelivery: boolean;
  deliveryZones: DeliveryZoneRecord[];
  openingHours: OpeningHourRecord[];
}

interface ClientItem {
  productId: string;
  productName?: string;
  quantity?: number;
  customization?: {
    sizeId?: string;
    flavorIds?: string[];
    addons?: Array<{ id: string; quantity: number }>;
    removedIngredients?: string[];
    notes?: string;
  };
}

interface QuotePayload {
  items?: ClientItem[];
  deliveryMode?: 'delivery' | 'pickup';
  neighborhood?: string;
  couponCode?: string;
  scheduledFor?: string;
}

const DEFAULT_SETTINGS: SettingsRecord = {
  minOrderValue: 25,
  deliveryFee: 8,
  estimatedMinutes: 38,
  isOpenOverride: 'open',
  acceptPickup: true,
  acceptDelivery: true,
  deliveryZones: [
    { neighborhood: 'Centro (Demo)', fee: 6, estimatedMinutes: 30, active: true },
    { neighborhood: 'Vila Nova (Demo)', fee: 8, estimatedMinutes: 40, active: true },
    { neighborhood: 'Jardim Central (Demo)', fee: 9.5, estimatedMinutes: 45, active: true },
    { neighborhood: 'Zona Sul (Demo)', fee: 11, estimatedMinutes: 50, active: true },
  ],
  openingHours: [
    { dayOfWeek: 0, openTime: '18:00', closeTime: '23:30', closed: false },
    { dayOfWeek: 1, openTime: '18:00', closeTime: '23:00', closed: true },
    { dayOfWeek: 2, openTime: '18:00', closeTime: '23:00', closed: false },
    { dayOfWeek: 3, openTime: '18:00', closeTime: '23:00', closed: false },
    { dayOfWeek: 4, openTime: '18:00', closeTime: '23:30', closed: false },
    { dayOfWeek: 5, openTime: '18:00', closeTime: '23:59', closed: false },
    { dayOfWeek: 6, openTime: '18:00', closeTime: '23:59', closed: false },
  ],
};

const FALLBACK_COUPONS: CouponRecord[] = [
  {
    code: 'SUAS10',
    discountType: 'percentage',
    value: 10,
    minOrderValue: 35,
    maxUses: 500,
    usedCount: 0,
    active: true,
  },
];

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<QuotePayload> {
  if (req.body && typeof req.body === 'object') {
    return req.body as QuotePayload;
  }
  if (typeof req.body === 'string') {
    return req.body.trim() ? (JSON.parse(req.body) as QuotePayload) : {};
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as QuotePayload;
}

function resolveFirebaseCoordinates(): { projectId: string; firestoreDatabaseId: string } {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__dirname, '../../firebase-applet-config.json'),
    path.resolve('firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    try {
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
    } catch {
      // continue to next candidate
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
    for (const [k, v] of Object.entries(val.mapValue?.fields ?? {})) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeFirestoreDoc(doc: { name: string; fields?: Record<string, FirestoreValue> }): Record<string, unknown> {
  const id = doc.name.split('/').pop() ?? '';
  const out: Record<string, unknown> = { id };
  for (const [k, v] of Object.entries(doc.fields ?? {})) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}


async function fetchFirestoreDoc(docPath: string): Promise<Record<string, unknown> | null> {
  const { projectId, firestoreDatabaseId } = resolveFirebaseCoordinates();
  if (!projectId) return null;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/${docPath}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as { name?: string; fields?: Record<string, FirestoreValue> };
    if (!data.name) return null;
    return decodeFirestoreDoc({ name: data.name, fields: data.fields });
  } catch {
    return null;
  }
}

function isOpen(settings: SettingsRecord): { isOpen: boolean; reason: string } {
  if (settings.isOpenOverride === 'open') return { isOpen: true, reason: 'Aberta agora' };
  if (settings.isOpenOverride === 'closed') {
    return { isOpen: false, reason: 'Fechada temporariamente pelo estabelecimento' };
  }
  const now = new Date();
  const schedule = settings.openingHours.find((h) => h.dayOfWeek === now.getDay());
  if (!schedule || schedule.closed) {
    return { isOpen: false, reason: 'Fechada hoje conforme horário de funcionamento' };
  }
  const [openH, openM] = schedule.openTime.split(':').map(Number);
  const [closeH, closeM] = schedule.closeTime.split(':').map(Number);
  const currentMins = now.getHours() * 60 + now.getMinutes();
  const openMins = openH * 60 + openM;
  const closeMins = closeH * 60 + closeM;
  const ok =
    closeMins >= openMins
      ? currentMins >= openMins && currentMins <= closeMins
      : currentMins >= openMins || currentMins <= closeMins;
  return ok
    ? { isOpen: true, reason: `Aberta até ${schedule.closeTime}` }
    : { isOpen: false, reason: `Abre às ${schedule.openTime}` };
}

export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { valid: false, error: 'Método não permitido.' });
    return;
  }

  try {
    const payload = await readJsonBody(req);
    const { items, deliveryMode, neighborhood, couponCode, scheduledFor } = payload;

    if (!Array.isArray(items) || items.length === 0) {
      sendJson(res, 400, { valid: false, error: 'O carrinho está vazio.' });
      return;
    }
    if (deliveryMode !== 'delivery' && deliveryMode !== 'pickup') {
      sendJson(res, 400, { valid: false, error: 'Modalidade de entrega inválida.' });
      return;
    }

    const uniqueProductIds = Array.from(
      new Set(
        items.flatMap((it) => [
          it.productId,
          ...(Array.isArray(it.customization?.flavorIds) ? it.customization.flavorIds : []),
        ])
      )
    ).filter((id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id));

    const [fetchedProducts, remoteSettings] = await Promise.all([
      Promise.all(uniqueProductIds.map((id) => fetchFirestoreDoc(`products/${id}`))),
      fetchFirestoreDoc('storeSettings/public'),
    ]);

    const catalog = fetchedProducts.filter((p): p is Record<string, unknown> => Boolean(p)) as unknown as ProductRecord[];
    const settings: SettingsRecord = remoteSettings
      ? { ...DEFAULT_SETTINGS, ...(remoteSettings as Partial<SettingsRecord>) }
      : DEFAULT_SETTINGS;

    if (!scheduledFor) {
      const openCheck = isOpen(settings);
      if (!openCheck.isOpen) {
        sendJson(res, 400, {
          valid: false,
          error: `Loja fechada no momento: ${openCheck.reason}.`,
        });
        return;
      }
    }

    if (deliveryMode === 'delivery' && !settings.acceptDelivery) {
      sendJson(res, 400, { valid: false, error: 'Entrega indisponível no momento.' });
      return;
    }
    if (deliveryMode === 'pickup' && !settings.acceptPickup) {
      sendJson(res, 400, { valid: false, error: 'Retirada no balcão indisponível no momento.' });
      return;
    }

    if (catalog.length === 0) {
      sendJson(res, 503, {
        valid: false,
        error: 'Não foi possível carregar os produtos do pedido no momento.',
      });
      return;
    }

    let subtotal = 0;
    const validatedItems = [];

    for (const clientItem of items) {
      const baseProduct = catalog.find((p) => p.id === clientItem.productId && p.active);
      if (!baseProduct || !baseProduct.available) {
        sendJson(res, 400, {
          valid: false,
          error: `Produto "${clientItem.productName ?? clientItem.productId}" não está disponível no momento.`,
        });
        return;
      }

      const qty = Math.max(1, Math.min(50, Math.floor(Number(clientItem.quantity) || 1)));
      const sizes = Array.isArray(baseProduct.sizes) ? baseProduct.sizes : [];
      const sizeObj = sizes.find((s) => s.id === clientItem.customization?.sizeId) ?? sizes[0];
      if (!sizeObj) {
        sendJson(res, 400, { valid: false, error: `Tamanho inválido para ${baseProduct.name}.` });
        return;
      }

      const requestedFlavorIds = clientItem.customization?.flavorIds ?? [baseProduct.id];
      const maxFlavors = baseProduct.allowMultipleFlavors ? Math.max(1, baseProduct.maxFlavors || 2) : 1;
      const flavorProducts = requestedFlavorIds
        .slice(0, maxFlavors)
        .map((fid) => catalog.find((p) => p.id === fid && p.active && p.available))
        .filter((p): p is ProductRecord => Boolean(p));
      if (flavorProducts.length === 0) {
        flavorProducts.push(baseProduct);
      }

      const sizePrices = flavorProducts.map((f) => {
        const matched = (Array.isArray(f.sizes) ? f.sizes : []).find((s) => s.id === sizeObj.id);
        return matched ? Number(matched.price) : Number(f.basePrice);
      });

      let baseSizePrice = sizePrices[0] ?? Number(baseProduct.basePrice);
      if (flavorProducts.length > 1) {
        baseSizePrice =
          baseProduct.flavorPricingRule === 'average'
            ? sizePrices.reduce((acc, p) => acc + p, 0) / sizePrices.length
            : Math.max(...sizePrices);
      }

      const addonsList = Array.isArray(baseProduct.addons) ? baseProduct.addons : [];
      const requestedAddons = (clientItem.customization?.addons ?? [])
        .map((a) => {
          const def = addonsList.find((ad) => ad.id === a.id);
          if (!def || a.quantity <= 0) return null;
          return {
            name: def.name,
            price: Number(def.price),
            quantity: Math.min(Number(def.maxQty) || 1, Math.floor(a.quantity)),
          };
        })
        .filter((a): a is { name: string; price: number; quantity: number } => Boolean(a));

      const addonsTotal = requestedAddons.reduce((acc, a) => acc + a.price * a.quantity, 0);
      const unitPrice = Number((baseSizePrice + addonsTotal).toFixed(2));
      const lineTotal = Number((unitPrice * qty).toFixed(2));
      subtotal = Number((subtotal + lineTotal).toFixed(2));

      validatedItems.push({
        productId: baseProduct.id,
        productName: baseProduct.name,
        sizeLabel: sizeObj.label,
        flavors: flavorProducts.map((f) => f.name),
        addons: requestedAddons,
        removedIngredients: (clientItem.customization?.removedIngredients ?? []).slice(0, 20),
        notes: String(clientItem.customization?.notes ?? '').slice(0, 200),
        quantity: qty,
        unitPrice,
        lineTotal,
      });
    }

    let deliveryFee = 0;
    let estimatedMinutes = Number(settings.estimatedMinutes) || 38;
    if (deliveryMode === 'delivery') {
      const zones = Array.isArray(settings.deliveryZones) ? settings.deliveryZones : [];
      const zone = neighborhood
        ? zones.find(
            (z) => z.active && z.neighborhood.toLowerCase() === neighborhood.trim().toLowerCase()
          )
        : undefined;
      deliveryFee = zone ? Number(zone.fee) : Number(settings.deliveryFee) || 0;
      if (zone) estimatedMinutes = Number(zone.estimatedMinutes) || estimatedMinutes;
    }

    let discount = 0;
    let appliedCouponCode: string | undefined;
    if (couponCode && couponCode.trim()) {
      const normalizedCode = couponCode.trim().toUpperCase();
      const remoteCoupon = await fetchFirestoreDoc(`coupons/${normalizedCode}`);
      const coupon = remoteCoupon
        ? (remoteCoupon as unknown as CouponRecord)
        : (FALLBACK_COUPONS.find((c) => c.code === normalizedCode) ?? null);

      if (!coupon || !coupon.active) {
        sendJson(res, 400, { valid: false, error: `Cupom "${normalizedCode}" inválido ou inativo.` });
        return;
      }
      if (coupon.usedCount >= coupon.maxUses) {
        sendJson(res, 400, { valid: false, error: `Cupom "${normalizedCode}" atingiu o limite de usos.` });
        return;
      }
      if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < Date.now()) {
        sendJson(res, 400, { valid: false, error: `Cupom "${normalizedCode}" expirado.` });
        return;
      }
      if (subtotal < Number(coupon.minOrderValue)) {
        sendJson(res, 400, {
          valid: false,
          error: `O cupom ${coupon.code} exige pedido mínimo de R$ ${Number(coupon.minOrderValue).toFixed(2).replace('.', ',')}.`,
        });
        return;
      }

      const rawDiscount =
        coupon.discountType === 'percentage'
          ? (subtotal * Number(coupon.value)) / 100
          : Number(coupon.value);
      discount = Number(Math.min(subtotal, Math.max(0, rawDiscount)).toFixed(2));
      if (discount > 0) appliedCouponCode = coupon.code;
    }

    if (subtotal < Number(settings.minOrderValue)) {
      sendJson(res, 400, {
        valid: false,
        error: `Pedido mínimo de R$ ${Number(settings.minOrderValue).toFixed(2).replace('.', ',')} não atingido.`,
      });
      return;
    }

    const total = Number(Math.max(0, subtotal - discount + deliveryFee).toFixed(2));

    sendJson(res, 200, {
      valid: true,
      subtotal,
      discount,
      deliveryFee,
      total,
      estimatedMinutes,
      appliedCouponCode,
      validatedItems,
    });
  } catch (err) {
    console.error('Erro em /api/checkout/quote:', err);
    sendJson(res, 500, { valid: false, error: 'Erro interno ao validar o pedido.' });
  }
}
