import type { Metadata } from 'next';
import { ContactPage } from '@/components/content/pages';

export const metadata: Metadata = { title: 'Contact us' };

export default function ContactPageRoute() {
  return <ContactPage />;
}
