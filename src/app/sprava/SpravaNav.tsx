import Link from 'next/link';
import { getDB } from '@/lib/db';
import { UI_FLAGS, getUiFlags, type UiFlagDef } from '@/lib/uiFlags';
import { cn } from '@/lib/utils';
import { setUiFlagAction } from './actions';
import SignOutButton from './SignOutButton';
import { Toaster } from './toast';
import UiFlagsMenu from './UiFlagsMenu';

const TABS = [
  { href: '/sprava/zakazky', label: 'Zakázky' },
  { href: '/sprava/zakaznici', label: 'Zákazníci' },
  { href: '/sprava/cenik', label: 'Ceník' },
  { href: '/sprava/statistiky', label: 'Statistiky' },
  { href: '/sprava/prompty', label: 'AI prompty' },
  { href: '/sprava/clanky', label: 'Obsah pro FB' },
  { href: '/sprava/log', label: 'Audit log' },
] as const;

/** Horní lišta admin sekce se záložkami a odhlášením. */
export default async function SpravaNav({ active, email, wide }: { active: (typeof TABS)[number]['href']; email?: string | null; wide?: boolean }) {
  const flags = await getUiFlags(getDB(), email);
  const options = Object.entries(UI_FLAGS as Record<string, UiFlagDef>).map(([flag, def]) => ({ flag, ...def, on: flags[flag] ?? false }));
  return (
    <header className="bg-neutral-dark text-white">
      <div className={cn(wide ? 'max-w-screen-2xl' : 'max-w-6xl', 'mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4')}>
        <div className="flex flex-wrap items-center gap-6">
          <div className="font-black uppercase tracking-tighter">
            IZO<span className="text-primary">DIAMANT</span>
          </div>
          <nav className="flex flex-wrap items-center gap-1">
            {TABS.map((t) => (
              <Link
                key={t.href}
                href={t.href}
                className={cn(
                  'text-xs font-black uppercase tracking-widest px-3 py-2 rounded-lg transition-colors',
                  active === t.href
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
