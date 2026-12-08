import { z } from 'zod';
import {
  ALLOWED_HOME_SECTION_IDS,
  APPROVED_COLOR_HEX_SET,
  CUSTOMIZATION_LIMITS,
  DEFAULT_HOME_PAGE_CONFIG,
  DEFAULT_HOME_SECTIONS,
  DEFAULT_INVENTORY_CONFIG,
  DEFAULT_PRINTING_CONFIG,
  DEFAULT_SCHEDULING_CONFIG,
} from '../config/siteCustomization.js';
import { featuresConfig, type FeaturesConfig } from '../config/features.js';
import type {
  DeliveryZone,
  HomePageConfig,
  HomeSectionConfig,
  HomeSectionId,
  InventoryConfig,
  OpeningHour,
  PrintingConfig,
  SchedulingConfig,
  StoreSettings,
} from '../types/domain';

const TIME_HH_MM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

export function isSafeAssetUrl(value: string, allowEmpty = true): boolean {
  const trimmed = value.trim();
  if (!trimmed) return allowEmpty;
  if (trimmed.length > 500) return false;
  if (/[<>'"`\s]/.test(trimmed)) return false;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:')
  ) {
    return false;
  }

  // Relative safe paths under public (/images/ or /assets/)
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.includes('..')) return false;
    return /^\/(images|assets)\/[a-zA-Z0-9._/-]+$/.test(trimmed);
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizePlainText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  // Strip control chars and angle brackets to eliminate inline markup ambiguity
  const withoutControls = Array.from(value)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('');
  return withoutControls
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength);
}

export const openingHourSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  label: z.string().trim().min(2).max(30),
  openTime: z.string().regex(TIME_HH_MM_REGEX, 'Horário de abertura inválido (use HH:MM)'),
  closeTime: z.string().regex(TIME_HH_MM_REGEX, 'Horário de fechamento inválido (use HH:MM)'),
  closed: z.boolean(),
});

export const deliveryZoneSchema = z.object({
  id: z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/, 'ID de região inválido'),
  neighborhood: z
    .string()
    .trim()
    .min(2, 'Informe o nome do bairro/região com pelo menos 2 caracteres')
    .max(80, 'Nome do bairro excede 80 caracteres'),
  fee: z
    .number({ message: 'Taxa da região deve ser um número válido' })
    .min(0, 'Taxa de entrega não pode ser negativa')
    .max(CUSTOMIZATION_LIMITS.DELIVERY_FEE_MAX, `Taxa por região limitada a R$ ${CUSTOMIZATION_LIMITS.DELIVERY_FEE_MAX}`),
  estimatedMinutes: z
    .number({ message: 'Prazo deve ser numérico' })
    .int()
    .min(CUSTOMIZATION_LIMITS.ESTIMATED_MIN, `Prazo mínimo de ${CUSTOMIZATION_LIMITS.ESTIMATED_MIN} min`)
    .max(CUSTOMIZATION_LIMITS.ESTIMATED_MAX, `Prazo máximo de ${CUSTOMIZATION_LIMITS.ESTIMATED_MAX} min`),
  active: z.boolean(),
});

export const homeSectionSchema = z.object({
  id: z.enum(['hero', 'featured', 'menu', 'story']),
  label: z.string().trim().min(2).max(60),
  visible: z.boolean(),
  order: z.number().int().min(0).max(10),
});

export const homePageSchema = z.object({
  heroKicker: z.string().trim().max(80),
  heroTitle: z
    .string()
    .trim()
    .min(4, 'Título principal deve ter pelo menos 4 caracteres')
    .max(120, 'Título principal deve ter no máximo 120 caracteres'),
  heroSubtitle: z.string().trim().max(280),
  primaryCtaLabel: z
    .string()
    .trim()
    .min(2, 'Texto do botão principal obrigatório')
    .max(40),
  secondaryCtaLabel: z.string().trim().min(2, 'Texto do botão secundário obrigatório').max(40),
  promoBannerEnabled: z.boolean(),
  promoBannerText: z.string().trim().max(160),
  noticeEnabled: z.boolean(),
  noticeText: z.string().trim().max(220),
  featuredTitle: z.string().trim().min(2).max(80),
  featuredSubtitle: z.string().trim().max(160),
  menuTitle: z.string().trim().min(2).max(80),
  menuSubtitle: z.string().trim().max(160),
  storyTitle: z.string().trim().min(2).max(80),
  storyText: z.string().trim().max(400),
  sections: z.array(homeSectionSchema).length(4),
});

