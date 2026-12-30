'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { z } from 'zod';
import { CheckCircle2, ChevronDown, Mail, MapPin, MessageCircle, Phone, Search, ShoppingCart } from 'lucide-react';
import { categoryHref, searchCatalog } from '@shared/catalog';
import { VEHICLES } from '@shared/config';
import { env } from '@/lib/env';
import { useStore } from '@/state/store';
import { Button, ButtonLink, Card, Empty, Img, Page, PageHeader, Panel } from '@/components/ui';
import { SchemaForm, rules } from '@/components/ui/form';
import { inr, num } from '@/lib/format';

export function CategoriesPage() {
  const { db } = useStore();
  const top = db.categories.filter(c => !c.parentId && c.active).sort((a, b) => a.order - b.order);
  return <Page><PageHeader title="All categories" sub="Browse construction materials by category." />
    {!top.length ? <Card><Empty title="No categories available" /></Card> : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{top.map(c => <Card key={c.id} className="flex gap-4 p-4">
      <Link href={categoryHref(db, c)} className="shrink-0"><Img src={c.image} alt={c.name} sizes="112px" className="h-28 w-28 rounded-xl" /></Link>
      <div className="min-w-0"><h2 className="font-bold"><Link href={categoryHref(db, c)} className="hover:underline">{c.name}</Link></h2><p className="text-xs text-mc-muted">{db.products.filter(p => p.active && p.categoryId === c.id).length} products</p>
        <ul className="mt-2 space-y-1 text-sm text-mc-muted">{db.categories.filter(s => s.parentId === c.id && s.active).map(s => <li key={s.id}><Link href={categoryHref(db, s)} className="hover:text-mc-ink hover:underline">{s.name}</Link></li>)}</ul></div></Card>)}</div>}
  </Page>;
}

export function BulkPage() {
  const { db, locationId, unitLabel, addToCart } = useStore();
  const [cat, setCat] = useState('');
  const deals = useMemo(() => searchCatalog(db, { category: cat || undefined, availableOnly: true, pageSize: 500 }, locationId).items.flatMap(l => {
    const t = [...l.offer.bulkTiers].filter(t => t.minQty <= l.offer.stock).sort((a, b) => a.price - b.price)[0];
    return t ? [{ l, t, save: Math.round((1 - t.price / l.offer.price) * 100) }] : [];
  }).slice(0, 24), [db, cat, locationId]);
  return <Page>
    <div className="mb-8 grid overflow-hidden rounded-3xl bg-mc-ink text-white md:grid-cols-2"><div className="p-8 sm:p-12"><h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Bulk orders, better rates</h1><p className="mt-3 max-w-md text-neutral-300">Volume pricing applies automatically in your cart. For project-scale or phased requirements, get competing quotes from verified suppliers.</p><div className="mt-6 flex flex-wrap gap-3"><ButtonLink href="/quote" size="lg">Request a bulk quote</ButtonLink><ButtonLink href="/register?as=contractor" size="lg" variant="outline">Contractor account</ButtonLink></div></div><Img src="/images/truck.jpg" alt="Delivery truck" sizes="50vw" className="min-h-56" /></div>
    <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-5">{VEHICLES.map(v => <Card key={v.type} className="p-4"><p className="font-bold">{v.type}</p><p className="text-xs text-mc-muted">Up to {num(v.maxKg / 1000)} t · {v.maxM3} m³</p></Card>)}</div>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-extrabold">Bulk deals near you</h2><select aria-label="Filter by category" className="input !w-auto" value={cat} onChange={e => setCat(e.target.value)}><option value="">All categories</option>{db.categories.filter(c => !c.parentId && c.active).map(c => <option key={c.id} value={c.slug}>{c.name}</option>)}</select></div>
    {!deals.length ? <Card><Empty title="No bulk deals available here" action={<ButtonLink href="/quote">Request a quote</ButtonLink>} /></Card> :
      <Card className="overflow-x-auto"><table className="table"><thead><tr><th>Product</th><th>Supplier</th><th>List price</th><th>Bulk price</th><th>Quantity</th><th /></tr></thead><tbody>{deals.map(({ l, t, save }) => <tr key={l.offer.id}>
        <td><Link href={`/product/${l.product.slug}?offer=${l.offer.id}`} className="flex min-w-52 items-center gap-3 font-semibold hover:underline"><Img src={l.product.images[0]} alt="" sizes="48px" className="h-11 w-11 shrink-0 rounded-lg" />{l.product.name}</Link></td><td>{l.supplier.name}</td><td className="text-mc-muted line-through">{inr(l.offer.price)}</td><td className="whitespace-nowrap font-bold">{inr(t.price)} <span className="text-xs text-mc-success">−{save}%</span></td><td className="whitespace-nowrap">{num(t.minQty)}+ {unitLabel(l.product.unit)}</td><td><Button size="sm" onClick={() => addToCart(l.offer.id, t.minQty)}><ShoppingCart size={14} />Add {num(t.minQty)}</Button></td></tr>)}</tbody></table></Card>}
  </Page>;
}

