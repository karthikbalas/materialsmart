import type { Category, Offer, Product, Snapshot, Supplier } from './types';

export type CatalogDb = Pick<Snapshot, 'products' | 'offers' | 'suppliers' | 'categories' | 'brands'>;
export interface Listing { product: Product; offer: Offer; supplier: Supplier; offerCount: number; available: boolean; category?: Category }

export function liveOffers(db: CatalogDb, productId: string): { offer: Offer; supplier: Supplier }[] {
  return db.offers
    .filter(o => o.productId === productId && o.active)
    .map(offer => ({ offer, supplier: db.suppliers.find(s => s.id === offer.supplierId)! }))
    .filter(x => x.supplier?.status === 'verified')
    .sort((a, b) => a.offer.price - b.offer.price);
}
export const serves = (s: Supplier, loc: string) => s.serviceAreas.includes(loc);
export const inStock = (o: Offer) => o.active && o.stock >= Math.max(1, o.minOrderQty);

/** Best offer for a location: cheapest in-stock offer that delivers there. */
export function toListing(db: CatalogDb, product: Product, loc: string, supplierIds: string[] = []): Listing | null {
  const all = liveOffers(db, product.id).filter(x => !supplierIds.length || supplierIds.includes(x.supplier.id));
  if (!all.length) return null;
  const good = all.find(x => serves(x.supplier, loc) && inStock(x.offer));
  const pick = good ?? all.find(x => serves(x.supplier, loc)) ?? all[0];
  return { product, ...pick, offerCount: all.length, available: !!good, category: db.categories.find(c => c.id === product.categoryId) };
}

/* ---------- natural language search ---------- */
const STOP = new Set('i want need find show me the a an for of in to buy get best good cheap cheapest affordable low lowest price prices cost rate rates under below less than within rs inr rupees suppliers supplier dealers dealer near with and or is what which please some construction residential house home building material materials quality premium top rated brand brands per my looking give suggest recommend'.split(' '));
const SYN: Record<string, string> = { rod: 'tmt', rods: 'tmt', rebar: 'tmt', sariya: 'tmt', kambi: 'tmt', msand: 'm-sand', psand: 'p-sand', jelly: 'aggregate', jalli: 'aggregate', gravel: 'aggregate', metal: 'aggregate', manal: 'sand', tile: 'tiles', brick: 'bricks', block: 'blocks', pipe: 'pipes', wire: 'wires', cable: 'wires', cables: 'wires', commode: 'toilet', closet: 'toilet', faucet: 'tap', leakage: 'waterproofing', leak: 'waterproofing', seepage: 'waterproofing', paints: 'paint' };

export interface ParsedQuery { terms: string[]; maxPrice?: number; minPrice?: number; sort?: SortKey; premium?: boolean }
export type SortKey = 'relevance' | 'price_asc' | 'price_desc' | 'rating' | 'newest';

export function parseQuery(q: string): ParsedQuery {
  let s = q.toLowerCase().replace(/(\d),(\d)/g, '$1$2').replace(/\bm[\s-]?sand\b/g, 'm-sand').replace(/\bp[\s-]?sand\b/g, 'p-sand').replace(/ultra\s+tech/g, 'ultratech');
  const out: ParsedQuery = { terms: [] };
  const max = s.match(/(?:under|below|less than|within|upto|up to|max)\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)/);
  if (max) { out.maxPrice = Number(max[1]); s = s.replace(max[0], ' '); }
  const min = s.match(/(?:above|over|more than|min)\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)/);
  if (min) { out.minPrice = Number(min[1]); s = s.replace(min[0], ' '); }
  if (/cheap|affordable|lowest|low cost|low price|budget|economical/.test(s)) out.sort = 'price_asc';
  else if (/top rated|highest rated|best/.test(s)) out.sort = 'rating';
  if (/premium|luxury/.test(s)) out.premium = true;
  out.terms = s.split(/[^a-z0-9.-]+/).map(t => t.replace(/^[.-]+|[.-]+$/g, '')).filter(t => t && !STOP.has(t) && !['economical', 'budget', 'highest', 'luxury', 'coimbatore'].includes(t)).map(t => SYN[t] ?? t);
  return out;
}

const stem = (t: string) => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t);

export function scoreProduct(db: CatalogDb, p: Product, terms: string[]): number {
  if (!terms.length) return 1;
  const cat = db.categories.filter(c => c.id === p.categoryId || c.id === p.subcategoryId).map(c => c.name).join(' ').toLowerCase();
  const name = `${p.name} ${p.brand}`.toLowerCase();
  const kw = p.keywords.join(' ').toLowerCase();
  const rest = `${p.grade} ${Object.values(p.specs).join(' ')} ${p.description}`.toLowerCase();
  let score = 0, hits = 0;
  for (const raw of terms) {
    const t = stem(raw);
    const sc = (name.includes(t) ? 5 : 0) + (kw.includes(t) ? 4 : 0) + (cat.includes(t) ? 3 : 0) + (rest.includes(t) ? 1 : 0);
    if (sc) { hits++; score += sc; }
  }
  return hits === 0 ? 0 : score * (hits / terms.length) ** 2;
}

