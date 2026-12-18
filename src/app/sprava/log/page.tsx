import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { safeAuth, isAllowed } from '@/auth';
import { listEmailLog } from '@/lib/db';
import type { EmailKind } from '@/lib/quotes/emailAudit';
import SpravaNav from '../SpravaNav';

export const metadata: Metadata = {
  title: 'Audit log e-mailů',
  robots: { index: false, follow: false },
};

function fmt(iso: string): string {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleString('cs-CZ');
}

const KIND_LABELS: Record<EmailKind, string> = {
  nabidka: 'Nabídka',
  pripominka: 'Připomínka',
  podekovani: 'Poděkování',
  odpoved: 'Odpověď',
  poptavka: 'Poptávka z webu',
  potvrzeni: 'Potvrzení',
  rozesilka: 'Rozesílka',
};

export default async function LogPage() {
  const session = await safeAuth();
  if (!session?.user || !isAllowed(session.user.email)) redirect('/sprava/prihlaseni');

  const rows = await listEmailLog();

  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/log" email={session.user.email} />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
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
      </div>
    </main>
  );
}