export const featureFlagsSchema = z.object({
  cart: z.boolean().optional(),
  checkout: z.boolean().optional(),
  orderTracking: z.boolean().optional(),
  coupons: z.boolean().optional(),
  loyalty: z.boolean().optional(),
  reviews: z.boolean().optional(),
  customerChat: z.boolean().optional(),
  scheduling: z.boolean().optional(),
  deliveryManagement: z.boolean().optional(),
  advancedReports: z.boolean().optional(),
  promotions: z.boolean().optional(),
  multiFlavor: z.boolean().optional(),
  kitchen: z.boolean().optional(),
  inventory: z.boolean().optional(),
  cashRegister: z.boolean().optional(),
  printing: z.boolean().optional(),
  assistant: z.boolean().optional(),
  notifications: z.boolean().optional(),
});

export const schedulingConfigSchema = z.object({
  enabled: z.boolean(),
  slotIntervalMinutes: z.number().int().min(15).max(120),
  minLeadMinutes: z.number().int().min(15).max(1440),
  maxOrdersPerSlot: z.number().int().min(1).max(100),
  maxDaysAhead: z.number().int().min(1).max(30),
});

export const printingConfigSchema = z.object({
  autoPrintOnNewOrder: z.boolean(),
  autoPrintOnAccept: z.boolean(),
  paperWidth: z.enum(['58mm', '80mm']),
  copies: z.number().int().min(1).max(5),
  defaultTemplate: z.enum(['kitchen', 'customer', 'cashier']),
  bridgeWebhookUrl: z
    .string()
    .trim()
    .max(300)
    .refine(
      (v) => !v || /^https?:\/\/[a-zA-Z0-9._:-]+(\/.*)?$/.test(v),
      'URL do agente local de impressão inválida'
    )
    .optional()
    .default(''),
});

export const inventoryConfigSchema = z.object({
  deductOnStatus: z.enum(['accepted', 'preparing']),
  autoDisableOutOfStock: z.boolean(),
});

