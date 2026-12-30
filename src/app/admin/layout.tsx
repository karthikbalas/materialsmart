import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminShell } from '@/components/portal/admin';

export const metadata: Metadata = { title: 'Admin dashboard', robots: { index: false, follow: false } };

export default function Layout({ children }: { children: ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
