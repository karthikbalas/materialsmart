import type { Metadata } from 'next';
import { RegisterPage } from '@/components/account/auth';

export const metadata: Metadata = { title: 'Create account', robots: { index: false } };

export default function Page() {
  return <RegisterPage />;
}
