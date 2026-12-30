'use client';
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { BadgeCheck, ChevronLeft, ChevronRight, Info as InfoIcon, MapPin, MessageSquareReply, Phone, ShieldCheck, Star } from 'lucide-react';
import { CRITERIA, categoryLabel, experienceYears, placeOf, type Contractor, type CustomerReview, type ProListing } from '@shared/professionals';
import { label } from '@shared/orders';
import { usePro } from '@/state/professionals';
import { useStore } from '@/state/store';
import { Button, ButtonLink, Card, Empty, IconButton, Img, Loading, Page, Panel } from '@/components/ui';
import { cx } from '@/lib/format';
import { CompareToggle, CriteriaBars, Crumbs, DemoStrip, DemoTag, Gone, ProjectTile, RatingLine, SponsoredTag, Stars, VerifiedBadge, approx, budgetRange, monthYear, months, profileHref, projectHref, requestHref, reviewScore, years } from './common';

const BUSINESS: Record<Contractor['businessType'], string> = { individual: 'Individual', proprietorship: 'Proprietorship', partnership: 'Partnership', llp: 'LLP', private_limited: 'Private limited' };
export const businessTypes = Object.entries(BUSINESS).map(([value, l]) => ({ value, label: l }));
const Facts = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-3">{rows.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-mc-muted">{k}</dt><dd className="mt-0.5 break-words font-semibold">{v}</dd></div>)}</dl>;

export function ReviewCard({ r, l, project = true }: { r: CustomerReview; l: ProListing; project?: boolean }) {
  const p = l.projects.find(x => x.project.id === r.projectId)?.project;
  return <article className="py-5 first:pt-0 last:pb-0">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="flex items-center gap-1.5 font-bold">{r.displayName}<BadgeCheck size={16} className="text-mc-success" aria-label="Verified customer" /></p><p className="text-xs text-mc-muted">{monthYear(r.publishedAt)}{project && p && <> · <Link href={projectHref(p.id)} className="underline hover:text-mc-ink">{p.title}</Link></>}</p></div>
      <span className="flex items-center gap-1.5"><Stars value={reviewScore(r.ratings)} /><b className="text-sm">{reviewScore(r.ratings).toFixed(1)}</b></span></div>
    <p className="mt-3 whitespace-pre-line break-words text-[15px] leading-7">{r.text}</p>
    <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-mc-muted">{CRITERIA.map(c => <span key={c.id}>{c.label} <b className="text-mc-ink">{r.ratings[c.id]}</b></span>)}</p>
    {r.reply && <div className="mt-4 rounded-xl bg-mc-mist p-4 text-sm"><p className="flex items-center gap-1.5 font-bold"><MessageSquareReply size={15} aria-hidden />Response from {l.contractor.businessName}<span className="font-normal text-mc-muted">· {monthYear(r.reply.at)}</span></p><p className="mt-1.5 whitespace-pre-line break-words leading-6">{r.reply.text}</p></div>}
  </article>;
}

function ReviewSummary({ l }: { l: ProListing }) {
  const max = Math.max(1, ...l.rating.spread);
  return <div className="grid gap-8 border-b border-black/[.06] pb-6 md:grid-cols-[170px_1fr_1.2fr]">
    <div><p className="text-5xl font-extrabold tracking-tight">{l.rating.value.toFixed(1)}</p><div className="mt-2"><Stars value={l.rating.value} size={18} /></div><p className="mt-1.5 text-xs text-mc-muted">From {l.rating.count} verified customer{l.rating.count === 1 ? '' : 's'}</p></div>
    <ul className="space-y-1.5" aria-label="Rating distribution">{l.rating.spread.map((n, i) => <li key={i} className="flex items-center gap-2 text-xs"><span className="flex w-7 items-center gap-0.5 font-semibold">{5 - i}<Star size={11} className="fill-current" aria-hidden /></span><span className="h-2 flex-1 rounded-full bg-neutral-200" aria-hidden><span className="block h-2 rounded-full bg-mc-ink" style={{ width: `${(n / max) * 100}%` }} /></span><span className="w-5 text-right text-mc-muted">{n}</span></li>)}</ul>
    <CriteriaBars values={l.rating.criteria} />
  </div>;
}

