export type FlavorPricingRule = 'highest' | 'average';

export type OrderStatus =
  | 'received'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'refused'
  | 'cancelled';

export type DeliveryMode = 'delivery' | 'pickup';

export type PaymentMethod = 'pix' | 'card_on_delivery' | 'cash';

export interface ProductSize {
  id: string;
  label: string;
  weight?: string;
  price: number;
}

export interface ProductAddon {
  id: string;
  name: string;
  price: number;
  maxQty: number;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  order: number;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  categoryId: string;
  description: string;
  imageUrl: string;
  basePrice: number;
  active: boolean;
  available: boolean;
  featured: boolean;
  allowMultipleFlavors: boolean;
  maxFlavors: number;
  flavorPricingRule: FlavorPricingRule;
  sizes: ProductSize[];
  addons: ProductAddon[];
  removableIngredients: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface CartItemCustomization {
  sizeId: string;
  sizeLabel: string;
  flavorIds: string[];
  flavorNames: string[];
  addons: Array<{ id: string; name: string; price: number; quantity: number }>;
  removedIngredients: string[];
  notes: string;
}

export interface CartItem {
  itemKey: string;
  productId: string;
  productName: string;
  imageUrl: string;
  quantity: number;
  unitPrice: number;
  customization: CartItemCustomization;
}

export interface Address {
  id: string;
  label: string;
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  zipCode: string;
  reference?: string;
}

export interface UserPublic {
  uid: string;
  displayName: string;
  photoUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface UserPrivate {
  uid: string;
  email: string;
  phone?: string;
  addresses: Address[];
  updatedAt?: string;
}

export interface OrderStatusHistoryEntry {
  status: OrderStatus;
  changedAt: string;
  changedBy: string;
  reason?: string;
}

export interface OrderItemSnapshot {
  productId: string;
  productName: string;
  sizeLabel: string;
  flavors: string[];
  addons: Array<{ name: string; quantity: number; price: number }>;
  removedIngredients: string[];
  notes: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface Order {
  id: string;
  userId: string;
  trackingCode: string;
  trackingToken: string;
  idempotencyKey: string;
  customerName: string;
  customerPhone: string;
  deliveryMode: DeliveryMode;
  address?: Address;
  paymentMethod: PaymentMethod;
  changeFor?: number;
  items: OrderItemSnapshot[];
  subtotal: number;
  discount: number;
  couponCode?: string;
  deliveryFee: number;
  total: number;
  status: OrderStatus;
  statusHistory: OrderStatusHistoryEntry[];
  scheduledFor?: string;
  delivererId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrderTrackingPublic {
  orderId: string;
  trackingCode: string;
  deliveryMode: DeliveryMode;
  estimatedMinutes: number;
  status: OrderStatus;
  statusHistory: Array<{ status: OrderStatus; changedAt: string; reason?: string }>;
  itemsSummary: Array<{ productName: string; sizeLabel: string; quantity: number; flavors: string[] }>;
  total: number;
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyRevenueSummary {
  monthKey: string;
  totalRevenue: number;
  subtotalRevenue: number;
  totalDiscount: number;
  totalDeliveryFees: number;
  deliveredCount: number;
  cancelledCount: number;
  pixRevenue: number;
  cardRevenue: number;
  cashRevenue: number;
  pixCount: number;
  cardCount: number;
  cashCount: number;
  updatedAt?: string;
}

export interface Coupon {
  id: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  value: number;
  minOrderValue: number;
  maxUses: number;
  usedCount: number;
  active: boolean;
  expiresAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface OpeningHour {
  dayOfWeek: number; // 0 = Domingo ... 6 = Sábado
  label: string;
  openTime: string;
  closeTime: string;
  closed: boolean;
}

export interface DeliveryZone {
  id: string;
  neighborhood: string;
  fee: number;
  estimatedMinutes: number;
  active: boolean;
}

export interface StoreSettings {
  storeName: string;
  tagline: string;
  phone: string;
  whatsapp: string;
  address: string;
  logoUrl?: string;
  pixKey?: string;
  isDemoData?: boolean;
  minOrderValue: number;
  deliveryFee: number;
  estimatedMinutes: number;
  isOpenOverride: 'auto' | 'open' | 'closed';
  acceptPickup: boolean;
  acceptDelivery: boolean;
  paymentMethods: PaymentMethod[];
  deliveryZones: DeliveryZone[];
  openingHours: OpeningHour[];
  primaryColor: string;
  secondaryColor: string;
  updatedAt?: string;
}

export interface AdminRecord {
  uid: string;
  email: string;
  role: 'admin' | 'manager';
  active: boolean;
  createdAt?: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface Review {
  id: string;
  productId: string;
  orderId: string;
  userId: string;
  authorName: string;
  rating: number;
  comment: string;
  storeReply?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrderChatMessage {
  id: string;
  senderUid: string;
  senderRole: 'customer' | 'store';
  senderName: string;
  text: string;
  createdAt: string;
}

export interface Deliverer {
  id: string;
  name: string;
  phone: string;
  vehicle: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface LoyaltyLedgerEntry {
  id: string;
  userId: string;
  orderId?: string;
  points: number;
  type: 'earn' | 'redeem' | 'adjust';
  description: string;
  createdAt: string;
}
