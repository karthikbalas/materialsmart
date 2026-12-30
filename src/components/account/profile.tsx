'use client';
import Link from 'next/link';
import { FileText, HardHat, Heart, IndianRupee, Package } from 'lucide-react';
import { z } from 'zod';
import { toListing, type Listing } from '@shared/catalog';
import { homeFor } from '@shared/config';
import { label, isRevenue } from '@shared/orders';
import { ProductGrid } from '@/components/catalog/product-card';
import { Button, ButtonLink, Card, Empty, Notice, PageHeader, Panel, Stat } from '@/components/ui';
import { SchemaForm, rules } from '@/components/ui/form';
import { date, inrShort } from '@/lib/format';
import { useAddresses } from './addresses';
import { AddressText, Info, plural, useAccount, useAction } from './common';
import { OrderRow, isActive } from './orders';

const more = (href: string, text = 'View all') => <Link href={href} className="text-sm font-semibold underline-offset-2 hover:underline">{text}</Link>;

export function OverviewPage() {
  const { db, user, mine } = useAccount();
  const orders = mine(db.orders), projects = mine(db.projects);
  const quotes = mine(db.quotations).filter(q => q.status === 'open' || q.status === 'quoted');
  const tickets = mine(db.tickets).filter(t => t.status !== 'resolved');
  const addr = useAddresses()[0];
  const home = homeFor(user.role);
  const ready = quotes.filter(q => q.responses.length).length;

  return <div className="space-y-6">
    <PageHeader title={`Hello, ${user.name.split(' ')[0]}`} sub={user.company || 'Here is what is happening with your account.'} action={<ButtonLink href="/products">Shop materials</ButtonLink>} />
    {home !== '/account' && <Notice tone="grey">This is your personal buying account. <Link href={home} className="font-semibold underline">Go to your {user.role === 'supplier' ? 'supplier portal' : 'admin console'}</Link></Notice>}
    {ready > 0 && <Notice tone="green"><Link href="/account/quotes" className="font-semibold underline">{plural(ready, 'quote request')} {ready === 1 ? 'has' : 'have'} supplier responses waiting for you.</Link></Notice>}
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Stat label="Active orders" value={orders.filter(isActive).length} icon={Package} hint={`${orders.length} in total`} />
      <Stat label="Total spent" value={inrShort(orders.filter(isRevenue).reduce((a, o) => a + o.total, 0))} icon={IndianRupee} />
      <Link href="/account/projects" className="[&>div]:h-full"><Stat label="Projects" value={projects.length} icon={HardHat} /></Link>
      <Link href="/account/quotes" className="[&>div]:h-full"><Stat label="Open quotes" value={quotes.length} icon={FileText} /></Link>
    </div>
    <Panel title="Recent orders" action={orders.length > 0 && more('/account/orders')} flush>
      {orders.length ? <div className="divide-y divide-black/[.06]">{orders.slice(0, 4).map(o => <OrderRow key={o.id} o={o} />)}</div>
        : <Empty icon={Package} title="No orders yet" text="Browse materials from verified suppliers near you." action={<ButtonLink href="/products" variant="outline">Browse products</ButtonLink>} />}
    </Panel>
    <div className="grid gap-5 md:grid-cols-2">
      <Panel title="Default address" action={more('/account/addresses', 'Manage')}>
        {addr ? <AddressText a={addr} /> : <p className="text-sm text-mc-muted">You have not saved an address yet.</p>}
      </Panel>
      <Panel title="Quick links">
        <div className="grid gap-2 text-sm">
          {more('/planner', 'Plan a project with the estimator')}
          {more('/quote', 'Request a bulk quote')}
          {more('/account/wishlist', `Wishlist (${user.wishlist.length})`)}
          {more('/account/support', tickets.length ? `Support (${plural(tickets.length, 'open ticket')})` : 'Contact support')}
        </div>
      </Panel>
    </div>
  </div>;
}

const profileSchema = (biz: boolean) => z.object({
  name: rules.text('Name'), phone: rules.phone,
  company: biz ? rules.text('Company name') : rules.opt(120), gstin: rules.optGstin,
});

export function ProfilePage() {
  const { user, run } = useAccount();
  const biz = user.role === 'contractor' || user.role === 'supplier';
  return <>
    <PageHeader title="Profile" sub="Keep your contact and billing details up to date." />
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
      <Panel title="Personal details">
        <SchemaForm schema={profileSchema(biz)} submit="Save changes"
          defaults={{ name: user.name, phone: user.phone, company: user.company ?? '', gstin: user.gstin ?? '' }}
          fields={[
            { name: 'name', label: 'Full name', autoComplete: 'name' },
            { name: 'phone', label: 'Mobile number', type: 'tel', autoComplete: 'tel-national' },
            { name: 'company', label: biz ? 'Company name' : 'Company name (optional)', autoComplete: 'organization' },
            { name: 'gstin', label: 'GSTIN (optional)', placeholder: '33ABCDE1234F1Z5' },
          ]}
          onSubmit={v => run(api => api.update('users', user.id, v), 'Profile updated')} />
      </Panel>
      <Panel title="Account"><Info rows={[['Email', user.email], ['Type', label(user.role)], ['Member since', date(user.createdAt)]]} />
        <p className="mt-4 text-xs text-mc-muted">Need to change your email? <Link href="/account/support" className="underline">Contact support</Link>.</p></Panel>
    </div>
  </>;
}

export function WishlistPage() {
  const { db, user, locationId } = useAccount();
  const { busy, act } = useAction();
  const rows = user.wishlist.map(id => {
    const p = db.products.find(x => x.id === id);
    return { id, p, l: p?.active ? toListing(db, p, locationId) : null };
  });
  const live = rows.map(r => r.l).filter((l): l is Listing => !!l);
  const gone = rows.filter(r => !r.l);
  return <>
    <PageHeader title="Wishlist" sub={rows.length ? `${plural(rows.length, 'saved item')}. Tap the heart to remove one.` : undefined} />
    {!rows.length && <Card><Empty icon={Heart} title="Your wishlist is empty" text="Tap the heart on any product to save it for later." action={<ButtonLink href="/products">Browse products</ButtonLink>} /></Card>}
    <ProductGrid items={live} cols="lg:grid-cols-3 xl:grid-cols-4" />
    {gone.length > 0 && <Card className="mt-5 divide-y divide-black/[.06]">{gone.map(g => <div key={g.id} className="flex items-center justify-between gap-3 p-4 text-sm">
      <div><p className="font-semibold">{g.p?.name ?? 'Removed product'}</p><p className="text-mc-muted">Currently unavailable</p></div>
      <Button size="sm" variant="outline" loading={busy === g.id} disabled={!!busy} onClick={() => act(g.id, api => api.update('users', user.id, { wishlist: user.wishlist.filter(x => x !== g.id) }), 'Removed from wishlist')}>Remove</Button>
    </div>)}</Card>}
  </>;
}
