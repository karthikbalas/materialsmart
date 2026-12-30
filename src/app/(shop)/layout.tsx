import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { DemoBanner, ShopChrome } from '@/components/layout/chrome';

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-screen flex-col"><DemoBanner /><Header /><main id="main" className="flex-1">{children}</main><Footer /><ShopChrome /></div>;
}
