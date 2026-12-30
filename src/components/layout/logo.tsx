import Link from 'next/link';

export function Logo({ dark, href = '/' }: { dark?: boolean; href?: string }) {
  return <Link href={href} className="flex shrink-0 items-center gap-2" aria-label="MaterialsCart home">
    <svg width="38" height="38" viewBox="0 0 40 40" aria-hidden><rect width="40" height="40" rx="10" fill="#FDA900" /><path d="M9 29V12l11 10 11-10v17" fill="none" stroke="#171717" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" /></svg>
    <span className="leading-tight"><span className={`block text-[20px] font-extrabold tracking-tight ${dark ? 'text-white' : ''}`}>Materials<span className={dark ? 'text-mc-yellow' : 'text-[#D98F00]'}>Cart</span></span><span className={`hidden text-[10px] font-medium sm:block ${dark ? 'text-neutral-400' : 'text-mc-muted'}`}>Build smarter. Buy better.</span></span>
  </Link>;
}
