import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isDemo } from '@/lib/env';

const P: Record<string, { title: string; s: [string, string][] }> = {
  terms: { title: 'Terms of use', s: [['About the marketplace', 'MaterialsCart sells materials from its own inventory and from independent, verified suppliers. The seller for each item is shown on the product page, in your cart and on your invoice.'], ['Prices and availability', 'Prices exclude GST and delivery unless stated. Orders are confirmed once the supplier accepts them. If an item becomes unavailable, the affected order is cancelled and refunded.'], ['Estimates and advice', 'Quantities and suggestions from the assistant and planner are indicative. They are not engineering advice. Follow specifications approved by a qualified professional.'], ['Your account', 'Keep your login details secure and provide accurate delivery information. We may suspend accounts used for fraud or misuse.']] },
  privacy: { title: 'Privacy policy', s: [['What we collect', 'Account details, delivery addresses, order history, support messages and assistant conversations.'], ['How we use it', 'To fulfil orders, arrange delivery, provide support and improve recommendations. We share delivery details only with the supplier and driver handling your order.'], ['Payments', 'Online payments are processed by our payment partner. MaterialsCart does not store card numbers or UPI PINs.'], ['Your choices', 'You can update your profile and addresses, delete assistant conversations, or contact support to request deletion of your account.']] },
  shipping: { title: 'Shipping & delivery', s: [['Service area', 'We deliver across Coimbatore. Selected suppliers also serve Tiruppur, Erode, Salem and Chennai.'], ['Charges', 'Delivery is calculated per supplier from distance, weight, volume and vehicle type, ranging from a Tata Ace to a Taurus. Some suppliers offer free delivery above a set order value.'], ['Timelines', 'Most Coimbatore orders arrive in 1–3 days. You can pick a later date at checkout and track the assigned vehicle and driver.'], ['At your site', 'Please ensure vehicle access and someone to receive the material. The driver records proof of delivery on handover.']] },
  returns: { title: 'Returns & refunds', s: [['Cancellations', 'Cancel free of charge from the order page before dispatch.'], ['Returns', 'Request a return within 7 days of delivery for damaged, defective or incorrect items. Loose aggregates, opened bags, tinted paints and custom-cut material are generally not returnable.'], ['Refunds', 'Approved refunds go back to the original payment method. Track each stage on your order page.']] },
};
type Props = { params: Promise<{ slug: string }> };
export const generateStaticParams = () => Object.keys(P).map(slug => ({ slug }));
export async function generateMetadata({ params }: Props): Promise<Metadata> { return { title: P[(await params).slug]?.title ?? 'Policy' }; }

export default async function PolicyPage({ params }: Props) {
  const { slug } = await params; const p = P[slug];
  if (!p) notFound();
  return <div className="container-wide max-w-4xl py-8"><nav className="mb-6 flex flex-wrap gap-2" aria-label="Policies">{Object.entries(P).map(([k, v]) => <Link key={k} href={`/policies/${k}`} aria-current={k === slug ? 'page' : undefined} className={`rounded-full px-4 py-2 text-sm font-semibold ${k === slug ? 'bg-mc-ink text-white' : 'bg-white'}`}>{v.title}</Link>)}</nav>
    <article className="rounded-2xl bg-white p-6 shadow-soft sm:p-10"><h1 className="text-3xl font-extrabold tracking-tight">{p.title}</h1>{isDemo && <p className="mt-3 rounded-lg bg-mc-yellowSoft px-3 py-2 text-sm">Sample policy text for the demo store.</p>}
      {p.s.map(([h, t]) => <section key={h} className="mt-7"><h2 className="text-lg font-bold">{h}</h2><p className="mt-2 leading-7 text-neutral-700">{t}</p></section>)}
      <p className="mt-8 text-sm">Questions? <Link href="/contact" className="font-semibold underline">Contact support</Link></p></article></div>;
}