export const siteSettingsSchema = z
  .object({
    storeName: z
      .string()
      .trim()
      .min(2, 'Nome da pizzaria deve ter pelo menos 2 caracteres')
      .max(100, 'Nome da pizzaria deve ter no máximo 100 caracteres'),
    tagline: z.string().trim().max(200),
    phone: z.string().trim().max(40),
    whatsapp: z.string().trim().max(40),
    whatsappProvider: z.enum(['meta', 'evolution']).optional().default('meta'),
    address: z.string().trim().max(240),
    locationNote: z.string().trim().max(200).optional().default(''),
    contactEmail: z.string().trim().max(160).optional().default(''),
    instagramHandle: z.string().trim().max(80).optional().default(''),
    logoUrl: z
      .string()
      .trim()
      .max(500)
      .refine((v) => isSafeAssetUrl(v, true), 'URL de logotipo inválida. Use caminho local (/images/...) ou https://')
      .optional()
      .default('/images/pizzaSuasIcon.svg'),
    faviconUrl: z
      .string()
      .trim()
      .max(500)
      .refine((v) => isSafeAssetUrl(v, true), 'URL do ícone do site inválida. Use caminho local ou https://')
      .optional()
      .default('/images/pizzaSuasIcon.svg'),
    heroImageUrl: z
      .string()
      .trim()
      .max(500)
      .refine((v) => isSafeAssetUrl(v, true), 'URL da imagem de capa inválida. Use caminho local ou https://')
      .optional()
      .default(''),
    storyImageUrl: z
      .string()
      .trim()
      .max(500)
      .refine((v) => isSafeAssetUrl(v, true), 'URL da imagem institucional inválida. Use caminho local ou https://')
      .optional()
      .default(''),
    pixKey: z.string().trim().max(160).optional().default(''),
    isDemoData: z.boolean().optional().default(false),
    minOrderValue: z
      .number({ message: 'Pedido mínimo deve ser um número válido' })
      .min(0, 'Pedido mínimo não pode ser negativo')
      .max(CUSTOMIZATION_LIMITS.MIN_ORDER_MAX, `Pedido mínimo limitado a R$ ${CUSTOMIZATION_LIMITS.MIN_ORDER_MAX}`),
    deliveryFee: z
      .number({ message: 'Taxa de entrega padrão deve ser um número válido' })
      .min(0, 'Taxa de entrega padrão não pode ser negativa')
      .max(CUSTOMIZATION_LIMITS.DELIVERY_FEE_MAX, `Taxa padrão limitada a R$ ${CUSTOMIZATION_LIMITS.DELIVERY_FEE_MAX}`),
    estimatedMinutes: z
      .number({ message: 'Tempo estimado deve ser um número válido' })
      .int()
      .min(CUSTOMIZATION_LIMITS.ESTIMATED_MIN, `Tempo estimado mínimo de ${CUSTOMIZATION_LIMITS.ESTIMATED_MIN} min`)
      .max(CUSTOMIZATION_LIMITS.ESTIMATED_MAX, `Tempo estimado máximo de ${CUSTOMIZATION_LIMITS.ESTIMATED_MAX} min`),
    isOpenOverride: z.enum(['auto', 'open', 'closed']),
    acceptPickup: z.boolean(),
    acceptDelivery: z.boolean(),
    pickupInstructions: z.string().trim().max(200).optional().default(''),
    serviceMessage: z.string().trim().max(180).optional().default(''),
    operatingNotice: z.string().trim().max(180).optional().default(''),
    paymentMethods: z
      .array(z.enum(['pix', 'card_on_delivery', 'cash']))
      .min(1, 'Ative pelo menos uma forma de pagamento')
      .max(3),
    deliveryZones: z
      .array(deliveryZoneSchema)
      .max(CUSTOMIZATION_LIMITS.MAX_DELIVERY_ZONES, `Máximo de ${CUSTOMIZATION_LIMITS.MAX_DELIVERY_ZONES} regiões de entrega`),
    openingHours: z.array(openingHourSchema).length(7, 'Os 7 dias da semana devem estar configurados'),
    primaryColor: z
      .string()
      .trim()
      .regex(HEX_COLOR_REGEX, 'Cor principal inválida')
      .refine((hex) => APPROVED_COLOR_HEX_SET.has(hex.toUpperCase()), 'Escolha uma cor principal da paleta aprovada'),
    secondaryColor: z
      .string()
      .trim()
      .regex(HEX_COLOR_REGEX, 'Cor secundária inválida')
      .refine((hex) => APPROVED_COLOR_HEX_SET.has(hex.toUpperCase()), 'Escolha uma cor secundária da paleta aprovada'),
    themeId: z
      .enum(['forno_classico', 'bistro_noturno', 'trattoria_oliva', 'carmim_napolitano'])
      .optional()
      .default('forno_classico'),
    cardStyle: z.enum(['vertical', 'horizontal']).optional().default('vertical'),
    heroLayout: z.enum(['split', 'centered']).optional().default('split'),
    homePage: homePageSchema,
    featureFlags: featureFlagsSchema.optional(),
    schedulingConfig: schedulingConfigSchema.optional(),
    printingConfig: printingConfigSchema.optional(),
    inventoryConfig: inventoryConfigSchema.optional(),
    publishedVersion: z.number().int().min(1).optional().default(1),
  })
  .superRefine((data, ctx) => {
    if (!data.acceptDelivery && !data.acceptPickup) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['acceptDelivery'],
        message: 'Ative pelo menos Entrega ou Retirada no balcão para receber pedidos.',
      });
    }

    if (data.paymentMethods.includes('pix') && !data.isDemoData && !data.pixKey?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['pixKey'],
        message: 'Informe uma chave Pix válida ou desative o pagamento via Pix.',
      });
    }

    if (data.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.contactEmail)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['contactEmail'],
        message: 'E-mail de contato inválido.',
      });
    }

    // Ensure menu section remains visible if store accepts orders so customers can always order
    const menuSection = data.homePage.sections.find((s) => s.id === 'menu');
    if (!menuSection || !menuSection.visible) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['homePage', 'sections'],
        message: 'A seção "Cardápio completo" precisa permanecer visível na página inicial.',
      });
    }

    // Check unique section IDs
    const ids = new Set(data.homePage.sections.map((s) => s.id));
    if (ids.size !== ALLOWED_HOME_SECTION_IDS.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['homePage', 'sections'],
        message: 'Estrutura de seções da página inicial inválida.',
      });
    }

    // Validate open days have valid non-equal open and close times
    for (const hour of data.openingHours) {
      if (!hour.closed && hour.openTime === hour.closeTime) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['openingHours'],
          message: `${hour.label}: horário de abertura e fechamento não podem ser iguais.`,
        });
      }
    }
  });

