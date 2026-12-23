// Komunikace zákazníka napříč zakázkami, zprávy bez zákazníka a jejich přiřazení či přesun.
// Přiřazení i přesun jdou vrátit (undo.ts). Relativní importy, žádné `@/` aliasy.

import { createJob, linkMailAttachments, recordMessage } from './jobs';
import { ACTIVE_STAGES } from './pipeline';
import { buildTimeline, type TimelineEvent, type TimelineItem, type TimelineMessage } from './timeline';
import { Reversible, type BatchDb } from './undo';

/** Všechno, co se zákazníka týká: zprávy a hovory všech zakázek i bez zakázky, rozesílky a změny stavů (nejnovější první). */
export async function customerTimeline(db: BatchDb, customerId: number): Promise<TimelineItem[]> {
  const [messages, events, mails] = await Promise.all([
    db
      .prepare(
        `SELECT * FROM messages WHERE kind <> 'koncept' AND (customer_id = ? OR job_id IN (SELECT id FROM jobs WHERE customer_id = ?))
          ORDER BY created_at DESC, id DESC LIMIT 500`,
      )
      .bind(customerId, customerId)
      .all<TimelineMessage>(),
    db
      .prepare(
        `SELECT e.* FROM job_events e JOIN jobs j ON j.id = e.job_id
          WHERE j.customer_id = ? AND e.type IN ('stage', 'note', 'merge', 'merge_jobs', 'review_click', 'undo') ORDER BY e.id DESC LIMIT 300`,
      )
      .bind(customerId)
      .all<TimelineEvent>(),
    // Rozesílky a starší e-maily, které nemají zprávu v konverzaci.
    db
      .prepare(
        `SELECT e.id, e.kind, e.subject, e.to_email, e.status, e.error, e.sent_at AS created_at FROM email_log e
          WHERE e.customer_id = ? AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.message_id = e.resend_id)
          ORDER BY e.sent_at DESC LIMIT 200`,
      )
      .bind(customerId)
      .all<{ id: number; kind: string | null; subject: string; to_email: string; status: string; error: string | null; created_at: string }>(),
  ]);
  const items = buildTimeline(messages.results, events.results);
  for (const mail of mails.results) {
    items.push({
      key: `mail-${mail.id}`,
      at: mail.created_at,
      type: 'outgoing',
      label: mail.kind === 'rozesilka' ? 'Hromadný e-mail' : 'E-mail',
      text: '',
      jobId: null,
      message: {
        id: 0, direction: 'out', kind: 'zprava', message_id: null, in_reply_to: null, references_ids: null, from_email: null, from_name: null,
        to_email: mail.to_email, subject: mail.subject, body_text: null, ai_label: null, status: mail.status === 'error' ? 'error' : 'ok',
        error: mail.error, created_at: mail.created_at,
      },
    });
  }
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.key.localeCompare(a.key, 'en', { numeric: true }));
}

/** Zpráva, která nepatří žádné zakázce ani zákazníkovi. Klíč: `schranka-<id>` nebo `zprava-<id>`. */
export interface UnassignedMessage {
  key: string;
  from_email: string | null;
  from_name: string | null;
  subject: string | null;
  preview: string | null;
  at: string;
  status: string;
}

export async function listUnassigned(db: BatchDb): Promise<UnassignedMessage[]> {
  const { results } = await db
    .prepare(
      `SELECT 'schranka-' || i.id AS key, i.from_email, i.from_name, i.subject, substr(i.body_text, 1, 200) AS preview,
              coalesce(i.received_at, i.processed_at) AS at, i.status
         FROM inbox_messages i LEFT JOIN messages m ON m.id = i.msg_id
        WHERE i.quote_id IS NULL AND i.status <> 'chyba' AND (m.id IS NULL OR (m.job_id IS NULL AND m.customer_id IS NULL))
       UNION ALL
       SELECT 'zprava-' || m.id, m.from_email, m.from_name, m.subject, substr(m.body_text, 1, 200), m.created_at, m.kind
         FROM messages m
        WHERE m.job_id IS NULL AND m.customer_id IS NULL AND m.direction = 'in'
          AND NOT EXISTS (SELECT 1 FROM inbox_messages i WHERE i.msg_id = m.id)
        ORDER BY at DESC LIMIT 200`,
    )
    .bind()
    .all<UnassignedMessage>();
  return results;
}

