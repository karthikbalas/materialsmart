import type { Metadata } from 'next';
import { CartPage } from '@/components/cart/cart';

export const metadata: Metadata = { title: 'Shopping cart', robots: { index: false } };

export default function CartPageRoute() {
  return <CartPage />;
}