export function normalizeSections(sections?: HomeSectionConfig[]): HomeSectionConfig[] {
  const byId = new Map<HomeSectionId, HomeSectionConfig>();
  (sections ?? []).forEach((s) => {
    if (ALLOWED_HOME_SECTION_IDS.includes(s.id)) {
      byId.set(s.id, { ...s });
    }
  });

  const merged = DEFAULT_HOME_SECTIONS.map((def, idx) => {
    const found = byId.get(def.id);
    return {
      id: def.id,
      label: sanitizePlainText(found?.label || def.label, 60) || def.label,
      visible: found ? Boolean(found.visible) : def.visible,
      order: typeof found?.order === 'number' && Number.isFinite(found.order) ? found.order : idx,
    };
  });

  return merged
    .sort((a, b) => a.order - b.order)
    .map((sec, index) => ({ ...sec, order: index }));
}

export function normalizeHomePageConfig(input?: Partial<HomePageConfig>): HomePageConfig {
  return {
    heroKicker: sanitizePlainText(input?.heroKicker ?? DEFAULT_HOME_PAGE_CONFIG.heroKicker, 80),
    heroTitle:
      sanitizePlainText(input?.heroTitle ?? DEFAULT_HOME_PAGE_CONFIG.heroTitle, 120) ||
      DEFAULT_HOME_PAGE_CONFIG.heroTitle,
    heroSubtitle: sanitizePlainText(input?.heroSubtitle ?? DEFAULT_HOME_PAGE_CONFIG.heroSubtitle, 280),
    primaryCtaLabel:
      sanitizePlainText(input?.primaryCtaLabel ?? DEFAULT_HOME_PAGE_CONFIG.primaryCtaLabel, 40) ||
      DEFAULT_HOME_PAGE_CONFIG.primaryCtaLabel,
    secondaryCtaLabel:
      sanitizePlainText(input?.secondaryCtaLabel ?? DEFAULT_HOME_PAGE_CONFIG.secondaryCtaLabel, 40) ||
      DEFAULT_HOME_PAGE_CONFIG.secondaryCtaLabel,
    promoBannerEnabled: Boolean(
      input?.promoBannerEnabled ?? DEFAULT_HOME_PAGE_CONFIG.promoBannerEnabled
    ),
    promoBannerText: sanitizePlainText(
      input?.promoBannerText ?? DEFAULT_HOME_PAGE_CONFIG.promoBannerText,
      160
    ),
    noticeEnabled: Boolean(input?.noticeEnabled ?? DEFAULT_HOME_PAGE_CONFIG.noticeEnabled),
    noticeText: sanitizePlainText(input?.noticeText ?? DEFAULT_HOME_PAGE_CONFIG.noticeText, 220),
    featuredTitle:
      sanitizePlainText(input?.featuredTitle ?? DEFAULT_HOME_PAGE_CONFIG.featuredTitle, 80) ||
      DEFAULT_HOME_PAGE_CONFIG.featuredTitle,
    featuredSubtitle: sanitizePlainText(
      input?.featuredSubtitle ?? DEFAULT_HOME_PAGE_CONFIG.featuredSubtitle,
      160
    ),
    menuTitle:
      sanitizePlainText(input?.menuTitle ?? DEFAULT_HOME_PAGE_CONFIG.menuTitle, 80) ||
      DEFAULT_HOME_PAGE_CONFIG.menuTitle,
    menuSubtitle: sanitizePlainText(
      input?.menuSubtitle ?? DEFAULT_HOME_PAGE_CONFIG.menuSubtitle,
      160
    ),
    storyTitle:
      sanitizePlainText(input?.storyTitle ?? DEFAULT_HOME_PAGE_CONFIG.storyTitle, 80) ||
      DEFAULT_HOME_PAGE_CONFIG.storyTitle,
    storyText: sanitizePlainText(input?.storyText ?? DEFAULT_HOME_PAGE_CONFIG.storyText, 400),
    sections: normalizeSections(input?.sections),
  };
}