interface InboxRow {
  id: number;
  message_id: string;
  from_email: string | null;
  from_name: string | null;
  subject: string | null;
  body_text: string | null;
  received_at: string | null;
  processed_at: string;
  msg_id: number | null;
  quote_id: number | null;
  status: string;
}

export interface MessageTarget {
  customerId: number;
  /** Zakázka zákazníka, `nova` = založit novou, null = jen k zákazníkovi. */
  jobId: number | 'nova' | null;
}

async function resolveTarget(db: BatchDb, target: MessageTarget, subject: string | null, actor: string): Promise<{ jobId: number | null; customerId: number }> {
  const customer = await db.prepare('SELECT id FROM customers WHERE id = ? AND merged_into_id IS NULL').bind(target.customerId).first();
  if (!customer) throw new Error('Zákazník nebyl nalezen.');
  if (target.jobId === 'nova') {
    const jobId = await createJob(db, { customerId: target.customerId, title: subject, stage: 'poptavka', source: 'email', createdBy: actor });
    return { jobId, customerId: target.customerId };
  }
  if (target.jobId) {
    const job = await db.prepare('SELECT customer_id FROM jobs WHERE id = ?').bind(target.jobId).first<{ customer_id: number | null }>();
    if (!job || job.customer_id !== target.customerId) throw new Error('Zakázka nepatří vybranému zákazníkovi.');
  }
  return { jobId: target.jobId, customerId: target.customerId };
}

/** Přepojí zprávu i její stopu ve staré evidenci (schránka, zprávy nabídky). */
async function place(db: BatchDb, change: Reversible, messageId: number, jobId: number | null, customerId: number | null): Promise<{ message_id: string | null; quoteId: number | null }> {
  const message = await db.prepare('SELECT * FROM messages WHERE id = ?').bind(messageId).first<Record<string, unknown> & { id: number; thread_id: number | null; message_id: string | null; kind: string }>();
  if (!message) throw new Error('Zpráva nebyla nalezena.');
  change.update('messages', message, {
    job_id: jobId,
    customer_id: jobId ? null : customerId,
    match_rule: 'rucne',
    match_confidence: 1,
    kind: jobId && message.kind === 'dotaz' ? 'odpoved' : message.kind,
  });
  if (message.thread_id) {
    const thread = await db
      .prepare('SELECT t.*, (SELECT count(*) FROM messages WHERE thread_id = t.id) AS size FROM threads t WHERE t.id = ?')
      .bind(message.thread_id)
      .first<Record<string, unknown> & { id: number; size: number }>();
    if (thread?.size === 1) change.update('threads', thread, { job_id: jobId });
  }
  const quote = jobId
    ? await db.prepare(`SELECT id FROM quotes WHERE job_id = ? ORDER BY status = 'odmitnuto', created_at DESC, id DESC LIMIT 1`).bind(jobId).first<{ id: number }>()
    : null;
  if (message.message_id) {
    const inbox = await db.prepare('SELECT * FROM inbox_messages WHERE msg_id = ? OR message_id = ?').bind(messageId, message.message_id).all<Record<string, unknown>>();
    for (const row of inbox.results) change.update('inbox_messages', row, { quote_id: quote?.id ?? null, msg_id: messageId, status: 'odpoved' });
    const legacy = await db.prepare(`SELECT * FROM quote_messages WHERE message_id = ? AND direction = 'in'`).bind(message.message_id).all<Record<string, unknown>>();
    for (const row of legacy.results) {
      if (quote) change.update('quote_messages', row, { quote_id: quote.id });
      else change.remove('quote_messages', row);
    }
  }
  if (quote && message.message_id) await change.takesFiles(quote.id, message.message_id);
  return { message_id: message.message_id, quoteId: quote?.id ?? null };
}

