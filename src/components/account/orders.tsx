'use client';
import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, LifeBuoy, Package, RotateCcw, Star } from 'lucide-react';
import { z } from 'zod';
import { RETURN_WINDOW_DAYS } from '@shared/config';
import { FLOW, canCancel, canReturn, label } from '@shared/orders';
import type { Order, OrderItem, OrderStatus, Payment, Review } from '@shared/types';
import { OrderItems, OrderProgress, OrderTotals, ReasonModal, Timeline } from '@/components/orders/shared';
import { Button, ButtonLink, Card, Empty, Img, Modal, Notice, PageHeader, Pagination, Panel, Rating, StatusBadge, Tabs } from '@/components/ui';
import { Field, rules, useZodForm } from '@/components/ui/form';
import { cx, date, dateTime, inr, num } from '@/lib/format';
import { AddressText, Info, InvoiceButton, PayNow, awaitingPayment, methodLabel, plural, useAccount, useAddMany } from './common';

const FILTERS: { id: string; label: string; has?: OrderStatus[] }[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'In progress', has: ['placed', 'accepted', 'packed', 'dispatched'] },
  { id: 'delivered', label: 'Delivered', has: ['delivered'] },
  { id: 'cancelled', label: 'Cancelled', has: ['cancelled', 'rejected'] },
  { id: 'returns', label: 'Returns', has: ['return_requested', 'returned'] },
];
export const isActive = (o: Order) => FILTERS[1].has!.includes(o.status);

export function OrderRow({ o }: { o: Order }) {
  const { supplierName, unitLabel } = useAccount();
  const first = o.items[0];
  return <Link href={`/account/orders/${o.id}`} className="flex flex-wrap items-center gap-4 p-4 transition-colors hover:bg-neutral-50 sm:flex-nowrap">
    <Img src={first?.image} alt="" sizes="64px" className="h-16 w-16 shrink-0 rounded-xl" />
    <div className="min-w-0 flex-1">
      <p className="truncate font-semibold">{first ? `${first.name} · ${num(first.qty)} ${unitLabel(first.unit)}` : 'Order'}{o.items.length > 1 && ` + ${o.items.length - 1} more`}</p>
      <p className="mt-0.5 text-xs text-mc-muted">{o.number} · {date(o.createdAt)} · {supplierName(o.supplierId)}</p>
      {isActive(o) && <p className="mt-0.5 text-xs text-mc-muted">Delivery scheduled for {date(o.scheduledDate)}</p>}
    </div>
    <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:flex-col sm:items-end"><b>{inr(o.total)}</b><StatusBadge status={o.status} /></div>
  </Link>;
}

const PER_PAGE = 8;
export function OrdersPage() {
  const { db, mine, supplierName } = useAccount();
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const all = mine(db.orders);
  const inTab = (id: string) => { const has = FILTERS.find(f => f.id === id)?.has; return has ? all.filter(o => has.includes(o.status)) : all; };
  const term = q.trim().toLowerCase();
  const rows = inTab(tab).filter(o => !term || [o.number, supplierName(o.supplierId), ...o.items.flatMap(i => [i.name, i.brand])].join(' ').toLowerCase().includes(term));
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const p = Math.min(page, pages);

  return <>
    <PageHeader title="My orders" sub={all.length ? plural(all.length, 'order') : undefined} />
    {!all.length ? <Card><Empty icon={Package} title="No orders yet" text="Your orders and delivery tracking will appear here." action={<ButtonLink href="/products">Start shopping</ButtonLink>} /></Card> : <>
      <input type="search" aria-label="Search orders" placeholder="Search by order number, product or supplier" className="input mb-4 sm:max-w-sm" value={q} onChange={e => { setQ(e.target.value); setPage(1); }} />
      <Tabs tabs={FILTERS.map(f => ({ id: f.id, label: `${f.label} (${inTab(f.id).length})` }))} value={tab} onChange={t => { setTab(t); setPage(1); }} />
      <Card className="divide-y divide-black/[.06] overflow-hidden">
        {rows.length ? rows.slice((p - 1) * PER_PAGE, p * PER_PAGE).map(o => <OrderRow key={o.id} o={o} />)
          : <Empty title="No matching orders" text="Try a different search or filter." action={<Button variant="outline" onClick={() => { setQ(''); setTab('all'); setPage(1); }}>Clear filters</Button>} />}
      </Card>
      <Pagination page={p} pages={pages} onChange={setPage} />
    </>}
  </>;
}