export interface CatalogFilters {
  q?: string; category?: string; group?: string; sub?: string; brands?: string[]; suppliers?: string[];
  minPrice?: number; maxPrice?: number; minRating?: number; availableOnly?: boolean; sort?: SortKey; page?: number; pageSize?: number;
}

export function searchCatalog(db: CatalogDb, f: CatalogFilters, loc: string) {
  const parsed = parseQuery(f.q ?? '');
  const cat = f.category ? db.categories.find(c => c.slug === f.category && !c.parentId) : undefined;
  const sub = f.sub ? db.categories.find(c => c.slug === f.sub && c.parentId) : undefined;
  const activeCats = new Set(db.categories.filter(c => c.active).map(c => c.id));
  let scored = db.products
    .filter(p => p.active && activeCats.has(p.categoryId))
    .filter(p => !f.category || p.categoryId === cat?.id)
    .filter(p => !f.group || db.categories.find(c => c.id === p.categoryId)?.group === f.group)
    .filter(p => !f.sub || p.subcategoryId === sub?.id)
    .map(p => ({ p, score: scoreProduct(db, p, parsed.terms) }))
    .filter(x => x.score > 0);
  if (parsed.terms.length && scored.length) {
    const top = Math.max(...scored.map(x => x.score));
    // Drop weak matches (e.g. a passing mention in a description) when strong ones exist.
    scored = scored.filter(x => x.score >= (parsed.terms.length > 1 ? top * 0.35 : top >= 3 ? 3 : 0));
  }
  const base = scored.map(x => ({ ...x, l: toListing(db, x.p, loc) })).filter((x): x is typeof x & { l: Listing } => !!x.l);

  const brandFacet = new Map<string, number>();
  const supFacet = new Map<string, { id: string; name: string; count: number }>();
  for (const { l } of base) {
    brandFacet.set(l.product.brand, (brandFacet.get(l.product.brand) ?? 0) + 1);
    for (const { supplier } of liveOffers(db, l.product.id)) {
      const e = supFacet.get(supplier.id) ?? { id: supplier.id, name: supplier.name, count: 0 };
      e.count++; supFacet.set(supplier.id, e);
    }
  }
  const min = f.minPrice ?? parsed.minPrice, max = f.maxPrice ?? parsed.maxPrice;
  const rows = base
    .map(x => (f.suppliers?.length ? { ...x, l: toListing(db, x.p, loc, f.suppliers) } : x))
    .filter((x): x is { p: Product; score: number; l: Listing } => !!x.l)
    .filter(({ l }) => (!f.brands?.length || f.brands.includes(l.product.brand))
      && (min === undefined || l.offer.price >= min) && (max === undefined || l.offer.price <= max)
      && (!f.minRating || l.product.rating >= f.minRating) && (!f.availableOnly || l.available));
  const sort = f.sort && f.sort !== 'relevance' ? f.sort : parsed.sort ?? 'relevance';
  const tier = (b: string) => (db.brands.find(x => x.name === b)?.tier === 'premium' ? 1 : 0);
  rows.sort((a, b) => {
    if (sort === 'price_asc') return a.l.offer.price - b.l.offer.price;
    if (sort === 'price_desc') return b.l.offer.price - a.l.offer.price;
    if (sort === 'rating') return b.p.rating - a.p.rating;
    if (sort === 'newest') return b.p.createdAt.localeCompare(a.p.createdAt);
    return Number(b.l.available) - Number(a.l.available) || (parsed.premium ? tier(b.p.brand) - tier(a.p.brand) : 0) || b.score - a.score || Number(b.p.trending) - Number(a.p.trending) || b.p.reviewCount - a.p.reviewCount;
  });
  const pageSize = f.pageSize ?? 12;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(Math.max(1, f.page ?? 1), pages);
  return {
    items: rows.slice((page - 1) * pageSize, page * pageSize).map(x => x.l), total: rows.length, page, pages, parsed, sort,
    brands: [...brandFacet].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name)),
    suppliers: [...supFacet.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export function suggest(db: CatalogDb, q: string) {
  const s = q.trim().toLowerCase();
  if (s.length < 2) return { categories: [], products: [] };
  const { terms } = parseQuery(s);
  const categories = db.categories.filter(c => c.active && (c.name.toLowerCase().includes(s) || terms.some(t => c.name.toLowerCase().includes(stem(t))))).slice(0, 3);
  const products = db.products.filter(p => p.active).map(p => ({ p, sc: terms.length ? scoreProduct(db, p, terms) : p.name.toLowerCase().includes(s) ? 1 : 0 }))
    .filter(x => x.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, 6).map(x => x.p);
  return { categories, products };
}

export function categoryHref(db: Pick<Snapshot, 'categories'>, c: Category) {
  if (!c.parentId) return `/products?category=${c.slug}`;
  return `/products?category=${db.categories.find(x => x.id === c.parentId)?.slug ?? ''}&sub=${c.slug}`;
}
