'use client';
import { Suspense, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Boxes, ClipboardCheck, CreditCard, FileText, FolderTree, HardHat, IndianRupee, LayoutDashboard, LifeBuoy, MessagesSquare, Package, Percent, ShieldCheck, ShoppingCart, Star, Store, Ticket, Truck, Users } from 'lucide-react';
import { can } from '@shared/config';
import { isRevenue, label } from '@shared/orders';
import { useStore } from '@/state/store';
import { usePro } from '@/state/professionals';
import { Empty, Loading, PageHeader, Panel, Stat, StatusBadge } from '@/components/ui';
import { Guard } from '@/components/orders/shared';
import { date, inr, inrShort, num } from '@/lib/format';
import { byCategory, byMonth, bySupplier, day, inRange, newest, supplierName, totals, type Range } from './analytics';
import { Breakdown, Chart, Export, Filter, RangeBar, Stats, useToday } from './kit';
import { SectionView, Shell, type Section } from './shell';
import { OrderDetail, OrderManager } from './orders';
import { DeliveryManager } from './deliveries';
import { InventoryManager } from './inventory';
import { QuotationManager } from './quotations';
import { Customers, Suppliers, Support, Team, isCustomer } from './admin-people';
import { Categories, Products } from './admin-catalog';
import { Commissions, Coupons, Payments } from './admin-finance';
import { ContractorEnquiries, ContractorReviews, Contractors, ProjectVerifications } from './admin-professionals';
import type { ProSnapshot } from '@shared/professionals';

const proQueue = (pro: ProSnapshot) => ({
  contractors: pro.contractors.filter(c => c.status === 'pending').length,
  projects: pro.constructionProjects.filter(p => p.stage !== 'verified' && p.stage !== 'rejected').length,
  reviews: pro.customerReviews.filter(r => r.status === 'pending').length,
  disputes: pro.reviewModerations.filter(m => m.kind === 'dispute' && m.status === 'open').length,
});

