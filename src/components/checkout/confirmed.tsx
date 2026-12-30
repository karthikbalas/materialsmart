'use client';
import { useState } from 'react';
import { CheckCircle2, Clock, Package, XCircle } from 'lucide-react';
import { label } from '@shared/orders';
import { AddressText, Info, InvoiceButton, PayNow, awaitingPayment, methodLabel, useAccount } from '@/components/account/common';
import { Guard, OrderItems, Totals } from '@/components/orders/shared';
import { Button, ButtonLink, Card, Empty, Notice, Page, Panel, StatusBadge } from '@/components/ui';
import { date, inr } from '@/lib/format';

function Confirmed({ id }: { id: string }) {
  const { db, user, refresh, supplierName } = useAccount();
  const [checking, setChecking] = useState(false);
  const orders = db.orders.filter(o => o.checkoutId === id && o.userId === user.id);
  if (!orders.length) return <Page><Card><Empty icon={Package} title="Order not found" text="We could not find this checkout in your account." action={<ButtonLink href="/account/orders">View my orders</ButtonLink>} /></Card></Page>;

  const first = orders[0];
  const p = db.payments.find(x => x.checkoutId === id || x.id === first.paymentId);
  const waiting = awaitingPayment(p);
  const failed = p?.status === 'failed';
  const sum = (k: 'subtotal' | 'discount' | 'tax' | 'deliveryCharge' | 'total') => Math.round(orders.reduce((a, o) => a + o[k], 0) * 100) / 100;
  const Icon = failed ? XCircle : waiting ? Clock : CheckCircle2;

  return <Page><div className="mx-auto max-w-5xl space-y-6">
    <div className="py-4 text-center">
      <Icon size={52} className={`mx-auto ${failed ? 'text-mc-danger' : waiting ? 'text-mc-amberText' : 'text-mc-success'}`} />
      <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">{failed ? 'Payment failed' : waiting ? 'Complete your payment' : p?.demo ? 'Demo order placed' : 'Thank you, your order is placed'}</h1>
      <p className="mt-2 text-sm text-mc-muted">{failed ? 'We could not complete your payment.' : waiting ? 'Your order is reserved. Pay within 60 minutes to confirm it. If you have already paid, check the status.'
        : orders.length > 1 ? `Your purchase was split into ${orders.length} orders, one for each supplier.` : 'The supplier will confirm your order shortly.'}</p>
      {waiting && p && <div className="mt-4 flex flex-wrap justify-center gap-2"><PayNow payment={p} /><Button variant="outline" loading={checking} onClick={async () => { setChecking(true); await refresh(); setChecking(false); }}>Check payment status</Button></div>}
      {failed && <ButtonLink className="mt-4" href={`/account/support?order=${encodeURIComponent(first.id)}`}>Contact support</ButtonLink>}
    </div>
    {p?.demo && <Notice>This is a demo order. No real payment was taken.</Notice>}

    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-5">{orders.map(o => {
        const d = db.deliveries.find(x => x.orderId === o.id);
        return <Panel key={o.id} title={<span>{o.number} <span className="font-normal text-mc-muted">· {supplierName(o.supplierId)}</span></span>} action={<StatusBadge status={o.status} />}>
          <p className="text-sm text-mc-muted">{label(o.deliverySpeed)} delivery on <b className="text-mc-ink">{date(o.scheduledDate)}</b>{d && ` · ${d.vehicleType}`}</p>
          <OrderItems order={o} />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-black/[.06] pt-4">
            <p className="text-sm">Order total <b className="ml-1 text-base">{inr(o.total)}</b></p>
            <div className="flex gap-2"><InvoiceButton order={o} /><ButtonLink size="sm" variant="dark" href={`/account/orders/${o.id}`}>Track order</ButtonLink></div>
          </div>
        </Panel>;
      })}</div>
      <div className="space-y-5">
        <Panel title="Summary" action={p && <StatusBadge status={p.status} />}>
          <Totals subtotal={sum('subtotal')} discount={sum('discount')} tax={sum('tax')} delivery={sum('deliveryCharge')} total={sum('total')} />
          {p && <div className="mt-4 border-t border-black/[.06] pt-4"><Info rows={[['Payment', methodLabel(p.method)], ['Reference', p.reference || '—']]} /></div>}
        </Panel>
        <Panel title="Delivering to"><AddressText a={first.address} /></Panel>
        <div className="grid gap-2"><ButtonLink href="/products">Continue shopping</ButtonLink><ButtonLink href="/account/orders" variant="outline">All orders</ButtonLink></div>
      </div>
    </div>
  </div></Page>;
}

export const ConfirmedPage = ({ id }: { id: string }) => <Guard><Confirmed id={id} /></Guard>;
