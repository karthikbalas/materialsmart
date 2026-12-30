'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Award, BadgeCheck, ChevronLeft, ChevronRight, ClipboardList, GitCompareArrows, PackageX, ShoppingCart, Sparkles, Store, Truck, Zap } from 'lucide-react';
import { categoryHref, inStock, liveOffers, serves, toListing, type Listing } from '@shared/catalog';
import { deliveryQuote, unitPrice } from '@shared/pricing';
import { isDemo } from '@/lib/env';
import { useStore } from '@/state/store';
import { Badge, Button, ButtonLink, Card, Empty, Img, Loading, Notice, Page, Panel, QtyInput, Rating } from '@/components/ui';
import { LocationPicker } from '@/components/layout/header';
import { cx, date, inr, num } from '@/lib/format';
import { ProductGrid, StockLabel, WishButton } from './product-card';

function Gallery({ images, name }: { images: string[]; name: string }) {
  const [i, setI] = useState(0); const n = images.length || 1;
  const go = (d: number) => setI((i + d + n) % n);
  return <div>
    <div className="relative"><Img src={images[i]} alt={`${name}, image ${i + 1} of ${n}`} priority sizes="(max-width:1024px) 100vw, 50vw" className="aspect-[4/3] rounded-2xl" />
      {n > 1 && <><button aria-label="Previous image" onClick={() => go(-1)} className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-2 shadow hover:bg-white"><ChevronLeft size={18} /></button><button aria-label="Next image" onClick={() => go(1)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-2 shadow hover:bg-white"><ChevronRight size={18} /></button></>}</div>
    {n > 1 && <div className="mt-3 flex gap-3 overflow-x-auto p-0.5">{images.map((s, k) => <button key={k} aria-label={`Show image ${k + 1}`} aria-current={k === i} onClick={() => setI(k)} className={cx('shrink-0 rounded-xl ring-2 ring-offset-2', k === i ? 'ring-mc-yellow' : 'ring-transparent opacity-70 hover:opacity-100')}><Img src={s} alt="" sizes="96px" className="h-16 w-20 rounded-xl" /></button>)}</div>}
  </div>;
}