export function normalizeStoreSettings(
  input: Partial<StoreSettings>,
  fallback: StoreSettings
): StoreSettings {
  const mergedZones: DeliveryZone[] = Array.isArray(input.deliveryZones)
    ? input.deliveryZones
        .slice(0, CUSTOMIZATION_LIMITS.MAX_DELIVERY_ZONES)
        .map((z, idx) => {
          const rawFee = Number(z?.fee);
          const rawEst = Math.round(Number(z?.estimatedMinutes));
          return {
            id:
              sanitizePlainText(z?.id || `zone-${idx + 1}`, 64).replace(/[^a-zA-Z0-9_-]/g, '') ||
              `zone-${idx + 1}`,
            neighborhood: sanitizePlainText(z?.neighborhood, 80),
            fee: Number.isFinite(rawFee) ? Math.max(0, rawFee) : fallback.deliveryFee,
            estimatedMinutes: Number.isFinite(rawEst)
              ? Math.max(
                  CUSTOMIZATION_LIMITS.ESTIMATED_MIN,
                  Math.min(CUSTOMIZATION_LIMITS.ESTIMATED_MAX, rawEst)
                )
              : fallback.estimatedMinutes,
            active: Boolean(z?.active),
          };
        })
        .filter((z) => z.neighborhood.length > 0)
    : fallback.deliveryZones;

  const byDay = new Map<number, OpeningHour>();
  (Array.isArray(input.openingHours) ? input.openingHours : fallback.openingHours).forEach((h) => {
    if (typeof h?.dayOfWeek === 'number') byDay.set(h.dayOfWeek, h);
  });
  const mergedHours: OpeningHour[] = fallback.openingHours.map((def) => {
    const found = byDay.get(def.dayOfWeek);
    return {
      dayOfWeek: def.dayOfWeek,
      label: def.label,
      openTime: sanitizePlainText(found?.openTime || def.openTime, 10),
      closeTime: sanitizePlainText(found?.closeTime || def.closeTime, 10),
      closed: found ? Boolean(found.closed) : def.closed,
    };
  });

  const primaryHex = String(input.primaryColor ?? fallback.primaryColor).trim().toUpperCase();
  const secondaryHex = String(input.secondaryColor ?? fallback.secondaryColor).trim().toUpperCase();

  const normalizedFlags: FeaturesConfig = {
    ...featuresConfig,
    ...(fallback.featureFlags ?? {}),
    ...(input.featureFlags ?? {}),
  };

  const normalizedScheduling: SchedulingConfig = {
    enabled: Boolean(
      input.schedulingConfig?.enabled ??
        fallback.schedulingConfig?.enabled ??
        DEFAULT_SCHEDULING_CONFIG.enabled
    ),
    slotIntervalMinutes: Math.max(
      15,
      Math.min(
        120,
        Math.round(
          Number(
            input.schedulingConfig?.slotIntervalMinutes ??
              fallback.schedulingConfig?.slotIntervalMinutes ??
              DEFAULT_SCHEDULING_CONFIG.slotIntervalMinutes
          )
        )
      )
    ),
    minLeadMinutes: Math.max(
      15,
      Math.min(
        1440,
        Math.round(
          Number(
            input.schedulingConfig?.minLeadMinutes ??
              fallback.schedulingConfig?.minLeadMinutes ??
              DEFAULT_SCHEDULING_CONFIG.minLeadMinutes
          )
        )
      )
    ),
    maxOrdersPerSlot: Math.max(
      1,
      Math.min(
        100,
        Math.round(
          Number(
            input.schedulingConfig?.maxOrdersPerSlot ??
              fallback.schedulingConfig?.maxOrdersPerSlot ??
              DEFAULT_SCHEDULING_CONFIG.maxOrdersPerSlot
          )
        )
      )
    ),
    maxDaysAhead: Math.max(
      1,
      Math.min(
        30,
        Math.round(
          Number(
            input.schedulingConfig?.maxDaysAhead ??
              fallback.schedulingConfig?.maxDaysAhead ??
              DEFAULT_SCHEDULING_CONFIG.maxDaysAhead
          )
        )
      )
    ),
  };

  const normalizedPrinting: PrintingConfig = {
    autoPrintOnNewOrder: Boolean(
      input.printingConfig?.autoPrintOnNewOrder ??
        fallback.printingConfig?.autoPrintOnNewOrder ??
        DEFAULT_PRINTING_CONFIG.autoPrintOnNewOrder
    ),
    autoPrintOnAccept: Boolean(
      input.printingConfig?.autoPrintOnAccept ??
        fallback.printingConfig?.autoPrintOnAccept ??
        DEFAULT_PRINTING_CONFIG.autoPrintOnAccept
    ),
    paperWidth:
      input.printingConfig?.paperWidth === '58mm'
        ? '58mm'
        : fallback.printingConfig?.paperWidth === '58mm' && !input.printingConfig
          ? '58mm'
          : '80mm',
    copies: Math.max(
      1,
      Math.min(
        5,
        Math.round(
          Number(
            input.printingConfig?.copies ??
              fallback.printingConfig?.copies ??
              DEFAULT_PRINTING_CONFIG.copies
          )
        )
      )
    ),
    defaultTemplate:
      input.printingConfig?.defaultTemplate ??
      fallback.printingConfig?.defaultTemplate ??
      DEFAULT_PRINTING_CONFIG.defaultTemplate,
    bridgeWebhookUrl: sanitizePlainText(
      input.printingConfig?.bridgeWebhookUrl ??
        fallback.printingConfig?.bridgeWebhookUrl ??
        '',
      300
    ),
  };

  const normalizedInventory: InventoryConfig = {
    deductOnStatus:
      input.inventoryConfig?.deductOnStatus === 'preparing'
        ? 'preparing'
        : fallback.inventoryConfig?.deductOnStatus === 'preparing' && !input.inventoryConfig
          ? 'preparing'
          : 'accepted',
    autoDisableOutOfStock: Boolean(
      input.inventoryConfig?.autoDisableOutOfStock ??
        fallback.inventoryConfig?.autoDisableOutOfStock ??
        DEFAULT_INVENTORY_CONFIG.autoDisableOutOfStock
    ),
  };

  return {
    storeName: sanitizePlainText(input.storeName ?? fallback.storeName, 100),
    tagline: sanitizePlainText(input.tagline ?? fallback.tagline, 200),
    phone: sanitizePlainText(input.phone ?? fallback.phone, 40),
    whatsapp: sanitizePlainText(input.whatsapp ?? fallback.whatsapp, 40),
    whatsappProvider: (input.whatsappProvider ?? fallback.whatsappProvider) === 'evolution' ? 'evolution' : 'meta',
    address: sanitizePlainText(input.address ?? fallback.address, 240),
    locationNote: sanitizePlainText(input.locationNote ?? fallback.locationNote ?? '', 200),
    contactEmail: sanitizePlainText(input.contactEmail ?? fallback.contactEmail ?? '', 160),
    instagramHandle: sanitizePlainText(input.instagramHandle ?? fallback.instagramHandle ?? '', 80),
    logoUrl: sanitizePlainText(input.logoUrl ?? fallback.logoUrl ?? '/images/pizzaSuasIcon.svg', 500),
    faviconUrl: sanitizePlainText(input.faviconUrl ?? fallback.faviconUrl ?? '/images/pizzaSuasIcon.svg', 500),
    heroImageUrl: sanitizePlainText(input.heroImageUrl ?? fallback.heroImageUrl ?? '', 500),
    storyImageUrl: sanitizePlainText(input.storyImageUrl ?? fallback.storyImageUrl ?? '', 500),
    pixKey: sanitizePlainText(input.pixKey ?? fallback.pixKey ?? '', 160),
    isDemoData: input.isDemoData ?? fallback.isDemoData ?? false,
    minOrderValue: Number(input.minOrderValue ?? fallback.minOrderValue),
    deliveryFee: Number(input.deliveryFee ?? fallback.deliveryFee),
    estimatedMinutes: Math.round(Number(input.estimatedMinutes ?? fallback.estimatedMinutes)),
    isOpenOverride: input.isOpenOverride ?? fallback.isOpenOverride,
    acceptPickup: input.acceptPickup ?? fallback.acceptPickup,
    acceptDelivery: input.acceptDelivery ?? fallback.acceptDelivery,
    pickupInstructions: sanitizePlainText(
      input.pickupInstructions ?? fallback.pickupInstructions ?? '',
      200
    ),
    serviceMessage: sanitizePlainText(input.serviceMessage ?? fallback.serviceMessage ?? '', 180),
    operatingNotice: sanitizePlainText(input.operatingNotice ?? fallback.operatingNotice ?? '', 180),
    paymentMethods: Array.from(new Set(input.paymentMethods ?? fallback.paymentMethods)),
    deliveryZones: mergedZones,
    openingHours: mergedHours,
    primaryColor: APPROVED_COLOR_HEX_SET.has(primaryHex) ? primaryHex : fallback.primaryColor,
    secondaryColor: APPROVED_COLOR_HEX_SET.has(secondaryHex) ? secondaryHex : fallback.secondaryColor,
    themeId: input.themeId ?? fallback.themeId ?? 'forno_classico',
    cardStyle: input.cardStyle ?? fallback.cardStyle ?? 'vertical',
    heroLayout: input.heroLayout ?? fallback.heroLayout ?? 'split',
    homePage: normalizeHomePageConfig(input.homePage ?? fallback.homePage),
    featureFlags: normalizedFlags,
    schedulingConfig: normalizedScheduling,
    printingConfig: normalizedPrinting,
    inventoryConfig: normalizedInventory,
    publishedVersion: Math.max(1, Math.floor(Number(input.publishedVersion ?? fallback.publishedVersion ?? 1))),
    publishedAt: input.publishedAt ?? fallback.publishedAt,
  };
}

