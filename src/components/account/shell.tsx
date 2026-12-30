'use client';
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FileText, HardHat, Heart, LayoutDashboard, LifeBuoy, LogOut, MapPin, Package, UserRound, UserSearch } from 'lucide-react';
import { label } from '@shared/orders';
import { Guard } from '@/components/orders/shared';
import { Card, Page } from '@/components/ui';
import { cx } from '@/lib/format';
import { useAccount } from './common';

const NAV = [
  { href: '/account', label: 'Overview', icon: LayoutDashboard },
  { href: '/account/orders', label: 'Orders', icon: Package },
  { href: '/account/projects', label: 'Projects', icon: HardHat },
  { href: '/account/quotes', label: 'Quotes', icon: FileText },
  { href: '/account/professionals', label: 'Contractors', icon: UserSearch },
  { href: '/account/wishlist', label: 'Wishlist', icon: Heart },
  { href: '/account/addresses', label: 'Addresses', icon: MapPin },
  { href: '/account/profile', label: 'Profile', icon: UserRound },
  { href: '/account/support', label: 'Support', icon: LifeBuoy },
];
const item = 'flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors';

function Inner({ children }: { children: ReactNode }) {
  const { user, logout } = useAccount();
  const path = usePathname();
  const [out, setOut] = useState(false);
  return <Page className="grid grid-cols-1 gap-6 lg:grid-cols-[230px_minmax(0,1fr)]">
    <aside className="min-w-0 lg:sticky lg:top-36 lg:self-start">
      <Card className="p-2">
        <div className="hidden border-b border-black/[.06] px-3 py-3 lg:block"><p className="truncate font-bold">{user.name}</p><p className="text-xs text-mc-muted">{label(user.role)} account</p></div>
        <nav aria-label="Account" className="scrollbar-hide flex gap-1 overflow-x-auto lg:mt-2 lg:flex-col">
          {NAV.map(n => {
            const on = n.href === '/account' ? path === n.href : path.startsWith(n.href);
            return <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined} className={cx(item, on ? 'bg-mc-ink text-white' : 'text-mc-muted hover:bg-mc-mist hover:text-mc-ink')}><n.icon size={17} />{n.label}</Link>;
          })}
          <button type="button" disabled={out} onClick={async () => { setOut(true); await logout(); }} className={cx(item, 'text-mc-danger hover:bg-red-50 disabled:opacity-50')}><LogOut size={17} />{out ? 'Signing out…' : 'Sign out'}</button>
        </nav>
      </Card>
    </aside>
    <div className="min-w-0">{children}</div>
  </Page>;
}

export const AccountShell = ({ children }: { children: ReactNode }) => <Guard><Inner>{children}</Inner></Guard>;
