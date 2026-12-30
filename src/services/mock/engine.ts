/** Pure order/checkout logic for the mock backend. Mirrors what the Spring Boot services do transactionally. */
import { ApiError } from '@shared/api';
import { canCancel, canReturn, codBlocker, nextStatus, refundedAmount } from '@shared/orders';
import { priceCart, round2 } from '@shared/pricing';
import type { CheckoutInput, CheckoutResult, Delivery, DeliveryUpdate, Order, OrderAction, OrderStatus, Payment, Snapshot, User } from '@shared/types';

export const uid = (p = 'id') => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
export const nowIso = () => new Date().toISOString();
const fail = (m: string, status = 400): never => { throw new ApiError(m, status); };

export function placeOrder(db: Snapshot, user: User, input: CheckoutInput, at = nowIso()): CheckoutResult {
  const address = db.addresses.find(a => a.id === input.addressId && a.userId === user.id) ?? fail('Select a delivery address.');
  if (!input.items.length) fail('Your cart is empty.');
  const priced = priceCart(db, input.items, { locationId: address.locationId, couponCode: input.couponCode, speed: input.deliverySpeed });
  if (priced.couponError) fail(priced.couponError);
  if (priced.groups.reduce((a, g) => a + g.lines.length, 0) !== input.items.length) fail('Some items are no longer available.');
  for (const g of priced.groups) {
    if (!g.serviceable) fail(`${g.supplier.name} does not deliver to this address.`);
    const bad = g.lines.find(l => l.issue);
    if (bad) fail(`${bad.product.name}: ${bad.issue}`);
  }
  if (input.method === 'cod') { const b = codBlocker(priced.groups.map(g => g.supplier), priced.total); if (b) fail(b); }

  const checkoutId = uid('chk');
  const payment: Payment = {
    id: uid('pay'), createdAt: at, updatedAt: at, checkoutId, userId: user.id, method: input.method,
    gateway: input.method === 'cod' ? 'cod' : 'demo', amount: priced.total, reference: `DEMO-${checkoutId.slice(-8).toUpperCase()}`,
    status: input.method === 'cod' ? 'pending' : 'paid', refunds: [], reconciled: false, demo: true,
  };
  const orders = priced.groups.map((g, i) => {
    const id = uid('ord');
    const order: Order = {
      id, createdAt: at, updatedAt: at, number: `MC${String(10001 + db.orders.length + i)}`, checkoutId, userId: user.id, customerName: user.name,
      supplierId: g.supplier.id,
      items: g.lines.map(l => ({ offerId: l.offer.id, productId: l.product.id, name: l.product.name, brand: l.product.brand, image: l.product.images[0], unit: l.product.unit, qty: l.qty, unitPrice: l.unitPrice, gstRate: l.product.gstRate, total: l.total })),
      subtotal: g.subtotal, discount: g.discount, tax: g.tax, deliveryCharge: g.delivery.charge, total: g.total,
      commissionRate: g.supplier.commissionRate, commission: round2(((g.subtotal - g.discount) * g.supplier.commissionRate) / 100),
      couponCode: g.discount ? input.couponCode : null, status: 'placed', timeline: [{ status: 'placed', at }], address: { ...address },
      deliverySpeed: input.deliverySpeed, scheduledDate: input.scheduledDate, paymentId: payment.id,
    };
    for (const l of g.lines) l.offer.stock -= l.qty;
    db.deliveries.push({ id: uid('del'), createdAt: at, updatedAt: at, orderId: id, supplierId: g.supplier.id, vehicleType: g.delivery.vehicle, vehicleNumber: '', driverName: '', driverPhone: '', scheduledDate: input.scheduledDate, status: 'scheduled' });
    return order;
  });
  db.orders.push(...orders);
  db.payments.push(payment);
  if (priced.discount) { const c = db.coupons.find(c => c.code === input.couponCode); if (c) c.used++; }
  return { checkoutId, orders, payment };
}

