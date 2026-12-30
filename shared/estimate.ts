import { toListing, type CatalogDb, type Listing } from './catalog';
import type { Budget } from './types';

/** Quantities are expressed in the unit each materialKey is sold in. */
export interface EstimateLine { key: string; name: string; qty: number; unit: string; stage: Stage; note?: string }
export type Stage = 'structure' | 'masonry' | 'finishing' | 'all';
export const STAGES: { id: Stage; label: string }[] = [
  { id: 'all', label: 'Entire project' }, { id: 'structure', label: 'Foundation & structure' },
  { id: 'masonry', label: 'Masonry & plastering' }, { id: 'finishing', label: 'Finishing' },
];

export const ESTIMATE_NOTE = 'Quantities are preliminary thumb-rule estimates for a typical RCC-framed home. They are not verified quantities.';
export const ENGINEER_NOTE = 'Structural items such as steel grade, bar sizes and concrete mix must follow drawings approved by a licensed structural engineer.';

const up = (n: number, step = 1) => Math.max(step, Math.ceil(n / step) * step);

/** areaSqft is the total built-up area across all floors. */
export function estimateHouse(areaSqft: number, floors = 1, stage: Stage = 'all'): EstimateLine[] {
  const a = areaSqft;
  const steelPerSqft = 3.5 + Math.min(floors, 4) * 0.25;
  const baths = Math.max(1, Math.round(a / 600));
  const cement = a * 0.4;
  const L: EstimateLine[] = [
    { key: 'cement-opc', name: 'Cement for RCC work (50 kg)', qty: up(cement * 0.55), unit: 'bag', stage: 'structure' },
    { key: 'tmt', name: 'TMT reinforcement steel', qty: up(a * steelPerSqft, 50), unit: 'kg', stage: 'structure', note: 'Grade and diameters per structural drawings' },
    { key: 'binding-wire', name: 'Binding wire (25 kg bundle)', qty: up((a * steelPerSqft * 0.01) / 25), unit: 'bundle', stage: 'structure' },
    { key: 'm-sand', name: 'M-Sand', qty: up((a * 1.8 * 45) / 1000), unit: 'tonne', stage: 'structure' },
    { key: 'aggregate', name: '20 mm coarse aggregate', qty: up((a * 1.35 * 43) / 1000), unit: 'tonne', stage: 'structure' },
    { key: 'cement-ppc', name: 'Cement for masonry & plaster (50 kg)', qty: up(cement * 0.45), unit: 'bag', stage: 'masonry' },
    { key: 'bricks', name: 'Bricks', qty: up(a * 8, 500), unit: 'piece', stage: 'masonry' },
    { key: 'p-sand', name: 'P-Sand for plastering', qty: up((a * 0.6 * 45) / 1000), unit: 'tonne', stage: 'masonry' },
    { key: 'waterproof', name: 'Integral waterproofing (5 L)', qty: up((cement * 0.3 * 0.2) / 5), unit: 'piece', stage: 'masonry' },
    { key: 'floor-tiles', name: 'Floor tiles (incl. 10% wastage)', qty: up(a * 1.1, 10), unit: 'sqft', stage: 'finishing' },
    { key: 'adhesive', name: 'Tile adhesive (20 kg)', qty: up((a * 1.1) / 50), unit: 'bag', stage: 'finishing' },
    { key: 'putty', name: 'Wall putty (40 kg)', qty: up((a * 3) / 15 / 40), unit: 'bag', stage: 'finishing' },
    { key: 'paint-int', name: 'Interior emulsion', qty: up((a * 3) / 120), unit: 'litre', stage: 'finishing' },
    { key: 'paint-ext', name: 'Exterior emulsion', qty: up((a * 1.2) / 60), unit: 'litre', stage: 'finishing' },
    { key: 'cpvc', name: 'CPVC pipe 1" (3 m)', qty: up(a / 60), unit: 'piece', stage: 'finishing' },
    { key: 'swr', name: 'SWR drainage pipe (3 m)', qty: up(a / 120), unit: 'piece', stage: 'finishing' },
    { key: 'toilet', name: 'Water closet', qty: baths, unit: 'piece', stage: 'finishing' },
    { key: 'wire-light', name: 'Electrical wire 1.5 sq mm (90 m)', qty: up(a / 250), unit: 'coil', stage: 'finishing' },
    { key: 'wire', name: 'Electrical wire 2.5 sq mm (90 m)', qty: up(a / 350), unit: 'coil', stage: 'finishing' },
    { key: 'switch', name: 'Modular switches (box of 20)', qty: up(a / 400), unit: 'box', stage: 'finishing' },
    { key: 'db', name: 'Distribution board', qty: Math.max(1, floors), unit: 'piece', stage: 'finishing' },
  ];
  return stage === 'all' ? L : L.filter(l => l.stage === stage);
}

