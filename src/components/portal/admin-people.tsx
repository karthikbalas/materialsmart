'use client';
import { useState } from 'react';
import { Check, Minus } from 'lucide-react';
import { z } from 'zod';
import { ROLE_PERMISSIONS, can, getLocation, isStaff } from '@shared/config';
import { label } from '@shared/orders';
import type { Role, Supplier, Ticket, User } from '@shared/types';
import { useStore } from '@/state/store';
import { Badge, Button, Card, DataTable, Empty, Modal, Notice, PageHeader, Panel, Rating, StatusBadge, Tabs } from '@/components/ui';
import { SchemaForm, rules } from '@/components/ui/form';
import { cx, date, dateTime, inr } from '@/lib/format';
import { newest, totals } from './analytics';
import { Cell, Docs, Filter, H, Info, Row, opts, useConfirm } from './kit';
import { OrderDetail } from './orders';

const roleName = (r: Role) => (r === 'ops' ? 'Operations' : label(r));
export const isCustomer = (u: User) => u.role === 'customer' || u.role === 'contractor';

export function Customers() {
  const { db, run, user } = useStore();
  const { ask, dialog } = useConfirm();
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [order, setOrder] = useState<string | null>(null);
  const rows = newest(db.users.filter(isCustomer)).filter(u => (!type || u.role === type) && (!status || u.status === status))
    .map(u => { const orders = newest(db.orders.filter(o => o.userId === u.id)); return { u, orders, spend: totals(orders).gross }; });
  const cur = db.users.find(u => u.id === open);
  const curOrders = newest(db.orders.filter(o => o.userId === open));
  const toggle = (u: User) => user?.role !== 'admin' ? null : u.status === 'active'
    ? <Button size="sm" variant="danger" onClick={() => ask({ title: `Suspend ${u.name}?`, text: 'They will be signed out and unable to sign in until reactivated.', confirm: 'Suspend', run: () => run(api => api.update('users', u.id, { status: 'suspended' }), 'Customer suspended') })}>Suspend</Button>
    : <Button size="sm" variant="dark" onClick={() => ask({ title: `Activate ${u.name}?`, text: 'They will be able to sign in and place orders again.', confirm: 'Activate', run: () => run(api => api.update('users', u.id, { status: 'active' }), 'Customer activated') })}>Activate</Button>;
  return <>
    <PageHeader title="Customers" sub="Homeowners and contractors buying on MaterialsCart." />
    <DataTable rows={rows} rowKey={r => r.u.id} empty="No customers found" search={({ u }) => `${u.name} ${u.email} ${u.phone} ${u.company ?? ''}`}
      toolbar={<><Filter label="Type" all="All types" value={type} onChange={setType} options={opts(['customer', 'contractor'])} /><Filter label="Status" all="All statuses" value={status} onChange={setStatus} options={opts(['active', 'suspended'])} /></>}
      cols={[
        { head: 'Customer', cell: ({ u }) => <Cell main={u.name} sub={u.company || u.email} /> }, { head: 'Phone', cell: ({ u }) => u.phone },
        { head: 'Type', cell: ({ u }) => label(u.role) }, { head: 'Orders', cell: r => r.orders.length }, { head: 'Spend', cell: r => <b>{inr(r.spend)}</b> },
        { head: 'Status', cell: ({ u }) => <StatusBadge status={u.status} /> },
        { head: 'Actions', cell: ({ u }) => <Row className="flex-nowrap"><Button size="sm" variant="outline" onClick={() => setOpen(u.id)}>View</Button>{toggle(u)}</Row> },
      ]} />
    <Modal open={!!cur && !order} onClose={() => setOpen(null)} wide title={cur?.name ?? ''}>
      {cur && <>
        <Info rows={[['Email', cur.email], ['Phone', cur.phone], ['Type', label(cur.role)], ['Status', <StatusBadge key="s" status={cur.status} />], ['Company', cur.company], ['GSTIN', cur.gstin], ['Joined', date(cur.createdAt)], ['Total spend', inr(totals(curOrders).gross)]]} />
        {db.addresses.some(a => a.userId === cur.id) && <><H>Addresses</H><ul className="space-y-1 text-sm">{db.addresses.filter(a => a.userId === cur.id).map(a => <li key={a.id}><b>{a.label}:</b> {a.line1}, {a.city} {a.pincode}</li>)}</ul></>}
        <H>Orders ({curOrders.length})</H>
        {curOrders.length ? <div className="overflow-x-auto rounded-xl border border-black/[.07]"><table className="table"><tbody>{curOrders.map(o => <tr key={o.id}><td><button className="font-semibold underline" onClick={() => setOrder(o.id)}>{o.number}</button></td><td>{date(o.createdAt)}</td><td><StatusBadge status={o.status} /></td><td className="text-right font-semibold">{inr(o.total)}</td></tr>)}</tbody></table></div>
          : <p className="text-sm text-mc-muted">No orders placed yet.</p>}
      </>}
    </Modal>
    <OrderDetail id={order} onClose={() => setOrder(null)} />
    {dialog}
  </>;
}

