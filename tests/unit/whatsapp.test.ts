// Testes da integração WhatsApp: normalização de telefone, seleção de
// templates por status, renderização de texto, interpretação de mensagens
// recebidas e resolução do provedor (escolha da loja x padrão do sistema).
// Não fazem nenhuma chamada de rede.

import { describe, expect, it } from 'vitest';
import {
  detectInboundIntent,
  extractTrackingCode,
  extractTrackingToken,
  firstName,
  maskPhoneForLog,
  normalizeBrazilPhone,
  renderTemplateBody,
  templateForOrderStatus,
} from '../../src/services/whatsapp/whatsappTemplates';
import {
  createWhatsAppProvider,
  resolveWhatsAppProviderId,
  resolveWhatsAppProvidersConfig,
} from '../../src/services/whatsapp/whatsappProviders';

describe('normalizeBrazilPhone', () => {
  it('aceita telefone formatado com DDD', () => {
    expect(normalizeBrazilPhone('(61) 99999-9999')).toBe('+5561999999999');
  });

  it('aceita só dígitos com DDD', () => {
    expect(normalizeBrazilPhone('61999999999')).toBe('+5561999999999');
  });

  it('aceita formato internacional com +', () => {
    expect(normalizeBrazilPhone('+55 61 99999-9999')).toBe('+5561999999999');
  });

  it('aceita formato internacional sem +', () => {
    expect(normalizeBrazilPhone('5561999999999')).toBe('+5561999999999');
  });

  it('remove o 0 de discagem (0XX)', () => {
    expect(normalizeBrazilPhone('061999999999')).toBe('+5561999999999');
  });

  it('aceita telefone fixo (10 dígitos)', () => {
    expect(normalizeBrazilPhone('(61) 3333-3333')).toBe('+556133333333');
  });

  it('rejeita número sem DDD e lixo', () => {
    expect(normalizeBrazilPhone('99999-9999')).toBeNull();
    expect(normalizeBrazilPhone('123')).toBeNull();
    expect(normalizeBrazilPhone('')).toBeNull();
    expect(normalizeBrazilPhone(null)).toBeNull();
    expect(normalizeBrazilPhone(undefined)).toBeNull();
  });
});

describe('maskPhoneForLog', () => {
  it('mostra só os 4 últimos dígitos', () => {
    const masked = maskPhoneForLog('+5561999999999');
    expect(masked).toContain('9999');
    expect(masked).not.toContain('5561999');
  });
});

describe('firstName', () => {
  it('extrai o primeiro nome', () => {
    expect(firstName('Luis Fernando Santos')).toBe('Luis');
    expect(firstName('  Biba  ')).toBe('Biba');
    expect(firstName('')).toBe('');
  });
});

describe('templateForOrderStatus', () => {
  const base = {
    customerName: 'Luis Fernando Santos',
    trackingCode: 'PY-ABC123',
    estimatedMinutes: 38,
    deliveryMode: 'delivery' as const,
  };

  it('mapeia pedido aceito para confirmação', () => {
    const t = templateForOrderStatus('accepted', base);
    expect(t?.name).toBe('pedido_confirmado');
    expect(t?.parameters).toEqual(['Luis', 'PY-ABC123', '38']);
  });

  it('mapeia preparo, saída e entrega', () => {
    expect(templateForOrderStatus('preparing', base)?.name).toBe('pedido_em_preparo');
    expect(templateForOrderStatus('out_for_delivery', base)?.name).toBe(
      'pedido_saiu_para_entrega'
    );
    expect(templateForOrderStatus('delivered', base)?.name).toBe('pedido_entregue');
  });

  it('usa instrução de retirada quando o pedido é para buscar', () => {
    const t = templateForOrderStatus('ready', { ...base, deliveryMode: 'pickup' });
    expect(t?.name).toBe('pedido_pronto');
    expect(t?.parameters[2]).toContain('balcão');
    const t2 = templateForOrderStatus('ready', base);
    expect(t2?.parameters[2]).toContain('entrega');
  });

  it('mapeia cancelado e recusado para o mesmo template', () => {
    expect(templateForOrderStatus('cancelled', base)?.name).toBe('pedido_cancelado');
    expect(templateForOrderStatus('refused', base)?.name).toBe('pedido_cancelado');
  });

  it('não envia nada quando o pedido acabou de ser recebido', () => {
    expect(templateForOrderStatus('received', base)).toBeNull();
  });
});

describe('renderTemplateBody', () => {
  it('substitui os parâmetros e não deixa placeholder', () => {
    const body = renderTemplateBody('pedido_confirmado', ['Luis', 'PY-ABC123', '38']);
    expect(body).toContain('Olá, Luis!');
    expect(body).toContain('PY-ABC123');
    expect(body).toContain('~38 min');
    expect(body).not.toContain('{{');
  });
});

