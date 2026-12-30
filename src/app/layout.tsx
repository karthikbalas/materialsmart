import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { env, isDemo } from '@/lib/env';
import { getPublicSnapshot } from '@/services/server';
import { StoreProvider } from '@/state/store';
import { Toaster } from '@/components/layout/chrome';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const description = 'Compare and buy cement, TMT steel, sand, bricks, tiles and more from verified suppliers in Coimbatore, with delivery to your site.';

export const metadata: Metadata = {
  metadataBase: new URL(env.siteUrl),
  title: { default: 'MaterialsCart | Construction Materials Marketplace in Coimbatore', template: '%s | MaterialsCart' },
  description,
  openGraph: { siteName: 'MaterialsCart', type: 'website', locale: 'en_IN', description, images: ['/images/hero.jpg'] },
  robots: isDemo ? { index: false, follow: false } : undefined,
};
export const revalidate = 60;
export const viewport: Viewport = { themeColor: '#FDA900' };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const initial = await getPublicSnapshot();
  return <html lang="en-IN" className={inter.variable}><body><StoreProvider initial={initial}>{children}<Toaster /></StoreProvider></body></html>;
}
