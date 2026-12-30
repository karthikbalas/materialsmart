import { isRevenue } from '@shared/orders';
import { round2 } from '@shared/pricing';
import type { Offer, Order, Payout, Snapshot } from '@shared/types';
import { slugify } from '@/lib/format';

export const sum = <T,>(xs: T[], f: (x: T) => number) => round2(xs.reduce((a, x) => a + f(x), 0));
export const newest = <T extends { createdAt: string }>(xs: T[]) => [...xs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
export const isLow = (o: Offer) => o.stock <= o.lowStockThreshold;
export const isPending = (o: Order) => ['placed', 'accepted', 'packed', 'dispatched'].includes(o.status);
export const net = (o: Order) => round2(o.total - o.commission);
export const day = (s: string) => (s ?? '').slice(0, 10);
export const list = (s: string, sep = ',') => [...new Set(s.split(sep).map(x => x.trim()).filter(Boolean))];

export const supplierName = (db: Snapshot, id: string) => db.suppliers.find(s => s.id === id)?.name ?? 'Unknown supplier';
export const categoryName = (db: Snapshot, id: string) => db.categories.find(c => c.id === id)?.name ?? 'Uncategorised';

export function uniqueSlug(name: string, taken: string[]) {
  const base = slugify(name).slice(0, 140) || 'item';
  let s = base;
  for (let i = 2; taken.includes(s); i++) s = `${base}-${i}`;
  return s;
}

export function totals(orders: Order[]) {
  const live = orders.filter(isRevenue);
  return { count: orders.length, live: live.length, gross: sum(live, o => o.total), commission: sum(live, o => o.commission), net: sum(live, net) };
}

/** Delivered orders are payable; open orders are held until delivery. */
export function settlement(orders: Order[], payouts: Payout[]) {
  const done = orders.filter(o => o.status === 'delivered');
  const gross = sum(done, o => o.total), commission = sum(done, o => o.commission), payable = round2(gross - commission);
  const paid = sum(payouts.filter(p => p.status === 'settled'), p => p.amount);
  const queued = sum(payouts.filter(p => p.status === 'pending'), p => p.amount);
  const held = sum(orders.filter(o => isRevenue(o) && o.status !== 'delivered'), net);
  return { gross, commission, payable, paid, queued, held, balance: round2(Math.max(0, payable - paid - queued)) };
}

export interface Range { from: string; to: string }
export const inRange = (iso: string, r: Range) => (!r.from || day(iso) >= r.from) && (!r.to || day(iso) <= r.to);

export interface Month { key: string; label: string; orders: number; gross: number; commission: number; net: number }
const monthKey = (d: Date) => d.toISOString().slice(0, 7);
const monthLabel = (k: string) => new Date(`${k}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });

/** Monthly buckets from the first to the last month, capped at the latest 12. */
export function byMonth(orders: Order[], today: string, r: Range = { from: '', to: '' }, minMonths = 6): Month[] {
  const live = orders.filter(isRevenue);
  const end = day(r.to || today).slice(0, 7);
  const first = live.reduce((m, o) => (o.createdAt.slice(0, 7) < m ? o.createdAt.slice(0, 7) : m), end);
  const [y, m] = end.split('-').map(Number);
  const keys: string[] = [];
  for (let i = 0; i < 12; i++) {
    const k = monthKey(new Date(Date.UTC(y, m - 1 - i, 1)));
    if (r.from ? k < r.from.slice(0, 7) : i >= minMonths && k < first) break;
    keys.unshift(k);
  }
  return keys.map(key => {
    const t = totals(live.filter(o => o.createdAt.startsWith(key)));
    return { key, label: monthLabel(key), orders: t.live, gross: t.gross, commission: t.commission, net: t.net };
  });
}

export interface Group { id: string; name: string; value: number; qty: number; count: number; extra: number; unit?: string }
function group<T>(xs: T[], f: (x: T) => Omit<Group, 'count'>): Group[] {
  const m = new Map<string, Group>();
  for (const x of xs) {
    const g = f(x), cur = m.get(g.id);
    m.set(g.id, cur ? { ...cur, value: round2(cur.value + g.value), qty: cur.qty + g.qty, extra: round2(cur.extra + g.extra), count: cur.count + 1 } : { ...g, count: 1 });
  }
  return [...m.values()].sort((a, b) => b.value - a.value);
}
const items = (orders: Order[]) => orders.filter(isRevenue).flatMap(o => o.items);
export const byProduct = (orders: Order[]) => group(items(orders), i => ({ id: i.productId, name: i.name, value: i.total, qty: i.qty, extra: 0, unit: i.unit }));
export const bySupplier = (db: Snapshot, orders: Order[]) => group(orders.filter(isRevenue), o => ({ id: o.supplierId, name: supplierName(db, o.supplierId), value: o.total, qty: 0, extra: o.commission }));
export function byCategory(db: Snapshot, orders: Order[]) {
  const cat = new Map(db.products.map(p => [p.id, p.categoryId]));
  return group(items(orders), i => { const id = cat.get(i.productId) ?? ''; return { id, name: categoryName(db, id), value: i.total, qty: i.qty, extra: 0 }; });
}

/** Documents are stored as file names; live uploads keep their URL with the name in the fragment. */
export const encodeDoc = (name: string, url: string) => (/^https?:\/\//.test(url) ? `${url}#${encodeURIComponent(name.slice(0, 150))}` : name.slice(0, 200));
export function decodeDoc(d: string): { name: string; url?: string } {
  if (!/^https?:\/\//.test(d)) return { name: d };
  const [url, frag] = d.split('#');
  let name = url.split('/').pop() || url;
  try { if (frag) name = decodeURIComponent(frag); } catch { /* keep fallback */ }
  return { name, url };
}
