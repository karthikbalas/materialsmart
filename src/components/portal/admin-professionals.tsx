'use client';
/** Staff screens for Find Professionals. The API enforces the same permissions. */
import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Check, Copy, X } from 'lucide-react';
import { z } from 'zod';
import { can } from '@shared/config';
import { label } from '@shared/orders';
import {
  REMOVAL_REASONS, STAGES, categoryLabel, documentLabel, lastCall, nextStages, placeOf, projectFlags, reasonLabel, stageBlocker, stageLabel,
  type CallOutcome, type ConstructionProject, type Contractor, type ContractorEnquiry, type CustomerReview, type FileRef, type ProjectVerification, type VerificationStage,
} from '@shared/professionals';
import { useStore } from '@/state/store';
import { usePro } from '@/state/professionals';
import { Badge, Button, DataTable, Empty, Img, Modal, Notice, PageHeader, StatusBadge, Tabs } from '@/components/ui';
import { SchemaForm, rules } from '@/components/ui/form';
import { CriteriaBars, DemoStrip, FileList, OpenFile, PrivateUpload, RatingLine, SponsoredTag, Stars, approx, budgetRange, months, profileHref, projectHref, reviewScore } from '@/components/professionals/common';
import { cx, date, dateTime, inr, isoDay } from '@/lib/format';
import { Act, Cell, Err, H, Info, Row, useConfirm } from './kit';
import { StageTrack } from './contractor';

