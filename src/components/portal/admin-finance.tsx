'use client';
import { useState } from 'react';
import { CheckCircle2, Clock, IndianRupee, Percent, Plus, Undo2, Wallet } from 'lucide-react';
import { z } from 'zod';
import { label, refundedAmount } from '@shared/orders';
import { round2 } from '@shared/pricing';
import type { Coupon, Payment, Payout, Supplier } from '@shared/types';
import { useStore } from '@/state/store';
import { Badge, Button, DataTable, Modal, PageHeader, Stat, StatusBadge, Tabs } from '@/components/ui';
import { SchemaForm, rules } from '@/components/ui/form';
import { date, inr, inrShort, isoDay, num } from '@/lib/format';
import { day, newest, settlement, sum, supplierName, totals } from './analytics';
import { EditDelete } from './admin-catalog';
import { Act, Cell, Export, Filter, Stats, Toggle, dayRule, fromOpt, int, optNum, opts, toOpt, useConfirm, useToday } from './kit';

type Refund = Payment['refunds'][number];
const NEXT: Partial<Record<Refund['status'], Refund['status']>> = { initiated: 'processing', processing: 'completed' };

export function Payments() {
  const { db, run } = useStore();
  const { ask, dialog } = useConfirm();
  const [tab, setTab] = useState<'all' | 'open' | 'done' | 'refunds'>('all');
  const [method, setMethod] = useState('');
  const all = newest(db.payments);
  const who = (p: Payment) => db.users.find(u => u.id === p.userId)?.name ?? db.orders.find(o => o.paymentId === p.id)?.customerName ?? 'Unknown';
  const orderNo = (id: string) => db.orders.find(o => o.id === id)?.number ?? id;
  const ordersOf = (p: Payment) => db.orders.filter(o => o.paymentId === p.id).map(o => o.number).join(', ');
  const rows = all.filter(p => (!method || p.method === method) && (tab === 'all' || p.reconciled === (tab === 'done')));
  const refunds = all.flatMap(p => p.refunds.map(r => ({ p, r }))).sort((a, b) => b.r.at.localeCompare(a.r.at));
  const advance = (p: Payment, r: Refund) => {
    const next = NEXT[r.status]!;
    const go = () => run(api => api.update('payments', p.id, { refunds: p.refunds.map(x => (x.id === r.id ? { ...x, status: next } : x)) }), `Refund marked ${next}`);
    return next === 'completed' ? <Button size="sm" variant="dark" onClick={() => ask({ title: 'Complete refund?', text: `Confirm that ${inr(r.amount)} has reached ${who(p)}. This cannot be undone.`, confirm: 'Mark completed', run: go })}>Mark completed</Button>
      : <Act onAct={go}>Start processing</Act>;
  };
  const collected = sum(all.filter(p => ['paid', 'partially_refunded', 'refunded'].includes(p.status)), p => p.amount);
  return <>
    <PageHeader title="Payments" sub="Reconcile collections and track refunds." action={tab === 'refunds'
      ? <Export name="refunds" rows={[['Refund', 'Date', 'Order', 'Payment', 'Customer', 'Amount', 'Status'], ...refunds.map(({ p, r }) => [r.id, day(r.at), orderNo(r.orderId), p.reference, who(p), r.amount, r.status])]} />
      : <Export name="payments" rows={[['Reference', 'Date', 'Customer', 'Orders', 'Method', 'Gateway', 'Amount', 'Refunded', 'Status', 'Reconciled'], ...rows.map(p => [p.reference, day(p.createdAt), who(p), ordersOf(p), p.method, p.gateway, p.amount, refundedAmount(p), label(p.status), p.reconciled ? 'Yes' : 'No'])]} />} />
    <Stats>
      <Stat label="Collected" value={inrShort(collected)} icon={IndianRupee} />
      <Stat label="Awaiting payment" value={inrShort(sum(all.filter(p => p.status === 'pending'), p => p.amount))} icon={Clock} />
      <Stat label="Refunds" value={inrShort(sum(refunds, x => x.r.amount))} icon={Undo2} hint={`${refunds.filter(x => x.r.status !== 'completed').length} in progress`} />
      <Stat label="Reconciled" value={`${all.filter(p => p.reconciled).length} / ${all.length}`} icon={CheckCircle2} />
    </Stats>
    <Tabs value={tab} onChange={setTab} tabs={[{ id: 'all', label: 'All payments' }, { id: 'open', label: 'Unreconciled' }, { id: 'done', label: 'Reconciled' }, { id: 'refunds', label: `Refunds (${refunds.length})` }]} />
    {tab === 'refunds' ? <DataTable key="r" rows={refunds} rowKey={x => x.r.id} empty="No refunds" search={({ p, r }) => `${orderNo(r.orderId)} ${p.reference} ${who(p)}`} cols={[
      { head: 'Order', cell: ({ r }) => <Cell main={orderNo(r.orderId)} sub={date(r.at)} /> }, { head: 'Customer', cell: ({ p }) => who(p) }, { head: 'Payment', cell: ({ p }) => p.reference || '—' },
      { head: 'Amount', cell: ({ r }) => <b>{inr(r.amount)}</b> }, { head: 'Status', cell: ({ r }) => <StatusBadge status={r.status} /> },
      { head: '', cell: ({ p, r }) => NEXT[r.status] ? advance(p, r) : null },
    ]} /> : <DataTable key={tab} rows={rows} rowKey={p => p.id} empty="No payments here" search={p => `${p.reference} ${who(p)} ${ordersOf(p)}`}
      toolbar={<Filter label="Method" all="All methods" value={method} onChange={setMethod} options={['upi', 'card', 'netbanking', 'cod'].map(m => ({ value: m, label: m.toUpperCase() }))} />}
      cols={[
        { head: 'Reference', cell: p => <Cell main={p.reference || p.id} sub={date(p.createdAt)} /> }, { head: 'Customer', cell: p => <Cell main={who(p)} sub={ordersOf(p)} /> },
        { head: 'Method', cell: p => <Cell main={p.method.toUpperCase()} sub={p.gateway} /> },
        { head: 'Amount', cell: p => <Cell main={inr(p.amount)} sub={p.refunds.length ? `${inr(refundedAmount(p))} refunded` : ''} /> },
        { head: 'Status', cell: p => <StatusBadge status={p.status} /> },
        { head: 'Reconciled', cell: p => <Toggle checked={p.reconciled} label={`Reconciled ${p.reference}`} onChange={v => run(api => api.update('payments', p.id, { reconciled: v }), v ? 'Payment reconciled' : 'Reconciliation cleared')} /> },
      ]} />}
    {dialog}
  </>;
}

