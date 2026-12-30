'use client';
import { usePathname } from 'next/navigation';
import { CheckCircle2, FlaskConical, Sparkles, XCircle } from 'lucide-react';
import { isDemo } from '@/lib/env';
import { resetDemo } from '@/services';
import { useStore } from '@/state/store';
import { CartDrawer } from '@/components/cart/cart';
import { ChatModal } from '@/components/assistant/chat';
import { CompareTray } from '@/components/catalog/compare';

export function Toaster() {
  const { toasts } = useStore();
  return <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-4 z-[100] flex flex-col items-center gap-2 px-4">{toasts.map((t, i) => <div key={t.id} role="status" popover="manual" style={{ top: 16 + i * 56 }} ref={el => { if (el && !el.matches(':popover-open')) el.showPopover?.(); }} className="rise pointer-events-none fixed inset-x-0 bottom-auto mx-auto my-0 flex w-fit max-w-md items-center gap-2 overflow-visible rounded-xl border-0 bg-mc-ink px-4 py-3 text-sm font-medium text-white shadow-xl">{t.tone === 'ok' ? <CheckCircle2 size={17} className="shrink-0 text-mc-yellow" /> : <XCircle size={17} className="shrink-0 text-red-400" />}{t.text}</div>)}</div>;
}

export function DemoBanner() {
  if (!isDemo) return null;
  return <div className="border-b border-amber-200 bg-mc-yellowSoft text-xs text-amber-950"><div className="container-wide flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 py-1.5 text-center"><span className="flex items-center gap-1.5"><FlaskConical size={13} className="shrink-0" /><span><b>Demo store</b> with sample data.<span className="hidden sm:inline"> Products, prices, stock and orders are illustrative.</span> No real payments.</span></span><button className="font-semibold underline" onClick={() => { resetDemo(); ['mc.cart', 'mc.compare', 'mc.pro.compare', 'mc.chat'].forEach(k => localStorage.removeItem(k)); location.reload(); }}>Reset demo</button></div></div>;
}

export function ShopChrome() {
  const { openAi, compare } = useStore(); const path = usePathname();
  return <><CartDrawer /><ChatModal /><CompareTray />
    {path !== '/assistant' && path !== '/checkout' && <button onClick={() => openAi()} aria-label="Open AI assistant" className={`fixed right-5 z-20 hidden items-center gap-2 rounded-full bg-mc-ink py-3 pl-4 pr-5 text-sm font-semibold text-white shadow-2xl transition hover:-translate-y-0.5 md:flex ${compare.length ? 'bottom-24 xl:bottom-5' : 'bottom-5'}`}><Sparkles size={18} className="text-mc-yellow" />Ask AI</button>}</>;
}
