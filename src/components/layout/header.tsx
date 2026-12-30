'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, GitCompareArrows, HardHat, Headphones, Heart, Home, LayoutGrid, LogOut, MapPin, Menu, Package, ShoppingCart, Sparkles, Truck, UserRound, X } from 'lucide-react';
import { categoryHref } from '@shared/catalog';
import { LOCATIONS, getLocation, homeFor, isStaff } from '@shared/config';
import type { Category } from '@shared/types';
import { useStore } from '@/state/store';
import { IconButton, Img, Modal } from '@/components/ui';
import { SearchBox } from '@/components/catalog/search-box';
import { cx } from '@/lib/format';
import { Logo } from './logo';

function Dropdown({ trigger, children, align = 'left', className, label }: { trigger: ReactNode; children: ReactNode; align?: 'left' | 'right'; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h); document.addEventListener('keydown', h);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', h); };
  }, [open]);
  return <div ref={ref} className="relative">
    <button type="button" aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)} className={className}>{trigger}</button>
    {open && <div onClick={e => { if ((e.target as HTMLElement).closest('a,button')) setOpen(false); }} className={cx('rise absolute top-full z-50 mt-2 min-w-52 rounded-2xl border border-black/10 bg-white p-2 text-sm font-medium text-mc-ink shadow-lift', align === 'right' ? 'right-0' : 'left-0')}>{children}</div>}
  </div>;
}
const item = 'flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-mc-mist';

export function LocationPicker({ className }: { className?: string }) {
  const { locationId, setLocationId, toast } = useStore();
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState(''); const [err, setErr] = useState('');
  const pick = (id: string) => { setLocationId(id); setOpen(false); setPin(''); setErr(''); toast(`Delivering to ${getLocation(id).name}`); };
  const loc = getLocation(locationId);
  return <>
    <button type="button" onClick={() => setOpen(true)} className={cx('flex items-center gap-1.5', className)} aria-label={`Delivery location: ${loc.name}. Change`}><MapPin size={14} className="text-mc-yellow" />{loc.id === 'coimbatore' ? 'Coimbatore' : loc.name}<ChevronDown size={13} /></button>
    <Modal open={open} onClose={() => setOpen(false)} title="Choose delivery location">
      <form className="mb-5 flex gap-2" onSubmit={e => { e.preventDefault(); const m = LOCATIONS.find(l => l.pincode === pin) ?? (pin.startsWith('641') && pin.length === 6 ? LOCATIONS[0] : undefined); if (m) pick(m.id); else setErr('We do not deliver to this PIN code yet.'); }}>
        <input aria-label="PIN code" inputMode="numeric" maxLength={6} placeholder="Enter PIN code" value={pin} onChange={e => { setPin(e.target.value.replace(/\D/g, '')); setErr(''); }} className="input" />
        <button className="yellow-button rounded-[10px] px-5 text-sm font-semibold">Apply</button>
      </form>
      {err && <p role="alert" className="-mt-3 mb-4 text-sm text-mc-danger">{err}</p>}
      {[['Coimbatore', LOCATIONS.filter(l => l.city === 'Coimbatore')], ['Other cities', LOCATIONS.filter(l => l.city !== 'Coimbatore')]].map(([t, ls]) => <div key={t as string} className="mb-4"><p className="mb-2 text-sm font-bold">{t as string}</p>
        <div className="flex flex-wrap gap-2">{(ls as typeof LOCATIONS).map(l => <button key={l.id} onClick={() => pick(l.id)} aria-pressed={l.id === locationId} className={cx('rounded-full border px-3 py-1.5 text-sm', l.id === locationId ? 'border-mc-ink bg-mc-ink text-white' : 'border-mc-line hover:border-mc-ink')}>{l.name}</button>)}</div></div>)}
    </Modal>
  </>;
}

const NAV: { label: string; group?: string; slug?: string }[] = [
  { label: 'Building Materials', group: 'Building Materials' }, { label: 'Steel & Metal', group: 'Steel & Metal' }, { label: 'Cement & Concrete', group: 'Cement & Concrete' },
  { label: 'Tools & Hardware', group: 'Tools & Hardware' }, { label: 'Plumbing', group: 'Plumbing' }, { label: 'Electrical', group: 'Electrical' }, { label: 'Paints & Coatings', group: 'Paints & Coatings' },
];