export function ProductDetail({ slug }: { slug: string }) {
  const { db, ready, locationId, addToCart, compare, toggleCompare, unitLabel, unitStep, openAi } = useStore();
  const router = useRouter(); const sp = useSearchParams();
  const [sel, setSel] = useState(sp.get('offer')); const [q, setQ] = useState<number | null>(null);
  const p = db.products.find(x => x.slug === slug && x.active);
  if (!p) return <Page>{ready ? <Card><Empty icon={PackageX} title="Product not found" text="This product may have been removed." action={<ButtonLink href="/products">Browse products</ButtonLink>} /></Card> : <Loading />}</Page>;

  const offers = liveOffers(db, p.id);
  const best = toListing(db, p, locationId);
  const cur = offers.find(o => o.offer.id === sel) ?? (best ? { offer: best.offer, supplier: best.supplier } : null);
  const cat = db.categories.find(c => c.id === p.categoryId), sub = db.categories.find(c => c.id === p.subcategoryId);
  const u = unitLabel(p.unit);
  const reviews = db.reviews.filter(r => r.productId === p.id);
  const similar = db.products.filter(x => x.active && x.id !== p.id && x.categoryId === p.categoryId).sort((a, b) => Number(b.subcategoryId === p.subcategoryId) - Number(a.subcategoryId === p.subcategoryId)).map(x => toListing(db, x, locationId)).filter((l): l is Listing => !!l).slice(0, 5);

  const qty = cur ? Math.max(cur.offer.minOrderQty, Math.min(q ?? cur.offer.minOrderQty, Math.max(cur.offer.stock, cur.offer.minOrderQty))) : 1;
  const price = cur ? unitPrice(cur.offer, qty) : 0;
  const ok = !!cur && inStock(cur.offer) && serves(cur.supplier, locationId);
  const dq = cur && deliveryQuote(cur.supplier, locationId, p.weightKg * qty, p.volumeM3 * qty, price * qty);
  const cmp = compare.includes(p.id);

  return <Page>
    <nav aria-label="Breadcrumb" className="mb-4 truncate text-xs text-mc-muted"><Link href="/" className="hover:underline">Home</Link>{cat && <> / <Link href={categoryHref(db, cat)} className="hover:underline">{cat.name}</Link></>}{sub && <> / <Link href={categoryHref(db, sub)} className="hover:underline">{sub.name}</Link></>} / {p.name}</nav>
    <Card className="grid gap-8 p-4 sm:p-6 lg:grid-cols-2 lg:p-8">
      <div className="relative min-w-0"><Gallery images={p.images} name={p.name} /><WishButton id={p.id} className="absolute right-3 top-3" /></div>
      <div className="min-w-0">
        <Link href={`/products?brand=${encodeURIComponent(p.brand)}`} className="text-xs font-bold uppercase tracking-wider text-mc-muted hover:underline">{p.brand}</Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">{p.name}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-3"><Badge tone="amber">{p.grade}</Badge><a href="#reviews"><Rating value={p.rating} count={p.reviewCount} /></a></div>
        {!cur ? <div className="mt-6"><Notice>No supplier currently offers this product.</Notice><ButtonLink href={`/quote?product=${p.id}`} className="mt-4">Request a quote</ButtonLink></div> : <>
          <div className="mt-5"><p className="text-3xl font-extrabold tracking-tight">{inr(price)}<span className="text-base font-medium text-mc-muted"> / {u}</span>{price < cur.offer.price && <s className="ml-3 text-base font-medium text-mc-muted">{inr(cur.offer.price)}</s>}</p><p className="mt-1 text-xs text-mc-muted">Excludes {p.gstRate}% GST and delivery{isDemo && ' · Sample price for demonstration'}</p></div>
          <div className="mt-3"><StockLabel offer={cur.offer} supplier={cur.supplier} detail /></div>
          {cur.offer.bulkTiers.length > 0 && <div className="mt-5"><h2 className="mb-2 text-sm font-bold">Bulk pricing</h2><div className="grid grid-cols-3 gap-2">{[{ minQty: cur.offer.minOrderQty, price: cur.offer.price }, ...[...cur.offer.bulkTiers].sort((a, b) => a.minQty - b.minQty)].map(t => <button key={t.minQty} disabled={t.minQty > cur.offer.stock} onClick={() => setQ(t.minQty)} className={cx('rounded-xl border p-2.5 text-left disabled:opacity-40', price === t.price ? 'border-mc-yellow bg-mc-yellowSoft' : 'border-mc-line hover:border-mc-ink')}><span className="block text-xs text-mc-muted">{num(t.minQty)}+ {u}</span><span className="text-sm font-bold">{inr(t.price)}</span>{t.price < cur.offer.price && <span className="ml-1 text-[11px] font-semibold text-mc-success">−{Math.round((1 - t.price / cur.offer.price) * 100)}%</span>}</button>)}</div></div>}
          <div className="mt-5 flex flex-wrap items-center gap-4"><QtyInput value={qty} onChange={setQ} min={cur.offer.minOrderQty} max={cur.offer.stock} step={unitStep(p.unit)} /><div className="text-sm"><p className="font-bold">Total {inr(Math.round(price * qty * 100) / 100)}</p><p className="text-xs text-mc-muted">Min. order {num(cur.offer.minOrderQty)} {u}</p></div></div>
          <div className="mt-5 grid grid-cols-2 gap-3"><Button size="lg" disabled={!ok} onClick={() => addToCart(cur.offer.id, qty)}><ShoppingCart size={18} />Add to Cart</Button><Button size="lg" variant="dark" disabled={!ok} onClick={() => router.push(`/checkout?buy=${encodeURIComponent(cur.offer.id)}&qty=${qty}`)}><Zap size={18} />Buy Now</Button></div>
          <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant={cmp ? 'dark' : 'outline'} aria-pressed={cmp} onClick={() => toggleCompare(p.id)}><GitCompareArrows size={14} />{cmp ? 'Added to compare' : 'Compare'}</Button><ButtonLink size="sm" variant="outline" href={`/quote?product=${p.id}&qty=${qty}`}><ClipboardList size={14} />Bulk quote</ButtonLink><Button size="sm" variant="outline" onClick={() => openAi(`Compare ${sub?.name ?? cat?.name ?? p.name} brands`)}><Sparkles size={14} />Ask AI</Button></div>
          <div className="mt-6 divide-y divide-black/[.07] rounded-2xl border border-black/[.08] text-sm">
            <div className="flex gap-3 p-4"><Truck size={20} className="shrink-0" /><div><div className="flex flex-wrap items-center gap-1">Deliver to <LocationPicker className="font-semibold underline" /></div>{dq && (serves(cur.supplier, locationId) ? <p className="mt-1 text-mc-muted">Estimated in <b className="text-mc-ink">{dq.days} day{dq.days > 1 ? 's' : ''}</b> by {dq.vehicle} · {dq.charge ? `${inr(dq.charge)} delivery` : 'Free delivery'}</p> : <p className="mt-1 text-mc-danger">This supplier doesn&apos;t deliver here.</p>)}</div></div>
            <div className="flex gap-3 p-4">{cur.supplier.owned ? <BadgeCheck size={20} className="shrink-0 text-mc-amberText" /> : <Store size={20} className="shrink-0" />}<div><p>Sold by <Link href={`/products?supplier=${cur.supplier.id}`} className="font-semibold hover:underline">{cur.supplier.name}</Link></p><p className="mt-1 flex flex-wrap items-center gap-2 text-mc-muted"><Badge tone="green">{cur.supplier.owned ? 'Fulfilled by MaterialsCart' : 'Verified supplier'}</Badge><Rating value={cur.supplier.rating} />{cur.supplier.address}, {cur.supplier.city}</p></div></div>
          </div></>}
      </div>
    </Card>

    <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="min-w-0 space-y-6">
        <Panel title="Description"><p className="text-sm leading-7 text-neutral-700">{p.description}</p></Panel>
        <Panel title="Technical specifications" flush><table className="table"><tbody>{[['Brand', p.brand], ['Quality grade', p.grade], ['Sold per', db.units.find(x => x.code === p.unit)?.label ?? p.unit], ...Object.entries(p.specs), ['Approx. weight per unit', `${num(p.weightKg)} kg`]].map(([k, v]) => <tr key={k}><th scope="row" className="w-2/5 !whitespace-normal !px-5 !text-[13px]">{k}</th><td className="!px-5">{v}</td></tr>)}</tbody></table></Panel>
        <Panel title="Customer reviews"><div id="reviews" className="scroll-mt-40" />{reviews.length ? <ul className="space-y-5">{reviews.map(r => <li key={r.id}><div className="flex items-center gap-3 text-sm"><b>{r.author}</b><Rating value={r.rating} /><span className="text-xs text-mc-muted">{date(r.createdAt)}</span></div><p className="mt-1.5 text-sm text-neutral-700">{r.text}</p></li>)}</ul> : <p className="text-sm text-mc-muted">No written reviews yet. Customers can review this product from their orders after delivery.</p>}</Panel>
      </div>
      <div className="min-w-0 space-y-6">
        <div id="offers" className="scroll-mt-40"><Panel title={`Supplier offers (${offers.length})`} flush>{offers.length ? <ul className="divide-y divide-black/[.06]">{offers.map(o => <li key={o.offer.id} className={cx('flex items-center justify-between gap-3 px-5 py-4', o.offer.id === cur?.offer.id && 'bg-mc-yellowSoft/60')}><div className="min-w-0"><p className="text-sm font-semibold">{o.supplier.name}</p><p className="my-0.5 text-sm font-bold">{inr(o.offer.price)} <span className="text-xs font-normal text-mc-muted">/ {u}</span></p><StockLabel offer={o.offer} supplier={o.supplier} /></div><Button size="sm" variant={o.offer.id === cur?.offer.id ? 'dark' : 'outline'} onClick={() => { setSel(o.offer.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{o.offer.id === cur?.offer.id ? 'Selected' : 'Select'}</Button></li>)}</ul> : <p className="p-5 text-sm text-mc-muted">No active offers.</p>}</Panel></div>
        <Panel title="Certifications">{p.certifications.length ? <ul className="space-y-3 text-sm">{p.certifications.map(c => <li key={c} className="flex items-center gap-3"><Award size={18} className="text-mc-amberText" />{c}</li>)}</ul> : <p className="text-sm text-mc-muted">Ask the supplier for certification documents.</p>}</Panel>
      </div>
    </div>
    {similar.length > 0 && <section className="mt-10"><h2 className="mb-5 text-2xl font-extrabold tracking-tight">Similar products</h2><ProductGrid items={similar} /></section>}
  </Page>;
}
