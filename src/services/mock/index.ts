import { ApiError, type MaterialsCartApi } from '@shared/api';
import { runAssistant } from '@shared/assistant';
import { LOCATIONS, can, isStaff, type Permission } from '@shared/config';
import type { CollectionName, Collections, Entity, Session, Snapshot, Supplier, User } from '@shared/types';
import { applyDeliveryUpdate, applyOrderAction, nowIso, placeOrder, uid } from './engine';
import { DEMO_PASSWORD, buildSeed } from './seed';
import { createMockPro } from './professionals';
import type { ProSnapshot } from '@shared/professionals';

const DB_KEY = 'mc.demo.db.v2', SESSION_KEY = 'mc.demo.session', CRED_KEY = 'mc.demo.cred';

export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
export const memoryKV = (): KV => { const m = new Map<string, string>(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k) }; };

async function hash(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`mc-demo:${s}`));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const deny = (m = 'You do not have permission to do this.'): never => { throw new ApiError(m, 403, 'FORBIDDEN'); };

const STAFF_PERM: Partial<Record<CollectionName, Permission>> = {
  users: 'customers', suppliers: 'suppliers', categories: 'catalogue', brands: 'catalogue', units: 'catalogue', products: 'catalogue',
  offers: 'inventory', coupons: 'coupons', payments: 'payments', payouts: 'commissions', tickets: 'support', quotations: 'quotations',
};
const OWNED: CollectionName[] = ['addresses', 'projects', 'conversations', 'reviews', 'tickets', 'quotations'];

type Rec = Entity & Record<string, unknown>;

export function scopeSnapshot(db: Snapshot, u: User | null): Snapshot {
  if (u && isStaff(u.role)) return db;
  const pub: Snapshot = {
    users: [], suppliers: db.suppliers.filter(s => s.status === 'verified' || s.id === u?.supplierId),
    categories: db.categories, brands: db.brands, units: db.units, products: db.products, offers: db.offers,
    coupons: db.coupons.filter(c => c.active), reviews: db.reviews,
    addresses: [], orders: [], payments: [], deliveries: [], quotations: [], projects: [], tickets: [], payouts: [], conversations: [],
  };
  if (!u) return pub;
  const mine = <T extends { userId: string | null }>(xs: T[]) => xs.filter(x => x.userId === u.id);
  const sid = u.role === 'supplier' ? u.supplierId : undefined;
  const orders = db.orders.filter(o => o.userId === u.id || o.supplierId === sid);
  const ids = new Set(orders.map(o => o.id));
  return {
    ...pub, users: [u], addresses: mine(db.addresses), orders, projects: mine(db.projects), tickets: mine(db.tickets), conversations: mine(db.conversations),
    payments: db.payments.filter(p => p.userId === u.id || (sid && orders.some(o => o.paymentId === p.id))),
    deliveries: db.deliveries.filter(d => ids.has(d.orderId)),
    quotations: db.quotations.filter(q => q.userId === u.id || (sid && q.supplierIds.includes(sid))),
    payouts: db.payouts.filter(p => p.supplierId === sid),
  };
}

function authorize(db: Snapshot, u: User | null, c: CollectionName, op: 'create' | 'update' | 'remove', cur: Rec | undefined, data: Record<string, unknown>) {
  if (c === 'orders' || c === 'deliveries') deny('Use order and delivery actions.');
  if (u && isStaff(u.role)) {
    if (c === 'users' && (isStaff(cur?.role as User['role']) || isStaff(data.role as User['role']) || 'role' in data) && !can(u.role, 'team')) deny();
    if (c === 'suppliers' && 'commissionRate' in data && !can(u.role, 'commissions')) deny();
    if (OWNED.includes(c) && (cur ?? data).userId === u.id) return;
    const p = STAFF_PERM[c];
    if (!p || !can(u.role, p)) deny();
    return;
  }
  const rec = (cur ?? data) as Record<string, unknown>;
  if (!u) { if (op === 'create' && (c === 'tickets' || c === 'quotations') && data.userId === null) return; throw new ApiError('Please sign in to continue.', 401, 'UNAUTHENTICATED'); }
  if (c === 'users') {
    if (op === 'update' && cur?.id === u.id && Object.keys(data).every(k => ['name', 'phone', 'company', 'gstin', 'wishlist'].includes(k))) return;
    deny();
  }
  if (OWNED.includes(c) && rec.userId === u.id && (!('userId' in data) || data.userId === u.id)) {
    if (c === 'quotations' && op === 'update' && !Object.keys(data).every(k => ['status', 'acceptedSupplierId'].includes(k))) deny();
    return;
  }
  if (u.role === 'supplier' && u.supplierId) {
    const sid = u.supplierId;
    if (c === 'offers' && rec.supplierId === sid && (!('supplierId' in data) || data.supplierId === sid)) return;
    if (c === 'products') {
      if (op === 'create') return;
      const offs = db.offers.filter(o => o.productId === cur?.id);
      if (op === 'update' && offs.length && offs.every(o => o.supplierId === sid)) return;
      deny('This product is shared with other suppliers. Contact support to edit its details.');
    }
    if (c === 'brands' && op === 'create') return;
    if (c === 'suppliers' && op === 'update' && cur?.id === sid) {
      if ('commissionRate' in data || 'owned' in data || 'rating' in data) deny();
      if ('status' in data && !(data.status === 'pending' && ['draft', 'rejected'].includes(String(cur.status)))) deny();
      return;
    }
    if (c === 'quotations' && op === 'update' && (cur?.supplierIds as string[]).includes(sid) && Object.keys(data).every(k => ['responses', 'status'].includes(k))) return;
  }
  deny();
}

