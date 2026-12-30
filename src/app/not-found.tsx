import Link from 'next/link';
import { Logo } from '@/components/layout/logo';

export default function NotFound() {
  return <main className="flex min-h-screen flex-col items-center justify-center gap-5 p-6 text-center"><Logo /><p className="text-7xl font-extrabold text-mc-line">404</p><h1 className="text-2xl font-bold">We couldn&apos;t find that page</h1><p className="text-mc-muted">The link may be broken or the page may have moved.</p><div className="flex gap-3"><Link href="/" className="yellow-button rounded-xl px-5 py-3 text-sm font-semibold">Go home</Link><Link href="/products" className="rounded-xl border border-mc-line bg-white px-5 py-3 text-sm font-semibold">Browse products</Link></div></main>;
}
