'use client';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { Download, FileText, X } from 'lucide-react';
import { z } from 'zod';
import { label } from '@shared/orders';
import { BarChart, Button, Card, Empty, IconButton, Img, Panel } from '@/components/ui';
import { Confirm } from '@/components/orders/shared';
import { cx, downloadCsv, inrShort, isoDay } from '@/lib/format';
import { decodeDoc, type Group, type Range } from './analytics';

export const useToday = () => useState(() => isoDay())[0];

/* ---------- validation ---------- */
export const int = (l: string, min = 0, max = 1e7) => z.number({ error: `${l} is required` }).int(`${l} must be a whole number`).min(min, `${l} must be at least ${min}`).max(max, `${l} must be at most ${max}`);
export const optNum = (l: string, max = 1e9) => z.string().trim().refine(v => v === '' || (Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= max), `${l} must be a number between 0 and ${max}`);
export const toOpt = (v: string) => (v.trim() === '' ? null : Number(v));
export const fromOpt = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v));
export const dayRule = (l: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, `Select ${l}`);
export const opts = (xs: readonly string[]) => xs.map(value => ({ value, label: label(value) }));

/* ---------- actions ---------- */
type Ask = { title: string; text: string; confirm?: string; run: () => Promise<unknown> | void };
export function useConfirm() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const dialog = <Confirm open={!!ask} title={ask?.title ?? ''} text={ask?.text ?? ''} confirm={ask?.confirm} onClose={() => setAsk(null)} onConfirm={async () => { await ask?.run(); }} />;
  return { ask: setAsk, dialog };
}

export function Act({ onAct, ...p }: Omit<ComponentProps<typeof Button>, 'onClick' | 'loading'> & { onAct: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  return <Button size="sm" variant="outline" {...p} loading={busy} onClick={async () => { setBusy(true); await onAct(); setBusy(false); }} />;
}

export const Export = ({ name, rows, children = 'Export CSV', small }: { name: string; rows: (string | number)[][]; children?: ReactNode; small?: boolean }) =>
  <Button variant="outline" size={small ? 'sm' : 'md'} disabled={rows.length < 2} title={rows.length < 2 ? 'Nothing to export' : undefined} onClick={() => downloadCsv(`${name}-${isoDay()}.csv`, rows)}><Download size={16} />{children}</Button>;

export const Row = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cx('flex flex-wrap items-center gap-1.5', className)}>{children}</div>;

/* ---------- display ---------- */
export const Stats = ({ children }: { children: ReactNode }) => <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{children}</div>;
export const Cell = ({ main, sub }: { main: ReactNode; sub?: ReactNode }) => <div className="min-w-0"><div className="font-semibold">{main}</div>{sub && <div className="text-xs text-mc-muted">{sub}</div>}</div>;
export const Thumb = ({ src, main, sub }: { src?: string; main: ReactNode; sub?: ReactNode }) => <div className="flex min-w-[200px] items-center gap-3"><Img src={src} alt="" sizes="40px" className="h-10 w-10 shrink-0 rounded-lg" /><Cell main={main} sub={sub} /></div>;
export const H = ({ children }: { children: ReactNode }) => <h3 className="mb-2 mt-6 text-sm font-bold first:mt-0">{children}</h3>;
export const Err = ({ children }: { children?: ReactNode }) => (children ? <p role="alert" className="mt-2 text-xs text-mc-danger">{children}</p> : null);

export function Info({ rows }: { rows: [string, ReactNode][] }) {
  return <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">{rows.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-mc-muted">{k}</dt><dd className="break-words font-medium">{v || '—'}</dd></div>)}</dl>;
}

export function Chart({ title, data, action }: { title: string; data: { label: string; value: number }[]; action?: ReactNode }) {
  return <Panel title={title} action={action}>{data.some(d => d.value) ? <BarChart data={data} format={inrShort} /> : <Empty title="No sales in this period" text="Completed and in-progress orders will appear here." />}</Panel>;
}

