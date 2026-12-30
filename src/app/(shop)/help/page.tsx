import type { Metadata } from 'next';
import { HelpPage } from '@/components/content/pages';

export const metadata: Metadata = { title: 'Help centre' };

export default function HelpPageRoute() {
  return <HelpPage />;
}
