// Přehled kontaktů pro /sprava/zakaznici: počet zakázek, poslední komunikace, odhlášení
// a skupiny pro rozesílku. Zákazník = dostal nabídku, nebo se s ním řešila realizace
// (A = realizace proběhla za poslední rok, B = nabídka nebo přijatá zakázka za poslední rok).
// Relativní importy, žádné `@/` aliasy (testy načítají soubor samostatně).

import type { OptOutDb } from './optout';

/** Zakázka „vyhraná“: přijatá, naplánovaná nebo realizovaná. */
export const WON_STAGES = ['prijato', 'realizace', 'hotovo', 'hodnoceni', 'uzavreno'] as const;

/** Zakázka, u které realizace opravdu proběhla. */
const REALIZED_SQL = `'hotovo', 'hodnoceni', 'uzavreno'`;

export interface CustomerOverview {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  salutation: string | null;
  project: string | null;
  job_size: string | null;
  source: string;
  realized_at: string | null;
  created_at: string;
  created_by: string | null;
  last_contact_at: string | null;
  last_email_at: string | null;
  last_email_status: string | null;
  last_email_by: string | null;
  jobs_total: number;
  jobs_won: number;
  /** Poslední realizovaná zakázka (datum realizace, jinak poslední změna). */
  last_realized_at: string | null;
  /** Poslední nabídka klientovi: odeslaná ze správy, připravená jako koncept ve schránce, nebo přijatá zakázka. */
  last_quoted_at: string | null;
  /** Poslední skutečná komunikace (bez konceptů, poznámek a samotných poptávek z webu). */
  last_talk_at: string | null;
  /** Cokoli posledního: komunikace, poptávka z webu, založení kontaktu. */
  last_activity_at: string;
  /** Poslední odeslaná žádost o hodnocení (poděkování po realizaci), jinak null. */
  review_requested_at: string | null;
  opted_out: boolean;
}

const WON_SQL = WON_STAGES.map((s) => `'${s}'`).join(', ');

// Komunikace = zprávy v zakázce kromě konceptů a interních poznámek; poptávka z webového
// formuláře / kalkulačky sama o sobě rozhovor není (odpověď na ni ano).
const TALK_SQL = `SELECT m.created_at AS at FROM messages m JOIN jobs j ON j.id = m.job_id
   WHERE j.customer_id = c.id AND m.status = 'ok' AND m.kind NOT IN ('koncept', 'interni')
     AND NOT (m.direction = 'in' AND m.kind = 'poptavka' AND coalesce(m.match_rule, '') = 'web')
  UNION ALL SELECT m.created_at FROM messages m WHERE m.customer_id = c.id AND m.status = 'ok' AND m.kind NOT IN ('koncept', 'interni')
  UNION ALL SELECT e.sent_at FROM email_log e WHERE e.customer_id = c.id AND e.status = 'sent'
  UNION ALL SELECT q.updated_at FROM quotes q WHERE q.customer_id = c.id AND q.status IN ('odeslano', 'prijato', 'odmitnuto')`;

// Nabídka předaná mimo správu nemá zprávu: počítá se datum založení, ne updated_at (mění ho každá úprava).
const QUOTED_SQL = `SELECT m.created_at AS at FROM messages m JOIN jobs j ON j.id = m.job_id
   WHERE j.customer_id = c.id AND m.direction = 'out' AND m.status = 'ok' AND m.kind IN ('nabidka', 'koncept')
  UNION ALL SELECT q.created_at FROM quotes q WHERE q.customer_id = c.id AND q.status IN ('odeslano', 'prijato')
  UNION ALL SELECT j.created_at FROM jobs j WHERE j.customer_id = c.id AND j.stage IN ('prijato', 'realizace')`;

export async function listCustomerOverview(db: OptOutDb): Promise<CustomerOverview[]> {
  const { results } = await db
    .prepare(
      `SELECT c.id, c.name, c.email, c.phone, c.salutation, c.project, c.job_size, c.source, c.realized_at, c.created_at, c.created_by, c.last_contact_at,
              le.sent_at AS last_email_at, le.status AS last_email_status, le.sent_by AS last_email_by,
              (SELECT count(*) FROM jobs j WHERE j.customer_id = c.id) AS jobs_total,
              (SELECT count(*) FROM jobs j WHERE j.customer_id = c.id AND j.stage IN (${WON_SQL})) AS jobs_won,
              (SELECT max(coalesce(j.realized_at, j.updated_at)) FROM jobs j WHERE j.customer_id = c.id AND j.stage IN (${REALIZED_SQL})) AS last_realized_at,
              (SELECT max(at) FROM (${QUOTED_SQL})) AS last_quoted_at,
              (SELECT max(at) FROM (${TALK_SQL})) AS last_talk_at,
              (SELECT max(m.created_at) FROM messages m JOIN jobs j ON j.id = m.job_id WHERE j.customer_id = c.id AND m.status = 'ok' AND m.kind NOT IN ('koncept', 'interni')) AS last_message_at,
              (SELECT max(at) FROM (
                 SELECT m.created_at AS at FROM messages m JOIN jobs j ON j.id = m.job_id
                  WHERE j.customer_id = c.id AND m.kind = 'podekovani' AND m.direction = 'out' AND m.status = 'ok'
                 UNION ALL SELECT e.sent_at FROM email_log e WHERE e.customer_id = c.id AND e.kind = 'podekovani' AND e.status = 'sent')) AS review_requested_at,
              EXISTS (SELECT 1 FROM email_optouts o WHERE o.email_norm = lower(trim(c.email)) AND o.removed_at IS NULL) AS opted_out
         FROM customers c
         LEFT JOIN email_log le ON le.id = (SELECT id FROM email_log WHERE customer_id = c.id ORDER BY sent_at DESC, id DESC LIMIT 1)
        WHERE c.merged_into_id IS NULL
        LIMIT 1000`,
    )
    .bind()
    .all<Omit<CustomerOverview, 'last_activity_at' | 'opted_out'> & { last_message_at: string | null; opted_out: number }>();
  return results
    .map(({ last_message_at, opted_out, ...row }) => ({
      ...row,
      jobs_total: Number(row.jobs_total) || 0,
      jobs_won: Number(row.jobs_won) || 0,
      opted_out: Boolean(opted_out),
      last_activity_at: latest(row.created_at, row.last_contact_at, row.last_talk_at, last_message_at) ?? row.created_at,
    }))
    .sort((a, b) => b.last_activity_at.localeCompare(a.last_activity_at));
}

