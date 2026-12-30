'use client';
import Link from 'next/link';
import { BadgeCheck, GitCompareArrows, Heart, ShoppingCart, Store } from 'lucide-react';
import { serves, type Listing } from '@shared/catalog';
import { getLocation } from '@shared/config';
import type { Offer, Supplier } from '@shared/types';
import { useStore } from '@/state/store';
import { Button, Img, Rating } from '@/components/ui';
import { cx, inr, num } from '@/lib/format';

export function StockLabel({ offer, supplier, detail }: { offer: Offer; supplier: Supplier; detail?: boolean }) {
  const { locationId, unitLabel, db } = useStore();
  const unit = unitLabel(db.products.find(p => p.id === offer.productId)?.unit ?? '');
  const [tone, text] = !serves(supplier, locationId) ? ['bg-neutral-400', `Not delivered to ${getLocation(locationId).name}`]
    : offer.stock < Math.max(1, offer.minOrderQty) ? ['bg-mc-danger', 'Out of stock']
    : offer.stock <= offer.lowStockThreshold ? ['bg-amber-500', `Only ${num(offer.stock)} ${unit} left`]
    : ['bg-green-600', detail ? `In stock · ${num(offer.stock)} ${unit}` : 'In stock'];
  return <span className="inline-flex items-center gap-1.5 text-xs font-medium"><span className={cx('h-2 w-2 shrink-0 rounded-full', tone)} aria-hidden />{text}</span>;
}

export function WishButton({ id, className }: { id: string; className?: string }) {
  const { user, toggleWishlist } = useStore();
  const on = !!user?.wishlist.includes(id);
  return <button type="button" aria-pressed={on} aria-label={on ? 'Remove from wishlist' : 'Add to wishlist'} onClick={() => toggleWishlist(id)} className={cx('flex h-9 w-9 items-center justify-center rounded-full bg-white/95 shadow-sm transition hover:scale-110', className)}><Heart size={17} className={on ? 'fill-red-500 text-red-500' : ''} /></button>;
}

export function ProductCard({ l }: { l: Listing }) {
  const { addToCart, compare, toggleCompare, unitLabel } = useStore();
  const { product: p, offer, supplier } = l;
  const cmp = compare.includes(p.id);
  const href = `/product/${p.slug}${l.offerCount > 1 ? `?offer=${offer.id}` : ''}`;
  return <article className="lift group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-black/[.07] bg-white shadow-soft">
    <div className="relative">
      <Link href={href} tabIndex={-1} aria-hidden><Img src={p.images[0]} alt="" className="aspect-[4/3] [&_img]:transition-transform [&_img]:duration-500 group-hover:[&_img]:scale-105" /></Link>
      {p.tag && <span className="absolute left-2.5 top-2.5 rounded-md bg-mc-ink px-2 py-1 text-[10px] font-bold text-white">{p.tag}</span>}
      <WishButton id={p.id} className="absolute right-2 top-2" />
    </div>
    <div className="flex flex-1 flex-col p-3 sm:p-4">
      <p className="truncate text-[11px] font-bold uppercase tracking-wide text-mc-muted">{p.brand}</p>
      <h3 className="mt-1 line-clamp-2 min-h-10 text-sm font-bold leading-5"><Link href={href} className="hover:underline">{p.name}</Link></h3>
      <p className="mt-0.5 truncate text-xs text-mc-muted">{p.grade}</p>
      <div className="mt-2"><Rating value={p.rating} count={p.reviewCount} /></div>
      <p className="mt-2 text-lg font-extrabold tracking-tight">{inr(offer.price)}<span className="text-xs font-medium text-mc-muted"> / {unitLabel(p.unit)}</span></p>
      <p className="mt-1 flex items-center gap-1 truncate text-xs text-mc-muted">{supplier.owned ? <BadgeCheck size={13} className="shrink-0 text-mc-amberText" /> : <Store size={13} className="shrink-0" />}<span className="truncate">{supplier.name}</span></p>
      {l.offerCount > 1 && <Link href={`/product/${p.slug}#offers`} className="text-xs font-medium underline-offset-2 hover:underline">+{l.offerCount - 1} more supplier{l.offerCount > 2 ? 's' : ''}</Link>}
      <div className="mb-3 mt-1.5"><StockLabel offer={offer} supplier={supplier} /></div>
      <div className="mt-auto flex flex-col gap-2 xl:flex-row">
        <Button size="sm" className="min-h-9 flex-1" disabled={!l.available} onClick={() => addToCart(offer.id)} aria-label={`Add ${p.name} to cart`}><ShoppingCart size={14} />Add to Cart</Button>
        <Button size="sm" variant={cmp ? 'dark' : 'outline'} className="min-h-9" aria-pressed={cmp} aria-label={`Compare ${p.name}`} onClick={() => toggleCompare(p.id)}><GitCompareArrows size={14} />Compare</Button>
      </div>
    </div>
  </article>;
}

export const ProductGrid = ({ items, cols = 'lg:grid-cols-4 xl:grid-cols-5' }: { items: Listing[]; cols?: string }) =>
  <div className={cx('grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4', cols)}>{items.map(l => <ProductCard key={l.product.id} l={l} />)}</div>;
