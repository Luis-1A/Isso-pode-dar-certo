import type { NavigationLinkConfig } from '../types/modules';

export const publicNavigation: NavigationLinkConfig[] = [
  { id: 'nav-menu', label: 'Cardápio', to: '/', moduleId: 'storefront' },
  { id: 'nav-tracking', label: 'Rastrear', to: '/rastrear', moduleId: 'orderTracking' },
  { id: 'nav-orders', label: 'Meus Pedidos', to: '/meus-pedidos', moduleId: 'orders' },
  { id: 'nav-admin', label: 'Painel', to: '/admin', moduleId: 'settings', requiresAdmin: true },
];

export const adminNavigation: NavigationLinkConfig[] = [
  { id: 'adm-dashboard', label: 'Visão Geral', to: '/admin', permission: 'dashboard' },
  { id: 'adm-orders', label: 'Pedidos', to: '/admin/pedidos', moduleId: 'orders', permission: 'orders' },
  { id: 'adm-kitchen', label: 'Cozinha', to: '/admin/cozinha', moduleId: 'kitchen', permission: 'kitchen' },
  {
    id: 'adm-deliverers',
    label: 'Entregadores',
    to: '/admin/entregadores',
    moduleId: 'deliveryManagement',
    permission: 'deliverers',
  },
  { id: 'adm-products', label: 'Produtos', to: '/admin/produtos', moduleId: 'products', permission: 'products' },
  { id: 'adm-inventory', label: 'Estoque', to: '/admin/estoque', moduleId: 'inventory', permission: 'inventory' },
  { id: 'adm-customers', label: 'Clientes', to: '/admin/clientes', moduleId: 'customers', permission: 'customers' },
  {
    id: 'adm-promotions',
    label: 'Promoções',
    to: '/admin/promocoes',
    moduleId: 'promotions',
    permission: 'promotions',
  },
  {
    id: 'adm-cash',
    label: 'Caixa',
    to: '/admin/caixa',
    moduleId: 'cashRegister',
    permission: 'cashRegister',
  },
  {
    id: 'adm-reports',
    label: 'Relatórios',
    to: '/admin/relatorios',
    moduleId: 'advancedReports',
    permission: 'reports',
  },
  { id: 'adm-customizer', label: 'Personalização', to: '/admin/personalizar', moduleId: 'settings', permission: 'customizer' },
  { id: 'adm-loyalty', label: 'Fidelidade', to: '/admin/fidelidade', moduleId: 'loyalty', permission: 'loyalty' },
  {
    id: 'adm-staff',
    label: 'Funcionários',
    to: '/admin/funcionarios',
    moduleId: 'staffPermissions',
    permission: 'staff',
  },
  {
    id: 'adm-notifications',
    label: 'Notificações',
    to: '/admin/notificacoes',
    moduleId: 'notifications',
    permission: 'notifications',
  },
  { id: 'adm-settings', label: 'Configurações Gerais', to: '/admin/configuracoes', moduleId: 'settings', permission: 'settings' },
];
