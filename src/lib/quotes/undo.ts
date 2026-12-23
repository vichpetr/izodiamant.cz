// Vratné úpravy správy (sloučení, přesun zprávy). Změna se zapíše jednou dávkou spolu
// s původními hodnotami; vrácení přepíše jen to, co mezitím nikdo nezměnil.
// Relativní importy, žádné `@/` aliasy (testy načítají soubor samostatně).

import type { JobsDb } from './jobs';

export interface BatchStmt {
  bind(...values: unknown[]): BatchStmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { last_row_id?: number | null; changes?: number } }>;
}
export interface BatchDb {
  prepare(query: string): BatchStmt;
  batch(statements: BatchStmt[]): Promise<unknown[]>;
}

type Row = Record<string, unknown>;
type Change = { table: string; ids: number[]; col: string; before: unknown; after: unknown };
interface Payload {
  changes: Change[];
  /** Smazané řádky – při vrácení se vloží zpět i s původním id. */
  removed: { table: string; row: Row }[];
  /** Řádky, které vznikly navíc – při vrácení se smažou. */
  added: { table: string; match: Row }[];
  /** Zakázky a zákazníci, na kterých úprava stojí (nesmějí být mezitím sloučeni jinam). */
  requires: { table: 'jobs' | 'customers'; id: number }[];
  /** Zakázka založená při úpravě – při vrácení zmizí, jen když v ní nic nezůstalo. */
  createdJob?: number;
  /** Přílohy zprávy, které nabídka dosud neměla – při vrácení z ní zmizí a zpráva o ně nepřijde. */
  files?: { quoteId: number; r2Key: string; attachmentId: number; fileId: number | null }[];
}

export type UndoKind = 'merge_jobs' | 'merge_customers' | 'move_message' | 'attach_messages';

export interface UndoRow {
  id: string;
  kind: UndoKind;
  label: string;
  customer_id: number | null;
  job_id: number | null;
  actor: string;
  created_at: string;
  undone_at: string | null;
}

const TABLES = new Set([
  'customers', 'jobs', 'quotes', 'quote_files', 'quote_messages', 'threads', 'messages', 'job_events', 'email_log',
  'review_matches', 'review_links', 'contact_identities', 'inbox_messages',
]);
const ident = (name: string) => {
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error('Neplatný název sloupce.');
  return name;
};
const table = (name: string) => {
  if (!TABLES.has(name)) throw new Error('Neznámá tabulka.');
  return name;
};

export class Reversible {
  private stmts: BatchStmt[] = [];
  private payload: Payload = { changes: [], removed: [], added: [], requires: [] };
  readonly id = crypto.randomUUID();
  constructor(private db: BatchDb) {}

  requires(name: 'jobs' | 'customers', id: number) {
    this.payload.requires.push({ table: name, id });
  }

  createdJob(id: number) {
    this.payload.createdJob = id;
  }

  /** Volá se před převzetím příloh (linkMailAttachments běží až po zápisu změny). */
  async takesFiles(quoteId: number, mailKey: string) {
    const { results } = await this.db
      .prepare(
        `SELECT a.id, a.r2_key, a.file_id FROM mail_attachments a
          WHERE a.mail_key = ? AND NOT EXISTS (SELECT 1 FROM quote_files f WHERE f.quote_id = ? AND f.r2_key = a.r2_key)`,
      )
      .bind(mailKey, quoteId)
      .all<{ id: number; r2_key: string; file_id: number | null }>();
    (this.payload.files ??= []).push(...results.map((a) => ({ quoteId, r2Key: a.r2_key, attachmentId: a.id, fileId: a.file_id })));
  }

  change(name: string, ids: number[], col: string, before: unknown, after: unknown) {
    if (!ids.length || before === after) return;
    this.payload.changes.push({ table: table(name), ids, col: ident(col), before, after });
    this.stmts.push(this.db.prepare(`UPDATE ${name} SET ${col} = ? WHERE id IN (SELECT value FROM json_each(?))`).bind(after, JSON.stringify(ids)));
  }

  /** Změní víc sloupců jednoho řádku podle jeho současných hodnot. */
  update(name: string, row: Row, next: Row) {
    for (const [col, value] of Object.entries(next)) this.change(name, [Number(row.id)], col, row[col] ?? null, value ?? null);
  }

  /** Přepojí všechny řádky tabulky z jednoho vlastníka na druhého. */
  async relink(name: string, col: string, from: number, to: number | null) {
    const { results } = await this.db.prepare(`SELECT id FROM ${table(name)} WHERE ${ident(col)} = ?`).bind(from).all<{ id: number }>();
    this.change(name, results.map((r) => r.id), col, from, to);
  }

  remove(name: string, row: Row, key = 'id') {
    this.payload.removed.push({ table: table(name), row: { ...row } });
    this.stmts.push(this.db.prepare(`DELETE FROM ${name} WHERE ${ident(key)} = ?`).bind(row[key]));
  }

  add(name: string, row: Row, match: Row = row) {
    this.payload.added.push({ table: table(name), match });
    this.stmts.push(insert(this.db, name, row));
  }

  /** Zápis, který se nevrací (záznam do historie). */
  log(stmt: BatchStmt) {
    this.stmts.push(stmt);
  }

