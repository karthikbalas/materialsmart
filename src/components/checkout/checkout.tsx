'use client';
import { Suspense, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, Lock, Plus, ShoppingCart, Truck } from 'lucide-react';
import { useWatch, type UseFormRegisterReturn } from 'react-hook-form';
import { z } from 'zod';
import { getLocation } from '@shared/config';
import { PAYMENT_METHODS, codBlocker, label } from '@shared/orders';
import { priceCart, type PricedCart, type SupplierGroup } from '@shared/pricing';
import type { Address, CartItem, PaymentMethod } from '@shared/types';
import { AddressForm, useAddresses } from '@/components/account/addresses';
import { AddressText, awaitingPayment, dayBetween, methodLabel, plural, useAccount } from '@/components/account/common';
import { Guard, Totals } from '@/components/orders/shared';
import { Badge, Button, ButtonLink, Card, Empty, Img, Loading, Notice, Page, PageHeader, Panel, QtyInput } from '@/components/ui';
import { useZodForm } from '@/components/ui/form';
import { isDemo } from '@/lib/env';
import { cx, date, inr, isoDay, num } from '@/lib/format';

type Speed = 'standard' | 'express';
const STEPS = ['Address', 'Delivery', 'Payment', 'Review'];
const maxDays = (c: PricedCart) => Math.max(0, ...c.groups.map(g => g.delivery.days));
const days = (n: number) => (n === 0 ? 'Same day' : plural(n, 'day'));

function Choice({ name, checked, onChange, disabled, value, reg, children }: { name: string; checked: boolean; onChange?: () => void; disabled?: boolean; value?: string; reg?: UseFormRegisterReturn; children: ReactNode }) {
  return <label className={cx('flex gap-3 rounded-xl border p-4 transition-colors', disabled ? 'cursor-not-allowed border-mc-line bg-neutral-50' : 'cursor-pointer', !disabled && (checked ? 'border-mc-ink ring-1 ring-mc-ink' : 'border-mc-line hover:border-neutral-400'))}>
    <input type="radio" className="mt-1 h-4 w-4 shrink-0 accent-[#171717]" disabled={disabled} {...(reg ? { ...reg, value } : { name, checked, onChange })} />
    <div className="min-w-0 flex-1">{children}</div>
  </label>;
}

const DemoNotice = () => isDemo ? <Notice><b>Demo checkout.</b> No real payment is taken and no order will be fulfilled.</Notice> : null;

function DeliveryLine({ g }: { g: SupplierGroup }) {
  const d = g.delivery;
  return <li className="flex flex-wrap items-center gap-3 py-3 text-sm">
    <Truck size={20} className="shrink-0 text-mc-muted" />
    <div className="min-w-[160px] flex-1"><p className="font-semibold">{g.supplier.name}</p>
      <p className="text-xs text-mc-muted">{d.trips > 1 && `${d.trips} × `}{d.vehicle} · {num(d.weightKg)} kg · {num(d.volumeM3)} m³</p></div>
    <div className="text-right"><p className="font-semibold">{d.charge ? inr(d.charge) : 'Free'}</p><p className="text-xs text-mc-muted">Est. {days(d.days).toLowerCase()} · {date(isoDay(d.days))}</p></div>
  </li>;
}

