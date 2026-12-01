import { describe, expect, it } from 'vitest';
import {
  buildCartItemKey,
  calculateCartTotals,
  calculateCouponDiscount,
  calculateCustomizedUnitPrice,
  canTransitionOrderStatus,
  isStoreCurrentlyOpen,
} from '../../src/utils/pricing';
import { SEED_PRODUCTS } from '../../src/services/seed/initialCatalog';
import { businessConfig } from '../../src/config/business';
import type { CartItem, Coupon } from '../../src/types/domain';

describe('Engine de Preços, Cupons e Transições', () => {
  const mussarela = SEED_PRODUCTS.find((p) => p.id === 'pizza-suas-mussarela')!;
  const quatroQueijos = SEED_PRODUCTS.find((p) => p.id === 'pizza-suas-quatro-queijos')!;

  it('calcula preço de pizza única com adicionais respeitando maxQty', () => {
    const unit = calculateCustomizedUnitPrice(mussarela, 'g', [mussarela], [
      { id: 'borda-catupiry', quantity: 1 },
      { id: 'extra-mussarela', quantity: 5 }, // maxQty = 2
    ]);
    // Grande (56.9) + Catupiry (9.0) + 2 * Mussarela Extra (15.0) = 80.9
    expect(unit).toBe(80.9);
  });

  it('aplica regra de maior valor para múltiplos sabores', () => {
    const unit = calculateCustomizedUnitPrice(
      mussarela,
      'g',
      [mussarela, quatroQueijos],
      []
    );
    expect(unit).toBe(64.9);
  });

  it('aplica regra de média para múltiplos sabores quando configurado', () => {
    const avgProduct = { ...mussarela, flavorPricingRule: 'average' as const };
    const unit = calculateCustomizedUnitPrice(
      avgProduct,
      'g',
      [avgProduct, quatroQueijos],
      []
    );
    expect(unit).toBe(60.9);
  });

  it('gera chave determinística considerando opções em qualquer ordem', () => {
    const k1 = buildCartItemKey(
      'pizza-suas-mussarela',
      'g',
      ['pizza-suas-mussarela', 'pizza-suas-calabresa'],
      [{ id: 'borda-catupiry', quantity: 1 }],
      ['Orégano', 'Azeitonas'],
      'bem assada'
    );
    const k2 = buildCartItemKey(
      'pizza-suas-mussarela',
      'g',
      ['pizza-suas-calabresa', 'pizza-suas-mussarela'],
      [{ id: 'borda-catupiry', quantity: 1 }],
      ['Azeitonas', 'Orégano'],
      'bem assada'
    );
    expect(k1).toBe(k2);
  });

  it('valida desconto de cupom e totais de carrinho (entrega vs retirada)', () => {
    const coupon: Coupon = {
      id: 'TEST10',
      code: 'TEST10',
      discountType: 'percentage',
      value: 10,
      minOrderValue: 40,
      maxUses: 10,
      usedCount: 0,
      active: true,
    };

    const items: CartItem[] = [
      {
        itemKey: 'k1',
        productId: mussarela.id,
        productName: mussarela.name,
        imageUrl: mussarela.imageUrl,
        quantity: 2,
        unitPrice: 50,
        customization: {
          sizeId: 'g',
          sizeLabel: 'Grande',
          flavorIds: [mussarela.id],
          flavorNames: [mussarela.name],
          addons: [],
          removedIngredients: [],
          notes: '',
        },
      },
    ];

    expect(calculateCouponDiscount(30, coupon)).toBe(0);
    const deliveryTotals = calculateCartTotals(items, 'delivery', 8, coupon);
    expect(deliveryTotals).toEqual({ subtotal: 100, discount: 10, deliveryFee: 8, total: 98 });

    const pickupTotals = calculateCartTotals(items, 'pickup', 8, coupon);
    expect(pickupTotals).toEqual({ subtotal: 100, discount: 10, deliveryFee: 0, total: 90 });
  });

  it('valida máquina de estados de pedidos e bloqueia saltos inválidos', () => {
    expect(canTransitionOrderStatus('received', 'accepted')).toBe(true);
    expect(canTransitionOrderStatus('received', 'delivered')).toBe(false);
    expect(canTransitionOrderStatus('delivered', 'cancelled')).toBe(false);
    expect(canTransitionOrderStatus('cancelled', 'accepted')).toBe(false);
  });

  it('respeita override de abertura e fechamento da loja', () => {
    expect(isStoreCurrentlyOpen({ ...businessConfig, isOpenOverride: 'open' }).isOpen).toBe(true);
    expect(isStoreCurrentlyOpen({ ...businessConfig, isOpenOverride: 'closed' }).isOpen).toBe(false);
  });
});
