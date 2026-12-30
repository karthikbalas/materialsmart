import type { Metadata } from 'next';
import { RequestPage } from '@/components/professionals/request';

export const metadata: Metadata = { title: 'Request a contractor quotation', robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await searchParams;
  return <RequestPage />;
}
