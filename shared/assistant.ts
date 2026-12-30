import { liveOffers, parseQuery, searchCatalog, serves, inStock, type CatalogDb, type Listing } from './catalog';
import { DEFAULT_LOCATION, LOCATIONS, getLocation } from './config';
import { ENGINEER_NOTE, ESTIMATE_NOTE, STAGES, estimateBathroom, estimateHouse, optionsFor, recommend, tierOf, type EstimateLine, type Stage } from './estimate';
import type { AssistantReply, AssistantState, Budget, Recommendation } from './types';

export const ASSISTANT_PROMPTS = [
  "I want to construct a 1,500 sq.ft house in Coimbatore.",
  'Compare UltraTech and Dalmia cement.',
  'Find the best TMT steel for residential construction.',
  'Find affordable M-sand suppliers.',
  'Suggest materials for a bathroom renovation.',
  'Prepare a preliminary material list for a 2BHK house.',
];

const BHK_AREA: Record<number, number> = { 1: 550, 2: 950, 3: 1400, 4: 2000, 5: 2600 };
const inr = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });

const reply = (text: string, state: AssistantState, extra: Partial<AssistantReply> = {}): AssistantReply => ({
  text, state, suggestions: [], recommendations: [], categories: [], checklist: [], disclaimers: [], engine: 'rules', ...extra,
});

export function parseArea(s: string): number | undefined {
  const m = s.match(/(\d+(?:\.\d+)?)\s*(?:sq\.?\s*\.?\s*(?:ft|feet|foot)|sft|sqft|square\s*(?:feet|foot|ft)|sq\.?\s*f)/);
  if (m) return Number(m[1]);
  const m2 = s.match(/(\d+(?:\.\d+)?)\s*(?:sq\.?\s*m(?:et(?:er|re)s?)?|square\s*met(?:er|re)s?)\b/);
  if (m2) return Math.round(Number(m2[1]) * 10.764);
  const c = s.match(/(\d+(?:\.\d+)?)\s*cents?\b/);
  return c ? Math.round(Number(c[1]) * 435.6) : undefined;
}
function parseFloors(s: string): number | undefined {
  const g = s.match(/g\s*\+\s*(\d)/);
  if (g) return Number(g[1]) + 1;
  const n = s.match(/(\d|one|two|three|four|single|double)[\s-]*(?:floors?|storeys?|stor(?:y|ies))/);
  if (n) return ({ one: 1, single: 1, two: 2, double: 2, three: 3, four: 4 } as Record<string, number>)[n[1]] ?? Number(n[1]);
  if (/ground floor only|only ground|ground floor$/.test(s)) return 1;
  if (/duplex/.test(s)) return 2;
  return undefined;
}
function parseBudget(s: string): Budget | undefined {
  if (/premium|luxury|high[- ]end|top quality/.test(s)) return 'premium';
  if (/value|budget|econom|cheap|affordable|low cost|basic/.test(s)) return 'value';
  if (/standard|mid|medium|balanced|moderate|normal/.test(s)) return 'standard';
  return undefined;
}
function parseStage(s: string): Stage | undefined {
  if (/\b(entire|whole|full|complete|all|everything)\b/.test(s)) return 'all';
  if (/foundation|structure|structural|rcc/.test(s)) return 'structure';
  if (/masonry|plaster|brickwork/.test(s)) return 'masonry';
  if (/finish|interior/.test(s)) return 'finishing';
  return undefined;
}
const parseLoc = (s: string) => LOCATIONS.slice(1).find(l => s.includes(l.name.toLowerCase().replace('.s.', 's')) || s.includes(l.name.toLowerCase()))?.id ?? (s.includes('coimbatore') || s.includes('kovai') ? 'coimbatore' : undefined);

function fromEstimate(db: CatalogDb, lines: EstimateLine[], budget: Budget, loc: string) {
  const recommendations: Recommendation[] = [];
  const checklist: AssistantReply['checklist'] = [];
  const cats = new Set<string>();
  for (const l of lines) {
    const r = recommend(db, l.key, budget, loc, l.qty);
    if (!r) { checklist.push({ name: l.name, qty: l.qty, unit: l.unit, note: 'No in-stock offer delivers to this location. Request a quote.' }); continue; }
    const { offer, product } = r.listing;
    cats.add(product.categoryId);
    checklist.push({ name: l.name, qty: l.qty, unit: l.unit, offerId: offer.id, note: l.note });
    recommendations.push({ productId: product.id, offerId: offer.id, qty: Math.max(l.qty, offer.minOrderQty), reason: r.reason, label: l.name, estimate: true });
  }
  return { recommendations, checklist, categories: [...cats] };
}

