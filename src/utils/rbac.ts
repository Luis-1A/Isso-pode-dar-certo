import type { AdminRecord, StaffRole } from '../types/domain';
import type { AdminPermission } from '../types/modules';

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  owner: 'Proprietário',
  manager: 'Gerente',
  kitchen: 'Cozinha',
  attendant: 'Atendente',
  cashier: 'Caixa',
};

export const ADMIN_PERMISSION_LABELS: Record<AdminPermission, string> = {
  dashboard: 'Visão Geral',
  orders: 'Pedidos',
  kitchen: 'Cozinha (KDS)',
  deliverers: 'Entregadores',
  products: 'Cardápio',
  inventory: 'Estoque',
  customers: 'Clientes',
  promotions: 'Combos e Promoções',
  cashRegister: 'Controle de Caixa',
  reports: 'Relatórios',
  customizer: 'Personalizar Site',
  loyalty: 'Fidelidade',
  staff: 'Permissões de Funcionários',
  notifications: 'Notificações',
  settings: 'Configurações Gerais',
};

export const ALL_ADMIN_PERMISSIONS: AdminPermission[] = [
  'dashboard',
  'orders',
  'kitchen',
  'deliverers',
  'products',
  'inventory',
  'customers',
  'promotions',
  'cashRegister',
  'reports',
  'customizer',
  'loyalty',
  'staff',
  'notifications',
  'settings',
];

export const KITCHEN_FORBIDDEN_PERMISSIONS: ReadonlySet<AdminPermission> = new Set([
  'cashRegister',
  'reports',
  'settings',
  'staff',
  'promotions',
  'loyalty',
  'customizer',
]);

export const ROLE_DEFAULT_PERMISSIONS: Record<StaffRole, AdminPermission[]> = {
  owner: [...ALL_ADMIN_PERMISSIONS],
  manager: [
    'dashboard',
    'orders',
    'kitchen',
    'deliverers',
    'products',
    'inventory',
    'customers',
    'promotions',
    'cashRegister',
    'reports',
    'customizer',
    'loyalty',
    'notifications',
    'settings',
  ],
  kitchen: ['kitchen', 'notifications'],
  attendant: ['dashboard', 'orders', 'deliverers', 'customers', 'notifications'],
  cashier: ['dashboard', 'orders', 'cashRegister', 'reports', 'notifications'],
};

export function normalizeStaffRole(role: StaffRole | 'admin' | string | undefined): StaffRole {
  if (role === 'admin' || role === 'owner') return 'owner';
  if (role === 'manager') return 'manager';
  if (role === 'kitchen') return 'kitchen';
  if (role === 'attendant') return 'attendant';
  if (role === 'cashier') return 'cashier';
  return 'attendant';
}

export function getEffectiveStaffPermissions(record: Pick<AdminRecord, 'role' | 'permissions'> | null): AdminPermission[] {
  if (!record) return [];
  const role = normalizeStaffRole(record.role);
  if (role === 'owner') return [...ALL_ADMIN_PERMISSIONS];

  const base =
    Array.isArray(record.permissions) && record.permissions.length > 0
      ? record.permissions
      : ROLE_DEFAULT_PERMISSIONS[role];

  if (role === 'kitchen') {
    return base.filter((p) => !KITCHEN_FORBIDDEN_PERMISSIONS.has(p));
  }

  // Apenas proprietário gerencia permissões de funcionários
  return base.filter((p) => p !== 'staff');
}

export function hasStaffPermission(
  record: Pick<AdminRecord, 'role' | 'permissions'> | null,
  permission: AdminPermission
): boolean {
  if (!record) return false;
  return getEffectiveStaffPermissions(record).includes(permission);
}

export function getDefaultAdminLandingRoute(
  record: Pick<AdminRecord, 'role' | 'permissions'> | null
): string {
  if (!record) return '/admin';
  const role = normalizeStaffRole(record.role);
  if (role === 'kitchen') return '/admin/cozinha';
  if (role === 'cashier') return '/admin/caixa';
  if (role === 'attendant') return '/admin/pedidos';
  return '/admin';
}