export function estimateBathroom(floorSqft: number): EstimateLine[] {
  const wall = Math.round(4 * Math.sqrt(floorSqft) * 7 * 0.9);
  const f = (key: string, name: string, qty: number, unit: string, note?: string): EstimateLine => ({ key, name, qty, unit, note, stage: 'finishing' });
  return [
    f('waterproof-coat', 'Waterproof coating', up((floorSqft + 30) / 80), 'bucket'),
    f('antiskid-tiles', 'Anti-skid floor tiles', up(floorSqft * 1.1, 10), 'sqft'),
    f('wall-tiles', 'Wall tiles (7 ft height)', up(wall * 1.1, 10), 'sqft'),
    f('adhesive', 'Tile adhesive (20 kg)', up((floorSqft + wall) / 50), 'bag'),
    f('grout', 'Epoxy grout (5 kg)', up((floorSqft + wall) / 250), 'bucket'),
    f('cpvc', 'CPVC pipe (3 m)', 6, 'piece'),
    f('swr', 'SWR drainage pipe (3 m)', 2, 'piece'),
    f('toilet', 'Water closet', 1, 'piece', 'Check trap type and rough-in distance'),
    f('tap', 'Taps', 3, 'piece'),
    f('shower', 'Shower', 1, 'piece'),
  ];
}

const RANK: Record<Budget, number> = { value: 0, standard: 1, premium: 2 };
export const tierOf = (db: CatalogDb, brand: string): Budget => db.brands.find(b => b.name === brand)?.tier ?? 'standard';

export function optionsFor(db: CatalogDb, key: string, loc: string): Listing[] {
  return db.products.filter(p => p.active && p.materialKey === key).map(p => toListing(db, p, loc))
    .filter((l): l is Listing => !!l && l.available).sort((a, b) => a.offer.price - b.offer.price);
}

export function recommend(db: CatalogDb, key: string, budget: Budget, loc: string, qty: number): { listing: Listing; reason: string } | null {
  const opts = optionsFor(db, key, loc);
  if (!opts.length) return null;
  const enough = opts.filter(o => o.offer.stock >= qty);
  const pool = enough.length ? enough : opts;
  const score = (l: Listing) => {
    const d = Math.abs(RANK[tierOf(db, l.product.brand)] - RANK[budget]);
    const rel = (l.offer.price - pool[0].offer.price) / pool[0].offer.price;
    return -d * 3 + l.product.rating + (budget === 'value' ? -rel * 4 : budget === 'premium' ? l.product.rating : -rel);
  };
  const best = [...pool].sort((a, b) => score(b) - score(a))[0];
  const bits: string[] = [];
  const t = tierOf(db, best.product.brand);
  bits.push(t === budget ? `Matches your ${budget} preference` : `Closest available option to your ${budget} preference`);
  if (pool.length > 1 && best === pool[0]) bits.push(`lowest price among ${pool.length} options`);
  bits.push(`rated ${best.product.rating}/5`);
  if (best.product.specs.Standard) bits.push(`conforms to ${best.product.specs.Standard}`);
  bits.push(best.offer.stock >= qty ? 'full quantity in stock' : `only ${best.offer.stock} in stock, so a quote is advisable`);
  return { listing: best, reason: bits.join(', ') + '.' };
}
