import { COD_LIMIT, RETURN_WINDOW_DAYS } from './config';
import type { Order, OrderStatus, Payment, PaymentMethod, Supplier } from './types';

export const FLOW: OrderStatus[] = ['placed', 'accepted', 'packed', 'dispatched', 'delivered'];
export const STATUS_LABEL: Record<string, string> = {
  placed: 'Placed', accepted: 'Accepted', packed: 'Packed', dispatched: 'Dispatched', delivered: 'Delivered', rejected: 'Rejected',
  cancelled: 'Cancelled', return_requested: 'Return requested', returned: 'Returned',
};
export const label = (s: string) => STATUS_LABEL[s] ?? s.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());

export const nextStatus = (s: OrderStatus): OrderStatus | null => {
  const i = FLOW.indexOf(s);
  return i >= 0 && i < FLOW.length - 1 ? FLOW[i + 1] : null;
};
export const canCancel = (o: Order) => ['placed', 'accepted', 'packed'].includes(o.status);
export const canReturn = (o: Order, now = Date.now()) => {
  if (o.status !== 'delivered' || o.request?.status === 'declined') return false;
  const at = [...o.timeline].reverse().find(e => e.status === 'delivered')?.at ?? o.updatedAt;
  return now - Date.parse(at) <= RETURN_WINDOW_DAYS * 86400e3;
};
export const isRevenue = (o: Order) => !['rejected', 'cancelled', 'returned'].includes(o.status);

export const PAYMENT_METHODS: { id: PaymentMethod; label: string; hint: string }[] = [
  { id: 'upi', label: 'UPI', hint: 'Google Pay, PhonePe, BHIM and other UPI apps' },
  { id: 'card', label: 'Credit / Debit card', hint: 'Visa, Mastercard, RuPay' },
  { id: 'netbanking', label: 'Net banking', hint: 'All major Indian banks' },
  { id: 'cod', label: 'Cash on delivery', hint: `Available on orders up to ₹${COD_LIMIT.toLocaleString('en-IN')} where the supplier permits` },
];
export function codBlocker(suppliers: Supplier[], total: number): string | null {
  const s = suppliers.find(x => !x.codAllowed);
  if (s) return `${s.name} does not accept cash on delivery.`;
  if (total > COD_LIMIT) return `Cash on delivery is limited to ₹${COD_LIMIT.toLocaleString('en-IN')}.`;
  return null;
}
export const refundedAmount = (p: Payment) => p.refunds.reduce((a, r) => a + r.amount, 0);
