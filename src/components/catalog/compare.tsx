'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { GitCompareArrows, X } from 'lucide-react';
import { toListing, type Listing } from '@shared/catalog';
import { deliveryQuote } from '@shared/pricing';
import { useStore } from '@/state/store';
import { Button, ButtonLink, Card, Empty, Img, Loading, Page, PageHeader, Rating } from '@/components/ui';
import { inr, num } from '@/lib/format';
import { StockLabel } from './product-card';

function useCompared() {
  const { db, compare, locationId } = useStore();
  return compare.flatMap(id => { const p = db.products.find(x => x.id === id); const l = p && toListing(db, p, locationId); return l ? [l] : []; });
}

export function CompareTray() {
  const items = useCompared(); const { setCompare, toggleCompare } = useStore(); const path = usePathname();
  if (!items.length || ['/compare', '/cart', '/checkout', '/assistant', '/login'].includes(path) || path.startsWith('/professionals')) return null;
  return <div className="rise fixed inset-x-3 bottom-20 z-20 mx-auto flex max-w-xl items-center gap-3 rounded-2xl bg-mc-ink p-2.5 pl-4 text-white shadow-2xl md:bottom-5">
    <div className="flex -space-x-2">{items.map(l => <button key={l.product.id} onClick={() => toggleCompare(l.product.id)} title={`Remove ${l.product.name}`} aria-label={`Remove ${l.product.name} from comparison`} className="group relative"><Img src={l.product.images[0]} alt="" sizes="40px" className="h-10 w-10 rounded-lg ring-2 ring-mc-ink" /><X size={14} className="absolute inset-0 m-auto hidden text-white group-hover:block" /></button>)}</div>
    <p className="flex-1 text-sm font-semibold">{items.length}/4 selected</p>
    <button onClick={() => setCompare([])} className="text-xs text-neutral-300 hover:text-white">Clear</button>
    <ButtonLink href="/compare" size="sm">Compare</ButtonLink>
  </div>;
}

export function ComparePage() {
  const { ready, toggleCompare, setCompare, addToCart, unitLabel, locationId, db } = useStore();
  const items = useCompared(); const [diff, setDiff] = useState(false);
  if (!ready) return <Page><Loading /></Page>;
  if (!items.length) return <Page><PageHeader title="Compare products" /><Card><Empty icon={GitCompareArrows} title="Nothing to compare yet" text="Select Compare on up to four products to see them side by side." action={<ButtonLink href="/products">Browse products</ButtonLink>} /></Card></Page>;
  const specs = [...new Set(items.flatMap(l => Object.keys(l.product.specs)))];
  const sameUnit = items.every(l => l.product.unit === items[0].product.unit);
  const low = Math.min(...items.map(l => l.offer.price));
  const rows: [string, (l: Listing) => ReactNode, (l: Listing) => string][] = [
    ['Price', l => <span className="text-base font-extrabold">{inr(l.offer.price)}<span className="text-xs font-medium text-mc-muted"> / {unitLabel(l.product.unit)}</span>{sameUnit && items.length > 1 && l.offer.price === low && <span className="ml-2 rounded bg-green-100 px-1.5 py-0.5 text-[10px] text-green-800">Lowest</span>}</span>, l => String(l.offer.price)],
    ...([['Brand', l => l.product.brand], ['Category', l => db.categories.find(c => c.id === l.product.subcategoryId)?.name ?? l.category?.name ?? '—'], ['Grade', l => l.product.grade]] as [string, (l: Listing) => string][]).map(([n, g]) => [n, g, g] as [string, (l: Listing) => ReactNode, (l: Listing) => string]),
    ['Rating', l => <Rating value={l.product.rating} count={l.product.reviewCount} />, l => String(l.product.rating)],
    ['Supplier', l => l.supplier.name, l => l.supplier.name],
    ['Availability', l => <StockLabel offer={l.offer} supplier={l.supplier} detail />, l => String(l.offer.stock)],
    ...([['Minimum order', l => `${num(l.offer.minOrderQty)} ${unitLabel(l.product.unit)}`],
      ['Best bulk price', l => { const t = [...l.offer.bulkTiers].sort((a, b) => a.price - b.price)[0]; return t ? `${inr(t.price)} at ${num(t.minQty)}+` : '—'; }],
      ['Delivery', l => `${deliveryQuote(l.supplier, locationId, 0, 0, 0).days} day(s)`], ['GST', l => `${l.product.gstRate}%`],
      ...specs.map(s => [s, (l: Listing) => l.product.specs[s] ?? '—']), ['Certifications', l => l.product.certifications.join(', ') || '—']] as [string, (l: Listing) => string][]).map(([n, g]) => [n, g, g] as [string, (l: Listing) => ReactNode, (l: Listing) => string]),
  ];
  const shown = diff && items.length > 1 ? rows.filter(r => new Set(items.map(r[2])).size > 1) : rows;
  return <Page>
    <PageHeader title="Compare products" sub={sameUnit ? undefined : 'These products are sold in different units, so prices are not directly comparable.'} action={<><label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={diff} onChange={e => setDiff(e.target.checked)} className="h-4 w-4 accent-[#171717]" />Only differences</label><Button variant="outline" size="sm" onClick={() => setCompare([])}>Clear all</Button></>} />
    <Card className="overflow-x-auto"><table className="table min-w-[640px] table-fixed"><thead><tr><th className="w-40"><span className="sr-only">Attribute</span></th>{items.map(l => <th key={l.product.id} className="whitespace-normal align-top !text-mc-ink"><div className="relative"><Img src={l.product.images[0]} alt={l.product.name} className="h-36 rounded-xl" /><button aria-label={`Remove ${l.product.name}`} onClick={() => toggleCompare(l.product.id)} className="absolute right-2 top-2 rounded-full bg-white p-1.5 shadow"><X size={14} /></button></div><Link href={`/product/${l.product.slug}`} className="my-3 block whitespace-normal text-sm font-bold hover:underline">{l.product.name}</Link><Button size="sm" disabled={!l.available} onClick={() => addToCart(l.offer.id)}>Add to Cart</Button></th>)}
      {items.length < 4 && <th className="w-40 align-middle"><Link href={items[0].category ? `/products?category=${items[0].category.slug}` : '/products'} className="flex h-32 items-center justify-center rounded-xl border-2 border-dashed border-mc-line text-sm hover:border-mc-ink">+ Add product</Link></th>}</tr></thead>
      <tbody>{shown.map(([n, cell]) => <tr key={n}><th scope="row" className="!whitespace-normal !bg-white align-top">{n}</th>{items.map(l => <td key={l.product.id}>{cell(l)}</td>)}{items.length < 4 && <td />}</tr>)}</tbody></table></Card>
  </Page>;
}
