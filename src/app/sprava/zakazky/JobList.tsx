'use client';

// Seznam zakázek: filtr i hledání běží v prohlížeči, takže stránka neposkočí. Hledá se
// i mimo zvolený filtr, označené zakázky jdou hromadně připomenout později nebo uzavřít jako ztracené.

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { JOB_FILTERS, countJobs, fmtDate, jobFilter, jobLabel, jobNote, jobSite, matchesFilter, matchesSearch, searchKey, type JobFilter, type JobSummary } from '@/lib/quotes/jobList';
import { QUOTE_STATUSES, type QuoteStatus } from '@/lib/quotes/model';
import { stageLabel } from '@/lib/quotes/pipeline';
import Dialog, { DialogFoot, confirmBtn, dangerBtn } from '../Dialog';
import { cardCls, ghostBtn, inputCls, linkCls, mutedCls } from '../nabidky/ui';
import { submitWithoutReset, useToastAction } from '../nabidky/useToastAction';
import { bulkAction } from './crmActions';
import JobActions, { ReasonField, RemindField } from './JobActions';
import Pills from './Pills';
import { recallList, rememberList } from './listMemory';

const barBtn = `${ghostBtn} !bg-white/10 !text-white hover:!bg-white/20`;
const focusCls = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink';

const gridCls = 'gap-x-3.5 xl:grid-cols-[26px_minmax(0,1.1fr)_minmax(0,1.5fr)_minmax(0,1.3fr)_92px_100px_minmax(0,1.35fr)_200px]';
const cellCls = 'col-start-2 min-w-0 text-[15px] [overflow-wrap:anywhere] xl:col-start-auto';

/** Popisek sloupce na mobilu; na počítači je v záhlaví. */
function Label({ children }: { children: string }) {
  return <span className="mr-1 text-neutral-dark/70 xl:sr-only">{children}</span>;
}

