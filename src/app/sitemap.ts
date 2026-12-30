import type { MetadataRoute } from 'next';
import { env } from '@/lib/env';
import { getPublicSnapshot } from '@/services/server';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const db = await getPublicSnapshot();
  const u = (p: string) => ({ url: env.siteUrl + p });
  return [...['', '/products', '/categories', '/bulk-orders', '/planner', '/assistant', '/quote', '/about', '/help', '/contact'].map(u),
    ...db.categories.filter(c => !c.parentId && c.active).map(c => u(`/products?category=${c.slug}`)),
    ...db.products.filter(p => p.active).map(p => ({ ...u(`/product/${p.slug}`), lastModified: p.updatedAt }))];
}