export interface SiteValidationResult {
  valid: boolean;
  errors: Array<{ field: string; message: string }>;
  sanitized?: StoreSettings;
}

export function validateSiteCustomizationForPublish(
  rawInput: Partial<StoreSettings>,
  fallback: StoreSettings
): SiteValidationResult {
  const normalized = normalizeStoreSettings(rawInput, fallback);
  const normalizedHome = normalizeHomePageConfig(normalized.homePage);
  const rawHome = rawInput.homePage;

  const rawZonesForSchema = Array.isArray(rawInput.deliveryZones)
    ? rawInput.deliveryZones
        .slice(0, CUSTOMIZATION_LIMITS.MAX_DELIVERY_ZONES)
        .filter((z) => sanitizePlainText(z?.neighborhood, 80).length > 0)
        .map((z, idx) => ({
          id:
            sanitizePlainText(z?.id || `zone-${idx + 1}`, 64).replace(/[^a-zA-Z0-9_-]/g, '') ||
            `zone-${idx + 1}`,
          neighborhood: sanitizePlainText(z?.neighborhood, 80),
          fee: Number(z?.fee),
          estimatedMinutes: Math.round(Number(z?.estimatedMinutes)),
          active: Boolean(z?.active),
        }))
    : normalized.deliveryZones;

  // Preserve raw primaryColor/secondaryColor, URLs, non-empty deliveryZones, and explicit homePage strings before fallback replacement so invalid inputs fail explicitly!
  const candidateForSchema = {
    ...normalized,
    deliveryZones: rawZonesForSchema,
    logoUrl: (rawInput.logoUrl ?? normalized.logoUrl ?? '').trim(),
    faviconUrl: (rawInput.faviconUrl ?? normalized.faviconUrl ?? '').trim(),
    heroImageUrl: (rawInput.heroImageUrl ?? normalized.heroImageUrl ?? '').trim(),
    storyImageUrl: (rawInput.storyImageUrl ?? normalized.storyImageUrl ?? '').trim(),
    primaryColor: String(rawInput.primaryColor ?? normalized.primaryColor).trim(),
    secondaryColor: String(rawInput.secondaryColor ?? normalized.secondaryColor).trim(),
    minOrderValue: Number(rawInput.minOrderValue ?? normalized.minOrderValue),
    deliveryFee: Number(rawInput.deliveryFee ?? normalized.deliveryFee),
    estimatedMinutes: Number(rawInput.estimatedMinutes ?? normalized.estimatedMinutes),
    homePage: rawHome
      ? {
          ...normalizedHome,
          heroKicker:
            typeof rawHome.heroKicker === 'string'
              ? sanitizePlainText(rawHome.heroKicker, 80)
              : normalizedHome.heroKicker,
          heroTitle:
            typeof rawHome.heroTitle === 'string'
              ? sanitizePlainText(rawHome.heroTitle, 120)
              : normalizedHome.heroTitle,
          heroSubtitle:
            typeof rawHome.heroSubtitle === 'string'
              ? sanitizePlainText(rawHome.heroSubtitle, 280)
              : normalizedHome.heroSubtitle,
          primaryCtaLabel:
            typeof rawHome.primaryCtaLabel === 'string'
              ? sanitizePlainText(rawHome.primaryCtaLabel, 40)
              : normalizedHome.primaryCtaLabel,
          secondaryCtaLabel:
            typeof rawHome.secondaryCtaLabel === 'string'
              ? sanitizePlainText(rawHome.secondaryCtaLabel, 40)
              : normalizedHome.secondaryCtaLabel,
          promoBannerText:
            typeof rawHome.promoBannerText === 'string'
              ? sanitizePlainText(rawHome.promoBannerText, 160)
              : normalizedHome.promoBannerText,
          noticeText:
            typeof rawHome.noticeText === 'string'
              ? sanitizePlainText(rawHome.noticeText, 220)
              : normalizedHome.noticeText,
          featuredTitle:
            typeof rawHome.featuredTitle === 'string'
              ? sanitizePlainText(rawHome.featuredTitle, 80)
              : normalizedHome.featuredTitle,
          featuredSubtitle:
            typeof rawHome.featuredSubtitle === 'string'
              ? sanitizePlainText(rawHome.featuredSubtitle, 160)
              : normalizedHome.featuredSubtitle,
          menuTitle:
            typeof rawHome.menuTitle === 'string'
              ? sanitizePlainText(rawHome.menuTitle, 80)
              : normalizedHome.menuTitle,
          menuSubtitle:
            typeof rawHome.menuSubtitle === 'string'
              ? sanitizePlainText(rawHome.menuSubtitle, 160)
              : normalizedHome.menuSubtitle,
          storyTitle:
            typeof rawHome.storyTitle === 'string'
              ? sanitizePlainText(rawHome.storyTitle, 80)
              : normalizedHome.storyTitle,
          storyText:
            typeof rawHome.storyText === 'string'
              ? sanitizePlainText(rawHome.storyText, 400)
              : normalizedHome.storyText,
        }
      : normalizedHome,
  };

  const parsed = siteSettingsSchema.safeParse(candidateForSchema);
  if (!parsed.success) {
    return {
      valid: false,
      errors: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'configuracao',
        message: issue.message,
      })),
    };
  }

  return {
    valid: true,
    errors: [],
    sanitized: {
      ...normalized,
      ...parsed.data,
    },
  };
}

