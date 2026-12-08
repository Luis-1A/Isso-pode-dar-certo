// Webhook do WhatsApp — recebe mensagens dos clientes e responde sozinho.
//
// Um único endpoint aceita os dois formatos de entrada:
//   - Meta (Cloud API): GET de verificação (hub.mode/hub.challenge/
//     hub.verify_token) e POST com envelope { object: 'whatsapp_business_account',
//     entry[].changes[].value.messages[] }. A assinatura X-Hub-Signature-256 é
//     validada quando WHATSAPP_APP_SECRET está configurado e o corpo cru está
//     disponível (em produção, na Vercel; em dev, o Express já parseia o corpo
//     e a validação é ignorada com aviso).
//   - Evolution API: POST com envelope { event: 'messages.upsert',
//     instance, data: { key: { remoteJid, fromMe, id }, pushName,
//     message: { conversation | extendedTextMessage.text } } }.
//     Somente MESSAGES_UPSERT de contatos (não grupos, não fromMe) é processado.
//
// A resposta sai pelo MESMO provedor que entregou a mensagem (o provedor é
// detectado pelo formato do payload, não pela configuração da loja).
//
// O que o bot responde:
//   - link de rastreio (trk_...): consulta o pedido e responde o status;
//   - código do pedido (PY-XXXXXX): pede o link de rastreio, porque a
//     consulta por código exige credencial de servidor (ver README);
//   - cardápio, horários e entrega: respostas curtas com dados reais da loja;
//   - resto: assistente Gemini (mesma base do chatbot do site) quando
//     GEMINI_API_KEY está configurado; senão, mensagem de ajuda genérica.
//
// Observações: respostas de texto livre só funcionam na Meta dentro da janela
// de 24h da última mensagem do cliente. O endpoint sempre responde HTTP 200
// após processar (a Meta reenvia em caso de erro, e a dedupe por messageId
// evita resposta duplicada na mesma instância).

import { createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';
import {
  buildAssistantGroundTruthContext,
  formatAssistantSystemPrompt,
} from '../assistant/chat.js';
import { businessConfig } from '../../src/config/business.js';
import { SEED_CATEGORIES, SEED_COUPONS, SEED_PRODUCTS } from '../../src/services/seed/initialCatalog.js';
import {
  fetchFirestoreCollectionRest,
  fetchFirestoreDocRest,
} from '../../src/services/checkout/quoteEngine.js';
import {
  createWhatsAppProvider,
  resolveWhatsAppProvidersConfig,
  type WhatsAppProviderId,
} from '../../src/services/whatsapp/whatsappProviders.js';
import {
  detectInboundIntent,
  maskPhoneForLog,
  normalizeBrazilPhone,
  WHATSAPP_ORDER_STATUS_LABELS,
} from '../../src/services/whatsapp/whatsappTemplates.js';
import type {
  Category,
  Combo,
  Coupon,
  OrderStatus,
  Product,
  Promotion,
  StoreSettings,
} from '../../src/types/domain';
import { fetchOrderTrackingByToken } from './lib.js';

const SITE_URL = (process.env.SITE_URL ?? 'https://pizzaria-saas-zeta.vercel.app').replace(
  /\/+$/,
  ''
);

/** Dedupe best-effort de messageIds já respondidos (memória da instância). */
const seenMessageIds = new Set<string>();

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  appSecret: string
): boolean {
  if (!appSecret) return true;
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const expected = `sha256=${createHmac('sha256', appSecret).update(rawBody, 'utf-8').digest('hex')}`;
  return timingSafeEqualStr(expected, signatureHeader);
}

interface InboundWhatsAppMessage {
  provider: WhatsAppProviderId;
  fromE164: string;
  text: string;
  messageId: string;
  senderName?: string;
}

function parseMetaInbound(body: unknown): InboundWhatsAppMessage | null {
  const root = asRecord(body);
  if (!root || root.object !== 'whatsapp_business_account') return null;
  for (const entry of asArray(root.entry)) {
    const changes = asArray(asRecord(entry)?.changes);
    for (const change of changes) {
      const value = asRecord(asRecord(change)?.value);
      if (!value) continue;
      const contacts = asArray(value.contacts);
      const contact = asRecord(contacts[0]);
      const profile = contact ? asRecord(contact.profile) : null;
      const senderName = profile ? asString(profile.name) : '';
      for (const msg of asArray(value.messages)) {
        const m = asRecord(msg);
        if (!m || m.type !== 'text') continue;
        const text = asString(asRecord(m.text)?.body).trim();
        const from = normalizeBrazilPhone(asString(m.from));
        if (!text || !from) continue;
        return {
          provider: 'meta',
          fromE164: from,
          text,
          messageId: asString(m.id),
          senderName: senderName || undefined,
        };
      }
    }
  }
  return null;
}

