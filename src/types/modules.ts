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
  | 'multiFlavor';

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
  requiresAuth?: boolean;
  requiresAdmin?: boolean;
}
