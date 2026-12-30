'use client';
/** Customer side of Find Professionals: enquiries, quotations and verified reviews. */
import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { FileText, KeyRound, ShieldCheck, Star } from 'lucide-react';
import { CRITERIA, categoryLabel, placeOf, reasonLabel, shortName, type ConstructionProject, type ContractorEnquiry, type ReviewRatings } from '@shared/professionals';
import { useAccount } from '@/components/account/common';
import { Button, ButtonLink, Card, Empty, Loading, Modal, Notice, PageHeader, Panel, StatusBadge } from '@/components/ui';
import { usePro } from '@/state/professionals';
import { cx, date, inr, isoDay } from '@/lib/format';
import { Act, useConfirm } from '@/components/portal/kit';
import { DemoStrip, Stars, months, profileHref, projectHref, reviewScore } from './common';

const WORDS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'];
function StarInput({ name, label, hint, value, onChange }: { name: string; label: string; hint: string; value: number; onChange: (n: number) => void }) {
  return <fieldset className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-black/[.06] py-3 last:border-0">
    <legend className="float-left text-sm font-semibold">{label}<span className="block text-xs font-normal text-mc-muted">{hint}</span></legend>
    <div className="ml-auto flex items-center gap-1"><span className="mr-2 w-16 text-right text-xs text-mc-muted" aria-hidden>{value ? WORDS[value - 1] : ''}</span>
      {[1, 2, 3, 4, 5].map(n => <label key={n} className="cursor-pointer rounded-md p-0.5 focus-within:ring-2 focus-within:ring-mc-ink"><input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} className="sr-only" /><span className="sr-only">{n} of 5, {WORDS[n - 1]}</span><Star size={26} aria-hidden className={cx(n <= value ? 'fill-mc-yellow text-mc-yellow' : 'fill-neutral-100 text-neutral-300')} /></label>)}</div>
  </fieldset>;
}

