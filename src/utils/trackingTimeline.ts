import type { DeliveryMode, OrderStatus } from '../types/domain';
import { ORDER_STATUS_LABELS } from './pricing';

export interface TrackingStageInfo {
  status: OrderStatus;
  label: string;
  description: string;
}

export const DELIVERY_TIMELINE_STATUSES: OrderStatus[] = [
  'received',
  'accepted',
  'preparing',
  'ready',
  'out_for_delivery',
  'delivered',
];

export const PICKUP_TIMELINE_STATUSES: OrderStatus[] = [
  'received',
  'accepted',
  'preparing',
  'ready',
  'delivered',
];

export function getContextualStatusLabel(status: OrderStatus, deliveryMode: DeliveryMode): string {
  if (deliveryMode === 'pickup') {
    if (status === 'ready') return 'Pronto para retirada';
    if (status === 'delivered') return 'Retirado';
  }
  return ORDER_STATUS_LABELS[status] ?? status;
}

export function getTrackingStages(deliveryMode: DeliveryMode): TrackingStageInfo[] {
  if (deliveryMode === 'pickup') {
    return [
      {
        status: 'received',
        label: 'Pedido recebido',
        description: 'Seu pedido chegou à pizzaria e aguarda confirmação.',
      },
      {
        status: 'accepted',
        label: 'Confirmado',
        description: 'A pizzaria confirmou seu pedido.',
      },
      {
        status: 'preparing',
        label: 'Em preparação',
        description: 'A cozinha já está montando e assando sua pizza.',
      },
      {
        status: 'ready',
        label: 'Pronto para retirada',
        description: 'Sua pizza está quentinha e aguardando no balcão!',
      },
      {
        status: 'delivered',
        label: 'Retirado',
        description: 'Pedido retirado no balcão. Bom apetite!',
      },
    ];
  }

  return [
    {
      status: 'received',
      label: 'Pedido recebido',
      description: 'Seu pedido chegou até nós e aguarda confirmação.',
    },
    {
      status: 'accepted',
      label: 'Confirmado',
      description: 'A pizzaria aceitou seu pedido.',
    },
    {
      status: 'preparing',
      label: 'Em preparação',
      description: 'A cozinha já está preparando tudo com carinho.',
    },
    {
      status: 'ready',
      label: 'Pronto',
      description: 'Sua pizza está saindo do forno e sendo embalada!',
    },
    {
      status: 'out_for_delivery',
      label: 'Saiu para entrega',
      description: 'Seu pedido já está a caminho do seu endereço!',
    },
    {
      status: 'delivered',
      label: 'Entregue',
      description: 'Seu pedido foi entregue. Bom apetite!',
    },
  ];
}

export function getStatusFriendlyMessage(
  status: OrderStatus,
  deliveryMode: DeliveryMode,
  reason?: string
): { title: string; subtitle: string } {
  if (status === 'cancelled') {
    return {
      title: 'Pedido cancelado',
      subtitle: reason || 'Este pedido foi cancelado.',
    };
  }
  if (status === 'refused') {
    return {
      title: 'Pedido não aceito pela loja',
      subtitle: reason || 'A pizzaria não pôde confirmar este pedido no momento.',
    };
  }

  const stage = getTrackingStages(deliveryMode).find((s) => s.status === status);
  if (stage) {
    return {
      title: stage.label,
      subtitle: stage.description,
    };
  }
  return {
    title: getContextualStatusLabel(status, deliveryMode),
    subtitle: 'Acompanhando atualização em tempo real.',
  };
}

export function getTrackingProgressPercent(
  status: OrderStatus,
  deliveryMode: DeliveryMode
): number {
  if (status === 'cancelled' || status === 'refused') return 0;
  const stages = getTrackingStages(deliveryMode);
  const idx = stages.findIndex((s) => s.status === status);
  if (idx < 0) return 0;
  if (stages.length <= 1) return 100;
  return Math.round((idx / (stages.length - 1)) * 100);
}
