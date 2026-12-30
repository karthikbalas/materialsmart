import type { Metadata } from 'next';
import { BulkPage } from '@/components/content/pages';

export const metadata: Metadata = { title: 'Bulk orders' };

export default function BulkPageRoute() {
  return <BulkPage />;
}
