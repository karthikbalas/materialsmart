'use client';
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, GitCompareArrows, X } from 'lucide-react';
import { z } from 'zod';
import { getLocation } from '@shared/config';
import { ALL_CITIES, BUDGETS, CATEGORIES, CRITERIA, WORK_CATEGORIES, categoryLabel, experienceYears, stateOf, type ProListing, type ProResult, type WorkCategory } from '@shared/professionals';
import { usePro } from '@/state/professionals';
import { useStore } from '@/state/store';
import { dayBetween } from '@/components/account/common';
import { Button, ButtonLink, Card, Empty, IconButton, Img, Loading, Notice, Page, PageHeader, Panel } from '@/components/ui';
import { SchemaForm, rules } from '@/components/ui/form';
import { isoDay } from '@/lib/format';
import { Crumbs, DemoStrip, RatingLine, VerifiedBadge, budgetRange, profileHref, projectHref, requestHref, years } from './common';

export const CITY_OPTIONS = [...ALL_CITIES].sort((a, b) => a.city.localeCompare(b.city)).map(c => ({ value: c.city, label: `${c.city}, ${c.state}` }));
export const CATEGORY_OPTIONS = CATEGORIES.map(c => ({ value: c.id, label: c.label }));

const schema = z.object({
  category: z.enum(WORK_CATEGORIES as [WorkCategory, ...WorkCategory[]]), city: z.string().min(1, 'Choose a city'), locality: rules.opt(80), areaSqft: rules.num('Area', 0, 1e7).int('Enter a whole number'), budget: z.string().min(1, 'Choose a budget'),
  startBy: z.string().superRefine((d, ctx) => { const r = dayBetween(isoDay(), isoDay(1095)).safeParse(d); if (!r.success) ctx.addIssue({ code: 'custom', message: r.error.issues[0].message }); }),
  message: rules.text('Project details', 20, 2000), name: rules.text('Name'), phone: rules.phone, email: rules.email,
  consentShare: z.boolean().refine(v => v, 'Tick this box so the contractor can contact you'),
});

