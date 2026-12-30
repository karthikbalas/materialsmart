'use client';
import { useState, type ReactNode } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { DefaultValues, FieldValues } from 'react-hook-form';
import { z } from 'zod';
import type { MaterialsCartApi } from '@shared/api';
import { NAV_GROUPS } from '@shared/config';
import { label } from '@shared/orders';
import type { Brand, Category, Product, Unit } from '@shared/types';
import { useStore } from '@/state/store';
import { Button, DataTable, IconButton, Modal, PageHeader, Rating, Tabs, type Column } from '@/components/ui';
import { SchemaForm, rules, type FieldDef } from '@/components/ui/form';
import { ImageUpload } from '@/components/orders/shared';
import { categoryName, newest, uniqueSlug } from './analytics';
import { Cell, Filter, H, Row, Thumb, Toggle, int, opts, useConfirm } from './kit';
import { ProductEditor } from './product-editor';

export const EditDelete = ({ onEdit, onDelete, children }: { onEdit: () => void; onDelete: () => void; children?: ReactNode }) => <Row className="flex-nowrap gap-0">{children}
  <IconButton label="Edit" onClick={onEdit}><Pencil size={16} /></IconButton><IconButton label="Delete" className="text-mc-danger" onClick={onDelete}><Trash2 size={16} /></IconButton></Row>;