function ReviewForm({ p, onDone }: { p: ConstructionProject; onDone: () => void }) {
  const { act } = usePro();
  const { user } = useAccount();
  const [ratings, setRatings] = useState<ReviewRatings>({ quality: 0, timeline: 0, budget: 0, communication: 0, afterService: 0 });
  const [text, setText] = useState(''); const [named, setNamed] = useState(false); const [ok, setOk] = useState(false);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  return <form noValidate onSubmit={async e => {
    e.preventDefault();
    const missing = CRITERIA.find(c => !ratings[c.id]);
    if (missing) return setErr(`Rate “${missing.label}”.`);
    if (text.trim().length < 30) return setErr('Write at least 30 characters about your experience.');
    if (!ok) return setErr('Your consent is needed to publish this review.');
    setErr(''); setBusy(true);
    const r = await act({ type: 'review.submit', projectId: p.id, data: { ratings, text, consentPublish: ok, consentName: named } }, 'Review sent for checking');
    setBusy(false); if (r.ok) onDone(); else setErr(r.error);
  }}>
    <div>{CRITERIA.map(c => <StarInput key={c.id} name={c.id} label={c.label} hint={c.ask} value={ratings[c.id]} onChange={n => setRatings({ ...ratings, [c.id]: n })} />)}</div>
    <label className="mt-4 block text-sm font-medium">Your experience<textarea rows={5} maxLength={3000} value={text} onChange={e => setText(e.target.value)} placeholder="What went well, what did not, and would you hire them again?" className="input mt-1.5" /></label>
    <p className="mt-1 text-xs text-mc-muted">Please leave out phone numbers and addresses.</p>
    <div className="mt-4 space-y-3 rounded-xl bg-mc-mist p-4 text-sm">
      <label className="flex gap-2.5"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#171717]" /><span>I hired this contractor and I agree to MaterialsCart publishing my ratings and review. I can withdraw it at any time.</span></label>
      <label className="flex gap-2.5"><input type="checkbox" checked={named} onChange={e => setNamed(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#171717]" /><span>Show my name as <b>{shortName(user.name)}</b> instead of <b>Verified customer</b></span></label>
    </div>
    {err && <div className="mt-4"><Notice tone="red">{err}</Notice></div>}
    <Button type="submit" loading={busy} className="mt-5 w-full">Submit review</Button>
  </form>;
}

function Projects() {
  const { pro, act } = usePro();
  const { user } = useAccount();
  const { ask, dialog } = useConfirm();
  const [writing, setWriting] = useState<string | null>(null);
  const mine = pro.constructionProjects.filter(p => p.customerUserId === user.id);
  const cur = mine.find(p => p.id === writing);
  if (!mine.length) return null;
  return <Panel title="Your projects">
    <ul className="divide-y divide-black/[.06]">{mine.map(p => {
      const c = pro.contractors.find(x => x.id === p.contractorId), r = pro.customerReviews.find(x => x.projectId === p.id && x.userId === user.id);
      const decision = r && pro.reviewModerations.filter(m => m.reviewId === r.id && m.kind === 'decision').sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      const live = r?.status === 'published' || r?.status === 'pending', open = p.stage === 'verified';
      return <li key={p.id} className="py-4 first:pt-0 last:pb-0"><div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><p className="font-bold">{open ? <Link href={projectHref(p.id)} className="hover:underline">{p.title}</Link> : p.title}</p><p className="text-sm text-mc-muted">{c?.businessName} · {placeOf(p)}</p></div>
        {!live && r?.status !== 'removed' && open && <Button size="sm" onClick={() => setWriting(p.id)}>{r ? 'Write a new review' : 'Write a review'}</Button>}
        {live && <Button size="sm" variant="outline" onClick={() => ask({ title: 'Withdraw this review?', text: 'It will no longer be public and will stop counting towards the contractor’s rating. You can write a new one later.', confirm: 'Withdraw', run: () => act({ type: 'review.withdraw', id: r.id }, 'Review withdrawn') })}>Withdraw</Button>}
      </div>
        {!open && <p className="mt-2 text-sm text-mc-muted">This project is being checked again, so reviews are paused.</p>}
        {r && <div className="mt-3 rounded-xl bg-mc-mist p-4 text-sm"><div className="flex flex-wrap items-center gap-2"><Stars value={reviewScore(r.ratings)} /><StatusBadge status={r.status} /><span className="text-xs text-mc-muted">Shown as {r.displayName}</span></div><p className="mt-2 whitespace-pre-line break-words">{r.text}</p>
          {r.status === 'pending' && <p className="mt-2 text-xs text-mc-muted">Our team checks each review before it is published. Low ratings are never a reason to reject one.</p>}
          {decision && (r.status === 'rejected' || r.status === 'removed') && <p className="mt-2 text-xs"><b>{reasonLabel(decision.reason)}.</b> {decision.details}</p>}</div>}
      </li>;
    })}</ul>
    <Modal open={!!cur} onClose={() => setWriting(null)} title={cur ? `Review: ${cur.title}` : ''} wide>{cur && <ReviewForm key={cur.id} p={cur} onDone={() => setWriting(null)} />}</Modal>
    {dialog}
  </Panel>;
}

function InviteCode({ initial }: { initial: string }) {
  const { act } = usePro();
  const [code, setCode] = useState(initial); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  return <Card className="p-5"><h2 className="flex items-center gap-2 font-bold"><KeyRound size={18} className="text-mc-amberText" aria-hidden />Have a review code?</h2>
    <p className="mt-1 text-sm text-mc-muted">Our team gives this code to the customer after verifying a project. It links the project to your account once.</p>
    <form className="mt-4 flex max-w-md gap-2" onSubmit={async e => { e.preventDefault(); setBusy(true); const r = await act({ type: 'review.redeem', code }, 'Project linked. You can write your review now.'); setBusy(false); if (r.ok) { setCode(''); setErr(''); } else setErr(r.error); }}>
      <input aria-label="Review code" autoComplete="off" maxLength={14} value={code} onChange={e => { setCode(e.target.value.toUpperCase()); setErr(''); }} placeholder="10-character code" className="input tracking-wider" /><Button type="submit" variant="dark" loading={busy} disabled={code.replace(/[^A-Z0-9]/g, '').length !== 10}>Link project</Button>
    </form>{err && <p role="alert" className="mt-2 text-sm text-mc-danger">{err}</p>}</Card>;
}

function Enquiry({ e }: { e: ContractorEnquiry }) {
  const { pro, act } = usePro();
  const { ask, dialog } = useConfirm();
  const c = pro.contractors.find(x => x.id === e.contractorId);
  const done = ['accepted', 'declined', 'closed'].includes(e.status), expired = !!e.quote && e.quote.validUntil < isoDay();
  return <Card className="p-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-bold">{c ? (c.status === 'verified' ? <Link href={profileHref(c)} className="hover:underline">{c.businessName}</Link> : c.businessName) : 'Contractor'}</p><p className="text-xs text-mc-muted">{e.number} · {date(e.createdAt)}</p></div><StatusBadge status={e.status} /></div>
    <p className="mt-3 text-sm">{categoryLabel(e.category)} in {[e.locality, e.city].filter(Boolean).join(', ')}{e.areaSqft > 0 && `, ${e.areaSqft.toLocaleString('en-IN')} sq.ft`}</p><p className="mt-1 line-clamp-2 text-sm text-mc-muted">{e.message}</p>
    {e.quote && <div className="mt-4 rounded-xl bg-mc-yellowSoft p-4"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs text-mc-muted">Quotation</p><p className="text-2xl font-extrabold">{inr(e.quote.amount)}</p></div><p className="text-sm">{months(e.quote.durationMonths)} · valid until {date(e.quote.validUntil)}{expired && !done && <b className="text-mc-danger"> (expired)</b>}</p></div>{e.quote.note && <p className="mt-2 whitespace-pre-line text-sm">{e.quote.note}</p>}</div>}
    {e.contractorNote && <p className="mt-3 text-sm"><b>Contractor’s note:</b> {e.contractorNote}</p>}
    {!done && <div className="mt-4 flex flex-wrap gap-2">
      {e.quote && !expired && <Button size="sm" onClick={() => ask({ title: `Accept ${inr(e.quote!.amount)}?`, text: `${c?.businessName ?? 'The contractor'} will be told you want to go ahead. Agree the scope, payment stages and dates in a written contract before paying anything.`, confirm: 'Accept quotation', run: () => act({ type: 'enquiry.respond', id: e.id, decision: 'accepted' }, 'Quotation accepted') })}>Accept</Button>}
      {e.quote && <Act onAct={() => act({ type: 'enquiry.respond', id: e.id, decision: 'declined' }, 'Quotation declined')}>Decline</Act>}
      {!e.quote && <Button size="sm" variant="outline" onClick={() => ask({ title: 'Close this enquiry?', text: 'The contractor will no longer be able to send a quotation.', confirm: 'Close enquiry', run: () => act({ type: 'enquiry.respond', id: e.id, decision: 'closed' }, 'Enquiry closed') })}>Close enquiry</Button>}
    </div>}
    {e.status === 'accepted' && <p className="mt-4 flex gap-2 text-sm text-mc-muted"><ShieldCheck size={17} className="shrink-0 text-mc-success" aria-hidden />Once the work is complete, ask the contractor to submit the project so you can leave a verified review.</p>}
    {dialog}
  </Card>;
}

export function CustomerProfessionals() {
  const sp = useSearchParams();
  const { pro, ready } = usePro();
  const { mine } = useAccount();
  const list = mine(pro.contractorEnquiries);
  return <div className="space-y-6">
    <PageHeader title="Contractors" sub="Your enquiries, quotations and project reviews." action={<ButtonLink href="/professionals">Find contractors</ButtonLink>} />
    <DemoStrip show={pro.contractors.some(c => c.demo)} />
    {!ready ? <Loading /> : <>
      <InviteCode initial={sp.get('code')?.slice(0, 14).toUpperCase() ?? ''} /><Projects />
      <section aria-labelledby="enq-h"><h2 id="enq-h" className="mb-3 text-lg font-bold">Enquiries and quotations ({list.length})</h2>
        {list.length ? <div className="space-y-4">{list.map(e => <Enquiry key={e.id} e={e} />)}</div> : <Card><Empty icon={FileText} title="No enquiries yet" text="Describe your project once and send it to as many as four contractors." action={<ButtonLink href="/professionals/request">Request a quotation</ButtonLink>} /></Card>}</section>
    </>}
  </div>;
}