export function createMockApi(kv: KV, opts: { latency?: number; assistant?: MaterialsCartApi['assistant'] } = {}): MaterialsCartApi & { reset(): void; peek(): Snapshot; peekPro(): ProSnapshot } {
  let cache: Snapshot | null = null;
  const load = (): Snapshot => {
    if (cache) return cache;
    const raw = kv.getItem(DB_KEY);
    if (raw) { try { cache = JSON.parse(raw) as Snapshot; return cache; } catch { /* reseed below */ } }
    cache = buildSeed(); save(cache); return cache;
  };
  const save = (db: Snapshot) => {
    try { kv.setItem(DB_KEY, JSON.stringify(db)); } catch { throw new ApiError('Browser storage is full. Remove some uploaded images or reset demo data.', 507); }
    cache = db;
  };
  const wait = () => (opts.latency ? new Promise(r => setTimeout(r, opts.latency)) : Promise.resolve());
  /** Runs a mutation on a copy so failures leave state untouched. */
  const tx = async <T,>(fn: (db: Snapshot) => T): Promise<T> => {
    await wait();
    const draft = structuredClone(load());
    const out = fn(draft); save(draft); return structuredClone(out);
  };
  const current = (db = load()) => { const id = kv.getItem(SESSION_KEY); const u = db.users.find(x => x.id === id); return u && u.status === 'active' ? u : null; };
  const need = (db: Snapshot) => current(db) ?? (() => { throw new ApiError('Please sign in to continue.', 401, 'UNAUTHENTICATED'); })();
  const creds = (): Record<string, string> => JSON.parse(kv.getItem(CRED_KEY) ?? '{}');
  const start = (u: User): Session => {
    if (u.status !== 'active') throw new ApiError('This account is suspended. Contact support.', 403);
    kv.setItem(SESSION_KEY, u.id); return { user: structuredClone(u), token: `demo.${u.id}` };
  };
  const otps = new Map<string, { code: string; exp: number; tries: number }>();
  const attempts: number[] = [];
  const limit = () => {
    const t = Date.now(); while (attempts.length && attempts[0] < t - 60000) attempts.shift();
    if (attempts.length >= 8) throw new ApiError('Too many attempts. Please wait a minute.', 429, 'RATE_LIMITED');
  };
  const pro = createMockPro(kv, () => current());
  const coll = (db: Snapshot, c: CollectionName) => db[c] as unknown as Rec[];

  return {
    mode: 'mock',
    peek: load,
    peekPro: pro.peek,
    async professionals() { await wait(); return pro.snapshot(); },
    async professionalAction(a) { await wait(); return structuredClone(pro.act(a)); },
    async privateFile(url) {
      need(load());
      if (!url.startsWith('data:image/') && !url.startsWith('/images/')) throw new ApiError('Demo mode keeps the file name only, so this document has no contents to open.', 404);
      return (await fetch(url)).blob();
    },
    reset() { kv.removeItem(DB_KEY); kv.removeItem(SESSION_KEY); kv.removeItem(CRED_KEY); cache = null; pro.reset(); },
    async snapshot() { await wait(); return structuredClone(scopeSnapshot(load(), current())); },
    create: (c, data) => tx(db => {
      authorize(db, current(db), c, 'create', undefined, data as Record<string, unknown>);
      const at = nowIso(); const rec = { ...data, id: uid(c.slice(0, 3)), createdAt: at, updatedAt: at } as unknown as Rec;
      coll(db, c).push(rec); return rec as unknown as Collections[typeof c];
    }),
    update: (c, id, patch) => tx(db => {
      const rec = coll(db, c).find(x => x.id === id); if (!rec) throw new ApiError('Record not found.', 404);
      authorize(db, current(db), c, 'update', rec, patch as Record<string, unknown>);
      Object.assign(rec, patch, { id, updatedAt: nowIso() }); return rec as unknown as Collections[typeof c];
    }),
    remove: (c, id) => tx(db => {
      const list = coll(db, c); const i = list.findIndex(x => x.id === id); if (i < 0) throw new ApiError('Record not found.', 404);
      authorize(db, current(db), c, 'remove', list[i], {});
      if (c === 'categories' && (db.products.some(p => p.categoryId === id || p.subcategoryId === id))) throw new ApiError('Move or remove the products in this category first.');
      if (c === 'categories') db.categories = db.categories.filter(x => x.parentId !== id);
      if (c === 'units' && db.products.some(p => p.unit === list[i].code)) throw new ApiError('This unit is used by products.');
      if (c === 'products') db.offers = db.offers.filter(o => o.productId !== id);
      const l2 = coll(db, c); l2.splice(l2.findIndex(x => x.id === id), 1);
    }),
    async login(email, password) {
      await wait(); limit();
      const u = load().users.find(x => x.email.toLowerCase() === email.trim().toLowerCase());
      const stored = u && creds()[u.id];
      const ok = u && (stored ? stored === await hash(password) : password === DEMO_PASSWORD);
      if (!ok) { attempts.push(Date.now()); throw new ApiError('Incorrect email or password.', 401, 'INVALID_CREDENTIALS'); }
      return start(u);
    },
    async register(input) {
      const h = await hash(input.password);
      const u = await tx(db => {
        const email = input.email.trim().toLowerCase();
        if (db.users.some(x => x.email === email)) throw new ApiError('An account with this email already exists.', 409);
        if (db.users.some(x => x.phone === input.phone)) throw new ApiError('An account with this mobile number already exists.', 409);
        if (!['customer', 'contractor', 'supplier'].includes(input.role)) deny();
        const at = nowIso();
        const user: User = { id: uid('usr'), createdAt: at, updatedAt: at, name: input.name, email, phone: input.phone, role: input.role, status: 'active', company: input.company, gstin: input.gstin, wishlist: [] };
        if (input.role === 'supplier') {
          const s: Supplier = {
            id: uid('sup'), createdAt: at, updatedAt: at, name: input.company || input.name, owned: false, contactName: input.name, email, phone: input.phone,
            gstin: input.gstin ?? '', pan: '', address: '', city: 'Coimbatore', status: 'draft', verificationNote: '', documents: [], commissionRate: 6, rating: 0,
            serviceAreas: LOCATIONS.filter(l => l.city === 'Coimbatore').map(l => l.id), codAllowed: false,
            delivery: { baseCharge: 350, perKm: 22, perTonne: 120, perCubicMetre: 60, freeAbove: null, dispatchDays: 2 },
          };
          db.suppliers.push(s); user.supplierId = s.id;
        }
        db.users.push(user); return user;
      });
      kv.setItem(CRED_KEY, JSON.stringify({ ...creds(), [u.id]: h }));
      return start(u);
    },
    async requestOtp(phone) {
      await wait(); limit(); attempts.push(Date.now());
      if (!load().users.some(u => u.phone === phone)) throw new ApiError('No account found with this mobile number.', 404);
      const code = String(Math.floor(100000 + Math.random() * 900000));
      otps.set(phone, { code, exp: Date.now() + 300000, tries: 0 });
      return { sent: true, demoCode: code };
    },
    async verifyOtp(phone, code) {
      await wait();
      const o = otps.get(phone);
      if (!o || o.exp < Date.now() || o.tries >= 5) throw new ApiError('This code has expired. Request a new one.', 400);
      if (o.code !== code) { o.tries++; throw new ApiError('Incorrect code.', 401); }
      otps.delete(phone);
      return start(load().users.find(u => u.phone === phone)!);
    },
    async me() { const u = current(); return u ? { user: structuredClone(u), token: `demo.${u.id}` } : null; },
    async logout() { kv.removeItem(SESSION_KEY); },
    checkout: input => tx(db => placeOrder(db, need(db), input)),
    orderAction: (id, a) => tx(db => {
      const u = need(db); const o = db.orders.find(x => x.id === id); if (!o) throw new ApiError('Order not found.', 404);
      const actor = can(u.role, 'orders') && u.role !== 'support' ? 'staff' : u.supplierId && u.supplierId === o.supplierId ? 'seller' : o.userId === u.id ? 'buyer' : deny();
      return applyOrderAction(db, o, a, actor);
    }),
    updateDelivery: (id, upd) => tx(db => {
      const u = need(db); const d = db.deliveries.find(x => x.id === id); if (!d) throw new ApiError('Delivery not found.', 404);
      if (!can(u.role, 'deliveries') && d.supplierId !== u.supplierId) deny();
      return applyDeliveryUpdate(db, d, upd);
    }),
    async upload(file) {
      need(load());
      if (!['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(file.type)) throw new ApiError('Upload a PNG, JPG, WebP or PDF file.');
      if (file.size > 5 * 1024 * 1024) throw new ApiError('File must be 5 MB or smaller.');
      if (file.type === 'application/pdf') return { url: 'demo-document.pdf' };
      return { url: await shrink(file) };
    },
    async assistant(message, state) {
      if (opts.assistant) { try { return await opts.assistant(message, state); } catch { /* fall through to local rules */ } }
      await wait(); return runAssistant(load(), message, state);
    },
  };
}

/** Downscale uploads so they fit in browser storage in demo mode. */
async function shrink(file: Blob): Promise<string> {
  const bmp = await createImageBitmap(file).catch(() => { throw new ApiError('This image could not be read.'); });
  const k = Math.min(1, 640 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  cv.getContext('2d')!.drawImage(bmp, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/jpeg', 0.72);
}
