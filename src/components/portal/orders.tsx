'use client';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { z } from 'zod';
import { can } from '@shared/config';
import { PAYMENT_METHODS, STATUS_LABEL, canCancel, label } from '@shared/orders';
import type { Order, OrderAction, OrderStatus } from '@shared/types';
import { useStore } from '@/state/store';
import { Button, DataTable, Modal, Notice, PageHeader, StatusBadge, Tabs } from '@/components/ui';
import { SchemaForm, rules } from '@/components/ui/form';
import { OrderItems, OrderProgress, OrderTotals, Timeline } from '@/components/orders/shared';
import { date, dateTime, inr } from '@/lib/format';
import { downloadInvoice } from '@/lib/invoice';
import { net, newest, supplierName } from './analytics';
import { AssignForm, DeliveryInfo, ProofForm, hasCrew } from './deliveries';
import { Act, Cell, Filter, H, Info, Row } from './kit';

type Mode = 'supplier' | 'staff' | 'readonly';
const useMode = (): Mode => { const r = useStore().user?.role; return r === 'supplier' ? 'supplier' : can(r, 'orders') && r !== 'support' ? 'staff' : 'readonly'; };
const reasonSchema = z.object({ reason: rules.text('Reason', 5, 300) });
type Step = null | 'reject' | 'cancel' | 'assign' | 'proof' | 'approve' | 'decline';

export function OrderDetail({ id, onClose }: { id: string | null; onClose: () => void }) {
  const o = useStore().db.orders.find(x => x.id === id);
  return <Modal open={!!o} onClose={onClose} wide title={o ? `Order ${o.number}` : 'Order'}>{o && <Detail key={o.id} o={o} />}</Modal>;
}

function Detail({ o }: { o: Order }) {
  const { db, run, unitLabel } = useStore();
  const mode = useMode();
  const [step, setStep] = useState<Step>(null);
  const d = db.deliveries.find(x => x.orderId === o.id);
  const pay = db.payments.find(p => p.id === o.paymentId);
  const sup = db.suppliers.find(s => s.id === o.supplierId);
  const back = () => setStep(null);
  const act = async (a: OrderAction, msg: string) => { const r = await run(api => api.orderAction(o.id, a), msg); if (r.ok) back(); };
  const a = o.address;

  return <div className="space-y-5">
    <Row className="justify-between"><Row><StatusBadge status={o.status} /><span className="text-sm text-mc-muted">Placed {dateTime(o.createdAt)}</span></Row>
      <Button size="sm" variant="outline" onClick={() => downloadInvoice(o, sup, pay, unitLabel)}><Download size={14} />Download invoice</Button></Row>
    <OrderProgress order={o} />
    {o.request && <Notice tone={o.request.status === 'open' ? 'amber' : 'grey'}><b>{o.request.type === 'return' ? 'Return' : 'Cancellation'} request ({label(o.request.status).toLowerCase()}):</b> {o.request.reason}</Notice>}

    {mode !== 'readonly' && !step && <Row className="gap-2">
      {o.status === 'placed' && <><Act size="md" variant="primary" onAct={() => act({ type: 'accept' }, `Order ${o.number} accepted`)}>Accept order</Act><Button variant="danger" onClick={() => setStep('reject')}>Reject</Button></>}
      {o.status === 'accepted' && <Act size="md" variant="primary" onAct={() => act({ type: 'advance', status: 'packed' }, `Order ${o.number} marked packed`)}>Mark packed</Act>}
      {o.status === 'packed' && (d && !hasCrew(d) ? <Button onClick={() => setStep('assign')}>Dispatch</Button> : <Act size="md" variant="primary" onAct={() => act({ type: 'advance', status: 'dispatched' }, `Order ${o.number} dispatched`)}>Dispatch</Act>)}
      {o.status === 'dispatched' && d?.status === 'in_transit' && <Button onClick={() => setStep('proof')}>Record delivery</Button>}
      {o.status === 'dispatched' && d?.status === 'failed' && <Act size="md" variant="primary" onAct={() => run(api => api.updateDelivery(d.id, { status: 'in_transit' }), 'Delivery is in transit')}>Retry delivery</Act>}
      {o.status === 'return_requested' && <><Button onClick={() => setStep('approve')}>Approve return</Button><Button variant="danger" onClick={() => setStep('decline')}>Decline return</Button></>}
      {mode === 'staff' && canCancel(o) && <Button variant="danger" onClick={() => setStep('cancel')}>Cancel order</Button>}
    </Row>}
    {mode === 'readonly' && <Notice tone="grey">You have read-only access to orders.</Notice>}

    {step && <div className="rounded-xl border border-black/10 bg-neutral-50 p-4">
      <div className="mb-3 flex items-center justify-between gap-2"><h3 className="font-bold">{{ reject: 'Reject this order', cancel: 'Cancel this order', assign: 'Assign a vehicle and driver to dispatch', proof: 'Proof of delivery', approve: 'Approve this return?', decline: 'Decline this return?' }[step]}</h3><Button size="sm" variant="ghost" onClick={back}>Back</Button></div>
      {(step === 'reject' || step === 'cancel') && <SchemaForm cols={1} schema={reasonSchema} defaults={{ reason: '' }} fields={[{ name: 'reason', label: 'Reason', type: 'textarea', hint: 'Stock is restored and any prepaid amount is refunded.' }]}
        submit={step === 'reject' ? 'Reject order' : 'Cancel order'} onSubmit={v => act({ type: step, reason: v.reason }, `Order ${o.number} ${step === 'reject' ? 'rejected' : 'cancelled'}`)} />}
      {step === 'assign' && d && <AssignForm d={d} dispatch onDone={back} />}
      {step === 'proof' && d && <ProofForm d={d} order={o} onDone={back} />}
      {(step === 'approve' || step === 'decline') && <>
        <p className="mb-4 text-sm text-mc-muted">{step === 'approve' ? `Items go back into stock and ${inr(o.total)} is refunded to the customer.` : 'The order returns to delivered and the customer cannot request another return.'}</p>
        <Act size="md" variant="dark" onAct={() => act({ type: 'resolve_request', approve: step === 'approve' }, step === 'approve' ? 'Return approved' : 'Return declined')}>{step === 'approve' ? 'Yes, approve' : 'Yes, decline'}</Act></>}
    </div>}

    <Info rows={[['Customer', o.customerName], ['Supplier', sup?.name], ['Deliver to', `${a.name}, ${a.line1}, ${a.city}, ${a.state} ${a.pincode} · ${a.phone}`],
      ['Delivery', `${label(o.deliverySpeed)} · ${date(o.scheduledDate)}`], ['Payment', pay ? <span key="p" className="inline-flex flex-wrap items-center gap-2">{PAYMENT_METHODS.find(m => m.id === pay.method)?.label}<StatusBadge status={pay.status} /></span> : ''],
      ['Settlement', `Commission ${inr(o.commission)} (${o.commissionRate}%) · Net ${inr(net(o))}`]]} />
    <div><H>Items</H><OrderItems order={o} /></div>
    <div className="grid gap-6 sm:grid-cols-2"><div><H>Timeline</H><Timeline order={o} /></div><div><H>Summary</H><OrderTotals order={o} /></div></div>
    {d && <div><H>Delivery</H><DeliveryInfo d={d} /></div>}
  </div>;
}