function CouponForm({ cur, onDone }: { cur: Coupon | null; onDone: () => void }) {
  const { db, run } = useStore();
  const [expiry] = useState(() => (cur ? day(cur.expiresAt) : isoDay(30)));
  const schema = z.object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/, 'Use 3–30 letters, numbers, - or _').refine(c => !db.coupons.some(x => x.code === c && x.id !== cur?.id), 'This code already exists'),
    description: rules.text('Description', 5, 300), type: z.string(), value: rules.num('Value', 0.01), minOrder: rules.num('Minimum order'), maxDiscount: optNum('Maximum discount'),
    expiresAt: dayRule('an expiry date').refine(v => v === day(cur?.expiresAt ?? '') || v >= isoDay(), 'Choose today or a later date'),
    usageLimit: int('Usage limit', Math.max(1, cur?.used ?? 0), 1e8), supplierId: z.string(), active: z.boolean(),
  }).refine(v => v.type !== 'percent' || v.value <= 100, { path: ['value'], message: 'Percentage cannot exceed 100' });
  return <SchemaForm schema={schema} submit={cur ? 'Save coupon' : 'Create coupon'}
    defaults={{ code: cur?.code ?? '', description: cur?.description ?? '', type: cur?.type ?? 'percent', value: cur?.value, minOrder: cur?.minOrder ?? 0, maxDiscount: fromOpt(cur?.maxDiscount), expiresAt: expiry, usageLimit: cur?.usageLimit ?? 100, supplierId: cur?.supplierId ?? '', active: cur?.active ?? true }}
    fields={[{ name: 'code', label: 'Code', placeholder: 'MONSOON10' }, { name: 'type', label: 'Discount type', type: 'select', options: [{ value: 'percent', label: 'Percentage (%)' }, { value: 'flat', label: 'Flat amount (₹)' }] },
      { name: 'description', label: 'Description', full: true }, { name: 'value', label: 'Discount value', type: 'number' }, { name: 'maxDiscount', label: 'Maximum discount (₹)', hint: 'Leave blank for no cap' },
      { name: 'minOrder', label: 'Minimum order (₹)', type: 'number' }, { name: 'usageLimit', label: 'Usage limit', type: 'number', step: '1' }, { name: 'expiresAt', label: 'Expires on', type: 'date' },
      { name: 'supplierId', label: 'Applies to', type: 'select', options: [{ value: '', label: 'All suppliers' }, ...db.suppliers.map(s => ({ value: s.id, label: s.name }))] },
      { name: 'active', label: 'Active', type: 'checkbox' }]}
    onSubmit={async v => {
      const data = { ...v, type: v.type as Coupon['type'], maxDiscount: toOpt(v.maxDiscount), supplierId: v.supplierId || null };
      const r = await run(api => cur ? api.update('coupons', cur.id, data) : api.create('coupons', { ...data, used: 0 }), cur ? 'Coupon updated' : 'Coupon created');
      if (r.ok) onDone();
    }} />;
}

