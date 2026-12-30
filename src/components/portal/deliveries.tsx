'use client';
import { useState } from 'react';
import { z } from 'zod';
import { VEHICLES, getLocation } from '@shared/config';
import { label } from '@shared/orders';
import type { Delivery, DeliveryUpdate, Order, VehicleType } from '@shared/types';
import { useStore } from '@/state/store';
import { Button, DataTable, Img, Modal, Notice, PageHeader, StatusBadge, Tabs } from '@/components/ui';
import { SchemaForm, rules } from '@/components/ui/form';
import { ImageUpload } from '@/components/orders/shared';
import { date, dateTime, isoDay, num } from '@/lib/format';
import { day, newest, supplierName } from './analytics';
import { Act, Cell, Filter, H, Info, Row, dayRule, useConfirm, useToday } from './kit';

export const hasCrew = (d: Delivery) => !!(d.vehicleNumber && d.driverName && d.driverPhone);

const assignSchema = (keep: string) => z.object({
  vehicleType: rules.text('Vehicle type', 1),
  vehicleNumber: z.string().trim().toUpperCase().regex(/^([A-Z]{2}[\s-]?\d{1,2}[\s-]?[A-Z]{0,3}[\s-]?\d{4}|\d{2}[\s-]?BH[\s-]?\d{4}[\s-]?[A-Z]{1,2})$/, 'Enter a valid registration, e.g. TN 38 BX 4521'),
  driverName: rules.text('Driver name', 2, 80), driverPhone: rules.phone,
  scheduledDate: dayRule('a delivery date').refine(v => v === keep || v >= isoDay(), 'Choose today or a later date'),
});

/** Assigns crew and schedule. With `dispatch`, the delivery leaves as soon as it is saved. */
export function AssignForm({ d, dispatch, onDone }: { d: Delivery; dispatch?: boolean; onDone: () => void }) {
  const { run } = useStore();
  const today = useToday();
  const keep = day(d.scheduledDate);
  const status: Delivery['status'] = dispatch ? 'in_transit' : d.status === 'scheduled' || d.status === 'failed' ? 'assigned' : d.status;
  return <SchemaForm schema={assignSchema(keep)} submit={dispatch ? 'Assign and dispatch' : 'Save assignment'}
    defaults={{ vehicleType: d.vehicleType, vehicleNumber: d.vehicleNumber, driverName: d.driverName, driverPhone: d.driverPhone, scheduledDate: keep && keep >= today ? keep : today }}
    fields={[
      { name: 'vehicleType', label: 'Vehicle type', type: 'select', options: VEHICLES.map(v => ({ value: v.type, label: `${v.type} (up to ${num(v.maxKg)} kg)` })) },
      { name: 'vehicleNumber', label: 'Vehicle number', placeholder: 'TN 38 BX 4521' },
      { name: 'driverName', label: 'Driver name' }, { name: 'driverPhone', label: 'Driver phone', type: 'tel', placeholder: '10-digit mobile' },
      { name: 'scheduledDate', label: 'Scheduled date', type: 'date' },
    ]}
    onSubmit={async v => { const r = await run(api => api.updateDelivery(d.id, { ...v, vehicleType: v.vehicleType as VehicleType, status }), dispatch ? 'Order dispatched' : 'Delivery assignment saved'); if (r.ok) onDone(); }} />;
}

const proofSchema = z.object({ receivedBy: rules.text('Receiver name', 2, 100), note: rules.opt(500) });
export function ProofForm({ d, order, onDone }: { d: Delivery; order?: Order; onDone: () => void }) {
  const { run } = useStore();
  const [photo, setPhoto] = useState<string[]>([]);
  return <SchemaForm schema={proofSchema} submit="Confirm delivery" defaults={{ receivedBy: order?.address.name ?? '', note: '' }}
    fields={[{ name: 'receivedBy', label: 'Received by', full: true }, { name: 'note', label: 'Note (optional)', type: 'textarea', full: true, placeholder: 'e.g. Received in good condition' }]}
    onSubmit={async v => { const r = await run(api => api.updateDelivery(d.id, { status: 'delivered', proof: { ...v, photo: photo[0], at: new Date().toISOString() } }), 'Delivery completed'); if (r.ok) onDone(); }}>
    <H>Photo (optional)</H><ImageUpload value={photo} onChange={setPhoto} max={1} />
  </SchemaForm>;
}

export function DeliveryInfo({ d }: { d: Delivery }) {
  return <>
    <Info rows={[['Delivery status', <StatusBadge key="s" status={d.status} />], ['Scheduled', date(d.scheduledDate)], ['Vehicle', `${d.vehicleType}${d.vehicleNumber ? ` · ${d.vehicleNumber}` : ' · not assigned'}`], ['Driver', d.driverName ? `${d.driverName} · ${d.driverPhone}` : 'Not assigned']]} />
    {d.proof && <><H>Proof of delivery</H><Info rows={[['Received by', d.proof.receivedBy], ['Delivered at', dateTime(d.proof.at)], ['Note', d.proof.note]]} />
      {d.proof.photo && <Img src={d.proof.photo} alt="Proof of delivery" sizes="320px" className="mt-3 h-48 w-full max-w-xs rounded-xl" />}</>}
  </>;
}

type Tab = 'active' | Delivery['status'] | 'all';
const TABS: Tab[] = ['active', 'scheduled', 'assigned', 'in_transit', 'failed', 'delivered', 'cancelled', 'all'];
const match = (d: Delivery, t: Tab) => t === 'all' || (t === 'active' ? !['delivered', 'cancelled'].includes(d.status) : d.status === t);

