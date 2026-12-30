import type { Metadata } from 'next';
import { ConfirmedPage } from '@/components/checkout/confirmed';

export const metadata: Metadata = { title: 'Order confirmation', robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ConfirmedPage id={id} />;
}
