'use client';

// Seznam zakázek: filtr i hledání běží v prohlížeči, takže stránka neposkočí. Hledá se
// i mimo zvolený filtr, označené zakázky jdou hromadně odložit nebo uzavřít jako ztracené.

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { JOB_FILTERS, countJobs, jobFilter, jobLabel, matchesFilter, matchesSearch, type JobFilter, type JobSummary } from '@/lib/quotes/jobList';
import { stageLabel } from '@/lib/quotes/pipeline';
import Dialog, { confirmBtn, dangerBtn } from '../Dialog';
import { cardCls, fmtDateTime, ghostBtn, inputCls } from '../nabidky/ui';
import { submitWithoutReset, useToastAction } from '../nabidky/useToastAction';
import { bulkAction } from './crmActions';
import JobActions, { ReasonField } from './JobActions';
import { recallList, rememberList } from './listMemory';

const focusCls = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink';
const badge = 'inline-block rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap';

function plural(n: number, one: string, few: string, many: string) {
  return `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;
}

export default function JobList({ jobs, initialFilter, initialQuery }: { jobs: JobSummary[]; initialFilter: string; initialQuery: string }) {
  const [filter, setFilter] = useState<JobFilter>(jobFilter(initialFilter));
  const [q, setQ] = useState(initialQuery);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [bulk, setBulk] = useState(false);
  const search = useRef<HTMLInputElement>(null);

  const found = useMemo(() => jobs.filter((job) => matchesSearch(job, q)), [jobs, q]);
  const counts = useMemo(() => countJobs(found), [found]);
  const inFilter = found.filter((job) => matchesFilter(job, filter));
  const outside = q.trim() ? found.filter((job) => !matchesFilter(job, filter)) : [];
  const shown = [...inFilter, ...outside];
  const picked = shown.filter((job) => selected.has(job.id));

  const params = new URLSearchParams({ ...(filter !== 'aktivni' ? { filtr: filter } : {}), ...(q.trim() ? { q: q.trim() } : {}) }).toString();
  const url = `/sprava/zakazky${params ? `?${params}` : ''}`;
  useEffect(() => {
    if (`${location.pathname}${location.search}` !== url) window.history.replaceState(null, '', url);
  }, [url]);
  useEffect(() => {
    const memory = recallList();
    if (memory?.back) {
      rememberList({ ...memory, back: false });
      window.scrollTo(0, memory.y);
    }
    if (location.hash === '#job-search') search.current?.focus();
  }, []);

  const remember = () => rememberList({ url, ids: shown.map((job) => job.id), y: window.scrollY });
  const toggle = (id: number) => setSelected((prev) => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const check = (job: JobSummary) => (
    <input type="checkbox" checked={selected.has(job.id)} onChange={() => toggle(job.id)} aria-label={`Označit: ${job.customer_name ?? 'bez klienta'}, ${jobLabel(job)}`} className={`h-5 w-5 shrink-0 ${focusCls}`} />
  );
  const waiting = (job: JobSummary) => job.waiting === 1 && <span className={`${badge} bg-amber-100 text-amber-900`}>Čeká na nás</span>;
  const lastMessage = (job: JobSummary) => job.last_direction ? `${job.last_direction === 'in' ? 'Příchozí' : 'Odchozí'} · ${fmtDateTime(job.last_message_at)}` : 'Bez zpráv';

  const rows = (list: JobSummary[]) => (
    <>
      <ul className="space-y-3 lg:hidden">
        {list.map((job) => (
          <li key={job.id} className="rounded-2xl border border-neutral-dark/10 bg-white p-4 text-sm [overflow-wrap:anywhere]">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-8 items-center">{check(job)}</span>
              <Link prefetch={false} href={`/sprava/zakazky/${job.id}`} onClick={remember} className={`block min-w-0 flex-1 rounded ${focusCls}`}>
                <span className="block text-base font-bold">{job.customer_name ?? 'Bez klienta'}</span>
                <span className="mt-0.5 block text-neutral-dark/70">{jobLabel(job)}</span>
                {job.site_address && job.site_address !== jobLabel(job) && <span className="mt-0.5 block text-neutral-dark/70">{job.site_address}</span>}
              </Link>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className={`${badge} bg-neutral-light`}>{stageLabel(job.stage)}</span>
              {waiting(job)}
              <span className="text-xs text-neutral-dark/70">{lastMessage(job)}</span>
            </div>
            {job.next_step && <p className="mt-3 border-t border-neutral-dark/5 pt-3 font-medium"><span className="sr-only">Další krok: </span>{job.next_step}{job.next_step_at && <span className="text-primary-ink"> · {fmtDateTime(job.next_step_at)}</span>}</p>}
            <div className="mt-3"><JobActions job={job} onDetail /></div>
          </li>
        ))}
      </ul>
      <table className="hidden w-full table-fixed text-left text-sm lg:table">
        <colgroup><col className="w-10" /><col className="w-[25%]" /><col className="w-[14%]" /><col className="w-[15%]" /><col /><col className="w-[31%]" /></colgroup>
        <thead className="sr-only"><tr>{['Označit', 'Klient a zakázka', 'Stav', 'Poslední zpráva', 'Další krok', 'Akce'].map((label) => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{list.map((job) => (
          <tr key={job.id} className="border-b border-neutral-light align-top">
            <td className="py-4 pl-1">{check(job)}</td>
            <td className="p-3 [overflow-wrap:anywhere]">
              <Link prefetch={false} href={`/sprava/zakazky/${job.id}`} onClick={remember} className={`rounded font-bold text-primary-ink hover:underline ${focusCls}`}>{job.customer_name ?? 'Bez klienta'} · {jobLabel(job)}</Link>
              {job.site_address && job.site_address !== jobLabel(job) && <p className="mt-1 text-neutral-dark/70">{job.site_address}</p>}
            </td>
            <td className="p-3"><span className="block font-medium">{stageLabel(job.stage)}</span><span className="mt-1 block">{waiting(job)}</span></td>
            <td className="p-3 text-neutral-dark/70">{lastMessage(job)}</td>
            <td className="p-3 [overflow-wrap:anywhere]">{job.next_step ?? '—'}{job.next_step_at && <span className="block text-neutral-dark/70">{fmtDateTime(job.next_step_at)}</span>}</td>
            <td className="p-3"><div className="flex justify-end"><JobActions job={job} /></div></td>
          </tr>
        ))}</tbody>
      </table>
    </>
  );

  return (
    <section className={`${cardCls} max-lg:border-0 max-lg:bg-transparent max-lg:rounded-none max-lg:p-0`}>
      <div role="group" aria-label="Filtr zakázek" className="mb-5 flex flex-nowrap gap-2 overflow-x-auto py-1 sm:flex-wrap sm:overflow-visible">
        {(Object.entries(JOB_FILTERS) as [JobFilter, string][]).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => { setFilter(key); setSelected(new Set()); }}
            className={`inline-flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 py-2 text-sm font-bold sm:min-h-0 sm:rounded-lg ${focusCls} ${filter === key ? 'bg-neutral-dark text-white' : 'bg-white text-neutral-dark/80 hover:bg-primary/15 lg:bg-neutral-light'}`}>
            {label} <span className="tabular-nums">({counts[key]})</span>
          </button>
        ))}
      </div>
      <label htmlFor="job-search" className="mb-2 block text-sm font-bold">Hledat zakázku</label>
      <input ref={search} id="job-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Jméno, e-mail, telefon, místo nebo číslo nabídky" className={`${inputCls} ${focusCls} mb-5 scroll-mt-24`} />

      <div aria-live="polite" className="sr-only">{plural(inFilter.length, 'zakázka', 'zakázky', 'zakázek')}</div>
      {picked.length > 0 && (
        <div className="sticky top-2 z-30 mb-4 flex flex-wrap items-center gap-2 rounded-2xl bg-neutral-dark p-3 text-sm text-white shadow-lg">
          <strong className="mr-auto px-1">{plural(picked.length, 'zakázka označená', 'zakázky označené', 'zakázek označených')}</strong>
          <BulkSnooze ids={picked.map((job) => job.id)} onDone={() => setSelected(new Set())} />
          <button type="button" onClick={() => setBulk(true)} className={`${ghostBtn} min-h-11 !text-red-800`}>Ztraceno…</button>
          <button type="button" onClick={() => setSelected(new Set())} className="min-h-11 px-3 font-bold underline">Zrušit označení</button>
        </div>
      )}
      {bulk && <BulkLost ids={picked.map((job) => job.id)} onClose={() => setBulk(false)} onDone={() => { setBulk(false); setSelected(new Set()); }} />}

      {inFilter.length > 0 && rows(inFilter)}
      {inFilter.length === 0 && (
        <p className="py-4">{q.trim() ? <>Ve filtru „{JOB_FILTERS[filter]}“ hledání nic nenašlo.</> : 'V tomto filtru žádná zakázka není.'}</p>
      )}
      {outside.length > 0 && (
        <div className="mt-8">
          <h2 className="mb-3 font-bold">Nalezeno mimo filtr „{JOB_FILTERS[filter]}“ ({outside.length})</h2>
          {rows(outside)}
        </div>
      )}
    </section>
  );
}

function BulkSnooze({ ids, onDone }: { ids: number[]; onDone: () => void }) {
  const [formAction, pending] = useToastAction(bulkAction, onDone);
  return (
    <form onSubmit={submitWithoutReset(formAction)}>
      <input type="hidden" name="op" value="odlozit" />
      {ids.map((id) => <input key={id} type="hidden" name="job_id" value={id} />)}
      <button type="submit" disabled={pending} className={`${ghostBtn} min-h-11`}>{pending ? 'Odkládám…' : 'Odložit o týden'}</button>
    </form>
  );
}

function BulkLost({ ids, onClose, onDone }: { ids: number[]; onClose: () => void; onDone: () => void }) {
  const [formAction, pending] = useToastAction(bulkAction, onDone);
  return (
    <Dialog title="Označit jako ztracené" onClose={onClose}>
      <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
        <input type="hidden" name="op" value="ztraceno" />
        {ids.map((id) => <input key={id} type="hidden" name="job_id" value={id} />)}
        <p>{plural(ids.length, 'zakázka', 'zakázky', 'zakázek')} i s otevřenými nabídkami. Klientům nic neodejde a každou zakázku jde znovu otevřít.</p>
        <ReasonField />
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={pending} className={dangerBtn}>{pending ? 'Ukládám…' : 'Označit jako ztracené'}</button>
          <button type="button" onClick={onClose} className={`${confirmBtn} !bg-neutral-light !text-neutral-dark`}>Zrušit</button>
        </div>
      </form>
    </Dialog>
  );
}