function Analytics() {
  const { db, user } = useStore();
  const pros = proQueue(usePro().pro);
  const today = useToday();
  const [range, setRange] = useState<Range>({ from: '', to: '' });
  const [metric, setMetric] = useState('gross');
  const [open, setOpen] = useState<string | null>(null);
  const orders = newest(db.orders.filter(o => inRange(o.createdAt, range)));
  const t = totals(orders);
  const months = t.live ? byMonth(orders, today, range) : [];
  const cats = byCategory(db, orders), sups = bySupplier(db, orders);
  // Some roles cannot list users, so fall back to buyers seen in orders.
  const registered = db.users.filter(isCustomer).length;
  const buyers = new Set(orders.map(o => o.userId)).size;
  const queue = [
    { href: '/admin/suppliers', perm: 'suppliers' as const, text: 'Suppliers awaiting verification', n: db.suppliers.filter(s => s.status === 'pending').length },
    { href: '/admin/orders', perm: 'orders' as const, text: 'Orders awaiting acceptance', n: db.orders.filter(o => o.status === 'placed').length },
    { href: '/admin/orders', perm: 'orders' as const, text: 'Open return requests', n: db.orders.filter(o => o.status === 'return_requested').length },
    { href: '/admin/support', perm: 'support' as const, text: 'Unresolved support tickets', n: db.tickets.filter(x => x.status !== 'resolved').length },
    { href: '/admin/contractors', perm: 'professionals' as const, text: 'Contractors awaiting verification', n: pros.contractors },
    { href: '/admin/project-verification', perm: 'project_verification' as const, text: 'Contractor projects to verify', n: pros.projects },
    { href: '/admin/contractor-reviews', perm: 'review_moderation' as const, text: 'Contractor reviews and disputes', n: pros.reviews + pros.disputes },
  ].filter(q => q.n && can(user?.role, q.perm));

  return <>
    <PageHeader title="Overview" sub="Marketplace performance. GMV and commission exclude rejected, cancelled and returned orders." />
    <RangeBar value={range} onChange={setRange}>
      <Export name="revenue-by-month" rows={[['Month', 'Orders', 'GMV', 'Commission', 'Supplier net'], ...months.map(m => [m.key, m.orders, m.gross, m.commission, m.net])]}>Revenue CSV</Export>
      <Export name="revenue-by-order" rows={[['Order', 'Date', 'Customer', 'Supplier', 'Status', 'Subtotal', 'Discount', 'GST', 'Delivery', 'GMV', 'Commission %', 'Commission'],
        ...orders.filter(isRevenue).map(o => [o.number, day(o.createdAt), o.customerName, supplierName(db, o.supplierId), label(o.status), o.subtotal, o.discount, o.tax, o.deliveryCharge, o.total, o.commissionRate, o.commission])]}>Orders CSV</Export>
    </RangeBar>
    <Stats>
      <Stat label="GMV" value={inrShort(t.gross)} icon={IndianRupee} hint={`Avg. order ${inrShort(t.live ? t.gross / t.live : 0)}`} />
      <Stat label="Commission revenue" value={inrShort(t.commission)} icon={Percent} hint={`${t.gross ? ((t.commission / t.gross) * 100).toFixed(1) : 0}% of GMV`} />
      <Stat label="Orders" value={num(t.count)} icon={ShoppingCart} hint={`${t.count - t.live} cancelled, rejected or returned`} />
      <Stat label="Customers" value={num(registered || buyers)} icon={Users} hint={registered ? `${buyers} ordered in this period` : 'Ordered in this period'} />
    </Stats>
    {queue.length > 0 && <div className="mb-6 flex flex-wrap gap-2">{queue.map(q => <Link key={q.text} href={q.href} className="rounded-full border border-black/10 bg-white px-4 py-2 text-sm hover:border-mc-ink">{q.text}: <b>{q.n}</b></Link>)}</div>}
    <Chart title={metric === 'gross' ? 'Monthly GMV' : 'Monthly commission'} data={months.map(m => ({ label: m.label, value: metric === 'gross' ? m.gross : m.commission }))}
      action={<Filter label="Chart metric" value={metric} onChange={setMetric} options={[{ value: 'gross', label: 'GMV' }, { value: 'commission', label: 'Commission' }]} />} />
    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      <Breakdown title="Sales by category" rows={cats} note={g => `${g.count} order line${g.count === 1 ? '' : 's'} · excl. GST`}
        action={<Export small name="sales-by-category" rows={[['Category', 'Order lines', 'Sales excl. GST'], ...cats.map(g => [g.name, g.count, g.value])]}>CSV</Export>} />
      <Breakdown title="Sales by supplier" rows={sups} note={g => `${g.count} order${g.count === 1 ? '' : 's'} · ${inrShort(g.extra)} commission`}
        action={<Export small name="sales-by-supplier" rows={[['Supplier', 'Orders', 'GMV', 'Commission'], ...sups.map(g => [g.name, g.count, g.value, g.extra])]}>CSV</Export>} />
    </div>
    <Panel className="mt-6" flush title="Recent orders" action={can(user?.role, 'orders') && <Link href="/admin/orders" className="text-sm font-semibold hover:underline">All orders</Link>}>
      {orders.length ? <div className="overflow-x-auto"><table className="table"><thead><tr>{['Order', 'Customer', 'Supplier', 'Date', 'Status', 'Total'].map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{orders.slice(0, 6).map(o => <tr key={o.id}><td><button className="font-semibold hover:underline" onClick={() => setOpen(o.id)}>{o.number}</button></td><td>{o.customerName}</td><td>{supplierName(db, o.supplierId)}</td><td className="whitespace-nowrap">{date(o.createdAt)}</td><td><StatusBadge status={o.status} /></td><td className="font-semibold">{inr(o.total)}</td></tr>)}</tbody></table></div>
        : <Empty title="No orders in this period" />}
    </Panel>
    <OrderDetail id={open} onClose={() => setOpen(null)} />
  </>;
}

function useSections(): Section[] {
  const { db } = useStore();
  const { pro } = usePro();
  const pros = proQueue(pro);
  return [
    { id: 'analytics', label: 'Overview', icon: LayoutDashboard, perm: 'analytics', view: () => <Analytics /> },
    { id: 'orders', label: 'Orders', icon: ShoppingCart, perm: 'orders', count: db.orders.filter(o => o.status === 'placed' || o.status === 'return_requested').length, view: () => <OrderManager /> },
    { id: 'deliveries', label: 'Deliveries', icon: Truck, perm: 'deliveries', view: () => <DeliveryManager /> },
    { id: 'quotations', label: 'Quotations', icon: FileText, perm: 'quotations', view: () => <QuotationManager /> },
    { id: 'customers', label: 'Customers', icon: Users, perm: 'customers', view: () => <Customers /> },
    { id: 'suppliers', label: 'Suppliers', icon: Store, perm: 'suppliers', count: db.suppliers.filter(s => s.status === 'pending').length, view: () => <Suppliers /> },
    { id: 'contractors', label: 'Contractors', icon: HardHat, perm: 'professionals', count: pros.contractors, view: () => <Contractors /> },
    { id: 'project-verification', label: 'Project verification', icon: ClipboardCheck, perm: 'project_verification', count: pros.projects, view: () => <ProjectVerifications /> },
    { id: 'contractor-reviews', label: 'Contractor reviews', icon: Star, perm: 'review_moderation', count: pros.reviews + pros.disputes, view: () => <ContractorReviews /> },
    { id: 'contractor-enquiries', label: 'Contractor enquiries', icon: MessagesSquare, perm: 'professionals', view: () => <ContractorEnquiries /> },
    { id: 'products', label: 'Products', icon: Package, perm: 'catalogue', view: () => <Products /> },
    { id: 'categories', label: 'Categories', icon: FolderTree, perm: 'catalogue', view: () => <Categories /> },
    { id: 'inventory', label: 'Inventory', icon: Boxes, perm: 'inventory', view: () => <Suspense fallback={<Loading />}><InventoryManager /></Suspense> },
    { id: 'payments', label: 'Payments', icon: CreditCard, perm: 'payments', view: () => <Payments /> },
    { id: 'commissions', label: 'Commissions', icon: Percent, perm: 'commissions', view: () => <Commissions /> },
    { id: 'coupons', label: 'Coupons', icon: Ticket, perm: 'coupons', view: () => <Coupons /> },
    { id: 'support', label: 'Support', icon: LifeBuoy, perm: 'support', home: true, count: db.tickets.filter(t => t.status === 'open').length, view: () => <Support /> },
    { id: 'team', label: 'Team', icon: ShieldCheck, perm: 'team', view: () => <Team /> },
  ];
}

function Frame({ children }: { children: ReactNode }) {
  return <Shell base="/admin" title="Admin dashboard" sections={useSections()}>{children}</Shell>;
}
export const AdminShell = ({ children }: { children: ReactNode }) => <Guard roles={['admin', 'ops', 'support']} as="admin"><Frame>{children}</Frame></Guard>;
export function AdminSection({ id }: { id?: string }) { return <SectionView base="/admin" sections={useSections()} id={id} />; }
