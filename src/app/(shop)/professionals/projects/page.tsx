import type { Metadata } from 'next';
import { ProjectGallery } from '@/components/professionals/directory';

export const metadata: Metadata = { title: 'Completed construction projects', description: 'Homes, offices, renovations and interiors completed by contractors and confirmed with the customer.', alternates: { canonical: '/professionals/projects' } };

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await searchParams;
  return <ProjectGallery />;
}
