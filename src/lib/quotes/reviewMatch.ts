// Párování nových recenzí (Google, Mapy.com z workeru `worker/`) se zakázkou. Návrh dělá
// čistá funkce podle jména a data, uloží se až po potvrzení člověkem – nic se nepáruje samo.
// Relativní importy, žádné `@/` aliasy (testy tahají soubor přes node --test).

import { canTransition } from './pipeline';

interface ReviewStmt {
  bind(...values: unknown[]): ReviewStmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

export interface ReviewMatchDb {
  prepare(query: string): ReviewStmt;
  batch(statements: ReviewStmt[]): Promise<unknown[]>;
}

export type ReviewSource = 'google' | 'firmy';

export const REVIEW_SOURCE_LABELS: Record<ReviewSource, string> = { google: 'Google', firmy: 'Mapy.com' };

/** Recenze tak, jak ji vrací worker recenzí (`reviews[]`). */
export interface WorkerReview {
  id: string;
  source: ReviewSource;
  author: string;
  /** YYYY-MM-DD */
  date: string;
  rating: number;
  text: string;
}

export interface MatchCandidate {
  jobId: number;
  customerName: string;
  title: string | null;
  stage: string;
  realizedAt: string | null;
  /** První odeslané poděkování s prosbou o hodnocení. */
  requestedAt: string | null;
}

export interface MatchSuggestion {
  jobId: number;
  score: number;
  reason: string;
}

/** Pod tímto skóre se nic nenavrhuje (samotné křestní jméno nebo příjmení nestačí). */
export const MATCH_THRESHOLD = 0.7;
/** Jak dlouho po realizaci / prosbě o hodnocení ještě recenzi přiřazujeme. */
export const MATCH_WINDOW_DAYS = 60;
const RECENT_DAYS = 14;
const DAY = 86_400_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ─── Odpověď workeru ────────────────────────────────────────────────────────

/** Bezpečné čtení `reviews[]` z odpovědi workeru; neplatné položky se zahodí. */
export function parseWorkerReviews(json: unknown): WorkerReview[] {
  const list = (json as { reviews?: unknown } | null)?.reviews;
  if (!Array.isArray(list)) return [];
  const out: WorkerReview[] = [];
  for (const r of list as Record<string, unknown>[]) {
    if (!r || typeof r.id !== 'string' || !r.id || r.id.length > 200) continue;
    if (r.source !== 'google' && r.source !== 'firmy') continue;
    if (typeof r.author !== 'string' || !r.author.trim()) continue;
    if (typeof r.date !== 'string' || !DATE_RE.test(r.date)) continue;
    const rating = Number(r.rating);
    out.push({
      id: r.id,
      source: r.source,
      author: r.author.trim().slice(0, 200),
      date: r.date,
      rating: Number.isFinite(rating) ? Math.min(5, Math.max(1, Math.round(rating))) : 5,
      text: typeof r.text === 'string' ? r.text.slice(0, 2000) : '',
    });
  }
  return out;
}

export const WORKER_TIMEOUT_MS = 4000;

/** Recenze z workeru; výpadek, chybový status nebo timeout = prázdný seznam. */
export async function fetchWorkerReviews(url: string | null, opts: { fetch?: typeof fetch; timeoutMs?: number } = {}): Promise<WorkerReview[]> {
  if (!url) return [];
  const doFetch = opts.fetch ?? fetch;
  try {
    const res = await doFetch(url, { cache: 'no-store', signal: AbortSignal.timeout(opts.timeoutMs ?? WORKER_TIMEOUT_MS) });
    return res.ok ? parseWorkerReviews(await res.json()) : [];
  } catch {
    return [];
  }
}

// ─── Shoda jména ────────────────────────────────────────────────────────────

const TITLES = new Set(['ing', 'mgr', 'bc', 'phd', 'mudr', 'mvdr', 'rndr', 'judr', 'phdr', 'paeddr', 'doc', 'prof', 'dis', 'csc', 'arch', 'mba']);

/** Jméno → slova bez diakritiky, velikosti písmen, interpunkce a titulů. */
export function nameTokens(name: string | null | undefined): string[] {
  return String(name ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\bph\.\s*d\b/g, ' ')
    .replace(/[^a-z]+/g, ' ')
    .trim()
    .split(' ')
    .filter((t) => t && !TITLES.has(t));
}

/**
 * Shoda jména autora recenze se jménem zákazníka, nezávisle na pořadí. Každé slovo autora
 * musí odpovídat jinému slovu zákazníka – celé, nebo jako iniciála („Jan N.“).
 */
export function nameMatch(author: string, customer: string): { score: number; reason: string } | null {
  const a = nameTokens(author);
  const rest = nameTokens(customer);
  if (!a.length || !rest.length) return null;
  let full = 0;
  let initials = 0;
  // Celá slova napřed, ať iniciála nespotřebuje slovo, které jiné slovo autora potřebuje celé.
  const pending: string[] = [];
  for (const t of a) {
    const i = t.length > 1 ? rest.indexOf(t) : -1;
    if (i >= 0) {
      rest.splice(i, 1);
      full++;
    } else pending.push(t);
  }
  for (const t of pending) {
    if (t.length !== 1) return null;
    const i = rest.findIndex((r) => r.startsWith(t));
    if (i < 0) return null;
    rest.splice(i, 1);
    initials++;
  }
  if (full >= 2) return { score: 1, reason: 'celé jméno' };
  if (full === 1 && initials >= 1) return { score: 0.85, reason: 'jméno a iniciála příjmení' };
  if (full === 1) return { score: 0.55, reason: 'jen jedno jméno' };
  return null;
}

// ─── Návrh párování ─────────────────────────────────────────────────────────

const day = (iso: string | null) => (iso ? Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) : NaN);

