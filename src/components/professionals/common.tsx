'use client';
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BadgeCheck, Building2, Clock3, FileText, FlaskConical, GitCompareArrows, MapPin, Star, Upload, X } from 'lucide-react';
import { CRITERIA, categoryLabel, experienceYears, overall, placeOf, type Contractor, type FileRef, type ProListing, type ProjectCard, type RatingSummary, type ReviewRatings } from '@shared/professionals';
import { getApi } from '@/services';
import { usePro } from '@/state/professionals';
import { useStore } from '@/state/store';
import { Badge, ButtonLink, Card, IconButton, Img, btn } from '@/components/ui';
import { cx, errMsg } from '@/lib/format';

/* ---------- formatting ---------- */
const trim = (n: number) => String(Math.round(n * 10) / 10);
/** Rounded on purpose: costs in this module are approximate. */
export const approx = (n: number) => (n >= 1e7 ? `₹${trim(n / 1e7)} Cr` : n >= 1e5 ? `₹${trim(n / 1e5)} L` : `₹${Math.round(n).toLocaleString('en-IN')}`);
export const budgetRange = (c: Contractor) => (c.budgetMin ? `${approx(c.budgetMin)} – ${approx(c.budgetMax)}` : `Up to ${approx(c.budgetMax)}`);
/** Formatted in UTC so the server and browser always agree. */
export const monthYear = (s: string | null) => (s ? new Date(s).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');
export const years = (n: number) => `${n} yr${n === 1 ? '' : 's'}`;
export const months = (n: number) => `${n} month${n === 1 ? '' : 's'}`;
export const profileHref = (c: Contractor) => `/professionals/${c.slug}`;
export const projectHref = (id: string) => `/professionals/projects/${id}`;
export const requestHref = (ids: string[]) => `/professionals/request?contractor=${ids.map(encodeURIComponent).join(',')}`;

/* ---------- badges ---------- */
export function VerifiedBadge({ verified, className }: { verified: boolean; className?: string }) {
  return verified
    ? <span title="MaterialsCart has checked this contractor's business documents" className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-mc-yellow px-2.5 py-1 text-[11px] font-bold text-mc-ink', className)}><BadgeCheck size={14} aria-hidden />Verified contractor</span>
    : <span title="Business documents have not been approved yet" className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-mc-muted ring-1 ring-inset ring-mc-line', className)}><Clock3 size={13} aria-hidden />Not verified yet</span>;
}
export const SponsoredTag = () => <span title="This contractor paid for this placement. It does not affect ratings or ranking." className="inline-flex items-center rounded-full bg-mc-ink/85 px-2.5 py-1 text-[11px] font-semibold text-white">Sponsored</span>;
export const DemoTag = ({ show }: { show: boolean }) => (show ? <Badge tone="amber"><FlaskConical size={11} aria-hidden />Demo profile</Badge> : null);
export function DemoStrip({ show }: { show: boolean }) {
  if (!show) return null;
  return <p role="note" className="flex items-start gap-2 rounded-xl bg-mc-yellowSoft px-4 py-3 text-sm text-amber-950"><FlaskConical size={16} className="mt-0.5 shrink-0" aria-hidden /><span><b>Demonstration data.</b> These contractors, projects and reviews are fictional and the photographs are stock images. “Verified” shows how the label will look; no real business has been checked.</span></p>;
}

/* ---------- ratings ---------- */
export function Stars({ value, size = 15 }: { value: number; size?: number }) {
  return <span role="img" aria-label={`${value.toFixed(1)} out of 5`} className="inline-flex gap-0.5">{[1, 2, 3, 4, 5].map(n => <span key={n} className="relative" style={{ width: size, height: size }}>
    <Star size={size} className="absolute inset-0 fill-neutral-200 text-neutral-200" aria-hidden /><span className="absolute inset-0 overflow-hidden" style={{ width: `${Math.max(0, Math.min(1, value - n + 1)) * 100}%` }}><Star size={size} className="fill-mc-yellow text-mc-yellow" aria-hidden /></span></span>)}</span>;
}
export const RatingLine = ({ rating }: { rating: RatingSummary }) => rating.count
  ? <span className="inline-flex items-center gap-1.5 text-sm"><Stars value={rating.value} /><b>{rating.value.toFixed(1)}</b><span className="text-xs text-mc-muted">({rating.count} verified review{rating.count === 1 ? '' : 's'})</span></span>
  : <span className="text-xs text-mc-muted">No customer reviews yet</span>;
export function CriteriaBars({ values }: { values: ReviewRatings }) {
  return <dl className="space-y-2.5">{CRITERIA.map(c => <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_90px_28px] items-center gap-3 text-sm sm:grid-cols-[minmax(0,1fr)_140px_28px]">
    <dt>{c.label}</dt><dd aria-hidden className="h-1.5 rounded-full bg-neutral-200"><span className="block h-1.5 rounded-full bg-mc-yellow" style={{ width: `${(values[c.id] / 5) * 100}%` }} /></dd><dd className="text-right font-bold">{values[c.id].toFixed(1)}</dd></div>)}</dl>;
}
export const reviewScore = (r: ReviewRatings) => Math.round(overall(r) * 10) / 10;

