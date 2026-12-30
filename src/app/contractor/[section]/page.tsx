import { ContractorSection } from '@/components/portal/contractor';

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  return <ContractorSection id={section} />;
}
