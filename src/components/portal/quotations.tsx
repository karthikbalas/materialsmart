'use client';
import { useState } from 'react';
import { z } from 'zod';
import { getLocation } from '@shared/config';
import { label } from '@shared/orders';
import { round2, unitPrice } from '@shared/pricing';
import type { Quotation } from '@shared/types';
import { useStore } from '@/state/store';
import { Badge, Button, DataTable, Modal, Notice, PageHeader, StatusBadge, Tabs } from '@/components/ui';
import { SchemaForm, rules } from '@/components/ui/form';
import { date, dateTime, inr, isoDay, num } from '@/lib/format';
import { day, newest, supplierName } from './analytics';
import { Cell, H, Info, Row, dayRule, useConfirm } from './kit';

const schema = z.object({ amount: rules.num('Amount', 1), validUntil: dayRule('a validity date').refine(v => v >= isoDay(), 'Choose today or a later date'), note: rules.opt(2000) });
const isOpen = (q: Quotation) => q.status === 'open' || q.status === 'quoted';
type Tab = 'all' | Quotation['status'];

function Detail({ q, supplierId, onDone }: { q: Quotation; supplierId?: string; onDone: () => void }) {
  const { db, run, unitLabel } = useStore();
  const [defaults] = useState(() => {
    const mine = q.responses.find(r => r.supplierId === supplierId);
    const est = q.items.reduce((a, i) => { const o = db.offers.find(x => x.supplierId === supplierId && x.productId === i.productId); return a + (o ? unitPrice(o, i.qty) * i.qty : 0); }, 0);
    return { est: round2(est), amount: mine?.amount ?? (est ? round2(est) : undefined), validUntil: mine && day(mine.validUntil) >= isoDay() ? day(mine.validUntil) : isoDay(7), note: mine?.note ?? '' };
  });
  const mine = q.responses.find(r => r.supplierId === supplierId);
  const shown = supplierId ? q.responses.filter(r => r.supplierId === supplierId) : [...q.responses].sort((a, b) => a.amount - b.amount);
  const contact = !supplierId || q.acceptedSupplierId === supplierId;
  const verified = db.suppliers.find(s => s.id === supplierId)?.status === 'verified';
  const { est, ...init } = defaults;

  return <>
    <Info rows={[['Customer', q.name], ['Status', <StatusBadge key="s" status={q.status} />], ['Delivery location', getLocation(q.locationId).name], ['Required by', date(q.requiredBy)],
      ...(contact ? [['Phone', q.phone], ['Email', q.email]] as [string, string][] : []),
      ...(supplierId ? [] : [['Invited suppliers', q.supplierIds.map(id => supplierName(db, id)).join(', ')]] as [string, string][])]} />
    {q.notes && <div className="mt-4"><Notice tone="grey">{q.notes}</Notice></div>}
    <H>Requested items</H>
    <ul className="divide-y divide-black/[.06] rounded-xl border border-black/[.07] text-sm">{q.items.map((i, k) => <li key={k} className="flex justify-between gap-4 px-3 py-2"><span>{i.name}</span><b className="whitespace-nowrap">{num(i.qty)} {unitLabel(i.unit)}</b></li>)}</ul>
    <H>{supplierId ? 'Your quote' : `Responses (${shown.length})`}</H>
    {shown.length ? <ul className="space-y-2">{shown.map(r => <li key={r.supplierId} className="rounded-xl bg-mc-mist p-3 text-sm">
      <Row className="justify-between"><Row><b>{supplierId ? inr(r.amount) : supplierName(db, r.supplierId)}</b>{q.acceptedSupplierId === r.supplierId && <Badge tone="green">Accepted</Badge>}</Row>{!supplierId && <b>{inr(r.amount)}</b>}</Row>
      <p className="text-xs text-mc-muted">Valid until {date(r.validUntil)} · sent {dateTime(r.at)}</p>{r.note && <p className="mt-1">{r.note}</p>}</li>)}</ul>
      : <p className="text-sm text-mc-muted">{supplierId ? 'You have not quoted yet.' : 'No supplier has responded yet.'}</p>}
    {supplierId && isOpen(q) && (verified ? <><H>{mine ? 'Revise quote' : 'Submit a quote'}</H>
      <SchemaForm<z.infer<typeof schema>> schema={schema} defaults={init} submit={mine ? 'Update quote' : 'Submit quote'}
        fields={[{ name: 'amount', label: 'Total amount (₹)', type: 'number', hint: est ? `At your listed prices, excl. GST: ${inr(est)}` : undefined }, { name: 'validUntil', label: 'Valid until', type: 'date' },
          { name: 'note', label: 'Note to customer', type: 'textarea', full: true, placeholder: 'Mention GST, delivery charges and lead time' }]}
        onSubmit={async v => {
          const r = await run(async api => {
            const fresh = (await api.snapshot()).quotations.find(x => x.id === q.id) ?? q;
            if (!isOpen(fresh)) throw new Error('This quotation is no longer open.');
            return api.update('quotations', q.id, { responses: [...fresh.responses.filter(x => x.supplierId !== supplierId), { supplierId, ...v, at: new Date().toISOString() }], status: 'quoted' });
          }, mine ? 'Quote updated' : 'Quote submitted');
          if (r.ok) onDone();
        }} /></> : <div className="mt-4"><Notice>Only verified suppliers can respond to quotations.</Notice></div>)}
  </>;
}

