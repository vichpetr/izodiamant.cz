// Přiřazení příchozího e-mailu k rozjeté zakázce (crm/prirazeni-emailu), ať odpověď
// klienta nezaloží novou nabídku. Pravidla v pořadí podle jistoty:
//   1. hlavičky In-Reply-To / References – jakákoli naše i jeho dřívější zpráva,
//   2. číslo nabídky NAB-… v předmětu,
//   3. odesílatel – neuzavřená nabídka nebo živá zakázka téhož kontaktu.
// Běží PŘED tříděním AI; co podle vlákna ani čísla nabídky jisté není, rozhodne planInbound.
// Sdílí web i quotes-worker – relativní importy, žádné `@/` aliasy.

import { findContact, normalizeEmail } from './contact';
import { openJobOf, referenceIds, type JobsDb, type MatchRule } from './jobs';
import { ACTIVE_STAGES, type JobStage } from './pipeline';
import type { FollowUpDb } from './followup';

export type MatchDb = JobsDb;

export interface InboundMatch {
  quoteId: number | null;
  jobId: number | null;
  rule: MatchRule;
  confidence: number;
}

/** Nabídky, ke kterým se ještě dá odpovídat (odmítnutá je uzavřená). */
export const OPEN_QUOTE_STATUSES = ['koncept', 'ceka_na_udaje', 'pripraveno', 'vygenerovano', 'odeslano', 'prijato'];
/** Jak staré nabídky ještě párujeme podle odesílatele. */
const SENDER_DAYS = 180;

const QUOTE_NUMBER = /\bNAB-\d{8}(?:-[A-Z0-9]{1,8})*/i;

/** Kandidáti čísla nabídky od nejdelšího: NAB-20261208-06-BOR-v2 → …-06-BOR-V2, …-06-BOR, …-06. */
export function quoteNumberCandidates(subject: string | null | undefined): string[] {
  const found = (subject ?? '').match(QUOTE_NUMBER)?.[0];
  if (!found) return [];
  const parts = found.toUpperCase().split('-');
  const out: string[] = [];
  for (let n = parts.length; n >= 3; n--) out.push(parts.slice(0, n).join('-'));
  return out;
}

/**
 * Předmět odpovědi (Re:, Odp:, AW:). Přeposlání (Fwd:) sem nepatří – tak k nám chodí
 * i nové poptávky přeposlané z jiné schránky.
 */
export function isReplySubject(subject: string | null | undefined): boolean {
  return /^\s*(re|odp|aw)\s*(\[\d+\])?\s*:/i.test(subject ?? '');
}

/** Nabídku smí AI upravit jen podle odpovědi, jejíž příslušnost k nabídce je jistá (vlákno, číslo nabídky). */
export function revisesQuote(match: { rule: MatchRule }): boolean {
  return match.rule === 'hlavicky' || match.rule === 'nabidka';
}

/** Nejnovější nabídka zakázky (pro odkaz ve staré evidenci). */
export async function quoteOfJob(db: MatchDb, jobId: number): Promise<number | null> {
  const row = await db.prepare('SELECT id FROM quotes WHERE job_id = ? ORDER BY created_at DESC LIMIT 1').bind(jobId).first<{ id: number }>();
  return row?.id ?? null;
}

async function jobOfQuote(db: MatchDb, quoteId: number): Promise<number | null> {
  const row = await db.prepare('SELECT job_id FROM quotes WHERE id = ?').bind(quoteId).first<{ job_id: number | null }>();
  return row?.job_id ?? null;
}

export async function matchInbound(
  db: MatchDb,
  mail: { fromEmail: string; subject: string | null; inReplyTo?: string | null; references?: string | null },
): Promise<InboundMatch | null> {
  // 1) Vlákno: naše odeslané zprávy, koncepty i jeho dřívější e-maily.
  const refs = referenceIds(mail.inReplyTo, mail.references);
  if (refs.length) {
    const marks = refs.map(() => '?').join(',');
    const msg = await db
      .prepare(`SELECT job_id FROM messages WHERE job_id IS NOT NULL AND message_id IN (${marks}) ORDER BY created_at DESC LIMIT 1`)
      .bind(...refs)
      .first<{ job_id: number }>();
    if (msg) return { quoteId: await quoteOfJob(db, msg.job_id), jobId: msg.job_id, rule: 'hlavicky', confidence: 1 };
    const qm = await db
      .prepare(`SELECT quote_id FROM quote_messages WHERE message_id IN (${marks}) ORDER BY created_at DESC LIMIT 1`)
      .bind(...refs)
      .first<{ quote_id: number }>();
    const inbox =
      qm ??
      (await db
        .prepare(`SELECT quote_id FROM inbox_messages WHERE quote_id IS NOT NULL AND message_id IN (${marks}) ORDER BY processed_at DESC LIMIT 1`)
        .bind(...refs)
        .first<{ quote_id: number }>());
    if (inbox) return { quoteId: inbox.quote_id, jobId: await jobOfQuote(db, inbox.quote_id), rule: 'hlavicky', confidence: 1 };
  }

  // 2) Číslo nabídky v předmětu.
  for (const number of quoteNumberCandidates(mail.subject)) {
    const q = await db.prepare('SELECT id, job_id FROM quotes WHERE upper(number) = ?').bind(number).first<{ id: number; job_id: number | null }>();
    if (q) return { quoteId: q.id, jobId: q.job_id, rule: 'nabidka', confidence: 0.95 };
  }

  // 3) Odesílatel: neuzavřená nabídka na jeho adresu nebo na jeho kontakt, jinak živá zakázka.
  const email = normalizeEmail(mail.fromEmail);
  if (!email) return null;
  const since = new Date(Date.now() - SENDER_DAYS * 86_400_000).toISOString();
  const contact = await findContact(db, { email });
  const statuses = OPEN_QUOTE_STATUSES.map(() => '?').join(',');
  const quote = await db
    .prepare(
      `SELECT id, job_id FROM quotes WHERE status IN (${statuses}) AND updated_at >= ?
         AND (lower(trim(client_email)) = ? OR customer_id = ?)
       ORDER BY updated_at DESC LIMIT 1`,
    )
    .bind(...OPEN_QUOTE_STATUSES, since, email, contact?.id ?? -1)
    .first<{ id: number; job_id: number | null }>();
  if (quote) return { quoteId: quote.id, jobId: quote.job_id, rule: 'odesilatel', confidence: 0.85 };
  if (contact) {
    const jobId = await openJobOf(db, contact.id);
    if (jobId) return { quoteId: await quoteOfJob(db, jobId), jobId, rule: 'odesilatel', confidence: 0.75 };
  }
  return null;
}

