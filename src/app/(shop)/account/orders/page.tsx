import type { Metadata } from 'next';
import { OrdersPage } from '@/components/account/orders';

export const metadata: Metadata = { title: 'My orders', robots: { index: false } };

export default function Page() {
  return <OrdersPage />;
}
