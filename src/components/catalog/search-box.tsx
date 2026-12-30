'use client';
import { useId, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LayoutGrid, Search, Sparkles } from 'lucide-react';
import { categoryHref, suggest } from '@shared/catalog';
import { useStore } from '@/state/store';
import { Img } from '@/components/ui';
import { cx } from '@/lib/format';

const POPULAR = ['Cement under 420', 'TMT steel 12 mm', 'M-sand', 'Waterproofing', 'Vitrified tiles'];

export function SearchBox() {
  const { db, openAi } = useStore();
  const router = useRouter();
  const id = useId();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(-1);

  const items = useMemo(() => {
    type It = { key: string; label: string; sub?: string; img?: string; kind: 'cat' | 'prod' | 'term' | 'ai'; href?: string };
    if (q.trim().length < 2) return POPULAR.map<It>(t => ({ key: t, label: t, kind: 'term', href: `/products?q=${encodeURIComponent(t)}` }));
    const s = suggest(db, q);
    return [
      ...s.categories.map<It>(c => ({ key: c.id, label: c.name, sub: 'Category', kind: 'cat', href: categoryHref(db, c) })),
      ...s.products.map<It>(p => ({ key: p.id, label: p.name, sub: `${p.brand} · ${p.grade}`, img: p.images[0], kind: 'prod', href: `/product/${p.slug}` })),
      { key: 'ai', label: `Ask AI: “${q.trim()}”`, kind: 'ai' } as It,
    ];
  }, [db, q]);

  const go = (i: number) => {
    const it = items[i]; setOpen(false); setIdx(-1);
    if (it?.kind === 'ai') openAi(q); else if (it?.href) router.push(it.href);
    (document.activeElement as HTMLElement | null)?.blur();
  };
  return <form role="search" className="relative w-full" onSubmit={e => { e.preventDefault(); if (idx >= 0) return go(idx); setOpen(false); (document.activeElement as HTMLElement | null)?.blur(); router.push(q.trim() ? `/products?q=${encodeURIComponent(q.trim())}` : '/products'); }}>
    <div className="flex h-11 overflow-hidden rounded-full border border-mc-line bg-white focus-within:border-mc-yellow focus-within:ring-2 focus-within:ring-mc-yellow/30">
      <Search size={18} className="ml-4 self-center text-mc-steel" aria-hidden />
      <input role="combobox" aria-expanded={open} aria-controls={id} aria-autocomplete="list" aria-activedescendant={idx >= 0 ? `${id}-${idx}` : undefined} aria-label="Search materials" autoComplete="off"
        value={q} onChange={e => { setQ(e.target.value); setOpen(true); setIdx(-1); }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setIdx(i => Math.min(items.length - 1, i + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx(i => Math.max(-1, i - 1)); } else if (e.key === 'Escape') setOpen(false); }}
        placeholder="Search cement, steel, tiles…" className="min-w-0 flex-1 bg-transparent px-3 text-sm shadow-none outline-none focus-visible:shadow-none" />
      <button className="bg-mc-yellow px-4 text-sm font-bold hover:bg-[#F29F00] sm:px-6">Search</button>
    </div>
    {open && <ul id={id} role="listbox" className="rise absolute inset-x-0 top-full z-40 mt-2 max-h-[60vh] overflow-y-auto rounded-2xl border border-black/10 bg-white p-2 shadow-lift">
      {q.trim().length < 2 && <li role="presentation" className="px-3 py-1.5 text-xs font-semibold text-mc-muted">Popular searches</li>}
      {items.map((it, i) => <li key={it.key} id={`${id}-${i}`} role="option" aria-selected={i === idx} onMouseDown={e => e.preventDefault()} onClick={() => go(i)} className={cx('flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm hover:bg-mc-mist', i === idx && 'bg-mc-mist')}>
        {it.img ? <Img src={it.img} alt="" sizes="40px" className="h-9 w-9 shrink-0 rounded-lg" /> : it.kind === 'cat' ? <LayoutGrid size={16} /> : it.kind === 'ai' ? <Sparkles size={16} className="text-mc-amberText" /> : <Search size={15} className="text-mc-steel" />}
        <span className="min-w-0"><span className="block truncate font-medium">{it.label}</span>{it.sub && <span className="block truncate text-xs text-mc-muted">{it.sub}</span>}</span>
      </li>)}
    </ul>}
  </form>;
}
