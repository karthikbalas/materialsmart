'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, BadgeCheck, Calculator, Check, ClipboardList, Handshake, HardHat, Headphones, LayoutGrid, ShieldCheck, Sparkles, Truck, Warehouse } from 'lucide-react';
import { ASSISTANT_PROMPTS } from '@shared/assistant';
import { categoryHref, toListing, type Listing } from '@shared/catalog';
import { useStore } from '@/state/store';
import { ButtonLink, Empty, Img } from '@/components/ui';
import { ProductGrid } from '@/components/catalog/product-card';

function AiPrompt({ placeholder, cta, label }: { placeholder: string; cta?: string; label: string }) {
  const { openAi } = useStore();
  const [v, setV] = useState('');
  return <form onSubmit={e => { e.preventDefault(); openAi(v); setV(''); }} className="flex items-center gap-1 rounded-full border border-mc-line bg-white p-1.5 shadow-soft focus-within:border-mc-yellow focus-within:ring-2 focus-within:ring-mc-yellow/30">
    <Sparkles size={18} className="ml-3 shrink-0 text-mc-amberText" aria-hidden />
    <input value={v} onChange={e => setV(e.target.value)} aria-label={label} placeholder={placeholder} maxLength={500} className="min-w-0 flex-1 bg-transparent px-2 py-2 text-sm outline-none focus-visible:shadow-none" />
    <button aria-label={cta ?? 'Ask AI assistant'} className={`yellow-button flex h-10 shrink-0 items-center justify-center gap-2 rounded-full text-sm font-bold ${cta ? 'px-4 sm:px-6' : 'w-10'}`}>{cta}<ArrowRight size={18} /></button>
  </form>;
}
function Chips({ items }: { items: [string, string][] }) {
  const { openAi } = useStore();
  return <div className="mt-3 flex flex-wrap gap-2">{items.map(([l, p]) => <button key={l} onClick={() => openAi(p)} className="rounded-full border border-black/10 bg-white/90 px-3 py-1.5 text-xs font-medium transition-colors hover:border-mc-ink">{l}</button>)}</div>;
}
const Heading = ({ eyebrow, title, href, cta }: { eyebrow: string; title: string; href?: string; cta?: string }) =>
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-[.14em] text-mc-muted"><span className="h-0.5 w-6 bg-mc-yellow" />{eyebrow}</p><h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h2></div>{href && <Link href={href} className="flex items-center gap-1.5 text-sm font-semibold hover:underline">{cta}<ArrowRight size={16} /></Link>}</div>;

const WHY = [
  { icon: BadgeCheck, title: 'Best prices', sub: 'Compare offers from multiple suppliers' },
  { icon: ShieldCheck, title: 'Assured quality', sub: 'Graded materials with certifications' },
  { icon: Truck, title: 'Fast delivery', sub: 'Scheduled drops straight to your site' },
  { icon: Handshake, title: 'Trusted suppliers', sub: 'Every seller is business-verified' },
  { icon: Headphones, title: 'Dedicated support', sub: 'Help from estimate to delivery' },
];
const PROMOS = [
  { icon: Warehouse, title: 'Bulk orders', text: 'Tiered pricing and scheduled dispatch for large sites.', href: '/bulk-orders', cta: 'See bulk deals' },
  { icon: ClipboardList, title: 'Request a quote', text: 'Share your list and get offers from verified suppliers.', href: '/quote', cta: 'Get quotes' },
  { icon: Calculator, title: 'Plan your project', text: 'Estimate quantities and cost before you break ground.', href: '/planner', cta: 'Open planner' },
  { icon: LayoutGrid, title: 'Explore all products', text: 'From foundation to finishing, all in one catalogue.', href: '/products', cta: 'Browse catalogue' },
];