function parseEvolutionInbound(body: unknown): InboundWhatsAppMessage | null {
  const root = asRecord(body);
  if (!root) return null;
  if (asString(root.event).toLowerCase() !== 'messages.upsert') return null;
  const data = asRecord(root.data);
  if (!data) return null;
  const key = asRecord(data.key);
  if (!key || key.fromMe === true) return null;
  const remoteJid = asString(key.remoteJid);
  if (!remoteJid || remoteJid.endsWith('@g.us')) return null;
  const from = normalizeBrazilPhone(remoteJid.split('@')[0]);
  const message = asRecord(data.message);
  const text = String(
    asString(message?.conversation) || asString(asRecord(message?.extendedTextMessage)?.text) || ''
  ).trim();
  if (!from || !text) return null;
  return {
    provider: 'evolution',
    fromE164: from,
    text,
    messageId: asString(key.id),
    senderName: asString(data.pushName) || undefined,
  };
}

async function loadStoreSettings(): Promise<StoreSettings> {
  const remoteSettings = await fetchFirestoreDocRest('storeSettings/public');
  return remoteSettings
    ? { ...businessConfig, ...(remoteSettings as Partial<StoreSettings>) }
    : businessConfig;
}

function formatMoneyBRL(value: number): string {
  return `R$ ${value.toFixed(2).replace('.', ',')}`;
}