/**
 * Zakázky, ke kterým recenze nejspíš patří, od nejlepší. Recenze musí být napsaná v den
 * realizace / prosby nebo po něm a nejvýš MATCH_WINDOW_DAYS po pozdějším z nich.
 */
export function suggestMatches(review: Pick<WorkerReview, 'author' | 'date'>, candidates: MatchCandidate[]): MatchSuggestion[] {
  const reviewed = day(review.date);
  if (Number.isNaN(reviewed)) return [];
  const out: MatchSuggestion[] = [];
  for (const c of candidates) {
    const anchors = [day(c.realizedAt), day(c.requestedAt)].filter((t) => !Number.isNaN(t));
    if (!anchors.length) continue;
    const start = Math.min(...anchors);
    const end = Math.max(...anchors) + MATCH_WINDOW_DAYS * DAY;
    if (reviewed < start || reviewed > end) continue;
    const name = nameMatch(review.author, c.customerName);
    if (!name) continue;
    const days = Math.round((reviewed - Math.max(...anchors)) / DAY);
    const recent = days <= RECENT_DAYS;
    const score = Math.min(1, Math.round((name.score + (recent ? 0.1 : 0)) * 100) / 100);
    if (score < MATCH_THRESHOLD) continue;
    const when = days <= 0 ? 'v den realizace / prosby' : `${days} ${days === 1 ? 'den' : days < 5 ? 'dny' : 'dní'} po realizaci / prosbě`;
    out.push({ jobId: c.jobId, score, reason: `${name.reason}, ${when}` });
  }
  return out.sort((x, y) => y.score - x.score || y.jobId - x.jobId);
}

// ─── Databáze ───────────────────────────────────────────────────────────────

/** Zakázky, ke kterým může recenze patřit: realizované nebo čekající na hodnocení. */
export async function matchCandidates(db: ReviewMatchDb): Promise<MatchCandidate[]> {
  const { results } = await db
    .prepare(
      `SELECT j.id AS jobId, c.name AS customerName, j.title, j.stage, j.realized_at AS realizedAt,
              (SELECT min(created_at) FROM messages WHERE job_id = j.id AND kind = 'podekovani' AND direction = 'out' AND status = 'ok') AS requestedAt
         FROM jobs j JOIN customers c ON c.id = j.customer_id
        WHERE (j.realized_at IS NOT NULL OR j.stage IN ('hotovo', 'hodnoceni')) AND c.merged_into_id IS NULL
        ORDER BY coalesce(j.realized_at, j.updated_at) DESC, j.id DESC`,
    )
    .bind()
    .all<MatchCandidate>();
  return results;
}

/** Id recenzí, o kterých už člověk rozhodl (potvrzené i zamítnuté). */
export async function decidedReviewIds(db: ReviewMatchDb): Promise<Set<string>> {
  const { results } = await db.prepare('SELECT review_id FROM review_matches').bind().all<{ review_id: string }>();
  return new Set(results.map((r) => r.review_id));
}

export interface PendingReviewMatch {
  review: WorkerReview;
  suggestion: MatchSuggestion & { customerName: string; title: string | null; realizedAt: string | null };
}

/** Nerozhodnuté recenze s návrhem zakázky nad prahem; ostatní se nenabízí. */
export async function pendingReviewMatches(db: ReviewMatchDb, reviews: WorkerReview[]): Promise<{ pending: PendingReviewMatch[]; candidates: MatchCandidate[] }> {
  if (!reviews.length) return { pending: [], candidates: [] };
  const [decided, candidates] = await Promise.all([decidedReviewIds(db), matchCandidates(db)]);
  const byId = new Map(candidates.map((c) => [c.jobId, c]));
  const pending: PendingReviewMatch[] = [];
  for (const review of reviews) {
    if (decided.has(review.id)) continue;
    const [best] = suggestMatches(review, candidates);
    const job = best && byId.get(best.jobId);
    if (job) pending.push({ review, suggestion: { ...best, customerName: job.customerName, title: job.title, realizedAt: job.realizedAt } });
  }
  return { pending, candidates };
}

