import type { AdminPermission } from '../types/modules';
import type { FeaturesConfig } from '../config/features';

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

export type PaymentStatus = 'pending' | 'paid' | 'refunded';

export type StaffRole = 'owner' | 'manager' | 'kitchen' | 'attendant' | 'cashier';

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
  displayOrder?: number;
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
  comboId?: string;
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
  comboId?: string;
}

export interface Order {
  id: string;
  userId: string;
  trackingCode: string;
  trackingToken: string;
  idempotencyKey: string;
  customerName: string;
  customerPhone: string;
  whatsappOptIn: boolean;
  deliveryMode: DeliveryMode;
  address?: Address;
  paymentMethod: PaymentMethod;
  paymentStatus?: PaymentStatus;
  paymentConfirmedAt?: string;
  paymentConfirmedBy?: string;
  changeFor?: number;
  items: OrderItemSnapshot[];
  subtotal: number;
  discount: number;
  comboDiscount?: number;
  promoDiscount?: number;
  loyaltyDiscount?: number;
  loyaltyPointsUsed?: number;
  appliedPromotionIds?: string[];
  appliedComboIds?: string[];
  couponCode?: string;
  deliveryFee: number;
  total: number;
  status: OrderStatus;
  statusHistory: OrderStatusHistoryEntry[];
  scheduledFor?: string;
  isScheduled?: boolean;
  delivererId?: string;
  printedAt?: string;
  stockDeducted?: boolean;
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
  scheduledFor?: string;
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

export type SiteThemeId =
  | 'forno_classico'
  | 'bistro_noturno'
  | 'trattoria_oliva'
  | 'carmim_napolitano';

export type HomeSectionId = 'hero' | 'featured' | 'menu' | 'story';

export interface HomeSectionConfig {
  id: HomeSectionId;
  label: string;
  visible: boolean;
  order: number;
}

export interface HomePageConfig {
  heroKicker: string;
  heroTitle: string;
  heroSubtitle: string;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
  promoBannerEnabled: boolean;
  promoBannerText: string;
  noticeEnabled: boolean;
  noticeText: string;
  featuredTitle: string;
  featuredSubtitle: string;
  menuTitle: string;
  menuSubtitle: string;
  storyTitle: string;
  storyText: string;
  sections: HomeSectionConfig[];
}

export interface SchedulingConfig {
  enabled: boolean;
  slotIntervalMinutes: number;
  minLeadMinutes: number;
  maxOrdersPerSlot: number;
  maxDaysAhead: number;
}

export interface PrintingConfig {
  autoPrintOnNewOrder: boolean;
  autoPrintOnAccept: boolean;
  paperWidth: '58mm' | '80mm';
  copies: number;
  defaultTemplate: 'kitchen' | 'customer' | 'cashier';
  bridgeWebhookUrl?: string;
}

export interface InventoryConfig {
  deductOnStatus: 'accepted' | 'preparing';
  autoDisableOutOfStock: boolean;
}

export interface StoreSettings {
  storeName: string;
  tagline: string;
  phone: string;
  whatsapp: string;
  /** Provedor WhatsApp da loja (escolha do dono da loja). Sem escolha, vale WHATSAPP_PROVIDER. */
  whatsappProvider?: 'meta' | 'evolution';
  address: string;
  locationNote?: string;
  contactEmail?: string;
  instagramHandle?: string;
  logoUrl?: string;
  faviconUrl?: string;
  heroImageUrl?: string;
  storyImageUrl?: string;
  pixKey?: string;
  isDemoData?: boolean;
  minOrderValue: number;
  deliveryFee: number;
  estimatedMinutes: number;
  isOpenOverride: 'auto' | 'open' | 'closed';
  acceptPickup: boolean;
  acceptDelivery: boolean;
  pickupInstructions?: string;
  serviceMessage?: string;
  operatingNotice?: string;
  paymentMethods: PaymentMethod[];
  deliveryZones: DeliveryZone[];
  openingHours: OpeningHour[];
  primaryColor: string;
  secondaryColor: string;
  themeId?: SiteThemeId;
  cardStyle?: 'vertical' | 'horizontal';
  heroLayout?: 'split' | 'centered';
  homePage?: HomePageConfig;
  featureFlags?: Partial<FeaturesConfig>;
  schedulingConfig?: SchedulingConfig;
  printingConfig?: PrintingConfig;
  inventoryConfig?: InventoryConfig;
  publishedVersion?: number;
  publishedAt?: string;
  updatedAt?: string;
}

export interface SiteDraftRecord {
  id: string;
  status: 'draft' | 'published';
  baseVersion: number;
  settings: StoreSettings;
  changeNote?: string;
  updatedByUid: string;
  updatedByEmail: string;
  updatedAt?: string;
}

export interface SiteVersionRecord {
  id: string;
  versionNumber: number;
  label: string;
  publishedByUid: string;
  publishedByEmail: string;
  restoredFromVersionId?: string;
  snapshot: StoreSettings;
  publishedAt: string;
}

export interface AdminRecord {
  uid: string;
  email: string;
  displayName?: string;
  role: StaffRole | 'admin';
  permissions?: AdminPermission[];
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail?: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  previousValue?: string;
  newValue?: string;
  outcome?: 'success' | 'rejected' | 'error';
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
  type: 'earn' | 'redeem' | 'adjust' | 'reverse';
  description: string;
  createdAt: string;
}

export interface LoyaltyAccount {
  userId: string;
  pointsBalance: number;
  totalEarned: number;
  totalRedeemed: number;
  lastOrderId?: string;
  lastRedeemPoints?: number;
  updatedAt?: string;
}

export interface LoyaltyReward {
  id: string;
  title: string;
  description: string;
  pointsCost: number;
  discountValue: number;
  active: boolean;
}

export interface LoyaltySettings {
  id: string;
  enabled: boolean;
  pointsPerReal: number;
  minRedeemPoints: number;
  pointValueInReais: number;
  expirationDays: number;
  rewards: LoyaltyReward[];
  updatedAt?: string;
}

export type IngredientUnit = 'g' | 'kg' | 'ml' | 'l' | 'un';

export interface Ingredient {
  id: string;
  name: string;
  category: string;
  unit: IngredientUnit;
  quantityAvailable: number;
  minStock: number;
  unitCost: number;
  supplier: string;
  status: 'active' | 'inactive';
  createdAt?: string;
  updatedAt?: string;
}

export type StockMovementType =
  | 'entry'
  | 'manual_exit'
  | 'adjustment'
  | 'loss'
  | 'waste'
  | 'order_deduction'
  | 'order_reversal';

export interface StockMovement {
  id: string;
  ingredientId: string;
  ingredientName: string;
  type: StockMovementType;
  quantityDelta: number;
  previousQuantity: number;
  newQuantity: number;
  unit: IngredientUnit;
  reason: string;
  orderId?: string;
  actorUid: string;
  actorEmail?: string;
  createdAt: string;
}

export interface ProductRecipeItem {
  ingredientId: string;
  ingredientName: string;
  quantityPerUnit: number;
  unit: IngredientUnit;
}

export interface ProductRecipe {
  productId: string;
  productName: string;
  items: ProductRecipeItem[];
  updatedAt?: string;
}

export interface CashSession {
  id: string;
  registerName: string;
  status: 'open' | 'closed';
  openedByUid: string;
  openedByName: string;
  openingBalance: number;
  closedByUid?: string;
  closedByName?: string;
  countedCash?: number;
  expectedCash?: number;
  difference?: number;
  confirmedSalesTotal?: number;
  pendingOrdersTotal?: number;
  cashSalesConfirmed?: number;
  pixSalesConfirmed?: number;
  cardSalesConfirmed?: number;
  extraEntriesTotal?: number;
  withdrawalsTotal?: number;
  expensesTotal?: number;
  refundsTotal?: number;
  notes?: string;
  openedAt: string;
  closedAt?: string;
  updatedAt?: string;
}

export type CashMovementType =
  | 'sale'
  | 'entry'
  | 'exit'
  | 'withdrawal'
  | 'reinforcement'
  | 'refund';

export interface CashMovement {
  id: string;
  sessionId: string;
  orderId?: string;
  type: CashMovementType;
  paymentMethod: PaymentMethod;
  amount: number;
  category: string;
  description: string;
  confirmed: boolean;
  actorUid: string;
  actorName: string;
  createdAt: string;
}

export interface ComboItem {
  productId: string;
  productName: string;
  sizeId?: string;
  sizeLabel: string;
  quantity: number;
}

export interface Combo {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  items: ComboItem[];
  regularPrice: number;
  promoPrice: number;
  active: boolean;
  startsAt?: string;
  endsAt?: string;
  maxUses: number;
  usedCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export type PromotionType = 'percentage' | 'fixed' | 'product' | 'category';

export interface Promotion {
  id: string;
  name: string;
  description: string;
  type: PromotionType;
  value: number;
  targetProductIds: string[];
  targetCategoryIds: string[];
  minOrderValue: number;
  stackable: boolean;
  active: boolean;
  startsAt?: string;
  endsAt?: string;
  daysOfWeek: number[];
  maxUses: number;
  usedCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export type PrintTemplate = 'customer' | 'kitchen' | 'cashier';

export interface PrintJob {
  id: string;
  orderId: string;
  trackingCode: string;
  template: PrintTemplate;
  kind: 'auto' | 'manual';
  copies: number;
  paperWidth: '58mm' | '80mm';
  status: 'printed' | 'failed' | 'queued';
  actorUid: string;
  errorMessage?: string;
  createdAt: string;
}

export type NotificationSeverity = 'info' | 'warning' | 'critical';

export type NotificationCategory =
  | 'new_order'
  | 'order_waiting'
  | 'order_late'
  | 'low_stock'
  | 'payment_pending'
  | 'scheduled_upcoming'
  | 'print_error';

export interface AdminNotification {
  id: string;
  eventKey: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  message: string;
  link: string;
  orderId?: string;
  read: boolean;
  readByUid?: string;
  readAt?: string;
  createdAt: string;
}
