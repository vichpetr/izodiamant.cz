import Link from 'next/link';
import { getDB } from '@/lib/db';
import { UI_FLAGS, getUiFlags, type UiFlagDef } from '@/lib/uiFlags';
import { cn } from '@/lib/utils';
import { setUiFlagAction } from './actions';
import SignOutButton from './SignOutButton';
import { Toaster } from './toast';
import UiFlagsMenu from './UiFlagsMenu';
import SpravaMobileNav from './SpravaMobileNav';

const SHARED_TABS = [
  { href: '/sprava/prompty', label: 'AI prompty' },
  { href: '/sprava/clanky', label: 'Obsah pro FB' },
  { href: '/sprava/log', label: 'Audit log' },
] as const;

const NEW_TABS = [
  { href: '/sprava/zakazky', label: 'Zakázky' },
  { href: '/sprava/zakaznici', label: 'Zákazníci' },
  { href: '/sprava/cenik', label: 'Ceník' },
  { href: '/sprava/statistiky', label: 'Statistiky' },
  ...SHARED_TABS,
] as const;

const OLD_TABS = [
  { href: '/sprava/zakaznici', label: 'Zákazníci' },
  { href: '/sprava/nabidky', label: 'Nabídky' },
  { href: '/sprava/statistiky', label: 'Statistiky' },
  ...SHARED_TABS,
] as const;

export type SpravaTab = (typeof NEW_TABS)[number]['href'] | (typeof OLD_TABS)[number]['href'] | '/sprava/dnes';

export default async function SpravaNav({ active, email }: { active: SpravaTab; email?: string | null }) {
  const flags = await getUiFlags(getDB(), email);
  const tabs: readonly { href: SpravaTab; label: string }[] = flags.novaSprava ? NEW_TABS : OLD_TABS;
  // Zakázky a ceník nemají v původním rozložení vlastní záložku – patří pod Nabídky.
  const current = active === '/sprava/dnes' ? '/sprava/zakazky' : tabs.some((t) => t.href === active) ? active : '/sprava/nabidky';
  const options = Object.entries(UI_FLAGS as Record<string, UiFlagDef>).map(([flag, def]) => ({ flag, ...def, on: flags[flag] ?? false }));
  return (
    <header className="bg-neutral-dark text-white" data-sprava-mobile-nav={flags.novaSprava ? '' : undefined}>
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6">
          <div className="font-black uppercase tracking-tighter">
            IZO<span className="text-primary">DIAMANT</span>
          </div>
          <nav className={cn('flex-wrap items-center gap-1', flags.novaSprava ? 'hidden sm:flex' : 'flex')}>
            {tabs.map((t) => (
              <Link
                key={t.href}
                href={t.href}
                prefetch={false}
                className={cn(
                  'text-xs font-black uppercase tracking-widest px-3 py-2 rounded-lg transition-colors',
                  current === t.href
                    ? 'bg-white/10 text-primary'
                    : 'text-white/60 hover:text-white',
                )}
              >
                {t.label}
              </Link>
            ))}
          </nav>
        </div>
        {flags.novaSprava && (
          <Link prefetch={false} href="/sprava/zakazky#job-search" aria-label="Hledat zakázku" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-white/10 sm:hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
          </Link>
        )}
        <div className={cn('items-center gap-4', flags.novaSprava ? 'hidden sm:flex' : 'flex')}>
          {email && <span className="text-xs text-white/40 hidden sm:inline">{email}</span>}
          <UiFlagsMenu options={options} action={setUiFlagAction} />
          <SignOutButton />
        </div>
      </div>
      {flags.novaSprava && (
        <SpravaMobileNav active={active} links={NEW_TABS.slice(2)}>
          <UiFlagsMenu options={options} action={setUiFlagAction} mobile />
          <SignOutButton className="min-h-11 w-full rounded-lg px-3 text-left" />
        </SpravaMobileNav>
      )}
      <Toaster />
    </header>
  );
}
