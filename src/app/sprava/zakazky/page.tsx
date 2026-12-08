import type { Metadata } from 'next';
import Link from 'next/link';
import { getDB } from '@/lib/db';
import { stageLabel } from '@/lib/quotes/pipeline';
import { JOB_LIST_LIMIT, listJobs } from '@/lib/quotes/timeline';
import { listCustomerOptions } from '@/lib/quotesDb';
import { getWorkerStatus } from '@/lib/quotesWorker';
import SpravaNav from '../SpravaNav';
import { createQuoteAction } from '../nabidky/actions';
import DailyWork from '../nabidky/DailyWork';
import NewQuoteModal from '../nabidky/NewQuoteModal';
import { cardCls, fmtDateTime } from '../nabidky/ui';
import { uiFlag } from '../uiFlag';
import { requireAdmin } from './auth';

export const metadata: Metadata = { title: 'Zakázky', robots: { index: false, follow: false } };

export default async function ZakazkyPage() {
  const email = await requireAdmin(true);
  const db = getDB();
  const nova = await uiFlag(email, 'novaSprava');
  const [jobs, customers, status] = await Promise.all([db ? listJobs(db) : [], nova ? listCustomerOptions() : [], nova ? getWorkerStatus() : null]);
  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/zakazky" email={email} wide />
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-black uppercase italic">Zakázky</h1>
          {nova && <div className="flex items-center gap-3">
            <Link
              href="/sprava/nabidky"
              className="text-[11px] font-black uppercase tracking-widest px-3 py-2 rounded-lg bg-white border border-neutral-dark/10 text-neutral-dark/70 hover:text-neutral-dark"
            >
              Všechny nabídky
            </Link>
            <NewQuoteModal customers={customers} action={createQuoteAction} />
          </div>}
        </div>
        {nova && <DailyWork status={status} />}
        {!db && <p role="status">Databáze není připojená. Zakázky nyní nelze načíst.</p>}
        <section className={cardCls}>
          <p className="text-sm text-neutral-dark/60 mb-4">Nejvýše {JOB_LIST_LIMIT} zakázek. Nejdříve ty, které čekají na naši odpověď, potom podle poslední aktivity.</p>
          {jobs.length === 0 ? <p>Zatím žádné zakázky.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead><tr className="border-b border-neutral-light">
                  {['Klient / zakázka', 'Stav', 'Poslední zpráva', 'Další krok', 'Odpověď'].map((label) => <th key={label} className="p-3">{label}</th>)}
                </tr></thead>
                <tbody>{jobs.map((job) => (
                  <tr key={job.id} className="border-b border-neutral-light align-top">
                    <td className="p-3">
                      <Link href={`/sprava/zakazky/${job.id}`} className="font-bold text-primary-ink hover:underline">{job.customer_name ?? 'Bez klienta'} · {job.title ?? `Zakázka #${job.id}`}</Link>
                      {job.site_address && <p className="mt-1 text-neutral-dark/60">{job.site_address}</p>}
                    </td>
                    <td className="p-3">{stageLabel(job.stage)}</td>
                    <td className="p-3">{job.last_direction ? `${fmtDateTime(job.last_message_at)} · ${job.last_direction === 'in' ? 'Příchozí' : 'Odchozí'}` : 'Bez zpráv'}</td>
                    <td className="p-3">{job.next_step ?? '—'}{job.next_step_at && <p className="text-neutral-dark/60">{fmtDateTime(job.next_step_at)}</p>}</td>
                    <td className="p-3">{job.waiting === 1 && <span className="inline-block rounded-full bg-amber-100 px-3 py-1 font-bold text-amber-900 whitespace-nowrap">Čeká na nás</span>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