export function ContactCard({ l }: { l: ProListing }) {
  const { user } = useStore();
  const c = l.contractor, own = !!user && !!c.userId && c.userId === user.id;
  return <Card className="p-5">
    <p className="text-xs text-mc-muted">Typical project budget</p><p className="text-xl font-extrabold tracking-tight">{budgetRange(c)}</p>
    {own ? <ButtonLink href="/contractor" className="mt-4 w-full" variant="dark">Manage your profile</ButtonLink> : l.verified ? <ButtonLink href={requestHref([c.id])} size="lg" className="mt-4 w-full">Request quotation</ButtonLink> : <p className="mt-4 rounded-xl bg-mc-mist p-3 text-sm text-mc-muted">Quotation requests open once this contractor is verified.</p>}
    <div className="mt-2 grid gap-2">{l.verified && <CompareToggle c={c} className="min-h-10 w-full" />}{c.phone && !own && <a href={`tel:+91${c.phone}`} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-mc-line text-sm font-semibold hover:border-mc-ink"><Phone size={15} aria-hidden />+91 {c.phone}</a>}</div>
    <p className="mt-4 flex gap-2 border-t border-black/[.06] pt-4 text-xs leading-5 text-mc-muted"><ShieldCheck size={16} className="shrink-0 text-mc-success" aria-hidden />Your details go only to the contractors you choose. MaterialsCart does not take a fee from your contract.</p>
  </Card>;
}

export function ProfilePage({ slug }: { slug: string }) {
  const { index, ready } = usePro();
  const l = index.listings.find(x => x.contractor.slug === slug);
  const [all, setAll] = useState(false);
  if (!l) return <Page>{ready ? <Gone title="Contractor not found" text="This profile may have been removed or is not public yet." /> : <Loading />}</Page>;
  const c = l.contractor;
  const byCity = [...new Set(l.areas.map(a => a.city))].map(city => ({ city, state: l.areas.find(a => a.city === city)!.state, locs: l.areas.filter(a => a.city === city && a.locality).map(a => a.locality) }));
  const reviews = all ? l.reviews : l.reviews.slice(0, 5);
  return <Page>
    <Crumbs items={[['Home', '/'], ['Find Professionals', '/professionals'], [c.businessName]]} />
    <Card className="overflow-hidden">
      <Img src={c.cover || l.projects[0]?.photos[0]?.url} alt="" priority sizes="(max-width:1320px) 100vw, 1320px" className="aspect-[16/8] sm:aspect-[16/5]" />
      <div className="flex flex-wrap items-start justify-between gap-5 p-5 sm:p-7">
        <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><VerifiedBadge verified={l.verified} />{c.sponsoredUntil && <SponsoredTag />}<DemoTag show={c.demo} /></div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-4xl">{c.businessName}</h1>
          <p className="mt-1.5 flex items-center gap-1.5 text-sm text-mc-muted"><MapPin size={15} aria-hidden />{c.city}, {c.state}</p><div className="mt-3">{l.verified && <RatingLine rating={l.rating} />}</div></div>
        <dl className="flex gap-7 sm:gap-10">{([['Verified projects', l.projects.length], ['Experience', years(experienceYears(c))], ['Team', `${c.teamSize} people`]] as [string, ReactNode][]).map(([k, v]) => <div key={k}><dd className="text-xl font-extrabold sm:text-2xl">{v}</dd><dt className="text-xs text-mc-muted">{k}</dt></div>)}</dl>
      </div>
    </Card>
    {c.demo && <div className="mt-5"><DemoStrip show /></div>}
    {!l.verified && <p role="note" className="mt-5 flex gap-2 rounded-xl bg-white px-4 py-3 text-sm ring-1 ring-inset ring-mc-line"><InfoIcon size={17} className="mt-0.5 shrink-0" aria-hidden /><span><b>Not verified yet.</b> MaterialsCart is still reviewing this business, so the details below are the contractor’s own.</span></p>}

    <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_330px]">
      <div className="min-w-0 space-y-6">
        <div className="lg:hidden"><ContactCard l={l} /></div>
        <Panel title="About the business"><p className="whitespace-pre-line text-[15px] leading-7">{c.about}</p>
          <div className="mt-6 border-t border-black/[.06] pt-5"><Facts rows={[['Led by', c.ownerName], ['Business type', BUSINESS[c.businessType]], ['Established', c.establishedYear], ['Team size', `${c.teamSize} people`], ['Project budget', budgetRange(c)], ['Documents verified', l.verified ? monthYear(c.verifiedAt) : 'In review']]} /></div></Panel>
        <Panel title="Specialisations"><ul className="space-y-4">{l.specialisations.map(s => <li key={s.id}><p className="font-bold">{categoryLabel(s.category)}</p><div className="mt-1.5 flex flex-wrap gap-1.5">{s.services.map(x => <span key={x} className="rounded-md bg-mc-mist px-2.5 py-1 text-xs font-medium">{x}</span>)}</div></li>)}</ul></Panel>
        <section aria-labelledby="p-h"><h2 id="p-h" className="mb-4 text-xl font-extrabold tracking-tight">Completed projects <span className="font-semibold text-mc-muted">({l.projects.length})</span></h2>
          {l.projects.length ? <div className="grid gap-4 sm:grid-cols-2">{l.projects.map(p => <ProjectTile key={p.project.id} p={p} showContractor={false} />)}</div> : <Card><Empty icon={BadgeCheck} title="No verified projects yet" text="Projects appear here after our team confirms them with the customer." /></Card>}</section>
        <Panel title={`Customer reviews (${l.reviews.length})`}>{l.reviews.length ? <><ReviewSummary l={l} /><div className="divide-y divide-black/[.06] pt-6">{reviews.map(r => <ReviewCard key={r.id} r={r} l={l} />)}</div>{l.reviews.length > reviews.length && <Button variant="outline" className="mt-5" onClick={() => setAll(true)}>Show all {l.reviews.length} reviews</Button>}</> : <Empty icon={Star} title="No customer reviews yet" text="Only customers of verified projects can leave a review." />}</Panel>
        <Panel title="Service locations"><ul className="grid gap-3 sm:grid-cols-2">{byCity.map(a => <li key={a.city} className="flex gap-2.5 text-sm"><MapPin size={16} className="mt-0.5 shrink-0 text-mc-amberText" aria-hidden /><span><b>{a.city}</b>, {a.state}<span className="block text-xs text-mc-muted">{a.locs.length ? a.locs.join(', ') : 'Whole city'}</span></span></li>)}</ul></Panel>
      </div>
      <aside className="hidden lg:sticky lg:top-36 lg:block"><ContactCard l={l} /></aside>
    </div>
  </Page>;
}

