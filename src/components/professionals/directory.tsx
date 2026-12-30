'use client';
import { useId, useMemo, useState, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, BadgeCheck, Building2, ClipboardCheck, HardHat, Home, MapPin, PaintRoller, PhoneCall, Search, SlidersHorizontal, Sofa, UserSearch, X } from 'lucide-react';
import { getLocation } from '@shared/config';
import { ALL_CITIES, BUDGETS, CATEGORIES, EXPERIENCE, WORK_CATEGORIES, categoryLabel, matchesLocation, searchContractors, type ProFilters, type ProSort, type WorkCategory } from '@shared/professionals';
import { usePro } from '@/state/professionals';
import { useStore } from '@/state/store';
import { Button, ButtonLink, Card, Empty, ErrorState, Modal, Page, PageHeader, Pagination } from '@/components/ui';
import { cx } from '@/lib/format';
import { ContractorCard, Crumbs, DemoStrip, ProjectTile } from './common';

export const CATEGORY_ICON: Record<WorkCategory, typeof Home> = { residential: Home, commercial: Building2, renovation: PaintRoller, interior: Sofa };
const SORTS: [ProSort, string][] = [['recommended', 'Recommended'], ['rating', 'Customer rating'], ['projects', 'Most verified projects'], ['experience', 'Most experienced']];
const nOr = (v: string | null) => (v && Number.isFinite(Number(v)) ? Number(v) : undefined);

function useParams() {
  const sp = useSearchParams(), router = useRouter(), path = usePathname();
  const set = (patch: Record<string, string | undefined>, keepPage = false) => {
    const n = new URLSearchParams(sp.toString()); if (!keepPage) n.delete('page');
    for (const [k, v] of Object.entries(patch)) if (v) n.set(k, v); else n.delete(k);
    router.replace(`${path}${n.size ? `?${n}` : ''}`, { scroll: false });
  };
  return { sp, set };
}

