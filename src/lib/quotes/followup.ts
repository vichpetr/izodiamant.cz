// Připomínky (crm/follow-up): které nabídky čekají na klienta tak dlouho, že je čas se
// ozvat, a co jim poslat. Koncept vždy potvrzuje člověk. Sdílí web (panel „Dnes udělat“)
// i quotes-worker (odeslání připomínky) – relativní importy, žádné `@/` aliasy.

import { logEvent, type JobsDb } from './jobs';
import { ACTIVE_STAGES, LOST_STAGE, REALIZED_STAGES, isLostReason, transitionStage } from './pipeline';

/** Dny bez reakce, po kterých se navrhne další krok. */
export const FOLLOW_UP_DAYS = {
  /** „Čeká na údaje“ bez pohybu → dotaz na podklady. */
  podklady: 5,
  /** Odeslaná nabídka bez reakce → první připomínka. */
  pripominka1: 7,
  /** … druhá připomínka (počítáno od odeslání). */
  pripominka2: 21,
  /** Po poslední připomínce bez reakce → návrh „Ztraceno“. */
  ztraceno: 7,
} as const;

/** Odložení položky tlačítkem „Odložit“. */
export const SNOOZE_DAYS = 7;

export type FollowUpKind = 'podklady' | 'pripominka1' | 'pripominka2' | 'ztraceno';

export const FOLLOW_UP_LABELS: Record<FollowUpKind, string> = {
  podklady: 'Dotaz na podklady',
  pripominka1: '1. připomínka nabídky',
  pripominka2: '2. připomínka nabídky',
  ztraceno: 'Návrh: ztraceno',
};

export interface FollowUp {
  kind: FollowUpKind;
  quoteId: number;
  jobId: number | null;
  number: string | null;
  status: 'ceka_na_udaje' | 'odeslano';
  clientName: string;
  clientEmail: string | null;
  place: string | null;
  /** Od kdy se čeká (odeslání, poslední zpráva klienta, poslední připomínka). */
  waitingSince: string;
  days: number;
  missing: string[];
  /** Kolik připomínek už od posledního kontaktu odešlo. */
  reminders: number;
}

export interface FollowUpDb {
  prepare(query: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      run(): Promise<{ meta: { last_row_id?: number | null } }>;
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
    };
  };
}

export interface FollowUpRow {
  id: number;
  job_id: number | null;
  number: string | null;
  status: 'ceka_na_udaje' | 'odeslano';
  client_name: string;
  client_email: string | null;
  site_name: string | null;
  site_address: string | null;
  city: string | null;
  missing: string | null;
  created_at: string;
  updated_at: string;
  next_step_at: string | null;
  stage: string | null;
  sent_at: string | null;
  last_in: string | null;
  last_in_job: string | null;
  reminders: string | null;
}

const DAY = 86_400_000;
const daysBetween = (from: string, now: Date) => Math.floor((now.getTime() - Date.parse(from)) / DAY);
const maxIso = (...values: (string | null | undefined)[]) =>
  values.filter((v): v is string => Boolean(v)).reduce((a, b) => (b > a ? b : a), '');

/** Zakázky v těchto stavech už nikdo nepřipomíná (rozhodnuto nebo se realizuje). */
const CLOSED_STAGES: readonly string[] = ['prijato', 'realizace', ...REALIZED_STAGES, LOST_STAGE];