function DeliveryStep({ price, speed, when, onSpeed, onBack, onNext }: { price: (s: Speed) => PricedCart; speed: Speed; when: string; onSpeed: (s: Speed) => void; onBack: () => void; onNext: (s: Speed, d: string) => void }) {
  const quotes = { standard: price('standard'), express: price('express') };
  const earliest = (s: Speed) => isoDay(maxDays(quotes[s]));
  const latest = isoDay(Math.max(90, maxDays(quotes.standard)));
  const schema = z.object({ speed: z.enum(['standard', 'express']), date: z.string() }).superRefine((v, ctx) => {
    const r = dayBetween(earliest(v.speed), latest).safeParse(v.date);
    if (!r.success) ctx.addIssue({ code: 'custom', path: ['date'], message: r.error.issues[0].message });
  });
  const form = useZodForm<z.infer<typeof schema>>(schema, { speed, date: when >= earliest(speed) && when <= latest ? when : earliest(speed) });
  const cur = useWatch({ control: form.control, name: 'speed' });
  const err = form.formState.errors.date?.message;
  const reg = form.register('speed', { onChange: e => {
    const prev = form.getValues('date');
    onSpeed(e.target.value);
    // Follow the earliest date unless the customer deliberately picked a later one.
    if (!prev || prev === earliest(cur) || prev < earliest(e.target.value)) form.setValue('date', earliest(e.target.value), { shouldValidate: true });
  } });

  return <form noValidate onSubmit={form.handleSubmit(v => onNext(v.speed, v.date))} className="space-y-5">
    <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="sr-only">Delivery speed</legend>
      {(['standard', 'express'] as const).map(s => <Choice key={s} name="speed" value={s} reg={reg} checked={cur === s}>
        <span className="flex justify-between gap-2 font-semibold">{label(s)}<span>{quotes[s].deliveryCharge ? inr(quotes[s].deliveryCharge) : 'Free'}</span></span>
        <span className="text-xs text-mc-muted">Earliest {date(earliest(s))}</span>
      </Choice>)}
    </fieldset>
    <div className="max-w-xs">
      <label htmlFor="del-date" className="mb-1.5 block text-sm font-medium">Scheduled delivery date</label>
      <input id="del-date" type="date" className="input" min={earliest(cur)} max={latest} aria-invalid={!!err} {...form.register('date')} />
      <p className={cx('mt-1 text-xs', err ? 'text-mc-danger' : 'text-mc-muted')}>{err || `Earliest available date is ${date(earliest(cur))}.`}</p>
    </div>
    <div><h3 className="text-sm font-bold">Shipments</h3><ul className="divide-y divide-black/[.06]">{quotes[cur].groups.map(g => <DeliveryLine key={g.supplier.id} g={g} />)}</ul></div>
    <Nav onBack={onBack}><Button type="submit">Continue to payment</Button></Nav>
  </form>;
}

const Nav = ({ onBack, children }: { onBack?: () => void; children: ReactNode }) =>
  <div className="mt-6 flex flex-wrap justify-between gap-3">{onBack ? <Button variant="outline" onClick={onBack}>Back</Button> : <span />}{children}</div>;

function PaymentStep({ method, blocker, onBack, onNext }: { method: PaymentMethod | ''; blocker: string | null; onBack: () => void; onNext: (m: PaymentMethod) => void }) {
  const schema = z.object({ method: z.string().min(1, 'Choose a payment method').refine(m => !(m === 'cod' && blocker), blocker ?? '') });
  const form = useZodForm(schema, { method: method === 'cod' && blocker ? '' : method });
  const cur = useWatch({ control: form.control, name: 'method' });
  const err = form.formState.errors.method?.message;
  return <form noValidate onSubmit={form.handleSubmit(v => onNext(v.method as PaymentMethod))} className="space-y-4">
    <DemoNotice />
    <fieldset className="space-y-3"><legend className="sr-only">Payment method</legend>
      {PAYMENT_METHODS.map(m => {
        const off = m.id === 'cod' ? blocker : null;
        return <Choice key={m.id} name="method" value={m.id} reg={form.register('method')} checked={cur === m.id} disabled={!!off}>
          <span className={cx('block font-semibold', off && 'text-mc-muted')}>{m.label}</span>
          <span className={cx('text-xs', off ? 'font-medium text-mc-danger' : 'text-mc-muted')}>{off ?? m.hint}</span>
        </Choice>;
      })}
    </fieldset>
    {err && <p role="alert" className="text-sm text-mc-danger">{err}</p>}
    <Nav onBack={onBack}><Button type="submit">Review order</Button></Nav>
  </form>;
}

