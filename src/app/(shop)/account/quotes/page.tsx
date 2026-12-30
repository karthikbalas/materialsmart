import type { Metadata } from 'next';
import { QuotesPage } from '@/components/account/quotes';

export const metadata: Metadata = { title: 'My quotes', robots: { index: false } };

export default function Page() {
  return <QuotesPage />;
}