export function ProjectPage({ id }: { id: string }) {
  const { index, ready } = usePro();
  const [at, setAt] = useState(0);
  const p = index.projects.find(x => x.project.id === id);
  if (!p) return <Page>{ready ? <Gone title="Project not found" text="This project is not published. It may still be going through verification." /> : <Loading />}</Page>;
  const x = p.project, l = index.byId.get(p.contractor.id)!, review = l.reviews.find(r => r.projectId === id);
  const n = p.photos.length, photo = p.photos[Math.min(at, n - 1)];
  const more = l.projects.filter(o => o.project.id !== id).slice(0, 3);
  return <Page>
    <Crumbs items={[['Home', '/'], ['Find Professionals', '/professionals'], ['Completed projects', '/professionals/projects'], [x.title]]} />
    {p.contractor.demo && <div className="mb-5"><DemoStrip show /></div>}
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_330px]">
      <div className="min-w-0 space-y-6">
        <Card className="overflow-hidden">
          <div className="relative"><Img src={photo?.url} alt={photo?.caption || `${x.title}, photograph ${at + 1}`} priority sizes="(max-width:1024px) 100vw, 960px" className="aspect-[3/2] sm:aspect-[16/9]" />
            {n > 1 && <><IconButton label="Previous photograph" onClick={() => setAt((at + n - 1) % n)} className="absolute left-3 top-1/2 -translate-y-1/2 bg-white shadow hover:bg-mc-yellow"><ChevronLeft size={20} /></IconButton><IconButton label="Next photograph" onClick={() => setAt((at + 1) % n)} className="absolute right-3 top-1/2 -translate-y-1/2 bg-white shadow hover:bg-mc-yellow"><ChevronRight size={20} /></IconButton><span className="absolute bottom-3 right-3 rounded-full bg-mc-ink/80 px-2.5 py-1 text-xs font-semibold text-white">{at + 1} / {n}</span></>}</div>
          {n > 1 && <div className="scrollbar-hide flex gap-2 overflow-x-auto p-3">{p.photos.map((m, i) => <button key={m.id} type="button" aria-label={`Show photograph ${i + 1}`} aria-current={i === at} onClick={() => setAt(i)} className={cx('shrink-0 overflow-hidden rounded-lg ring-2', i === at ? 'ring-mc-yellow' : 'ring-transparent opacity-70 hover:opacity-100')}><Img src={m.url} alt="" sizes="96px" className="h-16 w-24" /></button>)}</div>}
          <div className="p-5 sm:p-7"><span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2.5 py-1 text-[11px] font-bold text-green-800 ring-1 ring-inset ring-green-600/20"><BadgeCheck size={14} aria-hidden />Project verified {monthYear(x.verifiedAt)}</span>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">{x.title}</h1><p className="mt-1.5 flex items-center gap-1.5 text-sm text-mc-muted"><MapPin size={15} aria-hidden />{placeOf(x)}, {x.state}</p><p className="mt-4 whitespace-pre-line text-[15px] leading-7">{x.description}</p></div>
        </Card>
        <Panel title="Project details"><Facts rows={[['Project type', `${x.projectType} (${categoryLabel(x.category).toLowerCase()})`], ['Built-up area', `${x.builtUpSqft.toLocaleString('en-IN')} sq.ft`], ['Floors', x.floors], ['Approximate cost', approx(x.approxCost)], ['Construction time', months(x.durationMonths)], ['Completed', monthYear(x.completedOn)]]} />
          {!x.locality && <p className="mt-5 text-xs text-mc-muted">The customer asked us not to show the locality.</p>}</Panel>
        <Panel title="Materials and brands">{x.materials.length ? <ul className="grid gap-3 sm:grid-cols-2">{x.materials.map(m => <li key={m.name + m.brand} className="flex items-start gap-2 text-sm"><BadgeCheck size={16} className="mt-0.5 shrink-0 text-mc-success" aria-hidden /><span><b>{m.name}</b>{m.brand && <span className="block text-mc-muted">{m.brand}</span>}</span></li>)}</ul> : <p className="text-sm text-mc-muted">No materials were verified for this project.</p>}</Panel>
        {review && <Panel title="From the customer"><ReviewCard r={review} l={l} project={false} /></Panel>}
      </div>
      <aside className="space-y-4 lg:sticky lg:top-36"><Card className="p-5"><p className="text-xs text-mc-muted">Built by</p><h2 className="mt-1 text-lg font-extrabold"><Link href={profileHref(p.contractor)} className="hover:underline">{p.contractor.businessName}</Link></h2><div className="mt-2"><RatingLine rating={l.rating} /></div><p className="mt-2 text-xs text-mc-muted">{label('verified')} projects: {l.projects.length} · {years(experienceYears(p.contractor))} experience</p>
        <ButtonLink href={requestHref([p.contractor.id])} className="mt-4 w-full">Request quotation</ButtonLink><ButtonLink href={profileHref(p.contractor)} variant="outline" className="mt-2 w-full">View profile</ButtonLink></Card></aside>
    </div>
    {more.length > 0 && <section className="mt-8" aria-labelledby="more-h"><h2 id="more-h" className="mb-4 text-xl font-extrabold tracking-tight">More from {p.contractor.businessName}</h2><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{more.map(o => <ProjectTile key={o.project.id} p={o} showContractor={false} />)}</div></section>}
  </Page>;
}
