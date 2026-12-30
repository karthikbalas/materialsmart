import type { Metadata } from 'next';
import { Suspense } from 'react';
import { liveOffers } from '@shared/catalog';
import { ProductDetail } from '@/components/catalog/product-detail';
import { Loading, Page } from '@/components/ui';
import { env } from '@/lib/env';
import { getPublicSnapshot } from '@/services/server';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = (await getPublicSnapshot()).products.find(x => x.slug === slug);
  return p ? { title: `${p.name} – Price in Coimbatore`, description: p.description, alternates: { canonical: `/product/${slug}` }, openGraph: { images: p.images.slice(0, 1) } } : { title: 'Product' };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const db = await getPublicSnapshot();
  const p = db.products.find(x => x.slug === slug);
  const offers = p ? liveOffers(db, p.id) : [];
  const ld = p && offers.length ? { '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: p.description, brand: { '@type': 'Brand', name: p.brand }, image: p.images.map(i => (i.startsWith('/') ? env.siteUrl + i : i)),
    offers: { '@type': 'AggregateOffer', priceCurrency: 'INR', lowPrice: offers[0].offer.price, highPrice: offers[offers.length - 1].offer.price, offerCount: offers.length },
    ...(p.reviewCount ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.rating, reviewCount: p.reviewCount } } : {}) } : null;
  return <>{ld && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />}<Suspense fallback={<Page><Loading /></Page>}><ProductDetail key={slug} slug={slug} /></Suspense></>;
}
