import { STAGES, STAGE_LABELS, LOST_STAGE, LOST_REASONS, isStage, isLostReason, type LostReason } from './pipeline';

const DAY = 86_400_000;
const WEEK = 7 * DAY;
const pragueDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit' });

export const SOURCE_LABELS = {
  manual: 'Ručně',
  kontakt: 'Kontaktní formulář',
  kalkulacka: 'Kalkulačka',
  zednictvi: 'Zednické práce',
  email: 'E-mail',
  jine: 'Jiné',
} as const;

type Source = keyof typeof SOURCE_LABELS;
export interface FunnelPeriod { from: string; to: string }
export interface FunnelJob {
  id: number;
  stage: string;
  source: string;
  created_at: string;
  realized_at: string | null;
  review_status: string | null;
  lost_reason: string | null;
  first_response_at?: string | null;
}
export interface FunnelEvent { job_id: number; payload: string | null }
type InquiryJob = Pick<FunnelJob, 'stage' | 'source' | 'created_at'>;
export interface FunnelWeek {
  key: string;
  start: string;
  complete: boolean;
  total: number;
  sources: Record<Source, number>;
}
export interface FunnelWarning { warn: boolean; current: number; average: number }
export interface FunnelDb {
  prepare(query: string): {
    bind(...values: unknown[]): {
      all<T>(): Promise<{ results: T[] }>;
    };
  };
}

function civilDate(at: Date): Date {
  const parts = pragueDate.formatToParts(at);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return new Date(Date.UTC(part('year'), part('month') - 1, part('day')));
}

function monday(date: Date): Date {
  return new Date(date.getTime() - ((date.getUTCDay() + 6) % 7) * DAY);
}

function dateKey(date: Date): string { return date.toISOString().slice(0, 10); }

function isoWeek(start: Date): string {
  const thursday = new Date(start.getTime() + 3 * DAY);
  const year = thursday.getUTCFullYear();
  const first = monday(new Date(Date.UTC(year, 0, 4)));
  return `${year}-W${String(1 + Math.round((start.getTime() - first.getTime()) / WEEK)).padStart(2, '0')}`;
}

export function funnelPeriod(from?: string, to?: string, now = new Date()): FunnelPeriod {
  const today = civilDate(now);
  const valid = (value: string | undefined): value is string => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && dateKey(new Date(value)) === value);
  if (valid(from) && valid(to) && from <= to && to <= dateKey(today) && Date.parse(to) - Date.parse(from) <= 365 * DAY) {
    return { from, to };
  }
  return { from: dateKey(new Date(monday(today).getTime() - 11 * WEEK)), to: dateKey(today) };
}

export function weeklyInquiries(jobs: readonly InquiryJob[], now = new Date()): FunnelWeek[] {
  const current = monday(civilDate(now));
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const start = new Date(current.getTime() - (11 - i) * WEEK);
    return {
      key: isoWeek(start), start: dateKey(start), complete: i < 11, total: 0,
      sources: Object.fromEntries(Object.keys(SOURCE_LABELS).map((s) => [s, 0])) as Record<Source, number>,
    };
  });
  const byStart = new Map(weeks.map((w) => [w.start, w]));
  for (const job of jobs) {
    const at = new Date(job.created_at);
    if (job.stage === 'dotaz' || !Number.isFinite(at.getTime()) || at > now) continue;
    const week = byStart.get(dateKey(monday(civilDate(at))));
    if (!week) continue;
    const source: Source = Object.prototype.hasOwnProperty.call(SOURCE_LABELS, job.source) ? job.source as Source : 'jine';
    week.total++;
    week.sources[source]++;
  }
  return weeks;
}

export function inquiryWarning(weeks: readonly FunnelWeek[]): FunnelWarning {
  const completed = weeks.filter((w) => w.complete).slice(-5);
  const current = completed.at(-1)?.total ?? 0;
  const average = completed.length === 5 ? completed.slice(0, 4).reduce((sum, w) => sum + w.total, 0) / 4 : 0;
  return { warn: average >= 2 && current * 10 < average * 7, current, average };
}

const STEPS = ['poptavka', 'odeslano', 'prijato', 'hotovo', 'recenze'] as const;
const rank = (stage: string) => isStage(stage) && stage !== LOST_STAGE && stage !== 'dotaz' && stage !== 'uzavreno' ? STAGES.indexOf(stage) : -1;

