import { describe, expect, it } from 'vitest';
import { featuresConfig } from '../../src/config/features';
import { evaluateModuleRegistry } from '../../src/core/modules/registry';

describe('Registro Modular e Isolamento de Dependências', () => {
  it('mantém todos os módulos ativos quando todas as flags estão habilitadas', () => {
    const diag = evaluateModuleRegistry(featuresConfig);
    expect(diag.storefront.active).toBe(true);
    expect(diag.checkout.active).toBe(true);
    expect(diag.coupons.active).toBe(true);
    expect(diag.loyalty.active).toBe(true);
    expect(diag.reviews.active).toBe(true);
    expect(diag.customerChat.active).toBe(true);
  });

  it('desativa módulos opcionais sem quebrar o Core nem o storefront', () => {
    const diag = evaluateModuleRegistry({
      ...featuresConfig,
      coupons: false,
      loyalty: false,
      reviews: false,
      customerChat: false,
      scheduling: false,
      deliveryManagement: false,
      advancedReports: false,
      promotions: false,
    });

    expect(diag.coupons.active).toBe(false);
    expect(diag.loyalty.active).toBe(false);
    expect(diag.reviews.active).toBe(false);
    expect(diag.customerChat.active).toBe(false);
    expect(diag.storefront.active).toBe(true);
    expect(diag.products.active).toBe(true);
    expect(diag.orders.active).toBe(true);
    expect(diag.checkout.active).toBe(true);
  });

  it('impede checkout quando cart é desativado e reporta dependência ausente', () => {
    const diag = evaluateModuleRegistry({
      ...featuresConfig,
      cart: false,
    });
    expect(diag.cart.active).toBe(false);
    expect(diag.checkout.active).toBe(false);
    expect(diag.checkout.missingDependencies).toContain('cart');
    expect(diag.coupons.active).toBe(false);
  });
});
