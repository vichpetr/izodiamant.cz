import Link from 'next/link';
import { cn } from '@/lib/utils';
import SignOutButton from './SignOutButton';
import { Toaster } from './toast';

const TABS = [
  { href: '/sprava/zakazky', label: 'Zakázky' },
  { href: '/sprava/zakaznici', label: 'Zákazníci' },
  { href: '/sprava/nabidky', label: 'Nabídky' },
  { href: '/sprava/prompty', label: 'AI prompty' },
  { href: '/sprava/clanky', label: 'Obsah pro FB' },
  { href: '/sprava/log', label: 'Audit log' },
] as const;

/** Horní lišta admin sekce se záložkami a odhlášením. */
export default function SpravaNav({ active, email, wide }: { active: (typeof TABS)[number]['href']; email?: string | null; wide?: boolean }) {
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
          <SignOutButton />
        </div>
      </div>
      <Toaster />
    </header>
  );
}