function projectFlow(db: CatalogDb, st: AssistantState, intro = ''): AssistantReply {
  const loc = st.locationId ?? DEFAULT_LOCATION;
  const pre = intro ? intro + ' ' : '';
  if (!st.areaSqft) return reply(`${pre}What is the approximate ${st.intent === 'bathroom' ? 'floor area of the bathroom' : 'total built-up area'} in sq.ft?`, { ...st, awaiting: 'area' },
    { suggestions: st.intent === 'bathroom' ? ['35 sq.ft', '50 sq.ft', '80 sq.ft'] : ['800 sq.ft', '1,200 sq.ft', '1,800 sq.ft'] });
  if (st.intent === 'project' && !st.floors) return reply(`${pre}How many floors are you planning? I'll treat ${st.areaSqft.toLocaleString('en-IN')} sq.ft as the total built-up area.`, { ...st, awaiting: 'floors' }, { suggestions: ['Ground floor only', 'G+1', 'G+2'] });
  if (st.intent === 'project' && !st.stage) return reply(`${pre}Which stage should I plan materials for?`, { ...st, awaiting: 'stage' }, { suggestions: STAGES.map(s => s.label) });
  if (!st.budget) return reply(`${pre}What budget and quality level do you prefer?`, { ...st, awaiting: 'budget' }, { suggestions: ['Value (economical)', 'Standard', 'Premium'] });

  const done: AssistantState = { ...st, awaiting: undefined };
  const bath = st.intent === 'bathroom';
  const lines = bath ? estimateBathroom(st.areaSqft) : estimateHouse(st.areaSqft, st.floors, st.stage as Stage);
  const res = fromEstimate(db, lines, st.budget, loc);
  const cmpKey = bath ? 'toilet' : lines.some(l => l.key === 'cement-opc') ? 'cement-opc' : lines[0].key;
  const comparison = optionsFor(db, cmpKey, loc).slice(0, 4).map(l => ({ productId: l.product.id, offerId: l.offer.id }));
  const where = getLocation(loc).name;
  const what = bath ? `a ${st.areaSqft} sq.ft bathroom renovation` : `a ${st.areaSqft.toLocaleString('en-IN')} sq.ft ${st.projectType ?? 'house'} (${st.floors === 1 ? 'ground floor' : `G+${(st.floors ?? 1) - 1}`}, ${STAGES.find(s => s.id === st.stage)?.label.toLowerCase()})`;
  return reply(`${pre}Here is a preliminary materials checklist for ${what} in ${where}, with ${st.budget}-range picks from suppliers who deliver there. Review each item before adding anything to your cart.`, done, {
    ...res, comparison, suggestions: (['value', 'standard', 'premium'] as Budget[]).filter(b => b !== st.budget).map(b => `Switch to ${b}`),
    disclaimers: [ESTIMATE_NOTE, ...(bath ? ['Check existing plumbing points with your plumber before ordering.'] : [ENGINEER_NOTE])],
  });
}

const rec = (l: Listing, reason: string): Recommendation => ({ productId: l.product.id, offerId: l.offer.id, qty: l.offer.minOrderQty, reason, label: l.product.name, estimate: false });

function describe(db: CatalogDb, l: Listing, all: Listing[]) {
  const bits = [`${l.product.grade}`, `rated ${l.product.rating}/5 by ${l.product.reviewCount} buyers`];
  if (l.product.specs.Standard) bits.push(`conforms to ${l.product.specs.Standard}`);
  const same = all.filter(x => x.product.unit === l.product.unit);
  if (same.length > 1 && same.every(x => x.offer.price >= l.offer.price)) bits.push('lowest price in this list');
  bits.push(`${tierOf(db, l.product.brand)} range`);
  return bits.join(', ') + '.';
}

