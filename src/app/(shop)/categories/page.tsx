import type { Metadata } from 'next';
import { CategoriesPage } from '@/components/content/pages';

export const metadata: Metadata = { title: 'All categories' };

export default function CategoriesPageRoute() {
  return <CategoriesPage />;
}
