import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SupplierShell } from '@/components/portal/supplier';

export const metadata: Metadata = { title: 'Supplier portal', robots: { index: false, follow: false } };

export default function Layout({ children }: { children: ReactNode }) {
  return <SupplierShell>{children}</SupplierShell>;
}
