/** Framework-free domain types shared by the web app and a future React Native app. */

export type Role = 'customer' | 'contractor' | 'supplier' | 'admin' | 'ops' | 'support';

export interface Entity { id: string; createdAt: string; updatedAt: string }

export interface User extends Entity {
  name: string; email: string; phone: string; role: Role;
  status: 'active' | 'suspended';
  supplierId?: string; company?: string; gstin?: string;
  wishlist: string[];
}

export interface Location { id: string; name: string; city: string; pincode: string; distanceKm: number }

export interface Unit extends Entity { code: string; label: string; short: string; step: number }

export interface Category extends Entity {
  slug: string; name: string; parentId: string | null; image: string;
  description: string; group: string; order: number; active: boolean;
}

export interface Brand extends Entity { name: string; tier: 'value' | 'standard' | 'premium' }

export interface DeliveryConfig { baseCharge: number; perKm: number; perTonne: number; perCubicMetre: number; freeAbove: number | null; dispatchDays: number }

export interface Supplier extends Entity {
  name: string; owned: boolean; contactName: string; email: string; phone: string;
  gstin: string; pan: string; address: string; city: string;
  status: 'draft' | 'pending' | 'verified' | 'rejected' | 'suspended';
  verificationNote: string; documents: string[];
  commissionRate: number; rating: number; serviceAreas: string[];
  codAllowed: boolean; delivery: DeliveryConfig;
}

export interface Product extends Entity {
  slug: string; name: string; brand: string; categoryId: string; subcategoryId: string;
  grade: string; description: string; specs: Record<string, string>; certifications: string[];
  images: string[]; unit: string; weightKg: number; volumeM3: number; gstRate: number;
  rating: number; reviewCount: number; tag?: string; trending: boolean; active: boolean;
  keywords: string[]; materialKey?: string;
}

export interface BulkTier { minQty: number; price: number }

/** A supplier's offer for a product. Cart lines always reference one offer. */
export interface Offer extends Entity {
  productId: string; supplierId: string; price: number; stock: number;
  minOrderQty: number; lowStockThreshold: number; bulkTiers: BulkTier[]; active: boolean;
}

export interface CartItem { offerId: string; qty: number }
export interface Cart { items: CartItem[]; saved: CartItem[]; couponCode: string | null }

export interface Address extends Entity {
  userId: string; label: string; name: string; phone: string; line1: string;
  locationId: string; city: string; state: string; pincode: string; isDefault: boolean;
}

export interface Coupon extends Entity {
  code: string; description: string; type: 'percent' | 'flat'; value: number;
  minOrder: number; maxDiscount: number | null; expiresAt: string; active: boolean;
  usageLimit: number; used: number; supplierId: string | null;
}

export type OrderStatus = 'placed' | 'accepted' | 'packed' | 'dispatched' | 'delivered' | 'rejected' | 'cancelled' | 'return_requested' | 'returned';
export interface StatusEvent { status: string; at: string; note?: string }

export interface OrderItem { offerId: string; productId: string; name: string; brand: string; image: string; unit: string; qty: number; unitPrice: number; gstRate: number; total: number }

/** One order per supplier; orders from the same checkout share checkoutId. */
export interface Order extends Entity {
  number: string; checkoutId: string; userId: string; customerName: string; supplierId: string;
  items: OrderItem[]; subtotal: number; discount: number; tax: number; deliveryCharge: number; total: number;
  commissionRate: number; commission: number; couponCode: string | null;
  status: OrderStatus; timeline: StatusEvent[]; address: Address;
  deliverySpeed: 'standard' | 'express'; scheduledDate: string; paymentId: string;
  request?: { type: 'cancel' | 'return'; reason: string; status: 'open' | 'approved' | 'declined'; at: string };
}

export type PaymentMethod = 'upi' | 'card' | 'netbanking' | 'cod';
export interface Payment extends Entity {
  checkoutId: string; userId: string; method: PaymentMethod; gateway: 'demo' | 'razorpay' | 'cod';
  amount: number; reference: string;
  status: 'pending' | 'paid' | 'failed' | 'partially_refunded' | 'refunded' | 'void';
  refunds: { id: string; orderId: string; amount: number; status: 'initiated' | 'processing' | 'completed'; at: string }[];
  reconciled: boolean; demo: boolean;
}

