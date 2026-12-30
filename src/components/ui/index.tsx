'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, Loader2, Minus, Plus, Star, X, type LucideIcon } from 'lucide-react';
import { label as statusLabel } from '@shared/orders';
import { cx } from '@/lib/format';

type Variant = 'primary' | 'dark' | 'outline' | 'ghost' | 'danger';
const V: Record<Variant, string> = {
  primary: 'yellow-button', dark: 'bg-mc-ink text-white hover:bg-neutral-700', outline: 'border border-mc-line bg-white text-mc-ink hover:border-mc-ink',
  ghost: 'text-mc-ink hover:bg-black/5', danger: 'border border-red-200 bg-white text-mc-danger hover:bg-red-50',
};
const S = { sm: 'min-h-8 px-3 text-xs rounded-lg gap-1.5', md: 'min-h-[42px] px-4 text-sm rounded-[10px] gap-2', lg: 'min-h-12 px-6 text-[15px] rounded-xl gap-2' };
export const btn = (v: Variant = 'primary', s: keyof typeof S = 'md', extra?: string) => cx('inline-flex items-center justify-center font-semibold transition-colors disabled:opacity-50 whitespace-nowrap', V[v], S[s], extra);

export function Button({ variant, size, loading, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: keyof typeof S; loading?: boolean }) {
  return <button type="button" {...p} disabled={p.disabled || loading} className={btn(variant, size, className)}>{loading && <Loader2 size={15} className="animate-spin" />}{children}</button>;
}
export function ButtonLink({ href, variant, size, className, children }: { href: string; variant?: Variant; size?: keyof typeof S; className?: string; children: ReactNode }) {
  return <Link href={href} className={btn(variant, size, className)}>{children}</Link>;
}
export function IconButton({ label, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} {...p} className={cx('inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-black/5 disabled:opacity-40', className)}>{children}</button>;
}

export const Card = ({ className, children }: { className?: string; children: ReactNode }) => <div className={cx('rounded-2xl border border-black/[.07] bg-white shadow-soft', className)}>{children}</div>;
export function Panel({ title, action, children, className, flush }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return <Card className={cx('min-w-0 overflow-hidden', className)}><div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[.06] px-5 py-4"><h2 className="font-bold">{title}</h2>{action}</div><div className={flush ? '' : 'p-5'}>{children}</div></Card>;
}
export function PageHeader({ title, sub, action }: { title: string; sub?: ReactNode; action?: ReactNode }) {
  return <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>{sub && <div className="mt-1 text-sm text-mc-muted">{sub}</div>}</div>{action && <div className="flex flex-wrap gap-2">{action}</div>}</div>;
}
export const Page = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cx('container-wide py-6 sm:py-8', className)}>{children}</div>;

const TONES: Record<string, string> = {
  green: 'bg-green-50 text-green-800 ring-green-600/20', amber: 'bg-amber-50 text-amber-900 ring-amber-600/25', red: 'bg-red-50 text-red-800 ring-red-600/20',
  blue: 'bg-sky-50 text-sky-800 ring-sky-600/20', grey: 'bg-neutral-100 text-neutral-700 ring-neutral-500/20',
};
const STATUS_TONE: Record<string, string> = {
  delivered: 'green', paid: 'green', verified: 'green', active: 'green', resolved: 'green', accepted: 'blue', completed: 'green', settled: 'green', approved: 'green',
  placed: 'amber', pending: 'amber', open: 'amber', return_requested: 'amber', initiated: 'amber', scheduled: 'grey', draft: 'grey', high: 'red',
  packed: 'blue', dispatched: 'blue', in_transit: 'blue', assigned: 'blue', quoted: 'blue', in_progress: 'blue', processing: 'blue', partially_refunded: 'amber',
  submitted: 'amber', documentation_review: 'blue', customer_contact_pending: 'blue', site_verification_pending: 'blue', published: 'green', new: 'amber', contacted: 'blue', upheld: 'green', removed: 'red',
  rejected: 'red', cancelled: 'red', failed: 'red', suspended: 'red', declined: 'red',
};
export const Badge = ({ tone = 'grey', children }: { tone?: string; children: ReactNode }) => <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', TONES[tone])}>{children}</span>;
export const StatusBadge = ({ status }: { status: string }) => <Badge tone={STATUS_TONE[status]}>{statusLabel(status)}</Badge>;

export function Rating({ value, count }: { value: number; count?: number }) {
  if (!value) return <span className="text-xs text-mc-muted">No ratings yet</span>;
  return <span className="inline-flex items-center gap-1 text-xs" aria-label={`Rated ${value} out of 5`}><Star size={13} className="fill-mc-yellow text-mc-yellow" aria-hidden /><b>{value.toFixed(1)}</b>{count !== undefined && <span className="text-mc-muted">({count.toLocaleString('en-IN')})</span>}</span>;
}

