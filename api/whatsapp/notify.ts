// POST /api/whatsapp/notify — envia a notificação de mudança de status de um
// pedido no WhatsApp do cliente.
//
// Chamado pelo painel admin (AdminOrdersPage) logo após updateOrderStatus.
// Segurança: exige ID token de admin (verifyAdminIdToken, igual a
// /api/site/validate). O pedido é lido do Firestore com o token do admin —
// os dados do corpo são apenas fallback — e o envio só acontece quando:
//   1. o cliente deu opt-in no checkout (whatsappOptIn === true, LGPD);
//   2. existe template para o novo status;
//   3. o telefone normaliza para E.164 brasileiro;
//   4. o provedor efetivo está configurado.
//
// Provedor efetivo: escolha salva da loja (storeSettings.whatsappProvider)
// ou, sem ela, o padrão do sistema (WHATSAPP_PROVIDER, padrão meta).
// Sem token configurado, responde { sent: false, reason: 'not_configured' }
// com HTTP 200 — nunca quebra o fluxo do admin.

import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyAdminIdToken } from '../site/validate.js';
import {
  createWhatsAppProvider,
  resolveWhatsAppProviderId,
  resolveWhatsAppProvidersConfig,
} from '../../src/services/whatsapp/whatsappProviders.js';
import {
  maskPhoneForLog,
  normalizeBrazilPhone,
  templateForOrderStatus,
} from '../../src/services/whatsapp/whatsappTemplates.js';
import type { DeliveryMode, OrderStatus } from '../../src/types/domain';
import {
  fetchFirestoreDocRestAuthed,
  fetchOrderTrackingByToken,
  fetchStoreSettingsPublic,
} from './lib.js';

const VALID_STATUSES: OrderStatus[] = [
  'received',
  'accepted',
  'preparing',
  'ready',
  'out_for_delivery',
  'delivered',
  'refused',
  'cancelled',
];

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    return req.body.trim() ? (JSON.parse(req.body) as Record<string, unknown>) : {};
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { sent: false, error: 'Método não permitido.' });
    return;
  }

  const authHeader =
    typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
  const authCheck = await verifyAdminIdToken(authHeader);
  if (!authCheck.ok) {
    sendJson(res, authCheck.status, { sent: false, error: authCheck.error });
    return;
  }
  const idToken = (authHeader ?? '').replace(/^Bearer\s+/i, '').trim();

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { sent: false, error: 'Payload JSON inválido.' });
    return;
  }

  const orderId = asString(body.orderId).trim();
  const status = asString(body.status).trim();
  if (!orderId || !VALID_STATUSES.includes(status as OrderStatus)) {
    sendJson(res, 400, { sent: false, error: 'orderId e status válido são obrigatórios.' });
    return;
  }
  const nextStatus = status as OrderStatus;

  // Fonte confiável: o documento do pedido no Firestore. O corpo é fallback.
  const orderDoc = await fetchFirestoreDocRestAuthed(`orders/${orderId}`, idToken);
  const customerName = asString(orderDoc?.customerName ?? body.customerName);
  const customerPhone = asString(orderDoc?.customerPhone ?? body.customerPhone);
  const whatsappOptIn =
    orderDoc != null ? orderDoc.whatsappOptIn === true : body.whatsappOptIn === true;
  const trackingCode = asString(orderDoc?.trackingCode ?? body.trackingCode);
  const trackingToken = asString(orderDoc?.trackingToken);
  const deliveryMode: DeliveryMode =
    orderDoc?.deliveryMode === 'pickup' || body.deliveryMode === 'pickup' ? 'pickup' : 'delivery';

  if (!whatsappOptIn) {
    sendJson(res, 200, { sent: false, reason: 'opted_out' });
    return;
  }

  let estimatedMinutes =
    typeof body.estimatedMinutes === 'number' ? body.estimatedMinutes : 40;
  if (trackingToken) {
    const tracking = await fetchOrderTrackingByToken(trackingToken);
    if (tracking && typeof tracking.estimatedMinutes === 'number') {
      estimatedMinutes = tracking.estimatedMinutes;
    }
  }

  const template = templateForOrderStatus(nextStatus, {
    customerName,
    trackingCode,
    estimatedMinutes,
    deliveryMode,
  });
  if (!template) {
    sendJson(res, 200, { sent: false, reason: 'no_template_for_status', status: nextStatus });
    return;
  }

  const toE164 = normalizeBrazilPhone(customerPhone);
  if (!toE164) {
    console.warn(
      `[whatsapp/notify] Telefone inválido para o pedido ${trackingCode || orderId}; notificação ignorada.`
    );
    sendJson(res, 200, { sent: false, reason: 'invalid_phone' });
    return;
  }

  // Provedor: escolha da loja vence; sem ela, o padrão do sistema.
  const providersConfig = resolveWhatsAppProvidersConfig();
  const storeSettings = await fetchStoreSettingsPublic();
  const storeProvider =
    typeof storeSettings?.whatsappProvider === 'string' ? storeSettings.whatsappProvider : null;
  const providerId = resolveWhatsAppProviderId({
    storeProvider,
    envProvider: providersConfig.defaultProvider,
  });
  const provider = createWhatsAppProvider(providerId, providersConfig);

  if (!provider.configured) {
    console.warn(
      `[whatsapp/notify] Provedor ${providerId} não configurado; notificação ignorada (pedido ${trackingCode || orderId}).`
    );
    sendJson(res, 200, { sent: false, reason: 'not_configured', provider: providerId });
    return;
  }

  const result = await provider.sendTemplate({ toE164, template });
  if (!result.ok) {
    console.error(
      `[whatsapp/notify] Falha ao enviar template ${template.name} (${providerId}) para ${maskPhoneForLog(toE164)}: ${result.error ?? 'erro desconhecido'}`
    );
    sendJson(res, 502, {
      sent: false,
      reason: 'provider_error',
      provider: providerId,
      error: result.error,
    });
    return;
  }

  sendJson(res, 200, {
    sent: true,
    provider: providerId,
    template: template.name,
    messageId: result.messageId ?? null,
  });
}