function parseList(raw: string | null): string[] {
  try {
    const v = JSON.parse(raw ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Rozhodnutí pro jednu nabídku (bez DB – kvůli testům). */
export function followUpFor(row: FollowUpRow, now: Date): FollowUp | null {
  if (row.next_step_at && row.next_step_at > now.toISOString()) return null;
  if (row.stage && CLOSED_STAGES.includes(row.stage)) return null;
  const lastIn = maxIso(row.last_in, row.last_in_job);
  const allReminders = (row.reminders ?? '').split(',').filter(Boolean).sort();

  let kind: FollowUpKind | null = null;
  let since: string;
  let reminders: string[];
  if (row.status === 'ceka_na_udaje') {
    // Hodiny běží od založení, poslední zprávy klienta nebo úpravy nabídky.
    since = maxIso(row.created_at, lastIn);
    reminders = allReminders.filter((r) => r > since);
    if (reminders.length === 0) {
      since = maxIso(since, row.updated_at);
      if (daysBetween(since, now) >= FOLLOW_UP_DAYS.podklady) kind = 'podklady';
    } else {
      since = reminders[reminders.length - 1];
      if (daysBetween(since, now) >= FOLLOW_UP_DAYS.ztraceno) kind = 'ztraceno';
    }
  } else {
    // Odeslaná nabídka: od odeslání, případně od poslední zprávy klienta (začne znovu).
    since = maxIso(row.sent_at ?? row.updated_at, lastIn);
    reminders = allReminders.filter((r) => r > since);
    const sinceSent = daysBetween(since, now);
    if (reminders.length === 0 && sinceSent >= FOLLOW_UP_DAYS.pripominka1) kind = 'pripominka1';
    else if (reminders.length === 1 && sinceSent >= FOLLOW_UP_DAYS.pripominka2) kind = 'pripominka2';
    else if (reminders.length >= 2) {
      const last = reminders[reminders.length - 1];
      if (daysBetween(last, now) >= FOLLOW_UP_DAYS.ztraceno) {
        kind = 'ztraceno';
        since = last;
      }
    }
  }
  if (!kind) return null;
  return {
    kind,
    quoteId: row.id,
    jobId: row.job_id,
    number: row.number,
    status: row.status,
    clientName: row.client_name,
    clientEmail: row.client_email,
    place: row.site_name || row.site_address || row.city || null,
    waitingSince: since,
    days: daysBetween(since, now),
    missing: parseList(row.missing),
    reminders: reminders.length,
  };
}

/** Nabídky, u kterých je dnes čas se klientovi ozvat (nejdéle čekající první). */
export async function dueFollowUps(db: FollowUpDb, now = new Date()): Promise<FollowUp[]> {
  const { results } = await db
    .prepare(
      `SELECT q.id, q.job_id, q.number, q.status, q.client_name, q.client_email, q.site_name, q.site_address, q.city,
              q.missing, q.created_at, q.updated_at, j.next_step_at, j.stage,
              (SELECT max(created_at) FROM quote_messages WHERE quote_id = q.id AND kind = 'sent' AND status = 'ok') AS sent_at,
              (SELECT max(created_at) FROM quote_messages WHERE quote_id = q.id AND direction = 'in') AS last_in,
              (SELECT max(created_at) FROM messages WHERE job_id = q.job_id AND direction = 'in' AND status = 'ok') AS last_in_job,
              (SELECT group_concat(created_at) FROM quote_messages WHERE quote_id = q.id AND kind = 'pripominka' AND status = 'ok') AS reminders
         FROM quotes q LEFT JOIN jobs j ON j.id = q.job_id
        WHERE q.status IN ('ceka_na_udaje', 'odeslano')`,
    )
    .bind()
    .all<FollowUpRow>();
  return results
    .map((r) => followUpFor(r, now))
    .filter((f): f is FollowUp => f !== null)
    .sort((a, b) => a.waitingSince.localeCompare(b.waitingSince));
}

/** Ruční další krok zakázky, jehož termín už nastal (panel „Dnes udělat“). */
export interface NextStep {
  jobId: number;
  title: string | null;
  customerName: string | null;
  nextStep: string;
  nextStepAt: string;
  quoteId: number | null;
}

const DONE_STAGES = [...REALIZED_STAGES, LOST_STAGE];

export async function dueNextSteps(db: FollowUpDb, now = new Date()): Promise<NextStep[]> {
  const { results } = await db
    .prepare(
      `SELECT j.id AS jobId, j.title, c.name AS customerName, j.next_step AS nextStep, j.next_step_at AS nextStepAt,
              (SELECT max(id) FROM quotes WHERE job_id = j.id) AS quoteId
         FROM jobs j LEFT JOIN customers c ON c.id = j.customer_id
        WHERE j.next_step IS NOT NULL AND trim(j.next_step) != '' AND j.next_step_at IS NOT NULL AND j.next_step_at <= ?
          AND j.stage NOT IN (${DONE_STAGES.map(() => '?').join(',')})
        ORDER BY j.next_step_at`,
    )
    .bind(now.toISOString(), ...DONE_STAGES)
    .all<NextStep>();
  return results;
}

/** Nastaví zakázce další krok a termín (prázdný text krok smaže). */
export async function setNextStep(db: JobsDb, jobId: number, step: string | null, at: string | null, actor: string | null): Promise<void> {
  const text = step?.trim().slice(0, 200) || null;
  const when = text ? at : null;
  await db.prepare('UPDATE jobs SET next_step = ?, next_step_at = ? WHERE id = ?').bind(text, when, jobId).run();
  await logEvent(db, jobId, 'next_step', { step: text, at: when }, actor);
}

/** Odloží připomínky zakázky o {@link SNOOZE_DAYS} dní (termín dalšího kroku). */
export async function snoozeJob(db: JobsDb, jobId: number, actor: string | null, now = new Date()): Promise<string> {
  const until = new Date(now.getTime() + SNOOZE_DAYS * DAY).toISOString();
  await db
    .prepare('UPDATE jobs SET next_step_at = ? WHERE id = ?')
    .bind(until, jobId)
    .run();
  await logEvent(db, jobId, 'next_step', { snooze: true, at: until }, actor);
  return until;
}

/** Nabídka i zakázka jako ztracená, s důvodem z `LOST_REASONS` (do metrik trychtýře). */
export async function markLost(db: JobsDb, quoteId: number, reason: string, actor: string | null, now = new Date()): Promise<void> {
  if (!isLostReason(reason)) throw new Error('Vyberte důvod ztráty.');
  const at = now.toISOString();
  await db.prepare(`UPDATE quotes SET status = 'odmitnuto', updated_at = ? WHERE id = ?`).bind(at, quoteId).run();
  const q = await db.prepare('SELECT job_id FROM quotes WHERE id = ?').bind(quoteId).first<{ job_id: number | null }>();
  if (!q?.job_id) return;
  // Zakázka je ztracená, jen když na ní nezůstala jiná živá nabídka.
  const other = await db
    .prepare(`SELECT id FROM quotes WHERE job_id = ? AND id != ? AND status NOT IN ('odmitnuto') LIMIT 1`)
    .bind(q.job_id, quoteId)
    .first<{ id: number }>();
  if (other) return;
  await transitionStage(db, q.job_id, LOST_STAGE, { actor, reason, at, onlyFrom: ACTIVE_STAGES, event: { quoteId } });
}

/** „Vyřízeno, odpověď není potřeba“: zakázka přestane čekat na nás, dokud klient znovu nenapíše. */
export async function markHandled(db: JobsDb, jobId: number, actor: string | null, now = new Date()): Promise<void> {
  await db.prepare('UPDATE jobs SET handled_at = ? WHERE id = ?').bind(now.toISOString(), jobId).run();
  await logEvent(db, jobId, 'handled', {}, actor);
}
