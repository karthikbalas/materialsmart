'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Bot, FolderPlus, Info, Maximize2, RotateCcw, Send, ShoppingCart, X } from 'lucide-react';
import { ASSISTANT_PROMPTS } from '@shared/assistant';
import { categoryHref, inStock } from '@shared/catalog';
import { DEFAULT_LOCATION } from '@shared/config';
import { unitPrice } from '@shared/pricing';
import type { AssistantReply, ProjectMaterial, Snapshot } from '@shared/types';
import { isDemo } from '@/lib/env';
import { useStore } from '@/state/store';
import { Badge, Button, IconButton, Img, Modal, Rating } from '@/components/ui';
import { cx, inr, num } from '@/lib/format';

export const resolve = (db: Snapshot, offerId?: string) => {
  const offer = offerId ? db.offers.find(o => o.id === offerId) : undefined;
  const product = offer && db.products.find(p => p.id === offer.productId);
  const supplier = offer && db.suppliers.find(s => s.id === offer.supplierId);
  return offer && product && supplier ? { offer, product, supplier } : null;
};

export function useSaveProject() {
  const { user, run, toast, setAiOpen } = useStore(); const router = useRouter();
  return async (p: { name: string; type: string; areaSqft: number; locationId: string; budget: 'value' | 'standard' | 'premium'; materials: Omit<ProjectMaterial, 'id' | 'purchased' | 'basis'>[] }) => {
    if (!user) { toast('Sign in to save this project.'); setAiOpen(false); router.push(`/login?next=${encodeURIComponent(location.pathname)}`); return; }
    const r = await run(api => api.create('projects', { ...p, userId: user.id, materials: p.materials.map((m, i) => ({ ...m, id: `m${i}`, purchased: false, basis: 'estimate' })) }), 'Project saved to your account');
    if (r.ok) { setAiOpen(false); router.push('/account/projects'); }
  };
}