/* ---------- cards ---------- */
const Fact = ({ label, value }: { label: string; value: ReactNode }) => <div className="min-w-0"><dt className="text-[11px] text-mc-muted">{label}</dt><dd className="truncate text-[13px] font-bold">{value}</dd></div>;

export function CompareToggle({ c, className }: { c: Contractor; className?: string }) {
  const { compare, toggleCompare } = usePro();
  const on = compare.includes(c.id);
  return <button type="button" aria-pressed={on} aria-label={`Compare ${c.businessName}`} onClick={() => toggleCompare(c.id)} className={btn(on ? 'dark' : 'outline', 'sm', className)}><GitCompareArrows size={14} />{on ? 'Added' : 'Compare'}</button>;
}

export function ContractorCard({ l, sponsored, priority }: { l: ProListing; sponsored?: boolean; priority?: boolean }) {
  const c = l.contractor;
  const cities = [...new Set(l.areas.map(a => a.city))];
  return <article className="lift flex min-w-0 flex-col overflow-hidden rounded-2xl border border-black/[.07] bg-white shadow-soft">
    <Link href={profileHref(c)} className="relative block" aria-label={`${c.businessName} profile`}>
      <Img src={c.cover || l.projects[0]?.photos[0]?.url} alt="" sizes="(max-width:640px) 100vw, 400px" priority={priority} className="aspect-[16/10]" />
      <span className="absolute left-3 top-3 flex flex-wrap gap-1.5"><VerifiedBadge verified={l.verified} />{sponsored && <SponsoredTag />}</span>
    </Link>
    <div className="flex flex-1 flex-col p-4">
      <div className="flex items-start justify-between gap-2"><h3 className="text-base font-extrabold leading-snug"><Link href={profileHref(c)} className="hover:underline">{c.businessName}</Link></h3><DemoTag show={c.demo} /></div>
      <p className="mt-1 flex items-center gap-1 text-xs text-mc-muted"><MapPin size={13} className="shrink-0" aria-hidden /><span className="truncate">{c.city}{cities.filter(x => x !== c.city).length > 0 && ` · also ${cities.filter(x => x !== c.city).join(', ')}`}</span></p>
      <div className="mt-2.5">{l.verified ? <RatingLine rating={l.rating} /> : <span className="text-xs text-mc-muted">Ratings appear after verification</span>}</div>
      <div className="mt-3 flex flex-wrap gap-1.5">{l.specialisations.map(s => <span key={s.id} className="rounded-md bg-mc-mist px-2 py-1 text-[11px] font-semibold">{categoryLabel(s.category)}</span>)}</div>
      <dl className="mt-4 grid grid-cols-[auto_auto_1fr] gap-4 border-t border-black/[.06] pt-3"><Fact label="Experience" value={years(experienceYears(c))} /><Fact label="Verified projects" value={l.projects.length} /><Fact label="Project budget" value={budgetRange(c)} /></dl>
      <div className="mt-auto flex gap-2 pt-4">{l.verified ? <ButtonLink size="sm" href={requestHref([c.id])} className="min-h-9 flex-1">Request quotation</ButtonLink> : <ButtonLink size="sm" variant="outline" href={profileHref(c)} className="min-h-9 flex-1">View profile</ButtonLink>}{l.verified && <CompareToggle c={c} className="min-h-9" />}</div>
    </div>
  </article>;
}

export function ProjectTile({ p, showContractor = true }: { p: ProjectCard; showContractor?: boolean }) {
  const x = p.project;
  return <article className="lift min-w-0 overflow-hidden rounded-2xl border border-black/[.07] bg-white shadow-soft">
    <Link href={projectHref(x.id)} className="relative block" aria-label={x.title}>
      <Img src={p.photos[0]?.url} alt="" sizes="(max-width:640px) 100vw, 400px" className="aspect-[4/3]" />
      <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold"><BadgeCheck size={14} className="text-mc-success" aria-hidden />Verified project</span>
      {p.photos.length > 1 && <span className="absolute bottom-3 right-3 rounded-full bg-mc-ink/80 px-2 py-0.5 text-[11px] font-semibold text-white">{p.photos.length} photos</span>}
    </Link>
    <div className="p-4">
      <h3 className="line-clamp-2 font-bold leading-snug"><Link href={projectHref(x.id)} className="hover:underline">{x.title}</Link></h3>
      <p className="mt-1 flex items-center gap-1 text-xs text-mc-muted"><MapPin size={13} className="shrink-0" aria-hidden />{placeOf(x)} · {x.projectType}</p>
      <p className="mt-2.5 text-[13px] font-semibold">{x.builtUpSqft.toLocaleString('en-IN')} sq.ft <span className="text-neutral-300">|</span> {approx(x.approxCost)} approx. <span className="text-neutral-300">|</span> {months(x.durationMonths)}</p>
      {showContractor && <p className="mt-3 flex items-center gap-1.5 border-t border-black/[.06] pt-3 text-xs text-mc-muted"><Building2 size={13} className="shrink-0" aria-hidden />By <Link href={profileHref(p.contractor)} className="truncate font-semibold text-mc-ink hover:underline">{p.contractor.businessName}</Link></p>}
    </div>
  </article>;
}