export function Breakdown({ title, rows, action, note }: { title: string; rows: Group[]; action?: ReactNode; note?: (g: Group) => string }) {
  const max = Math.max(1, ...rows.map(r => r.value));
  return <Panel title={title} action={action}>
    {rows.length ? <ul className="space-y-4">{rows.slice(0, 8).map(r => <li key={r.id}>
      <div className="flex justify-between gap-3 text-sm"><span className="truncate font-medium">{r.name}</span><b className="shrink-0">{inrShort(r.value)}</b></div>
      <div className="mt-1.5 h-2 rounded-full bg-mc-mist"><div className="h-2 rounded-full bg-mc-ink" style={{ width: `${(r.value / max) * 100}%` }} /></div>
      {note && <p className="mt-1 text-xs text-mc-muted">{note(r)}</p>}
    </li>)}</ul> : <Empty title="No sales in this period" />}
  </Panel>;
}

export function Docs({ docs, onRemove }: { docs: string[]; onRemove?: (d: string) => void }) {
  if (!docs.length) return <p className="text-sm text-mc-muted">No documents uploaded.</p>;
  return <ul className="divide-y divide-black/[.06] rounded-xl border border-black/[.07]">{docs.map(d => {
    const { name, url } = decodeDoc(d);
    return <li key={d} className="flex items-center gap-3 px-3 py-2 text-sm"><FileText size={18} className="shrink-0 text-mc-muted" /><span className="min-w-0 flex-1 truncate font-medium">{name}</span>
      {url ? <a href={url} target="_blank" rel="noreferrer" className="font-semibold underline">Open</a> : !onRemove && <span className="text-xs text-mc-muted">On file</span>}
      {onRemove && <IconButton label={`Remove ${name}`} onClick={() => onRemove(d)}><X size={16} /></IconButton>}</li>;
  })}</ul>;
}

/* ---------- controls ---------- */
export function Filter({ label: l, value, onChange, options, all }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; all?: string }) {
  return <select aria-label={l} value={value} onChange={e => onChange(e.target.value)} className="input !w-auto max-w-[220px]">{all && <option value="">{all}</option>}{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
}

export function Toggle({ checked, onChange, label: l, show }: { checked: boolean; onChange: (v: boolean) => Promise<unknown> | void; label: string; show?: boolean }) {
  const [busy, setBusy] = useState(false);
  return <span className="inline-flex items-center gap-2 text-sm font-medium">
    <button type="button" role="switch" aria-checked={checked} aria-label={l} title={l} disabled={busy} onClick={async () => { setBusy(true); await onChange(!checked); setBusy(false); }}
      className={cx('relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50', checked ? 'bg-mc-ink' : 'bg-neutral-300')}>
      <span className={cx('absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform', checked && 'translate-x-5')} /></button>
    {show && l}
  </span>;
}

export function Labeled({ label: l, children, className }: { label: string; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return <div className={cx('min-w-0', className)}><label htmlFor={id} className="mb-1.5 block text-sm font-medium">{l}</label>{children(id)}</div>;
}

const PRESETS: [string, number | null][] = [['All time', null], ['Last 30 days', 30], ['Last 90 days', 90], ['Last 6 months', 182], ['Last 12 months', 365]];
export function RangeBar({ value, onChange, children }: { value: Range; onChange: (r: Range) => void; children?: ReactNode }) {
  const today = useToday();
  const preset = PRESETS.find(([, n]) => (n === null ? !value.from && !value.to : value.to === today && value.from === isoDay(-n)));
  return <Card className="mb-6 p-4">
    <div className="flex flex-wrap items-end gap-3">
      <Labeled label="Period">{id => <select id={id} className="input" value={preset?.[0] ?? 'custom'} onChange={e => { const n = PRESETS.find(p => p[0] === e.target.value)?.[1]; onChange(n ? { from: isoDay(-n), to: today } : { from: '', to: '' }); }}>
        {PRESETS.map(([p]) => <option key={p}>{p}</option>)}{!preset && <option value="custom" disabled>Custom</option>}</select>}</Labeled>
      <Labeled label="From">{id => <input id={id} type="date" className="input" value={value.from} max={value.to || today} onChange={e => onChange({ ...value, from: e.target.value })} />}</Labeled>
      <Labeled label="To">{id => <input id={id} type="date" className="input" value={value.to} min={value.from} max={today} onChange={e => onChange({ ...value, to: e.target.value })} />}</Labeled>
      <div className="flex flex-wrap gap-2 sm:ml-auto">{children}</div>
    </div>
    {value.from && value.to && value.from > value.to && <Err>The start date must be before the end date.</Err>}
  </Card>;
}
