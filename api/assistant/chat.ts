import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';
import { businessConfig } from '../../src/config/business.js';
import { SEED_CATEGORIES, SEED_COUPONS, SEED_PRODUCTS } from '../../src/services/seed/initialCatalog.js';
import {
  fetchFirestoreCollectionRest,
  fetchFirestoreDocRest,
} from '../../src/services/checkout/quoteEngine.js';
import type { Category, Combo, Coupon, Product, Promotion, StoreSettings } from '../../src/types/domain';

interface AssistantMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

interface AssistantRequestBody {
  message?: string;
  history?: AssistantMessageInput[];
}

export interface AssistantGroundTruthContext {
  storeName: string;
  tagline: string;
  phone: string;
  address: string;
  acceptDelivery: boolean;
  acceptPickup: boolean;
  minOrderValue: number;
  defaultDeliveryFee: number;
  estimatedMinutes: number;
  paymentMethods: string[];
  deliveryZones: Array<{ neighborhood: string; fee: number; estimatedMinutes: number }>;
  openingHours: Array<{ label: string; openTime: string; closeTime: string; closed: boolean }>;
  categories: Array<{ id: string; name: string }>;
  products: Array<{
    name: string;
    categoryName: string;
    description: string;
    allowMultipleFlavors: boolean;
    maxFlavors: number;
    sizes: Array<{ label: string; price: number }>;
    addons: Array<{ name: string; price: number }>;
  }>;
  combos: Array<{ title: string; description: string; promoPrice: number; regularPrice: number }>;
  promotions: Array<{ name: string; description: string; minOrderValue: number }>;
  coupons: Array<{ code: string; discountType: string; value: number; minOrderValue: number }>;
}

export function buildAssistantGroundTruthContext(input: {
  settings: StoreSettings;
  categories: Category[];
  products: Product[];
  combos: Combo[];
  promotions: Promotion[];
  coupons: Coupon[];
}): AssistantGroundTruthContext {
  const activeCategories = input.categories
    .filter((c) => c.active)
    .sort((a, b) => a.order - b.order);
  const categoryNameById = new Map(activeCategories.map((c) => [c.id, c.name]));

  return {
    storeName: input.settings.storeName,
    tagline: input.settings.tagline,
    phone: input.settings.phone,
    address: input.settings.address,
    acceptDelivery: input.settings.acceptDelivery,
    acceptPickup: input.settings.acceptPickup,
    minOrderValue: Number(input.settings.minOrderValue ?? 0),
    defaultDeliveryFee: Number(input.settings.deliveryFee ?? 0),
    estimatedMinutes: Number(input.settings.estimatedMinutes ?? 40),
    paymentMethods: Array.isArray(input.settings.paymentMethods)
      ? input.settings.paymentMethods
      : ['pix', 'card_on_delivery', 'cash'],
    deliveryZones: (input.settings.deliveryZones ?? [])
      .filter((z) => z.active)
      .map((z) => ({
        neighborhood: z.neighborhood,
        fee: Number(z.fee),
        estimatedMinutes: Number(z.estimatedMinutes),
      })),
    openingHours: (input.settings.openingHours ?? []).map((h) => ({
      label: h.label,
      openTime: h.openTime,
      closeTime: h.closeTime,
      closed: Boolean(h.closed),
    })),
    categories: activeCategories.map((c) => ({ id: c.id, name: c.name })),
    products: input.products
      .filter((p) => p.active && p.available)
      .map((p) => ({
        name: p.name,
        categoryName: categoryNameById.get(p.categoryId) ?? 'Cardápio',
        description: p.description,
        allowMultipleFlavors: Boolean(p.allowMultipleFlavors),
        maxFlavors: Number(p.maxFlavors ?? 1),
        sizes: (p.sizes ?? []).map((s) => ({ label: s.label, price: Number(s.price) })),
        addons: (p.addons ?? []).map((a) => ({ name: a.name, price: Number(a.price) })),
      })),
    combos: input.combos
      .filter((c) => c.active && c.usedCount < c.maxUses)
      .map((c) => ({
        title: c.title,
        description: c.description,
        promoPrice: Number(c.promoPrice),
        regularPrice: Number(c.regularPrice),
      })),
    promotions: input.promotions
      .filter((pr) => pr.active && pr.usedCount < pr.maxUses)
      .map((pr) => ({
        name: pr.name,
        description: pr.description || '',
        minOrderValue: Number(pr.minOrderValue ?? 0),
      })),
    coupons: input.coupons
      .filter(
        (cp) =>
          cp.active &&
          cp.usedCount < cp.maxUses &&
          (!cp.expiresAt || new Date(cp.expiresAt).getTime() >= Date.now())
      )
      .map((cp) => ({
        code: cp.code,
        discountType: cp.discountType,
        value: Number(cp.value),
        minOrderValue: Number(cp.minOrderValue),
      })),
  };
}

