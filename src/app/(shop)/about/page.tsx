import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';

export const metadata: Metadata = { title: 'About us', description: 'MaterialsCart is a construction materials marketplace starting in Coimbatore, Tamil Nadu.' };

export default function AboutPage() {
  return <div className="container-wide py-10">
    <div className="grid items-center gap-10 lg:grid-cols-2"><div><h1 className="text-4xl font-extrabold tracking-tight">Building should be simpler to buy for</h1>
      <p className="mt-5 text-lg leading-8 text-neutral-700">MaterialsCart brings cement, steel, aggregates and finishing materials from trusted suppliers into one place, so homeowners, contractors and builders can compare clearly and order with confidence.</p>
      <p className="mt-4 leading-7 text-neutral-700">We are starting in Coimbatore, combining our own inventory with established local distributors, and plan to grow across Tamil Nadu and India.</p>
      <div className="mt-7 flex flex-wrap gap-3"><Link href="/products" className="yellow-button rounded-xl px-6 py-3 font-semibold">Start shopping</Link><Link href="/register?as=supplier" className="rounded-xl border border-mc-line bg-white px-6 py-3 font-semibold hover:border-mc-ink">Become a supplier</Link></div></div>
      <div className="relative aspect-[4/3] overflow-hidden rounded-3xl"><Image src="/images/promo.jpg" alt="Building under construction" fill sizes="(max-width:1024px) 100vw, 50vw" className="object-cover" /></div></div>
    <div className="mt-14 grid gap-4 md:grid-cols-3">{[['For homeowners', 'Understand what you need, how much it costs and who can deliver it.'], ['For contractors', 'Bulk pricing, multi-supplier quotes and scheduled site deliveries.'], ['For suppliers', 'Reach more buyers and manage stock, orders and payouts in one portal.']].map(([h, t]) => <div key={h} className="rounded-2xl bg-white p-6 shadow-soft"><div className="mb-4 h-1 w-10 bg-mc-yellow" /><h2 className="text-lg font-bold">{h}</h2><p className="mt-2 text-sm leading-6 text-mc-muted">{t}</p></div>)}</div>
    <p className="mt-10 text-xs text-mc-muted"><a href="/images/CREDITS.txt" className="underline">Photo credits</a></p>
  </div>;
}
