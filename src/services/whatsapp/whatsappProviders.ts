// Abstração de provedor WhatsApp.
//
// A escolha do provedor é do DONO DA LOJA, por loja: o campo
// `whatsappProvider` nas configurações da loja (painel admin) vence; quando
// a loja não tem escolha salva, vale o padrão do sistema, variável de
// ambiente WHATSAPP_PROVIDER (meta | evolution, padrão meta). O dono do
// sistema define só o padrão.
//
// Dois provedores:
// - meta: API oficial da Meta (WhatsApp Cloud API, Graph API). Templates
//   aprovados, sem risco de banimento, pago por conversa.
// - evolution: Evolution API (self-hosted, instância por QR code). Grátis,
//   mas não oficial: o número pode ser banido. Instâncias Baileys não
//   suportam templates da Meta, por isso o "template" é enviado como texto
//   comum com o mesmo conteúdo (ver sendTemplate abaixo).

import {
  renderTemplateBody,
  type WhatsAppTemplateSelection,
} from './whatsappTemplates.js';

export type WhatsAppProviderId = 'meta' | 'evolution';

export interface WhatsAppSendResult {
  ok: boolean;
  provider: WhatsAppProviderId;
  messageId?: string;
  error?: string;
}

export interface WhatsAppProvider {
  id: WhatsAppProviderId;
  configured: boolean;
  sendTemplate(input: {
    toE164: string;
    template: WhatsAppTemplateSelection;
  }): Promise<WhatsAppSendResult>;
  sendText(input: { toE164: string; body: string }): Promise<WhatsAppSendResult>;
}

export interface MetaWhatsAppConfig {
  token: string;
  phoneNumberId: string;
  businessAccountId: string;
  verifyToken: string;
  appSecret: string;
  graphApiVersion: string;
  configured: boolean;
}

export interface EvolutionWhatsAppConfig {
  apiUrl: string;
  apiKey: string;
  instanceName: string;
  configured: boolean;
}

export interface WhatsAppProvidersConfig {
  defaultProvider: WhatsAppProviderId;
  meta: MetaWhatsAppConfig;
  evolution: EvolutionWhatsAppConfig;
}

/**
 * Resolve o provedor efetivo: a escolha salva da loja vence; sem ela, vale o
 * padrão do sistema (WHATSAPP_PROVIDER). Qualquer valor inválido cai para 'meta'.
 */
export function resolveWhatsAppProviderId(input: {
  storeProvider?: string | null;
  envProvider?: string | null;
}): WhatsAppProviderId {
  if (input.storeProvider === 'evolution' || input.storeProvider === 'meta') {
    return input.storeProvider;
  }
  if (input.envProvider === 'evolution') return 'evolution';
  return 'meta';
}

export function resolveWhatsAppProvidersConfig(
  env: Record<string, string | undefined> = process.env
): WhatsAppProvidersConfig {
  const token = (env.WHATSAPP_TOKEN ?? '').trim();
  const phoneNumberId = (env.WHATSAPP_PHONE_NUMBER_ID ?? '').trim();
  const apiUrl = (env.EVOLUTION_API_URL ?? '').trim().replace(/\/+$/, '');
  const apiKey = (env.EVOLUTION_API_KEY ?? '').trim();
  const instanceName = (env.EVOLUTION_INSTANCE_NAME ?? '').trim();
  return {
    defaultProvider: env.WHATSAPP_PROVIDER === 'evolution' ? 'evolution' : 'meta',
    meta: {
      token,
      phoneNumberId,
      businessAccountId: (env.WHATSAPP_BUSINESS_ACCOUNT_ID ?? '').trim(),
      verifyToken: (env.WHATSAPP_VERIFY_TOKEN ?? '').trim(),
      appSecret: (env.WHATSAPP_APP_SECRET ?? '').trim(),
      graphApiVersion: (env.WHATSAPP_GRAPH_API_VERSION ?? 'v21.0').trim() || 'v21.0',
      configured: Boolean(token && phoneNumberId),
    },
    evolution: {
      apiUrl,
      apiKey,
      instanceName,
      configured: Boolean(apiUrl && apiKey && instanceName),
    },
  };
}

function digitsWithoutPlus(e164: string): string {
  return e164.replace(/^\+/, '');
}

interface GraphApiResponse {
  messages?: Array<{ id?: string }>;
  error?: { message?: string; code?: number };
}

async function sendViaMeta(
  config: MetaWhatsAppConfig,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const res = await fetch(
    `https://graph.facebook.com/${config.graphApiVersion}/${config.phoneNumberId}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }),
    }
  );
  const data = (await res.json().catch(() => ({}))) as GraphApiResponse;
  if (!res.ok) {
    return { ok: false, error: data.error?.message ?? `Graph API retornou HTTP ${res.status}` };
  }
  return { ok: true, messageId: data.messages?.[0]?.id };
}

function createMetaProvider(config: MetaWhatsAppConfig): WhatsAppProvider {
  return {
    id: 'meta',
    configured: config.configured,
    async sendTemplate({ toE164, template }) {
      const result = await sendViaMeta(config, {
        to: digitsWithoutPlus(toE164),
        type: 'template',
        template: {
          name: template.name,
          language: { code: template.language },
          components: [
            {
              type: 'body',
              parameters: template.parameters.map((text) => ({ type: 'text', text })),
            },
          ],
        },
      });
      return { provider: 'meta', ...result };
    },
    async sendText({ toE164, body }) {
      const result = await sendViaMeta(config, {
        to: digitsWithoutPlus(toE164),
        type: 'text',
        text: { body, preview_url: false },
      });
      return { provider: 'meta', ...result };
    },
  };
}

interface EvolutionSendTextResponse {
  key?: { id?: string };
  message?: string;
  error?: string;
}

async function sendViaEvolutionText(
  config: EvolutionWhatsAppConfig,
  toE164: string,
  text: string
): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const res = await fetch(
    `${config.apiUrl}/message/sendText/${encodeURIComponent(config.instanceName)}`,
    {
      method: 'POST',
      headers: { apikey: config.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ number: digitsWithoutPlus(toE164), text }),
    }
  );
  const data = (await res.json().catch(() => ({}))) as EvolutionSendTextResponse;
  if (res.status !== 200 && res.status !== 201) {
    return {
      ok: false,
      error: data.message ?? data.error ?? `Evolution API retornou HTTP ${res.status}`,
    };
  }
  return { ok: true, messageId: data.key?.id };
}

function createEvolutionProvider(config: EvolutionWhatsAppConfig): WhatsAppProvider {
  return {
    id: 'evolution',
    configured: config.configured,
    async sendTemplate({ toE164, template }) {
      // Instâncias Baileys não suportam templates da Meta (o endpoint
      // /message/sendTemplate só funciona em instâncias WHATSAPP-BUSINESS).
      // O conteúdo do template é enviado como mensagem de texto comum, com
      // os mesmos parâmetros já substituídos.
      const body = renderTemplateBody(template.name, template.parameters);
      const result = await sendViaEvolutionText(config, toE164, body);
      return { provider: 'evolution', ...result };
    },
    async sendText({ toE164, body }) {
      const result = await sendViaEvolutionText(config, toE164, body);
      return { provider: 'evolution', ...result };
    },
  };
}

export function createWhatsAppProvider(
  id: WhatsAppProviderId,
  config: WhatsAppProvidersConfig
): WhatsAppProvider {
  return id === 'evolution'
    ? createEvolutionProvider(config.evolution)
    : createMetaProvider(config.meta);
}
