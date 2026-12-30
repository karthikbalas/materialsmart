import type { Metadata } from 'next';
import { CustomerProfessionals } from '@/components/professionals/customer';
import { ProProvider } from '@/state/professionals';

export const metadata: Metadata = { title: 'Contractors', robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await searchParams;
  return <ProProvider><CustomerProfessionals /></ProProvider>;
}
