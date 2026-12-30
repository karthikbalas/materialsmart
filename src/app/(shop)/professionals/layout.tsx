import type { ReactNode } from 'react';
import { ProCompareTray } from '@/components/professionals/common';
import { getPublicProfessionals } from '@/services/server';
import { ProProvider } from '@/state/professionals';

export default async function ProfessionalsLayout({ children }: { children: ReactNode }) {
  return <ProProvider initial={await getPublicProfessionals()}>{children}<ProCompareTray /></ProProvider>;
}