/** Zakázka odesílatele, ze které AI vybírá, kam nový e-mail patří. */
export interface SenderJob {
  id: number;
  title: string | null;
  site_address: string | null;
  city: string | null;
  stage: JobStage;
  quote_id: number | null;
  last_subject: string | null;
}

export interface SenderJobs {
  known: boolean;
  /** Živé zakázky (i dotazy z webu), poslední aktivita první. */
  active: SenderJob[];
  /** Naposledy živá zakázka v jakémkoli stavu. */
  lastJobId: number | null;
}

/** Zakázky všech kontaktů s touto adresou (stejný e-mail smí mít víc kontaktů, např. manželé). */
export async function senderJobs(db: FollowUpDb, who: { email?: string | null; customerId?: number | null }): Promise<SenderJobs> {
  const email = normalizeEmail(who.email);
  const contact = email ? await findContact(db, { email }) : null;
  const { results } = await db
    .prepare(
      `SELECT j.id, j.title, j.site_address, j.city, j.stage,
              (SELECT id FROM quotes WHERE job_id = j.id ORDER BY status = 'odmitnuto', created_at DESC, id DESC LIMIT 1) AS quote_id,
              (SELECT subject FROM messages WHERE job_id = j.id AND direction IN ('in', 'out') ORDER BY julianday(created_at) DESC, id DESC LIMIT 1) AS last_subject
         FROM jobs j JOIN customers c ON c.id = j.customer_id
        WHERE c.merged_into_id IS NULL AND (c.id IN (?, ?) OR lower(trim(c.email)) = ?)
        ORDER BY julianday(j.updated_at) DESC, j.id DESC LIMIT 50`,
    )
    .bind(contact?.id ?? -1, who.customerId ?? -1, email ?? '-')
    .all<SenderJob>();
  return {
    known: contact !== null || results.length > 0,
    active: results.filter((job) => isOpenJob(job.stage)),
    lastJobId: results[0]?.id ?? null,
  };
}

export function isOpenJob(stage: JobStage): boolean {
  return ACTIVE_STAGES.includes(stage) || stage === 'dotaz';
}

/** Volba AI: číslo jedné z nabídnutých zakázek, 'nova', nebo null (nejisté či neplatné). */
export function parseJobChoice(value: unknown, jobs: SenderJob[]): number | 'nova' | null {
  if (value === 'nova') return 'nova';
  const id = Number(String(value ?? '').replace(/^#/, ''));
  return jobs.some((job) => job.id === id) ? id : null;
}

export type InboundPlan =
  | { action: 'pripojit'; jobId: number }
  /** jobId = nabídka patří do zakázky, která ji ještě nemá; maybeJobId = nejistý případ ke sloučení. */
  | { action: 'nabidka'; jobId: number | null; maybeJobId: number | null }
  | { action: 'fronta' }
  | { action: 'ignorovat' };

/** Kam s e-mailem, který nejde jistě přiřadit podle vlákna nebo čísla nabídky. */
export function planInbound(input: {
  category: 'poptavka' | 'pokracovani' | 'dotaz' | 'ostatni';
  jobChoice: unknown;
  sender: SenderJobs;
  /** Zakázka, kterou našlo párování (odesílatel, nebo vlákno uzavřené zakázky). */
  matchedJobId: number | null;
  isReply: boolean;
}): InboundPlan {
  const { category, sender, matchedJobId, isReply } = input;
  const inquiry = category === 'poptavka';
  if (sender.active.length > 0) {
    const fallback = sender.active.find((job) => job.id === matchedJobId) ?? sender.active[0];
    const choice = parseJobChoice(input.jobChoice, sender.active);
    if (typeof choice === 'number') {
      const job = sender.active.find((candidate) => candidate.id === choice)!;
      return inquiry && !job.quote_id ? { action: 'nabidka', jobId: job.id, maybeJobId: null } : { action: 'pripojit', jobId: job.id };
    }
    if (inquiry) return { action: 'nabidka', jobId: null, maybeJobId: choice === 'nova' ? null : fallback.id };
    return { action: 'pripojit', jobId: matchedJobId ?? fallback.id };
  }
  // Neznámý odesílatel s Re:/Fwd: často jen odpovídá z jiné adresy – rozhodne člověk.
  if (inquiry) return !sender.known && isReply ? { action: 'fronta' } : { action: 'nabidka', jobId: null, maybeJobId: null };
  if (matchedJobId) return { action: 'pripojit', jobId: matchedJobId };
  if (category === 'ostatni') return { action: 'ignorovat' };
  return sender.lastJobId ? { action: 'pripojit', jobId: sender.lastJobId } : { action: 'fronta' };
}
