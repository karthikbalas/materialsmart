import type { Metadata } from 'next';
import { placeOf, proIndex } from '@shared/professionals';
import { ProjectPage } from '@/components/professionals/profile';
import { getPublicProfessionals } from '@/services/server';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const p = proIndex(await getPublicProfessionals()).projects.find(x => x.project.id === id);
  if (!p) return { title: 'Completed project', robots: { index: false } };
  return { title: `${p.project.title}, ${placeOf(p.project)}`, description: p.project.description.slice(0, 155), alternates: { canonical: `/professionals/projects/${id}` }, openGraph: { images: p.photos.slice(0, 1).map(m => m.url) }, robots: { index: !p.contractor.demo } };
}

export default async function CompletedProjectPage({ params }: Props) {
  const { id } = await params;
  return <ProjectPage key={id} id={id} />;
}
