'use client';

// „Dnes udělat“: řádek na zakázku s důvodem a stejnými akcemi jako jinde ve správě,
// pod nimi recenze ke spárování a automatika poděkování.

import Link from 'next/link';
import { useState } from 'react';
import type { FunnelWarning } from '@/lib/quotes/funnel';
import { jobLabel } from '@/lib/quotes/jobList';
import { REVIEW_SOURCE_LABELS, type PendingReviewMatch } from '@/lib/quotes/reviewMatch';
import type { TodayRow } from '@/lib/quotes/today';
import JobActions from '../zakazky/JobActions';
import { cardCls, ghostBtn, headingCls, inputCls, linkCls, mutedCls, primarySmall } from './ui';
import { submitWithoutReset, useToastAction, type Action } from './useToastAction';

const rowCls = 'flex flex-wrap items-center justify-between gap-x-3.5 gap-y-2 border-t border-neutral-dark/10 px-1 py-[13px]';

export default function TodayPanel({ rows, reviewsAuto, autoAction, funnelWarning, reviewMatches, matchJobs, matchActions }: {
  rows: TodayRow[];
  reviewsAuto: boolean;
  autoAction: Action;
  funnelWarning: FunnelWarning | null;
  /** Nové recenze z workeru s návrhem zakázky – čekají na potvrzení člověkem. */
  reviewMatches: PendingReviewMatch[];
  matchJobs: { jobId: number; label: string }[];
  matchActions: { confirm: Action; reject: Action };
}) {
  const [autoFormAction, autoPending] = useToastAction(autoAction);
  const total = rows.length + reviewMatches.length;
  return (
    <section className={cardCls}>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className={headingCls}>Dnes udělat</h2>
        <span className={mutedCls}>{total} {total === 1 ? 'položka' : total >= 2 && total <= 4 ? 'položky' : 'položek'}</span>
      </div>
      {total === 0 && <p className="border-t border-neutral-dark/10 py-5">Na dnes nic nezbývá.</p>}
      <ul>
        {rows.map((row) => (
          <li key={row.key} className={rowCls}>
            <div className="min-w-0 flex-1 basis-60 [overflow-wrap:anywhere]">
              <Link prefetch={false} href={row.job ? `/sprava/zakazky/${row.job.id}` : `/sprava/nabidky?id=${row.quoteId}`} className={linkCls}>
                {row.job ? `${row.job.customer_name ?? 'Bez klienta'} · ${jobLabel(row.job)}` : row.title}
              </Link>
              <p className={mutedCls}>{row.note}</p>
            </div>
            {row.job
              ? <JobActions job={row.job} first={row.first} followUp={row.followUp} quoteId={row.quoteId} />
              : <Link prefetch={false} href={`/sprava/nabidky?id=${row.quoteId}`} className={`${primarySmall} inline-flex items-center`}>Otevřít nabídku</Link>}
          </li>
        ))}
        {reviewMatches.map((m) => (
          <ReviewMatchRow key={`rm-${m.review.id}`} item={m} jobs={matchJobs} confirmAction={matchActions.confirm} rejectAction={matchActions.reject} />
        ))}
      </ul>
      <div className={`${mutedCls} flex flex-wrap items-center justify-between gap-x-6 border-t border-neutral-dark/10 pt-3`}>
        <form onSubmit={submitWithoutReset(autoFormAction)} className="flex flex-wrap items-center gap-x-2">
          <input type="hidden" name="on" value={reviewsAuto ? '0' : '1'} />
          <span>Poděkování s prosbou o hodnocení {reviewsAuto ? 'odcházejí automaticky' : 'odchází jen po potvrzení'}.</span>
          <button type="submit" disabled={autoPending} className={`${linkCls} min-h-11 sm:min-h-0`}>{reviewsAuto ? 'Vypnout automatiku' : 'Zapnout automatiku'}</button>
        </form>
        {funnelWarning?.warn && (
          <p>Poptávek ubylo: minulý týden {funnelWarning.current}, dřív průměrně {funnelWarning.average.toLocaleString('cs-CZ')}. <Link prefetch={false} href="/sprava/statistiky" className={linkCls}>Statistiky</Link></p>
        )}
      </div>
    </section>
  );
}