function latest(...values: (string | null | undefined)[]): string | null {
  return values.filter((v): v is string => !!v).sort().pop() ?? null;
}

export type Segment = 'A' | 'B';

export const SEGMENT_LABELS: Record<Segment, string> = {
  A: 'Zákazník – realizace',
  B: 'Zákazník – nabídka',
};

/**
 * Skupina pro rozesílku. A: realizace za posledních 365 dní.
 * B: za posledních 365 dní dostal nabídku nebo má přijatou zakázku a není v A (samotná poptávka nestačí).
 * Klouzavý rok, ne kalendářní – jinak by se skupina 1. ledna vyprázdnila.
 * Kontakty bez e-mailu a interní adresy (admini, vlastní doména) nikam nepatří.
 */
export function segmentOf(c: Pick<CustomerOverview, 'email' | 'last_realized_at' | 'realized_at' | 'last_quoted_at'>, now: Date, internal: ReadonlySet<string> = new Set()): Segment | null {
  const email = (c.email ?? '').trim().toLowerCase();
  if (!email.includes('@') || internal.has(email) || email.endsWith('@izodiamant.cz')) return null;
  const yearAgo = new Date(now.getTime() - 365 * 86_400_000).toISOString().slice(0, 10);
  const realized = latest(c.last_realized_at, c.realized_at);
  if (realized && realized.slice(0, 10) >= yearAgo) return 'A';
  if (c.last_quoted_at && c.last_quoted_at.slice(0, 10) >= yearAgo) return 'B';
  return null;
}

/** Interní adresy z ADMIN_EMAILS (čárkami oddělené). */
export function internalEmails(raw: string | null | undefined): Set<string> {
  return new Set((raw ?? '').split(',').map((e) => e.trim().toLowerCase()).filter((e) => e.includes('@')));
}

// ─── Detail kontaktu ────────────────────────────────────────────────────────

export interface CustomerJob {
  id: number;
  title: string | null;
  site_address: string | null;
  city: string | null;
  stage: string;
  value_czk: number | null;
  realized_at: string | null;
  review_status: string | null;
  next_step: string | null;
  next_step_at: string | null;
  lost_reason: string | null;
  source: string;
  created_at: string;
  updated_at: string;
  messages: number;
  last_message_at: string | null;
}

export interface CustomerQuote {
  id: number;
  job_id: number | null;
  number: string | null;
  status: string;
  site_name: string | null;
  city: string | null;
  updated_at: string;
}

export interface CustomerMail {
  id: number;
  kind: string | null;
  subject: string;
  status: string;
  sent_at: string;
  sent_by: string;
}

export async function customerJobs(db: OptOutDb, customerId: number): Promise<{ jobs: CustomerJob[]; quotes: CustomerQuote[]; mails: CustomerMail[] }> {
  const [jobs, quotes, mails] = await Promise.all([
    db
      .prepare(
        `SELECT j.id, j.title, j.site_address, j.city, j.stage, j.value_czk, j.realized_at, j.review_status, j.next_step, j.next_step_at,
                j.lost_reason, j.source, j.created_at, j.updated_at,
                (SELECT count(*) FROM messages m WHERE m.job_id = j.id AND m.kind NOT IN ('koncept', 'interni')) AS messages,
                (SELECT max(m.created_at) FROM messages m WHERE m.job_id = j.id AND m.kind NOT IN ('koncept', 'interni')) AS last_message_at
           FROM jobs j WHERE j.customer_id = ? ORDER BY j.created_at DESC, j.id DESC`,
      )
      .bind(customerId)
      .all<CustomerJob>(),
    db
      .prepare('SELECT id, job_id, number, status, site_name, city, updated_at FROM quotes WHERE customer_id = ? ORDER BY updated_at DESC, id DESC')
      .bind(customerId)
      .all<CustomerQuote>(),
    db
      .prepare('SELECT id, kind, subject, status, sent_at, sent_by FROM email_log WHERE customer_id = ? ORDER BY sent_at DESC, id DESC LIMIT 50')
      .bind(customerId)
      .all<CustomerMail>(),
  ]);
  return { jobs: jobs.results, quotes: quotes.results, mails: mails.results };
}