function buildHoursReply(settings: StoreSettings): string {
  const today = new Date().getDay();
  const lines = (settings.openingHours ?? []).map((h) => {
    const day = `${h.label}: ${h.closed ? 'fechado' : `${h.openTime}–${h.closeTime}`}`;
    return h.dayOfWeek === today ? `• ${day} (hoje)` : `• ${day}`;
  });
  return [
    `Horários da ${settings.storeName}:`,
    ...lines,
    settings.address ? `Endereço: ${settings.address}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function buildDeliveryReply(settings: StoreSettings): string {
  const zones = (settings.deliveryZones ?? [])
    .filter((z) => z.active)
    .map((z) => `• ${z.neighborhood}: ${formatMoneyBRL(Number(z.fee))} (~${z.estimatedMinutes} min)`);
  return [
    `Entrega da ${settings.storeName}:`,
    ...(zones.length > 0 ? zones : [`Taxa padrão: ${formatMoneyBRL(Number(settings.deliveryFee))}`]),
    `Pedido mínimo: ${formatMoneyBRL(Number(settings.minOrderValue))}.`,
    settings.acceptPickup ? 'Retirada no balcão também disponível.' : '',
    `Previsão média: ~${settings.estimatedMinutes} min.`,
  ]
    .filter(Boolean)
    .join('\n');
}

async function buildMenuReply(settings: StoreSettings): Promise<string> {
  const remoteProducts = await fetchFirestoreCollectionRest('products', 120);
  const products: Product[] =
    remoteProducts.length > 0 ? (remoteProducts as unknown as Product[]) : SEED_PRODUCTS;
  const items = products
    .filter((p) => p.active && p.available && p.sizes.length > 0)
    .slice(0, 8)
    .map((p) => {
      const cheapest = Math.min(...p.sizes.map((s) => Number(s.price)));
      return `• ${p.name} — a partir de ${formatMoneyBRL(cheapest)}`;
    });
  return [
    `Cardápio da ${settings.storeName}:`,
    ...(items.length > 0 ? items : ['Consulte o cardápio completo no site.']),
    `Veja tudo em ${SITE_URL}.`,
  ].join('\n');
}

async function askAssistantGemini(userMessage: string): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;
  try {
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

    const groundTruth = buildAssistantGroundTruthContext({
      settings,
      categories,
      products,
      combos: remoteCombos as unknown as Combo[],
      promotions: remotePromos as unknown as Promotion[],
      coupons:
        remoteCoupons.length > 0 ? (remoteCoupons as unknown as Coupon[]) : SEED_COUPONS,
    });

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: userMessage,
      config: {
        systemInstruction: formatAssistantSystemPrompt(groundTruth),
        temperature: 0.25,
      },
    });
    return response.text?.trim() || null;
  } catch (err) {
    console.error('[whatsapp/webhook] Erro ao consultar o assistente Gemini:', err);
    return null;
  }
}

async function buildReplyText(inbound: InboundWhatsAppMessage): Promise<string> {
  const intent = detectInboundIntent(inbound.text);

  if (intent.kind === 'track_by_token') {
    const tracking = await fetchOrderTrackingByToken(intent.token);
    if (!tracking) {
      return 'Não encontrei nenhum pedido com esse link de rastreio. Confira o link na tela de confirmação do pedido ou em Meus pedidos no site.';
    }
    const status = String(tracking.status ?? 'received') as OrderStatus;
    const label = WHATSAPP_ORDER_STATUS_LABELS[status] ?? status;
    const code = String(tracking.trackingCode ?? '');
    const minutes = typeof tracking.estimatedMinutes === 'number' ? tracking.estimatedMinutes : 40;
    const total = typeof tracking.total === 'number' ? tracking.total : 0;
    return [
      `Pedido ${code}: ${label}.`,
      `Previsão de ~${minutes} min.`,
      `Total: ${formatMoneyBRL(total)}.`,
      `Acompanhe em ${SITE_URL}/rastrear/${intent.token}`,
    ].join('\n');
  }

  if (intent.kind === 'track_by_code') {
    return `Para consultar o pedido ${intent.code}, cole aqui o link de rastreio que aparece na tela de confirmação do pedido (ou em Meus pedidos no site). O link garante que só você veja os dados do pedido.`;
  }

  const settings = await loadStoreSettings();

  if (intent.kind === 'menu') return buildMenuReply(settings);
  if (intent.kind === 'hours') return buildHoursReply(settings);
  if (intent.kind === 'delivery') return buildDeliveryReply(settings);
  if (intent.kind === 'human') {
    return `Claro! Vou chamar um atendente da ${settings.storeName}. Se preferir, ligue ou chame no WhatsApp ${settings.whatsapp}. Enquanto isso, veja o cardápio em ${SITE_URL}.`;
  }

  const geminiReply = await askAssistantGemini(inbound.text);
  if (geminiReply) return geminiReply;
  return `Olá! Aqui é o atendimento da ${settings.storeName}. Posso ajudar com cardápio, horários, taxas de entrega e status do pedido — envie o link de rastreio para consultar um pedido.`;
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  const config = resolveWhatsAppProvidersConfig();

  if (req.method === 'GET') {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');
    if (
      mode === 'subscribe' &&
      challenge &&
      config.meta.verifyToken &&
      token &&
      timingSafeEqualStr(token, config.meta.verifyToken)
    ) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end(challenge);
      return;
    }
    sendJson(res, 403, { error: 'Verificação do webhook falhou.' });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Método não permitido.' });
    return;
  }

  // Corpo cru (para validar a assinatura da Meta quando houver segredo).
  let rawBody = '';
  let parsedBody: unknown = null;
  if (req.body && typeof req.body === 'object') {
    parsedBody = req.body;
  } else {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    rawBody = Buffer.concat(chunks).toString('utf-8').trim();
    if (rawBody) {
      try {
        parsedBody = JSON.parse(rawBody) as unknown;
      } catch {
        parsedBody = null;
      }
    }
  }

  if (!parsedBody || typeof parsedBody !== 'object') {
    sendJson(res, 200, { received: true });
    return;
  }

  if (rawBody && config.meta.appSecret) {
    const signature =
      typeof req.headers['x-hub-signature-256'] === 'string'
        ? req.headers['x-hub-signature-256']
        : undefined;
    if (!verifyMetaSignature(rawBody, signature, config.meta.appSecret)) {
      sendJson(res, 403, { error: 'Assinatura do webhook inválida.' });
      return;
    }
  } else if (config.meta.appSecret) {
    console.warn(
      '[whatsapp/webhook] Corpo já parseado pelo servidor (dev local): assinatura da Meta não verificada.'
    );
  }

  const inbound = parseMetaInbound(parsedBody) ?? parseEvolutionInbound(parsedBody);
  if (!inbound) {
    sendJson(res, 200, { received: true });
    return;
  }

  if (inbound.messageId) {
    if (seenMessageIds.has(inbound.messageId)) {
      sendJson(res, 200, { received: true, deduped: true });
      return;
    }
    seenMessageIds.add(inbound.messageId);
    if (seenMessageIds.size > 500) {
      const first = seenMessageIds.values().next().value;
      if (first) seenMessageIds.delete(first);
    }
  }

  try {
    const reply = await buildReplyText(inbound);
    // A resposta sai pelo mesmo provedor que entregou a mensagem.
    const provider = createWhatsAppProvider(inbound.provider, config);
    if (!provider.configured) {
      console.warn(
        `[whatsapp/webhook] Provedor ${inbound.provider} não configurado; resposta não enviada para ${maskPhoneForLog(inbound.fromE164)}.`
      );
      sendJson(res, 200, { received: true, replied: false, reason: 'not_configured' });
      return;
    }
    const result = await provider.sendText({ toE164: inbound.fromE164, body: reply });
    if (!result.ok) {
      console.error(
        `[whatsapp/webhook] Falha ao responder (${inbound.provider}) para ${maskPhoneForLog(inbound.fromE164)}: ${result.error ?? 'erro desconhecido'}`
      );
    }
    sendJson(res, 200, { received: true, replied: result.ok });
  } catch (err) {
    console.error('[whatsapp/webhook] Erro ao processar mensagem recebida:', err);
    sendJson(res, 200, { received: true, replied: false });
  }
}
