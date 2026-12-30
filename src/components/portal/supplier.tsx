'use client';
import { Suspense, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, Boxes, Clock, FileText, IndianRupee, LayoutDashboard, Percent, Settings, ShieldCheck, ShoppingCart, Truck, Upload, Wallet } from 'lucide-react';
import { z } from 'zod';
import { COD_LIMIT, LOCATIONS } from '@shared/config';
import { isRevenue, label } from '@shared/orders';
import type { Supplier } from '@shared/types';
import { getApi } from '@/services';
import { useStore } from '@/state/store';
import { Badge, Button, ButtonLink, Card, DataTable, Empty, Loading, Notice, PageHeader, Panel, Stat, StatusBadge, btn } from '@/components/ui';
import { SchemaForm, rules } from '@/components/ui/form';
import { Guard } from '@/components/orders/shared';
import { env } from '@/lib/env';
import { date, errMsg, inr, inrShort, num } from '@/lib/format';
import { byMonth, byProduct, day, encodeDoc, inRange, isLow, isPending, net, newest, settlement, totals, type Range } from './analytics';
import { Cell, Chart, Docs, Err, Export, H, Info, RangeBar, Row, Stats, fromOpt, int, optNum, toOpt, useToday } from './kit';
import { SectionView, Shell, type Section } from './shell';
import { OrderDetail, OrderManager } from './orders';
import { DeliveryManager } from './deliveries';
import { BulkDiscounts, InventoryManager } from './inventory';
import { QuotationManager } from './quotations';

const Linkish = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="text-sm font-semibold underline-offset-2 hover:underline">{children}</Link>;

