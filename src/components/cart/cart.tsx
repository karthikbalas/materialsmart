'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { BadgeCheck, Bookmark, ClipboardList, ShoppingCart, Store, Tag, Trash2, Truck, X } from 'lucide-react';
import { getLocation } from '@shared/config';
import { priceCart, type PricedLine, type SupplierGroup } from '@shared/pricing';
import { useStore } from '@/state/store';
import { Button, ButtonLink, Card, Empty, IconButton, Img, Loading, Modal, Notice, Page, PageHeader, QtyInput } from '@/components/ui';
import { Totals } from '@/components/orders/shared';
import { LocationPicker } from '@/components/layout/header';
import { inr, num } from '@/lib/format';

export function usePricedCart() {
  const { db, cart, locationId } = useStore();
  return useMemo(() => priceCart(db, cart.items, { locationId, couponCode: cart.couponCode }), [db, cart, locationId]);
}

function GroupHead({ g }: { g: SupplierGroup }) {
  return <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[.06] bg-neutral-50 px-4 py-3">
    <p className="flex items-center gap-2 text-sm font-bold">{g.supplier.owned ? <BadgeCheck size={16} className="text-mc-amberText" /> : <Store size={16} />}<Link href={`/products?supplier=${g.supplier.id}`} className="hover:underline">{g.supplier.name}</Link></p>
    {g.serviceable ? <p className="flex items-center gap-1.5 text-xs text-mc-muted"><Truck size={14} />{g.delivery.trips > 1 ? `${g.delivery.trips} × ` : ''}{g.delivery.vehicle} · {g.delivery.days} day{g.delivery.days > 1 ? 's' : ''} · {g.delivery.charge ? inr(g.delivery.charge) : 'Free'}</p> : <p className="text-xs font-semibold text-mc-danger">Doesn&apos;t deliver to your location</p>}
  </div>;
}

function Line({ l, compact }: { l: PricedLine; compact?: boolean }) {
  const { setQty, removeItem, saveForLater, unitLabel, unitStep } = useStore();
  const u = unitLabel(l.product.unit);
  const next = [...l.offer.bulkTiers].sort((a, b) => a.minQty - b.minQty).find(t => t.minQty > l.qty && t.minQty <= l.offer.stock);
  return <li className="flex gap-3 p-4">
    <Link href={`/product/${l.product.slug}?offer=${l.offer.id}`} className="shrink-0"><Img src={l.product.images[0]} alt={l.product.name} sizes="96px" className={compact ? 'h-16 w-16 rounded-xl' : 'h-20 w-20 rounded-xl sm:h-24 sm:w-24'} /></Link>
    <div className="min-w-0 flex-1">
      <div className="flex justify-between gap-2"><Link href={`/product/${l.product.slug}?offer=${l.offer.id}`} className="text-sm font-semibold hover:underline">{l.product.name}</Link><p className="text-sm font-bold">{inr(l.total)}</p></div>
      <p className="text-xs text-mc-muted">{inr(l.unitPrice)} / {u}{l.unitPrice < l.offer.price && <span className="ml-1.5 font-semibold text-mc-success">Bulk price applied</span>}</p>
      {l.issue && <p className="mt-1 text-xs font-semibold text-mc-danger">{l.issue}</p>}
      {!compact && next && <button onClick={() => setQty(l.offer.id, next.minQty)} className="mt-1 text-left text-xs font-medium text-mc-amberText hover:underline">Buy {num(next.minQty)}+ at {inr(next.price)} / {u}</button>}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <QtyInput small value={l.qty} min={l.offer.minOrderQty} max={l.offer.stock} step={unitStep(l.product.unit)} onChange={n => setQty(l.offer.id, n)} />
        {!compact && <button onClick={() => saveForLater(l.offer.id)} className="flex items-center gap-1 text-xs font-medium text-mc-muted hover:text-mc-ink"><Bookmark size={14} />Save for later</button>}
        <button onClick={() => removeItem(l.offer.id)} aria-label={`Remove ${l.product.name}`} className="flex items-center gap-1 text-xs font-medium text-mc-muted hover:text-mc-danger"><Trash2 size={14} />Remove</button>
      </div>
    </div>
  </li>;
}

