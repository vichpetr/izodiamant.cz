// Filtry a hledání v seznamu zakázek. Běží v prohlížeči nad načteným seznamem, aby změna
// filtru neposkočila stránkou – proto jen čisté funkce bez DB. Relativní importy.

import { ACTIVE_STAGES, REALIZED_STAGES, lostReasonLabel } from './pipeline';

/** Další krok, kterým se plánuje realizace (stejný text jako REALIZATION_STEP v reviews.ts). */
const REALIZATION = 'Realizace';
/** Další krok zakázky odložené přes „Připomenout v…“, když žádný vlastní nemá. */
export const REMIND_STEP = 'Ozvat se klientovi';
/** Předvyplněné datum v „Připomenout v…“: za týden. */
export const REMIND_DAYS = 7;

export interface JobSummary {
  id: number;
  customer_id: number | null;
  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  customer_salutation: string | null;
  title: string | null;
  site_address: string | null;
  city: string | null;
  stage: string;
  next_step: string | null;
  next_step_at: string | null;
  realized_at: string | null;
  lost_reason: string | null;
  /** Zakázka z e-mailu, která možná patří k jiné. */
  maybe_job_id: number | null;
  created_at: string;
  updated_at: string;
  last_message_at: string | null;
  last_direction: 'in' | 'out' | null;
  /** 1 = klient čeká na naši odpověď. */
  waiting: number;
  /** Nejnovější neodmítnutá nabídka, jinak nejnovější. */
  quote_id: number | null;
  quote_number: string | null;
  quote_status: string | null;
  quote_site_address: string | null;
  quote_city: string | null;
  /** Poznámka z kalkulačky; bývá v ní jen místo realizace. */
  request_note: string | null;
  /** Kdy přišla poptávka: první zpráva klienta, jinak založení zakázky. */
  asked_at: string;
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
    [job.customer_name, job.customer_email, job.customer_phone, job.title, jobSite(job), job.quote_text],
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

export function jobPlace(job: Pick<JobSummary, 'site_address' | 'city'>): string {
  const { site_address: address, city } = job;
  if (address && city && !searchKey(address).includes(searchKey(city))) return `${address}, ${city}`;
  return address || city || '';
}

/** Místo realizace: ze zakázky, z nabídky, nebo krátká poznámka z kalkulačky (delší text místem není). */
export function jobSite(job: Pick<JobSummary, 'site_address' | 'city' | 'quote_site_address' | 'quote_city' | 'request_note'>): string {
  const note = (job.request_note ?? '').trim();
  return jobPlace(job) || jobPlace({ site_address: job.quote_site_address, city: job.quote_city }) || (note.length <= 60 && !note.includes('\n') ? note : '');
}

const ZONE = 'Europe/Prague';
const dayKey = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: ZONE });

/** Den v Praze za `days` dní jako YYYY-MM-DD (hodnota pro <input type="date">). */
export function dayAfter(days: number, now = new Date()): string {
  const d = new Date(`${dayKey(now)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Den připomenutí z formuláře → ISO čas (ráno). Musí to být nejdřív zítřek. */
export function remindAt(value: string, now = new Date()): string {
  const at = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T06:00:00Z`) : null;
  if (!at || isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== value) throw new Error('Vyberte datum připomenutí.');
  if (value < dayAfter(1, now)) throw new Error('Datum připomenutí musí být nejdřív zítra.');
  return at.toISOString();
}

/** „dnes 8:10“, „včera 14:20“, „14. 12.“, starší rok i s rokem. */
export function fmtWhen(iso: string | null | undefined, now: Date): string {
  const d = new Date(iso ?? '');
  if (isNaN(d.getTime())) return '';
  const time = () => d.toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit', timeZone: ZONE });
  if (dayKey(d) === dayKey(now)) return `dnes ${time()}`;
  if (dayKey(d) === dayKey(new Date(now.getTime() - 86_400_000))) return `včera ${time()}`;
  return fmtDay(iso, now);
}

export function fmtDay(iso: string | null | undefined, now: Date): string {
  const d = new Date(iso ?? '');
  if (isNaN(d.getTime())) return '';
  const sameYear = dayKey(d).slice(0, 4) === dayKey(now).slice(0, 4);
  return d.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', ...(sameYear ? {} : { year: 'numeric' as const }), timeZone: ZONE });
}

/** Celé datum i s rokem („19. 8. 2026“). */
export function fmtDate(iso: string | null | undefined): string {
  const d = new Date(iso ?? '');
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: ZONE });
}

export function daysText(n: number): string {
  return `${n} ${n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní'}`;
}

/** Jedna věta, proč je zakázka tam, kde je. */
export function jobNote(job: JobSummary, now: Date): string {
  if (has(ACTIVE_STAGES, job.stage) && job.maybe_job_id) return 'Založeno z e-mailu, možná patří k jiné zakázce';
  if (job.waiting === 1) return job.last_direction === 'in' && job.stage !== 'poptavka' ? 'Klient napsal, čeká na odpověď' : 'Nová poptávka, zatím bez odpovědi';
  if (job.stage === 'odmitnuto') return `Důvod: ${(lostReasonLabel(job.lost_reason) ?? 'neuveden').toLowerCase()}`;
  if (job.stage === 'hotovo') return job.customer_email ? 'Čeká na poděkování' : 'Chybí e-mail, poděkování nejde poslat';
  if (job.stage === 'hodnoceni') return 'Poděkování odesláno';
  if (job.stage === 'uzavreno') return job.realized_at ? `Realizováno ${fmtDay(job.realized_at, now)}` : 'Uzavřeno';
  if (job.stage === 'realizace' && job.next_step_at) return `Realizace ${fmtDay(job.next_step_at, now)}`;
  if (job.next_step && job.next_step !== REALIZATION) return `${job.next_step}${job.next_step_at ? `, ${fmtDay(job.next_step_at, now)}` : ''}`;
  if (has(ACTIVE_STAGES, job.stage) && !job.next_step && Date.parse(job.next_step_at ?? '') > now.getTime()) return `Připomene se ${fmtDay(job.next_step_at, now)}`;
  if (job.stage === 'prijato' || job.stage === 'realizace') return 'Přijato, chybí termín realizace';
  if ((job.stage === 'odeslano' || job.stage === 'jednani') && job.last_direction === 'out' && job.last_message_at) {
    const days = Math.floor((now.getTime() - Date.parse(job.last_message_at)) / 86_400_000);
    return days > 0 ? `Bez reakce ${daysText(days)}` : 'Čeká na reakci klienta';
  }
  if (job.stage === 'odeslano' || job.stage === 'jednani') return 'Čeká na reakci klienta';
  if (job.stage === 'podklady') return 'Čeká na podklady od klienta';
  if (job.stage === 'dotaz') return 'Jen dotaz';
  return job.quote_id ? 'Nabídka se připravuje' : 'Zatím bez nabídky';
}
