import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Loading, Page } from '@/components/ui';
import { Catalog } from '@/components/catalog/catalog';

export const metadata: Metadata = { title: 'Buy construction materials online' };

export default function CatalogRoute() {
  return <Suspense fallback={<Page><Loading /></Page>}><Catalog /></Suspense>;
}