const EmptyCart = () => <Empty icon={ShoppingCart} title="Your cart is empty" text="Add materials to your cart, or ask our assistant to prepare a list." action={<div className="flex flex-wrap justify-center gap-2"><ButtonLink href="/products">Start shopping</ButtonLink><ButtonLink href="/assistant" variant="outline">Ask AI assistant</ButtonLink></div>} />;

export function CartDrawer() {
  const { cartOpen, setCartOpen, cartCount } = useStore();
  const p = usePricedCart();
  const close = () => setCartOpen(false);
  return <Modal open={cartOpen} onClose={close} side="right" title="Your cart" bare>
    <div className="flex items-center justify-between border-b border-black/[.07] px-5 py-4"><p className="text-lg font-bold">Your cart <span className="text-sm font-medium text-mc-muted">({cartCount})</span></p><IconButton label="Close cart" onClick={close}><X size={20} /></IconButton></div>
    <div className="flex-1 overflow-y-auto" onClick={e => { if ((e.target as HTMLElement).closest('a')) close(); }}>
      {!p.groups.length ? <EmptyCart /> : p.groups.map(g => <section key={g.supplier.id}><GroupHead g={g} /><ul className="divide-y divide-black/[.06]">{g.lines.map(l => <Line key={l.offer.id} l={l} compact />)}</ul></section>)}
    </div>
    {p.groups.length > 0 && <div className="border-t border-black/[.07] p-5" onClick={e => { if ((e.target as HTMLElement).closest('a')) close(); }}>
      <div className="flex justify-between font-bold"><span>Subtotal</span><span>{inr(p.subtotal)}</span></div>
      <p className="mb-4 mt-1 text-xs text-mc-muted">Estimated total with GST and delivery: {inr(p.total)}</p>
      <div className="grid grid-cols-2 gap-2"><ButtonLink href="/cart" variant="outline">View cart</ButtonLink>{p.blocked ? <Button disabled>Checkout</Button> : <ButtonLink href="/checkout">Checkout</ButtonLink>}</div>
    </div>}
  </Modal>;
}

function CouponBox({ error, discount }: { error: string | null; discount: number }) {
  const { db, cart, locationId, setCoupon, toast } = useStore();
  const [code, setCode] = useState(''); const [err, setErr] = useState('');
  const apply = (c: string) => {
    const v = c.trim().toUpperCase(); if (!v) return setErr('Enter a coupon code.');
    const r = priceCart(db, cart.items, { locationId, couponCode: v });
    if (r.couponError) return setErr(r.couponError);
    setCoupon(v); setCode(''); setErr(''); toast(`Coupon ${v} applied`);
  };
  if (cart.couponCode) return <div><div className="flex items-center justify-between rounded-xl bg-green-50 px-3 py-2.5 text-sm"><span className="flex items-center gap-2 font-semibold"><Tag size={15} />{cart.couponCode}{discount > 0 && <span className="text-mc-success">−{inr(discount)}</span>}</span><button onClick={() => setCoupon(null)} className="text-xs font-semibold underline">Remove</button></div>{error && <p role="alert" className="mt-2 text-xs text-mc-danger">{error}</p>}</div>;
  return <div>
    <form className="flex gap-2" onSubmit={e => { e.preventDefault(); apply(code); }}><input aria-label="Coupon code" placeholder="Coupon code" value={code} onChange={e => { setCode(e.target.value); setErr(''); }} className="input uppercase placeholder:normal-case" /><Button type="submit" variant="dark">Apply</Button></form>
    {err && <p role="alert" className="mt-2 text-xs text-mc-danger">{err}</p>}
    <ul className="mt-3 space-y-1.5">{db.coupons.filter(c => c.active).slice(0, 4).map(c => <li key={c.id}><button onClick={() => apply(c.code)} className="w-full rounded-lg border border-dashed border-mc-line px-3 py-2 text-left text-xs hover:border-mc-ink"><b>{c.code}</b> <span className="text-mc-muted">· {c.description}</span></button></li>)}</ul>
  </div>;
}

