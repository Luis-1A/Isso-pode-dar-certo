import { describe, expect, it } from 'vitest';
import {
  chatMessageSchema,
  couponInputSchema,
  customerCheckoutSchema,
  productInputSchema,
} from '../../src/schemas/domain';

describe('Validação de Schemas e Limites', () => {
  it('rejeita checkout com nome ou telefone inválidos', () => {
    const res = customerCheckoutSchema.safeParse({
      customerName: 'A',
      customerPhone: '123',
      deliveryMode: 'pickup',
      paymentMethod: 'pix',
    });
    expect(res.success).toBe(false);
  });

  it('rejeita cupom com código fora do padrão', () => {
    const res = couponInputSchema.safeParse({
      code: 'cupom invalido!',
      discountType: 'percentage',
      value: 10,
      minOrderValue: 20,
      maxUses: 100,
      active: true,
    });
    expect(res.success).toBe(false);
  });

  it('rejeita produto sem tamanhos cadastrados', () => {
    const res = productInputSchema.safeParse({
      name: 'Pizza Teste',
      slug: 'pizza-teste',
      categoryId: 'cat-tradicionais',
      description: 'Descrição válida para teste',
      imageUrl: '/images/pizza.png',
      basePrice: 40,
      active: true,
      available: true,
      featured: false,
      allowMultipleFlavors: true,
      maxFlavors: 2,
      flavorPricingRule: 'highest',
      sizes: [],
      addons: [],
      removableIngredients: [],
    });
    expect(res.success).toBe(false);
  });

  it('rejeita mensagem de chat acima de 500 caracteres', () => {
    const res = chatMessageSchema.safeParse({ text: 'x'.repeat(501) });
    expect(res.success).toBe(false);
  });
});
