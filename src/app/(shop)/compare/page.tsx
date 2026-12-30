import type { Metadata } from 'next';
import { ComparePage } from '@/components/catalog/compare';

export const metadata: Metadata = { title: 'Compare products' };

export default function ComparePageRoute() {
  return <ComparePage />;
}
