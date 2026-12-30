'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState, type ReactNode } from 'react';
import { PackageSearch, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { categoryHref, searchCatalog, type SortKey } from '@shared/catalog';
import { useStore } from '@/state/store';
import { Button, ButtonLink, Card, Empty, ErrorState, Modal, Page, Pagination } from '@/components/ui';
import { LocationPicker } from '@/components/layout/header';
import { cx, inr } from '@/lib/format';
import { ProductGrid } from './product-card';

const SORTS: [SortKey, string][] = [['relevance', 'Relevance'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low'], ['rating', 'Customer rating'], ['newest', 'Newest first']];
const list = (v: string | null) => (v ? v.split('|').filter(Boolean) : []);
const numOr = (v: string | null) => (v && !isNaN(Number(v)) ? Number(v) : undefined);

const Group = ({ title, children }: { title: string; children: ReactNode }) => <fieldset className="border-b border-black/[.07] py-4 last:border-0"><legend className="float-left mb-3 w-full text-sm font-bold">{title}</legend><div className="clear-both">{children}</div></fieldset>;
const CheckRow = ({ checked, onChange, children, count }: { checked: boolean; onChange: () => void; children: ReactNode; count?: number }) =>
  <label className="flex cursor-pointer items-center gap-2.5 py-1 text-sm"><input type="checkbox" checked={checked} onChange={onChange} className="h-4 w-4 accent-[#171717]" /><span className="flex-1">{children}</span>{count !== undefined && <span className="text-xs text-mc-muted">{count}</span>}</label>;

function PriceFilter({ min, max, onApply }: { min?: number; max?: number; onApply: (a: string, b: string) => void }) {
  const [a, setA] = useState(min?.toString() ?? ''); const [b, setB] = useState(max?.toString() ?? '');
  const bad = a !== '' && b !== '' && Number(a) > Number(b);
  return <form onSubmit={e => { e.preventDefault(); if (!bad) onApply(a, b); }}>
    <div className="flex items-center gap-2"><input type="number" min={0} aria-label="Minimum price" placeholder="Min ₹" value={a} onChange={e => setA(e.target.value)} className="input min-w-0" /><span>–</span><input type="number" min={0} aria-label="Maximum price" placeholder="Max ₹" value={b} onChange={e => setB(e.target.value)} className="input min-w-0" /></div>
    {bad && <p role="alert" className="mt-1 text-xs text-mc-danger">Minimum exceeds maximum.</p>}
    <Button type="submit" size="sm" variant="outline" className="mt-2 w-full" disabled={bad}>Apply price</Button>
  </form>;
}

export function Catalog() {
  const { db, locationId, openAi, loadError, refresh } = useStore();
  const sp = useSearchParams(); const router = useRouter(); const path = usePathname();
  const [drawer, setDrawer] = useState(false);
  const f = useMemo(() => ({
    q: sp.get('q') ?? '', category: sp.get('category') ?? '', group: sp.get('group') ?? '', sub: sp.get('sub') ?? '',
    brands: list(sp.get('brand')), suppliers: list(sp.get('supplier')), minPrice: numOr(sp.get('min')), maxPrice: numOr(sp.get('max')),
    minRating: numOr(sp.get('rating')), availableOnly: sp.get('stock') === '1', sort: (sp.get('sort') as SortKey) || 'relevance', page: numOr(sp.get('page')) ?? 1, pageSize: 12,
  }), [sp]);
  const r = useMemo(() => searchCatalog(db, f, locationId), [db, f, locationId]);

  const set = (patch: Record<string, string | string[] | undefined>) => {
    const n = new URLSearchParams(sp.toString()); n.delete('page');
    for (const [k, v] of Object.entries(patch)) { const s = Array.isArray(v) ? v.join('|') : v; if (s) n.set(k, s); else n.delete(k); }
    router.replace(`${path}${n.size ? `?${n}` : ''}`, { scroll: false });
  };
  const toggle = (k: string, arr: string[], v: string) => set({ [k]: arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v] });
  const clear = () => set({ brand: '', supplier: '', min: '', max: '', rating: '', stock: '', sub: '' });

  const top = db.categories.filter(c => !c.parentId && c.active).sort((a, b) => a.order - b.order);
  const cat = top.find(c => c.slug === f.category);
  const subs = cat ? db.categories.filter(c => c.parentId === cat.id && c.active).sort((a, b) => a.order - b.order) : [];
  const sub = subs.find(s => s.slug === f.sub);
  const title = f.q ? `Results for “${f.q}”` : sub?.name ?? cat?.name ?? (f.group || 'All products');

  const chips: [string, () => void][] = [
    ...f.brands.map(b => [b, () => toggle('brand', f.brands, b)] as [string, () => void]),
    ...f.suppliers.map(s => [db.suppliers.find(x => x.id === s)?.name ?? s, () => toggle('supplier', f.suppliers, s)] as [string, () => void]),
    ...(f.minPrice !== undefined || f.maxPrice !== undefined ? [[`${inr(f.minPrice ?? 0)} – ${f.maxPrice !== undefined ? inr(f.maxPrice) : 'any'}`, () => set({ min: '', max: '' })] as [string, () => void]] : []),
    ...(f.minRating ? [[`${f.minRating}★ & above`, () => set({ rating: '' })] as [string, () => void]] : []),
    ...(f.availableOnly ? [['Available now', () => set({ stock: '' })] as [string, () => void]] : []),
  ];
  const interpreted = [r.parsed.maxPrice && `under ${inr(r.parsed.maxPrice)}`, r.parsed.minPrice && `above ${inr(r.parsed.minPrice)}`, r.parsed.sort && f.sort === 'relevance' && SORTS.find(s => s[0] === r.parsed.sort)?.[1].toLowerCase()].filter(Boolean);

  const filters = <div>
    <Group title="Availability"><div className="mb-2 text-sm"><LocationPicker className="font-medium underline" /></div><CheckRow checked={f.availableOnly} onChange={() => set({ stock: f.availableOnly ? '' : '1' })}>In stock & delivers here</CheckRow></Group>
    <Group title="Category"><ul className="space-y-0.5 text-sm">{(cat || f.group) && <li><Link href="/products" className="block py-1 text-mc-muted hover:text-mc-ink">← All categories</Link></li>}
      {(cat ? [cat] : top.filter(c => !f.group || c.group === f.group)).map(c => <li key={c.id}><Link href={categoryHref(db, c)} className={cx('block py-1 hover:underline', cat && 'font-bold')}>{c.name}</Link>
        {cat && <ul className="ml-1 border-l border-mc-line pl-3">{subs.map(s => <li key={s.id}><Link href={categoryHref(db, s)} aria-current={s.id === sub?.id ? 'page' : undefined} className={cx('block py-1 hover:text-mc-ink', s.id === sub?.id ? 'font-bold' : 'text-mc-muted')}>{s.name}</Link></li>)}</ul>}</li>)}</ul></Group>
    <Group title="Price range"><PriceFilter key={`${f.minPrice}-${f.maxPrice}`} min={f.minPrice} max={f.maxPrice} onApply={(a, b) => set({ min: a, max: b })} /></Group>
    {r.brands.length > 0 && <Group title="Brand"><div className="max-h-56 overflow-y-auto pr-1">{r.brands.map(b => <CheckRow key={b.name} checked={f.brands.includes(b.name)} onChange={() => toggle('brand', f.brands, b.name)} count={b.count}>{b.name}</CheckRow>)}</div></Group>}
    {r.suppliers.length > 0 && <Group title="Supplier">{r.suppliers.map(s => <CheckRow key={s.id} checked={f.suppliers.includes(s.id)} onChange={() => toggle('supplier', f.suppliers, s.id)} count={s.count}>{s.name}</CheckRow>)}</Group>}
    <Group title="Customer rating">{[4.5, 4].map(n => <CheckRow key={n} checked={f.minRating === n} onChange={() => set({ rating: f.minRating === n ? '' : String(n) })}>{n}★ & above</CheckRow>)}</Group>
  </div>;

  if (loadError && !db.products.length) return <Page><ErrorState message={loadError} retry={refresh} /></Page>;
  return <Page>
    <nav aria-label="Breadcrumb" className="mb-3 text-xs text-mc-muted"><Link href="/" className="hover:underline">Home</Link> / <Link href="/products" className="hover:underline">Products</Link>{cat && <> / <Link href={categoryHref(db, cat)} className="hover:underline">{cat.name}</Link></>}{sub && <> / {sub.name}</>}</nav>
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1><p className="mt-1 text-sm text-mc-muted" aria-live="polite">{r.total} product{r.total === 1 ? '' : 's'}{interpreted.length > 0 && <> · <Sparkles size={13} className="inline text-mc-amberText" /> Showing {interpreted.join(', ')}</>}</p></div>
      <div className="flex w-full gap-2 sm:w-auto"><Button variant="outline" className="lg:hidden" onClick={() => setDrawer(true)}><SlidersHorizontal size={16} />Filters{chips.length ? ` (${chips.length})` : ''}</Button>
        <select aria-label="Sort products" value={f.sort} onChange={e => set({ sort: e.target.value === 'relevance' ? '' : e.target.value })} className="input sm:w-52">{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
    </div>
    {subs.length > 0 && <div className="scrollbar-hide mb-5 flex gap-2 overflow-x-auto">{[{ id: '', name: 'All', slug: '' }, ...subs].map(s => <button key={s.id} onClick={() => set({ sub: s.slug })} aria-pressed={f.sub === s.slug} className={cx('whitespace-nowrap rounded-full border px-4 py-1.5 text-sm font-medium', f.sub === s.slug ? 'border-mc-ink bg-mc-ink text-white' : 'border-mc-line bg-white hover:border-mc-ink')}>{s.name}</button>)}</div>}
    {chips.length > 0 && <div className="mb-5 flex flex-wrap items-center gap-2">{chips.map(([l, fn]) => <button key={l} onClick={fn} aria-label={`Remove filter ${l}`} className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold ring-1 ring-mc-line hover:ring-mc-ink">{l}<X size={13} /></button>)}<button onClick={clear} className="text-xs font-semibold underline">Clear all</button></div>}
    <div className="grid items-start gap-6 lg:grid-cols-[250px_1fr]">
      <Card className="hidden px-5 py-1 lg:block"><aside aria-label="Filters">{filters}</aside></Card>
      <div className="min-w-0">
        {r.items.length ? <><ProductGrid items={r.items} cols="lg:grid-cols-3 xl:grid-cols-4" /><Pagination page={r.page} pages={r.pages} onChange={p => { set({ page: String(p) }); window.scrollTo({ top: 0 }); }} /></>
          : <Card><Empty icon={PackageSearch} title="No products match your search" text="Try removing a filter, ask our assistant, or request a quote and suppliers will source it for you." action={<div className="flex flex-wrap justify-center gap-2">{chips.length || f.sub ? <Button onClick={clear}>Clear filters</Button> : <ButtonLink href="/products">View all products</ButtonLink>}{f.q && <Button variant="outline" onClick={() => openAi(f.q)}><Sparkles size={15} />Ask AI</Button>}<ButtonLink href="/quote" variant="outline">Request a quote</ButtonLink></div>} /></Card>}
      </div>
    </div>
    <Modal open={drawer} onClose={() => setDrawer(false)} title="Filters"><div onClick={e => { if ((e.target as HTMLElement).closest('a')) setDrawer(false); }}>{filters}</div><Button className="sticky bottom-0 mt-3 w-full" onClick={() => setDrawer(false)}>Show {r.total} results</Button></Modal>
  </Page>;
}
