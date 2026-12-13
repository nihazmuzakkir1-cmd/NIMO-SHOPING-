export type UserRole = 'customer' | 'admin' | 'delivery';
export type MembershipTier = string;

export type PaymentStatus =
  | 'Payment Pending'
  | 'Payment Verification'
  | 'Payment Received'
  | 'Payment Not Received'
  | 'Payment Rejected'
  | 'Refund Pending'
  | 'Refunded';

export type OrderStatus =
  | 'Order Pending'
  | 'Order Confirm'
  | 'Out for Delivery'
  | 'Order Delivered'
  | 'Order Cancelled';

export interface OrderStatusCounts {
  all: number;
  'Order Pending': number;
  'Order Confirm': number;
  'Out for Delivery': number;
  'Order Delivered': number;
  'Order Cancelled': number;
  archived: number;
}

export interface User {
  id: number;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  membershipTier: MembershipTier;
  membershipPlanId?: number | null;
  membershipCardName?: string | null;
  membershipIssuedAt?: string | null;
  membershipExpiresAt?: string | null;
  walletBalance: number;
}

export interface PaymentAppDetails {
  upiId: string;
  label: string;
  note: string;
}

export interface PaymentSettings {
  merchantName: string;
  upiId: string;
  qrCodeImage: string;
  upiEnabled: boolean;
  qrEnabled: boolean;
  gpayEnabled: boolean;
  gpayDetails: PaymentAppDetails;
  phonepeEnabled: boolean;
  phonepeDetails: PaymentAppDetails;
  paytmEnabled: boolean;
  paytmDetails: PaymentAppDetails;
  walletEnabled: boolean;
  codEnabled: boolean;
  instructions: string;
  requireUtr: boolean;
  minUtrLength: number;
  verificationMode: 'manual' | 'gateway_or_manual';
  updatedAt: string;
}

export interface MembershipPlan {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  price: number;
  discountPct: number;
  minOrder: number;
  maxDiscount: number;
  validityDays: number;
  cardBgColor: string;
  cardAccentColor: string;
  cardTextColor: string;
  badgeLabel: string;
  benefits: string[];
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface MembershipPurchase {
  id: number;
  userId?: number;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  planId: number;
  planName: string;
  amount: number;
  paymentMethod: string;
  upiApp: string | null;
  utrNumber: string | null;
  paymentStatus: PaymentStatus;
  paymentNote: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface AdminActivityLog {
  id: number;
  adminId: number;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string | null;
  details: string;
  createdAt: string;
}

export interface Product {
  id: number;
  title: string;
  subtitle: string;
  description: string;
  category: string;
  price: number;
  mrp: number;
  discountPct: number;
  rating: number;
  ratingsCount: string;
  assured: boolean;
  images: string[];
  colors: string[];
  sizes: string[];
  stock: number;
  isDeal: boolean;
}

export interface CartItem {
  id: number;
  productId: number;
  title: string;
  subtitle: string;
  price: number;
  mrp: number;
  discountPct: number;
  image: string;
  quantity: number;
  selectedColor: string;
  selectedSize: string;
  selected: boolean;
  stock: number;
}

export interface CartSummary {
  subtotal: number;
  mrpSavings: number;
  membershipDiscount: number;
  totalSavings: number;
  deliveryFee: number;
  totalAmount: number;
}

export interface Address {
  id: number;
  fullName: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
  label: string;
  isDefault: boolean;
}

export interface OrderItem {
  id: number;
  productId: number;
  title: string;
  image: string;
  selectedColor: string;
  selectedSize: string;
  price: number;
  mrp: number;
  quantity: number;
}

export interface Order {
  id: number;
  orderCode: string;
  userId: number;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  status: OrderStatus;
  subtotal: number;
  discountAmount: number;
  membershipDiscount: number;
  couponCode: string | null;
  deliveryFee: number;
  totalAmount: number;
  paymentMethod: string;
  upiApp: string | null;
  upiId: string | null;
  upiTxnRef: string | null;
  utrNumber: string | null;
  paymentStatus: PaymentStatus | string;
  paymentNote?: string | null;
  verifiedAt?: string | null;
  address: {
    fullName: string;
    phone: string;
    line1: string;
    line2: string;
    city: string;
    state: string;
    pincode: string;
    label: string;
  };
  deliveryPartnerId: number | null;
  deliveryPartnerName: string | null;
  archived?: boolean;
  archivedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
}

export interface Offer {
  id: number;
  code: string;
  title: string;
  description: string;
  discountType: 'flat' | 'percent';
  discountValue: number;
  minOrder: number;
  maxDiscount: number;
  bannerTitle?: string | null;
  bannerSubtitle?: string | null;
  bannerCta?: string | null;
  memberOnly?: boolean;
  requiredPlanId?: number | null;
  isActive: boolean;
}

export interface Reel {
  id: number;
  title: string;
  caption: string;
  creatorName: string;
  productId: number;
  thumbnailUrl: string;
  badgeText: string;
  likesCount: number;
  sharesCount: number;
  likedByMe: boolean;
  product: {
    id: number;
    title: string;
    price: number;
    mrp: number;
    discountPct: number;
    images: string[];
    colors: string[];
    sizes: string[];
  };
}

export interface NotificationItem {
  id: number;
  title: string;
  body: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export type AppScreen =
  | 'home'
  | 'categories'
  | 'reels'
  | 'cart'
  | 'orders'
  | 'profile'
  | 'product'
  | 'login'
  | 'admin'
  | 'delivery';

export interface ShareSheetPayload {
  title: string;
  text: string;
  url: string;
}
