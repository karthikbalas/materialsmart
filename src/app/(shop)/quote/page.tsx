import type { Metadata } from 'next';
import { QuotePage } from '@/components/checkout/quote-form';

export const metadata: Metadata = { title: 'Request a quote' };

export default function Page() {
  return <QuotePage />;
}
