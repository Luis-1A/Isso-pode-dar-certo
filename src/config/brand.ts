export interface BrandConfig {
  commercialName: string;
  displayName: string;
  tagline: string;
  description: string;
  logoUrl: string;
  iconUrl: string;
  contactEmail: string;
  instagramHandle: string;
  whatsappNumber: string;
  isDemoBrand: boolean;
}

export const brandConfig: BrandConfig = {
  commercialName: 'PIZZA SUAS',
  displayName: 'PIZZA SUAS',
  tagline: 'Massa viva de 48h, forno ardente e zero pizza sem graça.',
  description:
    'Instalação oficial demonstrativa da PIZZA SUAS — cardápio completo, personalização de sabores, checkout validado no servidor e gestão em tempo real.',
  logoUrl: '/images/pizzaSuasIcon.svg',
  iconUrl: '/images/pizzaSuasIcon.svg',
  contactEmail: 'contato@pizzasuas.exemplo',
  instagramHandle: '@pizzasuas.demo',
  whatsappNumber: '5500900000000',
  isDemoBrand: true,
};
