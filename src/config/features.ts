import type { FeatureKey } from '../types/modules';

export type FeaturesConfig = Record<FeatureKey, boolean>;

export const featuresConfig: FeaturesConfig = {
  cart: true,
  checkout: true,
  orderTracking: true,
  coupons: true,
  loyalty: true,
  reviews: true,
  customerChat: true,
  scheduling: true,
  deliveryManagement: true,
  advancedReports: true,
  promotions: true,
  multiFlavor: true,
  kitchen: true,
  inventory: true,
  cashRegister: true,
  printing: true,
  assistant: true,
  notifications: true,
};
