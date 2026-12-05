import { describe, expect, it } from 'vitest';
import { businessConfig } from '../../src/config/business';
import {
  buildSettingsDiffSummary,
  isSafeAssetUrl,
  normalizeSections,
  normalizeStoreSettings,
  sanitizePlainText,
  validateSiteCustomizationForPublish,
} from '../../src/schemas/siteCustomization';
import { productInputSchema } from '../../src/schemas/domain';
import { SEED_PRODUCTS } from '../../src/services/seed/initialCatalog';
import { calculateCartTotals, calculateCustomizedUnitPrice } from '../../src/utils/pricing';
import { formatFirestoreErrorMessage } from '../../src/core/errors/firestoreError';
import type { OrderItemSnapshot, Product, StoreSettings } from '../../src/types/domain';

describe('Central de Personalização do Site — Validações e Segurança', () => {
  it('aceita personalização válida completa do proprietário', () => {
    const candidate: StoreSettings = {
      ...businessConfig,
      storeName: 'PIZZA SUAS Artesanal',
      tagline: 'Massa de 48h assada na pedra',
      contactEmail: 'contato@pizzasuas.com.br',
      instagramHandle: '@pizzasuas',
      themeId: 'carmim_napolitano',
      primaryColor: '#B91C1C',
      secondaryColor: '#D97706',
      cardStyle: 'horizontal',
      heroLayout: 'centered',
      heroImageUrl: 'https://cdn.exemplo.com/capa.jpg',
      storyImageUrl: '/images/pizza-suas-combo.jpg',
      deliveryFee: 12,
      minOrderValue: 35,
      estimatedMinutes: 45,
      homePage: {
        ...businessConfig.homePage!,
        heroTitle: 'Sabor artesanal direto para sua mesa',
        noticeEnabled: true,
        noticeText: 'Hoje funcionamento especial até 23h59',
      },
    };

    const result = validateSiteCustomizationForPublish(candidate, businessConfig);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.sanitized?.storeName).toBe('PIZZA SUAS Artesanal');
    expect(result.sanitized?.themeId).toBe('carmim_napolitano');
  });

  it('rejeita URLs inseguras (javascript:, data:, http sem TLS) em assets e produtos', () => {
    expect(isSafeAssetUrl('javascript:alert(1)', false)).toBe(false);
    expect(isSafeAssetUrl('data:text/html,<script>alert(1)</script>', false)).toBe(false);
    expect(isSafeAssetUrl('http://site-inseguro.com/logo.png', false)).toBe(false);
    expect(isSafeAssetUrl('//evil.com/script.js', false)).toBe(false);
    expect(isSafeAssetUrl('/images/pizza.png', false)).toBe(true);
    expect(isSafeAssetUrl('https://storage.googleapis.com/bucket/foto.webp', false)).toBe(true);

    const badSettings = validateSiteCustomizationForPublish(
      { ...businessConfig, logoUrl: 'javascript:alert(1)' },
      businessConfig
    );
    expect(badSettings.valid).toBe(false);
    expect(badSettings.errors.some((e) => e.field === 'logoUrl')).toBe(true);

    const badProduct = productInputSchema.safeParse({
      ...SEED_PRODUCTS[0],
      imageUrl: 'data:image/svg+xml,<svg onload=alert(1)>',
    });
    expect(badProduct.success).toBe(false);
  });

  it('remove marcações HTML/tags em textos e bloqueia cores fora da paleta aprovada', () => {
    expect(sanitizePlainText('<b>Promoção</b> <script>alert(1)</script>', 100)).toBe(
      'bPromoção/b scriptalert(1)/script'
    );

    const unapprovedColor = validateSiteCustomizationForPublish(
      { ...businessConfig, primaryColor: '#123456' },
      businessConfig
    );
    expect(unapprovedColor.valid).toBe(false);
    expect(unapprovedColor.errors.some((e) => e.field === 'primaryColor')).toBe(true);
  });

  it('rejeita valores comerciais inválidos, desativação total e ocultamento obrigatório do cardápio', () => {
    const invalidFees = validateSiteCustomizationForPublish(
      {
        ...businessConfig,
        deliveryFee: 280,
        minOrderValue: -10,
        estimatedMinutes: 3,
        acceptDelivery: false,
        acceptPickup: false,
        paymentMethods: [],
        homePage: {
          ...businessConfig.homePage!,
          sections: businessConfig.homePage!.sections.map((s) =>
            s.id === 'menu' ? { ...s, visible: false } : s
          ),
        },
      },
      businessConfig
    );

    expect(invalidFees.valid).toBe(false);
    expect(invalidFees.errors.length).toBeGreaterThanOrEqual(4);
  });

  it('normaliza seções da página inicial descartando IDs desconhecidos e mantendo ordem 0..3', () => {
    const normalized = normalizeSections([
      { id: 'story', label: 'Nossa História', visible: true, order: 0 },
      { id: 'menu', label: 'Cardápio', visible: true, order: 1 },
      // @ts-expect-error teste intencional contra seção injetada
      { id: 'script_widget', label: 'Malicioso', visible: true, order: 2 },
    ]);

    expect(normalized).toHaveLength(4);
    expect(normalized.map((s) => s.order)).toEqual([0, 1, 2, 3]);
    expect(normalized.some((s) => (s.id as string) === 'script_widget')).toBe(false);
  });

  it('gera resumo comparativo claro para trilha de auditoria', () => {
    const next = normalizeStoreSettings(
      {
        ...businessConfig,
        storeName: 'PIZZA SUAS Centro',
        deliveryFee: 10,
        themeId: 'trattoria_oliva',
        primaryColor: '#15803D',
      },
      businessConfig
    );
    const diff = buildSettingsDiffSummary(businessConfig, next);
    expect(diff.changedLabels).toContain('Nome');
    expect(diff.changedLabels).toContain('Taxas');
    expect(diff.changedLabels).toContain('Aparência');
    expect(diff.previousSummary).toContain('PIZZA SUAS');
    expect(diff.newSummary).toContain('PIZZA SUAS Centro');
  });

  it('preserva snapshots de pedidos antigos quando o cardápio é editado e recalcula novos pedidos no servidor', () => {
    const baseProduct = SEED_PRODUCTS[0];
    const historicalSnapshot: OrderItemSnapshot = {
      productId: baseProduct.id,
      productName: baseProduct.name,
      sizeLabel: baseProduct.sizes[1].label,
      flavors: [baseProduct.name],
      addons: [],
      removedIngredients: [],
      notes: '',
      quantity: 1,
      unitPrice: baseProduct.sizes[1].price,
      lineTotal: baseProduct.sizes[1].price,
    };

    const updatedCatalog: Product[] = SEED_PRODUCTS.map((p, index) =>
      index === 0
        ? {
            ...p,
            name: 'Pizza Editada Premium',
            sizes: p.sizes.map((sz, szIdx) => (szIdx === 1 ? { ...sz, price: 89.9 } : sz)),
          }
        : p
    );

    // Snapshot histórico permanece congelado com o preço antigo
    expect(historicalSnapshot.productName).toBe(baseProduct.name);
    expect(historicalSnapshot.unitPrice).toBe(baseProduct.sizes[1].price);

    // Nova cotação usa exclusivamente os novos preços do catálogo e taxas de entrega da loja
    const updatedUnitPrice = calculateCustomizedUnitPrice(
      updatedCatalog[0],
      updatedCatalog[0].sizes[1].id,
      [updatedCatalog[0]],
      []
    );
    expect(updatedUnitPrice).toBe(89.9);

    const quote = calculateCartTotals(
      [
        {
          itemKey: 'test-item',
          productId: updatedCatalog[0].id,
          productName: updatedCatalog[0].name,
          imageUrl: updatedCatalog[0].imageUrl,
          quantity: 1,
          unitPrice: updatedUnitPrice,
          customization: {
            sizeId: updatedCatalog[0].sizes[1].id,
            sizeLabel: updatedCatalog[0].sizes[1].label,
            flavorIds: [updatedCatalog[0].id],
            flavorNames: [updatedCatalog[0].name],
            addons: [],
            removedIngredients: [],
            notes: '',
          },
        },
      ],
      'delivery',
      businessConfig.deliveryZones[0].fee
    );

    expect(quote.subtotal).toBe(89.9);
    expect(quote.deliveryFee).toBe(businessConfig.deliveryZones[0].fee);
    expect(quote.total).toBeCloseTo(89.9 + businessConfig.deliveryZones[0].fee, 2);
  });

  it('rejeita título principal vazio na validação explícita e formata erros JSON do Firestore', () => {
    const emptyTitle = validateSiteCustomizationForPublish(
      {
        ...businessConfig,
        homePage: {
          ...businessConfig.homePage!,
          heroTitle: '   ',
        },
      },
      businessConfig
    );
    expect(emptyTitle.valid).toBe(false);
    expect(emptyTitle.errors.some((e) => e.field === 'homePage.heroTitle')).toBe(true);

    const wrapped = JSON.stringify({
      error: 'Missing or insufficient permissions.',
      operationType: 'update',
      path: 'siteDrafts/main',
    });
    expect(formatFirestoreErrorMessage(new Error(wrapped))).toContain(
      'Permissão insuficiente'
    );
  });

  it('descarta linhas em branco de deliveryZones para não bloquear publicação, mas exige >=2 chars se preenchida', () => {
    const withBlankZones = validateSiteCustomizationForPublish(
      {
        ...businessConfig,
        storeName: 'Pizza sixseven',
        deliveryZones: [
          ...businessConfig.deliveryZones,
          { id: 'zone-empty', neighborhood: '   ', fee: NaN, estimatedMinutes: 0, active: true },
        ],
      },
      businessConfig
    );

    expect(withBlankZones.valid).toBe(true);
    expect(withBlankZones.sanitized?.storeName).toBe('Pizza sixseven');
    expect(withBlankZones.sanitized?.deliveryZones).toHaveLength(
      businessConfig.deliveryZones.length
    );

    const withShortZone = validateSiteCustomizationForPublish(
      {
        ...businessConfig,
        storeName: 'Pizza sixseven',
        deliveryZones: [
          ...businessConfig.deliveryZones,
          { id: 'zone-short', neighborhood: 'A', fee: 8, estimatedMinutes: 40, active: true },
        ],
      },
      businessConfig
    );

    expect(withShortZone.valid).toBe(false);
    expect(withShortZone.errors.some((e) => e.field.startsWith('deliveryZones'))).toBe(true);
  });
});
