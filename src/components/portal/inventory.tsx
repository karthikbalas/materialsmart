'use client';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Pencil, Plus, Settings2, Trash2 } from 'lucide-react';
import { z } from 'zod';
import { round2 } from '@shared/pricing';
import type { Offer, Product } from '@shared/types';
import { useStore } from '@/state/store';
import { Badge, Button, DataTable, Empty, IconButton, Modal, Notice, PageHeader, Tabs } from '@/components/ui';
import { SchemaForm } from '@/components/ui/form';
import { inr, num } from '@/lib/format';
import { categoryName, isLow, newest, supplierName } from './analytics';
import { Cell, Err, Filter, Labeled, Row, Thumb, Toggle, useConfirm } from './kit';
import { OFFER_DEFAULTS, OFFER_FIELDS, ProductEditor, offerShape } from './product-editor';

const offerSchema = z.object(offerShape);
const tierClash = (o: Offer, price: number) => { const t = Math.max(0, ...o.bulkTiers.map(x => x.price)); return price <= t ? `Price must stay above the highest bulk tier (${inr(t)}). Update bulk discounts first.` : null; };

function Inline({ o, name }: { o: Offer; name: string }) {
  const { run, toast } = useStore();
  const [price, setPrice] = useState(String(o.price));
  const [stock, setStock] = useState(String(o.stock));
  const [busy, setBusy] = useState(false);
  const p = round2(Number(price)), s = Number(stock);
  const badP = !(p > 0 && p <= 1e8), badS = stock.trim() === '' || !Number.isInteger(s) || s < 0 || s > 1e7;
  const dirty = p !== o.price || s !== o.stock || stock === '';
  const save = async () => {
    const clash = tierClash(o, p);
    if (clash) return toast(clash, 'error');
    setBusy(true); await run(api => api.update('offers', o.id, { price: p, stock: s }), 'Price and stock updated'); setBusy(false);
  };
  const cls = 'input !min-h-9 !w-28 shrink-0 !px-2 !py-1';
  return <form className="flex items-center gap-2" onSubmit={e => { e.preventDefault(); if (!badP && !badS && dirty) void save(); }}>
    <label className="flex items-center gap-1"><span className="text-mc-muted">₹</span><input aria-label={`Price for ${name}`} aria-invalid={badP} type="number" step="any" min="0" className={cls} value={price} onChange={e => setPrice(e.target.value)} /></label>
    <input aria-label={`Stock for ${name}`} aria-invalid={badS} type="number" step="1" min="0" className={cls} value={stock} onChange={e => setStock(e.target.value)} />
    {dirty && <Button type="submit" size="sm" variant="dark" disabled={badP || badS} loading={busy}>Save</Button>}
  </form>;
}

function AddOffer({ supplierId, onClose }: { supplierId: string; onClose: () => void }) {
  const { db, run, unitLabel } = useStore();
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<Product | null>(null);
  const taken = new Set(db.offers.filter(o => o.supplierId === supplierId).map(o => o.productId));
  const open = db.products.filter(p => p.active && !taken.has(p.id));
  const found = open.filter(p => `${p.name} ${p.brand} ${categoryName(db, p.categoryId)}`.toLowerCase().includes(q.toLowerCase()));
  const ref = pick && db.offers.filter(o => o.productId === pick.id).sort((a, b) => a.price - b.price)[0];
  return <Modal open onClose={onClose} wide title={`Add offer · ${supplierName(db, supplierId)}`}>
    {pick ? <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-mc-mist p-3"><Thumb src={pick.images[0]} main={pick.name} sub={`Per ${unitLabel(pick.unit)}${ref ? ` · lowest current offer ${inr(ref.price)}` : ''}`} /><Button size="sm" variant="outline" onClick={() => setPick(null)}>Change</Button></div>
      <SchemaForm schema={offerSchema} fields={OFFER_FIELDS} submit="Add offer" defaults={{ ...OFFER_DEFAULTS, ...(ref ? { minOrderQty: ref.minOrderQty, lowStockThreshold: ref.lowStockThreshold } : {}) }}
        onSubmit={async v => { const r = await run(api => api.create('offers', { ...v, productId: pick.id, supplierId, bulkTiers: [], active: true }), 'Offer added'); if (r.ok) onClose(); }} />
    </> : !open.length ? <Empty title="Every catalogue product is already listed" /> : <>
      <Labeled label="Find a catalogue product">{id => <input id={id} type="search" className="input" placeholder="Search by name, brand or category" value={q} onChange={e => setQ(e.target.value)} />}</Labeled>
      {found.length ? <ul className="mt-3 max-h-[50dvh] divide-y divide-black/[.06] overflow-y-auto">{found.slice(0, 50).map(p => <li key={p.id}><button type="button" onClick={() => setPick(p)} className="w-full rounded-lg p-2 text-left text-sm hover:bg-mc-mist"><Thumb src={p.images[0]} main={p.name} sub={`${p.brand} · ${categoryName(db, p.categoryId)}`} /></button></li>)}</ul>
        : <Empty title="No matching products" text="Try another search." />}
    </>}
  </Modal>;
}

