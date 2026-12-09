'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

const focusCls = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

export default function SpravaTabletMenu({ active, label, links, email, children }: {
  active: string;
  label?: string;
  links: readonly { href: string; label: string }[];
  email?: string | null;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    const small = window.matchMedia('(min-width: 640px)');
    const desktop = window.matchMedia('(min-width: 1280px)');
    const closeOutsideTablet = () => { if (!small.matches || desktop.matches) setOpen(false); };
    small.addEventListener('change', closeOutsideTablet);
    desktop.addEventListener('change', closeOutsideTablet);
    return () => {
      small.removeEventListener('change', closeOutsideTablet);
      desktop.removeEventListener('change', closeOutsideTablet);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        button.current?.focus();
      }
    };
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOnOutsideClick);
    };
  }, [open]);

  return (
    <div ref={container} className="hidden min-w-0 flex-1 items-center justify-between gap-4 sm:flex xl:hidden">
      <span className="truncate text-xs font-black uppercase tracking-widest text-primary">{label}</span>
      <button ref={button} type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((value) => !value)} className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-white/10 px-3 text-xs font-black uppercase tracking-widest hover:bg-white/20 ${focusCls}`}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
        Menu
      </button>
      <div id={panelId} hidden={!open} className="absolute inset-x-0 top-full z-30 border-t border-white/10 bg-neutral-dark shadow-xl">
        <div className="mx-auto max-w-screen-2xl px-6 py-4">
          <nav aria-label="Hlavní navigace správy" className="space-y-1 border-b border-white/10 pb-3">
            {links.map((link) => (
              <Link key={link.href} href={link.href} prefetch={false} aria-current={active === link.href ? 'page' : undefined} onClick={() => setOpen(false)} className={`flex min-h-11 items-center rounded-lg px-3 text-xs font-black uppercase tracking-widest transition-colors ${focusCls} ${active === link.href ? 'bg-white/10 text-primary' : 'text-white/60 hover:bg-white/10 hover:text-white'}`}>
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="pt-3">
            {email && <p className="break-all px-3 py-2 text-xs text-white/60">{email}</p>}
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
