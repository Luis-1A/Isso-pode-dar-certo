// Utilitários puros da integração WhatsApp (sem dependências de rede ou de
// ambiente): normalização de telefone brasileiro, seleção de template por
// status do pedido, textos dos templates e interpretação de mensagens
// recebidas no webhook. Usado pelo servidor (api/whatsapp/*) e pelos testes.

import type { OrderStatus } from '../../types/domain';

export type WhatsAppOrderTemplateName =
  | 'pedido_confirmado'
  | 'pedido_em_preparo'
  | 'pedido_pronto'
  | 'pedido_saiu_para_entrega'
  | 'pedido_entregue'
  | 'pedido_cancelado';

export interface WhatsAppTemplateSelection {
  name: WhatsAppOrderTemplateName;
  language: 'pt_BR';
  parameters: string[];
}

/**
 * Textos dos templates de notificação (categoria UTILITY, idioma pt_BR).
 * Os mesmos textos devem ser criados e aprovados no Gerenciador do WhatsApp
 * da Meta (ver docs/whatsapp/README.md). Na Evolution API o conteúdo é
 * enviado como mensagem de texto comum, com os parâmetros já substituídos.
 */
export const WHATSAPP_TEMPLATE_BODIES: Record<WhatsAppOrderTemplateName, string> = {
  pedido_confirmado:
    'Olá, {{1}}! Seu pedido {{2}} foi confirmado pela PIZZA SUAS e já entrou na fila de preparo. Previsão de ~{{3}} min. Acompanhe pelo site.',
  pedido_em_preparo: 'Olá, {{1}}! Seu pedido {{2}} já está sendo preparado no forno. 🍕',
  pedido_pronto: 'Olá, {{1}}! Seu pedido {{2}} está pronto! {{3}}',
  pedido_saiu_para_entrega:
    'Olá, {{1}}! Seu pedido {{2}} saiu para entrega. Previsão de ~{{3}} min.',
  pedido_entregue: 'Olá, {{1}}! Seu pedido {{2}} foi entregue. Bom apetite! 😋',
  pedido_cancelado:
    'Olá, {{1}}! Seu pedido {{2}} foi cancelado. Se precisar de ajuda, responda esta mensagem.',
};

/** Substitui {{1}}, {{2}}, ... pelos parâmetros, na ordem. */
export function renderTemplateBody(
  name: WhatsAppOrderTemplateName,
  parameters: string[]
): string {
  let body = WHATSAPP_TEMPLATE_BODIES[name];
  parameters.forEach((param, index) => {
    body = body.split(`{{${index + 1}}}`).join(param);
  });
  return body;
}

/** Rótulos de status em português (espelham ORDER_STATUS_LABELS de utils/pricing). */
export const WHATSAPP_ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  received: 'Pedido recebido',
  accepted: 'Pedido confirmado',
  preparing: 'Em preparo',
  ready: 'Pronto',
  out_for_delivery: 'Saiu para entrega',
  delivered: 'Entregue',
  refused: 'Recusado pela loja',
  cancelled: 'Cancelado',
};

/**
 * Normaliza um telefone brasileiro para E.164 (+55...).
 * Aceita (11) 99999-9999, 11999999999, +55..., 0XX... e telefone fixo.
 * Retorna null quando não dá para formar um número brasileiro válido.
 */
export function normalizeBrazilPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0')) digits = digits.slice(1);
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    return `+${digits}`;
  }
  if (digits.length === 10 || digits.length === 11) {
    return `+55${digits}`;
  }
  return null;
}

/** Mascara um telefone E.164 para logs (mostra só os 4 últimos dígitos). */
export function maskPhoneForLog(phoneE164: string | null | undefined): string {
  if (!phoneE164) return '(sem telefone)';
  const digits = phoneE164.replace(/\D/g, '');
  if (digits.length < 4) return '(telefone inválido)';
  return `+${'•'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

export function firstName(fullName: string | null | undefined): string {
  const first = (fullName ?? '').trim().split(/\s+/)[0] ?? '';
  return first;
}

/**
 * Template de notificação correspondente a cada mudança de status.
 * 'received' não tem template: o pedido acabou de ser criado e a tela de
 * confirmação do checkout já informa o cliente.
 */
export function templateForOrderStatus(
  status: OrderStatus,
  input: {
    customerName: string;
    trackingCode: string;
    estimatedMinutes: number;
    deliveryMode: 'delivery' | 'pickup';
  }
): WhatsAppTemplateSelection | null {
  const name = firstName(input.customerName) || 'cliente';
  const code = input.trackingCode;
  const minutes = String(Math.max(5, Math.round(input.estimatedMinutes || 40)));
  switch (status) {
    case 'accepted':
      return { name: 'pedido_confirmado', language: 'pt_BR', parameters: [name, code, minutes] };
    case 'preparing':
      return { name: 'pedido_em_preparo', language: 'pt_BR', parameters: [name, code] };
    case 'ready': {
      const instruction =
        input.deliveryMode === 'pickup'
          ? 'Retire no balcão informando o código do pedido.'
          : 'Seu pedido sairá para entrega em instantes.';
      return { name: 'pedido_pronto', language: 'pt_BR', parameters: [name, code, instruction] };
    }
    case 'out_for_delivery':
      return {
        name: 'pedido_saiu_para_entrega',
        language: 'pt_BR',
        parameters: [name, code, minutes],
      };
    case 'delivered':
      return { name: 'pedido_entregue', language: 'pt_BR', parameters: [name, code] };
    case 'cancelled':
    case 'refused':
      return { name: 'pedido_cancelado', language: 'pt_BR', parameters: [name, code] };
    case 'received':
    default:
      return null;
  }
}

/** Código de rastreio no formato PY-XXXXXX (6 caracteres sem I, O, 0 e 1). */
export function extractTrackingCode(text: string): string | null {
  const match = text.toUpperCase().match(/PY-[A-HJ-NP-Z2-9]{6}/);
  return match ? match[0] : null;
}

/** Token de rastreio (trk_...) presente no link /rastrear/<token>. */
export function extractTrackingToken(text: string): string | null {
  const match = text.match(/trk_[A-Za-z0-9_]{8,128}/);
  return match ? match[0] : null;
}

export type WhatsAppInboundIntent =
  | { kind: 'track_by_token'; token: string }
  | { kind: 'track_by_code'; code: string }
  | { kind: 'menu' }
  | { kind: 'hours' }
  | { kind: 'delivery' }
  | { kind: 'human' }
  | { kind: 'other' };

export function detectInboundIntent(text: string): WhatsAppInboundIntent {
  const token = extractTrackingToken(text);
  if (token) return { kind: 'track_by_token', token };
  const code = extractTrackingCode(text);
  if (code) return { kind: 'track_by_code', code };
  const normalized = text.toLowerCase();
  if (/(cardapio|cardápio|menu|pizza|sabor|preço|preco|combo|promoção|promocao|cupom)/.test(normalized)) {
    return { kind: 'menu' };
  }
  if (/(horario|horário|abre|fecha|funciona|aberto|atendimento)/.test(normalized)) {
    return { kind: 'hours' };
  }
  if (/(entrega|taxa|bairro|frete|retirada|delivery)/.test(normalized)) {
    return { kind: 'delivery' };
  }
  if (/(atendente|humano|falar com|ajuda|suporte|alguém|alguem)/.test(normalized)) {
    return { kind: 'human' };
  }
  return { kind: 'other' };
}
