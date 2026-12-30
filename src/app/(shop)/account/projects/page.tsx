import type { Metadata } from 'next';
import { ProjectsPage } from '@/components/account/projects';

export const metadata: Metadata = { title: 'Projects', robots: { index: false } };

export default function Page() {
  return <ProjectsPage />;
}