export function Products() {
  const { db, run, unitLabel } = useStore();
  const { ask, dialog } = useConfirm();
  const [cat, setCat] = useState('');
  const [state, setState] = useState('');
  const [edit, setEdit] = useState<Product | 'new' | null>(null);
  const count = new Map<string, number>();
  for (const o of db.offers) count.set(o.productId, (count.get(o.productId) ?? 0) + 1);
  const rows = newest(db.products).filter(p => (!cat || p.categoryId === cat) && (!state || (state === 'active' ? p.active : state === 'inactive' ? !p.active : state === 'trending' ? p.trending : !count.get(p.id))));
  const flip = (p: Product, k: 'active' | 'trending', v: boolean) => run(api => api.update('products', p.id, { [k]: v }), k === 'active' ? (v ? 'Product activated' : 'Product deactivated') : v ? 'Marked as trending' : 'Removed from trending');
  return <>
    <PageHeader title="Products" sub="Manage the shared product catalogue." action={<Button onClick={() => setEdit('new')}><Plus size={16} />Add product</Button>} />
    <DataTable rows={rows} rowKey={p => p.id} empty="No products found" search={p => `${p.name} ${p.brand} ${p.grade}`}
      toolbar={<><Filter label="Category" all="All categories" value={cat} onChange={setCat} options={db.categories.filter(c => !c.parentId).map(c => ({ value: c.id, label: c.name }))} />
        <Filter label="Status" all="Any status" value={state} onChange={setState} options={[...opts(['active', 'inactive', 'trending']), { value: 'none', label: 'No offers' }]} /></>}
      cols={[
        { head: 'Product', cell: p => <Thumb src={p.images[0]} main={p.name} sub={`${p.brand} · per ${unitLabel(p.unit)}`} /> },
        { head: 'Category', cell: p => <Cell main={categoryName(db, p.categoryId)} sub={p.subcategoryId ? categoryName(db, p.subcategoryId) : ''} /> },
        { head: 'Rating', cell: p => <Rating value={p.rating} count={p.reviewCount} /> }, { head: 'Offers', cell: p => count.get(p.id) ?? 0 },
        { head: 'Active', cell: p => <Toggle checked={p.active} label={`${p.name} active`} onChange={v => flip(p, 'active', v)} /> },
        { head: 'Trending', cell: p => <Toggle checked={p.trending} label={`${p.name} trending`} onChange={v => flip(p, 'trending', v)} /> },
        { head: '', cell: p => <EditDelete onEdit={() => setEdit(p)} onDelete={() => ask({ title: 'Delete product?', text: `${p.name} and its ${count.get(p.id) ?? 0} supplier offer(s) will be permanently deleted. Past orders are kept.`, confirm: 'Delete', run: () => run(api => api.remove('products', p.id), 'Product deleted') })} /> },
      ]} />
    {edit && <ProductEditor admin product={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    {dialog}
  </>;
}

/** Table + modal form for simple collections. */
function Crud<T extends { id: string }, V extends FieldValues>({ noun, rows, cols, name, used, fields, schema, defaults, save, remove }: {
  noun: string; rows: T[]; cols: Column<T>[]; name: (r: T) => string; used: (r: T) => number; fields: FieldDef<V>[];
  schema: (cur: T | null) => z.ZodType<V, V>; defaults: (cur: T | null) => DefaultValues<V>;
  save: (api: MaterialsCartApi, v: V, cur: T | null) => Promise<unknown>; remove: (api: MaterialsCartApi, r: T) => Promise<unknown>;
}) {
  const { run, toast } = useStore();
  const { ask, dialog } = useConfirm();
  const [edit, setEdit] = useState<{ cur: T | null } | null>(null);
  const N = label(noun);
  return <>
    <DataTable rows={rows} rowKey={r => r.id} search={name} empty={`No ${noun}s yet`} toolbar={<Button size="sm" onClick={() => setEdit({ cur: null })}><Plus size={14} />Add {noun}</Button>}
      cols={[...cols, { head: 'Products', cell: used }, { head: '', cell: r => <EditDelete onEdit={() => setEdit({ cur: r })} onDelete={() => used(r) ? toast(`${name(r)} is used by ${used(r)} product(s). Reassign them first.`, 'error')
        : ask({ title: `Delete ${noun}?`, text: `${name(r)} will be permanently deleted.`, confirm: 'Delete', run: () => run(api => remove(api, r), `${N} deleted`) })} /> }]} />
    <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.cur ? `Edit ${noun}` : `Add ${noun}`}>
      {edit && <SchemaForm schema={schema(edit.cur)} fields={fields} defaults={defaults(edit.cur)} onSubmit={async v => { const r = await run(api => save(api, v, edit.cur), `${N} saved`); if (r.ok) setEdit(null); }} />}
    </Modal>
    {dialog}
  </>;
}

const catSchema = z.object({ name: rules.text('Name', 2, 100), group: rules.text('Group', 2, 80), description: rules.opt(1000), order: int('Order', 0, 100000), active: z.boolean() });

function CategoryForm({ cur, parent, onDone }: { cur: Category | null; parent: Category | null; onDone: () => void }) {
  const { db, run } = useStore();
  const [img, setImg] = useState(cur?.image ? [cur.image] : []);
  const parentId = parent?.id ?? null;
  const siblings = db.categories.filter(c => (c.parentId ?? null) === parentId && c.id !== cur?.id);
  const groups = [...new Set([...NAV_GROUPS, ...db.categories.map(c => c.group).filter(Boolean)])];
  const schema = catSchema.refine(v => !siblings.some(c => c.name.toLowerCase() === v.name.toLowerCase()), { path: ['name'], message: 'This name is already used here' });
  return <SchemaForm schema={schema} defaults={{ name: cur?.name ?? '', group: cur?.group || parent?.group || groups[0], description: cur?.description ?? '', order: cur?.order ?? siblings.length, active: cur?.active ?? true }}
    fields={[{ name: 'name', label: 'Name', full: true }, { name: 'group', label: 'Navigation group', type: 'select', options: groups.map(g => ({ value: g, label: g })) },
      { name: 'order', label: 'Display order', type: 'number', step: '1' }, { name: 'description', label: 'Description', type: 'textarea', full: true }, { name: 'active', label: 'Active', type: 'checkbox' }]}
    onSubmit={async v => {
      const data = { ...v, image: img[0] ?? parent?.image ?? '' };
      const r = await run(api => cur ? api.update('categories', cur.id, data) : api.create('categories', { ...data, parentId, slug: uniqueSlug(v.name, db.categories.map(c => c.slug)) }), 'Category saved');
      if (r.ok) onDone();
    }}>
    <H>Image{parent ? ' (defaults to the parent image)' : ''}</H><ImageUpload value={img} onChange={setImg} max={1} />
  </SchemaForm>;
}

function CategoryTable() {
  const { db, run, toast } = useStore();
  const { ask, dialog } = useConfirm();
  const [parentId, setParentId] = useState('');
  const [edit, setEdit] = useState<{ cur: Category | null; parent: Category | null } | null>(null);
  const byOrder = (a: Category, b: Category) => a.order - b.order || a.name.localeCompare(b.name);
  const tops = db.categories.filter(c => !c.parentId).sort(byOrder);
  const kids = (id: string) => db.categories.filter(c => c.parentId === id).sort(byOrder);
  const rows = tops.filter(c => !parentId || c.id === parentId).flatMap(c => [c, ...kids(c.id)]);
  const used = (c: Category) => db.products.filter(p => p.categoryId === c.id || p.subcategoryId === c.id).length;
  const parentOf = (c: Category) => tops.find(t => t.id === c.parentId) ?? null;
  const del = (c: Category) => used(c) ? toast(`Move or remove the ${used(c)} product(s) in ${c.name} first.`, 'error')
    : ask({ title: `Delete ${c.name}?`, text: kids(c.id).length ? `This also deletes its ${kids(c.id).length} subcategories.` : 'This cannot be undone.', confirm: 'Delete', run: async () => { const r = await run(api => api.remove('categories', c.id), 'Category deleted'); if (r.ok && parentId === c.id) setParentId(''); } });
  return <>
    <DataTable rows={rows} rowKey={c => c.id} pageSize={20} search={c => `${c.name} ${c.group}`} empty="No categories yet"
      toolbar={<><Filter label="Category" all="All categories" value={parentId} onChange={setParentId} options={tops.map(c => ({ value: c.id, label: c.name }))} /><Button size="sm" onClick={() => setEdit({ cur: null, parent: null })}><Plus size={14} />Add category</Button></>}
      cols={[
        { head: 'Category', cell: c => <div className={c.parentId ? 'pl-8' : ''}><Thumb src={c.image} main={c.name} sub={c.parentId ? `in ${parentOf(c)?.name}` : `${kids(c.id).length} subcategories`} /></div> },
        { head: 'Group', cell: c => c.group }, { head: 'Order', cell: c => c.order }, { head: 'Products', cell: used },
        { head: 'Active', cell: c => <Toggle checked={c.active} label={`${c.name} active`} onChange={v => run(api => api.update('categories', c.id, { active: v }), v ? 'Category activated' : 'Category hidden')} /> },
        { head: '', cell: c => <EditDelete onEdit={() => setEdit({ cur: c, parent: parentOf(c) })} onDelete={() => del(c)}>{!c.parentId && <Button size="sm" variant="ghost" onClick={() => setEdit({ cur: null, parent: c })}><Plus size={14} />Subcategory</Button>}</EditDelete> },
      ]} />
    <Modal open={!!edit} onClose={() => setEdit(null)} wide title={edit ? `${edit.cur ? 'Edit' : 'Add'} ${edit.parent ? `subcategory in ${edit.parent.name}` : 'category'}` : ''}>
      {edit && <CategoryForm {...edit} onDone={() => setEdit(null)} />}
    </Modal>
    {dialog}
  </>;
}

const unitShape = { code: z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{1,32}$/, 'Use letters, numbers, - or _'), label: rules.text('Label', 1, 80), short: rules.text('Short label', 1, 32), step: rules.num('Step', 0.001, 1e6) };
const brandShape = { name: rules.text('Brand name', 2, 100), tier: z.string() };

