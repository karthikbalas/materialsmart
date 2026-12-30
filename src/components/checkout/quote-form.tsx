'use client';
import { Suspense, useId, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { useFieldArray, useWatch, type UseFormReturn } from 'react-hook-form';
import { z } from 'zod';
import { liveOffers, serves } from '@shared/catalog';
import { getLocation } from '@shared/config';
import type { Product, Quotation, Snapshot } from '@shared/types';
import { useStore } from '@/state/store';
import { LOCATION_OPTIONS, dayBetween, plural, productOptions, unitOptions } from '@/components/account/common';
import { Button, ButtonLink, Card, ErrorState, IconButton, Loading, Notice, Page, PageHeader, Panel } from '@/components/ui';
import { Field, rules, useZodForm } from '@/components/ui/form';
import { date, isoDay } from '@/lib/format';

const MAX_ITEMS = 50;
const schema = z.object({
  items: z.array(z.object({ productId: z.string(), name: rules.text('Material', 2, 160), qty: rules.num('Quantity', 0.01, 1e7), unit: z.string().min(1, 'Choose a unit') }))
    .min(1, 'Add at least one item').max(MAX_ITEMS, `Add up to ${MAX_ITEMS} items`),
  locationId: z.string().min(1, 'Choose a location'),
  requiredBy: z.string().superRefine((d, ctx) => {
    const r = dayBetween(isoDay(), isoDay(730)).safeParse(d);
    if (!r.success) ctx.addIssue({ code: 'custom', message: r.error.issues[0].message });
  }),
  notes: rules.opt(2000), name: rules.text('Name'), phone: rules.phone, email: rules.email,
});
type Values = z.infer<typeof schema>;
type Item = Values['items'][number];

const quoteNumber = () => `QT${String(Date.now()).slice(-6)}${Math.floor(10 + Math.random() * 90)}`;

export function quoteSuppliers(db: Snapshot, items: { productId?: string }[], loc: string): string[] {
  const offering = new Set(items.flatMap(i => (i.productId ? liveOffers(db, i.productId).map(x => x.supplier.id) : [])));
  const verified = db.suppliers.filter(s => s.status === 'verified');
  const list = offering.size ? verified.filter(s => offering.has(s.id)).sort((a, b) => Number(serves(b, loc)) - Number(serves(a, loc))) : verified.filter(s => serves(s, loc));
  return list.slice(0, 50).map(s => s.id);
}

function ItemRow({ form, i, options, onRemove }: { form: UseFormReturn<Values, unknown, Values>; i: number; options: { value: string; label: string }[]; onRemove?: () => void }) {
  const { db } = useStore();
  const id = useId();
  const [productId, unit] = useWatch({ control: form.control, name: [`items.${i}.productId`, `items.${i}.unit`] });
  return <li className="rounded-xl border border-mc-line p-4">
    <div className="mb-2 flex items-center justify-between"><p className="text-sm font-bold">Item {i + 1}</p>{onRemove && <IconButton label={`Remove item ${i + 1}`} onClick={onRemove}><Trash2 size={16} /></IconButton>}</div>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="min-w-0"><label htmlFor={id} className="mb-1.5 block text-sm font-medium">Catalogue product</label>
        <select id={id} className="input" {...form.register(`items.${i}.productId`, { onChange: e => {
          const p = db.products.find(x => x.id === e.target.value);
          form.setValue(`items.${i}.name`, p?.name ?? '', { shouldValidate: !!p });
          if (p) form.setValue(`items.${i}.unit`, p.unit);
        } })}>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
      </div>
      <Field form={form} def={{ name: `items.${i}.name`, label: 'Material', placeholder: 'e.g. OPC 53 cement', disabled: !!productId }} />
      <Field form={form} def={{ name: `items.${i}.qty`, label: 'Quantity', type: 'number' }} />
      <Field key={productId ? 'fixed' : 'free'} form={form} def={productId ? { name: `items.${i}.unit`, label: 'Unit', disabled: true } : { name: `items.${i}.unit`, label: 'Unit', type: 'select', options: unitOptions(db, unit) }} />
    </div>
  </li>;
}

function QuoteForm({ from, productId, qty }: { from: string | null; productId: string | null; qty: number }) {
  const { db, user, cart, locationId, run } = useStore();
  const blank: Item = { productId: '', name: '', qty: 1, unit: unitOptions(db)[0].value };
  const toItem = (p: Product, n: number): Item => ({ productId: p.id, name: p.name, qty: n > 0 ? n : 1, unit: p.unit });
  const find = (id?: string) => db.products.find(p => p.id === id && p.active);

  const prefill: Item[] = [];
  if (from === 'cart') for (const c of cart.items) {
    const p = find(db.offers.find(o => o.id === c.offerId)?.productId);
    if (!p) continue;
    const ex = prefill.find(x => x.productId === p.id);
    if (ex) ex.qty += c.qty; else prefill.push(toItem(p, c.qty));
  } else if (productId) {
    const p = find(productId) ?? db.products.find(x => x.slug === productId && x.active);
    if (p) prefill.push(toItem(p, qty));
  }
  const missed = (from === 'cart' || productId) && !prefill.length;

  const defaults: Values = { items: prefill.length ? prefill.slice(0, MAX_ITEMS) : [blank], locationId: getLocation(locationId).id, requiredBy: isoDay(7), notes: '', name: user?.name ?? '', phone: user?.phone ?? '', email: user?.email ?? '' };
  const form = useZodForm(schema, defaults);
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' });
  const [items, loc] = useWatch({ control: form.control, name: ['items', 'locationId'] });
  const [done, setDone] = useState<Quotation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const options = productOptions(db);
  const reach = quoteSuppliers(db, items ?? [], loc).length;

  const submit = form.handleSubmit(async v => {
    setError(null);
    const supplierIds = quoteSuppliers(db, v.items, v.locationId);
    if (!supplierIds.length) { setError(`No verified suppliers currently serve ${getLocation(v.locationId).name}. Try a nearby location or pick a catalogue product.`); return; }
    const r = await run(api => api.create('quotations', {
      ...v, number: quoteNumber(), userId: user?.id ?? null, supplierIds, responses: [], status: 'open',
      items: v.items.map(i => ({ productId: i.productId || undefined, name: i.name, qty: i.qty, unit: i.unit })),
    }));
    if (r.ok) { setDone(r.data); window.scrollTo({ top: 0 }); } else setError(r.error);
  });

  if (done) return <Page><Card className="mx-auto max-w-xl p-8 text-center">
    <div role="status">
      <CheckCircle2 size={52} className="mx-auto text-mc-success" />
      <h1 className="mt-3 text-2xl font-extrabold">Quote request sent</h1>
      <p className="mt-4 text-sm text-mc-muted">Your reference number</p>
      <p className="text-2xl font-extrabold tracking-wide">{done.number}</p>
      <p className="mt-4 text-sm text-mc-muted">We sent your request for {plural(done.items.length, 'item')} in {getLocation(done.locationId).name}, needed by {date(done.requiredBy)}, to {plural(done.supplierIds.length, 'verified supplier')}.
        {done.userId ? ' You can compare responses in your account.' : ` Suppliers will contact you on ${done.phone} or ${done.email}.`}</p>
    </div>
    <div className="mt-6 flex flex-wrap justify-center gap-3">
      {done.userId ? <ButtonLink href="/account/quotes">View my quotes</ButtonLink> : <ButtonLink href="/products">Continue browsing</ButtonLink>}
      <Button variant="outline" onClick={() => { form.reset({ ...defaults, items: [blank] }); setDone(null); }}>Request another quote</Button>
    </div>
  </Card></Page>;

  return <Page>
    <PageHeader title="Request a quote" sub="Share your requirements and get bulk prices from verified suppliers." action={user && <ButtonLink href="/account/quotes" variant="outline">My quotes</ButtonLink>} />
    <form noValidate onSubmit={submit} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-5">
        {missed && <Notice>{from === 'cart' ? 'Your cart has no items to quote. Add materials below.' : 'We could not find that product. Add the materials you need below.'}</Notice>}
        <Panel title="Materials">
          <ul className="space-y-4">{fields.map((f, i) => <ItemRow key={f.id} form={form} i={i} options={options} onRemove={fields.length > 1 ? () => remove(i) : undefined} />)}</ul>
          <Button variant="outline" className="mt-4" disabled={fields.length >= MAX_ITEMS} onClick={() => append(blank)}><Plus size={16} />Add another item</Button>
        </Panel>
        <Panel title="Delivery details"><div className="grid gap-4 sm:grid-cols-2">
          <Field form={form} def={{ name: 'locationId', label: 'Delivery location', type: 'select', options: LOCATION_OPTIONS }} />
          <Field form={form} def={{ name: 'requiredBy', label: 'Required by', type: 'date' }} />
          <Field form={form} def={{ name: 'notes', label: 'Notes (optional)', type: 'textarea', full: true, placeholder: 'Preferred brands, phased delivery, site access…' }} />
        </div></Panel>
      </div>
      <Panel title="Your contact details" className="lg:sticky lg:top-36"><div className="space-y-4">
        {!user && <Notice tone="grey"><Link className="font-semibold underline" href={`/login?next=${encodeURIComponent(`/quote${from ? `?from=${from}` : productId ? `?product=${productId}&qty=${qty}` : ''}`)}`}>Sign in</Link> to compare and accept quotes online, or continue as a guest.</Notice>}
        <Field form={form} def={{ name: 'name', label: 'Name', autoComplete: 'name' }} />
        <Field form={form} def={{ name: 'phone', label: 'Mobile number', type: 'tel', autoComplete: 'tel-national' }} />
        <Field form={form} def={{ name: 'email', label: 'Email', type: 'email', autoComplete: 'email' }} />
        {reach > 0 && <p className="text-xs text-mc-muted">This request will go to {plural(reach, 'verified supplier')}.</p>}
        {error && <Notice tone="red">{error}</Notice>}
        <Button type="submit" size="lg" className="w-full" loading={form.formState.isSubmitting}>Send quote request</Button>
      </div></Panel>
    </form>
  </Page>;
}

function Gate() {
  const q = useSearchParams();
  const { ready, loadError, refresh, user } = useStore();
  if (!ready) return <Page><Loading /></Page>;
  if (loadError) return <Page><ErrorState message={loadError} retry={refresh} /></Page>;
  const n = Number(q.get('qty'));
  return <QuoteForm key={`${q.toString()}:${user?.id ?? ''}`} from={q.get('from')} productId={q.get('product')} qty={Number.isFinite(n) && n > 0 ? Math.min(n, 1e7) : 1} />;
}

export const QuotePage = () => <Suspense fallback={<Page><Loading /></Page>}><Gate /></Suspense>;
