'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { LifeBuoy, Plus } from 'lucide-react';
import { z } from 'zod';
import type { Order, Ticket } from '@shared/types';
import { Badge, Button, Card, Empty, Loading, Modal, Notice, PageHeader, Panel, StatusBadge } from '@/components/ui';
import { SchemaForm, rules } from '@/components/ui/form';
import { cx, date, dateTime } from '@/lib/format';
import { useAccount, useAction } from './common';

const ticketSchema = z.object({ subject: rules.text('Subject', 5, 150), orderId: z.string(), priority: z.enum(['low', 'normal', 'high']), text: rules.text('Message', 10, 2000) });
const replySchema = z.object({ text: rules.text('Reply', 2, 2000) });
const msg = (text: string): Ticket['messages'][number] => ({ from: 'customer', text, at: new Date().toISOString() });

function Thread({ t, order }: { t: Ticket; order?: Order }) {
  const { run } = useAccount();
  const { busy, act } = useAction();
  const resolved = t.status === 'resolved';
  return <Panel title={t.subject} action={<div className="flex items-center gap-2"><StatusBadge status={t.status} />
    {!resolved && <Button size="sm" variant="outline" loading={!!busy} onClick={() => act('r', api => api.update('tickets', t.id, { status: 'resolved' }), 'Ticket marked as resolved')}>Mark resolved</Button>}</div>}>
    {order && <p className="mb-4 text-sm text-mc-muted">About order <Link className="font-semibold text-mc-ink underline" href={`/account/orders/${order.id}`}>{order.number}</Link></p>}
    <ol className="mb-5 max-h-[420px] space-y-3 overflow-y-auto">{t.messages.map((m, i) => <li key={i} className={cx('flex', m.from === 'customer' && 'justify-end')}>
      <div className={cx('max-w-[85%] rounded-2xl px-4 py-2.5 text-sm', m.from === 'customer' ? 'bg-mc-ink text-white' : 'bg-mc-mist')}>
        <p className="text-xs font-semibold opacity-70">{m.from === 'customer' ? 'You' : 'MaterialsCart support'} · {dateTime(m.at)}</p>
        <p className="mt-1 whitespace-pre-line break-words">{m.text}</p>
      </div>
    </li>)}</ol>
    {resolved && <p className="mb-3 text-sm text-mc-muted">This ticket is resolved. Replying will reopen it.</p>}
    <SchemaForm cols={1} resetOnDone schema={replySchema} defaults={{ text: '' }} submit={resolved ? 'Reply and reopen' : 'Send reply'}
      fields={[{ name: 'text', label: 'Reply', type: 'textarea' }]}
      onSubmit={async v => (await run(api => api.update('tickets', t.id, { messages: [...t.messages, msg(v.text)], ...(resolved && { status: 'open' as const }) }), 'Reply sent')).ok} />
  </Panel>;
}

function Support({ orderParam }: { orderParam: string | null }) {
  const { db, user, run, mine } = useAccount();
  const orders = mine(db.orders);
  const tickets = mine(db.tickets).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const prefill = orders.find(o => o.id === orderParam || o.number === orderParam);
  const [creating, setCreating] = useState(!!orderParam);
  const [sel, setSel] = useState<string | null>(null);
  const current = tickets.find(t => t.id === sel) ?? tickets[0];
  const add = <Button onClick={() => setCreating(true)}><Plus size={16} />New ticket</Button>;

  return <>
    <PageHeader title="Support" sub="Get help with orders, payments and deliveries." action={tickets.length > 0 && add} />
    {current ? <div className="grid items-start gap-5 md:grid-cols-[280px_minmax(0,1fr)]">
      <Card className="max-h-[560px] divide-y divide-black/[.06] overflow-y-auto">{tickets.map(t => <button key={t.id} type="button" aria-current={t.id === current.id} onClick={() => setSel(t.id)} className={cx('block w-full p-4 text-left', t.id === current.id ? 'bg-mc-mist' : 'hover:bg-neutral-50')}>
        <p className="line-clamp-2 text-sm font-semibold">{t.subject}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-mc-muted"><StatusBadge status={t.status} />{t.priority === 'high' && <Badge tone="red">High</Badge>}{date(t.updatedAt)}</div>
      </button>)}</Card>
      <Thread key={current.id} t={current} order={orders.find(o => o.id === current.orderId)} />
    </div> : <Card><Empty icon={LifeBuoy} title="No support tickets" text="Raise a ticket and our team will reply here." action={add} /></Card>}

    <Modal open={creating} onClose={() => setCreating(false)} title="New support ticket">
      {orderParam && !prefill && <div className="mb-4"><Notice>We could not find that order in your account. You can pick another one below.</Notice></div>}
      <SchemaForm<z.infer<typeof ticketSchema>> schema={ticketSchema} submit="Submit ticket"
        defaults={{ subject: prefill ? `Help with order ${prefill.number}` : '', orderId: prefill?.id ?? '', priority: 'normal', text: '' }}
        fields={[
          { name: 'subject', label: 'Subject', full: true },
          { name: 'orderId', label: 'Related order', type: 'select', options: [{ value: '', label: 'None' }, ...orders.map(o => ({ value: o.id, label: `${o.number} · ${date(o.createdAt)}` }))] },
          { name: 'priority', label: 'Priority', type: 'select', options: [{ value: 'low', label: 'Low' }, { value: 'normal', label: 'Normal' }, { value: 'high', label: 'High' }] },
          { name: 'text', label: 'How can we help?', type: 'textarea', full: true },
        ]}
        onSubmit={async v => {
          const r = await run(api => api.create('tickets', { userId: user.id, name: user.name, email: user.email, subject: v.subject, orderId: v.orderId || undefined, priority: v.priority, status: 'open', messages: [msg(v.text)] }), 'Ticket created');
          if (r.ok) { setSel(r.data.id); setCreating(false); }
        }} />
    </Modal>
  </>;
}

function FromQuery() {
  const o = useSearchParams().get('order');
  return <Support key={o ?? ''} orderParam={o} />;
}
export const SupportPage = () => <Suspense fallback={<Loading />}><FromQuery /></Suspense>;