function setStatus(o: Order, status: OrderStatus, at: string, note?: string) {
  o.status = status; o.updatedAt = at; o.timeline.push({ status, at, note });
}
function restock(db: Snapshot, o: Order) {
  for (const it of o.items) { const off = db.offers.find(x => x.id === it.offerId); if (off) off.stock += it.qty; }
}
function refund(db: Snapshot, o: Order, at: string) {
  const p = db.payments.find(x => x.id === o.paymentId);
  if (!p) return;
  if (p.status === 'pending') {
    const open = db.orders.filter(x => x.paymentId === p.id && !['cancelled', 'rejected'].includes(x.status));
    if (!open.length) p.status = 'void'; else p.amount = round2(p.amount - o.total);
  } else if (p.status === 'paid' || p.status === 'partially_refunded') {
    p.refunds.push({ id: uid('rf'), orderId: o.id, amount: o.total, status: 'initiated', at });
    p.status = refundedAmount(p) >= p.amount - 1 ? 'refunded' : 'partially_refunded';
  }
  p.updatedAt = at;
}
function close(db: Snapshot, o: Order, status: 'cancelled' | 'rejected', reason: string, at: string) {
  setStatus(o, status, at, reason); restock(db, o); refund(db, o, at);
  const d = db.deliveries.find(x => x.orderId === o.id);
  if (d) { d.status = 'cancelled'; d.updatedAt = at; }
}
function markDelivered(db: Snapshot, o: Order, at: string) {
  setStatus(o, 'delivered', at);
  const p = db.payments.find(x => x.id === o.paymentId);
  if (p?.status === 'pending' && db.orders.filter(x => x.paymentId === p.id).every(x => ['delivered', 'cancelled', 'rejected', 'returned', 'return_requested'].includes(x.status))) { p.status = 'paid'; p.updatedAt = at; }
}

export function applyOrderAction(db: Snapshot, o: Order, a: OrderAction, actor: 'buyer' | 'seller' | 'staff', at = nowIso()): Order {
  const seller = () => { if (actor === 'buyer') fail('You cannot perform this action.', 403); };
  switch (a.type) {
    case 'accept':
      seller(); if (o.status !== 'placed') fail('Only new orders can be accepted.');
      setStatus(o, 'accepted', at); break;
    case 'reject':
      seller(); if (o.status !== 'placed') fail('Only new orders can be rejected.');
      close(db, o, 'rejected', a.reason, at); break;
    case 'advance': {
      seller();
      if (nextStatus(o.status) !== a.status || a.status === 'accepted') fail(`Cannot move order from ${o.status} to ${a.status}.`);
      const d = db.deliveries.find(x => x.orderId === o.id);
      if (a.status === 'dispatched' && d) {
        if (!d.driverName || !d.vehicleNumber) fail('Assign a vehicle and driver before dispatching.');
        d.status = 'in_transit'; d.updatedAt = at;
      }
      if (a.status === 'delivered') fail('Record proof of delivery to complete this order.');
      setStatus(o, a.status, at); break;
    }
    case 'cancel':
      if (!canCancel(o)) fail('This order can no longer be cancelled.');
      o.request = { type: 'cancel', reason: a.reason, status: 'approved', at };
      close(db, o, 'cancelled', a.reason, at); break;
    case 'return':
      if (!canReturn(o, Date.parse(at))) fail('This order is not eligible for return.');
      o.request = { type: 'return', reason: a.reason, status: 'open', at };
      setStatus(o, 'return_requested', at, a.reason); break;
    case 'resolve_request':
      seller();
      if (o.status !== 'return_requested' || !o.request) return fail('No open return request.');
      o.request.status = a.approve ? 'approved' : 'declined';
      if (a.approve) { setStatus(o, 'returned', at); restock(db, o); refund(db, o, at); }
      else setStatus(o, 'delivered', at, 'Return request declined');
      break;
  }
  return o;
}

export function applyDeliveryUpdate(db: Snapshot, d: Delivery, u: DeliveryUpdate, at = nowIso()): Delivery {
  const o = db.orders.find(x => x.id === d.orderId) ?? fail('Order not found.', 404);
  if (['delivered', 'cancelled'].includes(d.status)) fail('This delivery is closed.');
  const next = { ...d, ...u };
  if ((u.status === 'assigned' || u.status === 'in_transit') && (!next.vehicleNumber || !next.driverName || !next.driverPhone)) fail('Enter vehicle number, driver name and phone.');
  if (u.status === 'in_transit' && d.status !== 'in_transit') {
    if (o.status === 'placed') fail('Accept the order before dispatching.');
    if (o.status === 'accepted') setStatus(o, 'packed', at);
    if (o.status === 'packed') setStatus(o, 'dispatched', at, `${next.vehicleType} ${next.vehicleNumber}`);
  }
  if (u.status === 'delivered') {
    if (d.status !== 'in_transit') fail('Dispatch the delivery first.');
    if (!u.proof?.receivedBy) fail('Proof of delivery is required.');
    markDelivered(db, o, at);
  }
  if (u.status === 'failed') o.timeline.push({ status: 'delivery_failed', at, note: 'Delivery attempt failed' });
  if (u.scheduledDate) o.scheduledDate = u.scheduledDate;
  Object.assign(d, u, { updatedAt: at });
  return d;
}