const couponSchema = z.object({ code: z.string().trim().toUpperCase().min(3, 'Enter a coupon code').max(40) });
function Coupon({ code, error, apply }: { code: string | null; error: string | null; apply: (c: string | null) => string | null }) {
  const form = useZodForm(couponSchema, { code: '' });
  const err = form.formState.errors.code?.message;
  if (code) return <div className="mb-4 text-sm">
    <div className="flex items-center justify-between rounded-lg bg-mc-mist px-3 py-2"><span>Coupon <b>{code}</b></span><button type="button" className="text-xs font-semibold underline" onClick={() => apply(null)}>Remove</button></div>
    {error && <p role="alert" className="mt-1 text-xs text-mc-danger">{error} Remove it to continue.</p>}
  </div>;
  return <form noValidate className="mb-4" onSubmit={form.handleSubmit(v => { const e = apply(v.code); if (e) form.setError('code', { message: e }); else form.reset(); })}>
    <div className="flex gap-2"><input aria-label="Coupon code" placeholder="Coupon code" className="input min-w-0 uppercase placeholder:normal-case" aria-invalid={!!err} {...form.register('code')} /><Button type="submit" variant="outline">Apply</Button></div>
    {err && <p role="alert" className="mt-1 text-xs text-mc-danger">{err}</p>}
  </form>;
}

function Blockers({ cart, missing, address }: { cart: PricedCart; missing: CartItem[]; address?: Address }) {
  const { removeItem } = useAccount();
  const lines = cart.groups.flatMap(g => [
    ...(address && !g.serviceable ? [`${g.supplier.name} does not deliver to ${getLocation(address.locationId).name}. Choose another address.`] : []),
    ...g.lines.filter(l => l.issue).map(l => `${l.product.name}: ${l.issue}.`),
  ]);
  if (!lines.length && !missing.length) return null;
  return <Notice tone="red"><ul className="list-disc space-y-1 pl-4">{lines.map(l => <li key={l}>{l}</li>)}{missing.length > 0 && <li>{plural(missing.length, 'item')} no longer available.</li>}</ul>
    {missing.length > 0 && <button type="button" className="mt-2 font-semibold underline" onClick={() => missing.forEach(m => removeItem(m.offerId))}>Remove unavailable items</button>}</Notice>;
}