export function funnelConversions(jobs: readonly FunnelJob[], events: readonly FunnelEvent[], period: FunnelPeriod) {
  const history = new Map<number, number>();
  for (const event of events) {
    try {
      const payload = JSON.parse(event.payload ?? 'null');
      if (!payload || typeof payload !== 'object') continue;
      history.set(event.job_id, Math.max(history.get(event.job_id) ?? -1, rank(payload.from), rank(payload.to)));
    } catch { /* Starší neplatný payload není doklad o průchodu stavem. */ }
  }
  const cohort = jobs.filter((job) => {
    const at = new Date(job.created_at);
    if (job.stage === 'dotaz' || !Number.isFinite(at.getTime())) return false;
    const date = dateKey(civilDate(at));
    return date >= period.from && date <= period.to;
  });
  const counts = [cohort.length, 0, 0, 0, 0];
  for (const job of cohort) {
    const reviewed = job.review_status === 'kliknuto' || job.review_status === 'napsano';
    const reached = Math.max(rank(job.stage), history.get(job.id) ?? -1, job.realized_at || reviewed ? rank('hotovo') : -1);
    STEPS.slice(1, 4).forEach((step, i) => { if (reached >= rank(step)) counts[i + 1]++; });
    if (reviewed) counts[4]++;
  }
  const steps = STEPS.map((key, i) => ({
    key,
    label: key === 'recenze' ? 'Recenze (kliknuto / napsáno)' : STAGE_LABELS[key],
    count: counts[i],
    percent: cohort.length ? 100 * counts[i] / cohort.length : null,
    previousPercent: i && counts[i - 1] ? 100 * counts[i] / counts[i - 1] : null,
  }));
  const lost = Object.fromEntries([...Object.keys(LOST_REASONS), 'jine'].map((key) => [key, 0])) as Record<LostReason | 'jine', number>;
  const responses: number[] = [];
  for (const job of cohort) {
    if (job.stage === LOST_STAGE) lost[isLostReason(job.lost_reason) ? job.lost_reason : 'jine']++;
    const elapsed = Date.parse(job.first_response_at ?? '') - Date.parse(job.created_at);
    if (Number.isFinite(elapsed) && elapsed >= 0) responses.push(elapsed);
  }
  responses.sort((a, b) => a - b);
  const middle = Math.floor(responses.length / 2);
  const median = responses.length ? (responses[middle] + responses[Math.floor((responses.length - 1) / 2)]) / 2 : null;
  return { steps, lost, response: { medianMs: median, sample: responses.length, total: cohort.length } };
}

// Pražská půlnoc se vůči UTC mění při přechodu na letní čas.
function pragueMidnight(date: string): string {
  const local = Date.parse(`${date}T00:00:00Z`);
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
  const [hours, minutes] = clock.format(new Date(local)).split(':').map(Number);
  return new Date(local - (hours * 60 + minutes) * 60_000).toISOString();
}

export async function loadFunnelJobs(db: FunnelDb, from: string, now = new Date()): Promise<FunnelJob[]> {
  const { results } = await db.prepare(
    `SELECT j.id, j.stage, j.source, j.created_at, j.realized_at, j.review_status, j.lost_reason,
            (SELECT min(strftime('%Y-%m-%dT%H:%M:%fZ', m.created_at)) FROM messages m
             WHERE m.job_id = j.id AND m.direction = 'out' AND m.status = 'ok'
               AND m.kind NOT IN ('koncept', 'interni')
               AND julianday(m.created_at) >= julianday(j.created_at)
               AND julianday(m.created_at) <= julianday(?)) AS first_response_at
       FROM jobs j WHERE julianday(j.created_at) >= julianday(?) AND julianday(j.created_at) <= julianday(?)`,
  ).bind(now.toISOString(), pragueMidnight(from), now.toISOString()).all<FunnelJob>();
  return results;
}

export async function loadFunnel(db: FunnelDb, period: FunnelPeriod, now = new Date()) {
  const since = funnelPeriod(undefined, undefined, now).from;
  const from = period.from < since ? period.from : since;
  const [jobs, { results: events }] = await Promise.all([
    loadFunnelJobs(db, from, now),
    db.prepare(
      `SELECT e.job_id, e.payload FROM job_events e JOIN jobs j ON j.id = e.job_id
        WHERE e.type = 'stage' AND julianday(j.created_at) >= julianday(?) AND julianday(j.created_at) <= julianday(?)
          AND julianday(e.created_at) >= julianday(j.created_at) AND julianday(e.created_at) <= julianday(?)`,
    ).bind(pragueMidnight(from), now.toISOString(), now.toISOString()).all<FunnelEvent>(),
  ]);
  const weeks = weeklyInquiries(jobs, now);
  return { weeks, warning: inquiryWarning(weeks), ...funnelConversions(jobs, events, period) };
}

export async function loadInquiryWarning(db: FunnelDb, now = new Date()): Promise<FunnelWarning> {
  const current = monday(civilDate(now));
  const from = dateKey(new Date(current.getTime() - 5 * WEEK));
  const { results } = await db.prepare(
    `SELECT stage, source, created_at FROM jobs
      WHERE julianday(created_at) >= julianday(?) AND julianday(created_at) < julianday(?)`,
  ).bind(pragueMidnight(from), pragueMidnight(dateKey(current))).all<InquiryJob>();
  return inquiryWarning(weeklyInquiries(results, now));
}
