import { z } from 'zod';
import { isSafeAssetUrl } from './siteCustomization';

// Limites sincronizados com firebase-blueprint.json e firestore.rules
export const FIELD_LIMITS = {
  ID_MAX: 128,
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  SLUG_REGEX: /^[a-z0-9-]+$/,
  COUPON_REGEX: /^[A-Z0-9_-]+$/,
  NAME_MIN: 2,
  NAME_MAX: 80,
  CUSTOMER_NAME_MAX: 100,
  DESC_MIN: 4,
  DESC_MAX: 400,
  PHONE_MIN: 8,
  PHONE_MAX: 30,
  NOTES_MAX: 300,
  COUPON_MAX: 32,
  CHAT_MAX: 500,
} as const;

export const addressSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(2).max(40),
  street: z.string().min(3).max(120),
  number: z.string().min(1).max(20),
  complement: z.string().max(80).optional().default(''),
  neighborhood: z.string().min(2).max(80),
  city: z.string().min(2).max(80),
  zipCode: z.string().min(5).max(16),
  reference: z.string().max(120).optional().default(''),
});

export const customerCheckoutSchema = z.object({
  customerName: z.string().trim().min(FIELD_LIMITS.NAME_MIN, 'Informe seu nome completo').max(FIELD_LIMITS.CUSTOMER_NAME_MAX),
  customerPhone: z.string().trim().min(FIELD_LIMITS.PHONE_MIN, 'Informe um telefone válido').max(FIELD_LIMITS.PHONE_MAX),
  whatsappOptIn: z.boolean().optional().default(true),
  deliveryMode: z.enum(['delivery', 'pickup']),
  address: addressSchema.optional(),
  paymentMethod: z.enum(['pix', 'card_on_delivery', 'cash']),
  changeFor: z.number().min(0).max(50000).optional(),
  couponCode: z.string().trim().max(FIELD_LIMITS.COUPON_MAX).optional(),
  scheduledFor: z.string().max(64).optional(),
  notes: z.string().trim().max(FIELD_LIMITS.NOTES_MAX).optional(),
});

export const productInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().min(2).max(90).regex(FIELD_LIMITS.SLUG_REGEX),
  categoryId: z.string().trim().min(1).max(FIELD_LIMITS.ID_MAX).regex(FIELD_LIMITS.ID_REGEX),
  description: z.string().trim().min(4).max(400),
  imageUrl: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .refine((v) => isSafeAssetUrl(v, false), 'URL de imagem inválida'),
  basePrice: z.number().min(0).max(10000),
  displayOrder: z.number().int().min(0).max(10000).optional(),
  active: z.boolean(),
  available: z.boolean(),
  featured: z.boolean(),
  allowMultipleFlavors: z.boolean(),
  maxFlavors: z.number().int().min(1).max(4),
  flavorPricingRule: z.enum(['highest', 'average']),
  sizes: z.array(
    z.object({
      id: z.string().min(1).max(40),
      label: z.string().min(1).max(40),
      weight: z.string().max(30).optional(),
      price: z.number().min(0).max(10000),
    })
  ).min(1).max(8),
  addons: z.array(
    z.object({
      id: z.string().min(1).max(40),
      name: z.string().min(1).max(60),
      price: z.number().min(0).max(1000),
      maxQty: z.number().int().min(1).max(20),
    })
  ).max(30),
  removableIngredients: z.array(z.string().min(1).max(60)).max(30),
});

export const couponInputSchema = z.object({
  code: z.string().trim().toUpperCase().min(3).max(32).regex(FIELD_LIMITS.COUPON_REGEX),
  discountType: z.enum(['percentage', 'fixed']),
  value: z.number().positive().max(10000),
  minOrderValue: z.number().min(0).max(50000),
  maxUses: z.number().int().min(1).max(1000000),
  active: z.boolean(),
  expiresAt: z.string().max(64).optional(),
});

export const reviewInputSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(400),
});

export const chatMessageSchema = z.object({
  text: z.string().trim().min(1, 'Digite uma mensagem').max(FIELD_LIMITS.CHAT_MAX),
});