export function OrderManager({ supplierId }: { supplierId?: string }) {
  const { db, run } = useStore();
  const mode = useMode();
  const [tab, setTab] = useState<OrderStatus | 'all'>('all');
  const [sup, setSup] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const scope = supplierId || sup;
  const all = newest(db.orders).filter(o => !scope || o.supplierId === scope);
  const tabs = [{ id: 'all' as const, label: `All (${all.length})` }, ...(Object.keys(STATUS_LABEL) as OrderStatus[]).map(s => ({ id: s, label: `${label(s)} (${all.filter(o => o.status === s).length})` }))];
  return <>
    <PageHeader title="Orders" sub={mode === 'readonly' ? 'Read-only view of all marketplace orders.' : supplierId ? 'Accept, pack and dispatch orders from your customers.' : 'Manage orders across all suppliers.'} />
    <Tabs<OrderStatus | 'all'> tabs={tabs} value={tab} onChange={setTab} />
    <DataTable key={tab} rows={all.filter(o => tab === 'all' || o.status === tab)} rowKey={o => o.id} empty="No orders here"
      search={o => `${o.number} ${o.customerName} ${supplierName(db, o.supplierId)} ${o.items.map(i => i.name).join(' ')}`}
      toolbar={!supplierId && <Filter label="Supplier" all="All suppliers" value={sup} onChange={setSup} options={db.suppliers.map(s => ({ value: s.id, label: s.name }))} />}
      cols={[
        { head: 'Order', cell: o => <Cell main={o.number} sub={date(o.createdAt)} /> },
        { head: 'Customer', cell: o => <Cell main={o.customerName} sub={o.address.city} /> },
        ...(supplierId ? [] : [{ head: 'Supplier', cell: (o: Order) => supplierName(db, o.supplierId) }]),
        { head: 'Items', cell: o => <span className="line-clamp-2 max-w-[220px]">{o.items[0]?.name}{o.items.length > 1 && ` +${o.items.length - 1} more`}</span> },
        { head: 'Total', className: 'whitespace-nowrap font-semibold', cell: o => inr(o.total) },
        { head: 'Status', cell: o => <StatusBadge status={o.status} /> },
        { head: 'Actions', cell: o => <Row className="flex-nowrap">
          {mode !== 'readonly' && o.status === 'placed' && <Act variant="dark" onAct={() => run(api => api.orderAction(o.id, { type: 'accept' }), `Order ${o.number} accepted`)}>Accept</Act>}
          <Button size="sm" variant="outline" onClick={() => setOpen(o.id)}>{mode === 'readonly' ? 'View' : 'Manage'}</Button></Row> },
      ]} />
    <OrderDetail id={open} onClose={() => setOpen(null)} />
  </>;
}
