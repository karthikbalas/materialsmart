'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Download, FolderPlus, ShoppingCart } from 'lucide-react';
import { LOCATIONS } from '@shared/config';
import { ENGINEER_NOTE, ESTIMATE_NOTE, STAGES, estimateBathroom, estimateHouse, optionsFor, recommend, type Stage } from '@shared/estimate';
import { unitPrice } from '@shared/pricing';
import type { Budget } from '@shared/types';
import { useStore } from '@/state/store';
import { Badge, Button, ButtonLink, Card, Notice, Page, PageHeader } from '@/components/ui';
import { downloadCsv, inr, num } from '@/lib/format';
import { useSaveProject } from './chat';

const L = ({ t, children }: { t: string; children: React.ReactNode }) => <label className="block"><span className="mb-1.5 block text-sm font-medium">{t}</span>{children}</label>;

export function Planner() {
  const { db, locationId, unitLabel, addMany } = useStore(); const save = useSaveProject();
  const [type, setType] = useState<'house' | 'bathroom'>('house');
  const [area, setArea] = useState('1200'); const [floors, setFloors] = useState(1);
  const [stage, setStage] = useState<Stage>('all'); const [budget, setBudget] = useState<Budget>('standard');
  const [loc, setLoc] = useState<string | null>(null); const [pick, setPick] = useState<Record<string, string>>({});
  const where = loc ?? locationId; const a = Number(area);
  const [lo, hi] = type === 'house' ? [200, 50000] : [15, 400];
  const valid = a >= lo && a <= hi;

  const rows = useMemo(() => !valid ? [] : (type === 'house' ? estimateHouse(a, floors, stage) : estimateBathroom(a)).map(l => {
    const opts = optionsFor(db, l.key, where); const r = recommend(db, l.key, budget, where, l.qty);
    const sel = opts.find(o => o.offer.id === pick[l.key]) ?? r?.listing;
    const qty = sel ? Math.max(l.qty, sel.offer.minOrderQty) : l.qty;
    return { ...l, opts, sel, buy: qty, cost: sel ? unitPrice(sel.offer, qty) * qty : 0 };
  }), [valid, type, a, floors, stage, budget, where, pick, db]);
  const total = rows.reduce((s, r) => s + r.cost, 0);
  const buyable = rows.filter(r => r.sel);

  return <Page>
    <PageHeader title="Plan your construction project" sub="Get a preliminary material list and cost estimate using catalogue prices." />
    <div className="grid items-start gap-6 lg:grid-cols-[300px_1fr]">
      <Card className="space-y-4 p-5 lg:sticky lg:top-36">
        <L t="Project type"><select className="input" value={type} onChange={e => { const t = e.target.value as typeof type; setType(t); setArea(t === 'house' ? '1200' : '50'); setPick({}); }}><option value="house">New house construction</option><option value="bathroom">Bathroom renovation</option></select></L>
        <L t={type === 'house' ? 'Total built-up area (sq.ft)' : 'Bathroom floor area (sq.ft)'}><input type="number" className="input" value={area} min={lo} max={hi} aria-invalid={!valid} onChange={e => setArea(e.target.value)} />{!valid && <span role="alert" className="mt-1 block text-xs text-mc-danger">Enter an area between {num(lo)} and {num(hi)} sq.ft.</span>}</L>
        {type === 'house' && <><L t="Floors"><select className="input" value={floors} onChange={e => setFloors(Number(e.target.value))}>{[1, 2, 3, 4].map(f => <option key={f} value={f}>{f === 1 ? 'Ground only' : `G+${f - 1}`}</option>)}</select></L>
          <L t="Stage"><select className="input" value={stage} onChange={e => setStage(e.target.value as Stage)}>{STAGES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></L></>}
        <L t="Budget"><select className="input" value={budget} onChange={e => { setBudget(e.target.value as Budget); setPick({}); }}><option value="value">Value</option><option value="standard">Standard</option><option value="premium">Premium</option></select></L>
        <L t="Site location"><select className="input" value={where} onChange={e => setLoc(e.target.value)}>{LOCATIONS.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></L>
      </Card>
      <div className="min-w-0 space-y-4">
        <Notice>{ESTIMATE_NOTE} {type === 'house' && ENGINEER_NOTE}</Notice>
        {valid && <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[.06] p-5"><div><p className="text-sm text-mc-muted">Estimated material cost <Badge tone="amber">Estimate</Badge></p><p className="text-3xl font-extrabold tracking-tight">{inr(Math.round(total))}</p><p className="text-xs text-mc-muted">{inr(Math.round(total / a))} per sq.ft · excludes GST, delivery, labour, doors and windows</p></div>
            <div className="flex flex-wrap gap-2"><Button disabled={!buyable.length} onClick={() => addMany(buyable.map(r => ({ offerId: r.sel!.offer.id, qty: Math.min(r.buy, r.sel!.offer.stock) })))}><ShoppingCart size={16} />Add all to cart</Button>
              <Button variant="outline" onClick={() => save({ name: `${num(a)} sq.ft ${type === 'house' ? 'house' : 'bathroom'}`, type: type === 'house' ? 'house' : 'bathroom renovation', areaSqft: a, locationId: where, budget, materials: rows.map(r => ({ name: r.name, qty: r.qty, unit: r.unit, offerId: r.sel?.offer.id })) })}><FolderPlus size={16} />Save</Button>
              <Button variant="outline" onClick={() => downloadCsv('material-estimate.csv', [['Material', 'Estimated qty', 'Unit', 'Product', 'Supplier', 'Estimated cost'], ...rows.map(r => [r.name, r.qty, unitLabel(r.unit), r.sel?.product.name ?? '', r.sel?.supplier.name ?? '', Math.round(r.cost)])])}><Download size={16} />CSV</Button></div></div>
          <div className="overflow-x-auto"><table className="table"><thead><tr><th>Material</th><th>Est. quantity</th><th>Product & supplier</th><th className="text-right">Est. cost</th></tr></thead><tbody>{rows.map(r => <tr key={r.key}>
            <td className="min-w-40 font-semibold">{r.name}{r.note && <span className="block text-xs font-normal text-mc-muted">{r.note}</span>}</td><td className="whitespace-nowrap">~{num(r.qty)} {unitLabel(r.unit)}</td>
            <td className="min-w-64">{r.sel ? <><select aria-label={`Product for ${r.name}`} className="input !min-h-9 !py-1 !text-[13px]" value={r.sel.offer.id} onChange={e => setPick({ ...pick, [r.key]: e.target.value })}>{r.opts.map(o => <option key={o.offer.id} value={o.offer.id}>{o.product.name} – {inr(o.offer.price)}</option>)}</select><span className="mt-1 block text-xs text-mc-muted">{r.sel.supplier.name}{r.sel.offer.stock < r.buy && <span className="text-mc-danger"> · only {num(r.sel.offer.stock)} in stock</span>}</span></> : <Link href="/quote" className="underline">Unavailable here · request quote</Link>}</td>
            <td className="whitespace-nowrap text-right font-semibold">{r.sel ? inr(Math.round(r.cost)) : '—'}</td></tr>)}</tbody></table></div>
        </Card>}
        <p className="text-sm text-mc-muted">Have a bill of quantities from your engineer? <ButtonLink href="/quote" variant="ghost" size="sm" className="underline">Request a bulk quote</ButtonLink></p>
      </div>
    </div>
  </Page>;
}
