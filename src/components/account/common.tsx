'use client';
import { useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import { z } from 'zod';
import type { MaterialsCartApi } from '@shared/api';
import { inStock } from '@shared/catalog';
import { LOCATIONS, getLocation } from '@shared/config';
import { PAYMENT_METHODS } from '@shared/orders';
import type { Address, CartItem, Order, Payment, Snapshot, User } from '@shared/types';
import { useStore } from '@/state/store';
import { Button } from '@/components/ui';
import { isDemo } from '@/lib/env';
import { date, errMsg, isoDay } from '@/lib/format';
import { downloadInvoice } from '@/lib/invoice';

/** Store access for screens rendered inside <Guard>. */
export function useAccount() {
  const s = useStore();
  const user = s.user as User;
  const mine = <T extends { userId: string | null; createdAt: string }>(xs: T[]) =>
    xs.filter(x => x.userId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const supplierName = (id: string) => s.db.suppliers.find(x => x.id === id)?.name ?? 'Supplier';
  return { ...s, user, mine, supplierName };
}

/** Wraps run() with a busy key so the pressed button can show a spinner. */
export function useAction() {
  const { run } = useStore();
  const [busy, setBusy] = useState<string | null>(null);
  const act = async <T,>(key: string, fn: (api: MaterialsCartApi) => Promise<T>, ok?: string) => {
    setBusy(key);
    const r = await run(fn, ok);
    setBusy(null);
    return r;
  };
  return { busy, act };
}

export const LOCATION_OPTIONS = LOCATIONS.map(l => ({ value: l.id, label: l.name.includes(l.city) ? l.name : `${l.name}, ${l.city}` }));
export const methodLabel = (m: string) => PAYMENT_METHODS.find(x => x.id === m)?.label ?? m;
export const awaitingPayment = (p?: Payment) => !isDemo && !!p && p.status === 'pending' && p.method !== 'cod';
/** Opens the payment gateway for a pending online payment (live mode only). */
export function PayNow({ payment, className }: { payment: Payment; className?: string }) {
  const { user } = useAccount();
  const { busy, act } = useAction();
  return <Button className={className} loading={busy === 'pay'} onClick={() => act('pay', async api => {
    if (!api.payOnline) throw new Error('Online payments are unavailable right now.');
    return api.payOnline(payment, { name: user.name, email: user.email, phone: user.phone });
  }, 'Payment received')}>Pay now</Button>;
}
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export const dayBetween = (min: string, max: string) => z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date')
  .refine(d => d >= min, `Choose ${date(min)} or later`)
  .refine(d => d <= max, `Choose ${date(max)} or earlier`);
export const futureDay = () => dayBetween(isoDay(), isoDay(365));

export const unitOptions = (db: Snapshot, current?: string) => {
  const o = db.units.map(u => ({ value: u.code, label: u.label }));
  if (!o.length) o.push({ value: 'piece', label: 'Piece' });
  return current && !o.some(x => x.value === current) ? [...o, { value: current, label: current }] : o;
};
export const productOptions = (db: Snapshot) => [
  { value: '', label: 'Other (type it yourself)' },
  ...db.products.filter(p => p.active).sort((a, b) => a.name.localeCompare(b.name)).map(p => ({ value: p.id, label: p.name })),
];

/** Keeps only purchasable lines, merging duplicates and capping at available stock. */
export function purchasable(db: Snapshot, items: CartItem[]) {
  const merged = new Map<string, number>();
  for (const i of items) merged.set(i.offerId, (merged.get(i.offerId) ?? 0) + i.qty);
  const ok: CartItem[] = [];
  let skipped = 0, adjusted = 0;
  for (const [offerId, qty] of merged) {
    const o = db.offers.find(x => x.id === offerId);
    const p = o && db.products.find(x => x.id === o.productId);
    const s = o && db.suppliers.find(x => x.id === o.supplierId);
    if (!o || !inStock(o) || !p?.active || s?.status !== 'verified') { skipped++; continue; }
    const q = Math.max(o.minOrderQty, Math.min(Math.ceil(qty), o.stock));
    if (q !== qty) adjusted++;
    ok.push({ offerId, qty: q });
  }
  return { ok, skipped, adjusted };
}

export function useAddMany() {
  const { db, addMany, toast, setCartOpen } = useStore();
  return (items: CartItem[]) => {
    const { ok, skipped, adjusted } = purchasable(db, items);
    if (!ok.length) { toast('These items are currently unavailable.', 'error'); return; }
    addMany(ok);
    if (skipped) toast(`${plural(skipped, 'item')} unavailable and skipped`, 'error');
    if (adjusted) toast(`Adjusted ${plural(adjusted, 'item')} to match stock or minimum order`);
    setCartOpen(true);
  };
}

export function InvoiceButton({ order }: { order: Order }) {
  const { db, unitLabel, toast } = useStore();
  const go = () => {
    try { downloadInvoice(order, db.suppliers.find(s => s.id === order.supplierId), db.payments.find(p => p.id === order.paymentId), unitLabel); }
    catch (e) { toast(errMsg(e), 'error'); }
  };
  return <Button variant="outline" size="sm" onClick={go} aria-label={`Download invoice for ${order.number}`}><Download size={14} />Invoice</Button>;
}

export function AddressText({ a }: { a: Address }) {
  return <address className="text-sm not-italic leading-6">
    <b>{a.name}</b><br />{a.line1}<br />{getLocation(a.locationId).name}, {a.city}, {a.state} {a.pincode}<br />
    <span className="text-mc-muted">Phone: {a.phone}</span>
  </address>;
}

export const Info = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="space-y-2 text-sm">
  {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-mc-muted">{k}</dt><dd className="min-w-0 break-words text-right font-medium">{v}</dd></div>)}
</dl>;
