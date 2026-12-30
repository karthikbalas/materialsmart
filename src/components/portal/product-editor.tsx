'use client';
import { useId, useState } from 'react';
import { useWatch } from 'react-hook-form';
import { Plus, Trash2 } from 'lucide-react';
import { z } from 'zod';
import type { NewEntity, Product } from '@shared/types';
import { useStore } from '@/state/store';
import { Button, IconButton, Modal, Notice } from '@/components/ui';
import { Field, rules, useZodForm, type FieldDef } from '@/components/ui/form';
import { ImageUpload } from '@/components/orders/shared';
import { list, uniqueSlug } from './analytics';
import { Err, H, Labeled, int } from './kit';

export const offerShape = { price: rules.num('Price', 0.01, 1e8), stock: int('Stock'), minOrderQty: int('Minimum order', 1), lowStockThreshold: int('Low-stock alert') };
export const OFFER_DEFAULTS = { price: undefined as unknown as number, stock: 100, minOrderQty: 1, lowStockThreshold: 10 };
export const OFFER_FIELDS: FieldDef<typeof OFFER_DEFAULTS>[] = [
  { name: 'price', label: 'Price per unit (₹, excl. GST)', type: 'number' }, { name: 'stock', label: 'Stock on hand', type: 'number', step: '1' },
  { name: 'minOrderQty', label: 'Minimum order quantity', type: 'number', step: '1' }, { name: 'lowStockThreshold', label: 'Low-stock alert at', type: 'number', step: '1' },
];
const GST = [0, 5, 12, 18, 28, 40];

const base = {
  name: rules.text('Product name', 3, 140), brand: rules.text('Brand', 2, 100), categoryId: rules.text('Category', 1), subcategoryId: z.string(),
  grade: rules.opt(150), unit: rules.text('Unit', 1), description: rules.text('Description', 10, 4000),
  weightKg: rules.num('Weight', 0, 100000), volumeM3: rules.num('Volume', 0, 1000), gstRate: z.string(),
  certifications: rules.opt(1500), keywords: rules.opt(500), tag: rules.opt(60), active: z.boolean(), trending: z.boolean(),
};
const plain = z.object({ ...base, price: z.number(), stock: z.number(), minOrderQty: z.number(), lowStockThreshold: z.number() });
const withOffer = z.object({ ...base, ...offerShape });
type V = z.infer<typeof plain>;

interface Props { product?: Product; offerFor?: string; admin?: boolean; onClose: () => void }

/** Shared product form. `offerFor` also creates that supplier's offer; `admin` unlocks merchandising fields. */
export function ProductEditor(p: Props) {
  return <Modal open onClose={p.onClose} wide title={p.product ? 'Edit product' : 'Add new product'}><Editor {...p} /></Modal>;
}

