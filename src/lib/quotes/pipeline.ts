// Pipeline stav zakázky (jobs.stage): stavy, povolené přechody a důvody ztráty na jednom
// místě. Kódy jsou ty, které už leží v D1 – `realizace` znamená Naplánováno, `hotovo`
// Realizováno a `odmitnuto` Ztraceno, takže stará data se čtou beze změny. Sdílí web
// i quotes-worker – relativní importy, žádné `@/` aliasy.

import type { JobsDb } from './jobs';

export const STAGES = [
  'poptavka',
  'podklady',
  'nabidka',
  'odeslano',
  'jednani',
  'prijato',
  'realizace',
  'hotovo',
  'hodnoceni',
  'uzavreno',
  'odmitnuto',
  'dotaz',
] as const;

export type JobStage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<JobStage, string> = {
  poptavka: 'Nová poptávka',
  podklady: 'Čeká na podklady',
  nabidka: 'Nabídka v přípravě',
  odeslano: 'Nabídka odeslána',
  jednani: 'Jednání',
  prijato: 'Přijato',
  realizace: 'Naplánováno',
  hotovo: 'Realizováno',
  hodnoceni: 'Hodnocení vyžádáno',
  uzavreno: 'Uzavřeno',
  odmitnuto: 'Ztraceno',
  dotaz: 'Dotaz',
};

/** Zakázka „žije“: ještě není realizovaná, ztracená ani uzavřená. */
export const ACTIVE_STAGES: readonly JobStage[] = ['poptavka', 'podklady', 'nabidka', 'odeslano', 'jednani', 'prijato', 'realizace'];
/** Realizace proběhla (s hodnocením i bez). */
export const REALIZED_STAGES: readonly JobStage[] = ['hotovo', 'hodnoceni', 'uzavreno'];
export const LOST_STAGE: JobStage = 'odmitnuto';
/** Do těchto stavů vede vlastní akce s daty (termín, datum realizace, přijetí nabídky), ne obecná změna stavu. */
export const STAGES_WITH_OWN_ACTION: readonly JobStage[] = ['prijato', 'realizace', 'hotovo'];

/** Rozhodnutí klienta (a ruční realizace z přehledu Zákazníci) jdou z každého otevřeného stavu. */
const DECIDED: JobStage[] = ['prijato', 'realizace', 'hotovo', 'odmitnuto'];

export const TRANSITIONS: Record<JobStage, readonly JobStage[]> = {
  poptavka: ['podklady', 'nabidka', 'odeslano', 'jednani', 'dotaz', ...DECIDED],
  podklady: ['nabidka', 'odeslano', 'jednani', ...DECIDED],
  nabidka: ['podklady', 'odeslano', 'jednani', ...DECIDED],
  odeslano: ['nabidka', 'jednani', ...DECIDED],
  jednani: ['nabidka', 'odeslano', ...DECIDED],
  prijato: ['realizace', 'hotovo', 'odmitnuto'],
  realizace: ['prijato', 'hotovo', 'odmitnuto'],
  hotovo: ['hodnoceni', 'uzavreno'],
  hodnoceni: ['uzavreno'],
  uzavreno: [],
  odmitnuto: ['poptavka', 'nabidka', 'jednani'],
  dotaz: ['poptavka', 'uzavreno'],
};

export const LOST_REASONS = {
  cena: 'Cena',
  termin: 'Termín',
  konkurence: 'Konkurence',
  bez_odpovedi: 'Bez odpovědi',
  mimo_obor: 'Mimo obor',
} as const;

export type LostReason = keyof typeof LOST_REASONS;

export function isStage(value: unknown): value is JobStage {
  return typeof value === 'string' && (STAGES as readonly string[]).includes(value);
}

export function isLostReason(value: unknown): value is LostReason {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(LOST_REASONS, value);
}

/** Popisek pro zobrazení; neznámý kód se ukáže tak, jak je. */
export function stageLabel(stage: string | null | undefined): string {
  if (!stage) return '—';
  return isStage(stage) ? STAGE_LABELS[stage] : stage;
}

/** Důvod ztráty; starší záznamy mají volný text a ukážou se tak, jak jsou. */
export function lostReasonLabel(reason: string | null | undefined): string | null {
  if (!reason) return null;
  return isLostReason(reason) ? LOST_REASONS[reason] : reason;
}

export function canTransition(from: string | null | undefined, to: JobStage): boolean {
  return isStage(from) && TRANSITIONS[from].includes(to);
}

/** Stavy, kam smí zakázka ze stavu `from` ručně přejít (v pořadí pipeline). */
export function allowedTargets(from: string | null | undefined): JobStage[] {
  return isStage(from) ? STAGES.filter((s) => TRANSITIONS[from].includes(s)) : [];
}