function ReplyExtras({ r }: { r: AssistantReply }) {
  const { db, addToCart, addMany, unitLabel, setCompare, setAiOpen } = useStore();
  const router = useRouter(); const save = useSaveProject();
  const recs = r.recommendations.flatMap(x => { const d = resolve(db, x.offerId); return d ? [{ ...x, ...d }] : []; });
  const isPlan = r.checklist.length > 0;
  const [off, setOff] = useState<string[]>([]);
  const key = (x: { offerId: string; label: string }) => x.offerId + x.label;
  const chosen = recs.filter(x => !off.includes(key(x)) && inStock(x.offer));
  const cost = (xs: typeof recs) => xs.reduce((a, x) => a + unitPrice(x.offer, x.qty) * x.qty, 0);
  const cmp = (r.comparison ?? []).flatMap(c => { const d = resolve(db, c.offerId); return d ? [d] : []; });
  const missing = r.checklist.filter(c => !c.offerId);

  return <div className="mt-3 space-y-3">
    {r.categories.length > 0 && <div className="flex flex-wrap gap-1.5">{r.categories.map(id => { const c = db.categories.find(x => x.id === id); return c && <Link key={id} href={categoryHref(db, c)} className="rounded-full bg-mc-mist px-2.5 py-1 text-xs font-semibold hover:bg-mc-line">{c.name}</Link>; })}</div>}
    {recs.length > 0 && <div>
      <div className="mb-2 flex items-center justify-between gap-2"><p className="text-sm font-bold">{isPlan ? 'Preliminary checklist' : 'Recommended for you'}</p>{isPlan && <Badge tone="amber">Estimated quantities</Badge>}</div>
      <ul className="space-y-2">{recs.map(x => { const u = unitLabel(x.product.unit); const on = !off.includes(key(x)); return <li key={key(x)} className="rounded-xl border border-black/10 p-3">
        <div className="flex gap-3">{isPlan && <input type="checkbox" aria-label={`Include ${x.label}`} checked={on} onChange={() => setOff(on ? [...off, key(x)] : off.filter(k => k !== key(x)))} className="mt-1 h-4 w-4 shrink-0 accent-[#171717]" />}
          <Img src={x.product.images[0]} alt="" sizes="56px" className="h-14 w-14 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1">{isPlan && <p className="text-xs font-semibold text-mc-muted">{x.label} · ~{num(x.qty)} {u}</p>}
            <Link href={`/product/${x.product.slug}?offer=${x.offer.id}`} className="text-sm font-bold hover:underline">{x.product.name}</Link>
            <p className="text-xs"><b className="text-sm">{inr(unitPrice(x.offer, x.qty))}</b> / {u} <span className="text-mc-muted">· {x.supplier.name} · {num(x.offer.stock)} in stock</span></p></div></div>
        <p className="mt-2 text-xs leading-5 text-neutral-700"><b>Why: </b>{x.reason}</p>
        <div className="mt-2 flex items-center justify-between gap-2"><span className="text-xs text-mc-muted">{num(x.qty)} {u} ≈ <b className="text-mc-ink">{inr(Math.round(unitPrice(x.offer, x.qty) * x.qty))}</b></span><Button size="sm" variant="outline" disabled={!inStock(x.offer)} onClick={() => addToCart(x.offer.id, x.qty)}><ShoppingCart size={13} />Add to cart</Button></div>
      </li>; })}</ul>
      {missing.map(m => <p key={m.name} className="mt-2 text-xs text-mc-muted">{m.name} (~{num(m.qty)} {unitLabel(m.unit)}): {m.note} <Link href="/quote" className="font-semibold underline">Request quote</Link></p>)}
      {isPlan && <div className="mt-3 rounded-xl bg-mc-mist p-3"><p className="mb-2 flex justify-between text-sm"><span>Estimated material cost</span><b>{inr(Math.round(cost(chosen)))}</b></p><p className="mb-3 text-xs text-mc-muted">Excludes GST, delivery, labour and items not listed. Nothing is purchased until you check out.</p>
        <div className="flex flex-wrap gap-2"><Button size="sm" disabled={!chosen.length} onClick={() => addMany(chosen.map(x => ({ offerId: x.offer.id, qty: Math.min(x.qty, x.offer.stock) })))}><ShoppingCart size={14} />Add {chosen.length} selected to cart</Button>
          <Button size="sm" variant="outline" onClick={() => save({ name: `${num(r.state.areaSqft ?? 0)} sq.ft ${r.state.projectType ?? 'project'}`, type: r.state.projectType ?? 'house', areaSqft: r.state.areaSqft ?? 0, locationId: r.state.locationId ?? DEFAULT_LOCATION, budget: r.state.budget ?? 'standard', materials: r.checklist.map(({ name, qty, unit, offerId }) => ({ name, qty, unit, offerId })) })}><FolderPlus size={14} />Save as project</Button></div></div>}
    </div>}
    {cmp.length > 1 && <div><div className="mb-2 flex items-center justify-between"><p className="text-sm font-bold">Brand comparison</p><button className="text-xs font-semibold underline" onClick={() => { setCompare(cmp.slice(0, 4).map(c => c.product.id)); setAiOpen(false); router.push('/compare'); }}>Full comparison</button></div>
      <div className="overflow-x-auto rounded-xl border border-black/10"><table className="table"><thead><tr><th>Product</th><th>Grade</th><th>Price</th><th>Rating</th><th>Supplier</th></tr></thead><tbody>{cmp.map(c => <tr key={c.offer.id}><td className="min-w-36 font-semibold">{c.product.name}</td><td>{c.product.grade}</td><td className="whitespace-nowrap">{inr(c.offer.price)}/{unitLabel(c.product.unit)}</td><td><Rating value={c.product.rating} /></td><td>{c.supplier.name}</td></tr>)}</tbody></table></div></div>}
    {r.disclaimers.map(d => <p key={d} className="flex gap-2 text-xs leading-5 text-mc-muted"><Info size={14} className="mt-0.5 shrink-0" />{d}</p>)}
  </div>;
}