export function Coupons() {
  const { db, run } = useStore();
  const { ask, dialog } = useConfirm();
  const today = useToday();
  const [edit, setEdit] = useState<Coupon | 'new' | null>(null);
  return <>
    <PageHeader title="Coupons" sub="Create and manage promotional discounts." action={<Button onClick={() => setEdit('new')}><Plus size={16} />New coupon</Button>} />
    <DataTable rows={newest(db.coupons)} rowKey={c => c.id} empty="No coupons yet" search={c => `${c.code} ${c.description}`} cols={[
      { head: 'Coupon', cell: c => <Cell main={c.code} sub={c.description} /> },
      { head: 'Discount', cell: c => <Cell main={c.type === 'percent' ? `${c.value}%` : inr(c.value)} sub={c.maxDiscount !== null ? `Up to ${inr(c.maxDiscount)}` : ''} /> },
      { head: 'Min. order', cell: c => inr(c.minOrder) }, { head: 'Applies to', cell: c => (c.supplierId ? supplierName(db, c.supplierId) : 'All suppliers') },
      { head: 'Used', cell: c => `${num(c.used)} / ${num(c.usageLimit)}` },
      { head: 'Expires', className: 'whitespace-nowrap', cell: c => (day(c.expiresAt) < today ? <Badge tone="red">Expired {date(c.expiresAt)}</Badge> : date(c.expiresAt)) },
      { head: 'Active', cell: c => <Toggle checked={c.active} label={`${c.code} active`} onChange={v => run(api => api.update('coupons', c.id, { active: v }), v ? 'Coupon activated' : 'Coupon deactivated')} /> },
      { head: '', cell: c => <EditDelete onEdit={() => setEdit(c)} onDelete={() => ask({ title: `Delete ${c.code}?`, text: 'Customers will no longer be able to use this coupon.', confirm: 'Delete', run: () => run(api => api.remove('coupons', c.id), 'Coupon deleted') })} /> },
    ]} />
    <Modal open={!!edit} onClose={() => setEdit(null)} wide title={edit === 'new' ? 'New coupon' : 'Edit coupon'}>{edit && <CouponForm cur={edit === 'new' ? null : edit} onDone={() => setEdit(null)} />}</Modal>
    {dialog}
  </>;
}

const rateSchema = z.object({ commissionRate: rules.num('Commission rate', 0, 50) });
const refRule = rules.text('Reference', 4, 120);

function Rate({ s }: { s: Supplier }) {
  const { run } = useStore();
  const [v, setV] = useState(String(s.commissionRate));
  const [busy, setBusy] = useState(false);
  const n = round2(Number(v));
  const bad = v.trim() === '' || !rateSchema.safeParse({ commissionRate: n }).success;
  return <form className="flex items-center gap-1.5" title="Enter a rate between 0 and 50" onSubmit={async e => { e.preventDefault(); if (bad) return; setBusy(true); await run(api => api.update('suppliers', s.id, { commissionRate: n }), `Commission for ${s.name} set to ${n}%`); setBusy(false); }}>
    <input aria-label={`Commission rate for ${s.name}`} aria-invalid={bad} type="number" step="0.5" min="0" max="50" className="input !min-h-9 !w-20 shrink-0 !px-2 !py-1" value={v} onChange={e => setV(e.target.value)} />%
    {(bad || n !== s.commissionRate) && <Button type="submit" size="sm" variant="dark" disabled={bad} loading={busy}>Save</Button>}
  </form>;
}