export function buildSettingsDiffSummary(
  prev: StoreSettings,
  next: StoreSettings
): { changedLabels: string[]; previousSummary: string; newSummary: string } {
  const changes: Array<{ label: string; before: string; after: string }> = [];

  if (prev.storeName !== next.storeName) {
    changes.push({ label: 'Nome', before: prev.storeName, after: next.storeName });
  }
  if (prev.themeId !== next.themeId || prev.primaryColor !== next.primaryColor) {
    changes.push({
      label: 'Aparência',
      before: `${prev.themeId ?? 'forno_classico'} (${prev.primaryColor})`,
      after: `${next.themeId ?? 'forno_classico'} (${next.primaryColor})`,
    });
  }
  if (prev.deliveryFee !== next.deliveryFee || prev.minOrderValue !== next.minOrderValue) {
    changes.push({
      label: 'Taxas',
      before: `Entrega R$ ${prev.deliveryFee.toFixed(2)} · Mín R$ ${prev.minOrderValue.toFixed(2)}`,
      after: `Entrega R$ ${next.deliveryFee.toFixed(2)} · Mín R$ ${next.minOrderValue.toFixed(2)}`,
    });
  }
  if (prev.isOpenOverride !== next.isOpenOverride) {
    changes.push({
      label: 'Funcionamento',
      before: prev.isOpenOverride,
      after: next.isOpenOverride,
    });
  }
  if (prev.homePage?.heroTitle !== next.homePage?.heroTitle) {
    changes.push({
      label: 'Título inicial',
      before: (prev.homePage?.heroTitle ?? '').slice(0, 40),
      after: (next.homePage?.heroTitle ?? '').slice(0, 40),
    });
  }
  if (prev.acceptDelivery !== next.acceptDelivery || prev.acceptPickup !== next.acceptPickup) {
    changes.push({
      label: 'Modalidades',
      before: `Entrega:${prev.acceptDelivery ? 'Sim' : 'Não'}/Retirada:${prev.acceptPickup ? 'Sim' : 'Não'}`,
      after: `Entrega:${next.acceptDelivery ? 'Sim' : 'Não'}/Retirada:${next.acceptPickup ? 'Sim' : 'Não'}`,
    });
  }

  if (changes.length === 0) {
    return {
      changedLabels: ['Conteúdo visual e configurações'],
      previousSummary: `${prev.storeName} (v${prev.publishedVersion ?? 1})`,
      newSummary: `${next.storeName} (v${next.publishedVersion ?? 1})`,
    };
  }

  return {
    changedLabels: changes.map((c) => c.label),
    previousSummary: changes.map((c) => `${c.label}: ${c.before}`).join(' | ').slice(0, 380),
    newSummary: changes.map((c) => `${c.label}: ${c.after}`).join(' | ').slice(0, 380),
  };
}
