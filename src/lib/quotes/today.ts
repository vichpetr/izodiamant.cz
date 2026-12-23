// „Dnes udělat“: jeden řádek na zakázku, důvod a hlavní akce. Čistá funkce bez DB, relativní importy.

import type { FollowUp, FollowUpKind, NextStep } from './followup';
import type { JobActionKey } from './jobActions';
import { REMIND_STEP, daysText, fmtDay, jobNote, type JobSummary } from './jobList';
import { ACTIVE_STAGES } from './pipeline';
import { REALIZATION_STEP, type ReviewRequest } from './reviews';

export interface TodayRow {
  key: string;
  /** null = nabídka bez zakázky (starší data). */
  job: JobSummary | null;
  quoteId: number | null;
  title: string;
  note: string;
  /** Hlavní akce, když se liší od té podle stavu zakázky. */
  first?: JobActionKey;
  followUp?: FollowUpKind;
}

function followUpNote(f: FollowUp): string {
  const quiet = `bez reakce ${daysText(f.days)}`;
  const text = f.kind === 'podklady'
    ? `${f.missing.length ? `Chybí ${f.missing.join(', ')}` : 'Chybí údaje k nabídce'}, ${quiet}`
    : f.kind === 'ztraceno' ? `Ani po připomínkách nereaguje, ${quiet}` : `B${quiet.slice(1)}, čas na ${f.kind === 'pripominka2' ? 'druhou ' : ''}připomínku`;
  return f.clientEmail ? text : `${text}. Nemá e-mail, zavolejte`;
}

export function todayRows({ jobs, followUps, nextSteps, reviews, snoozed, now }: {
  jobs: readonly JobSummary[];
  followUps: readonly FollowUp[];
  nextSteps: readonly NextStep[];
  reviews: readonly ReviewRequest[];
  /** Kdy se u zakázky naposledy nastavilo připomenutí nebo odložení. */
  snoozed: ReadonlyMap<number, string>;
  now: Date;
}): TodayRow[] {
  const byId = new Map(jobs.map((job) => [job.id, job]));
  const rows = new Map<string, TodayRow>();
  const add = (job: JobSummary | null, row: Omit<TodayRow, 'key' | 'job' | 'title'> & { title?: string }) => {
    const key = job ? `z${job.id}` : `n${row.quoteId}`;
    if (!rows.has(key)) rows.set(key, { title: '', ...row, key, job });
  };
  const active = (job: JobSummary) => (ACTIVE_STAGES as readonly string[]).includes(job.stage);
  // Odložená zakázka se vrátí v termínu, nebo hned, když klient mezitím znovu napíše.
  const postponed = (job: JobSummary) => {
    if (!job.next_step_at || Date.parse(job.next_step_at) <= now.getTime()) return false;
    const at = snoozed.get(job.id);
    return !!at && Date.parse(at) >= Date.parse(job.last_message_at ?? job.created_at);
  };

  for (const job of jobs) if (job.waiting === 1 && !postponed(job)) add(job, { quoteId: job.quote_id, note: jobNote(job, now) });
  for (const s of nextSteps) {
    const job = byId.get(s.jobId);
    if (!job) continue;
    if (s.nextStep === REMIND_STEP) {
      // Připomínka nabídky řekne víc než obecné „ozvat se“ a po naší zprávě už není co připomínat.
      if (followUps.some((f) => f.jobId === job.id)) continue;
      if (job.last_direction === 'out' && Date.parse(job.last_message_at ?? '') >= Date.parse(s.nextStepAt)) continue;
    }
    const realization = s.nextStep === REALIZATION_STEP;
    // Zakázka „Realizace“ bez přijetí nemá smysl potvrzovat jinak než podle stavu.
    add(job, { quoteId: job.quote_id, note: `${s.nextStep}, termín ${fmtDay(s.nextStepAt, now)}`, first: realization ? 'realizace' : active(job) ? 'splneno' : undefined });
  }
  for (const f of followUps) {
    const job = f.jobId ? byId.get(f.jobId) ?? null : null;
    if (job && !active(job)) continue;
    add(job, {
      quoteId: f.quoteId, title: [f.clientName, f.place].filter(Boolean).join(' · '), note: followUpNote(f), followUp: f.kind,
      first: f.kind === 'ztraceno' ? 'ztraceno' : f.clientEmail ? 'pripomenout' : 'poznamka',
    });
  }
  for (const r of reviews) {
    const job = byId.get(r.jobId);
    if (job) add({ ...job, customer_salutation: r.salutation }, { quoteId: job.quote_id, note: r.attempt > 1 ? 'Zatím bez hodnocení, čas na připomínku' : 'Čeká na poděkování', first: 'podekovat' });
  }
  for (const job of jobs) if (job.stage === 'hotovo' && !job.customer_email && !postponed(job)) add(job, { quoteId: job.quote_id, note: jobNote(job, now) });
  return [...rows.values()];
}

/** Zakázka → čas poslední změny připomenutí; podle ní se pozná odložení od staršího plánu. */
export async function loadSnoozed(db: { prepare(sql: string): { bind(...v: unknown[]): { all<T>(): Promise<{ results: T[] }> } } }): Promise<Map<number, string>> {
  const { results } = await db
    .prepare(`SELECT job_id, max(created_at) AS at FROM job_events WHERE type = 'next_step' AND json_valid(payload) AND json_extract(payload, '$.at') IS NOT NULL GROUP BY job_id`)
    .bind()
    .all<{ job_id: number; at: string }>();
  return new Map(results.map((r) => [r.job_id, r.at]));
}
