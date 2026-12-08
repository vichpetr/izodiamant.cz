// Přiřazení příchozího e-mailu k rozjeté zakázce (crm/prirazeni-emailu), ať odpověď
// klienta nezaloží novou nabídku. Pravidla v pořadí podle jistoty:
//   1. hlavičky In-Reply-To / References – jakákoli naše i jeho dřívější zpráva,
//   2. číslo nabídky NAB-… v předmětu,
//   3. odesílatel – neuzavřená nabídka nebo živá zakázka téhož kontaktu.
// Běží PŘED tříděním AI. Sdílí web i quotes-worker – relativní importy, žádné `@/` aliasy.

import { findContact, normalizeEmail } from './contact';
import { linkMailAttachments, openJobOf, recordMessage, referenceIds, type JobsDb, type MatchRule } from './jobs';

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

/** Shoda jen podle odesílatele u e-mailu, který není odpovědí – může jít o poptávku dalšího objektu. */
export function senderOnlyMatch(match: { rule: MatchRule }, subject: string | null | undefined): boolean {
  return match.rule === 'odesilatel' && !isReplySubject(subject);
}

/** Nabídku smí AI upravit jen podle odpovědi, jejíž příslušnost k nabídce je jistá (vlákno, číslo nabídky). */
export function revisesQuote(match: { rule: MatchRule }): boolean {
  return match.rule === 'hlavicky' || match.rule === 'nabidka';
}

/** Nejnovější nabídka zakázky (pro odkaz ve staré evidenci). */
async function quoteOfJob(db: MatchDb, jobId: number): Promise<number | null> {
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

/**
 * Ruční přiřazení zprávy ze schránky k nabídce (fronta „K zařazení“). Zapíše odpověď
 * do staré evidence i do modelu zakázky; zprávu, která už ve vlákně je, jen přesune.
 * Přílohy, které čekaly se zprávou, převezme do podkladů nabídky. Vrací Message-ID
 * zprávy (klíč jejích příloh, viz replies.ts pendingMailFiles).
 */
export async function assignInboxMessage(db: MatchDb, inboxId: number, quoteId: number, actor: string): Promise<string> {
  const m = await db
    .prepare('SELECT id, message_id, from_email, from_name, subject, body_text, received_at, processed_at, msg_id, quote_id FROM inbox_messages WHERE id = ?')
    .bind(inboxId)
    .first<{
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
    }>();
  if (!m) throw new Error('Zpráva nebyla nalezena.');
  const quote = await db.prepare('SELECT id, job_id FROM quotes WHERE id = ?').bind(quoteId).first<{ id: number; job_id: number | null }>();
  if (!quote) throw new Error('Nabídka nebyla nalezena.');
  const now = new Date().toISOString();

  const logged = await db
    .prepare(`SELECT 1 AS x FROM quote_messages WHERE quote_id = ? AND message_id = ?`)
    .bind(quoteId, m.message_id)
    .first<{ x: number }>();
  if (!logged) {
    await db
      .prepare(
        `INSERT INTO quote_messages (quote_id, direction, kind, subject, counterpart, message_id, status, created_at, created_by)
         VALUES (?, 'in', 'reply', ?, ?, ?, 'ok', ?, ?)`,
      )
      .bind(quoteId, m.subject, m.from_email, m.message_id, now, actor)
      .run();
  }

  // Zpráva opustí frontu „K zařazení“ až po převzetí příloh: když se něco nepovede, zůstane
  // ve frontě a přiřazení jde zopakovat (všechny kroky jsou idempotentní).
  const done = async () => {
    await db.prepare(`UPDATE inbox_messages SET status = 'odpoved', quote_id = ? WHERE id = ?`).bind(quoteId, inboxId).run();
    return m.message_id;
  };
  if (!quote.job_id) {
    await linkMailAttachments(db, { mailKey: m.message_id }, { quoteId, messageId: m.msg_id });
    return done();
  }
  let msgId = m.msg_id;
  if (msgId) {
    await db.prepare(`UPDATE messages SET job_id = ?, kind = CASE WHEN kind = 'dotaz' THEN 'odpoved' ELSE kind END, match_rule = 'rucne', match_confidence = 1 WHERE id = ?`).bind(quote.job_id, m.msg_id).run();
    await db
      .prepare('UPDATE threads SET job_id = ? WHERE id = (SELECT thread_id FROM messages WHERE id = ?) AND job_id IS NULL')
      .bind(quote.job_id, m.msg_id)
      .run();
    await db.prepare('UPDATE jobs SET updated_at = ? WHERE id = ?').bind(now, quote.job_id).run();
  } else {
    msgId = await recordMessage(db, {
      jobId: quote.job_id,
      direction: 'in',
      kind: 'odpoved',
      messageId: m.message_id,
      fromEmail: m.from_email,
      fromName: m.from_name,
      subject: m.subject,
      bodyText: m.body_text,
      matchRule: 'rucne',
      matchConfidence: 1,
      createdBy: actor,
      at: m.received_at || m.processed_at,
    });
    await db.prepare('UPDATE inbox_messages SET msg_id = ? WHERE id = ?').bind(msgId, inboxId).run();
  }
  await linkMailAttachments(db, { mailKey: m.message_id }, { quoteId, jobId: quote.job_id, messageId: msgId }, now);
  return done();
}