function Overview({ s }: { s: Supplier }) {
  const { db, unitLabel } = useStore();
  const today = useToday();
  const [open, setOpen] = useState<string | null>(null);
  const orders = newest(db.orders.filter(o => o.supplierId === s.id));
  const offers = db.offers.filter(o => o.supplierId === s.id);
  const low = offers.filter(isLow).sort((a, b) => a.stock - b.stock);
  const t = totals(orders);
  return <>
    <PageHeader title="Overview" sub={`Welcome back, ${s.contactName || s.name}.`} action={<ButtonLink href="/supplier/products">Manage products</ButtonLink>} />
    <Stats>
      <Stat label="Total orders" value={num(t.count)} icon={ShoppingCart} hint={`${orders.filter(o => o.status === 'delivered').length} delivered`} />
      <Stat label="Pending orders" value={num(orders.filter(isPending).length)} icon={Clock} hint={`${orders.filter(o => o.status === 'placed').length} awaiting acceptance`} />
      <Stat label="Revenue" value={inrShort(t.gross)} icon={IndianRupee} hint="Order value incl. GST & delivery" />
      <Stat label="Products listed" value={num(offers.length)} icon={Boxes} hint={`${offers.filter(o => o.active).length} active · ${num(offers.reduce((a, o) => a + o.stock, 0))} units in stock`} />
    </Stats>
    <div className="grid gap-6 xl:grid-cols-3">
      <div className="grid min-w-0 xl:col-span-2"><Chart title="Monthly revenue" data={byMonth(orders, today).map(m => ({ label: m.label, value: m.gross }))} action={<Linkish href="/supplier/reports">Reports</Linkish>} /></div>
      <Panel title={`Low-stock alerts (${low.length})`} action={<Linkish href="/supplier/products?filter=low">View all</Linkish>}>
        {low.length ? <ul className="space-y-3">{low.slice(0, 6).map(o => { const p = db.products.find(x => x.id === o.productId); return <li key={o.id} className="flex items-center justify-between gap-3 text-sm"><Cell main={p?.name} sub={`Alert at ${num(o.lowStockThreshold)}`} /><b className={o.stock ? 'whitespace-nowrap text-mc-amberText' : 'whitespace-nowrap text-mc-danger'}>{num(o.stock)} {unitLabel(p?.unit ?? '')}</b></li>; })}</ul>
          : <Empty icon={Boxes} title="Stock levels look healthy" />}
      </Panel>
    </div>
    <Panel className="mt-6" flush title="Recent transactions" action={<Linkish href="/supplier/orders">All orders</Linkish>}>
      {orders.length ? <div className="overflow-x-auto"><table className="table"><thead><tr>{['Order', 'Customer', 'Date', 'Payment', 'Status', 'Amount'].map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{orders.slice(0, 6).map(o => { const p = db.payments.find(x => x.id === o.paymentId); return <tr key={o.id}>
          <td><button className="font-semibold underline-offset-2 hover:underline" onClick={() => setOpen(o.id)}>{o.number}</button></td><td>{o.customerName}</td><td className="whitespace-nowrap">{date(o.createdAt)}</td>
          <td>{p ? <Row><span className="uppercase">{p.method}</span><StatusBadge status={p.status} /></Row> : '—'}</td><td><StatusBadge status={o.status} /></td><td className="font-semibold">{inr(o.total)}</td></tr>; })}</tbody></table></div>
        : <Empty title="No transactions yet" text="Orders from customers will show up here." />}
    </Panel>
    <OrderDetail id={open} onClose={() => setOpen(null)} />
  </>;
}

const bizSchema = z.object({
  name: rules.text('Business name', 2, 150), contactName: rules.text('Contact name'), phone: rules.phone, email: rules.email, gstin: rules.gstin,
  pan: z.string().trim().toUpperCase().regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Enter a valid 10-character PAN'), address: rules.text('Address', 5, 400), city: rules.text('City', 2, 100),
}).refine(v => v.gstin.slice(2, 12) === v.pan, { path: ['pan'], message: 'PAN must match characters 3–12 of your GSTIN' });

const VERIFY_TEXT: Record<Supplier['status'], ['amber' | 'red' | 'green' | 'grey', string]> = {
  draft: ['amber', 'Submit your business details and documents to start selling on MaterialsCart.'],
  pending: ['grey', 'Your application is under review.'],
  verified: ['green', `Your business is verified. To change these details, contact ${env.contactEmail}.`],
  rejected: ['red', 'Your application needs changes. Update the details below and submit again.'],
  suspended: ['red', `Your supplier account is suspended. Contact ${env.contactEmail} for help.`],
};

function Verification({ s }: { s: Supplier }) {
  const { run, toast } = useStore();
  const [docs, setDocs] = useState(s.documents);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const editable = s.status === 'draft' || s.status === 'rejected';
  const upload = async (files: File[]) => {
    setBusy(true); setErr('');
    const out = [...docs];
    for (const f of files.slice(0, 20 - docs.length)) {
      try { const d = encodeDoc(f.name, (await getApi().upload(f, f.name)).url); if (!out.includes(d)) out.push(d); } catch (e) { toast(errMsg(e), 'error'); }
    }
    setDocs(out); setBusy(false);
  };
  const [tone, text] = VERIFY_TEXT[s.status];
  return <>
    <PageHeader title="Business verification" sub="Verified suppliers appear in the storefront and can receive orders." />
    <div className="max-w-3xl space-y-6">
      <Notice tone={tone}><span className="mr-2"><StatusBadge status={s.status} /></span>{text}{s.verificationNote && <p className="mt-2"><b>Reviewer note:</b> {s.verificationNote}</p>}</Notice>
      <Panel title="Business details">
        {editable ? <SchemaForm schema={bizSchema} submit="Submit for verification"
          defaults={{ name: s.name, contactName: s.contactName, phone: s.phone, email: s.email, gstin: s.gstin, pan: s.pan, address: s.address, city: s.city }}
          fields={[{ name: 'name', label: 'Business name' }, { name: 'contactName', label: 'Contact person' }, { name: 'phone', label: 'Phone', type: 'tel' }, { name: 'email', label: 'Email', type: 'email' },
            { name: 'gstin', label: 'GSTIN', placeholder: '33AAAAA0000A1Z5' }, { name: 'pan', label: 'PAN', placeholder: 'AAAAA0000A' }, { name: 'address', label: 'Address', type: 'textarea', full: true }, { name: 'city', label: 'City' }]}
          onSubmit={async v => {
            if (busy) return setErr('Wait for uploads to finish.');
            if (!docs.length) return setErr('Upload at least one document, such as your GST certificate.');
            await run(api => api.update('suppliers', s.id, { ...v, documents: docs, status: 'pending' }), 'Submitted for verification');
          }}>
          <H>Documents</H>
          <p className="mb-3 text-xs text-mc-muted">GST certificate, trade licence or Udyam registration. PDF, PNG, JPG or WebP up to 5 MB.</p>
          <Docs docs={docs} onRemove={d => setDocs(docs.filter(x => x !== d))} />
          <Err>{err}</Err>
          {docs.length < 20 && <label className={btn('outline', 'sm', 'mt-3 cursor-pointer focus-within:ring-2 focus-within:ring-mc-ink')}><Upload size={14} />{busy ? 'Uploading…' : 'Upload documents'}
            <input type="file" multiple disabled={busy} accept="application/pdf,image/png,image/jpeg,image/webp" className="sr-only" onChange={e => { void upload([...(e.target.files ?? [])]); e.target.value = ''; }} /></label>}
        </SchemaForm> : <>
          <Info rows={[['Business name', s.name], ['Contact person', s.contactName], ['Phone', s.phone], ['Email', s.email], ['GSTIN', s.gstin], ['PAN', s.pan], ['Address', s.address], ['City', s.city]]} />
          <H>Documents</H><Docs docs={s.documents} /></>}
      </Panel>
    </div>
  </>;
}

function Reports({ s }: { s: Supplier }) {
  const { db, unitLabel } = useStore();
  const today = useToday();
  const [range, setRange] = useState<Range>({ from: '', to: '' });
  const orders = db.orders.filter(o => o.supplierId === s.id && inRange(o.createdAt, range));
  const t = totals(orders);
  const months = t.live ? byMonth(orders, today, range, 1) : [];
  const top = byProduct(orders);
  return <>
    <PageHeader title="Reports" sub="Sales exclude rejected, cancelled and returned orders." />
    <RangeBar value={range} onChange={setRange}>
      <Export name="sales-by-month" rows={[['Month', 'Orders', 'Revenue', 'Commission', 'Net'], ...months.map(m => [m.key, m.orders, m.gross, m.commission, m.net])]}>Monthly CSV</Export>
      <Export name="top-products" rows={[['Product', 'Quantity', 'Unit', 'Orders', 'Sales excl. GST'], ...top.map(g => [g.name, g.qty, unitLabel(g.unit ?? ''), g.count, g.value])]}>Products CSV</Export>
      <Export name="orders" rows={[['Order', 'Date', 'Customer', 'Status', 'Subtotal', 'Discount', 'GST', 'Delivery', 'Total', 'Commission'], ...newest(orders).map(o => [o.number, day(o.createdAt), o.customerName, label(o.status), o.subtotal, o.discount, o.tax, o.deliveryCharge, o.total, o.commission])]}>Orders CSV</Export>
    </RangeBar>
    <Stats>
      <Stat label="Revenue" value={inrShort(t.gross)} icon={IndianRupee} /><Stat label="Orders" value={num(t.live)} icon={ShoppingCart} />
      <Stat label="Average order" value={inrShort(t.live ? t.gross / t.live : 0)} icon={BarChart3} /><Stat label="Net after commission" value={inrShort(t.net)} icon={Wallet} />
    </Stats>
    <Chart title="Sales by month" data={months.map(m => ({ label: m.label, value: m.gross }))} />
    <h2 className="mb-3 mt-8 text-lg font-bold">Monthly breakdown</h2>
    <DataTable rows={[...months].reverse()} rowKey={m => m.key} pageSize={12} empty="No sales in this period" cols={[{ head: 'Month', cell: m => <b>{m.label}</b> }, { head: 'Orders', cell: m => m.orders }, { head: 'Revenue', cell: m => inr(m.gross) }, { head: 'Commission', cell: m => inr(m.commission) }, { head: 'Net', cell: m => <b>{inr(m.net)}</b> }]} />
    <h2 className="mb-3 mt-8 text-lg font-bold">Top products</h2>
    <DataTable rows={top} rowKey={g => g.id} search={g => g.name} empty="No product sales in this period" cols={[{ head: 'Product', cell: g => <b>{g.name}</b> }, { head: 'Quantity sold', cell: g => `${num(g.qty)} ${unitLabel(g.unit ?? '')}` }, { head: 'Orders', cell: g => g.count }, { head: 'Sales (excl. GST)', cell: g => <b>{inr(g.value)}</b> }]} />
  </>;
}

function Payments({ s }: { s: Supplier }) {
  const { db } = useStore();
  const orders = newest(db.orders.filter(o => o.supplierId === s.id && isRevenue(o)));
  const payouts = newest(db.payouts.filter(p => p.supplierId === s.id));
  const m = settlement(orders, payouts);
  return <>
    <PageHeader title="Payments" sub={`Commission rate ${s.commissionRate}% on order value before GST and delivery. Orders become payable once delivered.`}
      action={<Export name="settlements" rows={[['Order', 'Date', 'Status', 'Gross', 'Commission', 'Net'], ...orders.map(o => [o.number, day(o.createdAt), label(o.status), o.total, o.commission, net(o)])]} />} />
    <Stats>
      <Stat label="Gross sales" value={inrShort(m.gross)} icon={IndianRupee} hint="Delivered orders" />
      <Stat label="Commission" value={inrShort(m.commission)} icon={Percent} hint={`Current rate ${s.commissionRate}%`} />
      <Stat label="Net payable" value={inrShort(m.payable)} icon={Wallet} hint={`${inrShort(m.held)} more awaiting delivery`} />
      <Stat label="Balance due" value={inrShort(m.balance)} icon={Clock} hint={`${inrShort(m.paid)} paid${m.queued ? ` · ${inrShort(m.queued)} pending` : ''}`} />
    </Stats>
    <h2 className="mb-3 text-lg font-bold">Payouts</h2>
    <DataTable rows={payouts} rowKey={p => p.id} pageSize={5} empty="No payouts yet" cols={[{ head: 'Date', cell: p => date(p.createdAt) }, { head: 'Reference', cell: p => p.reference || '—' }, { head: 'Amount', cell: p => <b>{inr(p.amount)}</b> }, { head: 'Status', cell: p => <StatusBadge status={p.status} /> }]} />
    <h2 className="mb-3 mt-8 text-lg font-bold">Per-order settlement</h2>
    <DataTable rows={orders} rowKey={o => o.id} search={o => `${o.number} ${o.customerName}`} empty="No settlements yet" cols={[
      { head: 'Order', cell: o => <Cell main={o.number} sub={date(o.createdAt)} /> }, { head: 'Customer', cell: o => o.customerName },
      { head: 'Gross', cell: o => inr(o.total) }, { head: 'Commission', cell: o => <Cell main={inr(o.commission)} sub={`${o.commissionRate}%`} /> }, { head: 'Net', cell: o => <b>{inr(net(o))}</b> },
      { head: 'Settlement', cell: o => o.status === 'delivered' ? <Badge tone="green">Payable</Badge> : <Badge tone="amber">On hold</Badge> },
    ]} />
  </>;
}

const charge = (l: string) => rules.num(l, 0, 1e6);
const settingsSchema = z.object({ baseCharge: charge('Base charge'), perKm: charge('Per km charge'), perTonne: charge('Per tonne charge'), perCubicMetre: charge('Per m³ charge'), freeAbove: optNum('Free delivery threshold'), dispatchDays: int('Dispatch days', 0, 90), codAllowed: z.boolean() });

function SupplierSettings({ s }: { s: Supplier }) {
  const { run } = useStore();
  const [areas, setAreas] = useState(s.serviceAreas);
  const [err, setErr] = useState('');
  const pick = (a: string[]) => { setAreas(a); setErr(''); };
  return <>
    <PageHeader title="Settings" sub="Delivery pricing, service areas and payment options." />
    <Panel title="Delivery & payments" className="max-w-3xl">
      {s.status === 'suspended' ? <Notice tone="red">Settings cannot be changed while your account is suspended.</Notice> :
        <SchemaForm schema={settingsSchema} submit="Save settings" defaults={{ ...s.delivery, freeAbove: fromOpt(s.delivery.freeAbove), codAllowed: s.codAllowed }}
          fields={[{ name: 'baseCharge', label: 'Base charge (₹)', type: 'number', hint: 'Scaled by vehicle size' }, { name: 'perKm', label: 'Charge per km (₹)', type: 'number' },
            { name: 'perTonne', label: 'Charge per tonne (₹)', type: 'number' }, { name: 'perCubicMetre', label: 'Charge per m³ (₹)', type: 'number' },
            { name: 'freeAbove', label: 'Free delivery above (₹)', hint: 'Leave blank to always charge' }, { name: 'dispatchDays', label: 'Dispatch time (days)', type: 'number', step: '1' },
            { name: 'codAllowed', label: 'Accept cash on delivery', type: 'checkbox', full: true, hint: `Available on orders up to ${inr(COD_LIMIT)}` }]}
          onSubmit={async ({ codAllowed, freeAbove, ...d }) => {
            if (!areas.length) return setErr('Select at least one service area.');
            await run(api => api.update('suppliers', s.id, { codAllowed, serviceAreas: areas, delivery: { ...d, freeAbove: toOpt(freeAbove) } }), 'Settings saved');
          }}>
          <fieldset><legend className="mb-2 mt-4 text-sm font-bold">Service areas ({areas.length})</legend>
            <Row className="mb-3"><Button size="sm" variant="outline" onClick={() => pick(LOCATIONS.map(l => l.id))}>Select all</Button><Button size="sm" variant="outline" onClick={() => pick(LOCATIONS.filter(l => l.city === 'Coimbatore').map(l => l.id))}>Coimbatore only</Button><Button size="sm" variant="ghost" onClick={() => pick([])}>Clear</Button></Row>
            <div className="grid gap-2 sm:grid-cols-3">{LOCATIONS.map(l => <label key={l.id} className="flex items-center gap-2 rounded-lg border border-black/10 px-3 py-2 text-sm has-[:checked]:border-mc-ink">
              <input type="checkbox" className="h-4 w-4 accent-[#171717]" checked={areas.includes(l.id)} onChange={e => pick(e.target.checked ? [...areas, l.id] : areas.filter(a => a !== l.id))} />
              <span>{l.name}<span className="block text-xs text-mc-muted">{l.pincode} · {l.distanceKm} km</span></span></label>)}</div>
            <Err>{err}</Err></fieldset>
        </SchemaForm>}
    </Panel>
  </>;
}

function useSupplier() {
  const { db, user } = useStore();
  const s = db.suppliers.find(x => x.id === user?.supplierId);
  if (!s) return { s, sections: [] as Section[] };
  const id = s.id;
  const sections: Section[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, view: () => <Overview s={s} /> },
    { id: 'orders', label: 'Orders', icon: ShoppingCart, count: db.orders.filter(o => o.supplierId === id && (o.status === 'placed' || o.status === 'return_requested')).length, view: () => <OrderManager supplierId={id} /> },
    { id: 'deliveries', label: 'Deliveries', icon: Truck, view: () => <DeliveryManager supplierId={id} /> },
    { id: 'products', label: 'Products & inventory', icon: Boxes, view: () => <Suspense fallback={<Loading />}><InventoryManager supplierId={id} /></Suspense> },
    { id: 'discounts', label: 'Bulk discounts', icon: Percent, view: () => <BulkDiscounts supplierId={id} /> },
    { id: 'quotations', label: 'Quotations', icon: FileText, count: db.quotations.filter(q => q.supplierIds.includes(id) && ['open', 'quoted'].includes(q.status) && !q.responses.some(r => r.supplierId === id)).length, view: () => <QuotationManager supplierId={id} /> },
    { id: 'reports', label: 'Reports', icon: BarChart3, view: () => <Reports s={s} /> },
    { id: 'payments', label: 'Payments', icon: Wallet, view: () => <Payments s={s} /> },
    { id: 'verification', label: 'Verification', icon: ShieldCheck, view: () => <Verification key={s.status} s={s} /> },
    { id: 'settings', label: 'Settings', icon: Settings, view: () => <SupplierSettings s={s} /> },
  ];
  return { s, sections };
}