type Decision = 'verified' | 'rejected' | 'suspended';
const DECISION: Record<Decision, [string, string]> = { verified: ['Approve supplier', 'Supplier verified'], rejected: ['Reject application', 'Application rejected'], suspended: ['Suspend supplier', 'Supplier suspended'] };

function SupplierDetail({ s, onDone }: { s: Supplier; onDone: () => void }) {
  const { db, run, user } = useStore();
  const [d, setD] = useState<Decision | null>(null);
  const may = can(user?.role, 'verification') && !s.owned;
  const t = totals(db.orders.filter(o => o.supplierId === s.id));
  const reactivate = s.status === 'suspended';
  const title = d === 'verified' && reactivate ? 'Reactivate supplier' : d ? DECISION[d][0] : '';
  return <>
    <Info rows={[['Status', <StatusBadge key="s" status={s.status} />], ['Contact', `${s.contactName} · ${s.phone}`], ['Email', s.email], ['Address', [s.address, s.city].filter(Boolean).join(', ')], ['GSTIN', s.gstin], ['PAN', s.pan],
      ['Commission', `${s.commissionRate}%`], ['Sales', `${inr(t.gross)} from ${t.live} orders`], ['Cash on delivery', s.codAllowed ? 'Accepted' : 'Not accepted'], ['Dispatch time', `${s.delivery.dispatchDays} day(s)`]]} />
    <H>Service areas</H><p className="text-sm">{s.serviceAreas.map(a => getLocation(a).name).join(', ') || 'None'}</p>
    <H>Documents</H><Docs docs={s.documents} />
    {s.verificationNote && <div className="mt-4"><Notice tone="grey"><b>Last note:</b> {s.verificationNote}</Notice></div>}
    {may && !d && <Row className="mt-6 gap-2">
      {(s.status === 'pending' || s.status === 'rejected') && <Button onClick={() => setD('verified')}>Approve</Button>}
      {s.status === 'pending' && <Button variant="danger" onClick={() => setD('rejected')}>Reject</Button>}
      {s.status === 'verified' && <Button variant="danger" onClick={() => setD('suspended')}>Suspend</Button>}
      {reactivate && <Button onClick={() => setD('verified')}>Reactivate</Button>}
      {s.status === 'draft' && <Notice tone="grey">This supplier has not submitted their application yet.</Notice>}
    </Row>}
    {d && <div className="mt-6 rounded-xl border border-black/10 bg-neutral-50 p-4"><H>{title}</H>
      <SchemaForm schema={z.object({ note: d === 'verified' ? rules.opt(1000) : rules.text('Note', 5, 1000) })} defaults={{ note: '' }} submit={title}
        fields={[{ name: 'note', label: d === 'verified' ? 'Note (optional)' : 'Note to supplier', type: 'textarea', full: true }]}
        footer={<Button variant="outline" onClick={() => setD(null)}>Back</Button>}
        onSubmit={async v => { const r = await run(api => api.update('suppliers', s.id, { status: d, verificationNote: v.note }), reactivate ? 'Supplier reactivated' : DECISION[d][1]); if (r.ok) onDone(); }} /></div>}
  </>;
}

export function Suppliers() {
  const { db } = useStore();
  const [tab, setTab] = useState<Supplier['status'] | 'all'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const cur = db.suppliers.find(s => s.id === open);
  const rows = [...db.suppliers].sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending')).filter(s => tab === 'all' || s.status === tab);
  return <>
    <PageHeader title="Suppliers" sub="Review applications, documents and account standing." />
    <Tabs value={tab} onChange={setTab} tabs={(['all', 'pending', 'verified', 'rejected', 'suspended', 'draft'] as const).map(t => ({ id: t, label: `${label(t)} (${db.suppliers.filter(s => t === 'all' || s.status === t).length})` }))} />
    <DataTable key={tab} rows={rows} rowKey={s => s.id} empty="No suppliers here" search={s => `${s.name} ${s.contactName} ${s.gstin} ${s.city}`} cols={[
      { head: 'Supplier', cell: s => <Cell main={<Row>{s.name}{s.owned && <Badge tone="blue">Owned</Badge>}</Row>} sub={`${s.contactName} · ${s.city}`} /> },
      { head: 'GSTIN', cell: s => s.gstin || '—' }, { head: 'Rating', cell: s => <Rating value={s.rating} /> },
      { head: 'Offers', cell: s => db.offers.filter(o => o.supplierId === s.id).length }, { head: 'Documents', cell: s => s.documents.length },
      { head: 'Status', cell: s => <StatusBadge status={s.status} /> },
      { head: '', cell: s => <Button size="sm" variant={s.status === 'pending' ? 'dark' : 'outline'} onClick={() => setOpen(s.id)}>{s.status === 'pending' ? 'Review' : 'View'}</Button> },
    ]} />
    <Modal open={!!cur} onClose={() => setOpen(null)} wide title={cur?.name ?? ''}>{cur && <SupplierDetail s={cur} onDone={() => setOpen(null)} />}</Modal>
  </>;
}