function Flow({ buy, qty }: { buy: string | null; qty: number }) {
  const { db, cart, locationId, run, clearCart, setCoupon, setQty, removeItem, setCartOpen, unitLabel, unitStep } = useAccount();
  const router = useRouter();
  const addresses = useAddresses();
  const offer = buy ? db.offers.find(o => o.id === buy) : undefined;
  const [buyQty, setBuyQty] = useState(qty > 0 ? qty : offer?.minOrderQty ?? 1);
  const [buyCoupon, setBuyCoupon] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [addrId, setAddrId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [speed, setSpeed] = useState<Speed>('standard');
  const [when, setWhen] = useState('');
  const [method, setMethod] = useState<PaymentMethod | ''>('');
  const [placing, setPlacing] = useState(false);
  const [placed, setPlaced] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);

  if (placed) return <Page><div className="mx-auto max-w-lg py-16 text-center" role="status"><p className="text-lg font-bold">{placed}</p><p className="mt-1 text-sm text-mc-muted">Opening your order confirmation…</p></div></Page>;

  const items: CartItem[] = buy ? [{ offerId: buy, qty: buyQty }] : cart.items;
  const coupon = buy ? buyCoupon : cart.couponCode;
  const address = addresses.find(a => a.id === addrId) ?? addresses[0];
  const loc = address?.locationId ?? locationId;
  const price = (s: Speed, c = coupon) => priceCart(db, items, { locationId: loc, couponCode: c, speed: s });
  const priced = price(speed);
  const seen = new Set(priced.groups.flatMap(g => g.lines.map(l => l.offer.id)));
  const missing = items.filter(i => !seen.has(i.offerId));

  if (!items.length || (buy && !seen.size)) return <Page><Card>{buy
    ? <Empty icon={ShoppingCart} title="This item is unavailable" text="The offer you chose could not be found." action={<ButtonLink href="/products">Browse products</ButtonLink>} />
    : <Empty icon={ShoppingCart} title="Your cart is empty" text="Add materials to your cart before checking out." action={<ButtonLink href="/products">Browse products</ButtonLink>} />}</Card></Page>;

  const blocked = priced.blocked || missing.length > 0 || !!priced.couponError;
  const blocker = codBlocker(priced.groups.map(g => g.supplier), priced.total);
  // If the cart changes underneath (another tab, refreshed stock), fall back to the step that needs attention.
  const at = !address || blocked ? 0 : step > 1 && when < isoDay(maxDays(priced)) ? 1 : step > 2 && (!method || (method === 'cod' && blocker)) ? 2 : step;
  const go = (n: number) => { setStep(n); setError(null); window.scrollTo({ top: 0 }); };
  const saveCoupon = buy ? setBuyCoupon : setCoupon;

  const place = async () => {
    if (lock.current || !address || !method) return;
    lock.current = true; setPlacing(true); setError(null);
    const r = await run(api => api.checkout({ items, couponCode: coupon, addressId: address.id, deliverySpeed: speed, scheduledDate: when, method }));
    if (!r.ok) { lock.current = false; setPlacing(false); setError(r.error); return; }
    setPlaced(awaitingPayment(r.data.payment) ? 'Order received. Payment is awaiting confirmation.' : isDemo ? 'Demo order placed.' : 'Order placed.');
    if (!buy) clearCart();
    router.replace(`/order-confirmed/${encodeURIComponent(r.data.checkoutId)}`);
  };

  const action = isDemo ? (method === 'cod' ? 'Place demo order' : 'Simulate payment & place order')
    : method === 'cod' ? `Place order · ${inr(priced.total)}` : `Place order & pay ${inr(priced.total)}`;
  const edit = (n: number) => <button type="button" className="text-xs font-semibold underline" disabled={placing} onClick={() => go(n)}>Change</button>;
  const showForm = adding || !addresses.length;

  return <Page>
    <PageHeader title={buy ? 'Buy now' : 'Checkout'} sub={buy ? 'You are checking out this item only. Your cart stays as it is.' : undefined} />
    <ol className="mb-6 flex gap-2 overflow-x-auto" aria-label="Checkout steps">{STEPS.map((s, i) => <li key={s} className="flex-1">
      <button type="button" disabled={i >= at || placing} onClick={() => go(i)} aria-current={i === at ? 'step' : undefined}
        className={cx('flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-semibold disabled:cursor-default', i === at ? 'bg-mc-ink text-white' : 'bg-white', i > at && 'text-mc-muted')}>
        {i < at ? <Check size={16} className="text-mc-success" /> : <span>{i + 1}.</span>}{s}
      </button></li>)}</ol>

    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-4">
        <Blockers cart={priced} missing={missing} address={address} />
        {at === 0 && <Panel title="Delivery address" action={!showForm && <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus size={14} />Add address</Button>}>
          {showForm ? <AddressForm onDone={a => { setAddrId(a.id); setAdding(false); }} onCancel={addresses.length ? () => setAdding(false) : undefined} /> : <>
            <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="sr-only">Saved addresses</legend>
              {addresses.map(a => <Choice key={a.id} name="address" checked={a.id === address?.id} onChange={() => setAddrId(a.id)}>
                <span className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-mc-muted">{a.label || 'Address'}{a.isDefault && <Badge tone="green">Default</Badge>}</span><AddressText a={a} />
              </Choice>)}
            </fieldset>
            <Nav><Button disabled={blocked} onClick={() => go(1)}>Continue to delivery</Button></Nav>
          </>}
        </Panel>}
        {at === 1 && <Panel title="Delivery"><DeliveryStep price={s => price(s)} speed={speed} when={when} onSpeed={setSpeed} onBack={() => go(0)} onNext={(s, d) => { setSpeed(s); setWhen(d); go(2); }} /></Panel>}
        {at === 2 && <Panel title="Payment"><PaymentStep method={method} blocker={blocker} onBack={() => go(1)} onNext={m => { setMethod(m); go(3); }} /></Panel>}
        {at === 3 && address && <Panel title="Review your order"><div className="space-y-5">
          <div className="grid gap-4 rounded-xl bg-mc-mist p-4 text-sm sm:grid-cols-3">
            <div><p className="mb-1 flex justify-between font-bold">Deliver to {edit(0)}</p><AddressText a={address} /></div>
            <div><p className="mb-1 flex justify-between font-bold">Delivery {edit(1)}</p><p>{label(speed)}</p><p>{date(when)}</p></div>
            <div><p className="mb-1 flex justify-between font-bold">Payment {edit(2)}</p><p>{methodLabel(method)}</p></div>
          </div>
          {priced.groups.length > 1 && <p className="text-sm text-mc-muted">This will be split into {priced.groups.length} orders, one for each supplier.</p>}
          {priced.groups.map(g => <div key={g.supplier.id} className="rounded-xl border border-mc-line px-4">
            <ul><DeliveryLine g={g} /></ul>
            <ul className="border-t border-black/[.06] py-2 text-sm">{g.lines.map(l => <li key={l.offer.id} className="flex justify-between gap-3 py-1"><span>{l.product.name} <span className="text-mc-muted">× {num(l.qty)} {unitLabel(l.product.unit)}</span></span><span>{inr(l.total)}</span></li>)}</ul>
            <p className="flex justify-between border-t border-black/[.06] py-3 text-sm font-bold"><span>Order total incl. GST & delivery</span><span>{inr(g.total)}</span></p>
          </div>)}
          <DemoNotice />
          {!isDemo && method !== 'cod' && <Notice tone="grey">Your order is confirmed once the payment provider confirms your payment.</Notice>}
          {error && <Notice tone="red">{error}</Notice>}
          <Nav onBack={() => !placing && go(2)}><Button size="lg" loading={placing} onClick={place}>{action}</Button></Nav>
        </div></Panel>}
      </div>

      <Panel title="Order summary" className="lg:sticky lg:top-36" action={!buy && <button type="button" className="text-sm font-semibold underline" onClick={() => setCartOpen(true)}>Open cart</button>}>
        <ul className="mb-4 max-h-80 divide-y divide-black/[.06] overflow-y-auto">{priced.groups.flatMap(g => g.lines).map(l => <li key={l.offer.id} className="flex gap-3 py-3 first:pt-0">
          <Img src={l.product.images[0]} alt="" sizes="48px" className="h-12 w-12 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="line-clamp-2 font-semibold">{l.product.name}</p>
            <p className="text-xs text-mc-muted">{num(l.qty)} {unitLabel(l.product.unit)} × {inr(l.unitPrice)}</p>
            {at === 0 && <div className="mt-2 flex items-center gap-3">
              <QtyInput small value={l.qty} min={l.offer.minOrderQty} max={l.offer.stock} step={unitStep(l.product.unit)} onChange={n => (buy ? setBuyQty(n) : setQty(l.offer.id, n))} />
              {!buy && <button type="button" className="text-xs text-mc-muted underline" aria-label={`Remove ${l.product.name}`} onClick={() => removeItem(l.offer.id)}>Remove</button>}
            </div>}
          </div>
          <p className="text-sm font-semibold">{inr(l.total)}</p>
        </li>)}</ul>
        {!placing && <Coupon code={coupon} error={priced.couponError} apply={c => { const e = c ? price(speed, c).couponError : null; if (!e) saveCoupon(c); return e; }} />}
        <Totals subtotal={priced.subtotal} discount={priced.discount} tax={priced.tax} delivery={priced.deliveryCharge} total={priced.total} />
        {at < 2 && <p className="mt-3 text-xs text-mc-muted">Delivery shown for {speed} delivery to {getLocation(loc).name}.</p>}
        {!buy && <p className="mt-3 text-xs text-mc-muted">Buying in bulk? <Link href="/quote?from=cart" className="font-semibold text-mc-ink underline">Request a quote</Link></p>}
      </Panel>
    </div>
  </Page>;
}

function Checkout() {
  const q = useSearchParams();
  const { ready, user, loadError } = useAccount();
  const buy = q.get('buy');
  const n = Number(q.get('qty'));
  const qty = Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  // Guard drops the query string, which would lose a Buy Now item.
  if (buy && ready && !user && !loadError) return <Page><Card><Empty icon={Lock} title="Please sign in" text="Sign in to continue with your purchase."
    action={<ButtonLink href={`/login?next=${encodeURIComponent(`/checkout?${q.toString()}`)}`}>Sign in</ButtonLink>} /></Card></Page>;
  return <Guard><Flow key={`${buy}:${qty}`} buy={buy} qty={qty} /></Guard>;
}

export const CheckoutPage = () => <Suspense fallback={<Page><Loading /></Page>}><Checkout /></Suspense>;