function Editor({ product, offerFor, admin, onClose }: Props) {
  const { db, run } = useStore();
  const brandList = useId();
  const [images, setImages] = useState(product?.images ?? []);
  const [specs, setSpecs] = useState(Object.entries(product?.specs ?? {}).map(([k, v]) => ({ k, v })));
  const [err, setErr] = useState<{ images?: string; specs?: string }>({});
  const form = useZodForm<V>(offerFor ? withOffer : plain, {
    name: product?.name ?? '', brand: product?.brand ?? '', categoryId: product?.categoryId ?? '', subcategoryId: product?.subcategoryId ?? '',
    grade: product?.grade ?? '', unit: product?.unit ?? '', description: product?.description ?? '',
    weightKg: product?.weightKg, volumeM3: product?.volumeM3, gstRate: String(product?.gstRate ?? 18),
    certifications: product?.certifications.join('\n') ?? '', keywords: product?.keywords.join(', ') ?? '', tag: product?.tag ?? '',
    active: product?.active ?? true, trending: product?.trending ?? false,
    ...(offerFor ? OFFER_DEFAULTS : { price: 0, stock: 0, minOrderQty: 1, lowStockThreshold: 0 }),
  });
  const [catId, subId, brand] = useWatch({ control: form.control, name: ['categoryId', 'subcategoryId', 'brand'] });
  const usable = db.categories.filter(c => admin || c.active || c.id === product?.categoryId || c.id === product?.subcategoryId).sort((a, b) => a.order - b.order);
  const cats = usable.filter(c => !c.parentId), subs = usable.filter(c => catId && c.parentId === catId);
  const sub = subs.some(s => s.id === subId) ? subId : '';
  const known = (b: string) => db.brands.find(x => x.name.toLowerCase() === b.trim().toLowerCase());
  const gst = [...new Set([...GST, product?.gstRate ?? 18])].sort((a, b) => a - b);
  const f = (def: FieldDef<V>) => <Field key={def.name} form={form} def={def} />;

  const check = () => {
    const filled = specs.filter(s => s.k.trim() || s.v.trim());
    const keys = filled.map(s => s.k.trim().toLowerCase());
    const e = {
      images: !product && !images.length ? 'Add at least one product image.' : undefined,
      specs: filled.some(s => !s.k.trim() || !s.v.trim()) ? 'Fill in both the name and value of each specification.' : new Set(keys).size < keys.length ? 'Each specification name must be unique.' : undefined,
    };
    setErr(e);
    const needSub = subs.length > 0 && !sub;
    if (needSub) form.setError('subcategoryId', { message: 'Select a subcategory' });
    return !e.images && !e.specs && !needSub;
  };

  const save = async (v: V) => {
    if (!check()) return;
    const r = await run(async api => {
      const b = known(v.brand) ?? (await api.snapshot()).brands.find(x => x.name.toLowerCase() === v.brand.toLowerCase()) ?? await api.create('brands', { name: v.brand, tier: 'standard' });
      const data = {
        name: v.name, brand: b.name, categoryId: v.categoryId, subcategoryId: sub, grade: v.grade, unit: v.unit, description: v.description,
        weightKg: v.weightKg, volumeM3: v.volumeM3, gstRate: Number(v.gstRate), images,
        specs: Object.fromEntries(specs.filter(s => s.k.trim()).map(s => [s.k.trim(), s.v.trim()])),
        certifications: list(v.certifications, '\n').slice(0, 30), keywords: list(v.keywords.toLowerCase()).slice(0, 50).map(k => k.slice(0, 60)),
        ...(admin ? { tag: v.tag, active: v.active, trending: v.trending } : {}),
      };
      if (product) return api.update('products', product.id, data);
      const fresh: NewEntity<'products'> = { active: true, trending: false, ...data, slug: uniqueSlug(v.name, db.products.map(x => x.slug)), rating: 0, reviewCount: 0 };
      const made = await api.create('products', fresh);
      if (offerFor) await api.create('offers', { productId: made.id, supplierId: offerFor, price: v.price, stock: v.stock, minOrderQty: v.minOrderQty, lowStockThreshold: v.lowStockThreshold, bulkTiers: [], active: true });
      return made;
    }, product ? 'Product updated' : 'Product added');
    if (r.ok) onClose();
  };

  return <form noValidate onSubmit={form.handleSubmit(save, () => { check(); })}>
    <div className="grid gap-4 sm:grid-cols-2">
      {f({ name: 'name', label: 'Product name', full: true })}
      <Labeled label="Brand">{id => <>
        <input id={id} list={brandList} className="input" aria-invalid={!!form.formState.errors.brand} {...form.register('brand')} />
        <datalist id={brandList}>{db.brands.map(b => <option key={b.id} value={b.name} />)}</datalist>
        {form.formState.errors.brand ? <Err>{form.formState.errors.brand.message}</Err> : <p className="mt-1 text-xs text-mc-muted">{brand.trim().length >= 2 && !known(brand) ? `“${brand.trim()}” will be added as a new brand.` : 'Pick an existing brand or type a new one.'}</p>}</>}</Labeled>
      {f({ name: 'grade', label: 'Grade / variant', placeholder: 'e.g. OPC 53 Grade' })}
      {f({ name: 'categoryId', label: 'Category', type: 'select', options: [{ value: '', label: 'Select category' }, ...cats.map(c => ({ value: c.id, label: c.name }))] })}
      <Labeled label="Subcategory">{id => <>
        <select id={id} className="input" value={sub} disabled={!subs.length} aria-invalid={!!form.formState.errors.subcategoryId} onChange={e => { form.setValue('subcategoryId', e.target.value); form.clearErrors('subcategoryId'); }}>
          <option value="">{!catId ? 'Select a category first' : subs.length ? 'Select subcategory' : 'No subcategories'}</option>{subs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <Err>{form.formState.errors.subcategoryId?.message}</Err></>}</Labeled>
      {f({ name: 'description', label: 'Description', type: 'textarea', full: true })}
      {f({ name: 'unit', label: 'Selling unit', type: 'select', options: [{ value: '', label: 'Select unit' }, ...db.units.map(u => ({ value: u.code, label: u.label }))] })}
      {f({ name: 'gstRate', label: 'GST rate', type: 'select', options: gst.map(g => ({ value: String(g), label: `${g}%` })) })}
      {f({ name: 'weightKg', label: 'Weight per unit (kg)', type: 'number' })}
      {f({ name: 'volumeM3', label: 'Volume per unit (m³)', type: 'number' })}
    </div>

    {offerFor && <><H>Pricing & stock</H><div className="grid gap-4 sm:grid-cols-2">{OFFER_FIELDS.map(d => f({ ...d, name: d.name as keyof V }))}</div></>}

    <H>Images</H><ImageUpload value={images} onChange={v => { setImages(v); setErr(e => ({ ...e, images: undefined })); }} /><Err>{err.images}</Err>

    <H>Specifications</H>
    <div className="space-y-2">{specs.map((s, i) => <div key={i} className="flex items-center gap-2">
      <input aria-label="Specification name" placeholder="e.g. Pack size" maxLength={120} className="input" value={s.k} onChange={e => setSpecs(specs.map((x, j) => (j === i ? { ...x, k: e.target.value } : x)))} />
      <input aria-label="Specification value" placeholder="e.g. 50 kg" maxLength={500} className="input" value={s.v} onChange={e => setSpecs(specs.map((x, j) => (j === i ? { ...x, v: e.target.value } : x)))} />
      <IconButton label="Remove specification" onClick={() => setSpecs(specs.filter((_, j) => j !== i))}><Trash2 size={16} /></IconButton></div>)}</div>
    <Err>{err.specs}</Err>
    {specs.length < 30 && <Button size="sm" variant="outline" className="mt-2" onClick={() => setSpecs([...specs, { k: '', v: '' }])}><Plus size={14} />Add specification</Button>}

    <div className="mt-6 grid gap-4 sm:grid-cols-2">
      {f({ name: 'certifications', label: 'Certifications', type: 'textarea', hint: 'One per line', placeholder: 'Conforms to IS 269' })}
      {f({ name: 'keywords', label: 'Search keywords', type: 'textarea', hint: 'Separate with commas', placeholder: 'cement, opc' })}
      {admin && <>{f({ name: 'tag', label: 'Badge (optional)', placeholder: 'e.g. Best Seller' })}<div className="flex flex-wrap gap-6 sm:pt-6">{f({ name: 'active', label: 'Active', type: 'checkbox' })}{f({ name: 'trending', label: 'Trending', type: 'checkbox' })}</div></>}
    </div>
    {admin && !product && <div className="mt-4"><Notice tone="grey">Add an offer in Inventory to make this product available for purchase.</Notice></div>}
    <div className="mt-6 flex gap-3"><Button type="submit" loading={form.formState.isSubmitting}>{product ? 'Save changes' : 'Add product'}</Button><Button variant="outline" onClick={onClose}>Cancel</Button></div>
  </form>;
}