export function DeliveryManager({ supplierId }: { supplierId?: string }) {
  const { db, run } = useStore();
  const { ask, dialog } = useConfirm();
  const [tab, setTab] = useState<Tab>('active');
  const [sup, setSup] = useState('');
  const [open, setOpen] = useState<{ id: string; mode: 'view' | 'assign' | 'proof' } | null>(null);
  const scope = supplierId || sup;
  const orders = new Map(db.orders.map(o => [o.id, o]));
  const all = newest(db.deliveries).filter(d => !scope || d.supplierId === scope);
  const upd = (d: Delivery, u: DeliveryUpdate, msg: string) => run(api => api.updateDelivery(d.id, u), msg);
  const cur = open && db.deliveries.find(d => d.id === open.id);
  const curOrder = cur ? orders.get(cur.orderId) : undefined;
  const close = () => setOpen(null);
  const orderNo = (d: Delivery) => orders.get(d.orderId)?.number ?? d.orderId;

  return <>
    <PageHeader title="Deliveries" sub="Assign vehicles and drivers, track trips and record proof of delivery." />
    <Tabs value={tab} onChange={setTab} tabs={TABS.map(t => ({ id: t, label: `${label(t)} (${all.filter(d => match(d, t)).length})` }))} />
    <DataTable key={tab} rows={all.filter(d => match(d, tab))} rowKey={d => d.id} empty="No deliveries here"
      search={d => `${orderNo(d)} ${orders.get(d.orderId)?.customerName} ${d.driverName} ${d.vehicleNumber} ${supplierName(db, d.supplierId)}`}
      toolbar={!supplierId && <Filter label="Supplier" all="All suppliers" value={sup} onChange={setSup} options={db.suppliers.map(s => ({ value: s.id, label: s.name }))} />}
      cols={[
        { head: 'Order', cell: d => <Cell main={orderNo(d)} sub={supplierId ? label(orders.get(d.orderId)?.status ?? '') : supplierName(db, d.supplierId)} /> },
        { head: 'Customer', cell: d => { const o = orders.get(d.orderId); return <Cell main={o?.customerName} sub={o && getLocation(o.address.locationId).name} />; } },
        { head: 'Scheduled', className: 'whitespace-nowrap', cell: d => date(d.scheduledDate) },
        { head: 'Vehicle & driver', cell: d => <Cell main={d.vehicleNumber ? `${d.vehicleType} · ${d.vehicleNumber}` : d.vehicleType} sub={d.driverName || 'Not assigned'} /> },
        { head: 'Status', cell: d => <StatusBadge status={d.status} /> },
        { head: 'Actions', cell: d => {
          const o = orders.get(d.orderId);
          const pre = d.status === 'scheduled' || d.status === 'assigned' || d.status === 'failed';
          return <Row className="min-w-[220px]">
            {pre && <Button size="sm" variant={hasCrew(d) ? 'outline' : 'dark'} onClick={() => setOpen({ id: d.id, mode: 'assign' })}>{hasCrew(d) ? 'Edit' : 'Assign'}</Button>}
            {pre && hasCrew(d) && (o?.status === 'placed'
              ? <Act onAct={() => run(api => api.orderAction(o.id, { type: 'accept' }), `Order ${o.number} accepted`)}>Accept order</Act>
              : <Act variant="dark" onAct={() => upd(d, { status: 'in_transit' }, 'Delivery is in transit')}>{d.status === 'failed' ? 'Retry' : 'Mark in transit'}</Act>)}
            {d.status === 'in_transit' && <>
              <Button size="sm" variant="dark" onClick={() => setOpen({ id: d.id, mode: 'proof' })}>Record delivery</Button>
              <Button size="sm" variant="danger" onClick={() => ask({ title: 'Mark delivery as failed?', text: `The attempt for ${orderNo(d)} will be logged as failed. You can retry it later.`, confirm: 'Mark failed', run: () => upd(d, { status: 'failed' }, 'Delivery marked as failed') })}>Failed</Button>
            </>}
            <Button size="sm" variant="ghost" onClick={() => setOpen({ id: d.id, mode: 'view' })}>View</Button>
          </Row>;
        } },
      ]} />
    <Modal open={!!cur} onClose={close} wide={open?.mode !== 'proof'} title={cur ? `${open?.mode === 'assign' ? 'Assign delivery' : open?.mode === 'proof' ? 'Proof of delivery' : 'Delivery'} · ${orderNo(cur)}` : ''}>
      {cur && open?.mode === 'assign' && <>
        {curOrder && <div className="mb-4"><Notice tone="grey">Deliver to {curOrder.address.name}, {curOrder.address.line1}, {curOrder.address.city} {curOrder.address.pincode}{curOrder.deliverySpeed === 'express' ? ' · Express' : ''}</Notice></div>}
        <AssignForm d={cur} onDone={close} /></>}
      {cur && open?.mode === 'proof' && <ProofForm d={cur} order={curOrder} onDone={close} />}
      {cur && open?.mode === 'view' && <>
        {curOrder && <><Info rows={[['Customer', `${curOrder.customerName} · ${curOrder.address.phone}`], ['Order status', <StatusBadge key="o" status={curOrder.status} />], ['Address', `${curOrder.address.line1}, ${curOrder.address.city} ${curOrder.address.pincode}`], ['Items', curOrder.items.map(i => `${num(i.qty)} × ${i.name}`).join(', ')]]} /><H>Trip</H></>}
        <DeliveryInfo d={cur} /></>}
    </Modal>
    {dialog}
  </>;
}