export function ProCompareTray() {
  const { compare, setCompare, index } = usePro(); const path = usePathname();
  const items = compare.flatMap(id => index.byId.get(id) ?? []);
  if (!items.length || path === '/professionals/compare' || path === '/professionals/request') return null;
  return <div className="rise fixed inset-x-3 bottom-20 z-20 mx-auto flex max-w-xl items-center gap-3 rounded-2xl bg-mc-ink p-2.5 pl-4 text-white shadow-2xl md:bottom-5">
    <div className="hidden -space-x-2 sm:flex">{items.map(l => <Img key={l.contractor.id} src={l.contractor.cover} alt="" sizes="40px" className="h-10 w-10 rounded-lg ring-2 ring-mc-ink" />)}</div>
    <p className="flex-1 text-sm font-semibold">{items.length} of 4 contractors</p>
    <button type="button" onClick={() => setCompare([])} className="text-xs text-neutral-300 hover:text-white">Clear</button>
    <ButtonLink href="/professionals/compare" size="sm">Compare</ButtonLink>
  </div>;
}

/* ---------- private files ---------- */
export function OpenFile({ file, children }: { file: FileRef; children?: ReactNode }) {
  const { toast } = useStore();
  const [busy, setBusy] = useState(false);
  const open = async () => {
    // Opened before the request so the browser treats it as a click, not a pop-up.
    const w = window.open('', '_blank'); if (w) w.opener = null;
    setBusy(true);
    try { const url = URL.createObjectURL(await getApi().privateFile(file.url)); if (w) w.location.href = url; setTimeout(() => URL.revokeObjectURL(url), 60000); }
    catch (e) { w?.close(); toast(errMsg(e), 'error'); }
    setBusy(false);
  };
  return <button type="button" disabled={busy} onClick={open} className="font-semibold underline disabled:opacity-50">{children ?? (busy ? 'Opening…' : 'Open')}</button>;
}
export function FileList({ files, onRemove }: { files: FileRef[]; onRemove?: (i: number) => void }) {
  if (!files.length) return null;
  return <ul className="divide-y divide-black/[.06] rounded-xl border border-black/[.07] bg-white">{files.map((f, i) => <li key={i} className="flex items-center gap-3 px-3 py-2 text-sm"><FileText size={17} className="shrink-0 text-mc-muted" aria-hidden /><span className="min-w-0 flex-1 truncate font-medium">{f.name}</span><OpenFile file={f} />{onRemove && <IconButton label={`Remove ${f.name}`} onClick={() => onRemove(i)}><X size={15} /></IconButton>}</li>)}</ul>;
}
/** Uploads as private: only the uploader and authorised reviewers can open the file. */
export function PrivateUpload({ onAdd, label = 'Attach files', disabled, multiple = true }: { onAdd: (f: FileRef[]) => void; label?: string; disabled?: boolean; multiple?: boolean }) {
  const { toast } = useStore();
  const [busy, setBusy] = useState(false);
  const add = async (list: FileList | null) => {
    if (!list?.length) return; setBusy(true);
    const out: FileRef[] = [];
    for (const f of [...list].slice(0, 10)) { try { out.push({ name: f.name.slice(0, 200), url: (await getApi().upload(f, f.name, { private: true })).url }); } catch (e) { toast(errMsg(e), 'error'); } }
    if (out.length) onAdd(out); setBusy(false);
  };
  return <label className={btn('outline', 'sm', cx('focus-within:ring-2 focus-within:ring-mc-ink', disabled || busy ? 'pointer-events-none opacity-50' : 'cursor-pointer'))}><Upload size={14} />{busy ? 'Uploading…' : label}
    <input type="file" multiple={multiple} disabled={disabled || busy} accept="application/pdf,image/png,image/jpeg,image/webp" className="sr-only" onChange={e => { void add(e.target.files); e.target.value = ''; }} /></label>;
}

export const Crumbs = ({ items }: { items: [string, string?][] }) => <nav aria-label="Breadcrumb" className="mb-4 text-xs text-mc-muted">{items.map(([l, h], i) => <span key={l}>{i > 0 && ' / '}{h ? <Link href={h} className="hover:underline">{l}</Link> : l}</span>)}</nav>;
export const Gone = ({ title, text }: { title: string; text: string }) => <Card className="px-6 py-14 text-center"><Building2 size={30} className="mx-auto mb-3 text-mc-steel" /><h1 className="text-lg font-bold">{title}</h1><p className="mx-auto mt-1 max-w-sm text-sm text-mc-muted">{text}</p><ButtonLink href="/professionals" className="mt-5">Browse contractors</ButtonLink></Card>;