export type VehicleType = 'Tata Ace' | 'Mini truck' | 'LCV' | 'Lorry' | 'Taurus';
export interface Delivery extends Entity {
  orderId: string; supplierId: string; vehicleType: VehicleType; vehicleNumber: string;
  driverName: string; driverPhone: string; scheduledDate: string;
  status: 'scheduled' | 'assigned' | 'in_transit' | 'delivered' | 'failed' | 'cancelled';
  proof?: { receivedBy: string; note: string; photo?: string; at: string };
}

export interface QuoteItem { productId?: string; name: string; qty: number; unit: string }
export interface QuoteResponse { supplierId: string; amount: number; validUntil: string; note: string; at: string }
export interface Quotation extends Entity {
  number: string; userId: string | null; name: string; phone: string; email: string;
  locationId: string; items: QuoteItem[]; notes: string; requiredBy: string;
  supplierIds: string[]; responses: QuoteResponse[]; acceptedSupplierId?: string;
  status: 'open' | 'quoted' | 'accepted' | 'closed';
}

export interface ProjectMaterial { id: string; name: string; qty: number; unit: string; offerId?: string; purchased: boolean; basis: 'estimate' | 'verified' }
export interface Project extends Entity {
  userId: string; name: string; type: string; areaSqft: number; locationId: string;
  budget: 'value' | 'standard' | 'premium'; materials: ProjectMaterial[];
}

export interface Ticket extends Entity {
  userId: string | null; name: string; email: string; subject: string; orderId?: string;
  status: 'open' | 'in_progress' | 'resolved'; priority: 'low' | 'normal' | 'high';
  messages: { from: 'customer' | 'staff'; text: string; at: string }[];
}

export interface Review extends Entity { productId: string; userId: string; author: string; rating: number; text: string }

export interface Payout extends Entity { supplierId: string; amount: number; reference: string; status: 'pending' | 'settled' }

/* ---------- AI ---------- */
export type Budget = 'value' | 'standard' | 'premium';
export interface AssistantState {
  intent?: 'project' | 'bathroom' | 'search';
  projectType?: string; areaSqft?: number; floors?: number; budget?: Budget; stage?: string;
  locationId?: string; awaiting?: 'area' | 'floors' | 'budget' | 'stage';
}
export interface Recommendation { productId: string; offerId: string; qty: number; reason: string; label: string; estimate: boolean }
export interface AssistantReply {
  text: string; state: AssistantState; suggestions: string[];
  recommendations: Recommendation[]; categories: string[];
  checklist: { name: string; qty: number; unit: string; offerId?: string; note?: string }[];
  comparison?: { productId: string; offerId: string }[];
  disclaimers: string[]; engine: 'rules' | 'openai';
}
export interface ChatMessage { role: 'user' | 'assistant'; text: string; reply?: AssistantReply }
export interface AIConversation extends Entity { userId: string | null; messages: ChatMessage[]; state: AssistantState }

/* ---------- API contract ---------- */
export interface Collections {
  users: User; suppliers: Supplier; categories: Category; brands: Brand; units: Unit;
  products: Product; offers: Offer; addresses: Address; coupons: Coupon; orders: Order;
  payments: Payment; deliveries: Delivery; quotations: Quotation; projects: Project;
  tickets: Ticket; reviews: Review; payouts: Payout; conversations: AIConversation;
}
export type CollectionName = keyof Collections;
export type NewEntity<K extends CollectionName> = Omit<Collections[K], keyof Entity>;
export type Snapshot = { [K in CollectionName]: Collections[K][] };

export interface Session { user: User; token: string }
export interface RegisterInput { name: string; email: string; phone: string; password: string; role: 'customer' | 'contractor' | 'supplier'; company?: string; gstin?: string }
export interface CheckoutInput { items: CartItem[]; couponCode: string | null; addressId: string; deliverySpeed: 'standard' | 'express'; scheduledDate: string; method: PaymentMethod }
export interface CheckoutResult { checkoutId: string; orders: Order[]; payment: Payment }
export type OrderAction =
  | { type: 'accept' } | { type: 'reject'; reason: string } | { type: 'advance'; status: OrderStatus }
  | { type: 'cancel'; reason: string } | { type: 'return'; reason: string }
  | { type: 'resolve_request'; approve: boolean };
export type DeliveryUpdate = Partial<Pick<Delivery, 'vehicleType' | 'vehicleNumber' | 'driverName' | 'driverPhone' | 'scheduledDate' | 'status' | 'proof'>>;