export function runAssistant(db: CatalogDb, message: string, prev: AssistantState = {}): AssistantReply {
  const s = message.toLowerCase().replace(/(\d),(\d)/g, '$1$2').trim();
  const loc = parseLoc(s) ?? prev.locationId ?? DEFAULT_LOCATION;
  const idle: AssistantState = { locationId: loc };

  if (/^(hi|hello|hey|vanakkam|help)\b[!. ]*$/.test(s)) return reply('Vanakkam! Tell me what you are building or which material you need, and I will find options from our catalogue.', idle, { suggestions: ASSISTANT_PROMPTS.slice(0, 4) });
  if (/^(reset|start over|restart|cancel)$/.test(s)) return reply('Sure, let us start again. What are you planning?', idle, { suggestions: ASSISTANT_PROMPTS.slice(0, 4) });

  if (/(column|beam|footing|slab|lintel)\s*(size|thickness|depth|design|dimension)|(size|thickness|depth|design) of (the )?(column|beam|footing|slab)|how (thick|deep)|bar bending|load[- ]bearing (wall )?(remov|calculat)|remove .*wall|structural design|is it safe|safe to (build|add)/.test(s))
    return reply('That is a structural engineering decision, so I cannot advise on it. Please consult a licensed structural engineer. Once you have approved drawings or a bar bending schedule, share the quantities and I will find suppliers and prices.', idle, { suggestions: ['Find the best TMT steel for residential construction.', 'Compare UltraTech and Dalmia cement.'], disclaimers: [ENGINEER_NOTE] });

  if (/\b(place (the |an |my )?order|buy (it|them|all|now)|checkout|pay now|purchase (it|now))\b/.test(s) && !parseQuery(s).terms.some(t => !['order', 'place', 'now', 'it', 'them', 'all', 'checkout', 'pay', 'purchase'].includes(t)))
    return reply('I never place orders on my own. Use the "Add to cart" buttons on any recommendation, then review your cart and confirm at checkout.', prev);

  const isBath = /bath|toilet renov|washroom|restroom/.test(s) && /renovat|remodel|redo|material|build|construct|makeover|suggest/.test(s);
  const bhk = s.match(/(\d)\s*bhk/);
  const area = parseArea(s);
  const isProject = !isBath && (!!bhk || (/(house|home|villa|building|duplex|apartment|bungalow|veedu)/.test(s) && /(construct|build|material|estimate|plan|list|need)/.test(s) && (!!area || !/(cement|steel|tmt|sand|brick|tile|paint|pipe|wire)/.test(s))));

  if (isBath) return projectFlow(db, { intent: 'bathroom', projectType: 'bathroom renovation', areaSqft: area, budget: parseBudget(s), locationId: loc }, 'Happy to help with your bathroom renovation.');
  if (isProject) {
    const n = bhk ? Number(bhk[1]) : 0;
    const a = area ?? (n ? BHK_AREA[n] ?? 2600 : undefined);
    const type = n ? `${n}BHK house` : /villa/.test(s) ? 'villa' : /duplex/.test(s) ? 'duplex' : 'house';
    const intro = `Great, let us plan your ${type} in ${getLocation(loc).name}.` + (!area && n ? ` I have assumed about ${a} sq.ft for a ${n}BHK; tell me the exact area any time.` : '');
    return projectFlow(db, { intent: 'project', projectType: type, areaSqft: a, floors: parseFloors(s), stage: parseStage(s), budget: parseBudget(s), locationId: loc }, intro);
  }

  if (prev.intent === 'project' || prev.intent === 'bathroom') {
    const st: AssistantState = { ...prev, locationId: loc };
    let changed = false;
    const bare = prev.awaiting === 'area' ? s.match(/^\D*(\d{2,6})\D*$/) : null;
    const a2 = area ?? (bare ? Number(bare[1]) : undefined);
    if (a2) { st.areaSqft = a2; changed = true; }
    const fl = parseFloors(s) ?? (prev.awaiting === 'floors' && /^\d$/.test(s) ? Number(s) : undefined);
    if (fl) { st.floors = fl; changed = true; }
    if (prev.awaiting === 'stage' || (!prev.awaiting && /only|stage|switch|show/.test(s))) { const g = parseStage(s); if (g && (prev.awaiting === 'stage' || !parseBudget(s))) { st.stage = g; changed = true; } }
    const b = parseBudget(s);
    if (b && (prev.awaiting || /switch|change|make it|show/.test(s))) { st.budget = b; changed = true; }
    if (changed) {
      if (st.areaSqft && st.areaSqft > 100000) return reply('For projects above 1,00,000 sq.ft, please request a bulk quote so our team can review your bill of quantities.', { ...st, areaSqft: undefined, awaiting: 'area' });
      return projectFlow(db, st);
    }
    if (prev.awaiting && !searchCatalog(db, { q: s }, loc).total) return projectFlow(db, st, 'Sorry, I did not catch that.');
    if (prev.awaiting && parseQuery(s).terms.length === 0) return projectFlow(db, st, 'Sorry, I did not catch that.');
  }

  // Brand comparison
  if (/compar|\bvs\b|versus|difference|better/.test(s)) {
    const norm = s.replace(/ultra\s*tech/g, 'ultratech');
    const named = db.brands.filter(b => norm.includes(b.name.toLowerCase()) || (b.name.split(' ')[0].length > 2 && new RegExp(`\\b${b.name.toLowerCase().split(' ')[0].replace('.', '\\.')}\\b`).test(norm)));
    let rest = norm.replace(/compar\w*|versus|\bvs\b|difference|between|better|which|brands?/g, ' ');
    for (const b of named) rest = rest.replace(b.name.toLowerCase(), ' ').replace(b.name.toLowerCase().split(' ')[0], ' ');
    let items = searchCatalog(db, { q: rest, brands: named.length ? named.map(b => b.name) : undefined, pageSize: 50 }, loc).items;
    if (named.length >= 2) {
      const shared = items.find(i => named.every(b => items.some(j => j.product.brand === b.name && j.product.subcategoryId === i.product.subcategoryId)));
      if (shared) items = items.filter(i => i.product.subcategoryId === shared.product.subcategoryId);
      items = named.flatMap(b => items.filter(i => i.product.brand === b.name).slice(0, 2));
    } else if (items[0]) items = items.filter(i => i.product.subcategoryId === items[0].product.subcategoryId).slice(0, 4);
    if (items.length >= 2) {
      const cheap = [...items].sort((a, b) => a.offer.price - b.offer.price)[0];
      const top = [...items].sort((a, b) => b.product.rating - a.product.rating)[0];
      return reply(`Here is a side-by-side comparison from our catalogue. ${cheap.product.name} has the lowest price at ${inr(cheap.offer.price)}, and ${top.product.name} has the highest buyer rating (${top.product.rating}/5).`, idle, {
        comparison: items.map(l => ({ productId: l.product.id, offerId: l.offer.id })),
        recommendations: items.filter(l => l.available).map(l => rec(l, describe(db, l, items))),
        categories: [...new Set(items.map(l => l.product.categoryId))],
        disclaimers: items.some(l => ['cement', 'tmt-steel'].includes(l.product.categoryId)) ? [ENGINEER_NOTE] : [],
      });
    }
    return reply('I could not find at least two matching products to compare. Which material or brands should I look at?', idle, { suggestions: ['Compare UltraTech and Dalmia cement.', 'Compare TMT steel brands', 'Compare interior paint'] });
  }

  // Product / supplier search
  const q = parseQuery(s);
  if (!q.terms.length) return reply('Which material are you looking for? You can also describe your project, for example "1,200 sq.ft house".', idle, { suggestions: ASSISTANT_PROMPTS.slice(0, 4) });
  const found = searchCatalog(db, { q: s, availableOnly: true, pageSize: 30 }, loc);
  let items = found.items;
  if (!items.length) {
    const any = searchCatalog(db, { q: s }, loc).total;
    return reply(any ? `I found matching products, but none are in stock for delivery to ${getLocation(loc).name} right now. You can request a quote and suppliers will respond.` : 'I could not find that in our catalogue. Try another material name, or request a quote and our suppliers can source it.', idle, { suggestions: ['Cement under 420', 'TMT steel', 'M-sand'] });
  }
  const structural = items.some(l => l.product.categoryId === 'tmt-steel');
  if (structural && /residential|house|home/.test(s)) {
    const d = items.filter(l => /500d|550d/i.test(l.product.grade) && l.product.unit === 'kg');
    if (d.length) items = d;
  }
  const cats = [...new Set(items.map(l => l.product.categoryId))].slice(0, 3);
  const disclaimers = structural || cats.includes('cement') ? [ENGINEER_NOTE] : [];

  if (/supplier|dealer|seller|vendor|shop/.test(s) || q.sort === 'price_asc') {
    const unit = items[0].product.unit;
    const offers = items.filter(l => l.product.categoryId === items[0].product.categoryId).flatMap(l => liveOffers(db, l.product.id)
      .filter(x => serves(x.supplier, loc) && inStock(x.offer) && (!q.maxPrice || x.offer.price <= q.maxPrice)).map(x => ({ ...l, ...x })));
    offers.sort((a, b) => Number(b.product.unit === unit) - Number(a.product.unit === unit) || a.offer.price - b.offer.price);
    const top = offers.slice(0, 5);
    return reply(`Here are the lowest-priced offers that deliver to ${getLocation(loc).name}. Delivery charges depend on quantity and distance and are shown in your cart.`, idle, {
      recommendations: top.map((l, i) => rec(l, `${i === 0 ? 'Lowest listed price' : 'Competitively priced'} from ${l.supplier.name} (supplier rating ${l.supplier.rating}/5), dispatch in about ${l.supplier.delivery.dispatchDays} day(s).`)),
      categories: cats, disclaimers,
    });
  }
  const top = items.slice(0, 4);
  const lead = structural && /residential|house|home/.test(s)
    ? 'Fe 500D and Fe 550D are commonly used for homes because the "D" grades offer higher ductility. These are well-rated options in our catalogue; your engineer\'s drawings decide the final grade.'
    : `Here ${top.length === 1 ? 'is the best match' : `are ${top.length} good matches`} available for delivery to ${getLocation(loc).name}.`;
  return reply(lead, idle, {
    recommendations: top.map(l => rec(l, describe(db, l, top))), categories: cats, disclaimers,
    comparison: top.length > 1 ? top.map(l => ({ productId: l.product.id, offerId: l.offer.id })) : undefined,
  });
}
