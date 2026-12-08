// Cliente (painel admin): avisa o servidor para notificar o cliente no
// WhatsApp quando o status de um pedido muda.
//
// Fire-and-forget por desenho: uma falha aqui nunca desfaz a atualização do
// pedido e nunca mostra erro ao operador. O servidor resolve o provedor
// (escolha da loja ou padrão do sistema) e só envia quando há opt-in LGPD
// e provedor configurado; sem isso, responde { sent: false } sem erro.

import { auth } from '../firebase/client.js';
import { integrationsConfig } from '../../config/checkout.js';
import type { Order, OrderStatus } from '../../types/domain';

export interface WhatsAppNotifyResult {
  sent: boolean;
  provider?: 'meta' | 'evolution' | null;
  reason?: string;
}

export async function notifyOrderStatusChange(
  order: Order,
  nextStatus: OrderStatus
): Promise<WhatsAppNotifyResult> {
  try {
    const user = auth.currentUser;
    if (!user) return { sent: false, reason: 'no_session' };
    const idToken = await user.getIdToken();
    const res = await fetch(`${integrationsConfig.apiBaseUrl}/whatsapp/notify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        orderId: order.id,
        trackingCode: order.trackingCode,
        status: nextStatus,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        whatsappOptIn: order.whatsappOptIn === true,
        deliveryMode: order.deliveryMode,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as WhatsAppNotifyResult;
    return { sent: Boolean(data.sent), provider: data.provider, reason: data.reason };
  } catch (err) {
    console.warn('Falha ao notificar pedido no WhatsApp:', err);
    return { sent: false, reason: 'request_failed' };
  }
}