export function RequestPage() {
  const sp = useSearchParams();
  const { index, ready, act, pro, setCompare, compare } = usePro();
  const { user, ready: known, locationId } = useStore();
  const [ids, setIds] = useState(() => (sp.get('contractor') ?? '').split(',').filter(Boolean).slice(0, 4));
  const [done, setDone] = useState<ProResult | null>(null);
  const [error, setError] = useState('');
  const chosen = ids.flatMap(id => { const l = index.byId.get(id); return l?.verified ? [l] : []; });
  const others = index.listings.filter(l => l.verified && !ids.includes(l.contractor.id)).sort((a, b) => a.contractor.businessName.localeCompare(b.contractor.businessName));
  if (!known || !ready) return <Page><Loading /></Page>;

  if (done) return <Page><Card className="mx-auto max-w-xl p-8 text-center"><div role="status"><CheckCircle2 size={52} className="mx-auto text-mc-success" /><h1 className="mt-3 text-2xl font-extrabold">Enquiry sent</h1><p className="mt-4 text-sm text-mc-muted">Your reference number</p><p className="text-2xl font-extrabold tracking-wide">{done.number}</p>
    <p className="mt-4 text-sm text-mc-muted">We shared your request with {done.count} contractor{done.count === 1 ? '' : 's'}. {user ? 'Quotations will appear in your account.' : 'They will contact you on the number you gave.'}</p></div>
    <div className="mt-6 flex flex-wrap justify-center gap-3">{user && <ButtonLink href="/account/professionals">View my enquiries</ButtonLink>}<ButtonLink href="/professionals" variant={user ? 'outline' : 'primary'}>Back to contractors</ButtonLink></div></Card></Page>;
  if (user && user.role !== 'customer' && user.role !== 'contractor') return <Page><Card><Empty title="Sign in as a customer" text={`You are signed in as ${user.email}. Quotation requests need a customer account.`} action={<ButtonLink href="/professionals">Back to contractors</ButtonLink>} /></Card></Page>;

  const near = getLocation(locationId);
  const first = chosen[0];
  const city = first && !first.areas.some(a => a.city === near.city) ? first.areas[0]?.city ?? near.city : near.city;
  return <Page>
    <Crumbs items={[['Home', '/'], ['Find Professionals', '/professionals'], ['Request quotation']]} />
    <PageHeader title="Request a quotation" sub="Describe the job once and send it to as many as four contractors." />
    <div className="mb-5"><DemoStrip show={pro.contractors.some(c => c.demo)} /></div>
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Panel title="Your project">
        {!user && <div className="mb-5"><Notice tone="grey"><Link className="font-semibold underline" href={`/login?next=${encodeURIComponent(requestHref(ids))}`}>Sign in</Link> to receive and compare quotations in your account, or continue as a guest.</Notice></div>}
        <SchemaForm key={user?.id ?? 'guest'} schema={schema} submit={chosen.length > 1 ? `Send to ${chosen.length} contractors` : 'Send enquiry'}
          defaults={{ category: first?.specialisations[0]?.category ?? 'residential', city, locality: city === near.city && near.name !== `${near.city} (city)` && near.name !== near.city ? near.name : '', areaSqft: 1200, budget: '', startBy: isoDay(30), message: '', name: user?.name ?? '', phone: user?.phone ?? '', email: user?.email ?? '', consentShare: false }}
          fields={[{ name: 'category', label: 'Type of work', type: 'select', options: CATEGORY_OPTIONS }, { name: 'areaSqft', label: 'Approximate area (sq.ft)', type: 'number', step: '1' }, { name: 'city', label: 'City', type: 'select', options: CITY_OPTIONS }, { name: 'locality', label: 'Locality (optional)', placeholder: 'e.g. Peelamedu', hint: 'No full address needed at this stage' },
            { name: 'budget', label: 'Budget', type: 'select', options: [{ value: '', label: 'Select a range' }, ...BUDGETS.map(b => ({ value: b.id, label: b.label }))] }, { name: 'startBy', label: 'Would like to start by', type: 'date' },
            { name: 'message', label: 'Project details', type: 'textarea', full: true, placeholder: 'Number of floors, plans ready or not, site condition, anything important…' },
            { name: 'name', label: 'Your name', autoComplete: 'name' }, { name: 'phone', label: 'Mobile number', type: 'tel', autoComplete: 'tel-national' }, { name: 'email', label: 'Email', type: 'email', autoComplete: 'email', full: true },
            { name: 'consentShare', label: 'Share my name, phone number and email with the contractors listed here.', type: 'checkbox', full: true }]}
          onSubmit={async v => {
            setError('');
            if (!chosen.length) return setError('Choose at least one contractor.');
            const band = BUDGETS.find(b => b.id === v.budget)!;
            const r = await act({ type: 'enquiry.create', contractorIds: chosen.map(l => l.contractor.id), data: { ...v, state: stateOf(v.city), budget: band.max > 1e11 ? band.min : band.max } });
            if (r.ok) { setDone(r.data); setCompare(compare.filter(id => !ids.includes(id))); window.scrollTo({ top: 0 }); } else setError(r.error);
          }}>{error && <div className="mt-4"><Notice tone="red">{error}</Notice></div>}</SchemaForm>
      </Panel>
      <Panel title={`Contractors (${chosen.length} of 4)`} className="lg:sticky lg:top-36">
        {chosen.length ? <ul className="space-y-3">{chosen.map(l => <li key={l.contractor.id} className="flex items-center gap-3"><Img src={l.contractor.cover} alt="" sizes="52px" className="h-[52px] w-[52px] shrink-0 rounded-xl" /><span className="min-w-0 flex-1"><Link href={profileHref(l.contractor)} className="block truncate text-sm font-bold hover:underline">{l.contractor.businessName}</Link><span className="block truncate text-xs text-mc-muted">{l.contractor.city} · {budgetRange(l.contractor)}</span></span><IconButton label={`Remove ${l.contractor.businessName}`} onClick={() => setIds(ids.filter(x => x !== l.contractor.id))}><X size={16} /></IconButton></li>)}</ul> : <p className="text-sm text-mc-muted">No contractor selected yet.</p>}
        {chosen.length < 4 && others.length > 0 && <select aria-label="Add a contractor" value="" onChange={e => { setIds([...chosen.map(l => l.contractor.id), e.target.value]); setError(''); }} className="input mt-4"><option value="">Add a contractor…</option>{others.map(l => <option key={l.contractor.id} value={l.contractor.id}>{l.contractor.businessName} ({l.contractor.city})</option>)}</select>}
      </Panel>
    </div>
  </Page>;
}

