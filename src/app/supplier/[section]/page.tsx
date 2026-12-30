import { SupplierSection } from '@/components/portal/supplier';

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  return <SupplierSection id={section} />;
}
