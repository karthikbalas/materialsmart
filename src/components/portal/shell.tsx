'use client';
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Compass, Lock, LogOut, Menu, Store, X, type LucideIcon } from 'lucide-react';
import { can, type Permission } from '@shared/config';
import { label } from '@shared/orders';
import type { Role } from '@shared/types';
import { useStore } from '@/state/store';
import { Badge, Button, ButtonLink, Card, Empty, IconButton, Modal } from '@/components/ui';
import { Logo } from '@/components/layout/logo';
import { isDemo } from '@/lib/env';
import { cx } from '@/lib/format';

export interface Section { id: string; label: string; icon: LucideIcon; perm?: Permission; view: () => ReactNode; count?: number; home?: boolean }
const allowedFor = (sections: Section[], role?: Role) => sections.filter(s => !s.perm || can(role, s.perm));
/** Roles without access to the default section land on their preferred one. */
const homeOf = (allowed: Section[], first: Section) => (allowed[0] === first ? first : allowed.find(s => s.home) ?? allowed[0]);
export const hrefFor = (base: string, s: Section, all: Section[]) => (s === all[0] ? base : `${base}/${s.id}`);

function Nav({ base, title, sections, all, active, onGo, who }: { base: string; title: string; sections: Section[]; all: Section[]; active?: Section; onGo?: () => void; who?: string }) {
  return <div className="flex h-full flex-col bg-mc-ink text-white">
    <div className="flex items-center justify-between px-5 py-5"><Logo dark href={base} />{onGo && <IconButton label="Close menu" onClick={onGo} className="hover:bg-white/10"><X size={20} /></IconButton>}</div>
    <p className="px-5 pb-2 text-xs font-semibold uppercase tracking-wider text-neutral-400">{title}</p>
    <nav aria-label={title} className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-6">
      {sections.map(s => <Link key={s.id} href={hrefFor(base, s, all)} onClick={onGo} aria-current={s === active ? 'page' : undefined}
        className={cx('flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors', s === active ? 'bg-white text-mc-ink' : 'text-neutral-300 hover:bg-white/10 hover:text-white')}>
        <s.icon size={18} className="shrink-0" /><span className="flex-1">{s.label}</span>
        {!!s.count && <span className={cx('rounded-full px-2 text-xs font-bold', s === active ? 'bg-mc-ink text-white' : 'bg-white/15')}>{s.count}</span>}
      </Link>)}
    </nav>
    {who && <p className="border-t border-white/10 px-6 py-4 text-sm text-neutral-300">Signed in as <b className="text-white">{who}</b></p>}
  </div>;
}

export function Shell({ base, title, sections, subtitle, banner, children }: { base: string; title: string; sections: Section[]; subtitle?: string; banner?: ReactNode; children: ReactNode }) {
  const { user, logout } = useStore();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const allowed = allowedFor(sections, user?.role);
  const id = path.slice(base.length).replace(/^\//, '');
  const active = id ? sections.find(s => s.id === id) : homeOf(allowed, sections[0]);
  const nav = { base, title, sections: allowed, all: sections, active };
  return <div className="min-h-dvh bg-mc-mist lg:pl-64">
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block"><Nav {...nav} /></aside>
    <Modal open={open} onClose={() => setOpen(false)} title="Menu" side="left" bare><Nav {...nav} who={user?.name} onGo={() => setOpen(false)} /></Modal>
    <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-black/[.07] bg-white px-3 sm:px-6">
      <IconButton label="Open menu" className="lg:hidden" onClick={() => setOpen(true)}><Menu size={22} /></IconButton>
      <p className="truncate font-bold">{subtitle || title}</p>
      {isDemo && <Badge tone="amber">Demo data</Badge>}
      <div className="ml-auto flex items-center gap-1 sm:gap-3">
        <Link href="/" aria-label="View storefront" className="inline-flex min-h-9 items-center gap-2 rounded-lg px-2 text-sm font-semibold hover:bg-black/5"><Store size={18} /><span className="hidden md:inline">Storefront</span></Link>
        <div className="hidden items-center gap-2 border-l border-black/10 pl-3 sm:flex">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-mc-ink text-sm font-bold text-white" aria-hidden>{user?.name.charAt(0).toUpperCase()}</span>
          <span className="text-sm leading-tight"><b className="block max-w-[160px] truncate">{user?.name}</b><span className="text-xs text-mc-muted">{label(user?.role ?? '')}</span></span>
        </div>
        <Button variant="ghost" size="sm" aria-label="Sign out" onClick={logout}><LogOut size={16} /><span className="hidden sm:inline">Sign out</span></Button>
      </div>
    </header>
    <main className="mx-auto max-w-[1400px] p-4 sm:p-6 lg:p-8">{banner && <div className="mb-6">{banner}</div>}{children}</main>
  </div>;
}

/** Renders a section only when the signed-in role holds its permission. */
export function SectionView({ base, sections, id }: { base: string; sections: Section[]; id?: string }) {
  const { user } = useStore();
  const allowed = allowedFor(sections, user?.role);
  const home = homeOf(allowed, sections[0]);
  const s = id ? sections.find(x => x.id === id) : home;
  const back = home && <ButtonLink href={hrefFor(base, home, sections)} variant="dark">Go to {home.label}</ButtonLink>;
  if (id && !s) return <Card><Empty icon={Compass} title="Page not found" text="This dashboard section does not exist." action={back} /></Card>;
  if (!s || !allowed.includes(s)) return <Card><Empty icon={Lock} title="Access restricted" text={`Your ${user?.role} role does not have permission to open ${s?.label ?? 'this dashboard'}.`} action={back} /></Card>;
  return <>{s.view()}</>;
}