export function QuotationManager({ supplierId }: { supplierId?: string }) {
  const { db, run, user } = useStore();
  const { ask, dialog } = useConfirm();
  const [tab, setTab] = useState<Tab>('all');
  const [open, setOpen] = useState<string | null>(null);
  const all = newest(db.quotations).filter(q => !supplierId || (q.supplierIds.includes(supplierId) && q.userId !== user?.id));
  const cur = all.find(q => q.id === open);
  const mine = (q: Quotation) => q.responses.find(r => r.supplierId === supplierId);
  return <>
    <PageHeader title="Quotations" sub={supplierId ? 'Respond to bulk purchase requests sent to your business.' : 'Track quotation requests and supplier responses.'} />
    <Tabs value={tab} onChange={setTab} tabs={(['all', 'open', 'quoted', 'accepted', 'closed'] as Tab[]).map(t => ({ id: t, label: `${label(t)} (${all.filter(q => t === 'all' || q.status === t).length})` }))} />
    <DataTable key={tab} rows={all.filter(q => tab === 'all' || q.status === tab)} rowKey={q => q.id} empty="No quotation requests" search={q => `${q.number} ${q.name} ${q.items.map(i => i.name).join(' ')}`} cols={[
      { head: 'Request', cell: q => <Cell main={q.number} sub={date(q.createdAt)} /> },
      { head: 'Customer', cell: q => <Cell main={q.name} sub={getLocation(q.locationId).name} /> },
      { head: 'Items', cell: q => <span className="line-clamp-2 max-w-[240px]">{q.items[0]?.name}{q.items.length > 1 && ` +${q.items.length - 1} more`}</span> },
      { head: 'Required by', className: 'whitespace-nowrap', cell: q => date(q.requiredBy) },
      supplierId ? { head: 'Your quote', cell: q => { const r = mine(q); return r ? <b>{inr(r.amount)}</b> : <span className="text-mc-muted">Not quoted</span>; } }
        : { head: 'Responses', cell: q => `${q.responses.length} of ${q.supplierIds.length}` },
      { head: 'Status', cell: q => <StatusBadge status={q.status} /> },
      { head: 'Actions', cell: q => <Row className="flex-nowrap">
        <Button size="sm" variant={supplierId && isOpen(q) && !mine(q) ? 'dark' : 'outline'} onClick={() => setOpen(q.id)}>{supplierId && isOpen(q) ? (mine(q) ? 'Revise' : 'Quote') : 'View'}</Button>
        {!supplierId && q.status !== 'closed' && <Button size="sm" variant="danger" onClick={() => ask({ title: `Close ${q.number}?`, text: 'Suppliers will no longer be able to respond to this request.', confirm: 'Close request', run: () => run(api => api.update('quotations', q.id, { status: 'closed' }), 'Quotation closed') })}>Close</Button>}
      </Row> },
    ]} />
    <Modal open={!!cur} onClose={() => setOpen(null)} wide title={cur ? `Quotation ${cur.number}` : ''}>{cur && <Detail q={cur} supplierId={supplierId} onDone={() => setOpen(null)} />}</Modal>
    {dialog}
  </>;
}