const REFUND_STEPS = ['initiated', 'processing', 'completed'] as const;
function Refunds({ o, p }: { o: Order; p: Payment }) {
  const list = p.refunds.filter(r => r.orderId === o.id);
  if (!list.length) return ['cancelled', 'rejected', 'returned'].includes(o.status)
    ? <p className="mt-4 border-t border-black/[.06] pt-4 text-sm text-mc-muted">No refund is due for this order{p.method === 'cod' || p.status === 'void' ? ' because no payment was collected.' : '.'}</p> : null;
  return <div className="mt-4 space-y-4 border-t border-black/[.06] pt-4">{list.map(r => {
    const at = REFUND_STEPS.indexOf(r.status);
    return <div key={r.id}>
      <div className="flex justify-between gap-2 text-sm"><b>Refund of {inr(r.amount)}</b><StatusBadge status={r.status} /></div>
      <p className="text-xs text-mc-muted">Started {dateTime(r.at)}</p>
      <ol className="mt-3 flex gap-1" aria-label="Refund progress">{REFUND_STEPS.map((s, i) => <li key={s} className="flex-1 text-xs">
        <div className={cx('mb-1 h-1.5 rounded-full', i <= at ? 'bg-mc-success' : 'bg-mc-line')} />
        <span className={cx('flex items-center gap-1', i <= at ? 'font-semibold' : 'text-mc-muted')}>{i <= at && <Check size={12} />}{label(s)}</span>
      </li>)}</ol>
    </div>;
  })}</div>;
}

const reviewSchema = z.object({ rating: z.number().int().min(1, 'Choose a rating').max(5), text: rules.text('Review', 10, 1000) });
function ReviewForm({ item, existing, onDone }: { item: OrderItem; existing?: Review; onDone: () => void }) {
  const { user, run } = useAccount();
  const form = useZodForm(reviewSchema, { rating: existing?.rating ?? 0, text: existing?.text ?? '' });
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const err = form.formState.errors.rating?.message;
  const submit = form.handleSubmit(async v => {
    const r = await run(api => existing ? api.update('reviews', existing.id, v)
      : api.create('reviews', { ...v, productId: item.productId, userId: user.id, author: user.name }), 'Thanks for your review');
    if (r.ok) onDone();
  });
  return <form noValidate onSubmit={submit} className="space-y-4">
    <p className="text-sm font-semibold">{item.name}</p>
    <fieldset><legend className="mb-1 text-sm font-medium">Rating</legend>
      <div className="flex">{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" aria-label={`${n} star${n > 1 ? 's' : ''}`} aria-pressed={rating === n} className="p-1"
        onClick={() => { setRating(n); form.setValue('rating', n, { shouldValidate: true }); }}><Star size={28} className={n <= rating ? 'fill-mc-yellow text-mc-yellow' : 'text-mc-line'} /></button>)}</div>
      {err && <p className="text-xs text-mc-danger">{err}</p>}
    </fieldset>
    <Field form={form} def={{ name: 'text', label: 'Your review', type: 'textarea', placeholder: 'How was the quality and delivery?' }} />
    <Button type="submit" loading={form.formState.isSubmitting}>{existing ? 'Update review' : 'Submit review'}</Button>
  </form>;
}

