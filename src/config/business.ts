import type { DeliveryZone, OpeningHour, PaymentMethod, StoreSettings } from '../types/domain';
import { featuresConfig } from './features.js';
import {
  DEFAULT_HOME_PAGE_CONFIG,
  DEFAULT_INVENTORY_CONFIG,
  DEFAULT_PRINTING_CONFIG,
  DEFAULT_SCHEDULING_CONFIG,
} from './siteCustomization.js';

export const defaultOpeningHours: OpeningHour[] = [
  { dayOfWeek: 0, label: 'Domingo', openTime: '18:00', closeTime: '23:30', closed: false },
  { dayOfWeek: 1, label: 'Segunda-feira', openTime: '18:00', closeTime: '23:00', closed: true },
  { dayOfWeek: 2, label: 'Terça-feira', openTime: '18:00', closeTime: '23:00', closed: false },
  { dayOfWeek: 3, label: 'Quarta-feira', openTime: '18:00', closeTime: '23:00', closed: false },
  { dayOfWeek: 4, label: 'Quinta-feira', openTime: '18:00', closeTime: '23:30', closed: false },
  { dayOfWeek: 5, label: 'Sexta-feira', openTime: '18:00', closeTime: '23:59', closed: false },
  { dayOfWeek: 6, label: 'Sábado', openTime: '18:00', closeTime: '23:59', closed: false },
];

export const defaultDeliveryZones: DeliveryZone[] = [
  { id: 'zone-centro', neighborhood: 'Centro (Demo)', fee: 6.0, estimatedMinutes: 30, active: true },
  { id: 'zone-vila-suas', neighborhood: 'Vila Nova (Demo)', fee: 8.0, estimatedMinutes: 40, active: true },
  { id: 'zone-jardim-fogo', neighborhood: 'Jardim Central (Demo)', fee: 9.5, estimatedMinutes: 45, active: true },
  { id: 'zone-sul', neighborhood: 'Zona Sul (Demo)', fee: 11.0, estimatedMinutes: 50, active: true },
];

export const businessConfig: StoreSettings = {
  storeName: 'PIZZA SUAS',
  tagline: 'Massa leve, molho vivo e personalidade de forno quente.',
  phone: '(00) 0000-0000 (Demo)',
  whatsapp: '(00) 90000-0000 (Demo)',
  whatsappProvider: 'meta',
  address: 'Rua Modelo Demonstração, 100 — Centro (substituir no painel)',
  locationNote: 'Região central · entrega rápida e retirada no balcão',
  contactEmail: 'contato@pizzasuas.exemplo',
  instagramHandle: '@pizzasuas.demo',
  logoUrl: '/images/pizzaSuasIcon.svg',
  faviconUrl: '/images/pizzaSuasIcon.svg',
  heroImageUrl: '',
  storyImageUrl: '',
  pixKey: 'pix-demonstracao@pizzasuas.exemplo (substituir no painel)',
  isDemoData: true,
  minOrderValue: 25.0,
  deliveryFee: 8.0,
  estimatedMinutes: 38,
  isOpenOverride: 'open',
  acceptPickup: true,
  acceptDelivery: true,
  pickupInstructions: 'Retire no balcão informando o código do pedido.',
  serviceMessage: 'Atendimento em tempo real pelo cardápio digital.',
  operatingNotice: '',
  paymentMethods: ['pix', 'card_on_delivery', 'cash'] as PaymentMethod[],
  deliveryZones: defaultDeliveryZones,
  openingHours: defaultOpeningHours,
  primaryColor: '#F97316',
  secondaryColor: '#DC4938',
  themeId: 'forno_classico',
  cardStyle: 'vertical',
  heroLayout: 'split',
  homePage: DEFAULT_HOME_PAGE_CONFIG,
  featureFlags: { ...featuresConfig },
  schedulingConfig: { ...DEFAULT_SCHEDULING_CONFIG },
  printingConfig: { ...DEFAULT_PRINTING_CONFIG },
  inventoryConfig: { ...DEFAULT_INVENTORY_CONFIG },
  publishedVersion: 1,
};