export function Categories() {
  const { db } = useStore();
  const [tab, setTab] = useState<'categories' | 'units' | 'brands'>('categories');
  return <>
    <PageHeader title="Categories" sub="Organise the catalogue, selling units and brands." />
    <Tabs value={tab} onChange={setTab} tabs={[{ id: 'categories', label: 'Categories' }, { id: 'units', label: `Units (${db.units.length})` }, { id: 'brands', label: `Brands (${db.brands.length})` }]} />
    {tab === 'categories' && <CategoryTable />}
    {tab === 'units' && <Crud<Unit, z.infer<z.ZodObject<typeof unitShape>>> noun="unit" rows={db.units} name={u => `${u.label} ${u.code}`} used={u => db.products.filter(p => p.unit === u.code).length}
      cols={[{ head: 'Unit', cell: u => <Cell main={u.label} sub={u.code} /> }, { head: 'Short label', cell: u => u.short }, { head: 'Quantity step', cell: u => u.step }]}
      schema={cur => z.object(unitShape).refine(v => !db.units.some(u => u.code === v.code && u.id !== cur?.id), { path: ['code'], message: 'This code already exists' })}
      defaults={cur => ({ code: cur?.code ?? '', label: cur?.label ?? '', short: cur?.short ?? '', step: cur?.step ?? 1 })}
      fields={[{ name: 'label', label: 'Label', placeholder: 'Metre' }, { name: 'code', label: 'Code', placeholder: 'metre' }, { name: 'short', label: 'Short label', placeholder: 'm' }, { name: 'step', label: 'Quantity step', type: 'number' }]}
      save={async (api, v, cur) => {
        if (!cur) return api.create('units', v);
        await api.update('units', cur.id, v);
        if (v.code !== cur.code) for (const p of db.products.filter(p => p.unit === cur.code)) await api.update('products', p.id, { unit: v.code });
      }}
      remove={(api, u) => api.remove('units', u.id)} />}
    {tab === 'brands' && <Crud<Brand, z.infer<z.ZodObject<typeof brandShape>>> noun="brand" rows={[...db.brands].sort((a, b) => a.name.localeCompare(b.name))} name={b => b.name} used={b => db.products.filter(p => p.brand === b.name).length}
      cols={[{ head: 'Brand', cell: b => <b>{b.name}</b> }, { head: 'Tier', cell: b => label(b.tier) }]}
      schema={cur => z.object(brandShape).refine(v => !db.brands.some(b => b.name.toLowerCase() === v.name.toLowerCase() && b.id !== cur?.id), { path: ['name'], message: 'This brand already exists' })}
      defaults={cur => ({ name: cur?.name ?? '', tier: cur?.tier ?? 'standard' })}
      fields={[{ name: 'name', label: 'Brand name' }, { name: 'tier', label: 'Tier', type: 'select', options: opts(['value', 'standard', 'premium']) }]}
      save={async (api, v, cur) => {
        const data = { name: v.name, tier: v.tier as Brand['tier'] };
        if (!cur) return api.create('brands', data);
        await api.update('brands', cur.id, data);
        if (v.name !== cur.name) for (const p of db.products.filter(p => p.brand === cur.name)) await api.update('products', p.id, { brand: v.name });
      }}
      remove={(api, b) => api.remove('brands', b.id)} />}
  </>;
}
