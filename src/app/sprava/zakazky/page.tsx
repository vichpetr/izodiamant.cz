import type { Metadata } from 'next';
import Link from 'next/link';
import { getDB } from '@/lib/db';
import { stageLabel } from '@/lib/quotes/pipeline';
import { JOB_FILTERS, JOB_LIST_LIMIT, countJobs, jobFilter, listJobs, type JobFilter } from '@/lib/quotes/timeline';
import { listCustomerOptions } from '@/lib/quotesDb';
import { getWorkerStatus } from '@/lib/quotesWorker';
import SpravaNav from '../SpravaNav';
import MobileListCard from '../MobileListCard';
import { createQuoteAction } from '../nabidky/actions';
import DailyWork from '../nabidky/DailyWork';
import NewQuoteModal from '../nabidky/NewQuoteModal';
import { cardCls, fmtDateTime, ghostBtn, inputCls } from '../nabidky/ui';
import { uiFlag } from '../uiFlag';
import { requireAdmin } from './auth';

export const metadata: Metadata = { title: 'Zakázky', robots: { index: false, follow: false } };

const focusCls = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink';

export default async function ZakazkyPage({ searchParams }: { searchParams: Promise<{ filtr?: string; q?: string }> }) {
  const email = await requireAdmin(true);
  const params = await searchParams;
  const filter = jobFilter(params.filtr);
  const q = params.q?.trim() ?? '';
  const db = getDB();
  const nova = await uiFlag(email, 'novaSprava');
  const [jobs, counts, customers, status] = await Promise.all([
    db ? listJobs(db, { filter, q }) : [], db ? countJobs(db, q) : null,
    nova ? listCustomerOptions() : [], nova ? getWorkerStatus() : null,
  ]);
  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/zakazky" email={email} />
      <div className={`max-w-screen-2xl mx-auto px-4 sm:px-6 py-10 space-y-6 ${nova ? 'max-sm:pb-[calc(160px+env(safe-area-inset-bottom))]' : ''}`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-black uppercase italic">Zakázky</h1>
          {nova && <div className="flex items-center gap-3">
            <Link
              href="/sprava/nabidky"
              prefetch={false}
              className={`text-[11px] font-black uppercase tracking-widest px-3 py-2 rounded-lg bg-white border border-neutral-dark/10 text-neutral-dark/70 hover:text-neutral-dark max-sm:min-h-11 max-sm:inline-flex max-sm:items-center ${focusCls}`}
            >
              Všechny nabídky
            </Link>
            <NewQuoteModal customers={customers} action={createQuoteAction} mobileFloating />
          </div>}
        </div>
        {nova && <div className="space-y-6 max-sm:hidden"><DailyWork status={status} /></div>}
        {!db && <p role="status">Databáze není připojená. Zakázky nyní nelze načíst.</p>}
        <section className={`${cardCls} ${nova ? 'max-sm:bg-transparent max-sm:border-0 max-sm:rounded-none max-sm:p-0' : ''}`}>
          <nav aria-label="Filtr zakázek" className={`flex gap-2 mb-5 ${nova ? 'flex-nowrap overflow-x-auto py-1 sm:flex-wrap sm:overflow-visible sm:py-0' : 'flex-wrap'}`}>
            {(Object.entries(JOB_FILTERS) as [JobFilter, string][]).map(([key, label]) => (
              <Link prefetch={false} key={key} href={`/sprava/zakazky?${new URLSearchParams({ filtr: key, ...(q ? { q } : {}) })}`}
                aria-current={filter === key ? 'page' : undefined}
                className={`rounded-lg px-3 py-2 text-sm font-bold ${nova ? 'max-sm:rounded-full max-sm:shrink-0 max-sm:whitespace-nowrap max-sm:min-h-11 max-sm:inline-flex max-sm:items-center max-sm:gap-1' : ''} ${focusCls} ${filter === key ? 'bg-neutral-dark text-white' : `bg-neutral-light text-neutral-dark/80 hover:bg-primary/15 ${nova ? 'max-sm:bg-white' : ''}`}`}>
                {label} <span className="tabular-nums">({counts?.[key] ?? 0})</span>
              </Link>
            ))}
          </nav>
          <form action="/sprava/zakazky" method="get" className="flex flex-wrap items-end gap-3 mb-5">
            <input type="hidden" name="filtr" value={filter} />
            <div className={`flex-1 min-w-0 basis-64 ${nova ? 'max-sm:basis-full' : ''}`}>
              <label htmlFor="job-search" className="block text-sm font-bold mb-2">Hledat zakázku</label>
              <input id="job-search" type="search" name="q" defaultValue={q} placeholder="Jméno klienta, zakázka nebo adresa" className={`${inputCls} ${focusCls}`} />
            </div>
            <button type="submit" className={`${ghostBtn} ${nova ? 'max-sm:min-h-11' : ''} ${focusCls}`}>Hledat</button>
            {q && <Link prefetch={false} href={`/sprava/zakazky?filtr=${filter}`} className={`${ghostBtn} ${nova ? 'max-sm:min-h-11 max-sm:inline-flex max-sm:items-center' : ''} ${focusCls}`}>Zrušit hledání</Link>}
          </form>
          <p className="text-sm text-neutral-dark/60 mb-4">Nejvýše {JOB_LIST_LIMIT} zakázek. Nejdříve ty, které čekají na naši odpověď, potom podle poslední aktivity.</p>
          {jobs.length === 0 ? <p>Žádné zakázky pro tento výběr.</p> : (
            <>
            {nova && <ul className="space-y-3 sm:hidden" aria-label="Zakázky">
              {jobs.map((job) => (
                <li key={job.id}>
                  <MobileListCard href={`/sprava/zakazky/${job.id}`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h2 className="min-w-0 text-base font-bold">{job.customer_name ?? 'Bez klienta'}</h2>
                      {job.waiting === 1 && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">Čeká na nás</span>}
                    </div>
                    <p className="mt-1 text-neutral-dark/70">{job.title ?? `Zakázka #${job.id}`}</p>
                    {job.site_address && <p className="mt-1 text-neutral-dark/70">{job.site_address}</p>}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-neutral-light px-3 py-1 text-xs font-bold">{stageLabel(job.stage)}</span>
                      <span className="text-xs text-neutral-dark/70">{job.last_direction ? `${job.last_direction === 'in' ? 'Příchozí' : 'Odchozí'} · ${fmtDateTime(job.last_message_at)}` : 'Bez zpráv'}</span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 border-t border-neutral-dark/5 pt-3">
                      <p className="font-medium"><span className="sr-only">Další krok: </span>{job.next_step ?? 'Další krok není zadaný'}</p>
                      {job.next_step_at && <span className="font-bold text-primary-ink">{fmtDateTime(job.next_step_at)}</span>}
                    </div>
                  </MobileListCard>
                </li>
              ))}
            </ul>}
            <div className={`overflow-x-auto ${nova ? 'hidden sm:block' : ''}`}>
              <table className="w-full text-sm text-left">
                <thead><tr className="border-b border-neutral-light">
                  {['Klient / zakázka', 'Stav', 'Poslední zpráva', 'Další krok', 'Odpověď'].map((label) => <th key={label} className="p-3">{label}</th>)}
                </tr></thead>
                <tbody>{jobs.map((job) => (
                  <tr key={job.id} className="border-b border-neutral-light align-top">
                    <td className="p-3">
                      <Link prefetch={false} href={`/sprava/zakazky/${job.id}`} className={`rounded font-bold text-primary-ink hover:underline ${focusCls}`}>{job.customer_name ?? 'Bez klienta'} · {job.title ?? `Zakázka #${job.id}`}</Link>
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
            </>
          )}
        </section>
      </div>
    </main>
  );
}
