import type { Metadata } from 'next';
import { ALL_CITIES, CATEGORIES } from '@shared/professionals';
import { Directory } from '@/components/professionals/directory';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

/** City and category pages are indexable; every other filter combination points back to them. */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const city = ALL_CITIES.find(c => c.city.toLowerCase() === one(sp.loc).toLowerCase())?.city;
  const cat = CATEGORIES.find(c => c.id === one(sp.cat));
  const q = new URLSearchParams(); if (city) q.set('loc', city); if (cat) q.set('cat', cat.id);
  return {
    title: `${cat ? `${cat.label} contractors` : 'Verified contractors'}${city ? ` in ${city}` : ' in India'}`,
    description: `Compare ${cat ? `${cat.label.toLowerCase()} ` : ''}contractors${city ? ` serving ${city}` : ''} by completed projects and reviews from verified customers, then request a quotation.`,
    alternates: { canonical: `/professionals${q.size ? `?${q}` : ''}` },
  };
}

export default async function ProfessionalsPage({ searchParams }: Props) {
  await searchParams; // Renders per request, so the first HTML already reflects the filters.
  return <Directory />;
}
