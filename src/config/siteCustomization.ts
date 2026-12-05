import type {
  HomePageConfig,
  HomeSectionConfig,
  HomeSectionId,
  SiteThemeId,
} from '../types/domain';

export interface SiteThemePreset {
  id: SiteThemeId;
  name: string;
  description: string;
  primaryColor: string;
  secondaryColor: string;
  heroBackground: string;
  heroDarkBackground: string;
}

export const SITE_THEME_PRESETS: SiteThemePreset[] = [
  {
    id: 'forno_classico',
    name: 'Forno Clássico',
    description: 'Tons quentes de laranja e creme artesanal com contraste limpo.',
    primaryColor: '#F97316',
    secondaryColor: '#DC4938',
    heroBackground: '#FFF7ED',
    heroDarkBackground: 'rgba(28, 25, 23, 0.72)',
  },
  {
    id: 'carmim_napolitano',
    name: 'Napolitano Carmim',
    description: 'Vermelho tomate intenso com detalhes em âmbar dourado.',
    primaryColor: '#B91C1C',
    secondaryColor: '#D97706',
    heroBackground: '#FEF2F2',
    heroDarkBackground: 'rgba(28, 25, 23, 0.78)',
  },
  {
    id: 'trattoria_oliva',
    name: 'Trattoria Oliva',
    description: 'Verde manjericão elegante combinado com stone neutro.',
    primaryColor: '#15803D',
    secondaryColor: '#B45309',
    heroBackground: '#F0FDF4',
    heroDarkBackground: 'rgba(28, 25, 23, 0.78)',
  },
  {
    id: 'bistro_noturno',
    name: 'Bistrô Carvão',
    description: 'Visual editorial discreto com destaque âmbar sobre pedra.',
    primaryColor: '#EA580C',
    secondaryColor: '#44403C',
    heroBackground: '#F5F5F4',
    heroDarkBackground: 'rgba(24, 24, 27, 0.85)',
  },
];

export interface ApprovedColorSwatch {
  hex: string;
  label: string;
}

export const APPROVED_PRIMARY_COLORS: ApprovedColorSwatch[] = [
  { hex: '#F97316', label: 'Laranja Forno' },
  { hex: '#EA580C', label: 'Laranja Intenso' },
  { hex: '#B91C1C', label: 'Carmim Tomate' },
  { hex: '#15803D', label: 'Verde Manjericão' },
  { hex: '#B45309', label: 'Âmbar Dourado' },
  { hex: '#1E293B', label: 'Ardósia Escura' },
];

export const APPROVED_SECONDARY_COLORS: ApprovedColorSwatch[] = [
  { hex: '#DC4938', label: 'Brasa Viva' },
  { hex: '#D97706', label: 'Ouro Massa' },
  { hex: '#44403C', label: 'Pedra Quente' },
  { hex: '#166534', label: 'Orégano Escuro' },
  { hex: '#991B1B', label: 'Vinho Italiano' },
  { hex: '#0F172A', label: 'Grafite' },
];

export const APPROVED_COLOR_HEX_SET = new Set<string>([
  ...APPROVED_PRIMARY_COLORS.map((c) => c.hex.toUpperCase()),
  ...APPROVED_SECONDARY_COLORS.map((c) => c.hex.toUpperCase()),
]);

export const DEFAULT_HOME_SECTIONS: HomeSectionConfig[] = [
  { id: 'hero', label: 'Apresentação principal', visible: true, order: 0 },
  { id: 'featured', label: 'Destaques e combos', visible: true, order: 1 },
  { id: 'menu', label: 'Cardápio completo', visible: true, order: 2 },
  { id: 'story', label: 'Sobre, horários e contato', visible: true, order: 3 },
];

export const ALLOWED_HOME_SECTION_IDS: readonly HomeSectionId[] = [
  'hero',
  'featured',
  'menu',
  'story',
];

export const DEFAULT_HOME_PAGE_CONFIG: HomePageConfig = {
  heroKicker: 'Forno ardente & massa de 48 horas',
  heroTitle: 'Sua pizza, do seu jeito, com sabor que fica na memória.',
  heroSubtitle:
    'Massa leve de fermentação lenta, ingredientes selecionados e acompanhamento do pedido em tempo real.',
  primaryCtaLabel: 'Montar meu pedido',
  secondaryCtaLabel: 'Ver combos',
  promoBannerEnabled: true,
  promoBannerText: 'Use o cupom SUAS10 no carrinho para 10% OFF acima de R$ 35,00',
  noticeEnabled: false,
  noticeText: '',
  featuredTitle: 'Populares & Combos da Semana',
  featuredSubtitle: 'Escolhas mais pedidas para começar seu pedido em segundos.',
  menuTitle: 'Cardápio Completo',
  menuSubtitle: 'Explore pizzas tradicionais, especiais, doces, combos, bebidas e acompanhamentos.',
  storyTitle: 'Sobre a pizzaria & Horários',
  storyText:
    'Cada massa descansa por 48 horas e é aberta na hora do pedido para garantir borda leve e assado uniforme.',
  sections: DEFAULT_HOME_SECTIONS,
};

export const SITE_ASSET_PRESETS = {
  logos: [
    { label: 'Ícone Oficial PIZZA SUAS', url: '/images/pizzaSuasIcon.svg' },
    { label: 'Ícone Clássico Pizza', url: '/images/pizzaIcon.svg' },
  ],
  banners: [
    { label: 'Capa Oficial Forno na Pedra (Padrão)', url: '' },
    { label: 'Combo Especial', url: '/images/pizza-suas-combo.jpg' },
    { label: 'Bebidas Artesanais', url: '/images/pizza-suas-bebidas.jpg' },
    { label: 'Acompanhamentos', url: '/images/pizza-suas-acompanhamento.jpg' },
  ],
  story: [
    { label: 'Preparo Artesanal de Massa (Padrão)', url: '' },
    { label: 'Pizza Tradicional', url: '/images/pizza.png' },
    { label: 'Combo da Casa', url: '/images/pizza-suas-combo.jpg' },
  ],
} as const;

export const CUSTOMIZATION_LIMITS = {
  MIN_ORDER_MAX: 500,
  DELIVERY_FEE_MAX: 150,
  ESTIMATED_MIN: 10,
  ESTIMATED_MAX: 180,
  MAX_DELIVERY_ZONES: 30,
  MAX_VERSIONS_DISPLAY: 30,
} as const;

export const DEFAULT_SCHEDULING_CONFIG = {
  enabled: true,
  slotIntervalMinutes: 30,
  minLeadMinutes: 45,
  maxOrdersPerSlot: 6,
  maxDaysAhead: 7,
} as const;

export const DEFAULT_PRINTING_CONFIG = {
  autoPrintOnNewOrder: false,
  autoPrintOnAccept: false,
  paperWidth: '80mm' as const,
  copies: 1,
  defaultTemplate: 'kitchen' as const,
  bridgeWebhookUrl: '',
};

export const DEFAULT_INVENTORY_CONFIG = {
  deductOnStatus: 'accepted' as const,
  autoDisableOutOfStock: false,
};

export function getThemePreset(themeId?: SiteThemeId): SiteThemePreset {
  return (
    SITE_THEME_PRESETS.find((t) => t.id === themeId) ?? SITE_THEME_PRESETS[0]
  );
}