function plural(n: number, one: string, few: string, many: string) {
  return `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;
}

/** Zvýrazní hledaný text bez ohledu na diakritiku. */
function Mark({ text, q }: { text: string; q: string }) {
  const word = searchKey(q);
  const start = word ? [...text].map((c) => searchKey(c) || c).join('').indexOf(word) : -1;
  if (start < 0) return <>{text}</>;
  return <>{text.slice(0, start)}<mark className="bg-primary/40 text-inherit">{text.slice(start, start + word.length)}</mark>{text.slice(start + word.length)}</>;
}

export default function JobList({ jobs, now, initialFilter, initialQuery }: { jobs: JobSummary[]; now: string; initialFilter: string; initialQuery: string }) {
  const [filter, setFilter] = useState<JobFilter>(jobFilter(initialFilter));
  const [q, setQ] = useState(initialQuery);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [bulk, setBulk] = useState<'odlozit' | 'ztraceno' | null>(null);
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
    <input type="checkbox" checked={selected.has(job.id)} onChange={() => toggle(job.id)} aria-label={`Označit: ${job.customer_name ?? 'bez klienta'}, ${jobLabel(job)}`} className={`h-5 w-5 shrink-0 accent-[#5c6a00] ${focusCls}`} />
  );
  const at = new Date(now);
  // Na počítači tabulka, na užší obrazovce se sloupce skládají pod sebe s popisky.
  const rows = (list: JobSummary[]) => (
    <>
      <div aria-hidden className={`hidden xl:grid ${gridCls} px-1 pb-2 text-[13px] font-bold text-neutral-dark/70`}>
        <span /><span>Zákazník</span><span>Zakázka</span><span>Místo realizace</span><span>Poptávka přišla</span><span>Nabídka</span><span>Stav</span><span />
      </div>
      <ul>
        {list.map((job) => (
          <li key={job.id} className={`grid grid-cols-[26px_minmax(0,1fr)] items-start gap-y-1.5 border-t border-neutral-dark/10 px-1 py-[13px] ${gridCls}`}>
            {check(job)}
            <div className="min-w-0 font-bold [overflow-wrap:anywhere]"><Mark text={job.customer_name ?? 'Bez klienta'} q={q} />{q.trim() && job.customer_email && <span className={`${mutedCls} block font-normal`}><Mark text={job.customer_email} q={q} /></span>}</div>
            <div className={cellCls}><Link prefetch={false} href={`/sprava/zakazky/${job.id}`} onClick={remember} className={`${linkCls} line-clamp-3`}><Mark text={jobLabel(job)} q={q} /></Link></div>
            <div className={cellCls}><Label>Místo:</Label>{jobSite(job) ? <Mark text={jobSite(job)} q={q} /> : '—'}</div>
            <div className={`${cellCls} tabular-nums`}><Label>Poptávka přišla:</Label>{fmtDate(job.asked_at)}</div>
            <div className={cellCls}><Label>Nabídka:</Label>{job.quote_id
              ? <Link prefetch={false} href={`/sprava/nabidky?id=${job.quote_id}`} onClick={remember} title={job.quote_number ?? undefined} className={linkCls}>{QUOTE_STATUSES[job.quote_status as QuoteStatus] ?? 'Otevřít'}</Link>
              : 'není'}{q.trim() && job.quote_number && <span className={`${mutedCls} block`}><Mark text={job.quote_number} q={q} /></span>}</div>
            <div className={cellCls}><Pills job={job} />{(job.waiting !== 1 || job.maybe_job_id) && jobNote(job, at) !== stageLabel(job.stage) && <p className={`${mutedCls} mt-1`}>{jobNote(job, at)}</p>}</div>
            <div className="col-start-2 xl:col-start-auto"><JobActions job={job} /></div>
          </li>
        ))}
      </ul>
    </>
  );

  return (
    <section className={cardCls}>
      <div role="group" aria-label="Filtr zakázek" className="mb-4 flex flex-wrap gap-2">
        {(Object.entries(JOB_FILTERS) as [JobFilter, string][]).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => { setFilter(key); setSelected(new Set()); }}
            className={`min-h-11 whitespace-nowrap rounded-[10px] px-[13px] py-[9px] text-sm font-bold tabular-nums sm:min-h-10 ${focusCls} ${filter === key ? 'bg-neutral-dark text-white' : 'bg-neutral-light text-neutral-dark hover:bg-neutral-dark/10'}`}>
            {label} ({counts[key]})
          </button>
        ))}
      </div>
      <label htmlFor="job-search" className="mb-1.5 block text-sm font-bold">Hledat zakázku</label>
      <input ref={search} id="job-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Jméno, e-mail, telefon, místo, číslo nabídky" className={`${inputCls} ${focusCls} mb-4 scroll-mt-24`} />

      <div aria-live="polite" className="sr-only">{plural(inFilter.length, 'zakázka', 'zakázky', 'zakázek')}</div>
      {picked.length > 0 && (
        <div className="sticky top-2.5 z-30 mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-neutral-dark px-3.5 py-2.5 text-white">
          <strong className="mr-auto">Vybráno: {picked.length}</strong>
          <button type="button" onClick={() => setBulk('odlozit')} className={barBtn}>Připomenout v…</button>
          <button type="button" onClick={() => setBulk('ztraceno')} className={barBtn}>Ztraceno…</button>
          <button type="button" onClick={() => setSelected(new Set())} className={barBtn}>Zrušit výběr</button>
        </div>
      )}
      {bulk === 'ztraceno' && <BulkLost ids={picked.map((job) => job.id)} onClose={() => setBulk(null)} onDone={() => { setBulk(null); setSelected(new Set()); }} />}
      {bulk === 'odlozit' && <BulkRemind ids={picked.map((job) => job.id)} onClose={() => setBulk(null)} onDone={() => { setBulk(null); setSelected(new Set()); }} />}

      {inFilter.length > 0 && rows(inFilter)}
      {inFilter.length === 0 && (
        <p className="py-5">{q.trim() ? <>Ve filtru „{JOB_FILTERS[filter]}“ hledání nic nenašlo.</> : 'V tomto filtru žádná zakázka není.'}</p>
      )}
      {outside.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-2 text-[15px] font-bold">Nalezeno mimo filtr {JOB_FILTERS[filter]}</h2>
          {rows(outside)}
        </div>
      )}
    </section>
  );
}

function BulkRemind({ ids, onClose, onDone }: { ids: number[]; onClose: () => void; onDone: () => void }) {
  const [formAction, pending] = useToastAction(bulkAction, onDone);
  return (
    <Dialog title="Připomenout v…" onClose={onClose}>
      <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
        <input type="hidden" name="op" value="odlozit" />
        {ids.map((id) => <input key={id} type="hidden" name="job_id" value={id} />)}
        <p>{plural(ids.length, 'zakázka', 'zakázky', 'zakázek')}</p>
        <RemindField />
        <DialogFoot><button type="submit" disabled={pending} className={confirmBtn}>{pending ? 'Ukládám…' : 'Připomenout'}</button></DialogFoot>
      </form>
    </Dialog>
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
        <DialogFoot><button type="submit" disabled={pending} className={dangerBtn}>{pending ? 'Ukládám…' : 'Potvrdit'}</button></DialogFoot>
      </form>
    </Dialog>
  );
}
