import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminShell } from '@/components/portal/admin';
import { ProProvider } from '@/state/professionals';

export const metadata: Metadata = { title: 'Admin dashboard', robots: { index: false, follow: false } };

export default function Layout({ children }: { children: ReactNode }) {
  return <ProProvider><AdminShell>{children}</AdminShell></ProProvider>;
}
