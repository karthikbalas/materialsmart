'use client';
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BadgeCheck, Building2, Check, FileCheck2, FileText, HardHat, LayoutDashboard, Plus, Star, X } from 'lucide-react';
import { z } from 'zod';
import {
  CATEGORIES, DISPUTE_REASONS, DOCUMENT_KINDS, STAGES, categoryLabel, documentLabel, placeOf, projectEditable, reasonLabel, stageLabel, stateOf, summarise,
  type ConstructionProject, type Contractor, type ContractorEnquiry, type CustomerReview, type DisputeReason, type DocumentKind, type FileRef, type ProjectInput, type VerificationStage, type WorkCategory,
} from '@shared/professionals';
import { useStore } from '@/state/store';
import { usePro } from '@/state/professionals';
import { Button, ButtonLink, Card, Empty, ErrorState, IconButton, Img, Loading, Modal, Notice, Page, PageHeader, Panel, Stat, StatusBadge, Tabs } from '@/components/ui';
import { SchemaForm, rules } from '@/components/ui/form';
import { Guard, ImageUpload } from '@/components/orders/shared';
import { dayBetween } from '@/components/account/common';
import { CriteriaBars, DemoStrip, FileList, OpenFile, PrivateUpload, RatingLine, Stars, approx, monthYear, months, profileHref, reviewScore } from '@/components/professionals/common';
import { businessTypes } from '@/components/professionals/profile';
import { CITY_OPTIONS } from '@/components/professionals/request';
import { env } from '@/lib/env';
import { cx, date, inr, isoDay } from '@/lib/format';
import { Act, Cell, Err, Filter, H, Info, Row, Stats, dayRule, int, useConfirm } from './kit';
import { SectionView, Shell, type Section } from './shell';

