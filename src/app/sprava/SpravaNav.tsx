import Link from 'next/link';
import { getDB } from '@/lib/db';
import { UI_FLAGS, getUiFlags, type UiFlagDef } from '@/lib/uiFlags';
import { cn } from '@/lib/utils';
import { setUiFlagAction } from './actions';
import SignOutButton from './SignOutButton';
import { Toaster } from './toast';
import UiFlagsMenu from './UiFlagsMenu';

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

export type SpravaTab = (typeof NEW_TABS)[number]['href'] | (typeof OLD_TABS)[number]['href'];

/** Horní lišta admin sekce se záložkami a odhlášením. */
export default async function SpravaNav({ active, email, wide }: { active: SpravaTab; email?: string | null; wide?: boolean }) {
  const flags = await getUiFlags(getDB(), email);
  const tabs: readonly { href: SpravaTab; label: string }[] = flags.novaSprava ? NEW_TABS : OLD_TABS;
  // Zakázky a ceník nemají v původním rozložení vlastní záložku – patří pod Nabídky.
  const current = tabs.some((t) => t.href === active) ? active : '/sprava/nabidky';
  const options = Object.entries(UI_FLAGS as Record<string, UiFlagDef>).map(([flag, def]) => ({ flag, ...def, on: flags[flag] ?? false }));
  return (
    <header className="bg-neutral-dark text-white">
      <div className={cn(wide ? 'max-w-screen-2xl' : 'max-w-6xl', 'mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4')}>
        <div className="flex flex-wrap items-center gap-6">
          <div className="font-black uppercase tracking-tighter">
            IZO<span className="text-primary">DIAMANT</span>
          </div>
          <nav className="flex flex-wrap items-center gap-1">
            {tabs.map((t) => (
              <Link
                key={t.href}
                href={t.href}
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
        <div className="flex items-center gap-4">
          {email && <span className="text-xs text-white/40 hidden sm:inline">{email}</span>}
          <UiFlagsMenu options={options} action={setUiFlagAction} />
          <SignOutButton />
        </div>
      </div>
      <Toaster />
    </header>
  );
}