function EditOffer({ o, onClose }: { o: Offer; onClose: () => void }) {
  const { run } = useStore();
  const schema = offerSchema.superRefine((v, c) => { const m = tierClash(o, v.price); if (m) c.addIssue({ code: 'custom', path: ['price'], message: m }); });
  return <Modal open onClose={onClose} wide title="Offer settings">
    <SchemaForm schema={schema} fields={OFFER_FIELDS} defaults={{ price: o.price, stock: o.stock, minOrderQty: o.minOrderQty, lowStockThreshold: o.lowStockThreshold }}
      onSubmit={async v => { const r = await run(api => api.update('offers', o.id, v), 'Offer updated'); if (r.ok) onClose(); }} />
  </Modal>;
}

function Tiers({ o, onClose }: { o: Offer; onClose: () => void }) {
  const { db, run, unitLabel } = useStore();
  const p = db.products.find(x => x.id === o.productId);
  const u = unitLabel(p?.unit ?? '');
  const [rows, setRows] = useState(() => [...o.bulkTiers].sort((a, b) => a.minQty - b.minQty).map(t => ({ q: String(t.minQty), p: String(t.price) })));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (i: number, k: 'q' | 'p', v: string) => { setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r))); setErr(''); };
  const add = () => {
    const last = rows[rows.length - 1];
    const q = last ? (Number(last.q) || o.minOrderQty) * 2 : Math.max(o.minOrderQty * 5, 10);
    setRows([...rows, { q: String(q), p: String(round2((last ? Number(last.p) || o.price : o.price) * 0.97)) }]);
  };
  const save = async () => {
    const tiers = rows.map(r => ({ minQty: Number(r.q), price: round2(Number(r.p)) })).sort((a, b) => a.minQty - b.minQty);
    const bad = tiers.findIndex((t, i) => !Number.isInteger(t.minQty) || t.minQty < 1 || t.minQty > 1e7 || !(t.price > 0) || t.price >= o.price || (i > 0 && (t.minQty === tiers[i - 1].minQty || t.price >= tiers[i - 1].price)));
    if (bad >= 0) {
      const t = tiers[bad], prev = tiers[bad - 1];
      return setErr(!Number.isInteger(t.minQty) || t.minQty < 1 || t.minQty > 1e7 ? 'Each minimum quantity must be a whole number of at least 1.'
        : !(t.price > 0) ? 'Each tier price must be greater than 0.' : t.price >= o.price ? `Tier prices must be below the base price of ${inr(o.price)}.`
        : t.minQty === prev.minQty ? 'Each tier needs a different minimum quantity.' : 'Larger quantities must have a lower price than smaller ones.');
    }
    setBusy(true);
    const r = await run(api => api.update('offers', o.id, { bulkTiers: tiers }), tiers.length ? 'Bulk discounts saved' : 'Bulk discounts removed');
    setBusy(false); if (r.ok) onClose();
  };
  return <Modal open onClose={onClose} title="Bulk discounts">
    <p className="mb-4 text-sm"><b>{p?.name}</b><span className="block text-mc-muted">Base price {inr(o.price)} per {u} · minimum order {num(o.minOrderQty)}</span></p>
    {!rows.length && <Notice tone="grey">No bulk tiers. Customers pay the base price for any quantity.</Notice>}
    <div className="space-y-3">{rows.map((r, i) => {
      const off = Number(r.p) > 0 && Number(r.p) < o.price ? ((1 - Number(r.p) / o.price) * 100).toFixed(1) : null;
      return <div key={i} className="flex items-end gap-2">
        <Labeled label={`Min. qty (${u})`} className="flex-1">{id => <input id={id} type="number" min="1" step="1" className="input" value={r.q} onChange={e => set(i, 'q', e.target.value)} />}</Labeled>
        <Labeled label="Unit price (₹)" className="flex-1">{id => <input id={id} type="number" min="0" step="any" className="input" value={r.p} onChange={e => set(i, 'p', e.target.value)} />}</Labeled>
        <span className="w-14 pb-3 text-xs font-semibold text-mc-success">{off && `−${off}%`}</span>
        <IconButton label="Remove tier" className="mb-0.5" onClick={() => { setRows(rows.filter((_, j) => j !== i)); setErr(''); }}><Trash2 size={16} /></IconButton>
      </div>;
    })}</div>
    <Err>{err}</Err>
    {rows.length < 10 && <Button size="sm" variant="outline" className="mt-3" onClick={add}><Plus size={14} />Add tier</Button>}
    <div className="mt-6 flex gap-3"><Button loading={busy} onClick={save}>Save tiers</Button><Button variant="outline" onClick={onClose}>Cancel</Button></div>
  </Modal>;
}