export function ProComparePage() {
  const { index, compare, setCompare, toggleCompare, ready, pro } = usePro();
  const items = compare.flatMap(id => index.byId.get(id) ?? []);
  if (!ready) return <Page><Loading /></Page>;
  const crumbs = <Crumbs items={[['Home', '/'], ['Find Professionals', '/professionals'], ['Compare']]} />;
  if (!items.length) return <Page>{crumbs}<PageHeader title="Compare contractors" /><Card><Empty icon={GitCompareArrows} title="Nothing to compare yet" text="Select Compare on up to four contractors to see them side by side." action={<ButtonLink href="/professionals">Browse contractors</ButtonLink>} /></Card></Page>;
  const top = (get: (l: ProListing) => number) => { const m = Math.max(...items.map(get)); return items.length > 1 && m > 0 && items.some(l => get(l) !== m) ? m : null; };
  const num = (get: (l: ProListing) => number, show: (l: ProListing) => ReactNode) => { const m = top(get); return function Best(l: ProListing) { return <span className="inline-flex flex-wrap items-center gap-2">{show(l)}{m !== null && get(l) === m && <span className="rounded bg-mc-yellow px-1.5 py-0.5 text-[10px] font-bold">Highest</span>}</span>; }; };
  const rows: [string, (l: ProListing) => ReactNode][] = [
    ['Customer rating', num(l => l.rating.value, l => <RatingLine rating={l.rating} />)],
    ...CRITERIA.map((c): [string, (l: ProListing) => ReactNode] => [c.label, num(l => l.rating.criteria[c.id], l => (l.rating.count ? <b>{l.rating.criteria[c.id].toFixed(1)}</b> : '—'))]),
    ['Verified projects', num(l => l.projects.length, l => <b>{l.projects.length}</b>)], ['Experience', num(l => experienceYears(l.contractor), l => years(experienceYears(l.contractor)))], ['Team size', l => `${l.contractor.teamSize} people`],
    ['Project budget', l => budgetRange(l.contractor)], ['Specialisations', l => l.specialisations.map(s => categoryLabel(s.category)).join(', ')], ['Service cities', l => [...new Set(l.areas.map(a => a.city))].join(', ')],
    ['Latest project', l => (l.projects[0] ? <Link href={projectHref(l.projects[0].project.id)} className="underline">{l.projects[0].project.title}</Link> : '—')],
  ];
  return <Page>{crumbs}
    <PageHeader title="Compare contractors" sub="Ratings come only from customers of verified projects." action={<><Button variant="outline" onClick={() => setCompare([])}>Clear all</Button><ButtonLink href={requestHref(items.filter(l => l.verified).map(l => l.contractor.id))}>Request quotation from {items.length === 1 ? 'this contractor' : items.length === 2 ? 'both' : `all ${items.length}`}</ButtonLink></>} />
    <div className="mb-5"><DemoStrip show={pro.contractors.some(c => c.demo)} /></div>
    <Card className="overflow-x-auto"><table className="table min-w-[680px] table-fixed"><thead><tr><th className="w-36"><span className="sr-only">Attribute</span></th>{items.map(l => <th key={l.contractor.id} scope="col" className="!whitespace-normal align-top !text-mc-ink"><div className="relative"><Img src={l.contractor.cover} alt="" sizes="280px" className="h-32 rounded-xl" /><button type="button" aria-label={`Remove ${l.contractor.businessName}`} onClick={() => toggleCompare(l.contractor.id)} className="absolute right-2 top-2 rounded-full bg-white p-1.5 shadow"><X size={14} /></button></div><Link href={profileHref(l.contractor)} className="my-2 block text-sm font-bold hover:underline">{l.contractor.businessName}</Link><VerifiedBadge verified={l.verified} /></th>)}{items.length < 4 && <th className="w-36 align-middle"><Link href="/professionals" className="flex h-28 items-center justify-center whitespace-normal rounded-xl border-2 border-dashed border-mc-line p-2 text-center text-sm hover:border-mc-ink">+ Add contractor</Link></th>}</tr></thead>
      <tbody>{rows.map(([n, cell]) => <tr key={n}><th scope="row" className="!whitespace-normal !bg-white align-top">{n}</th>{items.map(l => <td key={l.contractor.id} className="align-top">{cell(l)}</td>)}{items.length < 4 && <td />}</tr>)}</tbody></table></Card>
  </Page>;
}
