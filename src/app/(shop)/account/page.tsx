import type { Metadata } from 'next';
import { OverviewPage } from '@/components/account/profile';

export const metadata: Metadata = { title: 'My account', robots: { index: false } };

export default function Page() {
  return <OverviewPage />;
}