export function BulkDiscounts({ supplierId }: { supplierId: string }) {
  const { db, unitLabel } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const rows = db.offers.filter(o => o.supplierId === supplierId).map(o => ({ o, p: db.products.find(x => x.id === o.productId) }));
  const cur = rows.find(r => r.o.id === open)?.o;
  return <>
    <PageHeader title="Bulk discounts" sub="Offer lower unit prices when customers order larger quantities." />
    <DataTable rows={rows} rowKey={r => r.o.id} search={r => `${r.p?.name} ${r.p?.brand}`} empty="Add products to set up bulk discounts" cols={[
      { head: 'Product', cell: ({ p }) => <Thumb src={p?.images[0]} main={p?.name ?? 'Removed product'} sub={p?.brand} /> },
      { head: 'Base price', className: 'whitespace-nowrap', cell: ({ o, p }) => `${inr(o.price)} / ${unitLabel(p?.unit ?? '')}` },
      { head: 'Tiers', cell: ({ o }) => o.bulkTiers.length ? <Row>{[...o.bulkTiers].sort((a, b) => a.minQty - b.minQty).map(t => <Badge key={t.minQty} tone="green">{num(t.minQty)}+ · {inr(t.price)}</Badge>)}</Row> : <span className="text-mc-muted">None</span> },
      { head: '', cell: ({ o }) => <Button size="sm" variant="outline" onClick={() => setOpen(o.id)}>{o.bulkTiers.length ? 'Edit tiers' : 'Add tiers'}</Button> },
    ]} />
    {cur && <Tiers o={cur} onClose={() => setOpen(null)} />}
  </>;
}

type View = 'all' | 'low' | 'inactive';
type Dlg = { k: 'new' } | { k: 'offer' } | { k: 'product'; p: Product } | { k: 'edit' | 'tiers'; o: Offer } | null;