export function ChatPanel({ full }: { full?: boolean }) {
  const { chat, chatBusy, ask, resetChat, setAiOpen } = useStore();
  const [v, setV] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = end.current; if (!el || !chat.messages.length) return;
    const msg = el.querySelector<HTMLElement>(`[data-msg="${chat.messages.length - 1}"]`);
    // For long replies, show the beginning of the answer.
    const top = msg && !chatBusy ? Math.min(el.scrollHeight, msg.offsetTop - 70) : el.scrollHeight;
    el.scrollTo({ top, behavior: 'smooth' });
  }, [chat.messages.length, chatBusy]);
  const last = chat.messages[chat.messages.length - 1];
  const sugg = !chat.messages.length ? ASSISTANT_PROMPTS : last?.reply?.suggestions ?? [];
  const engine = [...chat.messages].reverse().find(m => m.reply)?.reply?.engine;
  return <div className="flex h-full min-h-0 flex-col">
    <div className="flex items-center gap-3 bg-mc-ink px-4 py-3 text-white"><span className="rounded-full bg-mc-yellow p-2 text-mc-ink"><Bot size={20} /></span>
      <div className="min-w-0 flex-1"><p className="font-bold">MaterialsCart Assistant</p><p className="truncate text-xs text-neutral-300">{engine === 'openai' ? 'AI-powered' : 'Guided assistant'} · {isDemo ? 'uses demo catalogue data' : 'uses live catalogue data'}</p></div>
      {chat.messages.length > 0 && <IconButton label="Start a new chat" onClick={resetChat} className="hover:!bg-white/10"><RotateCcw size={17} /></IconButton>}
      {!full && <><Link href="/assistant" onClick={() => setAiOpen(false)} aria-label="Open full page" className="hidden rounded-full p-2 hover:bg-white/10 sm:block"><Maximize2 size={17} /></Link><IconButton label="Close assistant" onClick={() => setAiOpen(false)} className="hover:!bg-white/10"><X size={20} /></IconButton></>}
    </div>
    <div ref={end} className="relative flex-1 space-y-4 overflow-y-auto bg-mc-mist p-4" aria-live="polite" onClick={e => { if (!full && (e.target as HTMLElement).closest('a')) setAiOpen(false); }}>
      <div className="max-w-[90%] rounded-2xl rounded-tl-sm bg-white px-4 py-3 text-sm leading-6 shadow-sm">Vanakkam! Tell me what you&apos;re building or which material you need. I&apos;ll suggest products from our catalogue and explain each pick.</div>
      {chat.messages.map((m, i) => m.role === 'user'
        ? <div key={i} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-tr-sm bg-mc-ink px-4 py-2.5 text-sm leading-6 text-white">{m.text}</div>
        : <div key={i} data-msg={i} className={cx('rise rounded-2xl rounded-tl-sm bg-white px-4 py-3 text-sm leading-6 shadow-sm', !m.reply?.recommendations.length && 'w-fit max-w-[90%]')}><p>{m.text}</p>{m.reply && <ReplyExtras r={m.reply} />}</div>)}
      {chatBusy && <div role="status" aria-label="Assistant is typing" className="flex w-fit gap-1 rounded-2xl bg-white px-4 py-4">{[0, 150, 300].map(d => <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-mc-steel" style={{ animationDelay: `${d}ms` }} />)}</div>}
      {!chatBusy && sugg.length > 0 && <div className="flex flex-wrap gap-2">{sugg.map(s => <button key={s} onClick={() => ask(s)} className="rounded-full border border-mc-line bg-white px-3.5 py-2 text-left text-xs font-semibold hover:border-mc-yellow hover:bg-mc-yellowSoft">{s}</button>)}</div>}
    </div>
    <form onSubmit={e => { e.preventDefault(); void ask(v); setV(''); }} className="flex gap-2 border-t border-black/[.07] bg-white p-3">
      <input value={v} onChange={e => setV(e.target.value)} maxLength={1000} aria-label="Message" placeholder="Describe your construction requirement…" className="input !rounded-full !px-4" />
      <button aria-label="Send" disabled={!v.trim() || chatBusy} className="yellow-button flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-50"><Send size={17} /></button>
    </form>
    <p className="bg-white px-4 pb-3 text-center text-[11px] text-mc-muted">Suggestions are indicative. Confirm structural specifications with a qualified engineer.</p>
  </div>;
}

export function ChatModal() {
  const { aiOpen, setAiOpen } = useStore();
  return <Modal open={aiOpen} onClose={() => setAiOpen(false)} title="MaterialsCart Assistant" wide bare><div className="h-[min(760px,90dvh)]"><ChatPanel /></div></Modal>;
}
