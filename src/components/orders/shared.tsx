'use client';
/** Building blocks shared by customer, supplier and admin screens. */
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Check, ImagePlus, Lock, X } from 'lucide-react';
import { z } from 'zod';
import { FLOW, label } from '@shared/orders';
import type { Order, Role } from '@shared/types';
import { getApi } from '@/services';
import { useStore } from '@/state/store';
import { Button, ButtonLink, Card, Empty, ErrorState, Img, Loading, Modal, Page } from '@/components/ui';
import { SchemaForm, rules } from '@/components/ui/form';
import { cx, dateTime, errMsg, inr, num } from '@/lib/format';

/** Client-side route guard. The API enforces the same rules server-side. */
export function Guard({ roles, children, as }: { roles?: Role[]; children: ReactNode; as?: string }) {
  const { user, ready, loadError, refresh, logout } = useStore();
  const path = usePathname();
  if (!ready) return <Page><Loading /></Page>;
  if (loadError) return <Page><ErrorState message={loadError} retry={refresh} /></Page>;
  if (!user) return <Page><Card><Empty icon={Lock} title="Please sign in" text="Sign in to your MaterialsCart account to continue." action={<ButtonLink href={`/login?next=${encodeURIComponent(path + window.location.search)}${as ? `&as=${as}` : ''}`}>Sign in</ButtonLink>} /></Card></Page>;
  if (roles && !roles.includes(user.role)) return <Page><Card><Empty icon={Lock} title="You don't have access to this area" text={`You are signed in as ${user.email} (${user.role}).`} action={<div className="flex gap-2"><ButtonLink href="/" variant="outline">Go home</ButtonLink><Button onClick={logout}>Sign out</Button></div>} /></Card></Page>;
  return <>{children}</>;
}

export function OrderProgress({ order }: { order: Order }) {
  const i = FLOW.indexOf(order.status);
  if (i < 0) return null;
  return <ol className="flex" aria-label="Order progress">{FLOW.map((s, k) => <li key={s} aria-current={k === i ? 'step' : undefined} className="relative flex flex-1 flex-col items-center text-center">
    {k > 0 && <span className={cx('absolute right-1/2 top-3.5 h-0.5 w-full', k <= i ? 'bg-mc-yellow' : 'bg-mc-line')} />}
    <span className={cx('relative z-10 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold', k <= i ? 'bg-mc-yellow' : 'border-2 border-mc-line bg-white text-mc-muted')}>{k <= i ? <Check size={14} /> : k + 1}</span>
    <span className={cx('mt-1.5 text-[10px] sm:text-xs', k <= i ? 'font-semibold' : 'text-mc-muted')}>{label(s)}</span></li>)}</ol>;
}

export function Timeline({ order }: { order: Order }) {
  return <ol className="space-y-4 border-l-2 border-mc-line pl-5">{[...order.timeline].reverse().map((e, i) => <li key={i} className="relative"><span className={cx('absolute -left-[27px] top-1 h-3 w-3 rounded-full ring-4 ring-white', i === 0 ? 'bg-mc-yellow' : 'bg-neutral-400')} /><p className="text-sm font-semibold">{label(e.status)}</p><p className="text-xs text-mc-muted">{dateTime(e.at)}{e.note ? ` · ${e.note}` : ''}</p></li>)}</ol>;
}

export function OrderItems({ order }: { order: Order }) {
  const { db, unitLabel } = useStore();
  return <ul className="divide-y divide-black/[.06]">{order.items.map(it => { const p = db.products.find(x => x.id === it.productId); return <li key={it.offerId} className="flex items-center gap-3 py-3">
    <Img src={it.image} alt="" sizes="56px" className="h-14 w-14 shrink-0 rounded-lg" />
    <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{p ? <Link className="hover:underline" href={`/product/${p.slug}`}>{it.name}</Link> : it.name}</p><p className="text-xs text-mc-muted">{num(it.qty)} {unitLabel(it.unit)} × {inr(it.unitPrice)} · GST {it.gstRate}%</p></div>
    <p className="text-sm font-bold">{inr(it.total)}</p></li>; })}</ul>;
}

export function Totals({ subtotal, discount, tax, delivery, total }: { subtotal: number; discount: number; tax: number; delivery: number; total: number }) {
  const row = (l: string, v: ReactNode, c = '') => <div className={cx('flex justify-between gap-4 py-1 text-sm', c)}><dt>{l}</dt><dd className="font-semibold">{v}</dd></div>;
  return <dl>{row('Subtotal', inr(subtotal))}{discount > 0 && row('Coupon discount', `−${inr(discount)}`, 'text-mc-success')}{row('Estimated GST', inr(tax))}{row('Delivery charges', delivery ? inr(delivery) : 'Free')}<div className="mt-2 flex justify-between border-t border-black/10 pt-3 text-base font-extrabold"><dt>Total</dt><dd>{inr(total)}</dd></div></dl>;
}
export const OrderTotals = ({ order: o }: { order: Order }) => <Totals subtotal={o.subtotal} discount={o.discount} tax={o.tax} delivery={o.deliveryCharge} total={o.total} />;

const reasonSchema = z.object({ reason: rules.text('Reason', 5, 300) });
export function ReasonModal({ open, title, submit, onClose, onSubmit }: { open: boolean; title: string; submit: string; onClose: () => void; onSubmit: (reason: string) => Promise<unknown> }) {
  return <Modal open={open} onClose={onClose} title={title}><SchemaForm cols={1} schema={reasonSchema} defaults={{ reason: '' }} fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]} submit={submit} onSubmit={async v => { await onSubmit(v.reason); onClose(); }} /></Modal>;
}

export function Confirm({ open, title, text, confirm = 'Confirm', onClose, onConfirm }: { open: boolean; title: string; text: string; confirm?: string; onClose: () => void; onConfirm: () => unknown }) {
  const [busy, setBusy] = useState(false);
  return <Modal open={open} onClose={onClose} title={title}><p className="text-sm text-mc-muted">{text}</p><div className="mt-6 flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="dark" loading={busy} onClick={async () => { setBusy(true); await onConfirm(); setBusy(false); onClose(); }}>{confirm}</Button></div></Modal>;
}

export function ImageUpload({ value, onChange, max = 5 }: { value: string[]; onChange: (v: string[]) => void; max?: number }) {
  const { toast } = useStore();
  const [busy, setBusy] = useState(false);
  const add = async (files: FileList | null) => {
    if (!files?.length) return; setBusy(true);
    const out = [...value];
    for (const f of [...files].slice(0, max - value.length)) { try { out.push((await getApi().upload(f, f.name)).url); } catch (e) { toast(errMsg(e), 'error'); } }
    onChange(out); setBusy(false);
  };
  return <div className="flex flex-wrap gap-3">
    {value.map((src, i) => <div key={i} className="relative"><Img src={src} alt={`Upload ${i + 1}`} sizes="96px" className="h-24 w-24 rounded-xl" /><button type="button" aria-label="Remove image" onClick={() => onChange(value.filter((_, k) => k !== i))} className="absolute -right-2 -top-2 rounded-full bg-mc-ink p-1 text-white"><X size={12} /></button></div>)}
    {value.length < max && <label className="flex h-24 w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-mc-line text-xs font-medium text-mc-muted focus-within:border-mc-yellow hover:border-mc-ink"><ImagePlus size={20} />{busy ? 'Uploading…' : 'Add image'}<input type="file" accept="image/png,image/jpeg,image/webp" multiple={max > 1} disabled={busy} className="sr-only" onChange={e => { void add(e.target.files); e.target.value = ''; }} /></label>}
  </div>;
}