function useMine() {
  const { user } = useStore();
  const p = usePro();
  const c = p.pro.contractors.find(x => !!user && x.userId === user.id);
  const of = <T extends { contractorId: string; createdAt: string }>(xs: T[]) => xs.filter(x => x.contractorId === c?.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { ...p, c, docs: of(p.pro.contractorDocuments), projects: of(p.pro.constructionProjects), reviews: of(p.pro.customerReviews).filter(r => r.status === 'published'), enquiries: of(p.pro.contractorEnquiries), specs: of(p.pro.contractorSpecialisations), areas: of(p.pro.serviceAreas) };
}
const LICENCE: DocumentKind[] = ['gst', 'udyam', 'licence'];

/* ---------- overview ---------- */
function Overview() {
  const { c, docs, projects, reviews, enquiries } = useMine();
  if (!c) return null;
  const rating = summarise(reviews), verified = projects.filter(p => p.stage === 'verified').length, fresh = enquiries.filter(e => e.status === 'new');
  const steps: [string, boolean, string][] = [
    ['Register your business', true, '/contractor/profile'], ['Upload a GST, Udyam or licence document', docs.some(d => LICENCE.includes(d.kind) && d.status !== 'rejected'), '/contractor/documents'],
    ['Submit your profile for verification', c.status === 'pending' || c.status === 'verified', '/contractor/documents'], ['Add your first completed project', projects.length > 0, '/contractor/projects'], ['Get a project verified', verified > 0, '/contractor/projects'],
  ];
  const left = steps.filter(s => !s[1]).length;
  return <>
    <PageHeader title="Overview" sub={`Welcome back, ${c.ownerName}.`} action={<>{(c.status === 'verified' || c.status === 'pending') && <ButtonLink href={profileHref(c)} variant="outline">View public profile</ButtonLink>}<ButtonLink href="/contractor/projects">Add a project</ButtonLink></>} />
    <Stats><Stat label="New enquiries" value={fresh.length} icon={FileText} hint={`${enquiries.length} in total`} /><Stat label="Verified projects" value={verified} icon={BadgeCheck} hint={`${projects.filter(p => !['verified', 'rejected'].includes(p.stage)).length} in verification`} /><Stat label="Customer rating" value={rating.count ? rating.value.toFixed(1) : '—'} icon={Star} hint={`${rating.count} verified review${rating.count === 1 ? '' : 's'}`} /><Stat label="Quotations sent" value={enquiries.filter(e => e.quote).length} icon={FileCheck2} hint={`${enquiries.filter(e => e.status === 'accepted').length} accepted`} /></Stats>
    <div className="grid items-start gap-6 lg:grid-cols-2">
      {left > 0 && <Panel title={`Getting started (${steps.length - left} of ${steps.length})`}><ol className="space-y-3">{steps.map(([t, ok, href]) => <li key={t} className="flex items-center gap-3 text-sm"><span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full', ok ? 'bg-mc-yellow' : 'border-2 border-mc-line')}>{ok && <Check size={14} aria-label="Done" />}</span>{ok ? <span className="text-mc-muted">{t}</span> : <Link href={href} className="font-semibold hover:underline">{t}</Link>}</li>)}</ol></Panel>}
      <Panel title="Latest enquiries" action={<Link href="/contractor/enquiries" className="text-sm font-semibold hover:underline">View all</Link>}>{enquiries.length ? <ul className="divide-y divide-black/[.06]">{enquiries.slice(0, 5).map(e => <li key={e.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"><Cell main={e.name} sub={`${categoryLabel(e.category)} · ${e.city} · ${date(e.createdAt)}`} /><StatusBadge status={e.status} /></li>)}</ul> : <Empty icon={FileText} title="No enquiries yet" text="They arrive here once your profile is verified." />}</Panel>
      <Panel title="Project verification" action={<Link href="/contractor/projects" className="text-sm font-semibold hover:underline">View all</Link>}>{projects.length ? <ul className="divide-y divide-black/[.06]">{projects.slice(0, 5).map(p => <li key={p.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"><Cell main={p.title} sub={placeOf(p)} /><StatusBadge status={p.stage} /></li>)}</ul> : <Empty icon={HardHat} title="No projects yet" text="Completed work is what customers look at first." />}</Panel>
    </div>
  </>;
}

/* ---------- business profile ---------- */
const lakh = (l: string, min = 0) => rules.num(l, min, 1e6);
const bizSchema = z.object({
  businessName: rules.text('Business name', 2, 150), ownerName: rules.text('Owner name'), businessType: z.enum(['individual', 'proprietorship', 'partnership', 'llp', 'private_limited']), gstin: rules.optGstin,
  establishedYear: int('Year', 1950, new Date().getFullYear()), teamSize: int('Team size', 1, 100000), about: rules.text('About', 40, 2000), min: lakh('Smallest project'), max: lakh('Largest project', 0.1),
  address: rules.text('Office address', 5, 400), city: z.string().min(1, 'Choose a city'), pincode: rules.pincode, phone: rules.phone, email: rules.email, showPhone: z.boolean(),
}).refine(v => v.max > v.min, { path: ['max'], message: 'Must be more than the smallest project' });

function Profile() {
  const { user } = useStore();
  const { c, act, specs, areas } = useMine();
  const [picked, setPicked] = useState<{ category: WorkCategory; services: string[] }[]>(() => specs.map(s => ({ category: s.category, services: s.services })));
  const [places, setPlaces] = useState(() => areas.map(({ state, city, locality }) => ({ state, city, locality })));
  const [cover, setCover] = useState<string[]>(c?.cover ? [c.cover] : []);
  const [city, setCity] = useState(''); const [locality, setLocality] = useState(''); const [err, setErr] = useState('');
  const locked = c?.status === 'verified' || c?.status === 'pending';
  const addPlace = () => {
    if (!city) return setErr('Choose a city to add.');
    const l = locality.trim();
    if (!places.some(p => p.city === city && p.locality.toLowerCase() === l.toLowerCase())) setPlaces([...places, { state: stateOf(city), city, locality: l }]);
    setCity(''); setLocality(''); setErr('');
  };
  const toggleService = (cat: WorkCategory, s: string) => setPicked(picked.map(p => (p.category !== cat ? p : { ...p, services: p.services.includes(s) ? p.services.filter(x => x !== s) : [...p.services, s] })));
  return <>
    <PageHeader title={c ? 'Business profile' : 'Register your business'} sub={c ? 'What customers see on your public page.' : 'Tell customers who you are. Documents and projects come next.'} />
    <div className="max-w-3xl space-y-6">
      {locked && <Notice tone="grey"><b>{c.businessName}</b>{c.gstin && ` · GSTIN ${c.gstin}`} · established {c.establishedYear}. These details are part of your verification. To change them, contact {env.contactEmail}.</Notice>}
      <Panel title="Business details"><SchemaForm schema={bizSchema} submit={c ? 'Save profile' : 'Register business'}
        defaults={{ businessName: c?.businessName ?? user?.company ?? '', ownerName: c?.ownerName ?? user?.name ?? '', businessType: c?.businessType ?? 'proprietorship', gstin: c?.gstin ?? user?.gstin ?? '', establishedYear: c?.establishedYear ?? new Date().getFullYear() - 5, teamSize: c?.teamSize ?? 10, about: c?.about ?? '', min: (c?.budgetMin ?? 5e5) / 1e5, max: (c?.budgetMax ?? 5e6) / 1e5, address: c?.address ?? '', city: c?.city ?? 'Coimbatore', pincode: c?.pincode ?? '', phone: c?.phone ?? user?.phone ?? '', email: c?.email ?? user?.email ?? '', showPhone: c?.showPhone ?? false }}
        fields={[
          ...(locked ? [] : [{ name: 'businessName' as const, label: 'Business name' }, { name: 'businessType' as const, label: 'Business type', type: 'select' as const, options: businessTypes }, { name: 'gstin' as const, label: 'GSTIN (optional)', placeholder: '33AAAAA0000A1Z5', hint: 'Kept private' }, { name: 'establishedYear' as const, label: 'Year established', type: 'number' as const, step: '1' }]),
          { name: 'ownerName', label: 'Owner or director' }, { name: 'teamSize', label: 'Team size', type: 'number', step: '1' },
          { name: 'about', label: 'About the business', type: 'textarea', full: true, placeholder: 'What you build, how you work and what customers can expect' },
          { name: 'min', label: 'Smallest project (₹ lakh)', type: 'number' }, { name: 'max', label: 'Largest project (₹ lakh)', type: 'number', hint: '100 lakh = 1 crore' },
          { name: 'address', label: 'Office address', type: 'textarea', full: true, hint: 'Kept private. Customers see only your city.' }, { name: 'city', label: 'Home city', type: 'select', options: CITY_OPTIONS }, { name: 'pincode', label: 'PIN code' },
          { name: 'phone', label: 'Business phone', type: 'tel' }, { name: 'email', label: 'Business email', type: 'email', hint: 'Kept private' }, { name: 'showPhone', label: 'Show my phone number on my public profile', type: 'checkbox', full: true },
        ]}
        onSubmit={async ({ min, max, ...v }) => {
          if (!picked.length) return setErr('Select at least one specialisation.');
          if (!places.length) return setErr('Add at least one service location.');
          setErr('');
          const r = await act({ type: 'contractor.save', data: { ...v, state: stateOf(v.city), cover: cover[0] ?? '', budgetMin: Math.round(min * 1e5), budgetMax: Math.round(max * 1e5), specialisations: picked, areas: places } }, c ? 'Profile saved' : 'Business registered');
          if (!r.ok) setErr(r.error);
        }}>
        <fieldset className="mt-6"><legend className="mb-2 text-sm font-bold">Specialisations</legend><div className="space-y-2">{CATEGORIES.map(k => {
          const on = picked.find(p => p.category === k.id);
          return <div key={k.id} className="rounded-xl border border-black/10 p-3"><label className="flex items-center gap-2.5 text-sm font-semibold"><input type="checkbox" className="h-4 w-4 accent-[#171717]" checked={!!on} onChange={() => { setPicked(on ? picked.filter(p => p !== on) : [...picked, { category: k.id, services: [] }]); setErr(''); }} />{k.label}<span className="font-normal text-mc-muted">{k.hint}</span></label>
            {on && <div className="mt-3 flex flex-wrap gap-2 pl-6">{[...new Set([...k.services, ...on.services])].map(s => <button key={s} type="button" aria-pressed={on.services.includes(s)} onClick={() => toggleService(k.id, s)} className={cx('rounded-full border px-3 py-1 text-xs font-medium', on.services.includes(s) ? 'border-mc-ink bg-mc-ink text-white' : 'border-mc-line hover:border-mc-ink')}>{s}</button>)}</div>}</div>;
        })}</div></fieldset>
        <fieldset className="mt-6"><legend className="mb-2 text-sm font-bold">Service locations ({places.length})</legend>
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><select aria-label="City to add" className="input" value={city} onChange={e => setCity(e.target.value)}><option value="">Choose a city</option>{CITY_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select><input aria-label="Locality to add (optional)" className="input" placeholder="Locality, or leave blank for whole city" maxLength={80} value={locality} onChange={e => setLocality(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addPlace(); } }} /><Button variant="outline" onClick={addPlace}><Plus size={16} />Add</Button></div>
          {places.length > 0 && <ul className="mt-3 flex flex-wrap gap-2">{places.map((p, i) => <li key={`${p.city}${p.locality}`} className="flex items-center gap-1.5 rounded-full bg-mc-mist py-1 pl-3 pr-1.5 text-xs font-semibold">{[p.locality, p.city].filter(Boolean).join(', ')}{!p.locality && ' (whole city)'}<button type="button" aria-label={`Remove ${p.locality || p.city}`} onClick={() => setPlaces(places.filter((_, k) => k !== i))} className="rounded-full p-1 hover:bg-black/10"><X size={12} /></button></li>)}</ul>}</fieldset>
        <H>Cover photograph</H><p className="mb-3 text-xs text-mc-muted">A wide photo of your own finished work.</p><ImageUpload value={cover} onChange={setCover} max={1} />
        <Err>{err}</Err>
      </SchemaForm></Panel>
    </div>
  </>;
}

/* ---------- documents ---------- */
const STATUS_TEXT: Record<Contractor['status'], ['amber' | 'grey' | 'green' | 'red', string]> = {
  draft: ['amber', 'Upload your documents, then submit your profile. Until then only you can see it.'], pending: ['grey', 'Our team is reviewing your documents. Your profile is marked “Not verified yet” in the meantime.'],
  verified: ['green', 'Your business is verified and visible to customers.'], rejected: ['red', 'Your profile needs changes before it can be verified. Update it and submit again.'], suspended: ['red', `Your profile is suspended and hidden from customers. Contact ${env.contactEmail}.`],
};
function Documents() {
  const { c, docs, act } = useMine();
  const [kind, setKind] = useState<string>('gst');
  if (!c) return null;
  const [tone, text] = STATUS_TEXT[c.status], open = c.status === 'draft' || c.status === 'rejected';
  const ready = docs.some(d => LICENCE.includes(d.kind) && d.status !== 'rejected');
  return <>
    <PageHeader title="Verification documents" sub="Seen only by you and our verification team. Never shown to customers." />
    <div className="max-w-3xl space-y-6">
      <Notice tone={tone}><span className="mr-2"><StatusBadge status={c.status} /></span>{text}{c.verificationNote && <p className="mt-2"><b>Reviewer note:</b> {c.verificationNote}</p>}</Notice>
      <Panel title={`Documents (${docs.length})`}>
        {docs.length ? <ul className="divide-y divide-black/[.06]">{docs.map(d => <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0"><Cell main={documentLabel(d.kind)} sub={`${d.name} · ${date(d.createdAt)}`} /><Row className="gap-3 text-sm"><StatusBadge status={d.status} /><OpenFile file={d} />{d.status !== 'accepted' && <Act variant="ghost" onAct={() => act({ type: 'document.remove', id: d.id }, 'Document removed')}>Remove</Act>}</Row>{d.note && <p className="w-full text-xs text-mc-danger">{d.note}</p>}</li>)}</ul> : <p className="text-sm text-mc-muted">No documents yet. You need at least a GST certificate, Udyam registration or trade licence.</p>}
        {c.status !== 'suspended' && <Row className="mt-4 gap-2 border-t border-black/[.06] pt-4"><Filter label="Document type" value={kind} onChange={setKind} options={DOCUMENT_KINDS.map(k => ({ value: k.id, label: k.label }))} /><PrivateUpload label="Upload document" multiple={false} onAdd={fs => { void act({ type: 'document.add', kind: kind as DocumentKind, ...fs[0] }, 'Document uploaded'); }} /><span className="text-xs text-mc-muted">PDF or image, up to 5 MB</span></Row>}
      </Panel>
      {open && <Card className="flex flex-wrap items-center justify-between gap-4 p-5"><div><p className="font-bold">Ready for review?</p><p className="text-sm text-mc-muted">{ready ? 'We check your details against the documents.' : 'Upload one of the required documents first.'}</p></div><Act variant="primary" size="md" disabled={!ready} onAct={() => act({ type: 'contractor.submit' }, 'Submitted for verification')}>Submit for verification</Act></Card>}
    </div>
  </>;
}

/* ---------- projects ---------- */
const PATH: VerificationStage[] = ['submitted', 'documentation_review', 'customer_contact_pending', 'site_verification_pending', 'verified'];
export function StageTrack({ stage }: { stage: VerificationStage }) {
  const i = PATH.indexOf(stage);
  if (i < 0) return null;
  return <ol aria-label="Verification progress" className="flex">{PATH.map((s, k) => <li key={s} aria-current={k === i ? 'step' : undefined} className="relative flex flex-1 flex-col items-center text-center">
    {k > 0 && <span className={cx('absolute right-1/2 top-3 h-0.5 w-full', k <= i ? 'bg-mc-yellow' : 'bg-mc-line')} />}
    <span className={cx('relative z-10 flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold', k < i || stage === 'verified' ? 'bg-mc-yellow' : k === i ? 'bg-mc-ink text-white' : 'border-2 border-mc-line bg-white text-mc-muted')}>{k < i || stage === 'verified' ? <Check size={13} /> : k + 1}</span>
    <span className={cx('mt-1.5 px-0.5 text-[10px] leading-tight sm:text-xs', k <= i ? 'font-semibold' : 'text-mc-muted')}>{stageLabel(s)}</span></li>)}</ol>;
}

const projectSchema = z.object({
  title: rules.text('Project title', 5, 120), kind: z.string().min(1, 'Choose a type'), description: rules.text('Description', 20, 2000), city: z.string().min(1), locality: rules.text('Locality', 2, 80),
  builtUpSqft: int('Built-up area', 20, 1e7), floors: int('Floors', 1, 100), cost: rules.num('Approximate cost', 0.1, 1e6), durationMonths: int('Duration', 1, 180), completedOn: dayRule('a completion date').refine(d => d <= isoDay(), 'Must be in the past').refine(d => d >= '1990-01-01', 'Enter a later date'),
  siteAddress: rules.text('Site address', 5, 400), customerName: rules.text('Customer name'), customerPhone: rules.phone, customerEmail: z.union([z.literal(''), rules.email]), contactConsent: z.boolean().refine(v => v, 'We cannot verify the project without this'),
});

function ProjectForm({ p, onDone }: { p?: ConstructionProject; onDone: () => void }) {
  const { act, pro, c } = useMine();
  const media = pro.projectMedia.filter(m => m.projectId === p?.id).sort((a, b) => a.order - b.order);
  const [photos, setPhotos] = useState(media.map(m => m.url));
  const [captions, setCaptions] = useState<Record<string, string>>(() => Object.fromEntries(media.map(m => [m.url, m.caption])));
  const [materials, setMaterials] = useState<ProjectInput['materials']>(p?.materials.map(({ name, brand }) => ({ name, brand })) ?? []);
  const [err, setErr] = useState('');
  const kinds = CATEGORIES.flatMap(k => k.types.map(t => ({ value: `${k.id}|${t}`, label: `${k.label}: ${t}` })));
  const current = p ? `${p.category}|${p.projectType}` : '';
  if (current && !kinds.some(k => k.value === current)) kinds.push({ value: current, label: `${categoryLabel(p!.category)}: ${p!.projectType}` });
  return <SchemaForm schema={projectSchema} submit={p ? (p.stage === 'rejected' ? 'Resubmit project' : 'Save changes') : 'Submit for verification'}
    defaults={{ title: p?.title ?? '', kind: current, description: p?.description ?? '', city: p?.city ?? c?.city ?? 'Coimbatore', locality: p?.locality ?? '', builtUpSqft: p?.builtUpSqft ?? 1500, floors: p?.floors ?? 1, cost: (p?.approxCost ?? 3e6) / 1e5, durationMonths: p?.durationMonths ?? 8, completedOn: p?.completedOn ?? '', siteAddress: p?.siteAddress ?? '', customerName: p?.customerName ?? '', customerPhone: p?.customerPhone ?? '', customerEmail: p?.customerEmail ?? '', contactConsent: false }}
    fields={[
      { name: 'title', label: 'Project title', full: true, placeholder: 'e.g. Three-bedroom courtyard house' }, { name: 'kind', label: 'Project type', type: 'select', options: [{ value: '', label: 'Choose a type' }, ...kinds] }, { name: 'completedOn', label: 'Completed on', type: 'date' },
      { name: 'description', label: 'Description', type: 'textarea', full: true }, { name: 'city', label: 'City', type: 'select', options: CITY_OPTIONS }, { name: 'locality', label: 'Locality', hint: 'Published only if the customer agrees' },
      { name: 'builtUpSqft', label: 'Built-up area (sq.ft)', type: 'number', step: '1' }, { name: 'floors', label: 'Number of floors', type: 'number', step: '1' }, { name: 'cost', label: 'Approximate cost (₹ lakh)', type: 'number' }, { name: 'durationMonths', label: 'Construction time (months)', type: 'number', step: '1' },
      { name: 'siteAddress', label: 'Site address', type: 'textarea', full: true, hint: 'Private. Used only for the site check.' }, { name: 'customerName', label: 'Customer name', hint: 'Private' }, { name: 'customerPhone', label: 'Customer mobile', type: 'tel', hint: 'Private. We call to confirm the project.' }, { name: 'customerEmail', label: 'Customer email (optional)', type: 'email', full: true },
      { name: 'contactConsent', label: 'My customer agreed that MaterialsCart may contact them about this project.', type: 'checkbox', full: true },
    ]}
    onSubmit={async ({ kind, cost, ...v }) => {
      if (!photos.length) return setErr('Add at least one photograph.');
      if (materials.some(m => m.name.trim().length < 2)) return setErr('Name each material or remove the empty row.');
      const [category, projectType] = kind.split('|') as [WorkCategory, string];
      const r = await act({ type: 'project.save', id: p?.id, data: { ...v, category, projectType, state: stateOf(v.city), approxCost: Math.round(cost * 1e5), materials, media: photos.map(url => ({ url, caption: captions[url] ?? '' })) } }, p && p.stage !== 'rejected' ? 'Project saved' : 'Project submitted for verification');
      if (r.ok) onDone(); else setErr(r.error);
    }}>
    <H>Photographs ({photos.length} of 12)</H><p className="mb-3 text-xs text-mc-muted">Use your own photos. Avoid house numbers, number plates and people.</p><ImageUpload value={photos} onChange={setPhotos} max={12} />
    {photos.length > 0 && <div className="mt-3 grid gap-2 sm:grid-cols-2">{photos.map((u, i) => <input key={u} aria-label={`Caption for photograph ${i + 1}`} placeholder={`Caption for photo ${i + 1} (optional)`} maxLength={120} className="input" value={captions[u] ?? ''} onChange={e => setCaptions({ ...captions, [u]: e.target.value })} />)}</div>}
    <H>Materials and brands</H><p className="mb-3 text-xs text-mc-muted">Published only for items our team can confirm, for example from bills.</p>
    <div className="space-y-2">{materials.map((m, i) => <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2"><input aria-label={`Material ${i + 1}`} placeholder="Material" maxLength={80} className="input" value={m.name} onChange={e => setMaterials(materials.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} /><input aria-label={`Brand ${i + 1}`} placeholder="Brand" maxLength={80} className="input" value={m.brand} onChange={e => setMaterials(materials.map((x, k) => (k === i ? { ...x, brand: e.target.value } : x)))} /><IconButton label="Remove material" onClick={() => setMaterials(materials.filter((_, k) => k !== i))}><X size={16} /></IconButton></div>)}</div>
    {materials.length < 30 && <Button size="sm" variant="outline" className="mt-2" onClick={() => setMaterials([...materials, { name: '', brand: '' }])}><Plus size={14} />Add material</Button>}
    <Err>{err}</Err>
  </SchemaForm>;
}

function Projects() {
  const { projects, pro, act, c } = useMine();
  const { ask, dialog } = useConfirm();
  const [edit, setEdit] = useState<string | null>(null);
  const cur = projects.find(p => p.id === edit);
  return <>
    <PageHeader title="Completed projects" sub="Each project is confirmed with your customer before it is published." action={c?.status !== 'suspended' && <Button onClick={() => setEdit('new')}><Plus size={16} />Add project</Button>} />
    {projects.length ? <div className="space-y-4">{projects.map(p => {
      const log = pro.projectVerifications.filter(v => v.projectId === p.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), note = log.length > 1 && log[0].contractorNote ? log[0] : null;
      const cover = pro.projectMedia.filter(m => m.projectId === p.id).sort((a, b) => a.order - b.order)[0];
      return <Card key={p.id} className="p-4 sm:p-5"><div className="flex flex-wrap items-start gap-4"><Img src={cover?.url} alt="" sizes="112px" className="h-20 w-28 shrink-0 rounded-xl" />
        <div className="min-w-[200px] flex-1"><Row className="gap-2"><h2 className="font-bold">{p.title}</h2><StatusBadge status={p.stage} /></Row><p className="mt-1 text-sm text-mc-muted">{placeOf(p)} · {p.projectType} · {p.builtUpSqft.toLocaleString('en-IN')} sq.ft · {approx(p.approxCost)} · {months(p.durationMonths)}</p><p className="mt-1 text-xs text-mc-muted">{STAGES.find(s => s.id === p.stage)?.hint} · Updated {date(p.updatedAt)}</p></div>
        <Row>{p.stage === 'verified' && <ButtonLink size="sm" variant="outline" href={`/professionals/projects/${p.id}`}>View</ButtonLink>}{projectEditable(p.stage) && c?.status !== 'suspended' && <><Button size="sm" variant={p.stage === 'rejected' ? 'dark' : 'outline'} onClick={() => setEdit(p.id)}>{p.stage === 'rejected' ? 'Fix and resubmit' : 'Edit'}</Button><Button size="sm" variant="ghost" onClick={() => ask({ title: `Remove ${p.title}?`, text: 'The project and its photographs will be deleted.', confirm: 'Remove', run: () => act({ type: 'project.remove', id: p.id }, 'Project removed') })}>Remove</Button></>}</Row></div>
        {p.stage !== 'rejected' && p.stage !== 'verified' && <div className="mt-5"><StageTrack stage={p.stage} /></div>}
        {note && p.stage !== 'verified' && <div className="mt-4"><Notice tone={p.stage === 'rejected' ? 'red' : 'grey'}><b>{p.stage === 'rejected' ? 'Reason' : 'Latest update'}:</b> {note.contractorNote}</Notice></div>}
        {log.length > 1 && <details className="mt-4 text-sm"><summary className="cursor-pointer font-semibold">Verification history</summary><ol className="mt-3 space-y-2 border-l-2 border-mc-line pl-4">{log.map(v => <li key={v.id}><b>{stageLabel(v.stage)}</b> <span className="text-xs text-mc-muted">{date(v.createdAt)} · {v.actorName}</span>{v.contractorNote && <span className="block text-mc-muted">{v.contractorNote}</span>}</li>)}</ol></details>}
      </Card>;
    })}</div> : <Card><Empty icon={HardHat} title="Add your first completed project" text="You will need photographs, a few facts about the build and your customer’s phone number." action={<Button onClick={() => setEdit('new')}>Add project</Button>} /></Card>}
    <Modal open={edit === 'new' || !!cur} onClose={() => setEdit(null)} wide title={cur ? `Edit ${cur.title}` : 'Add a completed project'}>{edit && <ProjectForm key={edit} p={cur} onDone={() => setEdit(null)} />}</Modal>
    {dialog}
  </>;
}

/* ---------- reviews ---------- */
const disputeSchema = z.object({ reason: z.enum(DISPUTE_REASONS.map(r => r.id) as [DisputeReason, ...DisputeReason[]]), details: rules.text('Details', 20, 2000) });
function Dispute({ r, onDone }: { r: CustomerReview; onDone: () => void }) {
  const { act } = usePro();
  const [files, setFiles] = useState<FileRef[]>([]); const [err, setErr] = useState('');
  return <><p className="mb-4 text-sm text-mc-muted">Our team compares your evidence with the project record. The review stays public until a decision is made, and a low rating alone is not a reason to remove it.</p>
    <SchemaForm cols={1} schema={disputeSchema} defaults={{ reason: 'factual_error', details: '' }} submit="Send dispute" fields={[{ name: 'reason', label: 'Reason', type: 'select', options: DISPUTE_REASONS.map(x => ({ value: x.id, label: x.label })) }, { name: 'details', label: 'What is wrong, and how can we check it?', type: 'textarea' }]}
      onSubmit={async v => { const x = await act({ type: 'review.dispute', id: r.id, reason: v.reason as DisputeReason, details: v.details, evidence: files }, 'Dispute sent to our team'); if (x.ok) onDone(); else setErr(x.error); }}>
      <H>Evidence (optional)</H><FileList files={files} onRemove={i => setFiles(files.filter((_, k) => k !== i))} /><div className="mt-2">{files.length < 10 && <PrivateUpload onAdd={f => setFiles([...files, ...f].slice(0, 10))} />}</div><Err>{err}</Err></SchemaForm></>;
}
function Reviews() {
  const { reviews, pro, act, projects } = useMine();
  const [reply, setReply] = useState<string | null>(null); const [dispute, setDispute] = useState<string | null>(null);
  const rating = summarise(reviews), a = reviews.find(r => r.id === reply), b = reviews.find(r => r.id === dispute);
  return <>
    <PageHeader title="Customer reviews" sub="Written by customers of your verified projects. Ratings cannot be bought, edited or hidden." />
    {reviews.length ? <>
      <Panel title="Your rating" className="mb-6"><div className="grid items-center gap-6 sm:grid-cols-[220px_1fr]"><div><p className="text-4xl font-extrabold">{rating.value.toFixed(1)}</p><div className="mt-2"><RatingLine rating={rating} /></div></div><CriteriaBars values={rating.criteria} /></div></Panel>
      <div className="space-y-4">{reviews.map(r => {
        const d = pro.reviewModerations.find(m => m.reviewId === r.id && m.kind === 'dispute');
        return <Card key={r.id} className="p-5"><Row className="justify-between"><Cell main={r.displayName} sub={`${projects.find(p => p.id === r.projectId)?.title ?? 'Project'} · ${monthYear(r.publishedAt)}`} /><Row><Stars value={reviewScore(r.ratings)} /><b className="text-sm">{reviewScore(r.ratings).toFixed(1)}</b></Row></Row><p className="mt-3 whitespace-pre-line break-words text-sm leading-6">{r.text}</p>
          {r.reply && <div className="mt-3 rounded-xl bg-mc-mist p-4 text-sm"><b>Your public response</b><p className="mt-1 whitespace-pre-line">{r.reply.text}</p></div>}
          {d && <div className="mt-3"><Notice tone="grey"><Row className="gap-2"><b>Dispute: {reasonLabel(d.reason)}</b><StatusBadge status={d.status} /></Row>{d.resolution && <p className="mt-1">{d.resolution}</p>}</Notice></div>}
          <Row className="mt-4 gap-2"><Button size="sm" variant={r.reply ? 'outline' : 'dark'} onClick={() => setReply(r.id)}>{r.reply ? 'Edit response' : 'Respond publicly'}</Button>{!d && <Button size="sm" variant="ghost" onClick={() => setDispute(r.id)}>Dispute review</Button>}</Row></Card>;
      })}</div></> : <Card><Empty icon={Star} title="No reviews yet" text="When a project is verified, we invite that customer to review it." /></Card>}
    <Modal open={!!a} onClose={() => setReply(null)} title="Respond publicly">{a && <SchemaForm cols={1} schema={z.object({ text: rules.text('Response', 5, 1000) })} defaults={{ text: a.reply?.text ?? '' }} submit="Publish response" fields={[{ name: 'text', label: 'Your response', type: 'textarea', hint: 'Everyone can read this. Do not include customer details.' }]} onSubmit={async v => { if ((await act({ type: 'review.reply', id: a.id, text: v.text }, 'Response published')).ok) setReply(null); }} />}</Modal>
    <Modal open={!!b} onClose={() => setDispute(null)} title="Dispute this review">{b && <Dispute r={b} onDone={() => setDispute(null)} />}</Modal>
  </>;
}

/* ---------- enquiries ---------- */
function EnquiryCard({ e }: { e: ContractorEnquiry }) {
  const { act } = usePro();
  const [mode, setMode] = useState<'quote' | 'declined' | 'closed' | null>(null);
  const done = ['accepted', 'declined', 'closed'].includes(e.status);
  return <Card className="p-5">
    <Row className="justify-between"><Cell main={e.name} sub={`${e.number} · ${date(e.createdAt)}${e.userId ? '' : ' · Guest'}`} /><StatusBadge status={e.status} /></Row>
    <div className="mt-4"><Info rows={[['Work', categoryLabel(e.category)], ['Location', [e.locality, e.city].filter(Boolean).join(', ')], ['Area', e.areaSqft ? `${e.areaSqft.toLocaleString('en-IN')} sq.ft` : 'Not given'], ['Budget', `About ${approx(e.budget)}`], ['Start by', date(e.startBy)], ['Contact', <span key="c"><a className="underline" href={`tel:+91${e.phone}`}>+91 {e.phone}</a> · <a className="underline" href={`mailto:${e.email}`}>{e.email}</a></span>]]} /></div>
    <p className="mt-4 whitespace-pre-line break-words rounded-xl bg-mc-mist p-4 text-sm">{e.message}</p>
    {e.quote && <p className="mt-3 text-sm"><b>Your quotation:</b> {inr(e.quote.amount)} · {months(e.quote.durationMonths)} · valid until {date(e.quote.validUntil)}</p>}
    {e.contractorNote && <p className="mt-2 text-sm"><b>Your note:</b> {e.contractorNote}</p>}
    {!done && <Row className="mt-4 gap-2"><Button size="sm" onClick={() => setMode('quote')}>{e.quote ? 'Revise quotation' : 'Send quotation'}</Button>{e.status === 'new' && <Act onAct={() => act({ type: 'enquiry.update', id: e.id, status: 'contacted', note: '' }, 'Marked as contacted')}>Mark contacted</Act>}<Button size="sm" variant="ghost" onClick={() => setMode('declined')}>Decline</Button></Row>}
    {e.status === 'accepted' && <Row className="mt-4"><Button size="sm" variant="outline" onClick={() => setMode('closed')}>Mark as finished</Button></Row>}
    <Modal open={mode === 'quote'} onClose={() => setMode(null)} title={`Quotation for ${e.name}`}>{mode === 'quote' && <>{!e.userId && <div className="mb-4"><Notice tone="grey">This customer has no account, so also share the quotation by phone or email.</Notice></div>}
      <SchemaForm schema={z.object({ amount: rules.num('Amount', 1000, 1e11), durationMonths: int('Duration', 1, 180), validUntil: dayBetween(isoDay(), isoDay(365)), note: rules.opt(2000) })} defaults={{ amount: e.quote?.amount ?? e.budget, durationMonths: e.quote?.durationMonths ?? 6, validUntil: isoDay(30), note: e.quote?.note ?? '' }} submit="Send quotation"
        fields={[{ name: 'amount', label: 'Total amount (₹)', type: 'number' }, { name: 'durationMonths', label: 'Duration (months)', type: 'number', step: '1' }, { name: 'validUntil', label: 'Valid until', type: 'date', full: true }, { name: 'note', label: 'What is included', type: 'textarea', full: true, placeholder: 'Scope, exclusions, payment stages, GST' }]}
        onSubmit={async v => { if ((await act({ type: 'enquiry.quote', id: e.id, ...v }, 'Quotation sent')).ok) setMode(null); }} /></>}</Modal>
    <Modal open={mode === 'declined' || mode === 'closed'} onClose={() => setMode(null)} title={mode === 'closed' ? 'Finish this enquiry' : 'Decline enquiry'}>{mode && mode !== 'quote' && <SchemaForm cols={1} schema={z.object({ note: rules.opt(1000) })} defaults={{ note: e.contractorNote }} submit={mode === 'closed' ? 'Mark as finished' : 'Decline enquiry'} fields={[{ name: 'note', label: 'Note to the customer (optional)', type: 'textarea' }]} onSubmit={async v => { if ((await act({ type: 'enquiry.update', id: e.id, status: mode, note: v.note }, 'Enquiry updated')).ok) setMode(null); }} />}</Modal>
  </Card>;
}
function Enquiries() {
  const { enquiries } = useMine();
  const [tab, setTab] = useState<'open' | 'accepted' | 'closed' | 'all'>('open');
  const match = (e: ContractorEnquiry, t: typeof tab) => t === 'all' || (t === 'open' ? ['new', 'contacted', 'quoted'].includes(e.status) : t === 'accepted' ? e.status === 'accepted' : ['declined', 'closed'].includes(e.status));
  const rows = enquiries.filter(e => match(e, tab));
  return <>
    <PageHeader title="Enquiries and quotations" sub="Customers shared these details with you for this enquiry only." />
    <Tabs value={tab} onChange={setTab} tabs={(['open', 'accepted', 'closed', 'all'] as const).map(t => ({ id: t, label: `${t[0].toUpperCase()}${t.slice(1)} (${enquiries.filter(e => match(e, t)).length})` }))} />
    {rows.length ? <div className="grid items-start gap-4 xl:grid-cols-2">{rows.map(e => <EnquiryCard key={e.id} e={e} />)}</div> : <Card><Empty icon={FileText} title="Nothing here" text="New enquiries appear once your profile is verified." /></Card>}
  </>;
}

/* ---------- shell ---------- */
function useSections(): Section[] {
  const { c, enquiries, projects, docs } = useMine();
  if (!c) return [{ id: 'overview', label: 'Register business', icon: Building2, view: () => <Profile /> }];
  return [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, view: () => <Overview /> },
    { id: 'enquiries', label: 'Enquiries', icon: FileText, count: enquiries.filter(e => e.status === 'new').length, view: () => <Enquiries /> },
    { id: 'projects', label: 'Projects', icon: HardHat, count: projects.filter(p => p.stage === 'rejected').length, view: () => <Projects /> },
    { id: 'reviews', label: 'Reviews', icon: Star, view: () => <Reviews /> },
    { id: 'profile', label: 'Business profile', icon: Building2, view: () => <Profile key={c.status} /> },
    { id: 'documents', label: 'Documents', icon: FileCheck2, count: docs.filter(d => d.status === 'rejected').length, view: () => <Documents /> },
  ];
}
function Frame({ children }: { children: ReactNode }) {
  const { c, ready, error, refresh } = useMine();
  const path = usePathname();
  const sections = useSections();
  const banner = c && c.status !== 'verified' && path !== '/contractor/documents' && <Notice tone={STATUS_TEXT[c.status][0]}><Row className="justify-between gap-2"><span>{STATUS_TEXT[c.status][1]}</span><Link href="/contractor/documents" className="font-bold underline">View verification</Link></Row></Notice>;
  return <Shell base="/contractor" title="Contractor dashboard" subtitle={c?.businessName} sections={sections} banner={banner}>
    {!ready ? <Loading /> : error && !c ? <ErrorState message={error} retry={refresh} /> : <>{c?.demo && path === '/contractor' && <div className="mb-6"><DemoStrip show /></div>}{children}</>}
  </Shell>;
}

/** Contractor tools use the existing contractor role. Other customers are pointed to registration. */
export function ContractorShell({ children }: { children: ReactNode }) {
  const { user, ready, logout } = useStore();
  if (ready && !user) return <Page className="max-w-2xl"><Card><Empty icon={HardHat} title="List your business on MaterialsCart" text="Create a contractor account to publish verified projects and receive enquiries." action={<Row className="justify-center gap-2"><ButtonLink href="/register?as=contractor&next=/contractor">Create contractor account</ButtonLink><ButtonLink variant="outline" href="/login?as=contractor&next=/contractor">Sign in</ButtonLink></Row>} /></Card></Page>;
  if (ready && user?.role === 'customer') return <Page className="max-w-2xl"><Card><Empty icon={HardHat} title="You need a contractor account" text={`${user.email} is a customer account. Sign out and register your business with a different email.`} action={<Row className="justify-center gap-2"><Button onClick={logout}>Sign out</Button><ButtonLink variant="outline" href="/professionals">Back to contractors</ButtonLink></Row>} /></Card></Page>;
  return <Guard roles={['contractor']} as="contractor"><Frame>{children}</Frame></Guard>;
}
export function ContractorSection({ id }: { id?: string }) { return <SectionView base="/contractor" sections={useSections()} id={id} />; }
