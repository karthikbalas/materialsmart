import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ContractorShell } from '@/components/portal/contractor';
import { ProProvider } from '@/state/professionals';

export const metadata: Metadata = { title: 'Contractor dashboard', robots: { index: false, follow: false } };

export default function Layout({ children }: { children: ReactNode }) {
  return <ProProvider><ContractorShell>{children}</ContractorShell></ProProvider>;
}