export function Header() {
  const { db, user, cartCount, compare, logout, setCartOpen, openAi } = useStore();
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const top = db.categories.filter(c => !c.parentId && c.active).sort((a, b) => a.order - b.order);
  const subs = (c: Category) => db.categories.filter(s => s.parentId === c.id && s.active).sort((a, b) => a.order - b.order);
  const more = top.filter(c => !NAV.some(n => n.group === c.group));
  const accountLinks = user ? [
    ...(isStaff(user.role) || user.role === 'supplier' ? [{ href: homeFor(user.role), label: user.role === 'supplier' ? 'Supplier portal' : 'Admin dashboard', icon: LayoutGrid }] : []),
    ...(user.role === 'contractor' ? [{ href: '/contractor', label: 'Contractor dashboard', icon: HardHat }] : []),
    { href: '/account', label: 'My account', icon: UserRound }, { href: '/account/orders', label: 'My orders', icon: Package }, { href: '/account/wishlist', label: 'Wishlist', icon: Heart },
  ] : [];
  const close = () => setMenu(false);

  return <>
    <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[100] focus:rounded focus:bg-white focus:p-3">Skip to content</a>
    <div className="bg-mc-ink text-xs text-white">
      <div className="container-wide flex h-9 items-center justify-between gap-3">
        <Link href="/policies/shipping" className="flex min-w-0 items-center gap-2 text-white/85 hover:text-white"><Truck size={14} className="shrink-0 text-mc-yellow" /><span className="truncate"><span className="sm:hidden">Site delivery in 24–48 hrs</span><span className="hidden sm:inline">Site delivery across Coimbatore in 24–48 hrs · Free delivery on eligible bulk orders</span></span></Link>
        <div className="flex shrink-0 items-center gap-5"><LocationPicker className="font-medium hover:text-mc-yellow" />
          <Link href="/login?as=supplier" className="hidden hover:text-mc-yellow md:block">Supplier Login</Link><Link href="/login?as=contractor" className="hidden hover:text-mc-yellow md:block">Contractor Login</Link></div>
      </div>
    </div>
    <header className="header-shadow sticky top-0 z-30 bg-white">
      <div className="container-wide flex h-16 items-center gap-3 lg:h-[72px] lg:gap-8">
        <IconButton label="Open menu" className="-ml-2 lg:hidden" onClick={() => setMenu(true)}><Menu size={22} /></IconButton>
        <Logo />
        <div className="mx-auto hidden max-w-2xl flex-1 md:block"><SearchBox /></div>
        <div className="ml-auto flex items-center gap-1 text-[13px] font-semibold sm:gap-3 md:ml-0">
          <Link href="/professionals" className="hidden items-center gap-2 whitespace-nowrap rounded-lg p-2 hover:bg-mc-mist xl:flex"><HardHat size={20} />Find Professionals</Link>
          <Link href="/help" className="hidden items-center gap-2 rounded-lg p-2 hover:bg-mc-mist lg:flex"><Headphones size={20} />Help</Link>
          <div className="hidden sm:block"><Dropdown align="right" label="Account menu" className="flex items-center gap-2 rounded-lg p-2 hover:bg-mc-mist" trigger={<><UserRound size={20} /><span className="max-w-28 truncate">{user ? user.name.split(' ')[0] : 'Account'}</span><ChevronDown size={13} /></>}>
            {user ? <>{accountLinks.map(l => <Link key={l.href} href={l.href} className={item}><l.icon size={16} />{l.label}</Link>)}<button onClick={logout} className={item}><LogOut size={16} />Sign out</button></>
              : <><Link href="/login" className="yellow-button mb-1 block rounded-xl px-3 py-2.5 text-center font-semibold">Sign in</Link><Link href="/register" className={item}>Create an account</Link><Link href="/account/orders" className={item}>Track orders</Link></>}
          </Dropdown></div>
          <button onClick={() => setCartOpen(true)} aria-label={`Cart, ${cartCount} items`} className="relative flex items-center gap-2 rounded-lg p-2 hover:bg-mc-mist"><span className="relative"><ShoppingCart size={22} /><span className="absolute -right-2.5 -top-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-mc-yellow px-1 text-[10px] font-bold">{cartCount}</span></span><span className="ml-1 hidden sm:inline">Cart</span></button>
        </div>
      </div>
      <div className="container-wide pb-3 md:hidden"><SearchBox /></div>
      <nav aria-label="Main" className="hidden border-t border-black/[.06] lg:block">
        <div className="container-wide flex h-12 items-center gap-0 text-[12px] font-semibold xl:gap-1.5 xl:text-[13px]">
          <Dropdown className="yellow-button mr-2 flex h-9 items-center gap-2 whitespace-nowrap rounded-lg px-3 xl:px-4" trigger={<><Menu size={16} />All Categories<ChevronDown size={14} /></>}>
            <div className="grid max-h-[70vh] w-[min(900px,80vw)] grid-cols-4 gap-4 overflow-y-auto p-3 xl:grid-cols-5">{top.map(c => <div key={c.id}><Link href={categoryHref(db, c)} className="mb-1.5 flex items-center gap-2 font-bold hover:underline"><Img src={c.image} alt="" sizes="32px" className="h-8 w-8 shrink-0 rounded-lg" />{c.name}</Link>{subs(c).map(s => <Link key={s.id} href={categoryHref(db, s)} className="block py-0.5 text-[13px] font-normal text-mc-muted hover:text-mc-ink">{s.name}</Link>)}</div>)}</div>
            <Link href="/categories" className="block border-t border-black/[.06] px-3 py-2.5 font-semibold">View all categories →</Link>
          </Dropdown>
          {NAV.map(n => {
            const cs = top.filter(c => c.group === n.group); if (!cs.length) return null;
            return <Dropdown key={n.label} className="flex items-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-2 hover:bg-mc-mist xl:px-2" trigger={<>{n.label}<ChevronDown size={13} className="hidden text-mc-steel xl:block" /></>}>
              {cs.length > 1 && <Link href={`/products?group=${encodeURIComponent(n.group!)}`} className={cx(item, 'font-bold')}>All {n.label}</Link>}
              {cs.map(c => <div key={c.id}><Link href={categoryHref(db, c)} className={cx(item, 'font-bold')}>{c.name}</Link>{subs(c).map(s => <Link key={s.id} href={categoryHref(db, s)} className={cx(item, 'py-1.5 font-normal text-mc-muted')}>{s.name}</Link>)}</div>)}
            </Dropdown>;
          })}
          <Dropdown align="right" className="flex items-center gap-1 rounded-lg px-2 py-2 hover:bg-mc-mist" trigger={<>More<ChevronDown size={13} className="text-mc-steel" /></>}>
            {more.map(c => <Link key={c.id} href={categoryHref(db, c)} className={cx(item, 'font-bold')}>{c.name}</Link>)}
            <div className="my-1 border-t border-black/[.06]" />
            <Link href="/professionals" className={item}>Find Professionals</Link><Link href="/bulk-orders" className={item}>Bulk orders</Link><Link href="/quote" className={item}>Request a quote</Link><Link href="/planner" className={item}>Project planner</Link><Link href="/compare" className={item}>Compare products</Link>
          </Dropdown>
          <button onClick={() => openAi()} className="ml-auto hidden items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2 hover:bg-mc-yellowSoft min-[1360px]:flex"><Sparkles size={15} className="text-mc-amberText" />AI Assistant</button>
        </div>
      </nav>
    </header>

    <Modal open={menu} onClose={close} side="left" title="Menu" bare>
      <div className="flex items-center justify-between border-b border-black/[.07] p-4"><Logo /><IconButton label="Close menu" onClick={close}><X size={20} /></IconButton></div>
      <nav aria-label="Mobile" className="flex-1 overflow-y-auto p-3 text-sm font-medium" onClick={e => { if ((e.target as HTMLElement).closest('a')) close(); }}>
        {user ? accountLinks.map(l => <Link key={l.href} href={l.href} className={item}><l.icon size={17} />{l.label}</Link>) : <Link href="/login" className="yellow-button mb-2 block rounded-xl p-3 text-center font-semibold">Sign in / Register</Link>}
        <Link href="/professionals" className={cx(item, 'font-bold')}><HardHat size={17} />Find Professionals</Link>
        <p className="px-3 pb-1 pt-4 text-xs font-bold uppercase tracking-wider text-mc-muted">Shop by category</p>
        {top.map(c => <Link key={c.id} href={categoryHref(db, c)} className={item}><Img src={c.image} alt="" sizes="32px" className="h-8 w-8 rounded-lg" />{c.name}</Link>)}
        <p className="px-3 pb-1 pt-4 text-xs font-bold uppercase tracking-wider text-mc-muted">More</p>
        {[['/products', 'All products'], ['/bulk-orders', 'Bulk orders'], ['/quote', 'Request a quote'], ['/planner', 'Project planner'], ['/compare', `Compare (${compare.length})`], ['/help', 'Help centre'], ['/login?as=supplier', 'Supplier login'], ['/login?as=contractor', 'Contractor login']].map(([h, l]) => <Link key={h} href={h} className={item}>{l}</Link>)}
        {user && <button onClick={() => { close(); void logout(); }} className={cx(item, 'text-mc-danger')}><LogOut size={17} />Sign out</button>}
      </nav>
    </Modal>

    <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-black/10 bg-white pb-[env(safe-area-inset-bottom)] text-[11px] font-medium md:hidden">
      {[{ h: '/', l: 'Home', i: Home }, { h: '/categories', l: 'Categories', i: LayoutGrid }, { h: '#ai', l: 'AI Help', i: Sparkles }, { h: '/compare', l: 'Compare', i: GitCompareArrows }, { h: user ? homeFor(user.role) : '/login', l: 'Account', i: UserRound }].map(n => {
        const cls = cx('relative flex h-16 flex-col items-center justify-center gap-1', path === n.h ? 'text-mc-ink' : 'text-mc-muted');
        const inner = <><span className={cx('rounded-full px-3 py-0.5', (path === n.h || n.h === '#ai') && 'bg-mc-yellow text-mc-ink')}><n.i size={19} /></span>{n.l}{n.h === '/compare' && compare.length > 0 && <span className="absolute right-4 top-1.5 rounded-full bg-mc-ink px-1.5 text-[10px] text-white">{compare.length}</span>}</>;
        return n.h === '#ai' ? <button key={n.h} onClick={() => openAi()} className={cls}>{inner}</button> : <Link key={n.h} href={n.h} aria-current={path === n.h ? 'page' : undefined} className={cls}>{inner}</Link>;
      })}
    </nav>
  </>;
}