export async function logEvent(db: JobsDb, jobId: number, type: string, payload: unknown, actor: string | null, at?: string | null): Promise<void> {
  await db
    .prepare('INSERT INTO job_events (job_id, type, payload, actor, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(jobId, type, JSON.stringify(payload), actor, at || new Date().toISOString())
    .run();
}

export async function jobStage(db: JobsDb, jobId: number): Promise<string | null> {
  const row = await db.prepare('SELECT stage FROM jobs WHERE id = ?').bind(jobId).first<{ stage: string }>();
  return row?.stage ?? null;
}

export interface TransitionOptions {
  actor: string | null;
  /** Povinné při přechodu do Ztraceno. */
  reason?: string | null;
  at?: string;
  /** Automatický přechod: ze stavu mimo seznam se tiše nic nestane. */
  onlyFrom?: readonly string[];
  /** Přenos historie: zapisuje fakta z dat, graf přechodů se nekontroluje. */
  force?: boolean;
  /** Doplňky do záznamu v job_events (id nabídky, termín…). */
  event?: Record<string, unknown>;
}

/**
 * Přechod zakázky do stavu `to`. Vrací true, když se stav změnil; stejný stav je bez
 * změny (false). Nepovolený přechod nebo Ztraceno bez důvodu vyhodí chybu.
 */
export async function transitionStage(db: JobsDb, jobId: number, to: JobStage, opts: TransitionOptions): Promise<boolean> {
  const from = await jobStage(db, jobId);
  if (from === null) throw new Error(`Zakázka ${jobId} neexistuje.`);
  if (opts.onlyFrom && !opts.onlyFrom.includes(from)) return false;
  if (from === to) return false;
  if (!opts.force && !canTransition(from, to)) {
    throw new Error(`Ze stavu „${stageLabel(from)}“ nelze přejít do „${stageLabel(to)}“.`);
  }
  const reason = to === LOST_STAGE ? opts.reason ?? null : null;
  if (to === LOST_STAGE && !isLostReason(reason)) throw new Error('U ztracené zakázky vyberte důvod.');

  const at = opts.at ?? new Date().toISOString();
  // Ztracená a uzavřená zakázka už nemá další krok – jinak by dál visela v „Dnes udělat“.
  const clearStep = to === LOST_STAGE || to === 'uzavreno';
  const res = await db
    .prepare(
      `UPDATE jobs SET stage = ?, lost_reason = ?, updated_at = ?
              ${clearStep ? ', next_step = NULL, next_step_at = NULL' : ''}
        WHERE id = ? AND stage = ?`,
    )
    .bind(to, reason, at, jobId, from)
    .run();
  if (res.meta.changes === 0) return false;
  const closedQuotes = to === LOST_STAGE ? await closeQuotes(db, jobId, at) : [];
  if (from === LOST_STAGE) await reopenQuotes(db, jobId, at);
  await logEvent(db, jobId, 'stage', { from, to, ...(reason ? { reason } : {}), ...opts.event, ...(closedQuotes.length ? { closedQuotes } : {}) }, opts.actor, at);
  return true;
}

/** Se ztracenou zakázkou se zavřou i její rozdělané a odeslané nabídky. Vrací jejich původní stavy. */
async function closeQuotes(db: JobsDb, jobId: number, at: string): Promise<{ id: number; status: string }[]> {
  const row = await db
    .prepare(`SELECT json_group_array(json_object('id', id, 'status', status)) AS list FROM quotes WHERE job_id = ? AND status NOT IN ('prijato', 'odmitnuto')`)
    .bind(jobId)
    .first<{ list: string }>();
  const open = JSON.parse(row?.list ?? '[]') as { id: number; status: string }[];
  if (open.length) {
    await db
      .prepare(`UPDATE quotes SET status = 'odmitnuto', updated_at = ? WHERE job_id = ? AND status NOT IN ('prijato', 'odmitnuto')`)
      .bind(at, jobId)
      .run();
  }
  return open;
}

/** Znovu otevřená zakázka vrátí nabídkám stav, který měly, než je ztráta zavřela. */
async function reopenQuotes(db: JobsDb, jobId: number, at: string): Promise<void> {
  const row = await db
    .prepare(`SELECT payload FROM job_events WHERE job_id = ? AND type = 'stage' AND json_valid(payload) AND json_extract(payload, '$.to') = ? ORDER BY id DESC LIMIT 1`)
    .bind(jobId, LOST_STAGE)
    .first<{ payload: string }>();
  const closed = row ? (JSON.parse(row.payload) as { closedQuotes?: { id: number; status: string }[] }).closedQuotes : null;
  for (const q of Array.isArray(closed) ? closed : []) {
    await db.prepare(`UPDATE quotes SET status = ?, updated_at = ? WHERE id = ? AND job_id = ? AND status = 'odmitnuto'`).bind(q.status, at, q.id, jobId).run();
  }
}
