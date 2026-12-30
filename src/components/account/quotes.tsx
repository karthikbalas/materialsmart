'use client';
import { useState } from 'react';
import { FileText, Plus } from 'lucide-react';
import { getLocation } from '@shared/config';
import type { Quotation, QuoteResponse } from '@shared/types';
import { Confirm } from '@/components/orders/shared';
import { Badge, Button, ButtonLink, Card, Empty, PageHeader, Rating, StatusBadge, Tabs } from '@/components/ui';
import { cx, date, inr, isoDay, num } from '@/lib/format';
import { plural, useAccount } from './common';

const isOpen = (q: Quotation) => q.status === 'open' || q.status === 'quoted';

function QuoteCard({ q }: { q: Quotation }) {
  const { db, run, unitLabel, supplierName } = useAccount();
  const [today] = useState(() => isoDay());
  const [ask, setAsk] = useState<QuoteResponse | 'close' | null>(null);
  const responses = [...q.responses].sort((a, b) => a.amount - b.amount);
  const expired = (r: QuoteResponse) => !!r.validUntil && r.validUntil.slice(0, 10) < today;
  const best = responses.find(r => !expired(r));

  return <Card className="p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="flex items-center gap-2"><h2 className="font-bold">{q.number}</h2><StatusBadge status={q.status} /></div>
        <p className="mt-1 text-xs text-mc-muted">Requested {date(q.createdAt)} · {getLocation(q.locationId).name}{q.requiredBy && ` · Needed by ${date(q.requiredBy)}`}</p></div>
      {isOpen(q) && <Button size="sm" variant="outline" onClick={() => setAsk('close')}>Close request</Button>}
    </div>
    <ul className="mt-3 flex flex-wrap gap-2">{q.items.map((it, i) => <li key={i} className="rounded-lg bg-mc-mist px-2.5 py-1 text-sm">{it.name} · <b>{num(it.qty)} {unitLabel(it.unit)}</b></li>)}</ul>
    {q.notes && <p className="mt-3 whitespace-pre-line text-sm text-mc-muted">{q.notes}</p>}

    <h3 className="mb-2 mt-5 text-sm font-bold">Supplier responses ({responses.length} of {q.supplierIds.length})</h3>
    {!responses.length ? <p className="text-sm text-mc-muted">{isOpen(q) ? `Waiting for ${plural(q.supplierIds.length, 'supplier')} to respond.` : 'No responses were received.'}</p>
      : <ul className="space-y-2">{responses.map(r => {
        const won = q.acceptedSupplierId === r.supplierId;
        const s = db.suppliers.find(x => x.id === r.supplierId);
        return <li key={r.supplierId} className={cx('flex flex-wrap items-center gap-3 rounded-xl border p-4', won ? 'border-mc-success bg-green-50' : 'border-mc-line')}>
          <div className="min-w-[180px] flex-1">
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">{supplierName(r.supplierId)}{s && s.rating > 0 && <Rating value={s.rating} />}
              {won && <Badge tone="green">Accepted</Badge>}{isOpen(q) && r === best && responses.length > 1 && <Badge tone="green">Lowest</Badge>}{isOpen(q) && expired(r) && <Badge tone="red">Expired</Badge>}</p>
            {r.note && <p className="mt-1 text-sm text-mc-muted">{r.note}</p>}
            <p className="mt-1 text-xs text-mc-muted">Received {date(r.at)}{r.validUntil && ` · Valid until ${date(r.validUntil)}`}</p>
          </div>
          <p className="text-lg font-extrabold">{inr(r.amount)}</p>
          {isOpen(q) && !expired(r) && <Button size="sm" onClick={() => setAsk(r)}>Accept</Button>}
        </li>;
      })}</ul>}

    <Confirm open={!!ask} onClose={() => setAsk(null)} title={ask === 'close' ? `Close ${q.number}?` : 'Accept this quote?'} confirm={ask === 'close' ? 'Close request' : 'Accept quote'}
      text={ask === 'close' ? 'Suppliers will no longer be able to respond to this request.' : ask ? `Accept ${inr(ask.amount)} from ${supplierName(ask.supplierId)}. The supplier will contact you to arrange the order.` : ''}
      onConfirm={() => ask && (ask === 'close'
        ? run(api => api.update('quotations', q.id, { status: 'closed' }), 'Quote request closed')
        : run(api => api.update('quotations', q.id, { status: 'accepted', acceptedSupplierId: ask.supplierId }), 'Quote accepted'))} />
  </Card>;
}

export function QuotesPage() {
  const { db, mine } = useAccount();
  const [tab, setTab] = useState<'all' | 'open' | 'done'>('all');
  const all = mine(db.quotations);
  const rows = all.filter(q => tab === 'all' || (tab === 'open') === isOpen(q));
  const add = <ButtonLink href="/quote"><Plus size={16} />Request a quote</ButtonLink>;
  return <>
    <PageHeader title="Quotes" sub="Compare bulk prices offered by suppliers." action={all.length > 0 && add} />
    {!all.length ? <Card><Empty icon={FileText} title="No quote requests" text="Tell us what you need and verified suppliers will send their best prices." action={add} /></Card> : <>
      <Tabs tabs={[{ id: 'all', label: 'All' }, { id: 'open', label: 'Active' }, { id: 'done', label: 'Accepted & closed' }]} value={tab} onChange={setTab} />
      {rows.length ? <div className="space-y-4">{rows.map(q => <QuoteCard key={q.id} q={q} />)}</div> : <Card><Empty title="Nothing in this view" /></Card>}
    </>}
  </>;
}