export function CartPage() {
  const { db, cart, ready, locationId, moveToCart, removeSaved, unitLabel } = useStore();
  const p = usePricedCart();
  if (!ready) return <Page><Loading /></Page>;
  const saved = cart.saved.flatMap(s => { const o = db.offers.find(x => x.id === s.offerId); const pr = o && db.products.find(x => x.id === o.productId); return o && pr ? [{ s, o, pr }] : []; });
  return <Page>
    <PageHeader title="Shopping cart" sub={<span className="flex items-center gap-1.5">Delivering to <LocationPicker className="font-semibold text-mc-ink underline" /></span>} />
    {!p.groups.length ? <Card><EmptyCart /></Card> : <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-5">
        {p.groups.length > 1 && <Notice tone="grey">Your items come from {p.groups.length} suppliers. Each supplier ships and invoices separately.</Notice>}
        {p.groups.map(g => <Card key={g.supplier.id} className="overflow-hidden"><GroupHead g={g} /><ul className="divide-y divide-black/[.06]">{g.lines.map(l => <Line key={l.offer.id} l={l} />)}</ul>
          <div className="flex flex-wrap justify-between gap-2 border-t border-black/[.06] px-4 py-3 text-xs text-mc-muted"><span>{num(Math.round(g.delivery.weightKg))} kg · {num(g.delivery.volumeM3)} m³{g.supplier.delivery.freeAbove && g.delivery.charge > 0 ? ` · Free delivery above ${inr(g.supplier.delivery.freeAbove)}` : ''}</span><span>Supplier total <b className="text-sm text-mc-ink">{inr(g.total)}</b></span></div></Card>)}
      </div>
      <Card className="space-y-5 p-5 lg:sticky lg:top-36">
        <h2 className="text-lg font-bold">Order summary</h2>
        <CouponBox error={p.couponError} discount={p.discount} />
        <Totals subtotal={p.subtotal} discount={p.discount} tax={p.tax} delivery={p.deliveryCharge} total={p.total} />
        {p.blocked && <Notice tone="red">Fix the highlighted items for {getLocation(locationId).name} before checkout.</Notice>}
        <div className="grid gap-2">{p.blocked || p.couponError ? <Button size="lg" disabled>Proceed to checkout</Button> : <ButtonLink href="/checkout" size="lg">Proceed to checkout</ButtonLink>}
          <ButtonLink href="/quote?from=cart" variant="outline"><ClipboardList size={16} />Request bulk quotation</ButtonLink></div>
      </Card>
    </div>}
    {saved.length > 0 && <Card className="mt-8 overflow-hidden"><h2 className="border-b border-black/[.06] px-5 py-4 font-bold">Saved for later ({saved.length})</h2><ul className="divide-y divide-black/[.06]">{saved.map(({ s, o, pr }) => <li key={o.id} className="flex flex-wrap items-center gap-3 p-4"><Img src={pr.images[0]} alt="" sizes="64px" className="h-14 w-14 rounded-lg" /><div className="min-w-40 flex-1"><Link href={`/product/${pr.slug}`} className="text-sm font-semibold hover:underline">{pr.name}</Link><p className="text-xs text-mc-muted">{num(s.qty)} {unitLabel(pr.unit)} · {db.suppliers.find(x => x.id === o.supplierId)?.name}</p></div><Button size="sm" variant="outline" onClick={() => moveToCart(o.id)}>Move to cart</Button><IconButton label={`Remove ${pr.name}`} onClick={() => removeSaved(o.id)}><Trash2 size={16} /></IconButton></li>)}</ul></Card>}
  </Page>;
}