const jobTitle = async (db: BatchDb, jobId: number) => {
  const row = await db.prepare('SELECT title, site_address FROM jobs WHERE id = ?').bind(jobId).first<{ title: string | null; site_address: string | null }>();
  return row?.title || row?.site_address || `č. ${jobId}`;
};

/** Zakázka ožije časem zprávy (řazení seznamu), nikdy ne posunem dozadu. */
async function afterPlacing(db: BatchDb, messageIds: number[], jobId: number | null, quoteId: number | null) {
  for (const id of messageIds) {
    // Přílohy zprávy, která ve schránce čekala bez zakázky.
    await db
      .prepare('UPDATE mail_attachments SET message_id = ? WHERE message_id IS NULL AND mail_key = (SELECT message_id FROM messages WHERE id = ?)')
      .bind(id, id)
      .run();
    if (!jobId) continue;
    await db
      .prepare('UPDATE jobs SET updated_at = (SELECT created_at FROM messages WHERE id = ?) WHERE id = ? AND updated_at < (SELECT created_at FROM messages WHERE id = ?)')
      .bind(id, jobId, id)
      .run();
    const message = await db.prepare('SELECT message_id FROM messages WHERE id = ?').bind(id).first<{ message_id: string | null }>();
    if (quoteId && message?.message_id) await linkMailAttachments(db, { mailKey: message.message_id }, { quoteId, jobId, messageId: id });
  }
}

/** Přiřadí zprávy bez zákazníka k zákazníkovi (a případně k jeho zakázce). */
export async function attachMessages(db: BatchDb, keys: string[], target: MessageTarget, actor: string): Promise<{ undoId: string; jobId: number | null; count: number; mailKeys: string[]; quoteId: number | null }> {
  const parsed = [...new Set(keys)].map((key) => /^(schranka|zprava)-(\d+)$/.exec(key));
  if (!parsed.length || parsed.length > 50 || parsed.some((m) => !m)) throw new Error('Vyberte alespoň jednu zprávu.');
  const free = new Set((await listUnassigned(db)).map((m) => m.key));
  if (keys.some((key) => !free.has(key))) throw new Error('Některá zpráva už je přiřazená. Obnovte stránku.');

  const ids: number[] = [];
  let subject: string | null = null;
  for (const [, source, raw] of parsed as RegExpExecArray[]) {
    if (source === 'zprava') {
      ids.push(Number(raw));
      continue;
    }
    const inbox = await db.prepare('SELECT * FROM inbox_messages WHERE id = ?').bind(Number(raw)).first<InboxRow>();
    if (!inbox) throw new Error('Zpráva nebyla nalezena.');
    subject ??= inbox.subject;
    ids.push(
      inbox.msg_id ??
        (await recordMessage(db, {
          jobId: null, direction: 'in', kind: 'odpoved', messageId: inbox.message_id, fromEmail: inbox.from_email, fromName: inbox.from_name,
          subject: inbox.subject, bodyText: inbox.body_text, createdBy: actor, at: inbox.received_at || inbox.processed_at,
        })),
    );
  }
  const { jobId, customerId } = await resolveTarget(db, target, subject, actor);
  const change = new Reversible(db);
  if (target.jobId === 'nova' && jobId) change.createdJob(jobId);
  else if (jobId) change.requires('jobs', jobId);
  change.requires('customers', customerId);
  let quoteId: number | null = null;
  const mailKeys: string[] = [];
  for (const id of ids) {
    const placed = await place(db, change, id, jobId, customerId);
    quoteId = placed.quoteId;
    if (placed.message_id) mailKeys.push(placed.message_id);
  }
  const label = `Přidání ${ids.length === 1 ? 'zprávy' : `zpráv (${ids.length})`}`;
  const undoId = await change.commit({ kind: 'attach_messages', label, customerId, jobId, actor });
  await afterPlacing(db, ids, jobId, quoteId);
  return { undoId, jobId, count: ids.length, mailKeys, quoteId };
}

