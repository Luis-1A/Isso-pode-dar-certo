import type { NavigationLinkConfig } from '../types/modules';

export const publicNavigation: NavigationLinkConfig[] = [
  { id: 'nav-menu', label: 'Cardápio', to: '/', moduleId: 'storefront' },
  { id: 'nav-tracking', label: 'Rastrear', to: '/rastrear', moduleId: 'orderTracking' },
  { id: 'nav-orders', label: 'Meus Pedidos', to: '/meus-pedidos', moduleId: 'orders' },
  { id: 'nav-admin', label: 'Painel', to: '/admin', moduleId: 'settings', requiresAdmin: true },
];

export const adminNavigation: NavigationLinkConfig[] = [
  { id: 'adm-dashboard', label: 'Visão Geral', to: '/admin' },
  { id: 'adm-orders', label: 'Pedidos', to: '/admin/pedidos', moduleId: 'orders' },
  { id: 'adm-products', label: 'Cardápio', to: '/admin/produtos', moduleId: 'products' },
  { id: 'adm-customers', label: 'Clientes', to: '/admin/clientes', moduleId: 'customers' },
  { id: 'adm-coupons', label: 'Cupons', to: '/admin/cupons', moduleId: 'coupons' },
  { id: 'adm-deliverers', label: 'Entregadores', to: '/admin/entregadores', moduleId: 'deliveryManagement' },
  { id: 'adm-reports', label: 'Relatórios', to: '/admin/relatorios', moduleId: 'advancedReports' },
  { id: 'adm-settings', label: 'Configurações', to: '/admin/configuracoes', moduleId: 'settings' },
];