export function OrderDetail({ id }: { id: string }) {
  const { db, user, run, supplierName } = useAccount();
  const addMany = useAddMany();
  const [now] = useState(() => Date.now());
  const [ask, setAsk] = useState<'cancel' | 'return' | null>(null);
  const [review, setReview] = useState<OrderItem | null>(null);
  const o = db.orders.find(x => x.id === id && x.userId === user.id);
  if (!o) return <Card><Empty icon={Package} title="Order not found" text="This order does not exist or belongs to another account." action={<ButtonLink href="/account/orders">Back to orders</ButtonLink>} /></Card>;

  const p = db.payments.find(x => x.id === o.paymentId);
  const d = db.deliveries.find(x => x.orderId === o.id);
  const siblings = db.orders.filter(x => x.checkoutId === o.checkoutId && x.id !== o.id && x.userId === user.id);
  const reviewOf = (pid: string) => db.reviews.find(r => r.productId === pid && r.userId === user.id);
  const delivered = o.status === 'delivered' || o.timeline.some(e => e.status === 'delivered');
  const returnable = canReturn(o, now);
  const act = (type: 'cancel' | 'return') => (reason: string) => run(api => api.orderAction(o.id, { type, reason }), type === 'cancel' ? 'Order cancelled' : 'Return requested');

  return <div className="space-y-5">
    <Link href="/account/orders" className="inline-flex items-center gap-1.5 text-sm font-semibold text-mc-muted hover:text-mc-ink"><ArrowLeft size={15} />All orders</Link>
    <PageHeader title={`Order ${o.number}`} sub={<>Placed on {dateTime(o.createdAt)} · Sold by {supplierName(o.supplierId)} <span className="ml-1"><StatusBadge status={o.status} /></span></>}
      action={<div className="flex flex-wrap items-center gap-2">
        <InvoiceButton order={o} />
        {canCancel(o) && <Button size="sm" variant="danger" onClick={() => setAsk('cancel')}>Cancel order</Button>}
        {returnable && <Button size="sm" variant="outline" onClick={() => setAsk('return')}>Request return</Button>}
        <Button size="sm" onClick={() => addMany(o.items.map(i => ({ offerId: i.offerId, qty: i.qty })))}><RotateCcw size={14} />Buy again</Button>
      </div>} />

    {awaitingPayment(p) && p && <div className="space-y-2"><Notice>Your payment is awaiting confirmation from the payment provider.</Notice><PayNow payment={p} /></div>}
    {o.request && <Notice tone={o.request.status === 'declined' ? 'red' : 'grey'}><b>{o.request.type === 'cancel' ? 'Cancellation' : 'Return request'} {o.request.status === 'open' ? 'under review' : o.request.status}</b> ({date(o.request.at)}): {o.request.reason}</Notice>}
    {o.status === 'delivered' && !returnable && !o.request && <Notice tone="grey">The {RETURN_WINDOW_DAYS}-day return window for this order has closed.</Notice>}

    {FLOW.includes(o.status) && <Card className="px-2 py-5 sm:px-5"><OrderProgress order={o} /></Card>}

    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-5">
        <Panel title="Items"><OrderItems order={o} /><div className="mt-3 border-t border-black/[.06] pt-3 sm:ml-auto sm:max-w-xs"><OrderTotals order={o} /></div></Panel>
        {delivered && <Panel title="Reviews"><ul className="divide-y divide-black/[.06]">{o.items.map(it => {
          const r = reviewOf(it.productId);
          return <li key={it.offerId} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{it.name}</p>{r && <><Rating value={r.rating} /><p className="text-sm text-mc-muted">{r.text}</p></>}</div>
            <Button size="sm" variant="outline" onClick={() => setReview(it)}><Star size={13} />{r ? 'Edit review' : 'Write a review'}</Button>
          </li>;
        })}</ul></Panel>}
        <Panel title="Tracking history"><Timeline order={o} /></Panel>
      </div>

      <div className="min-w-0 space-y-5">
        <Panel title="Delivery" action={d && <StatusBadge status={d.status} />}>
          <Info rows={[
            ['Scheduled', date(d?.scheduledDate || o.scheduledDate)], ['Speed', label(o.deliverySpeed)],
            ['Vehicle', d ? `${d.vehicleType}${d.vehicleNumber ? ` · ${d.vehicleNumber}` : ''}` : 'Not assigned'],
            ['Driver', d?.driverName ? <>{d.driverName}{d.driverPhone && <a className="block underline" href={`tel:${d.driverPhone}`}>{d.driverPhone}</a>}</> : 'Not assigned yet'],
          ]} />
          {d?.proof && <div className="mt-4 rounded-xl bg-green-50 p-3 text-sm">
            <p className="font-semibold text-mc-success">Proof of delivery</p>
            <p>Received by {d.proof.receivedBy} on {dateTime(d.proof.at)}</p>
            {d.proof.note && <p className="text-mc-muted">{d.proof.note}</p>}
            {d.proof.photo && <Img src={d.proof.photo} alt="Proof of delivery" className="mt-2 h-48 rounded-lg [&_img]:object-contain" />}
          </div>}
          <div className="mt-4 border-t border-black/[.06] pt-4"><AddressText a={o.address} /></div>
        </Panel>
        <Panel title="Payment" action={p && <StatusBadge status={p.status} />}>
          {p ? <>
            <Info rows={[['Method', methodLabel(p.method)], ['Reference', p.reference || '—'], [siblings.length ? 'Checkout total' : 'Amount', inr(p.amount)]]} />
            {p.demo && <p className="mt-3 text-xs text-mc-muted">Demo payment. No real money was charged.</p>}
            {p.method === 'cod' && p.status === 'pending' && <p className="mt-3 text-xs text-mc-muted">Pay the driver when your order arrives.</p>}
            <Refunds o={o} p={p} />
          </> : <p className="text-sm text-mc-muted">Payment details are unavailable.</p>}
          {siblings.length > 0 && <div className="mt-4 border-t border-black/[.06] pt-4 text-sm"><p className="mb-1 text-mc-muted">Ordered together with</p>
            {siblings.map(s => <Link key={s.id} href={`/account/orders/${s.id}`} className="block font-semibold hover:underline">{s.number} · {supplierName(s.supplierId)}</Link>)}</div>}
        </Panel>
        <ButtonLink href={`/account/support?order=${encodeURIComponent(o.id)}`} variant="outline" className="w-full"><LifeBuoy size={16} />Get help with this order</ButtonLink>
      </div>
    </div>

    <ReasonModal open={ask === 'cancel'} title={`Cancel order ${o.number}`} submit="Cancel order" onClose={() => setAsk(null)} onSubmit={act('cancel')} />
    <ReasonModal open={ask === 'return'} title={`Return order ${o.number}`} submit="Request return" onClose={() => setAsk(null)} onSubmit={act('return')} />
    <Modal open={!!review} onClose={() => setReview(null)} title="Review product">
      {review && <ReviewForm item={review} existing={reviewOf(review.productId)} onDone={() => setReview(null)} />}
    </Modal>
  </div>;
}
