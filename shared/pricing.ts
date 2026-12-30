import { EXPRESS_MULTIPLIER, VEHICLES, getLocation } from './config';
import type { CartItem, Coupon, Offer, Product, Snapshot, Supplier, VehicleType } from './types';

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function unitPrice(offer: Offer, qty: number): number {
  return offer.bulkTiers.reduce((p, t) => (qty >= t.minQty && t.price < p ? t.price : p), offer.price);
}

export function pickVehicle(weightKg: number, volumeM3: number): { type: VehicleType; trips: number; factor: number } {
  const v = VEHICLES.find(x => weightKg <= x.maxKg && volumeM3 <= x.maxM3);
  if (v) return { type: v.type, trips: 1, factor: v.factor };
  const big = VEHICLES[VEHICLES.length - 1];
  return { type: big.type, trips: Math.ceil(Math.max(weightKg / big.maxKg, volumeM3 / big.maxM3)), factor: big.factor };
}

export interface DeliveryQuote { charge: number; vehicle: VehicleType; trips: number; days: number; weightKg: number; volumeM3: number }

export function deliveryQuote(s: Supplier, locationId: string, weightKg: number, volumeM3: number, subtotal: number, speed: 'standard' | 'express' = 'standard'): DeliveryQuote {
  const km = getLocation(locationId).distanceKm;
  const v = pickVehicle(weightKg, volumeM3);
  const d = s.delivery;
  let charge = (d.baseCharge * v.factor + d.perKm * km) * v.trips + (weightKg / 1000) * d.perTonne + volumeM3 * d.perCubicMetre;
  if (d.freeAbove !== null && subtotal >= d.freeAbove) charge = 0;
  if (speed === 'express') charge = Math.max(charge, d.baseCharge) * EXPRESS_MULTIPLIER;
  const days = d.dispatchDays + (km > 150 ? 2 : km > 40 ? 1 : 0);
  return { charge: Math.round(charge), vehicle: v.type, trips: v.trips, days: speed === 'express' ? Math.max(1, days - 1) : days, weightKg: round2(weightKg), volumeM3: round2(volumeM3) };
}

export function couponError(c: Coupon | undefined, subtotal: number, now = new Date()): string | null {
  if (!c || !c.active) return 'This coupon code is not valid.';
  if (new Date(c.expiresAt).getTime() + 86400000 < now.getTime()) return 'This coupon has expired.';
  if (c.used >= c.usageLimit) return 'This coupon has reached its usage limit.';
  if (subtotal <= 0) return 'This coupon does not apply to the items in your cart.';
  if (subtotal < c.minOrder) return `Add items worth ₹${Math.ceil(c.minOrder - subtotal).toLocaleString('en-IN')} more to use this coupon.`;
  return null;
}

export function couponDiscount(c: Coupon, subtotal: number): number {
  const raw = c.type === 'percent' ? (subtotal * c.value) / 100 : c.value;
  return round2(Math.min(subtotal, c.maxDiscount ?? Infinity, raw));
}

export interface PricedLine { offer: Offer; product: Product; qty: number; unitPrice: number; total: number; issue: string | null }
export interface SupplierGroup { supplier: Supplier; lines: PricedLine[]; subtotal: number; discount: number; tax: number; delivery: DeliveryQuote; total: number; serviceable: boolean }
export interface PricedCart { groups: SupplierGroup[]; subtotal: number; discount: number; tax: number; deliveryCharge: number; total: number; couponError: string | null; blocked: boolean }

export function lineIssue(o: Offer, qty: number): string | null {
  if (!o.active || o.stock <= 0) return 'Out of stock';
  if (qty > o.stock) return `Only ${o.stock} available`;
  if (qty < o.minOrderQty) return `Minimum order is ${o.minOrderQty}`;
  return null;
}

export function priceCart(db: Pick<Snapshot, 'offers' | 'products' | 'suppliers' | 'coupons'>, items: CartItem[], opts: { locationId: string; couponCode?: string | null; speed?: 'standard' | 'express' }): PricedCart {
  const bySupplier = new Map<string, PricedLine[]>();
  for (const it of items) {
    const offer = db.offers.find(o => o.id === it.offerId);
    const product = offer && db.products.find(p => p.id === offer.productId);
    if (!offer || !product) continue;
    const up = unitPrice(offer, it.qty);
    const line = { offer, product, qty: it.qty, unitPrice: up, total: round2(up * it.qty), issue: product.active ? lineIssue(offer, it.qty) : 'No longer available' };
    bySupplier.set(offer.supplierId, [...(bySupplier.get(offer.supplierId) ?? []), line]);
  }
  const subs = [...bySupplier].map(([id, lines]) => ({ supplier: db.suppliers.find(s => s.id === id)!, lines, subtotal: round2(lines.reduce((a, l) => a + l.total, 0)) })).filter(g => g.supplier);
  const coupon = opts.couponCode ? db.coupons.find(c => c.code === opts.couponCode!.toUpperCase()) : undefined;
  const eligible = (id: string) => !!coupon && (!coupon.supplierId || coupon.supplierId === id);
  const eligibleSub = subs.filter(g => eligible(g.supplier.id)).reduce((a, g) => a + g.subtotal, 0);
  const err = opts.couponCode ? couponError(coupon, eligibleSub) : null;
  const totalDiscount = coupon && !err ? couponDiscount(coupon, eligibleSub) : 0;

  const groups: SupplierGroup[] = subs.map(g => {
    const discount = totalDiscount && eligible(g.supplier.id) ? round2((totalDiscount * g.subtotal) / eligibleSub) : 0;
    const ratio = g.subtotal ? 1 - discount / g.subtotal : 1;
    const tax = round2(g.lines.reduce((a, l) => a + (l.total * ratio * l.product.gstRate) / 100, 0));
    const w = g.lines.reduce((a, l) => a + l.product.weightKg * l.qty, 0);
    const v = g.lines.reduce((a, l) => a + l.product.volumeM3 * l.qty, 0);
    const delivery = deliveryQuote(g.supplier, opts.locationId, w, v, g.subtotal, opts.speed);
    return { ...g, discount, tax, delivery, total: round2(g.subtotal - discount + tax + delivery.charge), serviceable: g.supplier.status === 'verified' && g.supplier.serviceAreas.includes(opts.locationId) };
  });
  const sum = (f: (g: SupplierGroup) => number) => round2(groups.reduce((a, g) => a + f(g), 0));
  return {
    groups, subtotal: sum(g => g.subtotal), discount: sum(g => g.discount), tax: sum(g => g.tax),
    deliveryCharge: sum(g => g.delivery.charge), total: sum(g => g.total), couponError: err,
    blocked: groups.some(g => !g.serviceable || g.lines.some(l => l.issue)),
  };
}