export function Commissions() {
  const { db, run } = useStore();
  const [pay, setPay] = useState<string | null>(null);
  const [settle, setSettle] = useState<Payout | null>(null);
  const [status, setStatus] = useState('');
  const rows = db.suppliers.map(s => {
    const orders = db.orders.filter(o => o.supplierId === s.id);
    return { s, t: totals(orders), m: settlement(orders, db.payouts.filter(p => p.supplierId === s.id)) };
  });
  const cur = rows.find(r => r.s.id === pay);
  const payouts = newest(db.payouts).filter(p => !status || p.status === status);
  return <>
    <PageHeader title="Commissions & payouts" sub="Rate changes apply to new orders. Payouts draw on delivered orders after commission."
      action={<Export name="commissions" rows={[['Supplier', 'Rate %', 'Sales', 'Commission earned', 'Net on delivered', 'Paid', 'Pending', 'Balance'], ...rows.map(({ s, t, m }) => [s.name, s.commissionRate, t.gross, t.commission, m.payable, m.paid, m.queued, m.balance])]} />} />
    <Stats>
      <Stat label="Commission earned" value={inrShort(sum(rows, r => r.t.commission))} icon={Percent} hint="All live orders" />
      <Stat label="Paid out" value={inrShort(sum(rows, r => r.m.paid))} icon={CheckCircle2} />
      <Stat label="Pending payouts" value={inrShort(sum(rows, r => r.m.queued))} icon={Clock} />
      <Stat label="Balance owed" value={inrShort(sum(rows.filter(r => !r.s.owned), r => r.m.balance))} icon={Wallet} />
    </Stats>
    <DataTable rows={rows} rowKey={r => r.s.id} search={r => r.s.name} empty="No suppliers yet" cols={[
      { head: 'Supplier', cell: ({ s }) => <Cell main={s.name} sub={label(s.status)} /> },
      { head: 'Rate', cell: ({ s }) => <Rate key={s.commissionRate} s={s} /> },
      { head: 'Sales', cell: ({ t }) => inr(t.gross) }, { head: 'Commission', cell: ({ t }) => <b>{inr(t.commission)}</b> },
      { head: 'Paid', cell: ({ m }) => <Cell main={inr(m.paid)} sub={m.queued ? `${inr(m.queued)} pending` : ''} /> },
      { head: 'Balance', cell: ({ s, m }) => (s.owned ? '—' : <b>{inr(m.balance)}</b>) },
      { head: '', cell: ({ s, m }) => s.owned ? <Badge tone="blue">Owned</Badge> : m.balance >= 1 ? <Button size="sm" variant="dark" onClick={() => setPay(s.id)}>Create payout</Button> : <span className="text-xs text-mc-muted">Nothing due</span> },
    ]} />
    <h2 className="mb-3 mt-8 text-lg font-bold">Payouts</h2>
    <DataTable rows={payouts} rowKey={p => p.id} empty="No payouts yet" search={p => `${supplierName(db, p.supplierId)} ${p.reference}`}
      toolbar={<Filter label="Status" all="All payouts" value={status} onChange={setStatus} options={opts(['pending', 'settled'])} />}
      cols={[{ head: 'Supplier', cell: p => <Cell main={supplierName(db, p.supplierId)} sub={date(p.createdAt)} /> }, { head: 'Reference', cell: p => p.reference || '—' },
        { head: 'Amount', cell: p => <b>{inr(p.amount)}</b> }, { head: 'Status', cell: p => <StatusBadge status={p.status} /> },
        { head: '', cell: p => p.status === 'pending' && <Button size="sm" variant="dark" onClick={() => setSettle(p)}>Settle</Button> }]} />
    <Modal open={!!cur} onClose={() => setPay(null)} title={`Payout to ${cur?.s.name ?? ''}`}>
      {cur && <SchemaForm cols={1} submit="Create payout" defaults={{ amount: cur.m.balance, reference: '' }}
        schema={z.object({ amount: rules.num('Amount', 1, Math.max(1, cur.m.balance)), reference: rules.opt(120) })}
        fields={[{ name: 'amount', label: 'Amount (₹)', type: 'number', hint: `Available: ${inr(cur.m.balance)}` }, { name: 'reference', label: 'Reference (optional)', hint: 'The bank UTR can be added when settling.' }]}
        onSubmit={async v => { const r = await run(api => api.create('payouts', { supplierId: cur.s.id, amount: round2(v.amount), reference: v.reference, status: 'pending' }), 'Payout created'); if (r.ok) setPay(null); }} />}
    </Modal>
    <Modal open={!!settle} onClose={() => setSettle(null)} title="Settle payout">
      {settle && <><p className="mb-4 text-sm text-mc-muted">Confirm that {inr(settle.amount)} was transferred to {supplierName(db, settle.supplierId)}.</p>
        <SchemaForm cols={1} submit="Mark as settled" schema={z.object({ reference: refRule })} defaults={{ reference: settle.reference }} fields={[{ name: 'reference', label: 'Bank reference / UTR' }]}
          onSubmit={async v => { const r = await run(api => api.update('payouts', settle.id, { reference: v.reference, status: 'settled' }), 'Payout settled'); if (r.ok) setSettle(null); }} /></>}
    </Modal>
  </>;
}