const STAFF: Role[] = ['admin', 'ops', 'support'];
export function Team() {
  const { db, run, user } = useStore();
  const { ask, dialog } = useConfirm();
  const [adding, setAdding] = useState(false);
  const staff = db.users.filter(u => isStaff(u.role));
  const candidates = db.users.filter(isCustomer);
  const change = (u: User, role: Role) => ask({
    title: `Change role for ${u.name}?`, confirm: 'Change role',
    text: role === 'customer' ? `${u.name} will lose all dashboard access and become a customer.` : `${u.name} will move from ${roleName(u.role)} to ${roleName(role)} with ${ROLE_PERMISSIONS[role].length} permissions.`,
    run: () => run(api => api.update('users', u.id, { role }), 'Role updated'),
  });
  return <>
    <PageHeader title="Team" sub="Manage staff access to the admin dashboard." action={candidates.length > 0 && <Button onClick={() => setAdding(true)}>Grant staff access</Button>} />
    <DataTable rows={staff} rowKey={u => u.id} search={u => `${u.name} ${u.email}`} empty="No staff members" cols={[
      { head: 'Member', cell: u => <Cell main={<Row>{u.name}{u.id === user?.id && <Badge>You</Badge>}</Row>} sub={u.email} /> },
      { head: 'Status', cell: u => <StatusBadge status={u.status} /> },
      { head: 'Role', cell: u => u.id === user?.id ? <span title="You cannot change your own role">{roleName(u.role)}</span>
        : <Filter label={`Role for ${u.name}`} value={u.role} onChange={r => change(u, r as Role)} options={[...STAFF.map(r => ({ value: r, label: roleName(r) })), { value: 'customer', label: 'Remove access (customer)' }]} /> },
    ]} />
    <Panel title="Permission matrix" flush className="mt-6"><div className="overflow-x-auto"><table className="table">
      <thead><tr><th>Permission</th>{STAFF.map(r => <th key={r} className="text-center">{roleName(r)}</th>)}</tr></thead>
      <tbody>{ROLE_PERMISSIONS.admin.map(p => <tr key={p}><td className="font-medium">{label(p)}</td>{STAFF.map(r => <td key={r} className="text-center">
        {can(r, p) ? (r === 'support' && p === 'orders' ? <Badge>Read only</Badge> : <Check size={16} aria-label="Allowed" className="mx-auto text-mc-success" />) : <Minus size={16} aria-label="Not allowed" className="mx-auto text-neutral-300" />}</td>)}</tr>)}</tbody>
    </table></div></Panel>
    <Modal open={adding} onClose={() => setAdding(false)} title="Grant staff access">
      <p className="mb-4 text-sm text-mc-muted">Choose an existing registered account. New team members should register on the storefront first.</p>
      <SchemaForm cols={1} schema={z.object({ id: rules.text('Account', 1), role: rules.text('Role', 1) })} defaults={{ id: '', role: 'support' }} submit="Grant access"
        fields={[{ name: 'id', label: 'Account', type: 'select', options: [{ value: '', label: 'Select an account' }, ...candidates.map(u => ({ value: u.id, label: `${u.name} (${u.email})` }))] },
          { name: 'role', label: 'Role', type: 'select', options: STAFF.map(r => ({ value: r, label: roleName(r) })) }]}
        onSubmit={async v => { const r = await run(api => api.update('users', v.id, { role: v.role as Role }), 'Staff access granted'); if (r.ok) setAdding(false); }} />
    </Modal>
    {dialog}
  </>;
}

const PRI: Record<Ticket['priority'], number> = { high: 0, normal: 1, low: 2 };
const replySchema = z.object({ text: rules.text('Reply', 2, 4000) });