const box = 'mt-6 rounded-xl border border-black/10 bg-neutral-50 p-4';
const newest = <T extends { createdAt: string }>(xs: T[]) => [...xs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
const count = (n: number) => (n ? ` (${n})` : '');
const DemoLine = () => { const { pro } = usePro(); return <div className="mb-5"><DemoStrip show={pro.contractors.some(c => c.demo)} /></div>; };

/* ---------- contractors ---------- */
type Decision = 'verified' | 'rejected' | 'suspended';
const DECISION: Record<Decision, string> = { verified: 'Verify contractor', rejected: 'Reject application', suspended: 'Suspend contractor' };

function Sponsorship({ c }: { c: Contractor }) {
  const { act } = usePro();
  const active = !!c.sponsoredUntil && c.sponsoredUntil >= isoDay();
  return <div className={box}><Row className="gap-2"><H>Sponsored listing</H>{active && <SponsoredTag />}</Row>
    <p className="mb-3 text-xs text-mc-muted">Adds a labelled placement above the results. It does not change ratings, reviews or ranking.</p>
    {active && <Row className="mb-4 justify-between text-sm"><span>Until <b>{date(c.sponsoredUntil!)}</b> · Ref. {c.sponsorReference || '—'}</span><Act onAct={() => act({ type: 'sponsor.set', contractorId: c.id, until: null, reference: '' }, 'Sponsorship ended')}>End now</Act></Row>}
    {c.status === 'verified' ? <SchemaForm key={c.updatedAt} schema={z.object({ until: z.string().refine(d => d >= isoDay(), 'Choose a date from today onwards'), reference: rules.text('Reference', 3, 120) })} defaults={{ until: active ? c.sponsoredUntil! : isoDay(30), reference: active ? c.sponsorReference : '' }} submit={active ? 'Update' : 'Start sponsorship'}
      fields={[{ name: 'until', label: 'Ends on', type: 'date' }, { name: 'reference', label: 'Payment or contract reference' }]} onSubmit={v => act({ type: 'sponsor.set', contractorId: c.id, until: v.until, reference: v.reference }, 'Sponsorship saved')} /> : <p className="text-sm text-mc-muted">Only verified contractors can be sponsored.</p>}</div>;
}

function ContractorDetail({ c, onDone }: { c: Contractor; onDone: () => void }) {
  const { user } = useStore();
  const { pro, index, act } = usePro();
  const [d, setD] = useState<Decision | null>(null); const [rejecting, setRejecting] = useState<string | null>(null);
  const docs = newest(pro.contractorDocuments.filter(x => x.contractorId === c.id)), projects = pro.constructionProjects.filter(p => p.contractorId === c.id), l = index.byId.get(c.id);
  const waiting = docs.filter(x => x.status === 'submitted').length, proof = docs.some(x => x.status === 'accepted' && ['gst', 'udyam', 'licence'].includes(x.kind));
  const blocker = waiting ? `Review the remaining ${waiting} document${waiting === 1 ? '' : 's'} first.` : proof ? null : 'Accept a GST, Udyam or licence document first.';
  const areas = pro.serviceAreas.filter(a => a.contractorId === c.id).map(a => [a.locality, a.city].filter(Boolean).join(', '));
  return <>
    <Info rows={[['Status', <Row key="s"><StatusBadge status={c.status} />{(c.status === 'verified' || c.status === 'pending') && <Link href={profileHref(c)} target="_blank" className="text-xs underline">Public profile</Link>}</Row>], ['Rating', l?.verified ? <RatingLine rating={l.rating} /> : '—'], ['Owner', c.ownerName], ['Business type', label(c.businessType)], ['Contact', `${c.phone} · ${c.email}`], ['GSTIN', c.gstin], ['Address', `${c.address}, ${c.city} ${c.pincode}`], ['Established', `${c.establishedYear} · team of ${c.teamSize}`],
      ['Project budget', budgetRange(c)], ['Projects', `${projects.filter(p => p.stage === 'verified').length} verified of ${projects.length}`], ['Specialisations', pro.contractorSpecialisations.filter(s => s.contractorId === c.id).map(s => categoryLabel(s.category)).join(', ')], ['Service locations', areas.join('; ')], ['Account', c.userId ? 'Linked' : 'Not linked to an account'], ['Joined', date(c.createdAt)]]} />
    <H>About</H><p className="whitespace-pre-line text-sm">{c.about}</p>
    <H>Documents ({docs.length})</H>
    {docs.length ? <ul className="divide-y divide-black/[.06] rounded-xl border border-black/[.07] px-4">{docs.map(x => <li key={x.id} className="py-3"><Row className="justify-between gap-3"><Cell main={documentLabel(x.kind)} sub={x.name} /><Row className="gap-3 text-sm"><StatusBadge status={x.status} /><OpenFile file={x} />
      {x.status !== 'accepted' && <Act variant="dark" onAct={() => act({ type: 'document.decide', id: x.id, status: 'accepted', note: '' }, 'Document accepted')}>Accept</Act>}{x.status === 'submitted' && <Button size="sm" variant="danger" onClick={() => setRejecting(x.id)}>Reject</Button>}</Row></Row>
      {x.note && <p className="mt-1 text-xs text-mc-danger">{x.note}</p>}
      {rejecting === x.id && <div className="mt-3"><SchemaForm cols={1} schema={z.object({ note: rules.text('Reason', 5, 500) })} defaults={{ note: '' }} submit="Reject document" fields={[{ name: 'note', label: 'Reason shown to the contractor' }]} footer={<Button variant="ghost" className="w-full" onClick={() => setRejecting(null)}>Cancel</Button>} onSubmit={async v => { if ((await act({ type: 'document.decide', id: x.id, status: 'rejected', note: v.note }, 'Document rejected')).ok) setRejecting(null); }} /></div>}</li>)}</ul> : <p className="text-sm text-mc-muted">No documents uploaded.</p>}
    {c.verificationNote && <div className="mt-4"><Notice tone="grey"><b>Last note:</b> {c.verificationNote}</Notice></div>}
    {!d && <div className="mt-6"><Row className="gap-2">
      {['pending', 'rejected', 'suspended'].includes(c.status) && <Button disabled={!!blocker} onClick={() => setD('verified')}>{c.status === 'suspended' ? 'Reinstate' : 'Verify contractor'}</Button>}{c.status === 'pending' && <Button variant="danger" onClick={() => setD('rejected')}>Reject</Button>}{c.status === 'verified' && <Button variant="danger" onClick={() => setD('suspended')}>Suspend</Button>}
      {c.status === 'draft' && <Notice tone="grey">This contractor has not submitted their profile yet.</Notice>}</Row>{blocker && ['pending', 'rejected', 'suspended'].includes(c.status) && <p className="mt-2 text-xs text-mc-muted">{blocker}</p>}</div>}
    {d && <div className={box}><H>{DECISION[d]}</H>{d === 'suspended' && <p className="mb-3 text-sm text-mc-muted">The profile, projects and reviews will be hidden and any sponsorship will end.</p>}<SchemaForm key={d} schema={z.object({ note: d === 'verified' ? rules.opt(1000) : rules.text('Note', 5, 1000) })} defaults={{ note: '' }} submit={DECISION[d]} fields={[{ name: 'note', label: d === 'verified' ? 'Note (optional)' : 'Note to the contractor', type: 'textarea', full: true }]} footer={<Button variant="outline" onClick={() => setD(null)}>Back</Button>}
      onSubmit={async v => { if ((await act({ type: 'contractor.decide', id: c.id, decision: d, note: v.note }, `Contractor ${d}`)).ok) onDone(); }} /></div>}
    {can(user?.role, 'sponsorship') && <Sponsorship c={c} />}
  </>;
}

export function Contractors() {
  const { pro, index } = usePro();
  const [tab, setTab] = useState<Contractor['status'] | 'sponsored' | 'all'>('all'); const [open, setOpen] = useState<string | null>(null);
  const match = (c: Contractor, t: typeof tab) => t === 'all' || (t === 'sponsored' ? !!c.sponsoredUntil && c.sponsoredUntil >= isoDay() : c.status === t);
  const rows = newest(pro.contractors.filter(c => match(c, tab))).sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending')), cur = pro.contractors.find(c => c.id === open);
  return <>
    <PageHeader title="Contractors" sub="Review businesses and their documents, and manage sponsored listings." /><DemoLine />
    <Tabs value={tab} onChange={setTab} tabs={(['all', 'pending', 'verified', 'rejected', 'suspended', 'draft', 'sponsored'] as const).map(t => ({ id: t, label: `${label(t)}${count(pro.contractors.filter(c => match(c, t)).length)}` }))} />
    <DataTable key={tab} rows={rows} rowKey={c => c.id} empty="No contractors here" search={c => `${c.businessName} ${c.ownerName} ${c.city} ${c.gstin} ${c.phone}`} cols={[
      { head: 'Contractor', cell: c => <Cell main={<Row>{c.businessName}{match(c, 'sponsored') && <Badge>Sponsored</Badge>}</Row>} sub={`${c.ownerName} · ${c.city}`} /> }, { head: 'Rating', cell: c => { const l = index.byId.get(c.id); return l?.verified && l.rating.count ? `${l.rating.value.toFixed(1)} (${l.rating.count})` : '—'; } },
      { head: 'Verified projects', cell: c => pro.constructionProjects.filter(p => p.contractorId === c.id && p.stage === 'verified').length }, { head: 'Documents', cell: c => { const d = pro.contractorDocuments.filter(x => x.contractorId === c.id), n = d.filter(x => x.status === 'submitted').length; return n ? <b>{n} to review</b> : d.length; } }, { head: 'Status', cell: c => <StatusBadge status={c.status} /> },
      { head: '', cell: c => <Button size="sm" variant={c.status === 'pending' ? 'dark' : 'outline'} onClick={() => setOpen(c.id)}>{c.status === 'pending' ? 'Review' : 'View'}</Button> }]} />
    <Modal open={!!cur} onClose={() => setOpen(null)} wide title={cur?.businessName ?? ''}>{cur && <ContractorDetail key={cur.id} c={cur} onDone={() => setOpen(null)} />}</Modal>
  </>;
}

/* ---------- project verification ---------- */
const OUTCOMES: { value: CallOutcome; label: string }[] = [{ value: 'confirmed', label: 'Customer confirmed the project' }, { value: 'no_answer', label: 'No answer' }, { value: 'call_back', label: 'Asked us to call back' }, { value: 'denied', label: 'Customer denied or refused' }];
const outcomeLabel = (o: string) => OUTCOMES.find(x => x.value === o)?.label ?? o;

function LogForm({ p }: { p: ConstructionProject }) {
  const { act } = usePro();
  const early = ['submitted', 'documentation_review', 'rejected'].includes(p.stage);
  const kinds = [...(early ? [] : [{ id: 'call' as const, label: 'Customer call' }]), ...(p.stage === 'site_verification_pending' || p.stage === 'verified' ? [{ id: 'site_visit' as const, label: 'Site check' }] : []), { id: 'note' as const, label: 'Note' }];
  const [kind, setKind] = useState<'note' | 'call' | 'site_visit'>(p.stage === 'site_verification_pending' ? 'site_visit' : kinds[0].id);
  const [files, setFiles] = useState<FileRef[]>([]); const [err, setErr] = useState('');
  const [outcome, setOutcome] = useState<CallOutcome>('confirmed'); const [spokeTo, setSpokeTo] = useState(p.customerName); const [pub, setPub] = useState(false); const [loc, setLoc] = useState(false);
  const yes = outcome === 'confirmed';
  return <div className={box}><H>Add to the record</H>
    <Row className="mb-4">{kinds.map(k => <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => { setKind(k.id); setErr(''); }} className={cx('rounded-full border px-3.5 py-1.5 text-sm font-medium', kind === k.id ? 'border-mc-ink bg-mc-ink text-white' : 'border-mc-line bg-white hover:border-mc-ink')}>{k.label}</button>)}</Row>
    {kind === 'call' && <div className="mb-4 space-y-4"><p className="text-sm">Call <a href={`tel:+91${p.customerPhone}`} className="font-bold underline">{p.customerName}, +91 {p.customerPhone}</a>. Confirm who they are, the work done, the cost range and the completion date.</p>
      <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-medium">Outcome<select className="input mt-1.5" value={outcome} onChange={e => setOutcome(e.target.value as CallOutcome)}>{OUTCOMES.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label><label className="block text-sm font-medium">Spoke to<input className="input mt-1.5" maxLength={120} value={spokeTo} onChange={e => setSpokeTo(e.target.value)} /></label></div>
      {yes && <fieldset className="space-y-2 rounded-xl bg-white p-3 text-sm ring-1 ring-mc-line"><legend className="sr-only">Customer consent</legend><label className="flex gap-2.5"><input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#171717]" checked={pub} onChange={e => { setPub(e.target.checked); if (!e.target.checked) setLoc(false); }} />The customer agrees to the project and photographs being published.</label><label className={cx('flex gap-2.5', !pub && 'opacity-50')}><input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#171717]" disabled={!pub} checked={loc} onChange={e => setLoc(e.target.checked)} />The customer agrees to the locality being shown. If not, only the city is published.</label></fieldset>}
      {p.stage === 'verified' && (outcome === 'denied' || (yes && !pub)) && <Notice tone="red">Saving this will unpublish the project and its review.</Notice>}</div>}
    {kind === 'site_visit' && <p className="mb-4 text-sm text-mc-muted">Compare the finished work with the submitted photographs at <b className="text-mc-ink">{p.siteAddress}</b>. Attach at least one file.</p>}
    <SchemaForm key={kind} cols={1} schema={z.object({ note: rules.text('Notes', 3, 4000) })} defaults={{ note: '' }} resetOnDone submit={kind === 'call' ? 'Save call record' : kind === 'site_visit' ? 'Save site check' : 'Save note'} fields={[{ name: 'note', label: 'Notes (staff only)', type: 'textarea' }]}
      onSubmit={async v => {
        if (kind === 'site_visit' && !files.length) { setErr('Attach at least one photograph or file.'); return false; }
        const r = await act({ type: 'verification.log', projectId: p.id, kind, note: v.note, evidence: files, ...(kind === 'call' ? { call: { outcome, spokeTo, consentPublish: yes && pub, consentLocality: yes && pub && loc } } : {}) }, 'Record saved');
        if (!r.ok) { setErr(r.error); return false; }
        setFiles([]); setErr(''); return true;
      }}><div className="mt-4"><FileList files={files} onRemove={i => setFiles(files.filter((_, k) => k !== i))} /><div className="mt-2">{files.length < 10 && <PrivateUpload label="Attach evidence" onAdd={f => setFiles([...files, ...f].slice(0, 10))} />}</div></div><Err>{err}</Err></SchemaForm>
  </div>;
}

function StageForm({ p, log, photos, contractor }: { p: ConstructionProject; log: ProjectVerification[]; photos: number; contractor?: Contractor }) {
  const { act } = usePro();
  const [to, setTo] = useState<VerificationStage | null>(null);
  const [mats, setMats] = useState<number[]>(() => p.materials.flatMap((m, i) => (m.verified ? [i] : [])));
  const why = (s: VerificationStage) => stageBlocker(p, s, { log, photos, contractor });
  const name = (s: VerificationStage) => (s === 'verified' ? 'Verify and publish' : s === 'rejected' ? 'Reject' : p.stage === 'verified' || p.stage === 'rejected' ? 'Reopen for review' : `Move to ${stageLabel(s).toLowerCase()}`);
  if (!to) return <div className="mt-6"><Row className="gap-2">{nextStages(p.stage).map(s => <Button key={s} variant={s === 'rejected' ? 'danger' : p.stage === 'verified' || s === 'customer_contact_pending' && p.stage === 'site_verification_pending' ? 'outline' : 'primary'} disabled={!!why(s)} onClick={() => setTo(s)}>{name(s)}</Button>)}</Row>{nextStages(p.stage).flatMap(s => why(s) ?? []).slice(0, 1).map(w => <p key={w} className="mt-2 text-sm text-mc-muted">{w}</p>)}</div>;
  return <div className={box}><H>{name(to)}</H>
    {p.stage === 'verified' && <p className="mb-3 text-sm text-mc-muted">The project and its review are hidden until it is verified again.</p>}
    {to === 'verified' && p.materials.length > 0 && <fieldset className="mb-4"><legend className="mb-2 text-sm font-medium">Tick only the materials you confirmed from bills or on site</legend><div className="grid gap-1.5 sm:grid-cols-2">{p.materials.map((m, i) => <label key={i} className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#171717]" checked={mats.includes(i)} onChange={() => setMats(mats.includes(i) ? mats.filter(x => x !== i) : [...mats, i])} />{m.name}{m.brand && ` (${m.brand})`}</label>)}</div></fieldset>}
    <SchemaForm key={to} cols={1} schema={z.object({ contractorNote: to === 'rejected' ? rules.text('Reason', 10, 1000) : rules.opt(1000), note: rules.opt(4000) })} defaults={{ contractorNote: '', note: '' }} submit={name(to)} fields={[{ name: 'contractorNote', label: to === 'rejected' ? 'Reason, shown to the contractor' : 'Message to the contractor (optional)', type: 'textarea' }, { name: 'note', label: 'Internal note (optional)', type: 'textarea' }]} footer={<Button variant="ghost" className="w-full" onClick={() => setTo(null)}>Back</Button>}
      onSubmit={async v => { if ((await act({ type: 'verification.advance', projectId: p.id, to, ...v, verifiedMaterials: mats }, `Moved to ${stageLabel(to).toLowerCase()}`)).ok) setTo(null); }} /></div>;
}

function Invite({ p }: { p: ConstructionProject }) {
  const { act, pro } = usePro(); const { toast } = useStore(); const { ask, dialog } = useConfirm();
  if (p.stage !== 'verified') return null;
  if (pro.customerReviews.some(r => r.projectId === p.id)) return <p className="mt-4 text-sm text-mc-muted">The customer has already reviewed this project.</p>;
  const copy = async () => { try { await navigator.clipboard.writeText(p.inviteCode); toast('Code copied'); } catch { toast('Copy the code by hand.', 'error'); } };
  const renew = () => ask({ title: 'Issue a new code?', text: p.customerUserId ? 'The account currently linked to this project will be unlinked.' : 'The current code will stop working.', confirm: 'Issue new code', run: () => act({ type: 'verification.invite', projectId: p.id }, 'New code issued') });
  return <div className="mt-6 rounded-xl bg-mc-yellowSoft p-4 text-sm"><p className="font-bold">Customer review code</p>
    {p.inviteCode ? <><Row className="mt-2 gap-3"><code className="text-xl font-extrabold tracking-[.2em]">{p.inviteCode}</code><Button size="sm" variant="outline" onClick={copy}><Copy size={14} />Copy</Button></Row><p className="mt-2">Give this only to {p.customerName}, on the number above. They enter it at <b>My account, Contractors</b>. It works once. Never share it with the contractor.</p></> : <p className="mt-1">The customer has linked their account and can write a review.</p>}
    <button type="button" onClick={renew} className="mt-2 font-semibold underline">Issue a new code</button>{dialog}</div>;
}

const KIND = { stage: 'Stage change', note: 'Note', call: 'Customer call', site_visit: 'Site check' };
function ProjectDetail({ p }: { p: ConstructionProject }) {
  const { pro } = usePro();
  const c = pro.contractors.find(x => x.id === p.contractorId), log = newest(pro.projectVerifications.filter(v => v.projectId === p.id));
  const media = pro.projectMedia.filter(m => m.projectId === p.id).sort((a, b) => a.order - b.order), flags = projectFlags(pro, p), call = lastCall(log);
  return <>
    {p.stage === 'rejected' ? <StatusBadge status="rejected" /> : <StageTrack stage={p.stage} />}
    {flags.length > 0 && <div className="mt-5"><Notice tone="amber"><b className="flex items-center gap-1.5"><AlertTriangle size={15} aria-hidden />Check before approving</b><ul className="mt-1 list-disc pl-5">{flags.map(f => <li key={f}>{f}</li>)}</ul></Notice></div>}
    <StageForm key={p.stage} p={p} log={log} photos={media.length} contractor={c} />
    <Invite p={p} />
    <H>Project</H><Info rows={[['Contractor', <Row key="c">{c?.businessName}{c && <StatusBadge status={c.status} />}</Row>], ['Type', `${categoryLabel(p.category)}: ${p.projectType}`], ['Location', `${placeOf(p)}, ${p.state}`], ['Built-up area', `${p.builtUpSqft.toLocaleString('en-IN')} sq.ft · ${p.floors} floor${p.floors === 1 ? '' : 's'}`], ['Approximate cost', approx(p.approxCost)], ['Duration', `${months(p.durationMonths)}, completed ${date(p.completedOn)}`]]} /><p className="mt-3 whitespace-pre-line text-sm">{p.description}</p>
    {p.stage === 'verified' && <Link href={projectHref(p.id)} target="_blank" className="mt-2 inline-block text-sm font-semibold underline">Open public page</Link>}
    <H>Customer (private)</H><Info rows={[['Name', p.customerName], ['Phone', <a key="p" href={`tel:+91${p.customerPhone}`} className="underline">+91 {p.customerPhone}</a>], ['Email', p.customerEmail], ['Site address', p.siteAddress], ['Consent to publish', call ? (call.consentPublish ? 'Yes' : 'No') : 'Not recorded'], ['Consent to show locality', call ? (call.consentLocality ? 'Yes' : 'No') : 'Not recorded']]} />
    <H>Photographs ({media.length})</H><div className="flex flex-wrap gap-2">{media.map(m => <a key={m.id} href={m.url} target="_blank" rel="noreferrer" title={m.caption}><Img src={m.url} alt={m.caption || 'Project photograph'} sizes="128px" className="h-24 w-32 rounded-lg" /></a>)}</div>
    {p.materials.length > 0 && <><H>Materials claimed</H><p className="text-sm">{p.materials.map(m => `${m.name}${m.brand ? ` (${m.brand})` : ''}${m.verified ? ' ✓' : ''}`).join(', ')}</p></>}
    <LogForm key={`log-${p.stage}`} p={p} />
    <H>Verification record</H><ol className="space-y-4 border-l-2 border-mc-line pl-4 text-sm">{log.map(v => <li key={v.id}><Row className="gap-2"><b>{v.kind === 'stage' ? stageLabel(v.stage) : KIND[v.kind]}</b><span className="text-xs text-mc-muted">{dateTime(v.createdAt)} · {v.actorName || 'System'}</span></Row>
      {v.call && <p>{outcomeLabel(v.call.outcome)}{v.call.spokeTo && ` · spoke to ${v.call.spokeTo}`}{v.call.outcome === 'confirmed' && ` · publish: ${v.call.consentPublish ? 'yes' : 'no'}, locality: ${v.call.consentLocality ? 'yes' : 'no'}`}</p>}{v.note && <p className="whitespace-pre-line text-mc-muted">{v.note}</p>}{v.contractorNote && <p className="text-mc-muted"><b>To contractor:</b> {v.contractorNote}</p>}{v.evidence.length > 0 && <div className="mt-2 max-w-md"><FileList files={v.evidence} /></div>}</li>)}</ol>
  </>;
}

export function ProjectVerifications() {
  const { pro } = usePro();
  const [tab, setTab] = useState<VerificationStage | 'open'>('open'); const [open, setOpen] = useState<string | null>(null);
  const match = (p: ConstructionProject, t: typeof tab) => (t === 'open' ? p.stage !== 'verified' && p.stage !== 'rejected' : p.stage === t);
  // Oldest first, so nobody waits behind newer submissions.
  const rows = pro.constructionProjects.filter(p => match(p, tab)).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)), cur = pro.constructionProjects.find(p => p.id === open);
  const by = (p: ConstructionProject) => pro.contractors.find(c => c.id === p.contractorId)?.businessName ?? '';
  return <>
    <PageHeader title="Project verification" sub="Check documents, call the customer, verify the site, then publish." /><DemoLine />
    <Tabs value={tab} onChange={setTab} tabs={[{ id: 'open' as const, label: `In progress${count(pro.constructionProjects.filter(p => match(p, 'open')).length)}` }, ...STAGES.map(s => ({ id: s.id, label: `${s.label}${count(pro.constructionProjects.filter(p => p.stage === s.id).length)}` }))]} />
    <DataTable key={tab} rows={rows} rowKey={p => p.id} empty="No projects at this stage" search={p => `${p.title} ${by(p)} ${p.city} ${p.customerName}`} cols={[
      { head: 'Project', cell: p => <Cell main={p.title} sub={`${placeOf(p)} · ${approx(p.approxCost)}`} /> }, { head: 'Contractor', cell: by }, { head: 'Checks', cell: p => { const n = projectFlags(pro, p).length; return n ? <Badge tone="amber">{n} flag{n === 1 ? '' : 's'}</Badge> : '—'; } }, { head: 'Last change', cell: p => <span className="whitespace-nowrap">{date(p.updatedAt)}</span> }, { head: 'Stage', cell: p => <StatusBadge status={p.stage} /> },
      { head: '', cell: p => <Button size="sm" variant={match(p, 'open') ? 'dark' : 'outline'} onClick={() => setOpen(p.id)}>{match(p, 'open') ? 'Review' : 'View'}</Button> }]} />
    <Modal open={!!cur} onClose={() => setOpen(null)} wide title={cur?.title ?? ''}>{cur && <ProjectDetail key={cur.id} p={cur} />}</Modal>
  </>;
}

/* ---------- reviews and disputes ---------- */
const CHECKS = { projectVerified: 'Project is verified', customerLinked: 'Reviewer redeemed the customer’s code', independent: 'Contact details differ from the contractor’s', consentRecorded: 'Consent to publish recorded' };
type Move = 'publish' | 'reject' | 'remove' | 'remove_reply' | 'upheld' | 'dismissed';
const MOVE: Record<Move, string> = { publish: 'Publish review', reject: 'Reject review', remove: 'Remove review', remove_reply: 'Remove contractor response', upheld: 'Uphold dispute and remove review', dismissed: 'Dismiss dispute and keep review' };

function ReviewDetail({ r }: { r: CustomerReview }) {
  const { pro, act } = usePro();
  const [m, setM] = useState<Move | null>(null);
  const c = pro.contractors.find(x => x.id === r.contractorId), p = pro.constructionProjects.find(x => x.id === r.projectId), v = pro.reviewVerifications.find(x => x.reviewId === r.id);
  const history = newest(pro.reviewModerations.filter(x => x.reviewId === r.id)), dispute = history.find(x => x.kind === 'dispute' && x.status === 'open'), passed = !!v && Object.values(v.checks).every(Boolean);
  const moves: Move[] = [...(dispute ? ['dismissed', 'upheld'] as Move[] : []), ...(['pending', 'rejected', 'removed'].includes(r.status) ? ['publish'] as Move[] : []), ...(r.status === 'pending' ? ['reject'] as Move[] : []), ...(r.status === 'published' && !dispute ? ['remove'] as Move[] : []), ...(r.reply ? ['remove_reply'] as Move[] : [])];
  const resolving = m === 'upheld' || m === 'dismissed';
  const done = async (ok: Promise<{ ok: boolean }>) => { if ((await ok).ok) setM(null); };
  return <>
    <Info rows={[['Status', <StatusBadge key="s" status={r.status} />], ['Shown as', r.displayName], ['Contractor', c?.businessName], ['Project', p?.title], ['Submitted', date(r.createdAt)], ['Consent given', dateTime(r.consentAt)]]} />
    <div className="mt-5 rounded-xl bg-mc-mist p-4"><Row><Stars value={reviewScore(r.ratings)} /><b className="text-sm">{reviewScore(r.ratings).toFixed(1)}</b></Row><p className="mb-4 mt-2 whitespace-pre-line break-words text-sm leading-6">{r.text}</p><CriteriaBars values={r.ratings} /></div>
    {r.reply && <div className="mt-3 rounded-xl border border-black/10 p-4 text-sm"><b>Contractor’s response</b><p className="mt-1 whitespace-pre-line">{r.reply.text}</p></div>}
    <H>Relationship checks</H>{v ? <ul className="grid gap-1.5 text-sm sm:grid-cols-2">{(Object.keys(CHECKS) as (keyof typeof CHECKS)[]).map(k => <li key={k} className="flex items-center gap-2">{v.checks[k] ? <Check size={16} className="shrink-0 text-mc-success" aria-label="Passed" /> : <X size={16} className="shrink-0 text-mc-danger" aria-label="Failed" />}{CHECKS[k]}</li>)}</ul> : <p className="text-sm text-mc-danger">No verification record. This review cannot be published.</p>}
    {!!v?.flags.length && <div className="mt-3"><Notice tone="amber"><b>Look closer:</b> {v.flags.join('; ')}.</Notice></div>}
    {dispute && <div className="mt-5"><Notice tone="amber"><b>Open dispute: {reasonLabel(dispute.reason)}</b><p className="mt-1 whitespace-pre-line">{dispute.details}</p>{dispute.evidence.length > 0 && <div className="mt-3"><FileList files={dispute.evidence} /></div>}</Notice></div>}
    {!m && <Row className="mt-6 gap-2">{moves.map(x => <Button key={x} size="sm" variant={x === 'publish' || x === 'dismissed' ? 'primary' : 'danger'} disabled={x === 'publish' && !passed} onClick={() => setM(x)}>{MOVE[x]}</Button>)}</Row>}
    {m && <div className={box}><H>{MOVE[m]}</H>{m !== 'publish' && m !== 'dismissed' && <p className="mb-3 text-sm text-mc-muted">A low rating or a complaint from the contractor is not enough. The reason must match our review policy.</p>}
      {resolving ? <SchemaForm key={m} cols={1} schema={z.object({ resolution: rules.text('Decision', 10, 2000) })} defaults={{ resolution: '' }} submit={MOVE[m]} fields={[{ name: 'resolution', label: 'Decision, shown to the contractor', type: 'textarea' }]} footer={<Button variant="ghost" className="w-full" onClick={() => setM(null)}>Back</Button>} onSubmit={v2 => done(act({ type: 'dispute.resolve', id: dispute!.id, outcome: m, resolution: v2.resolution }, 'Dispute resolved'))} />
        : <SchemaForm key={m} cols={1} schema={z.object({ reason: z.string(), details: m === 'publish' ? rules.opt(1000) : rules.text('Explanation', 10, 1000) })} defaults={{ reason: 'privacy', details: '' }} submit={MOVE[m]} fields={[...(m === 'publish' ? [] : [{ name: 'reason' as const, label: 'Policy reason', type: 'select' as const, options: REMOVAL_REASONS.map(x => ({ value: x.id, label: x.label })) }]), { name: 'details' as const, label: m === 'publish' ? 'Internal note (optional)' : 'Explanation, shown to the customer', type: 'textarea' as const }]} footer={<Button variant="ghost" className="w-full" onClick={() => setM(null)}>Back</Button>} onSubmit={x => done(act({ type: 'review.moderate', id: r.id, decision: m, reason: m === 'publish' ? '' : x.reason, details: x.details }, 'Review updated'))} />}</div>}
    {history.length > 0 && <><H>History</H><ul className="space-y-2 text-sm">{history.map(x => <li key={x.id}><b>{x.kind === 'dispute' ? `Dispute (${label(x.status).toLowerCase()})` : label(x.action)}</b> <span className="text-xs text-mc-muted">{dateTime(x.createdAt)} · {x.actorName || 'System'}</span>{(x.reason || x.resolution || x.details) && <span className="block text-mc-muted">{[x.reason && reasonLabel(x.reason), x.kind === 'dispute' ? x.resolution : x.details].filter(Boolean).join(': ')}</span>}</li>)}</ul></>}
  </>;
}

export function ContractorReviews() {
  const { pro } = usePro();
  const disputed = new Set(pro.reviewModerations.filter(m => m.kind === 'dispute' && m.status === 'open').map(m => m.reviewId));
  const [tab, setTab] = useState<CustomerReview['status'] | 'disputed'>('pending'); const [open, setOpen] = useState<string | null>(null);
  const match = (r: CustomerReview, t: typeof tab) => (t === 'disputed' ? disputed.has(r.id) : r.status === t);
  const rows = newest(pro.customerReviews.filter(r => match(r, tab))), cur = pro.customerReviews.find(r => r.id === open);
  const by = (r: CustomerReview) => pro.contractors.find(c => c.id === r.contractorId)?.businessName ?? '';
  return <>
    <PageHeader title="Contractor reviews" sub="Publish reviews that pass the relationship checks, and settle disputes on evidence." /><DemoLine />
    <Tabs value={tab} onChange={setTab} tabs={(['pending', 'disputed', 'published', 'rejected', 'removed', 'withdrawn'] as const).map(t => ({ id: t, label: `${label(t)}${count(pro.customerReviews.filter(r => match(r, t)).length)}` }))} />
    <DataTable key={tab} rows={rows} rowKey={r => r.id} empty="No reviews here" search={r => `${r.displayName} ${by(r)} ${r.text}`} cols={[
      { head: 'Review', cell: r => <div className="max-w-md"><p className="font-semibold">{r.displayName}</p><p className="line-clamp-2 text-xs text-mc-muted">{r.text}</p></div> }, { head: 'Contractor', cell: by }, { head: 'Rating', cell: r => <b>{reviewScore(r.ratings).toFixed(1)}</b> },
      { head: 'Checks', cell: r => { const n = pro.reviewVerifications.find(v => v.reviewId === r.id)?.flags.length ?? 0; return n ? <Badge tone="amber">{n} flag{n === 1 ? '' : 's'}</Badge> : '—'; } }, { head: 'Status', cell: r => <Row><StatusBadge status={r.status} />{disputed.has(r.id) && <Badge tone="amber">Disputed</Badge>}</Row> },
      { head: '', cell: r => <Button size="sm" variant={r.status === 'pending' || disputed.has(r.id) ? 'dark' : 'outline'} onClick={() => setOpen(r.id)}>{r.status === 'pending' || disputed.has(r.id) ? 'Review' : 'View'}</Button> }]} />
    <Modal open={!!cur} onClose={() => setOpen(null)} wide title="Customer review">{cur && <ReviewDetail key={`${cur.id}${cur.status}`} r={cur} />}</Modal>
  </>;
}

/* ---------- enquiries ---------- */
export function ContractorEnquiries() {
  const { pro, act } = usePro();
  const { ask, dialog } = useConfirm();
  const [open, setOpen] = useState<string | null>(null);
  const cur = pro.contractorEnquiries.find(e => e.id === open);
  const by = (e: ContractorEnquiry) => pro.contractors.find(c => c.id === e.contractorId)?.businessName ?? '';
  return <>
    <PageHeader title="Contractor enquiries" sub="Follow up when contractors are slow to answer." /><DemoLine />
    <DataTable rows={newest(pro.contractorEnquiries)} rowKey={e => e.id} empty="No enquiries yet" search={e => `${e.number} ${e.name} ${e.city} ${by(e)}`} cols={[
      { head: 'Enquiry', cell: e => <Cell main={e.number} sub={date(e.createdAt)} /> }, { head: 'Customer', cell: e => <Cell main={e.name} sub={e.city} /> }, { head: 'Contractor', cell: by }, { head: 'Budget', cell: e => approx(e.budget) }, { head: 'Quotation', cell: e => (e.quote ? inr(e.quote.amount) : '—') }, { head: 'Status', cell: e => <StatusBadge status={e.status} /> }, { head: '', cell: e => <Button size="sm" variant="outline" onClick={() => setOpen(e.id)}>View</Button> }]} />
    <Modal open={!!cur} onClose={() => setOpen(null)} wide title={cur ? `Enquiry ${cur.number}` : ''}>{cur ? <>
      <Info rows={[['Status', <StatusBadge key="s" status={cur.status} />], ['Contractor', by(cur)], ['Customer', cur.name], ['Contact', `${cur.phone} · ${cur.email}`], ['Work', categoryLabel(cur.category)], ['Location', [cur.locality, cur.city].filter(Boolean).join(', ')], ['Area', cur.areaSqft ? `${cur.areaSqft.toLocaleString('en-IN')} sq.ft` : 'Not given'], ['Budget', approx(cur.budget)], ['Start by', date(cur.startBy)], ['Quotation', cur.quote ? `${inr(cur.quote.amount)}, ${months(cur.quote.durationMonths)}` : 'Not sent']]} />
      <H>Message</H><p className="whitespace-pre-line text-sm">{cur.message}</p>{cur.contractorNote && <><H>Contractor’s note</H><p className="text-sm">{cur.contractorNote}</p></>}
      {['new', 'contacted', 'quoted'].includes(cur.status) && <Button size="sm" variant="danger" className="mt-6" onClick={() => ask({ title: 'Close this enquiry?', text: 'Use this for spam or duplicate requests. The contractor and customer will see it as closed.', confirm: 'Close enquiry', run: () => act({ type: 'enquiry.update', id: cur.id, status: 'closed', note: 'Closed by MaterialsCart.' }, 'Enquiry closed') })}>Close enquiry</Button>}
    </> : <Empty title="Not found" />}</Modal>{dialog}
  </>;
}