describe('extractTrackingCode / extractTrackingToken', () => {
  it('extrai o código PY-XXXXXX mesmo em minúsculas', () => {
    expect(extractTrackingCode('meu pedido py-hb9r57, por favor')).toBe('PY-HB9R57');
    expect(extractTrackingCode('sem código aqui')).toBeNull();
  });

  it('extrai o token do link de rastreio', () => {
    expect(
      extractTrackingToken(
        'https://pizzaria-saas-zeta.vercel.app/rastrear/trk_abc123def456'
      )
    ).toBe('trk_abc123def456');
    expect(extractTrackingToken('só texto')).toBeNull();
  });
});

describe('detectInboundIntent', () => {
  it('prioriza o link de rastreio', () => {
    const intent = detectInboundIntent(
      'qual o status? https://pizzaria-saas-zeta.vercel.app/rastrear/trk_abc123def456'
    );
    expect(intent).toEqual({ kind: 'track_by_token', token: 'trk_abc123def456' });
  });

  it('identifica código de pedido solto', () => {
    expect(detectInboundIntent('meu pedido é o PY-HB9R57')).toEqual({
      kind: 'track_by_code',
      code: 'PY-HB9R57',
    });
  });

  it('identifica cardápio, horários, entrega e atendente', () => {
    expect(detectInboundIntent('quais pizzas vocês têm?').kind).toBe('menu');
    expect(detectInboundIntent('que horas abre hoje?').kind).toBe('hours');
    expect(detectInboundIntent('qual a taxa de entrega no Pedregal?').kind).toBe('delivery');
    expect(detectInboundIntent('quero falar com um atendente').kind).toBe('human');
    expect(detectInboundIntent('oi, bom dia').kind).toBe('other');
  });
});

describe('resolveWhatsAppProviderId', () => {
  it('a escolha da loja vence o padrão do sistema', () => {
    expect(
      resolveWhatsAppProviderId({ storeProvider: 'meta', envProvider: 'evolution' })
    ).toBe('meta');
    expect(
      resolveWhatsAppProviderId({ storeProvider: 'evolution', envProvider: 'meta' })
    ).toBe('evolution');
  });

  it('sem escolha da loja, vale o padrão do sistema', () => {
    expect(resolveWhatsAppProviderId({ storeProvider: null, envProvider: 'evolution' })).toBe(
      'evolution'
    );
    expect(resolveWhatsAppProviderId({ storeProvider: null, envProvider: null })).toBe('meta');
    expect(resolveWhatsAppProviderId({})).toBe('meta');
  });

  it('valor inválido cai para meta', () => {
    expect(
      resolveWhatsAppProviderId({ storeProvider: 'banana', envProvider: 'evolution' })
    ).toBe('evolution');
    expect(resolveWhatsAppProviderId({ storeProvider: 'banana', envProvider: null })).toBe(
      'meta'
    );
  });
});

describe('resolveWhatsAppProvidersConfig', () => {
  it('lê as variáveis dos dois provedores', () => {
    const config = resolveWhatsAppProvidersConfig({
      WHATSAPP_PROVIDER: 'evolution',
      WHATSAPP_TOKEN: 'meta-token',
      WHATSAPP_PHONE_NUMBER_ID: '123',
      EVOLUTION_API_URL: 'https://evo.exemplo/',
      EVOLUTION_API_KEY: 'evo-key',
      EVOLUTION_INSTANCE_NAME: 'pizzaria',
    });
    expect(config.defaultProvider).toBe('evolution');
    expect(config.meta.configured).toBe(true);
    expect(config.evolution.configured).toBe(true);
    expect(config.evolution.apiUrl).toBe('https://evo.exemplo');
  });

  it('sem variáveis, nada está configurado e o padrão é meta', () => {
    const config = resolveWhatsAppProvidersConfig({});
    expect(config.defaultProvider).toBe('meta');
    expect(config.meta.configured).toBe(false);
    expect(config.evolution.configured).toBe(false);
  });
});

describe('createWhatsAppProvider', () => {
  it('cria os dois provedores com o flag configured correto', () => {
    const config = resolveWhatsAppProvidersConfig({
      WHATSAPP_TOKEN: 'meta-token',
      WHATSAPP_PHONE_NUMBER_ID: '123',
      EVOLUTION_API_URL: 'https://evo.exemplo',
      EVOLUTION_API_KEY: 'evo-key',
      EVOLUTION_INSTANCE_NAME: 'pizzaria',
    });
    const meta = createWhatsAppProvider('meta', config);
    expect(meta.id).toBe('meta');
    expect(meta.configured).toBe(true);
    const evolution = createWhatsAppProvider('evolution', config);
    expect(evolution.id).toBe('evolution');
    expect(evolution.configured).toBe(true);
    const unconfigured = createWhatsAppProvider(
      'evolution',
      resolveWhatsAppProvidersConfig({})
    );
    expect(unconfigured.configured).toBe(false);
  });
});