/** Všechny kandidátní zakázky pro ruční výběr „Jiná zakázka“, od nejnovější realizace. */
export function matchJobOptions(candidates: MatchCandidate[]): { jobId: number; label: string }[] {
  return candidates.map((c) => ({
    jobId: c.jobId,
    label: [c.customerName, c.title, c.realizedAt ? `realizace ${c.realizedAt.slice(0, 10)}` : null].filter(Boolean).join(' · '),
  }));
}

export type ReviewDecision = Pick<WorkerReview, 'id' | 'source' | 'author' | 'rating' | 'date'>;

const ALREADY_DECIDED = 'O této recenzi už bylo rozhodnuto.';

async function isDecided(db: ReviewMatchDb, reviewId: string): Promise<boolean> {
  return (await db.prepare('SELECT 1 AS x FROM review_matches WHERE review_id = ?').bind(reviewId).first()) !== null;
}

function decisionStmt(db: ReviewMatchDb, review: ReviewDecision, jobId: number | null, status: 'potvrzeno' | 'zamitnuto', actor: string | null, at: string): ReviewStmt {
  return db
    .prepare(
      `INSERT INTO review_matches (review_id, source, job_id, status, author, rating, reviewed_at, decided_by, decided_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(review.id, review.source, jobId, status, review.author, review.rating, review.date, actor, at);
}

async function runDecision(db: ReviewMatchDb, reviewId: string, statements: ReviewStmt[]): Promise<void> {
  try {
    await db.batch(statements);
  } catch (err) {
    if (await isDecided(db, reviewId).catch(() => false)) throw new Error(ALREADY_DECIDED);
    throw err;
  }
}

/**
 * Člověk potvrdil, že recenze patří k zakázce: uloží párování, hodnocení = napsáno (tím
 * končí připomínky) a zakázka jde do Uzavřeno, pokud to pipeline z jejího stavu dovolí.
 * Vše v jedné dávce (D1 batch = transakce), takže selhání nenechá párování bez zakázky
 * v Uzavřeno a recenze se dá potvrdit znovu. Vrací, jestli se zakázka uzavřela.
 */
export async function confirmReviewMatch(db: ReviewMatchDb, review: ReviewDecision, jobId: number, actor: string | null, now = new Date()): Promise<{ closed: boolean }> {
  const job = await db.prepare('SELECT stage FROM jobs WHERE id = ?').bind(jobId).first<{ stage: string }>();
  if (!job) throw new Error(`Zakázka ${jobId} neexistuje.`);
  if (await isDecided(db, review.id)) throw new Error(ALREADY_DECIDED);
  const from = job.stage;
  const at = now.toISOString();
  const event = (type: string, payload: unknown) =>
    db.prepare('INSERT INTO job_events (job_id, type, payload, actor, created_at) VALUES (?, ?, ?, ?, ?)').bind(jobId, type, JSON.stringify(payload), actor, at);
  const statements = [
    decisionStmt(db, review, jobId, 'potvrzeno', actor, at),
    db.prepare(`UPDATE jobs SET review_status = 'napsano', updated_at = ? WHERE id = ?`).bind(at, jobId),
    event('review', { status: 'napsano', reviewId: review.id, source: review.source, rating: review.rating }),
  ];
  const close = canTransition(from, 'uzavreno');
  if (close) {
    // Stejný zápis jako transitionStage v pipeline.ts, jen uvnitř dávky. Událost stage
    // se zapíše, jen když UPDATE stav opravdu změnil (souběžná změna stavu = beze změny).
    statements.push(
      db
        .prepare(`UPDATE jobs SET stage = 'uzavreno', lost_reason = NULL, updated_at = ?, next_step = NULL, next_step_at = NULL WHERE id = ? AND stage = ?`)
        .bind(at, jobId, from),
      db
        .prepare('INSERT INTO job_events (job_id, type, payload, actor, created_at) SELECT ?, ?, ?, ?, ? WHERE changes() = 1')
        .bind(jobId, 'stage', JSON.stringify({ from, to: 'uzavreno', reviewId: review.id }), actor, at),
    );
  }
  await runDecision(db, review.id, statements);
  if (!close) return { closed: false };
  const after = await db.prepare('SELECT stage FROM jobs WHERE id = ?').bind(jobId).first<{ stage: string }>();
  return { closed: after?.stage === 'uzavreno' };
}

/** Recenze není od našeho zákazníka – už se nenabídne. */
export async function rejectReviewMatch(db: ReviewMatchDb, review: ReviewDecision, actor: string | null, now = new Date()): Promise<void> {
  if (await isDecided(db, review.id)) throw new Error(ALREADY_DECIDED);
  await runDecision(db, review.id, [decisionStmt(db, review, null, 'zamitnuto', actor, now.toISOString())]);
}