function Thread({ t, onOrder, onKeep }: { t: Ticket; onOrder: (id: string) => void; onKeep: () => void }) {
  const { db, run } = useStore();
  const o = db.orders.find(x => x.id === t.orderId);
  const set = (patch: Partial<Ticket>, msg: string) => { onKeep(); return run(api => api.update('tickets', t.id, patch), msg); };
  return <Panel title={t.subject}>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <Cell main={t.name} sub={<>{t.email}{o && <> · <button className="font-semibold underline" onClick={() => onOrder(o.id)}>{o.number}</button></>}</>} />
      <Row><Filter label="Status" value={t.status} options={opts(['open', 'in_progress', 'resolved'])} onChange={v => set({ status: v as Ticket['status'] }, 'Status updated')} />
        <Filter label="Priority" value={t.priority} options={opts(['low', 'normal', 'high']).map(x => ({ ...x, label: `${x.label} priority` }))} onChange={v => set({ priority: v as Ticket['priority'] }, 'Priority updated')} /></Row>
    </div>
    <ol className="mb-5 max-h-[50dvh] space-y-3 overflow-y-auto rounded-xl bg-mc-mist p-4">
      {!t.messages.length && <li className="text-sm text-mc-muted">No messages yet.</li>}
      {t.messages.map((m, i) => <li key={i} className={cx('max-w-[85%] rounded-xl px-4 py-2.5 text-sm', m.from === 'staff' ? 'ml-auto bg-mc-ink text-white' : 'bg-white')}>
        <p className="whitespace-pre-wrap break-words">{m.text}</p><p className={cx('mt-1 text-xs', m.from === 'staff' ? 'text-neutral-400' : 'text-mc-muted')}>{m.from === 'staff' ? 'Support team' : t.name} · {dateTime(m.at)}</p></li>)}
    </ol>
    <SchemaForm cols={1} schema={replySchema} defaults={{ text: '' }} submit="Send reply" resetOnDone fields={[{ name: 'text', label: 'Reply', type: 'textarea' }]}
      onSubmit={async v => (await set({ messages: [...t.messages, { from: 'staff', text: v.text, at: new Date().toISOString() }], ...(t.status === 'open' ? { status: 'in_progress' as const } : {}) }, 'Reply sent')).ok} />
  </Panel>;
}

export function Support() {
  const { db } = useStore();
  const [tab, setTab] = useState<Ticket['status'] | 'active' | 'all'>('active');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [order, setOrder] = useState<string | null>(null);
  const match = (t: Ticket, k: typeof tab) => k === 'all' || (k === 'active' ? t.status !== 'resolved' : t.status === k);
  const list = db.tickets.filter(t => match(t, tab) && `${t.subject} ${t.name} ${t.email}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => PRI[a.priority] - PRI[b.priority] || b.updatedAt.localeCompare(a.updatedAt));
  const cur = db.tickets.find(t => t.id === sel) ?? list[0];
  return <>
    <PageHeader title="Support" sub="Answer customer questions and keep tickets moving." />
    <Tabs value={tab} onChange={k => { setTab(k); setSel(null); }} tabs={(['active', 'open', 'in_progress', 'resolved', 'all'] as const).map(k => ({ id: k, label: `${label(k)} (${db.tickets.filter(t => match(t, k)).length})` }))} />
    <div className="grid items-start gap-6 lg:grid-cols-[340px_1fr]">
      <Card className="overflow-hidden">
        <div className="border-b border-black/[.06] p-3"><input type="search" aria-label="Search tickets" placeholder="Search tickets…" className="input" value={q} onChange={e => setQ(e.target.value)} /></div>
        {list.length ? <ul className="max-h-[60dvh] divide-y divide-black/[.06] overflow-y-auto">{list.map(t => <li key={t.id}><button onClick={() => setSel(t.id)} aria-current={cur?.id === t.id} className={cx('block w-full p-4 text-left', cur?.id === t.id ? 'bg-mc-mist' : 'hover:bg-neutral-50')}>
          <span className="block text-sm font-semibold">{t.subject}</span><span className="mb-2 block text-xs text-mc-muted">{t.name} · {date(t.updatedAt)}</span>
          <span className="flex gap-1.5"><StatusBadge status={t.status} /><StatusBadge status={t.priority} /></span></button></li>)}</ul> : <Empty title="No tickets here" />}
      </Card>
      {cur && <Thread key={cur.id} t={cur} onOrder={setOrder} onKeep={() => setSel(cur.id)} />}
    </div>
    <OrderDetail id={order} onClose={() => setOrder(null)} />
  </>;
}
