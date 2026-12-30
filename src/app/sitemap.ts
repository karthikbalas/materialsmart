import type { MetadataRoute } from 'next';
import { env } from '@/lib/env';
import { proIndex } from '@shared/professionals';
import { getPublicProfessionals, getPublicSnapshot } from '@/services/server';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const db = await getPublicSnapshot();
  const pros = proIndex(await getPublicProfessionals()).listings.filter(l => l.verified && !l.contractor.demo);
  const u = (p: string) => ({ url: env.siteUrl + p });
  return [...['', '/products', '/categories', '/bulk-orders', '/planner', '/assistant', '/quote', '/about', '/help', '/contact', '/professionals', '/professionals/projects'].map(u),
    ...pros.map(l => ({ ...u(`/professionals/${l.contractor.slug}`), lastModified: l.contractor.updatedAt })),
    ...pros.flatMap(l => l.projects).map(p => ({ ...u(`/professionals/projects/${p.project.id}`), lastModified: p.project.updatedAt })),
    ...db.categories.filter(c => !c.parentId && c.active).map(c => u(`/products?category=${c.slug}`)),
    ...db.products.filter(p => p.active).map(p => ({ ...u(`/product/${p.slug}`), lastModified: p.updatedAt }))];
}
