// Filtry a hledání v seznamu zakázek. Běží v prohlížeči nad načteným seznamem, aby změna
// filtru neposkočila stránkou – proto jen čisté funkce bez DB. Relativní importy.

import { ACTIVE_STAGES, REALIZED_STAGES } from './pipeline';

export interface JobSummary {
  id: number;
  customer_id: number | null;
  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  title: string | null;
  site_address: string | null;
  city: string | null;
  stage: string;
  next_step: string | null;
  next_step_at: string | null;
  realized_at: string | null;
  created_at: string;
  updated_at: string;
  last_message_at: string | null;
  last_direction: 'in' | 'out' | null;
  /** 1 = klient čeká na naši odpověď. */
  waiting: number;
  /** Nejnovější neodmítnutá nabídka, jinak nejnovější. */
  quote_id: number | null;
  quote_status: string | null;
  /** Čísla a místa všech nabídek (jen pro hledání). */
  quote_text: string | null;
  /** Kolik zakázek má zákazník celkem. */
  customer_jobs: number;
}

export const JOB_FILTERS = {
  aktivni: 'Aktivní',
  ceka: 'Čeká na nás',
  odeslane: 'Odeslané nabídky',
  naplanovane: 'Naplánované',
  realizovane: 'Realizované',
  ztracene: 'Ztracené',
  vse: 'Vše',
} as const;
export type JobFilter = keyof typeof JOB_FILTERS;

export function jobFilter(value?: string | null): JobFilter {
  return value && Object.prototype.hasOwnProperty.call(JOB_FILTERS, value) ? (value as JobFilter) : 'aktivni';
}

const has = (list: readonly string[], stage: string) => list.includes(stage);

export function matchesFilter(job: Pick<JobSummary, 'stage' | 'waiting'>, filter: JobFilter): boolean {
  switch (filter) {
    case 'aktivni':
      return has(ACTIVE_STAGES, job.stage);
    case 'ceka':
      return job.waiting === 1;
    case 'odeslane':
      return job.stage === 'odeslano' || job.stage === 'jednani';
    case 'naplanovane':
      return job.stage === 'prijato' || job.stage === 'realizace';
    case 'realizovane':
      return has(REALIZED_STAGES, job.stage);
    case 'ztracene':
      return job.stage === 'odmitnuto';
    default:
      return true;
  }
}

/** Bez diakritiky, malými písmeny. */
export function searchKey(value: string | null | undefined): string {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/** Každé slovo dotazu se musí někde najít; telefon se porovnává bez mezer a předvolby. */
export function matchesText(q: string, texts: (string | null | undefined)[], phone?: string | null): boolean {
  const query = searchKey(q);
  if (!query) return true;
  const digits = q.replace(/\D/g, '');
  if (digits.length >= 3 && /^[\d\s+()/-]+$/.test(q.trim())) {
    const wanted = digits.length > 9 ? digits.slice(-9) : digits;
    if ((phone ?? '').replace(/\D/g, '').includes(wanted)) return true;
  }
  const hay = searchKey(texts.filter(Boolean).join(' '));
  return query.split(/\s+/).every((word) => hay.includes(word));
}

export function matchesSearch(job: JobSummary, q: string): boolean {
  return matchesText(
    q,
    [job.customer_name, job.customer_email, job.customer_phone, job.title, job.site_address, job.city, job.quote_text],
    job.customer_phone,
  );
}

export function countJobs(jobs: readonly JobSummary[]): Record<JobFilter, number> {
  const counts = Object.fromEntries(Object.keys(JOB_FILTERS).map((key) => [key, 0])) as Record<JobFilter, number>;
  for (const job of jobs) {
    for (const key of Object.keys(JOB_FILTERS) as JobFilter[]) if (matchesFilter(job, key)) counts[key] += 1;
  }
  return counts;
}

const PLACE = (job: Pick<JobSummary, 'site_address' | 'city'>) => job.site_address || job.city;
export function jobLabel(job: Pick<JobSummary, 'id' | 'title' | 'site_address' | 'city'>): string {
  return job.title || PLACE(job) || `Zakázka č. ${job.id}`;
}