function SearchPanel({ q, loc, onSearch }: { q: string; loc: string; onSearch: (q: string, loc: string) => void }) {
  const id = useId();
  const [a, setA] = useState(q); const [b, setB] = useState(loc);
  const field = 'w-full bg-transparent text-[15px] font-medium text-mc-ink outline-none placeholder:font-normal placeholder:text-mc-steel';
  return <form role="search" aria-label="Find contractors" onSubmit={e => { e.preventDefault(); onSearch(a.trim(), b.trim()); }} className="grid gap-1 rounded-2xl bg-white p-2 text-mc-ink shadow-2xl md:grid-cols-[1.2fr_1fr_auto]">
    <label className="flex items-center gap-3 rounded-xl px-3 py-2.5 focus-within:bg-mc-yellowSoft"><Search size={19} className="shrink-0 text-mc-steel" aria-hidden /><span className="min-w-0 flex-1"><span className="block text-[11px] font-bold">What do you need?</span><input type="search" value={a} onChange={e => setA(e.target.value)} placeholder="Villa, kitchen, waterproofing…" className={field} /></span></label>
    <label className="flex items-center gap-3 rounded-xl border-mc-line px-3 py-2.5 focus-within:bg-mc-yellowSoft max-md:border-t md:border-l md:rounded-l-none"><MapPin size={19} className="shrink-0 text-mc-steel" aria-hidden /><span className="min-w-0 flex-1"><span className="block text-[11px] font-bold">Where?</span><input list={id} value={b} onChange={e => setB(e.target.value)} placeholder="City, locality or PIN code" className={field} /></span></label>
    <datalist id={id}>{ALL_CITIES.map(c => <option key={c.city} value={c.city}>{c.state}</option>)}</datalist>
    <button className="yellow-button flex min-h-12 items-center justify-center gap-2 rounded-xl px-7 text-[15px] font-bold">Search</button>
  </form>;
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => <fieldset className="border-b border-black/[.07] py-4 last:border-0"><legend className="float-left mb-2.5 w-full text-sm font-bold">{title}</legend><div className="clear-both">{children}</div></fieldset>;
const Pick = ({ on, onPick, children, count, type = 'radio' }: { on: boolean; onPick: () => void; children: ReactNode; count?: number; type?: 'radio' | 'checkbox' }) =>
  <label className="flex cursor-pointer items-center gap-2.5 py-1 text-sm"><input type="checkbox" checked={on} onChange={onPick} className={cx('h-4 w-4 accent-[#171717]', type === 'radio' && 'rounded-full')} /><span className="flex-1">{children}</span>{count !== undefined && <span className="text-xs text-mc-muted">{count}</span>}</label>;

const STEPS: [typeof Home, string, string][] = [
  [ClipboardCheck, 'We check the paperwork', 'Business registration, licences and project records are reviewed by our operations team.'],
  [PhoneCall, 'We call the customer', 'The project is confirmed with the person who paid for it, and we record what they agree to publish.'],
  [MapPin, 'We verify the site', 'A site check compares the finished work with the photographs and details submitted.'],
  [BadgeCheck, 'Only then is it published', 'Reviews are accepted from that customer alone. Contractors cannot buy, edit or hide ratings.'],
];

export function Directory() {
  const { pro, index, error, refresh } = usePro();
  const { locationId } = useStore();
  const { sp, set } = useParams();
  const [drawer, setDrawer] = useState(false);
  const f = useMemo((): Required<Pick<ProFilters, 'q' | 'location' | 'categories' | 'includeUnverified' | 'sort' | 'page'>> & ProFilters => ({
    q: sp.get('q') ?? '', location: sp.get('loc') ?? '', categories: (sp.get('cat') ?? '').split('|').filter(c => (WORK_CATEGORIES as string[]).includes(c)), budget: sp.get('budget') ?? undefined, minExperience: nOr(sp.get('exp')), minRating: nOr(sp.get('rating')),
    includeUnverified: sp.get('all') === '1', sort: SORTS.find(s => s[0] === sp.get('sort'))?.[0] ?? 'recommended', page: nOr(sp.get('page')) ?? 1,
  }), [sp]);
  const r = useMemo(() => searchContractors(pro, f), [pro, f]);
  const toggle = (k: string, v: string, cur?: string | number) => set({ [k]: String(cur ?? '') === v ? '' : v });
  const toggleCat = (c: string) => set({ cat: (f.categories.includes(c) ? f.categories.filter(x => x !== c) : [...f.categories, c]).join('|') });
  const clear = () => set({ q: '', loc: '', cat: '', budget: '', exp: '', rating: '', all: '' });
  const near = getLocation(locationId).city;
  const browsing = !f.q && !f.location && !f.categories.length && !f.budget && !f.minExperience && !f.minRating;
  const projects = index.projects.filter(p => !f.location || matchesLocation(index.byId.get(p.contractor.id)!, f.location)).filter(p => !f.categories.length || f.categories.includes(p.project.category)).slice(0, 4);

  const chips: [string, () => void][] = [
    ...(f.q ? [[`“${f.q}”`, () => set({ q: '' })] as [string, () => void]] : []), ...(f.location ? [[f.location, () => set({ loc: '' })] as [string, () => void]] : []),
    ...f.categories.map(c => [categoryLabel(c), () => toggleCat(c)] as [string, () => void]),
    ...(f.budget ? [[BUDGETS.find(b => b.id === f.budget)?.label ?? 'Budget', () => set({ budget: '' })] as [string, () => void]] : []),
    ...(f.minExperience ? [[`${f.minExperience}+ years`, () => set({ exp: '' })] as [string, () => void]] : []), ...(f.minRating ? [[`${f.minRating}★ & above`, () => set({ rating: '' })] as [string, () => void]] : []),
  ];

  const filters = <div>
    <Group title="Specialisation">{CATEGORIES.map(c => <Pick key={c.id} type="checkbox" on={f.categories.includes(c.id)} onPick={() => toggleCat(c.id)}>{c.label}</Pick>)}</Group>
    <Group title="Service location"><div className="max-h-56 overflow-y-auto pr-1">{r.cities.length ? r.cities.map(c => <Pick key={c.city} on={f.location === c.city} onPick={() => toggle('loc', c.city, f.location)} count={c.count}>{c.city}</Pick>) : <p className="text-sm text-mc-muted">No cities match</p>}</div></Group>
    <Group title="Project budget">{BUDGETS.map(b => <Pick key={b.id} on={f.budget === b.id} onPick={() => toggle('budget', b.id, f.budget)}>{b.label}</Pick>)}</Group>
    <Group title="Experience">{EXPERIENCE.map(n => <Pick key={n} on={f.minExperience === n} onPick={() => toggle('exp', String(n), f.minExperience)}>{n}+ years</Pick>)}</Group>
    <Group title="Customer rating">{[4.5, 4, 3.5].map(n => <Pick key={n} on={f.minRating === n} onPick={() => toggle('rating', String(n), f.minRating)}>{n}★ & above</Pick>)}</Group>
    <Group title="Verification"><Pick type="checkbox" on={f.includeUnverified} onPick={() => set({ all: f.includeUnverified ? '' : '1' })}>Also show contractors awaiting verification</Pick></Group>
  </div>;

  return <>
    <section className="relative isolate overflow-hidden bg-mc-ink text-white">
      <Image src="/images/pros/hero.jpg" alt="" fill priority sizes="100vw" className="-z-10 object-cover object-[70%_35%] opacity-40" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-mc-ink via-mc-ink/85 to-mc-ink/20" />
      <div className="container-wide py-10 sm:py-16">
        <p className="flex items-center gap-2 text-sm font-bold text-mc-yellow"><HardHat size={17} aria-hidden />Find Professionals</p>
        <h1 className="mt-3 max-w-2xl text-3xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl">Choose your contractor by the work they’ve finished.</h1>
        <p className="mt-4 max-w-xl text-[15px] leading-7 text-neutral-200">Every project and review here is confirmed with the customer who paid for it.</p>
        <div className="mt-7 max-w-4xl"><SearchPanel key={`${f.q}|${f.location}`} q={f.q} loc={f.location} onSearch={(q, loc) => { set({ q, loc }); document.getElementById('results')?.scrollIntoView({ block: 'start' }); }} /></div>
        <div className="mt-5 flex flex-wrap items-center gap-2 text-sm">{[near, 'Chennai', 'Bengaluru', 'Hyderabad', 'Pune', 'Kochi'].filter((c, i, a) => a.indexOf(c) === i).map((c, i) => <button key={c} type="button" aria-pressed={f.location === c} onClick={() => toggle('loc', c, f.location)} className={cx('rounded-full border px-3.5 py-1.5 font-medium transition-colors', f.location === c ? 'border-mc-yellow bg-mc-yellow text-mc-ink' : 'border-white/30 hover:border-white')}>{i === 0 ? `Near you: ${c}` : c}</button>)}</div>
      </div>
    </section>

    <div className="border-b border-black/[.07] bg-white"><div className="container-wide grid grid-cols-2 gap-2 py-4 lg:grid-cols-4">{CATEGORIES.map(c => { const Icon = CATEGORY_ICON[c.id], on = f.categories.includes(c.id); return <button key={c.id} type="button" aria-pressed={on} onClick={() => toggleCat(c.id)} className={cx('flex items-center gap-3 rounded-2xl border p-3 text-left transition-colors', on ? 'border-mc-ink bg-mc-ink text-white' : 'border-transparent hover:border-mc-line hover:bg-mc-mist')}><span className={cx('rounded-xl p-2.5', on ? 'bg-mc-yellow text-mc-ink' : 'bg-mc-yellowSoft text-mc-amberText')}><Icon size={20} aria-hidden /></span><span className="min-w-0"><b className="block text-sm">{c.label}</b><span className={cx('hidden text-xs sm:block', on ? 'text-neutral-300' : 'text-mc-muted')}>{c.hint}</span></span></button>; })}</div></div>

    <Page className="space-y-8">
      <DemoStrip show={pro.contractors.some(c => c.demo)} />
      {error && !pro.contractors.length && <ErrorState message={error} retry={refresh} />}

      <section id="results" aria-labelledby="results-h" className="scroll-mt-40">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div><h2 id="results-h" className="text-xl font-extrabold tracking-tight sm:text-2xl">{f.location ? `Contractors serving ${f.location}` : 'Contractors across India'}</h2><p aria-live="polite" className="mt-1 text-sm text-mc-muted">{r.total} contractor{r.total === 1 ? '' : 's'}{!f.includeUnverified && ', all verified by MaterialsCart'}</p></div>
          <div className="flex w-full gap-2 sm:w-auto"><Button variant="outline" className="lg:hidden" onClick={() => setDrawer(true)}><SlidersHorizontal size={16} />Filters{chips.length ? ` (${chips.length})` : ''}</Button><select aria-label="Sort contractors" value={f.sort} onChange={e => set({ sort: e.target.value === 'recommended' ? '' : e.target.value })} className="input sm:w-56">{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        </div>
        {chips.length > 0 && <div className="mb-5 flex flex-wrap items-center gap-2">{chips.map(([l, fn]) => <button key={l} type="button" onClick={fn} aria-label={`Remove filter ${l}`} className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold ring-1 ring-mc-line hover:ring-mc-ink">{l}<X size={13} /></button>)}<button type="button" onClick={clear} className="text-xs font-semibold underline">Clear all</button></div>}
        <div className="grid items-start gap-6 lg:grid-cols-[250px_minmax(0,1fr)]">
          <Card className="hidden px-5 py-1 lg:block"><aside aria-label="Filters">{filters}</aside></Card>
          <div className="min-w-0">
            {r.sponsored.length > 0 && r.page === 1 && <section aria-label="Sponsored contractors" className="mb-6 rounded-2xl border border-dashed border-mc-line p-3 sm:p-4"><p className="mb-3 text-xs text-mc-muted"><b className="text-mc-ink">Sponsored.</b> These verified contractors paid to appear here. Payment never changes ratings, reviews or the results below.</p><div className="grid gap-4 sm:grid-cols-2">{r.sponsored.map(l => <ContractorCard key={l.contractor.id} l={l} sponsored />)}</div></section>}
            {r.items.length ? <><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{r.items.map((l, i) => <ContractorCard key={l.contractor.id} l={l} priority={i < 3} />)}</div><Pagination page={r.page} pages={r.pages} onChange={p => { set({ page: String(p) }, true); document.getElementById('results')?.scrollIntoView(); }} /></>
              : <Card><Empty icon={UserSearch} title="No contractors match these filters" text={f.location ? `We may not cover ${f.location} for this type of work yet. Try a nearby city or remove a filter.` : 'Remove a filter or search for something broader.'} action={<Button onClick={clear}>Clear filters</Button>} /></Card>}
          </div>
        </div>
      </section>

      {projects.length > 0 && <section aria-labelledby="proj-h"><div className="mb-4 flex items-end justify-between gap-3"><h2 id="proj-h" className="text-xl font-extrabold tracking-tight sm:text-2xl">{browsing ? 'Recently completed projects' : 'Projects from these contractors'}</h2><Link href="/professionals/projects" className="flex items-center gap-1 whitespace-nowrap text-sm font-semibold hover:underline">All projects<ArrowRight size={15} /></Link></div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{projects.map(p => <ProjectTile key={p.project.id} p={p} />)}</div></section>}

      <section aria-labelledby="how-h" className="rounded-3xl bg-white p-6 shadow-soft sm:p-9"><h2 id="how-h" className="text-xl font-extrabold tracking-tight sm:text-2xl">What “verified” means</h2>
        <ol className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">{STEPS.map(([Icon, t, d]) => <li key={t}><span className="inline-flex rounded-xl bg-mc-yellow p-2.5"><Icon size={20} aria-hidden /></span><h3 className="mt-3 font-bold">{t}</h3><p className="mt-1 text-sm leading-6 text-mc-muted">{d}</p></li>)}</ol>
        <p className="mt-6 border-t border-black/[.06] pt-4 text-xs text-mc-muted">Verification confirms past work. It is not a warranty or a guarantee of future performance, so agree scope, payments and timelines in writing.</p></section>

      <section className="flex flex-wrap items-center justify-between gap-5 rounded-3xl bg-mc-ink p-6 text-white sm:p-9"><div><h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">Are you a contractor?</h2><p className="mt-1.5 max-w-xl text-sm text-neutral-300">Create a profile, submit your completed projects and let your customers’ verified feedback speak for you.</p></div><ButtonLink href="/contractor" size="lg">List your business</ButtonLink></section>
    </Page>
    <Modal open={drawer} onClose={() => setDrawer(false)} title="Filters">{filters}<Button className="sticky bottom-0 mt-3 w-full" onClick={() => setDrawer(false)}>Show {r.total} contractor{r.total === 1 ? '' : 's'}</Button></Modal>
  </>;
}

export function ProjectGallery() {
  const { pro, index } = usePro();
  const { sp, set } = useParams();
  const cat = sp.get('cat') ?? '', city = sp.get('city') ?? '';
  const inCat = index.projects.filter(p => !cat || p.project.category === cat);
  const cities = [...new Set(inCat.map(p => p.project.city))].sort();
  const rows = inCat.filter(p => !city || p.project.city === city);
  const pages = Math.max(1, Math.ceil(rows.length / 12)), page = Math.min(Math.max(1, nOr(sp.get('page')) ?? 1), pages);
  return <Page>
    <Crumbs items={[['Home', '/'], ['Find Professionals', '/professionals'], ['Completed projects']]} />
    <PageHeader title="Completed projects" sub="Confirmed with the customer and checked on site before publishing." />
    <div className="mb-5"><DemoStrip show={pro.contractors.some(c => c.demo)} /></div>
    <div className="mb-6 flex flex-wrap items-center gap-2">{[{ id: '', label: 'All' }, ...CATEGORIES].map(c => <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => set({ cat: c.id, city: '' })} className={cx('rounded-full border px-4 py-1.5 text-sm font-medium', cat === c.id ? 'border-mc-ink bg-mc-ink text-white' : 'border-mc-line bg-white hover:border-mc-ink')}>{c.label}</button>)}
      <select aria-label="City" value={city} onChange={e => set({ city: e.target.value })} className="input !w-auto sm:ml-auto"><option value="">All cities</option>{cities.map(c => <option key={c}>{c}</option>)}</select></div>
    {rows.length ? <><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{rows.slice((page - 1) * 12, page * 12).map(p => <ProjectTile key={p.project.id} p={p} />)}</div><Pagination page={page} pages={pages} onChange={p => { set({ page: String(p) }, true); window.scrollTo({ top: 0 }); }} /></>
      : <Card><Empty icon={Building2} title="No published projects here yet" text="Projects appear once verification is complete." action={<Button onClick={() => set({ cat: '', city: '' })}>Show all projects</Button>} /></Card>}
  </Page>;
}