/** Přesune zprávu k jiné zakázce, do nové zakázky, nebo jen k zákazníkovi. */
export async function moveMessage(db: BatchDb, messageId: number, target: MessageTarget, actor: string): Promise<{ undoId: string; jobId: number | null; mailKeys: string[]; quoteId: number | null }> {
  const message = await db.prepare('SELECT id, job_id, customer_id, subject FROM messages WHERE id = ?').bind(messageId).first<{ id: number; job_id: number | null; customer_id: number | null; subject: string | null }>();
  if (!message) throw new Error('Zpráva nebyla nalezena.');
  if (target.jobId !== 'nova' && message.job_id === target.jobId && (target.jobId || message.customer_id === target.customerId)) throw new Error('Zpráva už tam je.');
  const { jobId, customerId } = await resolveTarget(db, target, message.subject, actor);
  const change = new Reversible(db);
  if (target.jobId === 'nova' && jobId) change.createdJob(jobId);
  if (message.job_id) change.requires('jobs', message.job_id);
  const placed = await place(db, change, messageId, jobId, customerId);
  const where = jobId ? `do zakázky „${await jobTitle(db, jobId)}“` : 'jen k zákazníkovi';
  const text = `Zpráva „${message.subject || 'bez předmětu'}“ přesunuta ${where}`;
  if (message.job_id) {
    change.log(
      db
        .prepare(`INSERT INTO job_events (job_id, type, payload, actor, created_at) VALUES (?, 'message_move', ?, ?, ?)`)
        .bind(message.job_id, JSON.stringify({ text, undoId: change.id }), actor, new Date().toISOString()),
    );
  }
  const undoId = await change.commit({ kind: 'move_message', label: text, customerId, jobId: message.job_id ?? jobId, actor });
  await afterPlacing(db, [messageId], jobId, placed.quoteId);
  return { undoId, jobId, mailKeys: placed.message_id ? [placed.message_id] : [], quoteId: placed.quoteId };
}

/** Výchozí zakázka pro přidání zprávy: jediná živá, jinak žádná. */
export async function defaultJobFor(db: BatchDb, customerId: number): Promise<number | null> {
  const { results } = await db
    .prepare(`SELECT id FROM jobs WHERE customer_id = ? AND stage IN (${ACTIVE_STAGES.map(() => '?').join(',')}) LIMIT 2`)
    .bind(customerId, ...ACTIVE_STAGES)
    .all<{ id: number }>();
  return results.length === 1 ? results[0].id : null;
}

export type NoteKind = 'interni' | 'hovor';

/** Poznámka nebo hovor k zakázce, případně jen k zákazníkovi. */
export async function addNote(db: BatchDb, input: { jobId: number | null; customerId: number | null; kind: NoteKind; text: string; actor: string; at?: string }): Promise<void> {
  const text = input.text.trim();
  if (!text || text.length > 5000) throw new Error('Napište text (nejvýše 5000 znaků).');
  if (!input.jobId && !input.customerId) throw new Error('Chybí zakázka nebo zákazník.');
  const at = input.at ?? new Date().toISOString();
  await db.batch([
    db
      .prepare(`INSERT INTO messages (job_id, customer_id, direction, kind, body_text, status, created_at, created_by) VALUES (?, ?, 'internal', ?, ?, 'ok', ?, ?)`)
      .bind(input.jobId, input.jobId ? null : input.customerId, input.kind, text, at, input.actor),
    ...(input.jobId ? [db.prepare('UPDATE jobs SET updated_at = ? WHERE id = ? AND updated_at < ?').bind(at, input.jobId, at)] : []),
  ]);
}