export function Img({ src, alt, className, sizes = '(max-width:640px) 50vw, 300px', priority }: { src?: string; alt: string; className?: string; sizes?: string; priority?: boolean }) {
  const [bad, setBad] = useState<string | null>(null);
  const s = !src || bad === src ? '/images/placeholder.svg' : src;
  return <div className={cx('relative overflow-hidden bg-mc-mist', className)}><Image src={s} alt={alt} fill sizes={sizes} priority={priority} unoptimized={!s.startsWith('/images/') || s.endsWith('.svg')} onError={() => setBad(src ?? null)} className="object-cover" /></div>;
}

export function QtyInput({ value, onChange, min = 1, max = 1e7, step = 1, small }: { value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; small?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const set = (n: number) => { onChange(Math.max(min, Math.min(Math.max(min, max), Math.round(n) || min))); setDraft(null); };
  const h = small ? 'h-8' : 'h-[42px]';
  return <div className={cx('inline-flex items-stretch overflow-hidden rounded-[10px] border border-mc-line bg-white', h)}>
    <button type="button" aria-label="Decrease quantity" disabled={value <= min} onClick={() => set(value - step)} className="px-2.5 hover:bg-mc-mist disabled:opacity-30"><Minus size={14} /></button>
    <input aria-label="Quantity" inputMode="numeric" value={draft ?? value} onChange={e => setDraft(e.target.value.replace(/\D/g, ''))} onBlur={() => draft !== null && set(Number(draft))} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); set(Number(draft ?? value)); } }} className={cx('border-x border-mc-line text-center text-sm font-semibold outline-none focus:bg-mc-yellowSoft', small ? 'w-14' : 'w-20')} />
    <button type="button" aria-label="Increase quantity" disabled={value >= max} onClick={() => set(value + step)} className="px-2.5 hover:bg-mc-mist disabled:opacity-30"><Plus size={14} /></button>
  </div>;
}

export function Modal({ open, onClose, title, children, side, wide, bare }: { open: boolean; onClose: () => void; title: string; children: ReactNode; side?: 'left' | 'right'; wide?: boolean; bare?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open && !d.open) { d.showModal(); document.body.style.overflow = 'hidden'; }
    if (!open && d.open) d.close();
    return () => { if (open) document.body.style.overflow = ''; };
  }, [open]);
  const pos = side ? cx('fixed inset-y-0 m-0 h-dvh max-h-dvh w-full max-w-md', side === 'right' ? 'left-auto right-0' : 'left-0 right-auto max-w-xs') : cx('m-auto max-h-[92dvh] w-[calc(100%-20px)] rounded-2xl', wide ? 'max-w-3xl' : 'max-w-lg');
  return <dialog ref={ref} aria-labelledby={id} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === ref.current) onClose(); }} className={cx('overflow-hidden bg-white p-0 text-mc-ink shadow-2xl backdrop:bg-black/45', pos)}>
    {open && <div className={cx('flex flex-col', side ? 'h-full' : 'max-h-[92dvh]')}>
      {bare ? <><h2 id={id} className="sr-only">{title}</h2>{children}</> : <>
        <div className="flex items-center justify-between border-b border-black/[.07] px-5 py-3.5"><h2 id={id} className="text-lg font-bold">{title}</h2><IconButton label="Close" onClick={onClose}><X size={20} /></IconButton></div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div></>}
    </div>}
  </dialog>;
}

