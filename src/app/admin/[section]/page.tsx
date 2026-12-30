import { AdminSection } from '@/components/portal/admin';

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  return <AdminSection id={section} />;
}
