import type { Metadata } from 'next';
import { ProComparePage } from '@/components/professionals/request';

export const metadata: Metadata = { title: 'Compare contractors', robots: { index: false } };
export default function Page() { return <ProComparePage />; }
