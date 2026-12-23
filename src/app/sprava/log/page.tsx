import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { allowedEmails, safeAuth, isAllowed } from '@/auth';
import { cn } from '@/lib/utils';
import { getDB, listEmailLog } from '@/lib/db';
import type { EmailKind } from '@/lib/quotes/emailAudit';
import SpravaNav from '../SpravaNav';
import ActivityOverview from './ActivityOverview';

export const metadata: Metadata = {
  title: 'Audit log',
  robots: { index: false, follow: false },
};

function fmt(iso: string): string {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleString('cs-CZ', { timeZone: 'Europe/Prague' });
}

const KIND_LABELS: Record<EmailKind, string> = {
  nabidka: 'Nabídka',
  pripominka: 'Připomínka',
  podekovani: 'Poděkování',
  odpoved: 'Odpověď',
  poptavka: 'Poptávka z webu',
  potvrzeni: 'Potvrzení',
  zprava: 'E-mail', rozesilka: 'Rozesílka',
};

const VIEWS = [
  { key: 'emaily', href: '/sprava/log', label: 'Odeslané e-maily' },
  { key: 'cas', href: '/sprava/log?pohled=cas', label: 'Přihlášení a čas' },
];

export default async function LogPage({ searchParams }: { searchParams: Promise<{ pohled?: string }> }) {
  const session = await safeAuth();
  if (!session?.user || !isAllowed(session.user.email)) redirect('/sprava/prihlaseni');

  const view = (await searchParams).pohled === 'cas' ? 'cas' : 'emaily';
  const rows = view === 'emaily' ? await listEmailLog() : [];

  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/log" email={session.user.email} />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        <nav aria-label="Audit log" className="mb-4 flex flex-wrap gap-2">
          {VIEWS.map((v) => (
            <Link
              key={v.key}
              href={v.href}
              prefetch={false}
              aria-current={view === v.key ? 'page' : undefined}
              className={cn(
                'min-h-11 inline-flex items-center rounded-xl px-4 text-sm font-bold',
                view === v.key ? 'bg-neutral-dark text-white' : 'bg-white text-neutral-dark/70 border border-neutral-dark/10 hover:text-neutral-dark',
              )}
            >
              {v.label}
            </Link>
          ))}
        </nav>
        {view === 'cas' ? (
          <ActivityOverview db={getDB()} admins={allowedEmails()} />
        ) : (
        <section className="bg-white rounded-3xl shadow-sm border border-neutral-dark/5 p-6 sm:p-8">
          <h1 className="text-lg font-black uppercase italic text-neutral-dark mb-6">
            Odeslané e-maily <span className="text-neutral-dark/30 text-sm">({rows.length})</span>
          </h1>

          {rows.length === 0 ? (
            <p className="text-neutral-dark/50 font-medium">Zatím nebyl odeslán žádný e-mail.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[10px] font-black uppercase tracking-widest text-neutral-dark/40 border-b border-neutral-light">
                    <th className="py-3 pr-4">Kdy</th>
                    <th className="py-3 pr-4">Komu</th>
                    <th className="py-3 pr-4">Typ</th>
                    <th className="py-3 pr-4">Předmět</th>
                    <th className="py-3 pr-4">Stav</th>
                    <th className="py-3 pr-4">Odeslal</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-neutral-light/60 align-top">
                      <td className="py-3 pr-4 text-neutral-dark/70 whitespace-nowrap">{fmt(r.sent_at)}</td>
                      <td className="py-3 pr-4 text-neutral-dark/70">{r.to_email}</td>
                      <td className="py-3 pr-4 text-neutral-dark/70 whitespace-nowrap">{r.kind ? KIND_LABELS[r.kind] ?? r.kind : '—'}</td>
                      <td className="py-3 pr-4 text-neutral-dark/70">
                        {r.subject}
                        {r.job_id != null && (
                          <Link href={`/sprava/zakazky/${r.job_id}`} className="block text-xs underline mt-1">
                            Zakázka #{r.job_id}
                          </Link>
                        )}
                      </td>
                      <td className="py-3 pr-4">
                        {r.status === 'sent' ? (
                          <span className="text-green-600 font-bold text-xs">Odesláno</span>
                        ) : (
                          <div>
                            <span className="text-red-500 font-bold text-xs">Chyba</span>
                            {r.error && <p className="text-red-500 text-xs mt-1 whitespace-pre-wrap break-words">{r.error}</p>}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-neutral-dark/50 text-xs">{r.sent_by}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        )}
      </div>
    </main>
  );
}
