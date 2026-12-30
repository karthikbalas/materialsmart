import Homepage from '@/components/homepage';
import { env } from '@/lib/env';

const ld = { '@context': 'https://schema.org', '@type': 'WebSite', name: 'MaterialsCart', url: env.siteUrl, potentialAction: { '@type': 'SearchAction', target: `${env.siteUrl}/products?q={search_term_string}`, 'query-input': 'required name=search_term_string' } };

export default function Home() {
  return <><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} /><Homepage /></>;
}