export function Empty({ icon: Icon = Inbox, title, text, action }: { icon?: LucideIcon; title: string; text?: string; action?: ReactNode }) {
  return <div className="flex flex-col items-center px-6 py-12 text-center"><div className="mb-4 rounded-2xl bg-mc-mist p-4"><Icon size={28} className="text-mc-steel" /></div><p className="font-bold">{title}</p>{text && <p className="mt-1 max-w-sm text-sm text-mc-muted">{text}</p>}{action && <div className="mt-5">{action}</div>}</div>;
}
export const Loading = ({ rows = 3 }: { rows?: number }) => <div role="status" aria-label="Loading" className="space-y-3 py-4">{Array.from({ length: rows }, (_, i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-black/[.06]" />)}</div>;
export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return <Empty icon={AlertTriangle} title="Something went wrong" text={message} action={retry && <Button onClick={retry}>Try again</Button>} />;
}
export const Notice = ({ tone = 'amber', children }: { tone?: 'amber' | 'red' | 'green' | 'grey'; children: ReactNode }) => <div role={tone === 'red' ? 'alert' : 'note'} className={cx('rounded-xl px-4 py-3 text-sm ring-1 ring-inset', TONES[tone])}>{children}</div>;

export function Pagination({ page, pages, onChange }: { page: number; pages: number; onChange: (p: number) => void }) {
  if (pages <= 1) return null;
  const list = Array.from({ length: pages }, (_, i) => i + 1).filter(p => p === 1 || p === pages || Math.abs(p - page) <= 1);
  return <nav aria-label="Pagination" className="mt-6 flex items-center justify-center gap-1.5">
    <IconButton label="Previous page" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={18} /></IconButton>
    {list.map((p, i) => <span key={p} className="flex items-center gap-1.5">{i > 0 && p - list[i - 1] > 1 && <span>…</span>}<button aria-current={p === page ? 'page' : undefined} onClick={() => onChange(p)} className={cx('h-9 min-w-9 rounded-lg px-2 text-sm font-semibold', p === page ? 'bg-mc-ink text-white' : 'bg-white hover:bg-black/5')}>{p}</button></span>)}
    <IconButton label="Next page" disabled={page >= pages} onClick={() => onChange(page + 1)}><ChevronRight size={18} /></IconButton>
  </nav>;
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (t: T) => void }) {
  return <div role="tablist" className="scrollbar-hide mb-4 flex gap-1 overflow-x-auto">{tabs.map(t => <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)} className={cx('whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold', value === t.id ? 'bg-mc-ink text-white' : 'bg-white text-mc-muted hover:text-mc-ink')}>{t.label}</button>)}</div>;
}

export function Stat({ label, value, icon: Icon, hint }: { label: string; value: ReactNode; icon: LucideIcon; hint?: string }) {
  return <Card className="p-4 sm:p-5"><div className="flex items-start justify-between gap-2"><p className="text-sm text-mc-muted">{label}</p><span className="rounded-lg bg-mc-yellowSoft p-2 text-mc-amberText"><Icon size={17} /></span></div><p className="mt-1 text-xl font-extrabold tracking-tight sm:text-2xl">{value}</p>{hint && <p className="mt-1 text-xs text-mc-muted">{hint}</p>}</Card>;
}

export function BarChart({ data, format }: { data: { label: string; value: number }[]; format: (n: number) => string }) {
  const max = Math.max(1, ...data.map(d => d.value));
  return <div className="flex h-52 items-end gap-2 sm:gap-4" role="img" aria-label={data.map(d => `${d.label}: ${format(d.value)}`).join(', ')}>
    {data.map((d, i) => <div key={d.label} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5" title={`${d.label}: ${format(d.value)}`}>
      <span className="truncate text-[10px] font-semibold text-mc-muted sm:text-xs">{d.value ? format(d.value) : ''}</span>
      <div className={cx('w-full max-w-12 rounded-t-md transition-colors', i === data.length - 1 ? 'bg-mc-yellow' : 'bg-neutral-300 group-hover:bg-mc-ink')} style={{ height: `${Math.max(2, (d.value / max) * 75)}%` }} />
      <span className="text-xs text-mc-muted">{d.label}</span></div>)}
  </div>;
}

export interface Column<T> { head: string; cell: (r: T) => ReactNode; className?: string }
export function DataTable<T>({ rows, cols, rowKey, search, empty = 'Nothing here yet', pageSize = 10, toolbar }: { rows: T[]; cols: Column<T>[]; rowKey: (r: T) => string; search?: (r: T) => string; empty?: string; pageSize?: number; toolbar?: ReactNode }) {
  const [q, setQ] = useState(''); const [page, setPage] = useState(1);
  const f = q && search ? rows.filter(r => search(r).toLowerCase().includes(q.toLowerCase())) : rows;
  const pages = Math.max(1, Math.ceil(f.length / pageSize)); const p = Math.min(page, pages);
  return <Card className="overflow-hidden">
    {(search || toolbar) && <div className="flex flex-wrap items-center gap-3 border-b border-black/[.06] p-3">{search && <input type="search" aria-label="Search table" placeholder="Search…" value={q} onChange={e => { setQ(e.target.value); setPage(1); }} className="input max-w-xs" />}{toolbar}<span className="ml-auto text-xs text-mc-muted">{f.length} record{f.length === 1 ? '' : 's'}</span></div>}
    {f.length === 0 ? <Empty title={q ? 'No matching records' : empty} /> : <div className="overflow-x-auto"><table className="table"><thead><tr>{cols.map((c, i) => <th key={i} scope="col" className={c.className}>{c.head}</th>)}</tr></thead>
      <tbody>{f.slice((p - 1) * pageSize, p * pageSize).map(r => <tr key={rowKey(r)} className="hover:bg-neutral-50">{cols.map((c, i) => <td key={i} className={c.className}>{c.cell(r)}</td>)}</tr>)}</tbody></table></div>}
    {pages > 1 && <div className="pb-4"><Pagination page={p} pages={pages} onChange={setPage} /></div>}
  </Card>;
}
