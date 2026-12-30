'use client';
import { useId, useState } from 'react';
import Link from 'next/link';
import { Calculator, ChevronDown, HardHat, Pencil, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { useWatch } from 'react-hook-form';
import { z } from 'zod';
import { toListing } from '@shared/catalog';
import { getLocation } from '@shared/config';
import { ENGINEER_NOTE, ESTIMATE_NOTE, STAGES, estimateBathroom, estimateHouse, recommend } from '@shared/estimate';
import { label } from '@shared/orders';
import { lineIssue, unitPrice } from '@shared/pricing';
import type { Project, ProjectMaterial, Snapshot } from '@shared/types';
import { Confirm } from '@/components/orders/shared';
import { Badge, Button, ButtonLink, Card, Empty, IconButton, Modal, Notice, PageHeader } from '@/components/ui';
import { Field, rules, useZodForm } from '@/components/ui/form';
import { cx, inr, num } from '@/lib/format';
import { LOCATION_OPTIONS, plural, productOptions, purchasable, unitOptions, useAccount, useAction, useAddMany } from './common';

const newId = () => `m_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const TYPES = ['house', 'villa', 'duplex', 'bathroom renovation', 'renovation', 'commercial'];
const isBath = (t: string) => t.includes('bathroom');

function priced(db: Snapshot, m: ProjectMaterial) {
  const offer = m.offerId ? db.offers.find(o => o.id === m.offerId) : undefined;
  const product = offer && db.products.find(p => p.id === offer.productId);
  return offer && product ? { offer, product, cost: unitPrice(offer, m.qty) * m.qty } : null;
}

const projectSchema = z.object({
  name: rules.text('Project name'), type: rules.text('Project type', 2, 80), areaSqft: rules.num('Area', 1, 1000000),
  locationId: z.string().min(1), budget: z.enum(['value', 'standard', 'premium']),
  autofill: z.boolean(), floors: z.string(), stage: z.enum(['all', 'structure', 'masonry', 'finishing']),
});

function ProjectForm({ project, onDone }: { project?: Project; onDone: (id: string) => void }) {
  const { db, user, run, locationId } = useAccount();
  const form = useZodForm<z.infer<typeof projectSchema>>(projectSchema, {
    name: project?.name ?? '', type: project?.type ?? 'house', areaSqft: project?.areaSqft ?? 1200, locationId: project?.locationId ?? locationId,
    budget: project?.budget ?? 'standard', autofill: !project, floors: '1', stage: 'all',
  });
  const [autofill, type] = useWatch({ control: form.control, name: ['autofill', 'type'] });
  const types = project && !TYPES.includes(project.type) ? [project.type, ...TYPES] : TYPES;

  const submit = form.handleSubmit(async ({ autofill, floors, stage, ...v }) => {
    if (project) {
      const r = await run(api => api.update('projects', project.id, v), 'Project updated');
      if (r.ok) onDone(project.id);
      return;
    }
    const lines = !autofill ? [] : isBath(v.type) ? estimateBathroom(v.areaSqft) : estimateHouse(v.areaSqft, Number(floors), stage);
    const materials: ProjectMaterial[] = lines.map(l => {
      const rec = recommend(db, l.key, v.budget, v.locationId, l.qty);
      return { id: newId(), name: l.name, qty: l.qty, unit: rec?.listing.product.unit ?? l.unit, offerId: rec?.listing.offer.id, purchased: false, basis: 'estimate' };
    });
    const r = await run(api => api.create('projects', { ...v, userId: user.id, materials }), 'Project created');
    if (r.ok) onDone(r.data.id);
  });

  return <form noValidate onSubmit={submit}>
    <div className="grid gap-4 sm:grid-cols-2">
      <Field form={form} def={{ name: 'name', label: 'Project name', full: true, placeholder: 'e.g. Peelamedu house' }} />
      <Field form={form} def={{ name: 'type', label: 'Project type', type: 'select', options: types.map(t => ({ value: t, label: label(t) })) }} />
      <Field form={form} def={{ name: 'areaSqft', label: 'Built-up area (sq.ft)', type: 'number', hint: 'Total across all floors' }} />
      <Field form={form} def={{ name: 'locationId', label: 'Location', type: 'select', options: LOCATION_OPTIONS }} />
      <Field form={form} def={{ name: 'budget', label: 'Budget', type: 'select', options: ['value', 'standard', 'premium'].map(b => ({ value: b, label: label(b) })) }} />
      {!project && <Field form={form} def={{ name: 'autofill', label: 'Auto-fill estimated materials', type: 'checkbox', full: true }} />}
      {!project && autofill && !isBath(type) && <>
        <Field form={form} def={{ name: 'floors', label: 'Number of floors', type: 'select', options: [1, 2, 3, 4, 5, 6].map(n => ({ value: String(n), label: String(n) })) }} />
        <Field form={form} def={{ name: 'stage', label: 'Stage', type: 'select', options: STAGES.map(s => ({ value: s.id, label: s.label })) }} />
      </>}
    </div>
    {!project && autofill && <div className="mt-4"><Notice>{ESTIMATE_NOTE}</Notice></div>}
    <Button type="submit" className="mt-5" loading={form.formState.isSubmitting}>{project ? 'Save changes' : 'Create project'}</Button>
  </form>;
}

const materialSchema = z.object({
  productId: z.string(), name: rules.text('Material', 2, 160), qty: rules.num('Quantity', 0.01, 1e7), unit: z.string().min(1, 'Choose a unit'),
  basis: z.enum(['estimate', 'verified']),
});

function MaterialForm({ project, m, onDone }: { project: Project; m?: ProjectMaterial; onDone: () => void }) {
  const { db, run } = useAccount();
  const id = useId();
  const current = m && priced(db, m);
  const form = useZodForm<z.infer<typeof materialSchema>>(materialSchema, { productId: current?.product.id ?? '', name: m?.name ?? '', qty: m?.qty ?? 1, unit: m?.unit ?? unitOptions(db)[0].value, basis: m?.basis ?? 'estimate' });
  const productId = useWatch({ control: form.control, name: 'productId' });
  const options = productOptions(db).filter(o => !o.value || o.value === current?.product.id || toListing(db, db.products.find(p => p.id === o.value)!, project.locationId));

  const submit = form.handleSubmit(async ({ productId, ...v }) => {
    const p = db.products.find(x => x.id === productId);
    const offerId = !p ? undefined : current?.product.id === p.id ? current.offer.id : toListing(db, p, project.locationId)?.offer.id;
    const next: ProjectMaterial = { ...v, unit: p?.unit ?? v.unit, id: m?.id ?? newId(), offerId, purchased: m?.purchased ?? false };
    const materials = m ? project.materials.map(x => (x.id === m.id ? next : x)) : [...project.materials, next];
    const r = await run(api => api.update('projects', project.id, { materials }), 'Material saved');
    if (r.ok) onDone();
  });

  return <form noValidate onSubmit={submit}>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="min-w-0 sm:col-span-2"><label htmlFor={id} className="mb-1.5 block text-sm font-medium">Catalogue product</label>
        <select id={id} className="input" {...form.register('productId', { onChange: e => {
          const p = db.products.find(x => x.id === e.target.value);
          if (p) { form.setValue('name', p.name, { shouldValidate: true }); form.setValue('unit', p.unit); }
        } })}>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        {!productId && <p className="mt-1 text-xs text-mc-muted">Custom materials are not priced and cannot be added to the cart.</p>}
      </div>
      <Field form={form} def={{ name: 'name', label: 'Material name', full: true }} />
      <Field form={form} def={{ name: 'qty', label: 'Quantity', type: 'number' }} />
      {productId ? <Field form={form} def={{ name: 'unit', label: 'Unit', disabled: true }} />
        : <Field form={form} def={{ name: 'unit', label: 'Unit', type: 'select', options: unitOptions(db, m?.unit) }} />}
      <Field form={form} def={{ name: 'basis', label: 'Quantity basis', type: 'select', options: [{ value: 'estimate', label: 'Estimate' }, { value: 'verified', label: 'Verified' }] }} />
    </div>
    <Button type="submit" className="mt-5" loading={form.formState.isSubmitting}>Save material</Button>
  </form>;
}

type Dialog = { kind: 'edit' | 'delete' } | { kind: 'material'; m?: ProjectMaterial } | { kind: 'remove'; m: ProjectMaterial } | null;

function ProjectCard({ p, open, toggle }: { p: Project; open: boolean; toggle: () => void }) {
  const { db, run, unitLabel, supplierName } = useAccount();
  const { busy, act } = useAction();
  const addMany = useAddMany();
  const [dlg, setDlg] = useState<Dialog>(null);
  const close = () => setDlg(null);

  const rows = p.materials.map(m => ({ m, x: priced(db, m) }));
  const total = rows.reduce((a, r) => a + (r.x?.cost ?? 0), 0);
  const left = rows.filter(r => !r.m.purchased);
  const leftCost = left.reduce((a, r) => a + (r.x?.cost ?? 0), 0);
  const toBuy = left.filter(r => r.x).map(r => ({ offerId: r.x!.offer.id, qty: r.m.qty }));
  const buyable = purchasable(db, toBuy).ok.length;
  const done = p.materials.length - left.length;
  const unpriced = rows.filter(r => !r.x).length;
  const patch = (m: ProjectMaterial, ch: Partial<ProjectMaterial>) =>
    act(m.id, api => api.update('projects', p.id, { materials: p.materials.map(x => (x.id === m.id ? { ...x, ...ch } : x)) }));

  return <Card className="overflow-hidden">
    <button type="button" aria-expanded={open} onClick={toggle} className="flex w-full flex-wrap items-center gap-4 p-5 text-left hover:bg-neutral-50">
      <div className="min-w-0 flex-1">
        <p className="truncate text-lg font-bold">{p.name}</p>
        <p className="text-sm text-mc-muted">{label(p.type)} · {num(p.areaSqft)} sq.ft · {getLocation(p.locationId).name} · {label(p.budget)}</p>
        <div className="mt-2 flex items-center gap-2 text-xs text-mc-muted"><div className="h-1.5 w-28 overflow-hidden rounded-full bg-mc-mist"><div className="h-full bg-mc-success" style={{ width: `${p.materials.length ? (done / p.materials.length) * 100 : 0}%` }} /></div>{done} of {p.materials.length} purchased</div>
      </div>
      <div className="text-right"><p className="text-xs text-mc-muted">Estimated cost</p><p className="text-lg font-extrabold">{inr(Math.round(total))}</p></div>
      <ChevronDown size={20} className={cx('transition-transform', open && 'rotate-180')} />
    </button>

    {open && <div className="border-t border-black/[.06]">
      <div className="flex flex-wrap items-center gap-2 p-4">
        <Button size="sm" disabled={!buyable} onClick={() => addMany(toBuy)}><ShoppingCart size={14} />Add remaining to cart ({buyable})</Button>
        <Button size="sm" variant="outline" onClick={() => setDlg({ kind: 'material' })}><Plus size={14} />Add material</Button>
        <Button size="sm" variant="outline" onClick={() => setDlg({ kind: 'edit' })}><Pencil size={13} />Edit project</Button>
        <Button size="sm" variant="danger" onClick={() => setDlg({ kind: 'delete' })}><Trash2 size={13} />Delete</Button>
        <p className="text-sm sm:ml-auto">Remaining: <b>{inr(Math.round(leftCost))}</b></p>
      </div>
      <div className="space-y-2 px-4 pb-4 text-xs text-mc-muted">
        <p>Costs exclude GST and delivery.{unpriced > 0 && ` ${plural(unpriced, 'material')} without a catalogue product ${unpriced === 1 ? 'is' : 'are'} not included.`}</p>
        {p.materials.some(m => m.basis === 'estimate') && <Notice>{ESTIMATE_NOTE} {ENGINEER_NOTE}</Notice>}
      </div>
      {!rows.length ? <Empty title="No materials yet" text="Add the materials this project needs." /> : <ul className="divide-y divide-black/[.06] border-t border-black/[.06]">{rows.map(({ m, x }) => {
        const issue = x && !m.purchased ? lineIssue(x.offer, m.qty) : null;
        return <li key={m.id} className={cx('flex flex-wrap items-center gap-3 px-4 py-3', busy === m.id && 'opacity-60')}>
          <input type="checkbox" className="h-5 w-5 accent-[#171717]" checked={m.purchased} disabled={!!busy} aria-label={`Mark ${m.name} as purchased`} onChange={e => patch(m, { purchased: e.target.checked })} />
          <div className="min-w-[180px] flex-1">
            <p className={cx('text-sm font-semibold', m.purchased && 'text-mc-muted line-through')}>{m.name}</p>
            <p className="text-xs text-mc-muted">{num(m.qty)} {unitLabel(m.unit)}{x ? <> · <Link className="hover:underline" href={`/product/${x.product.slug}?offer=${x.offer.id}`}>{x.product.name}</Link> · {supplierName(x.offer.supplierId)}</> : ' · No product linked'}</p>
            {issue && <p className="text-xs font-medium text-mc-danger">{issue}</p>}
          </div>
          <button type="button" disabled={!!busy} title="Switch between estimate and verified" aria-label={`${m.name}: ${m.basis}. Switch basis`} onClick={() => patch(m, { basis: m.basis === 'estimate' ? 'verified' : 'estimate' })}>
            <Badge tone={m.basis === 'verified' ? 'green' : 'amber'}>{label(m.basis)} ⇄</Badge>
          </button>
          <p className="w-24 text-right text-sm font-semibold">{x ? inr(Math.round(x.cost)) : '—'}</p>
          <div className="flex">
            <IconButton label={`Edit ${m.name}`} disabled={!!busy} onClick={() => setDlg({ kind: 'material', m })}><Pencil size={15} /></IconButton>
            <IconButton label={`Remove ${m.name}`} disabled={!!busy} onClick={() => setDlg({ kind: 'remove', m })}><Trash2 size={15} /></IconButton>
          </div>
        </li>;
      })}</ul>}
    </div>}

    <Modal open={dlg?.kind === 'edit'} onClose={close} title="Edit project"><ProjectForm project={p} onDone={close} /></Modal>
    <Modal open={dlg?.kind === 'material'} onClose={close} title={dlg?.kind === 'material' && dlg.m ? 'Edit material' : 'Add material'}>
      {dlg?.kind === 'material' && <MaterialForm project={p} m={dlg.m} onDone={close} />}
    </Modal>
    <Confirm open={dlg?.kind === 'delete'} title="Delete project?" text={`"${p.name}" and its material list will be permanently deleted.`} confirm="Delete" onClose={close} onConfirm={() => run(api => api.remove('projects', p.id), 'Project deleted')} />
    <Confirm open={dlg?.kind === 'remove'} title="Remove material?" text={dlg?.kind === 'remove' ? `Remove "${dlg.m.name}" from this project?` : ''} confirm="Remove" onClose={close}
      onConfirm={() => dlg?.kind === 'remove' && run(api => api.update('projects', p.id, { materials: p.materials.filter(x => x.id !== dlg.m.id) }), 'Material removed')} />
  </Card>;
}

export function ProjectsPage() {
  const { db, mine } = useAccount();
  const list = mine(db.projects);
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  const shown = open === undefined ? list[0]?.id : open;
  const add = <Button onClick={() => setCreating(true)}><Plus size={16} />New project</Button>;
  return <>
    <PageHeader title="Projects" sub="Track the materials each build needs and what they will cost."
      action={<><ButtonLink href="/planner" variant="outline"><Calculator size={16} />Open planner</ButtonLink>{list.length > 0 && add}</>} />
    {list.length ? <div className="space-y-4">{list.map(p => <ProjectCard key={p.id} p={p} open={shown === p.id} toggle={() => setOpen(shown === p.id ? null : p.id)} />)}</div>
      : <Card><Empty icon={HardHat} title="No projects yet" text="Create a project to estimate materials and track purchases." action={add} /></Card>}
    <Modal open={creating} onClose={() => setCreating(false)} title="New project"><ProjectForm onDone={id => { setOpen(id); setCreating(false); }} /></Modal>
  </>;
}
