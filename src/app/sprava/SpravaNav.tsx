import Link from 'next/link';
import { getDB } from '@/lib/db';
import { UI_FLAGS, getUiFlags } from '@/lib/uiFlags';
import { cn } from '@/lib/utils';
import { setUiFlagAction } from './actions';
import ActivityTracker from './ActivityTracker';
import SignOutButton from './SignOutButton';
import { Toaster } from './toast';
import UiFlagsMenu from './UiFlagsMenu';
import SpravaMobileNav from './SpravaMobileNav';
import SpravaTabletMenu from './SpravaTabletMenu';

const TABS = [
  { href: '/sprava/dnes', label: 'Dnes' },
  { href: '/sprava/zakazky', label: 'Zakázky' },
  { href: '/sprava/zakaznici', label: 'Zákazníci' },
  { href: '/sprava/cenik', label: 'Ceník' },
  { href: '/sprava/statistiky', label: 'Statistiky' },
  { href: '/sprava/prompty', label: 'AI prompty' },
  { href: '/sprava/clanky', label: 'Články' },
  { href: '/sprava/log', label: 'Audit log' },
] as const;

export type SpravaTab = (typeof TABS)[number]['href'];

export default async function SpravaNav({ active, email }: { active: SpravaTab; email?: string | null }) {
  const flags = await getUiFlags(getDB(), email);
  const options = Object.entries(UI_FLAGS).map(([flag, def]) => ({ flag, ...def, on: flags[flag] ?? false }));
  return (
    <header className="relative bg-neutral-dark text-white" data-sprava-mobile-nav="">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-5 py-3.5 flex flex-wrap sm:flex-nowrap xl:flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-5">
          <div className="font-black uppercase">
            IZO<span className="text-primary">DIAMANT</span>
          </div>
          <nav className=" items-center gap-1 hidden xl:flex">
            {TABS.map((t) => (
              <Link
                key={t.href}
                href={t.href}
                prefetch={false}
                className={cn(
                  'inline-flex min-h-11 items-center whitespace-nowrap rounded-[9px] px-3 text-sm font-bold transition-colors',
                  active === t.href
                    ? 'bg-white/10 text-primary'
                    : 'text-white/70 hover:text-white',
                )}
              >
                {t.label}
              </Link>
            ))}
          </nav>
        </div>
        <SpravaTabletMenu active={active} label={TABS.find((tab) => tab.href === active)?.label} links={TABS} email={email}>
          <UiFlagsMenu options={options} action={setUiFlagAction} mobile />
          <SignOutButton className="min-h-11 w-full rounded-lg px-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" />
        </SpravaTabletMenu>
        <Link prefetch={false} href="/sprava/zakazky#job-search" aria-label="Hledat zakázku" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-white/10 sm:hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
        </Link>
        <div className="items-center gap-4 hidden xl:flex">
          {email && <span className="hidden max-w-40 truncate text-xs text-white/60 sm:inline">{email}</span>}
          <UiFlagsMenu options={options} action={setUiFlagAction} />
          <SignOutButton />
        </div>
      </div>
      <SpravaMobileNav active={active} links={TABS.slice(3)}>
        <UiFlagsMenu options={options} action={setUiFlagAction} mobile />
        <SignOutButton className="min-h-11 w-full rounded-lg px-3 text-left" />
      </SpravaMobileNav>
      <Toaster />
      <ActivityTracker />
    </header>
  );
}