const FAQS: [string, string, string][] = [
  ['Orders', 'Why is my cart split by supplier?', 'Each supplier stocks, prices and delivers its own items. One checkout creates a separate order and invoice per supplier so you can track each delivery.'],
  ['Orders', 'How do I cancel an order?', 'Open My Orders and choose Cancel. You can cancel any time before the order is dispatched.'],
  ['Orders', 'What is a minimum order quantity?', 'Suppliers set a minimum quantity for materials such as cement, steel and sand because of transport costs.'],
  ['Delivery', 'How are delivery charges calculated?', 'Charges depend on distance, total weight and volume, the vehicle required and each supplier’s rates. Many suppliers waive charges above an order value.'],
  ['Delivery', 'Can I schedule delivery?', 'Yes. Choose a delivery date and standard or express service during checkout.'],
  ['Payments', 'Which payment methods are accepted?', 'UPI, credit and debit cards, net banking, and cash on delivery for eligible orders where the supplier allows it.'],
  ['Payments', 'How long do refunds take?', 'Refunds are initiated as soon as a cancellation or return is approved. You can track progress on the order page. Banks usually take 5–7 working days.'],
  ['Payments', 'Do prices include GST?', 'Listed prices exclude GST. Estimated GST is shown in your cart and on the invoice.'],
  ['Returns', 'What can I return?', 'Raise a return within 7 days of delivery for damaged, incorrect or defective material. Opened cement, tinted paint and cut-to-size items may not be eligible.'],
  ['Partners', 'How do I sell on MaterialsCart?', 'Register as a supplier, submit your GST and business documents, and start listing once our team verifies your account.'],
  ['AI assistant', 'How accurate are the estimates?', 'Estimates use common thumb rules for early budgeting. Always confirm quantities and structural specifications with your engineer.'],
];

export function HelpPage() {
  const { openAi } = useStore(); const [q, setQ] = useState('');
  const list = FAQS.filter(f => f.join(' ').toLowerCase().includes(q.toLowerCase()));
  return <Page className="max-w-4xl"><PageHeader title="Help centre" sub="Answers about orders, delivery, payments and returns." />
    <div className="relative mb-6"><Search size={18} className="absolute left-4 top-3.5 text-mc-steel" /><input type="search" aria-label="Search help" placeholder="Search help articles" value={q} onChange={e => setQ(e.target.value)} className="input !min-h-12 !pl-11" /></div>
    <Card className="divide-y divide-black/[.06] px-5">{list.length ? list.map(([t, qq, a]) => <details key={qq} className="group py-4"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold"><span><span className="mb-0.5 block text-xs font-medium text-mc-muted">{t}</span>{qq}</span><ChevronDown size={18} className="shrink-0 transition-transform group-open:rotate-180" /></summary><p className="mt-2 text-sm leading-6 text-neutral-700">{a}</p></details>) : <Empty title="No articles found" text="Our support team can help directly." />}</Card>
    <div className="mt-6 flex flex-wrap gap-3"><Button onClick={() => openAi()}><MessageCircle size={16} />Ask the assistant</Button><ButtonLink href="/account/support" variant="outline">My support tickets</ButtonLink><ButtonLink href="/contact" variant="outline">Contact us</ButtonLink><ButtonLink href="/account/orders" variant="outline">Track an order</ButtonLink></div>
  </Page>;
}

const contact = z.object({ name: rules.text('Name'), email: rules.email, subject: rules.text('Subject', 4), message: rules.text('Message', 10, 2000) });
export function ContactPage() {
  const { user, run } = useStore(); const [sent, setSent] = useState(false);
  return <Page className="max-w-5xl"><PageHeader title="Contact us" sub="Questions about an order, a project or partnering with us? Send a message." />
    <div className="grid items-start gap-6 md:grid-cols-[1fr_300px]">
      <Card className="p-6">{sent ? <Empty icon={CheckCircle2} title="Message received" text="Our support team will reply by email, usually within one working day." action={<Button variant="outline" onClick={() => setSent(false)}>Send another message</Button>} />
        : <SchemaForm key={user?.id ?? 'g'} schema={contact} defaults={{ name: user?.name ?? '', email: user?.email ?? '', subject: '', message: '' }} submit="Send message"
          fields={[{ name: 'name', label: 'Name', autoComplete: 'name' }, { name: 'email', label: 'Email', type: 'email', autoComplete: 'email' }, { name: 'subject', label: 'Subject', full: true }, { name: 'message', label: 'Message', type: 'textarea', full: true }]}
          onSubmit={async v => { const r = await run(api => api.create('tickets', { userId: user?.id ?? null, name: v.name, email: v.email, subject: v.subject, status: 'open', priority: 'normal', messages: [{ from: 'customer', text: v.message, at: new Date().toISOString() }] })); if (r.ok) setSent(true); }} />}</Card>
      <Panel title="Reach us"><ul className="space-y-4 text-sm"><li className="flex gap-3"><Mail size={18} className="shrink-0" /><a className="break-all hover:underline" href={`mailto:${env.contactEmail}`}>{env.contactEmail}</a></li>{env.contactPhone && <li className="flex gap-3"><Phone size={18} /><a href={`tel:${env.contactPhone}`}>{env.contactPhone}</a></li>}<li className="flex gap-3"><MapPin size={18} className="shrink-0" />Coimbatore, Tamil Nadu, India<br /></li><li className="text-mc-muted">Monday to Saturday, 9:00 am – 7:00 pm IST</li></ul></Panel>
    </div></Page>;
}
