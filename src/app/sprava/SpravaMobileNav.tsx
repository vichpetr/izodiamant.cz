'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SpravaTab } from './SpravaNav';

const TABS = [
  { href: '/sprava/dnes', label: 'Dnes' },
  { href: '/sprava/zakazky', label: 'Zakázky' },
  { href: '/sprava/zakaznici', label: 'Zákazníci' },
] as const;

const focusCls = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink';

export default function SpravaMobileNav({ active, links, children }: {
  active: SpravaTab;
  links: readonly { href: string; label: string }[];
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const moreActive = links.some((link) => link.href === active);
  const tabClass = (selected: boolean) => `flex min-h-[72px] min-w-11 flex-col items-center justify-center gap-2 rounded-lg text-xs ${focusCls} ${selected ? 'font-black text-neutral-dark' : 'font-bold text-neutral-dark/70 hover:bg-neutral-light'}`;

  useEffect(() => {
    const media = window.matchMedia('(min-width: 640px)');
    const closeOnDesktop = () => { if (media.matches) dialog.current?.close(); };
    media.addEventListener('change', closeOnDesktop);
    return () => media.removeEventListener('change', closeOnDesktop);
  }, []);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [open]);

  return (
    <div className="sprava-bottom-nav sm:hidden">
      <nav aria-label="Hlavní navigace správy" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-neutral-dark/10 bg-white pb-[env(safe-area-inset-bottom)] text-neutral-dark">
        {TABS.map((tab) => {
          const selected = active === tab.href || (active === '/sprava/nabidky' && tab.href === '/sprava/zakazky');
          return <Link key={tab.href} prefetch={false} href={tab.href} aria-current={selected ? 'page' : undefined} className={tabClass(selected)}>
            <span aria-hidden="true" className={`h-1 w-6 rounded-full ${selected ? 'bg-primary' : 'bg-transparent'}`} />
            {tab.label}
          </Link>;
        })}
        <button type="button" className={tabClass(moreActive || open)} aria-expanded={open} aria-haspopup="dialog" aria-controls="sprava-more" onClick={() => { dialog.current?.showModal(); setOpen(true); }}>
          <span aria-hidden="true" className={`h-1 w-6 rounded-full ${moreActive || open ? 'bg-primary' : 'bg-transparent'}`} />
          Více
        </button>
      </nav>
      <dialog ref={dialog} id="sprava-more" aria-labelledby="sprava-more-title" onClose={() => setOpen(false)} onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }} className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-3xl bg-neutral-dark p-0 text-white backdrop:bg-black/50">
        <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mb-2 flex items-center justify-between gap-4">
            <h2 id="sprava-more-title" className="font-black uppercase tracking-widest">Více</h2>
            <button type="button" autoFocus onClick={() => dialog.current?.close()} aria-label="Zavřít další sekce" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
            </button>
          </div>
          <nav aria-label="Další sekce správy" className="mb-2 border-b border-white/10 pb-2">
            {links.map((link) => <Link key={link.href} prefetch={false} href={link.href} aria-current={active === link.href ? 'page' : undefined} onClick={() => dialog.current?.close()} className={`flex min-h-11 items-center rounded-lg px-3 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${active === link.href ? 'bg-white/10 text-primary' : 'text-white/80 hover:bg-white/10'}`}>{link.label}</Link>)}
          </nav>
          {children}
        </div>
      </dialog>
    </div>
  );
}
