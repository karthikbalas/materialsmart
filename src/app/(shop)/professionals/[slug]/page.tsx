import type { Metadata } from 'next';
import { categoryLabel, proIndex } from '@shared/professionals';
import { ProfilePage } from '@/components/professionals/profile';
import { env } from '@/lib/env';
import { getPublicProfessionals } from '@/services/server';

type Props = { params: Promise<{ slug: string }> };
const find = async (slug: string) => proIndex(await getPublicProfessionals()).listings.find(l => l.contractor.slug === slug);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const l = await find(slug);
  if (!l) return { title: 'Contractor', robots: { index: false } };
  const c = l.contractor;
  return { title: `${c.businessName}, ${l.specialisations[0] ? `${categoryLabel(l.specialisations[0].category).toLowerCase()} contractor` : 'contractor'} in ${c.city}`, description: c.about.slice(0, 155), alternates: { canonical: `/professionals/${slug}` }, openGraph: { images: c.cover ? [c.cover] : [] }, robots: { index: l.verified && !c.demo } };
}

export default async function ContractorPage({ params }: Props) {
  const { slug } = await params;
  const l = await find(slug);
  // Demonstration ratings must never reach search engines as if they were real.
  const ld = l && l.verified && !l.contractor.demo ? { '@context': 'https://schema.org', '@type': 'GeneralContractor', name: l.contractor.businessName, description: l.contractor.about, url: `${env.siteUrl}/professionals/${slug}`, areaServed: [...new Set(l.areas.map(a => a.city))], address: { '@type': 'PostalAddress', addressLocality: l.contractor.city, addressRegion: l.contractor.state, addressCountry: 'IN' },
    ...(l.rating.count ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: l.rating.value, reviewCount: l.rating.count } } : {}) } : null;
  return <>{ld && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />}<ProfilePage key={slug} slug={slug} /></>;
}
