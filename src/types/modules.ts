export type ModuleId =
  | 'storefront'
  | 'products'
  | 'categories'
  | 'cart'
  | 'checkout'
  | 'orders'
  | 'orderTracking'
  | 'customers'
  | 'coupons'
  | 'loyalty'
  | 'reviews'
  | 'customerChat'
  | 'scheduling'
  | 'deliveryManagement'
  | 'payments'
  | 'advancedReports'
  | 'promotions'
  | 'kitchen'
  | 'inventory'
  | 'cashRegister'
  | 'printing'
  | 'assistant'
  | 'notifications'
  | 'staffPermissions'
  | 'settings';

export type FeatureKey =
  | 'cart'
  | 'checkout'
  | 'orderTracking'
  | 'coupons'
  | 'loyalty'
  | 'reviews'
  | 'customerChat'
  | 'scheduling'
  | 'deliveryManagement'
  | 'advancedReports'
  | 'promotions'
  | 'multiFlavor'
  | 'kitchen'
  | 'inventory'
  | 'cashRegister'
  | 'printing'
  | 'assistant'
  | 'notifications';

export type AdminPermission =
  | 'dashboard'
  | 'orders'
  | 'kitchen'
  | 'deliverers'
  | 'products'
  | 'inventory'
  | 'customers'
  | 'promotions'
  | 'cashRegister'
  | 'reports'
  | 'customizer'
  | 'loyalty'
  | 'staff'
  | 'notifications'
  | 'settings';

export interface ModuleDefinition {
  id: ModuleId;
  name: string;
  description: string;
  featureFlag?: FeatureKey;
  required?: boolean;
  dependencies: ModuleId[];
  routes: string[];
  permissions: Array<'public' | 'customer' | 'admin'>;
}

export interface ModuleDiagnostic {
  moduleId: ModuleId;
  enabled: boolean;
  active: boolean;
  missingDependencies: ModuleId[];
  reason?: string;
}

export interface NavigationLinkConfig {
  id: string;
  label: string;
  to: string;
  moduleId?: ModuleId;
  permission?: AdminPermission;
  requiresAuth?: boolean;
  requiresAdmin?: boolean;
}
