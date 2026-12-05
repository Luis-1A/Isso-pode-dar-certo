import { describe, expect, it } from 'vitest';
import {
  formatCepBR,
  formatPaymentMethodLabel,
  formatPhoneBR,
  onlyDigits,
} from '../../src/utils/formatters';
import {
  getContextualStatusLabel,
  getStatusFriendlyMessage,
  getTrackingProgressPercent,
  getTrackingStages,
} from '../../src/utils/trackingTimeline';
import { computeAuthoritativeQuote } from '../../src/services/checkout/quoteEngine';
import { businessConfig } from '../../src/config/business';
import { generateAvailableSlots } from '../../src/utils/scheduling';
import { SEED_PRODUCTS } from '../../src/services/seed/initialCatalog';
import type { CartItem } from '../../src/types/domain';

function makeCartItem(productIndex = 0, quantity = 1): CartItem {
  const product = SEED_PRODUCTS[productIndex];
  const size = product.sizes[product.sizes.length - 1] ?? product.sizes[0];
  return {
    itemKey: `${product.id}|${size.id}`,
    productId: product.id,
    productName: product.name,
    imageUrl: product.imageUrl,
    quantity,
    unitPrice: size.price,
    customization: {
      sizeId: size.id,
      sizeLabel: size.label,
      flavorIds: [product.id],
      flavorNames: [product.name],
      addons: [],
      removedIngredients: [],
      notes: '',
    },
  };
}

describe('Experiência do Cliente — Máscaras, Rastreamento e Cotação Segura', () => {
  it('aplica máscaras brasileiras de telefone e CEP corretamente', () => {
    expect(onlyDigits('(11) 98765-4321')).toBe('11987654321');
    expect(formatPhoneBR('11987654321')).toBe('(11) 98765-4321');
    expect(formatPhoneBR('1133334444')).toBe('(11) 3333-4444');
    expect(formatCepBR('12345678')).toBe('12345-678');
    expect(formatPaymentMethodLabel('card_on_delivery', 'pickup')).toBe('Cartão na retirada');
    expect(formatPaymentMethodLabel('card_on_delivery', 'delivery')).toBe('Cartão na entrega');
  });

  it('resolve estágios e rótulos contextuais distintos para entrega vs retirada', () => {
    const deliveryStages = getTrackingStages('delivery');
    const pickupStages = getTrackingStages('pickup');

    expect(deliveryStages.map((s) => s.status)).toContain('out_for_delivery');
    expect(pickupStages.map((s) => s.status)).not.toContain('out_for_delivery');

    expect(getContextualStatusLabel('ready', 'pickup')).toBe('Pronto para retirada');
    expect(getContextualStatusLabel('delivered', 'pickup')).toBe('Retirado');
    expect(getContextualStatusLabel('ready', 'delivery')).toBe('Pronto');

    expect(getTrackingProgressPercent('received', 'delivery')).toBe(0);
    expect(getTrackingProgressPercent('delivered', 'delivery')).toBe(100);
    expect(getTrackingProgressPercent('delivered', 'pickup')).toBe(100);
    expect(getTrackingProgressPercent('cancelled', 'delivery')).toBe(0);

    const cancelledMsg = getStatusFriendlyMessage('cancelled', 'delivery', 'Solicitado pelo cliente');
    expect(cancelledMsg.title).toBe('Pedido cancelado');
    expect(cancelledMsg.subtitle).toBe('Solicitado pelo cliente');
  });

  it('rejeita carrinho vazio e calcula cotação oficial para retirada sem taxa', async () => {
    const validSlot = generateAvailableSlots(businessConfig, {}, new Date())[0]?.iso;
    expect(validSlot).toBeTruthy();

    const emptyRes = await computeAuthoritativeQuote({
      items: [],
      deliveryMode: 'delivery',
    });
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.valid).toBe(false);

    const pickupRes = await computeAuthoritativeQuote({
      items: [makeCartItem(0, 1)],
      deliveryMode: 'pickup',
      paymentMethod: 'pix',
      scheduledFor: validSlot,
    });
    expect(pickupRes.status).toBe(200);
    expect(pickupRes.body.valid).toBe(true);
    expect(pickupRes.body.deliveryFee).toBe(0);
    expect(Number(pickupRes.body.total)).toBe(Number(pickupRes.body.subtotal));
  });

  it('rejeita bairro não atendido quando há zonas ativas e valida cupom no servidor', async () => {
    const validSlot = generateAvailableSlots(businessConfig, {}, new Date())[0]?.iso;
    expect(validSlot).toBeTruthy();

    const invalidZoneRes = await computeAuthoritativeQuote({
      items: [makeCartItem(0, 1)],
      deliveryMode: 'delivery',
      neighborhood: 'Bairro Inventado Inexistente',
      paymentMethod: 'pix',
      scheduledFor: validSlot,
    });
    expect(invalidZoneRes.status).toBe(400);
    expect(String(invalidZoneRes.body.error)).toContain('Bairro não atendido');

    const invalidCouponRes = await computeAuthoritativeQuote({
      items: [makeCartItem(0, 1)],
      deliveryMode: 'pickup',
      couponCode: 'CUPOM_INEXISTENTE',
      scheduledFor: validSlot,
    });
    expect(invalidCouponRes.status).toBe(400);
    expect(invalidCouponRes.body.valid).toBe(false);
  });
});