function ReviewMatchRow({
  item,
  jobs,
  confirmAction,
  rejectAction,
}: {
  item: PendingReviewMatch;
  jobs: { jobId: number; label: string }[];
  confirmAction: Action;
  rejectAction: Action;
}) {
  const { review, suggestion } = item;
  const [confirmFormAction, confirming] = useToastAction(confirmAction);
  const [rejectFormAction, rejecting] = useToastAction(rejectAction);
  const [picking, setPicking] = useState(false);
  const [jobId, setJobId] = useState(String(suggestion.jobId));
  const fields = (
    <>
      <input type="hidden" name="review_id" value={review.id} />
      <input type="hidden" name="review_source" value={review.source} />
      <input type="hidden" name="review_author" value={review.author} />
      <input type="hidden" name="review_rating" value={review.rating} />
      <input type="hidden" name="review_date" value={review.date} />
    </>
  );
  const options = jobs.some((j) => j.jobId === suggestion.jobId)
    ? jobs
    : [{ jobId: suggestion.jobId, label: suggestion.customerName }, ...jobs];
  return (
    <li className={'space-y-2 border-t border-neutral-dark/10 px-1 py-[13px]'}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="text-[13px] font-bold mr-2 text-sky-700">Nová recenze – spárovat?</span>
          <strong>{review.author}</strong>{' '}
          <span className="text-amber-500" aria-label={`${review.rating} z 5 hvězdiček`}>
            {'★'.repeat(review.rating)}
            <span className="text-neutral-dark/20">{'★'.repeat(5 - review.rating)}</span>
          </span>
          <span className="block text-xs text-neutral-dark/50">
            {REVIEW_SOURCE_LABELS[review.source]} · {fmtDate(review.date)} · návrh: <strong className="text-neutral-dark/70">{suggestion.customerName}</strong>
            {suggestion.title && ` · ${suggestion.title}`}
            {suggestion.realizedAt && ` · realizace ${fmtDate(suggestion.realizedAt)}`} · {suggestion.reason}
          </span>
          {review.text && <p className="text-xs text-neutral-dark/60 mt-1 line-clamp-2">„{review.text}“</p>}
        </div>
        <div className={`flex flex-wrap items-center gap-2 `}>
          {!picking && (
            <form onSubmit={submitWithoutReset(confirmFormAction)}>
              {fields}
              <input type="hidden" name="job_id" value={suggestion.jobId} />
              <button type="submit" disabled={confirming} className={primarySmall}>
                Potvrdit
              </button>
            </form>
          )}
          <button type="button" onClick={() => setPicking((v) => !v)} className={ghostBtn}>
            {picking ? 'Zpět na návrh' : 'Jiná zakázka'}
          </button>
          <form onSubmit={submitWithoutReset(rejectFormAction)}>
            {fields}
            <button type="submit" disabled={rejecting} className={ghostBtn}>
              Není od zákazníka
            </button>
          </form>
        </div>
      </div>
      {picking && (
        <form onSubmit={submitWithoutReset(confirmFormAction)} className="flex flex-wrap items-center gap-2">
          {fields}
          <select name="job_id" value={jobId} onChange={(e) => setJobId(e.target.value)} aria-label="Zakázka k recenzi" className={`${inputCls} !w-auto max-w-full !py-1.5 text-sm`}>
            {options.map((j) => (
              <option key={j.jobId} value={j.jobId}>
                {j.label}
              </option>
            ))}
          </select>
          <button type="submit" disabled={confirming} className={primarySmall}>
            Spárovat s vybranou
          </button>
        </form>
      )}
    </li>
  );
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString('cs-CZ', { timeZone: 'Europe/Prague' });
}