export function formatAssistantSystemPrompt(context: AssistantGroundTruthContext): string {
  return [
    `Você é o assistente de atendimento ao cliente da pizzaria "${context.storeName}".`,
    'Responda sempre em português brasileiro, de forma educada, clara, objetiva e cordial.',
    'REGRAS INVIOLÁVEIS:',
    '1. Utilize EXCLUSIVAMENTE os dados reais fornecidos no JSON abaixo (cardápio, preços, tamanhos, adicionais, combos, promoções, cupons, bairros de entrega, taxas e horários).',
    '2. Nunca invente pizzas, sabores, preços, promoções, cupons, horários de funcionamento, taxas de entrega ou prazos que não estejam explicitamente listados nos dados.',
    '3. Se um item não constar nos dados ou estiver indisponível, diga claramente que não está disponível no cardápio atual e sugira opções realmente existentes.',
    '4. Você NÃO finaliza pedidos, NÃO confirma pagamentos, NÃO aprova descontos fora dos listados e NÃO acessa dados pessoais de clientes.',
    '5. Quando o cliente quiser pedir, oriente a escolher os itens no cardápio e finalizar pelo carrinho/checkout do site.',
    '',
    'DADOS REAIS ATUAIS DA LOJA (SEM DADOS PESSOAIS):',
    JSON.stringify(context),
  ].join('\n');
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<AssistantRequestBody> {
  if (req.body && typeof req.body === 'object') {
    return req.body as AssistantRequestBody;
  }
  if (typeof req.body === 'string') {
    return req.body.trim() ? (JSON.parse(req.body) as AssistantRequestBody) : {};
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as AssistantRequestBody;
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Método não permitido.' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    sendJson(res, 503, {
      error: 'O assistente inteligente ainda não está configurado no servidor.',
    });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const userMessage = String(body.message ?? '').trim().slice(0, 600);
    if (!userMessage) {
      sendJson(res, 400, { error: 'Digite uma pergunta ou mensagem para o assistente.' });
      return;
    }

    const [remoteSettings, remoteCats, remoteProds, remoteCombos, remotePromos, remoteCoupons] =
      await Promise.all([
        fetchFirestoreDocRest('storeSettings/public'),
        fetchFirestoreCollectionRest('categories', 50),
        fetchFirestoreCollectionRest('products', 120),
        fetchFirestoreCollectionRest('combos', 50),
        fetchFirestoreCollectionRest('promotions', 50),
        fetchFirestoreCollectionRest('coupons', 50),
      ]);

    const settings: StoreSettings = remoteSettings
      ? { ...businessConfig, ...(remoteSettings as Partial<StoreSettings>) }
      : businessConfig;

    const categories: Category[] =
      remoteCats.length > 0 ? (remoteCats as unknown as Category[]) : SEED_CATEGORIES;
    const products: Product[] =
      remoteProds.length > 0 ? (remoteProds as unknown as Product[]) : SEED_PRODUCTS;
    const combos = remoteCombos as unknown as Combo[];
    const promotions = remotePromos as unknown as Promotion[];
    const coupons: Coupon[] =
      remoteCoupons.length > 0 ? (remoteCoupons as unknown as Coupon[]) : SEED_COUPONS;

    const groundTruth = buildAssistantGroundTruthContext({
      settings,
      categories,
      products,
      combos,
      promotions,
      coupons,
    });

    const historyLines = Array.isArray(body.history)
      ? body.history
          .slice(-6)
          .map(
            (m) =>
              `${m.role === 'assistant' ? 'Assistente' : 'Cliente'}: ${String(m.content ?? '').slice(0, 350)}`
          )
      : [];

    const promptText =
      historyLines.length > 0
        ? `Histórico recente:\n${historyLines.join('\n')}\n\nPergunta atual do cliente: ${userMessage}`
        : userMessage;

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: promptText,
      config: {
        systemInstruction: formatAssistantSystemPrompt(groundTruth),
        temperature: 0.25,
      },
    });

    const reply =
      response.text?.trim() ||
      'Posso ajudar com dúvidas sobre pizzas, combos, horários de funcionamento e taxas de entrega.';

    sendJson(res, 200, { reply });
  } catch (err) {
    console.error('Erro em /api/assistant/chat:', err);
    sendJson(res, 500, {
      error: 'Não foi possível responder agora. Tente novamente em instantes.',
    });
  }
}