/** Supplier inventory when `supplierId` is set; otherwise all offers, with new offers for the owned supplier. */
export function InventoryManager({ supplierId }: { supplierId?: string }) {
  const { db, run, unitLabel } = useStore();
  const { ask, dialog } = useConfirm();
  const params = useSearchParams();
  const [view, setView] = useState<View>(params.get('filter') === 'low' ? 'low' : 'all');
  const [sup, setSup] = useState('');
  const [dlg, setDlg] = useState<Dlg>(null);
  const close = () => setDlg(null);
  const products = new Map(db.products.map(p => [p.id, p]));
  const sellers = new Map<string, Set<string>>();
  for (const o of db.offers) sellers.set(o.productId, (sellers.get(o.productId) ?? new Set()).add(o.supplierId));
  const owner = supplierId ? db.suppliers.find(s => s.id === supplierId) : db.suppliers.find(s => s.owned);
  const scope = supplierId || sup;
  const all = newest(db.offers).filter(o => !scope || o.supplierId === scope);
  const test = (o: Offer, v: View) => v === 'all' || (v === 'low' ? isLow(o) : !o.active);
  const name = (o: Offer) => products.get(o.productId)?.name ?? 'Removed product';
  const sole = (o: Offer) => (sellers.get(o.productId)?.size ?? 0) === 1;

  return <>
    <PageHeader title={supplierId ? 'Products & inventory' : 'Inventory'} sub={supplierId ? 'Update price and stock directly in the table.' : 'Stock and pricing across every supplier.'}
      action={owner && <>{supplierId && <Button variant="outline" onClick={() => setDlg({ k: 'offer' })}>Sell existing product</Button>}
        <Button onClick={() => setDlg({ k: supplierId ? 'new' : 'offer' })}><Plus size={16} />{supplierId ? 'Add new product' : `Add ${owner.name} offer`}</Button></>} />
    <Tabs value={view} onChange={setView} tabs={([['all', 'All'], ['low', 'Low stock'], ['inactive', 'Inactive']] as [View, string][]).map(([id, l]) => ({ id, label: `${l} (${all.filter(o => test(o, id)).length})` }))} />
    <DataTable key={view} rows={all.filter(o => test(o, view))} rowKey={o => o.id} empty={view === 'low' ? 'No low-stock items' : view === 'inactive' ? 'No inactive offers' : 'No products listed yet'}
      search={o => `${name(o)} ${products.get(o.productId)?.brand} ${supplierName(db, o.supplierId)}`}
      toolbar={!supplierId && <Filter label="Supplier" all="All suppliers" value={sup} onChange={setSup} options={db.suppliers.map(s => ({ value: s.id, label: s.name }))} />}
      cols={[
        { head: 'Product', cell: o => { const p = products.get(o.productId); return <Thumb src={p?.images[0]} main={name(o)} sub={p && `${p.brand} · per ${unitLabel(p.unit)}${p.active ? '' : ' · hidden by admin'}`} />; } },
        ...(supplierId ? [] : [{ head: 'Supplier', cell: (o: Offer) => supplierName(db, o.supplierId) }]),
        { head: 'Price  /  Stock', cell: o => <Inline key={`${o.price}-${o.stock}`} o={o} name={name(o)} /> },
        { head: 'Stock level', className: 'whitespace-nowrap', cell: o => <Cell main={o.stock <= 0 ? <Badge tone="red">Out of stock</Badge> : isLow(o) ? <Badge tone="amber">Low stock</Badge> : <Badge tone="green">In stock</Badge>} sub={`Min. ${num(o.minOrderQty)} · alert ${num(o.lowStockThreshold)}`} /> },
        { head: 'Active', cell: o => <Toggle checked={o.active} label={`${name(o)} active`} onChange={v => run(api => api.update('offers', o.id, { active: v }), v ? 'Offer activated' : 'Offer deactivated')} /> },
        { head: 'Actions', cell: o => { const p = products.get(o.productId); return <Row className="flex-nowrap gap-0">
          {supplierId && p && (sole(o) ? <IconButton label="Edit product details" onClick={() => setDlg({ k: 'product', p })}><Pencil size={16} /></IconButton>
            : <span title="Shared with other suppliers. Contact support to edit details."><IconButton label="Shared product: details locked" disabled><Pencil size={16} /></IconButton></span>)}
          <IconButton label="Offer settings" onClick={() => setDlg({ k: 'edit', o })}><Settings2 size={16} /></IconButton>
          {!supplierId && <Button size="sm" variant="ghost" onClick={() => setDlg({ k: 'tiers', o })}>Tiers ({o.bulkTiers.length})</Button>}
          <IconButton label="Delete offer" className="text-mc-danger" onClick={() => ask({ title: 'Delete this offer?', text: `${name(o)} will be removed from ${supplierId ? 'your listings' : `${supplierName(db, o.supplierId)}'s listings`}. Past orders are kept.${supplierId && sole(o) ? ' You will no longer be able to edit this product’s details.' : ''}`, confirm: 'Delete', run: () => run(api => api.remove('offers', o.id), 'Offer deleted') })}><Trash2 size={16} /></IconButton>
        </Row>; } },
      ]} />
    {supplierId && all.some(o => !sole(o)) && <p className="mt-3 text-xs text-mc-muted">Product details can be edited only when you are the sole seller. Contact support to change a shared product.</p>}
    {dlg?.k === 'new' && <ProductEditor offerFor={supplierId} onClose={close} />}
    {dlg?.k === 'product' && <ProductEditor product={dlg.p} onClose={close} />}
    {dlg?.k === 'offer' && owner && <AddOffer supplierId={owner.id} onClose={close} />}
    {dlg?.k === 'edit' && <EditOffer o={dlg.o} onClose={close} />}
    {dlg?.k === 'tiers' && <Tiers o={dlg.o} onClose={close} />}
    {dialog}
  </>;
}