  async commit(info: { kind: UndoKind; label: string; customerId?: number | null; jobId?: number | null; actor: string; at?: string }): Promise<string> {
    await this.db.batch([
      ...this.stmts,
      this.db
        .prepare('INSERT INTO crm_undo (id, kind, label, customer_id, job_id, payload, actor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(this.id, info.kind, info.label, info.customerId ?? null, info.jobId ?? null, JSON.stringify(this.payload), info.actor, info.at ?? new Date().toISOString()),
    ]);
    return this.id;
  }
}

function insert(db: BatchDb, name: string, row: Row): BatchStmt {
  const cols = Object.keys(row).map(ident);
  return db.prepare(`INSERT INTO ${table(name)} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).bind(...cols.map((c) => row[c] ?? null));
}

export async function undo(db: BatchDb, id: string, actor: string): Promise<UndoRow> {
  const row = await db.prepare('SELECT * FROM crm_undo WHERE id = ?').bind(id).first<UndoRow & { payload: string }>();
  if (!row) throw new Error('Úprava nebyla nalezena.');
  if (row.undone_at) throw new Error('Tahle úprava už je vrácená.');
  const p = JSON.parse(row.payload) as Payload;
  for (const r of p.requires) {
    const alive = await db
      .prepare(r.table === 'jobs' ? 'SELECT id FROM jobs WHERE id = ?' : 'SELECT id FROM customers WHERE id = ? AND merged_into_id IS NULL')
      .bind(r.id)
      .first();
    if (!alive) throw new Error('Záznam byl mezitím sloučen jinam. Nejdřív vraťte pozdější sloučení.');
  }
  const now = new Date().toISOString();
  const stmts: BatchStmt[] = [
    ...p.added.map((a) => {
      const cols = Object.keys(a.match).map(ident);
      return db.prepare(`DELETE FROM ${table(a.table)} WHERE ${cols.map((c) => `${c} IS ?`).join(' AND ')}`).bind(...cols.map((c) => a.match[c] ?? null));
    }),
    ...[...p.removed].reverse().map((r) => insert(db, r.table, r.row)),
    ...[...p.changes].reverse().map((c) =>
      db
        .prepare(`UPDATE ${table(c.table)} SET ${ident(c.col)} = ? WHERE id IN (SELECT value FROM json_each(?)) AND ${c.col} IS ?`)
        .bind(c.before ?? null, JSON.stringify(c.ids), c.after ?? null),
    ),
    ...(p.files ?? []).flatMap((f) => [
      db
        .prepare('UPDATE mail_attachments SET file_id = (SELECT id FROM quote_files WHERE id = ?) WHERE id = ? AND file_id IN (SELECT id FROM quote_files WHERE quote_id = ? AND r2_key = ?)')
        .bind(f.fileId, f.attachmentId, f.quoteId, f.r2Key),
      db.prepare('DELETE FROM quote_files WHERE quote_id = ? AND r2_key = ?').bind(f.quoteId, f.r2Key),
    ]),
    db.prepare('UPDATE crm_undo SET undone_at = ?, undone_by = ? WHERE id = ? AND undone_at IS NULL').bind(now, actor, id),
  ];
  if (p.createdJob) {
    stmts.push(
      db
        .prepare(
          `DELETE FROM jobs WHERE id = ? AND NOT EXISTS (SELECT 1 FROM quotes WHERE job_id = jobs.id)
             AND NOT EXISTS (SELECT 1 FROM messages WHERE job_id = jobs.id)`,
        )
        .bind(p.createdJob),
    );
  }
  if (row.job_id) {
    stmts.push(
      db
        .prepare(`INSERT INTO job_events (job_id, type, payload, actor, created_at) SELECT id, 'undo', ?, ?, ? FROM jobs WHERE id = ?`)
        .bind(JSON.stringify({ label: row.label }), actor, now, row.job_id),
    );
  }
  await db.batch(stmts);
  return { ...row, undone_at: now };
}

/** Ještě nevrácené úpravy zakázky nebo zákazníka za posledních 30 dnů (tlačítko „Vrátit“). */
export async function listUndo(db: BatchDb, owner: { jobId?: number; customerId?: number }): Promise<UndoRow[]> {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { results } = await db
    .prepare(
      `SELECT id, kind, label, customer_id, job_id, actor, created_at, undone_at FROM crm_undo
        WHERE undone_at IS NULL AND created_at >= ? AND (job_id = ? OR customer_id = ?) ORDER BY created_at DESC LIMIT 20`,
    )
    .bind(since, owner.jobId ?? -1, owner.customerId ?? -1)
    .all<UndoRow>();
  return results;
}

/** Kam se přesunula sloučená zakázka (starý odkaz přesměruje na novou). */
export async function mergedJobTarget(db: JobsDb, jobId: number): Promise<number | null> {
  const merged = await db
    .prepare(`SELECT job_id FROM crm_undo WHERE kind = 'merge_jobs' AND undone_at IS NULL AND payload LIKE ? ORDER BY created_at DESC LIMIT 1`)
    .bind(`%"table":"jobs","row":{"id":${jobId},%`)
    .first<{ job_id: number }>();
  return merged?.job_id ?? null;
}

/** Zakázka, ke které patří odkaz na hodnocení zrušený při sloučení – klient ho už mohl dostat. */
export async function mergedReviewJob(db: JobsDb, token: string): Promise<number | null> {
  const merged = await db
    .prepare(`SELECT job_id FROM crm_undo WHERE kind = 'merge_jobs' AND undone_at IS NULL AND instr(payload, ?) > 0 ORDER BY created_at DESC LIMIT 1`)
    .bind(`"table":"review_links","row":{"token":"${token}"`)
    .first<{ job_id: number }>();
  let jobId = merged?.job_id ?? null;
  // Zakázka mohla být sloučená dál.
  for (let i = 0; jobId && i < 10; i++) {
    if (await db.prepare('SELECT id FROM jobs WHERE id = ?').bind(jobId).first()) return jobId;
    jobId = await mergedJobTarget(db, jobId);
  }
  return null;
}
