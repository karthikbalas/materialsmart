import Link from 'next/link';
import { Mail, MapPin, Phone } from 'lucide-react';
import { env } from '@/lib/env';
import { Logo } from './logo';

const COLS: [string, [string, string][]][] = [
  ['Company', [['/about', 'About MaterialsCart'], ['/products', 'All products'], ['/professionals', 'Find Professionals'], ['/planner', 'Project planner'], ['/assistant', 'AI assistant']]],
  ['Customer service', [['/help', 'Help centre'], ['/contact', 'Contact us'], ['/account/orders', 'Track your order'], ['/quote', 'Request a quote']]],
  ['Partners', [['/register?as=supplier', 'Supplier registration'], ['/contractor', 'List your contracting business'], ['/bulk-orders', 'Bulk orders'], ['/login?as=supplier', 'Supplier login']]],
  ['Policies', [['/policies/terms', 'Terms of use'], ['/policies/privacy', 'Privacy policy'], ['/policies/shipping', 'Shipping & delivery'], ['/policies/returns', 'Returns & refunds']]],
];
const SOCIAL: [keyof typeof env.social, string, string][] = [
  ['facebook', 'Facebook', 'M14 8h3V4h-3a4 4 0 0 0-4 4v3H7v4h3v6h4v-6h3l1-4h-4V8z'],
  ['instagram', 'Instagram', 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zm5 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm5.5-1.5v.01'],
  ['linkedin', 'LinkedIn', 'M4 9h4v12H4zM6 4v.01M12 21V9h4v2c.7-1.3 2-2 3.5-2 1.5 0 1.5 2 1.5 4v8h-4v-6c0-1-1-1-1 0v6z'],
  ['youtube', 'YouTube', 'M3 8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM10 9l5 3-5 3z'],
];

/** Until official profile URLs are configured, social icons open a search for the brand. */
const FALLBACK = {
  facebook: 'https://www.facebook.com/search/top?q=materialscart', instagram: 'https://www.instagram.com/explore/search/keyword/?q=materialscart',
  linkedin: 'https://www.linkedin.com/search/results/all/?keywords=materialscart', youtube: 'https://www.youtube.com/results?search_query=materialscart',
};

export function Footer() {
  return <footer className="mt-12 bg-mc-ink pb-24 pt-12 text-white md:pb-8">
    <div className="container-wide grid gap-10 lg:grid-cols-[1.3fr_3fr]">
      <div><Logo dark /><p className="mt-4 max-w-xs text-sm leading-6 text-neutral-400">Compare, buy and get construction materials delivered to your site from verified suppliers.</p>
        <ul className="mt-5 space-y-2.5 text-sm text-neutral-300">
          <li className="flex gap-2.5"><MapPin size={16} className="mt-0.5 shrink-0 text-mc-yellow" />Coimbatore, Tamil Nadu, India</li>
          <li><a href={`mailto:${env.contactEmail}`} className="flex gap-2.5 hover:text-white"><Mail size={16} className="mt-0.5 shrink-0 text-mc-yellow" />{env.contactEmail}</a></li>
          {env.contactPhone && <li><a href={`tel:${env.contactPhone}`} className="flex gap-2.5 hover:text-white"><Phone size={16} className="mt-0.5 shrink-0 text-mc-yellow" />{env.contactPhone}</a></li>}
        </ul>
        <div className="mt-5 flex gap-2">{SOCIAL.map(([k, name, d]) => <a key={k} href={env.social[k] || FALLBACK[k]} target="_blank" rel="noopener noreferrer" aria-label={`MaterialsCart on ${name}`} className="rounded-full bg-white/10 p-2.5 transition-colors hover:bg-mc-yellow hover:text-mc-ink"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg></a>)}</div>
      </div>
      <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">{COLS.map(([t, ls]) => <div key={t}><h2 className="mb-4 text-sm font-bold">{t}</h2><ul className="space-y-2.5 text-sm text-neutral-400">{ls.map(([h, l]) => <li key={h}><Link href={h} className="hover:text-mc-yellow">{l}</Link></li>)}</ul></div>)}</div>
    </div>
    <div className="container-wide mt-10 border-t border-white/10 pt-6 text-xs text-neutral-400">© 2026 MaterialsCart. All rights reserved. Brand names belong to their respective owners.</div>
  </footer>;
}