const BANNER: Partial<Record<Supplier['status'], string>> = {
  draft: 'Your business is not verified yet. You can prepare products now; they go live once you are verified.',
  pending: 'Verification is under review. You can keep preparing products; they go live once approved.',
  rejected: 'Your verification was rejected. Update your details and resubmit. You can still prepare products.',
  suspended: 'Your supplier account is suspended and your products are hidden from customers.',
};

function Frame({ children }: { children: ReactNode }) {
  const { s, sections } = useSupplier();
  const path = usePathname();
  const msg = s && path !== '/supplier/verification' && BANNER[s.status];
  return <Shell base="/supplier" title="Supplier portal" subtitle={s?.name} sections={sections}
    banner={msg && <Notice tone={s.status === 'rejected' || s.status === 'suspended' ? 'red' : 'amber'}><span className="flex flex-wrap items-center justify-between gap-2"><span>{msg}</span><Link href="/supplier/verification" className="font-bold underline">{s.status === 'draft' ? 'Complete verification' : 'View verification'}</Link></span></Notice>}>
    {s ? children : <Card><Empty icon={ShieldCheck} title="No supplier profile found" text={`Contact ${env.contactEmail} to link your account to a business.`} /></Card>}
  </Shell>;
}

export const SupplierShell = ({ children }: { children: ReactNode }) => <Guard roles={['supplier']} as="supplier"><Frame>{children}</Frame></Guard>;
export function SupplierSection({ id }: { id?: string }) { return <SectionView base="/supplier" sections={useSupplier().sections} id={id} />; }