export default function Homepage() {
  const { db, locationId } = useStore();
  const cats = db.categories.filter(c => !c.parentId && c.active).sort((a, b) => a.order - b.order).slice(0, 10);
  const trending = db.products.filter(p => p.active && p.trending).map(p => toListing(db, p, locationId)).filter((l): l is Listing => !!l).slice(0, 10);

  return <div className="bg-white">
    <section className="relative overflow-hidden">
      <div className="absolute inset-0 md:left-[30%]"><Image src="/images/hero.jpg" alt="Construction site with reinforcement steel and workers" fill priority sizes="(max-width:768px) 100vw, 70vw" className="object-cover" /></div>
      <div className="hero-fade absolute inset-0" />
      <div className="container-wide relative flex min-h-[480px] items-center py-12 lg:min-h-[520px]">
        <div className="max-w-[600px]">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-black/10 bg-white px-3 py-1 text-xs font-semibold"><span className="h-2 w-2 rounded-full bg-mc-yellow" />Now delivering across Coimbatore</p>
          <h1 className="text-[36px] font-extrabold leading-[1.08] tracking-tight sm:text-[52px]">Your Complete <span className="bg-[linear-gradient(transparent_68%,#FDA900_68%)]">Construction</span> Materials Marketplace</h1>
          <p className="mt-4 text-base font-medium text-neutral-700 sm:text-lg">Explore. Compare. Buy – all in one place.</p>
          <div className="mt-6 max-w-[520px]"><AiPrompt label="AI-powered search" placeholder="Ask AI what you need…" />
            <Chips items={[['1,500 sq.ft house', ASSISTANT_PROMPTS[0]], ['Best TMT steel', ASSISTANT_PROMPTS[2]], ['Affordable M-sand', ASSISTANT_PROMPTS[3]], ['Cement under ₹420', 'cement under 420']]} /></div>
          <div className="mt-7 flex flex-wrap gap-3"><ButtonLink href="/products" size="lg">Start Shopping<ArrowRight size={18} /></ButtonLink><ButtonLink href="/quote" size="lg" variant="outline">Request a Quote</ButtonLink></div>
        </div>
        <div className="absolute bottom-8 right-0 hidden gap-3 xl:flex">{[['cement', 'Cement', 'cement'], ['rebar', 'TMT Steel', 'tmt-steel'], ['blocks', 'Blocks', 'bricks-blocks']].map(([i, l, c]) =>
          <Link key={i} href={`/products?category=${c}`} className="lift flex items-center gap-2.5 rounded-2xl bg-white/95 p-2 pr-4 text-sm font-bold shadow-lift backdrop-blur"><Img src={`/images/${i}.jpg`} alt={l} sizes="64px" className="h-14 w-14 rounded-xl" />{l}</Link>)}</div>
      </div>
    </section>

    <section className="container-wide py-12">
      <Heading eyebrow="Everything for your site" title="Shop by Category" href="/categories" cta="All categories" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5 lg:gap-4">{cats.map(c =>
        <Link key={c.id} href={categoryHref(db, c)} className="lift group overflow-hidden rounded-2xl border border-black/[.07] bg-white">
          <Img src={c.image} alt="" sizes="(max-width:640px) 50vw, 260px" className="aspect-[16/10] [&_img]:transition-transform [&_img]:duration-500 group-hover:[&_img]:scale-105" />
          <span className="flex items-center justify-between gap-2 px-3.5 py-3 text-sm font-bold">{c.name}<ArrowRight size={15} className="shrink-0 text-mc-steel transition-transform group-hover:translate-x-1 group-hover:text-mc-ink" /></span>
        </Link>)}</div>
    </section>

    <section className="container-wide pb-12">
      <div className="grid items-center gap-6 overflow-hidden rounded-3xl border border-black/[.07] bg-mc-mist p-6 sm:p-10 md:grid-cols-[220px_1fr] lg:grid-cols-[260px_1fr_240px] lg:gap-10">
        <Image src="/images/assistant.svg" alt="Illustration of the MaterialsCart assistant wearing a hard hat" width={260} height={228} unoptimized className="mx-auto w-40 md:w-full" />
        <div className="min-w-0">
          <p className="mb-2 flex items-center gap-2 text-sm font-bold text-mc-amberText"><Sparkles size={16} />MaterialsCart AI Assistant</p>
          <h2 className="mb-5 text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">Tell us what you&apos;re building. We&apos;ll help you find the right materials.</h2>
          <AiPrompt label="Describe your project" placeholder="e.g. Materials for a 2BHK house" cta="Chat Now" />
          <Chips items={[['Build a 1,500 sq.ft house', ASSISTANT_PROMPTS[0]], ['UltraTech vs Dalmia', ASSISTANT_PROMPTS[1]], ['Bathroom renovation', ASSISTANT_PROMPTS[4]], ['2BHK material list', ASSISTANT_PROMPTS[5]]]} />
        </div>
        <ul className="hidden space-y-4 border-l border-mc-line pl-8 text-sm font-semibold lg:block">{['Estimate quantities', 'Compare brands & prices', 'Get a ready checklist', 'Add picks to your cart'].map(t => <li key={t} className="flex items-center gap-2.5"><span className="rounded-full bg-mc-yellow p-1"><Check size={12} strokeWidth={3} /></span>{t}</li>)}</ul>
      </div>
    </section>

    <section className="bg-mc-mist py-12"><div className="container-wide">
      <Heading eyebrow="Popular choices" title="Trending Products" href="/products" cta="View all products" />
      {trending.length ? <ProductGrid items={trending} /> : <Empty title="No trending products right now" action={<ButtonLink href="/products">Browse catalogue</ButtonLink>} />}
    </div></section>

    <section className="container-wide pt-12">
      <div className="grid overflow-hidden rounded-3xl bg-mc-ink text-white md:grid-cols-[1.1fr_1fr]">
        <div className="p-7 sm:p-10">
          <p className="flex items-center gap-2 text-sm font-bold text-mc-yellow"><HardHat size={17} aria-hidden />Find Professionals</p>
          <h2 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">Need someone to build it?</h2>
          <p className="mt-2 max-w-md text-sm leading-6 text-neutral-300">See contractors’ finished projects, read reviews from verified customers and request quotations.</p>
          <div className="mt-5 flex flex-wrap gap-2">{[['residential', 'Residential'], ['commercial', 'Commercial'], ['renovation', 'Renovation'], ['interior', 'Interior']].map(([id, l]) => <Link key={id} href={`/professionals?cat=${id}`} className="rounded-full border border-white/30 px-3.5 py-1.5 text-sm font-medium hover:border-white">{l}</Link>)}</div>
          <ButtonLink href="/professionals" size="lg" className="mt-6">Find a contractor<ArrowRight size={18} /></ButtonLink>
        </div>
        <Img src="/images/pros/villa-1.jpg" alt="Finished modern house" sizes="(max-width:768px) 100vw, 50vw" className="min-h-56" />
      </div>
    </section>

    <section className="container-wide py-12">
      <Heading eyebrow="Built on trust" title="Why Choose MaterialsCart?" />
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-5">{WHY.map(w => <div key={w.title} className="flex items-start gap-4 lg:flex-col lg:gap-3"><span className="rounded-2xl bg-mc-yellowSoft p-3 text-mc-ink"><w.icon size={24} strokeWidth={1.8} /></span><div><h3 className="font-bold">{w.title}</h3><p className="mt-1 text-sm text-mc-muted">{w.sub}</p></div></div>)}</div>
    </section>

    <section className="container-wide pb-4">
      <div className="grid gap-4 lg:grid-cols-[1.1fr_2fr]">
        <div className="relative flex min-h-[280px] flex-col justify-end overflow-hidden rounded-3xl bg-mc-ink p-7 text-white">
          <Image src="/images/promo.jpg" alt="" fill sizes="(max-width:1024px) 100vw, 40vw" className="object-cover opacity-50" /><div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
          <div className="relative"><h2 className="text-3xl font-extrabold tracking-tight">Complete your project with <span className="text-mc-yellow">MaterialsCart</span></h2><p className="mb-5 mt-2 text-sm text-neutral-200">From foundation to finishing, we have you covered.</p><ButtonLink href="/register?as=contractor">Join as a contractor<ArrowRight size={16} /></ButtonLink></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">{PROMOS.map(p => <Link key={p.href} href={p.href} className="lift group flex flex-col rounded-3xl border border-black/[.07] bg-mc-mist p-6"><p.icon size={26} strokeWidth={1.8} /><h3 className="mt-4 text-lg font-bold">{p.title}</h3><p className="mb-4 mt-1 text-sm text-mc-muted">{p.text}</p><span className="mt-auto flex items-center gap-1.5 text-sm font-bold">{p.cta}<ArrowRight size={16} className="transition-transform group-hover:translate-x-1" /></span></Link>)}</div>
      </div>
    </section>
  </div>;
}
