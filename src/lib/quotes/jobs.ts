// Zápis do modelu zakázky (jobs, threads, messages, job_events) vedle starých tabulek
// (crm/zapis-zakazek, fáze „dual write“). Admin zatím čte jen staré tabulky, takže každý
// zápis sem je best-effort: chyba se zaloguje a původní tok (poptávka, nabídka, e-mail)
// pokračuje. Sdílí web i quotes-worker – relativní importy, žádné `@/` aliasy.

import { ACTIVE_STAGES, logEvent, transitionStage, type JobStage } from './pipeline';

export { logEvent, type JobStage };

export interface JobsDb {
  prepare(query: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      run(): Promise<{ meta: { last_row_id?: number | null; changes?: number } }>;
    };
  };
}

export type MessageKind = 'poptavka' | 'odpoved' | 'dotaz' | 'nabidka' | 'koncept' | 'podekovani' | 'pripominka' | 'zprava';
export type MatchRule = 'web' | 'nova_poptavka' | 'hlavicky' | 'odesilatel' | 'nabidka' | 'rucne';

/** Nová poptávka téhož člověka se připojí k zakázce, která ještě „žije“. */
const OPEN_STAGES = ACTIVE_STAGES;
const OPEN_DAYS = 90;

const nowIso = () => new Date().toISOString();

/** Předmět bez Re:/Odp:/Fwd:/Fw:/Tr: na začátku, pro seskupení vlákna. */
export function subjectNorm(subject: string | null | undefined): string | null {
  const s = (subject ?? '').replace(/^\s*((re|odp|fwd?|tr|aw|wg)\s*(\[\d+\])?\s*:\s*)+/i, '').trim();
  return s ? s.slice(0, 200) : null;
}

/** Message-ID z In-Reply-To a References (bez duplicit, nejstarší první). */
export function referenceIds(inReplyTo: string | null | undefined, references: string | null | undefined): string[] {
  const ids = [...(references ?? '').split(/\s+/), inReplyTo ?? ''].map((r) => r.trim()).filter(Boolean);
  return [...new Set(ids)];
}

/** Zabalí zápis do nového modelu: chyba nesmí shodit původní tok. */
export async function bestEffort<T>(label: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (err) {
    console.warn(`model zakázky (${label}):`, err instanceof Error ? err.message : String(err));
    return null;
  }
}

async function insertId(db: JobsDb, sql: string, values: unknown[]): Promise<number> {
  const res = await db.prepare(sql).bind(...values).run();
  const id = Number(res.meta.last_row_id);
  if (!Number.isFinite(id) || id <= 0) throw new Error('INSERT nevrátil id');
  return id;
}

export async function createJob(
  db: JobsDb,
  input: {
    customerId: number | null;
    title?: string | null;
    siteAddress?: string | null;
    city?: string | null;
    region?: string | null;
    stage: JobStage;
    source: string;
    realizedAt?: string | null;
    createdBy: string | null;
    /** Čas vzniku (backfill historie); jinak teď. */
    at?: string | null;
  },
): Promise<number> {
  const now = input.at || nowIso();
  const id = await insertId(
    db,
    `INSERT INTO jobs (customer_id, title, site_address, city, region, stage, realized_at, source, created_at, created_by, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.customerId,
      input.title ?? null,
      input.siteAddress ?? null,
      input.city ?? null,
      input.region ?? null,
      input.stage,
      input.realizedAt ?? null,
      input.source,
      now,
      input.createdBy,
      now,
    ],
  );
  await logEvent(db, id, 'stage', { to: input.stage, source: input.source }, input.createdBy, now);
  return id;
}

/** Nejnovější živá zakázka zákazníka (otevřený stav, pohyb v posledních 90 dnech). */
export async function openJobOf(db: JobsDb, customerId: number, opts: { withoutQuote?: boolean } = {}): Promise<number | null> {
  const since = new Date(Date.now() - OPEN_DAYS * 86_400_000).toISOString();
  const row = await db
    .prepare(
      `SELECT id FROM jobs j WHERE customer_id = ? AND stage IN (${OPEN_STAGES.map(() => '?').join(',')}) AND updated_at >= ?
       ${opts.withoutQuote ? 'AND NOT EXISTS (SELECT 1 FROM quotes q WHERE q.job_id = j.id)' : ''}
       ORDER BY updated_at DESC LIMIT 1`,
    )
    .bind(customerId, ...OPEN_STAGES, since)
    .first<{ id: number }>();
  return row?.id ?? null;
}

/**
 * Zakázka k nabídce: už přiřazená, jinak živá poptávka téhož zákazníka bez nabídky
 * (typicky lead z webu), jinak nová. Nabídce nastaví quotes.job_id.
 */
export async function ensureQuoteJob(
  db: JobsDb,
  quoteId: number,
  createdBy: string | null,
  /** Rozhodnutí o e-mailu: konkrétní zakázka, nebo vždy nová (maybeJobId = možná patří k jiné). */
  target?: { jobId: number | null; maybeJobId?: number | null },
): Promise<number> {
  const quote = await db
    .prepare('SELECT job_id, customer_id, site_name, site_address, city, region, source FROM quotes WHERE id = ?')
    .bind(quoteId)
    .first<{ job_id: number | null; customer_id: number | null; site_name: string | null; site_address: string | null; city: string | null; region: string | null; source: string }>();
  if (!quote) throw new Error(`nabídka ${quoteId} neexistuje`);
  if (quote.job_id) {
    await adoptJobMailAttachments(db, quoteId, quote.job_id);
    return quote.job_id;
  }

  let jobId = target ? target.jobId : quote.customer_id ? await openJobOf(db, quote.customer_id, { withoutQuote: true }) : null;
  if (jobId) {
    await transitionStage(db, jobId, 'poptavka', { actor: createdBy, onlyFrom: ['dotaz'] });
    await transitionStage(db, jobId, 'nabidka', { actor: createdBy, onlyFrom: ['poptavka'], event: { quoteId } });
  } else {
    jobId = await createJob(db, {
      customerId: quote.customer_id,
      title: quote.site_name,
      siteAddress: quote.site_address,
      city: quote.city,
      region: quote.region,
      stage: 'nabidka',
      source: quote.source === 'email' ? 'email' : 'manual',
      createdBy,
    });
    if (target?.maybeJobId) await db.prepare('UPDATE jobs SET maybe_job_id = ? WHERE id = ?').bind(target.maybeJobId, jobId).run();
  }
  await db.prepare('UPDATE quotes SET job_id = ? WHERE id = ? AND job_id IS NULL').bind(jobId, quoteId).run();
  await adoptJobMailAttachments(db, quoteId, jobId);
  return jobId;
}

/**
 * Přílohy odpovědí, které u zakázky čekaly bez nabídky, převezme do podkladů nabídky.
 * Běží při každém ensureQuoteJob (idempotentně), takže převzetí, které jednou selhalo,
 * se při dalším dotyku nabídky doplní. Do fronty je zařadí volající (pendingMailFiles).
 */
export async function adoptJobMailAttachments(db: JobsDb, quoteId: number, jobId: number): Promise<void> {
  await bestEffort('přílohy zakázky', () => linkMailAttachments(db, { jobId }, { quoteId, jobId }));
}

export type MailAttachmentScope = { mailKey: string } | { jobId: number };

/**
 * Převezme přílohy e-mailů (mail_attachments) do podkladů nabídky: jednou za nabídku
 * (podle r2_key), doplní u podkladu zakázku a zprávu. Přílohu, jejíž podklad zmizel se
 * smazanou nabídkou, už nepřevezme – smazání nabídky odstranilo i soubor v R2.
 */
export async function linkMailAttachments(
  db: JobsDb,
  scope: MailAttachmentScope,
  target: { quoteId: number; jobId?: number | null; messageId?: number | null },
  at: string = nowIso(),
): Promise<void> {
  const [where, key] =
    'mailKey' in scope
      ? ['a.mail_key = ?', scope.mailKey]
      : // Přes zakázku jen dosud nepřevzaté – převzaté patří nabídce, ke které přišly.
        ['a.file_id IS NULL AND a.message_id IN (SELECT id FROM messages WHERE job_id = ?)', scope.jobId];
  const jobId = target.jobId ?? null;
  const messageId = target.messageId ?? null;
  if (messageId !== null) {
    await db.prepare(`UPDATE mail_attachments AS a SET message_id = ? WHERE a.message_id IS NULL AND ${where}`).bind(messageId, key).run();
  }
  await db
    .prepare(
      `INSERT INTO quote_files (quote_id, r2_key, filename, content_type, size, kind, analysis, job_id, message_id, created_at)
       SELECT ?, a.r2_key, a.filename, a.content_type, a.size, 'plan', NULL, ?, a.message_id, ?
         FROM mail_attachments a
        WHERE ${where}
          AND NOT EXISTS (SELECT 1 FROM quote_files f WHERE f.quote_id = ? AND f.r2_key = a.r2_key)
          AND (a.file_id IS NULL OR EXISTS (SELECT 1 FROM quote_files f WHERE f.id = a.file_id))
        ORDER BY a.mail_key, a.idx`,
    )
    .bind(target.quoteId, jobId, at, key, target.quoteId)
    .run();
  await db
    .prepare(
      `UPDATE mail_attachments AS a SET file_id = (SELECT max(f.id) FROM quote_files f WHERE f.quote_id = ? AND f.r2_key = a.r2_key)
        WHERE ${where} AND EXISTS (SELECT 1 FROM quote_files f WHERE f.quote_id = ? AND f.r2_key = a.r2_key)`,
    )
    .bind(target.quoteId, key, target.quoteId)
    .run();
  await db
    .prepare(
      `UPDATE quote_files SET job_id = coalesce(job_id, ?),
              message_id = coalesce(message_id, (SELECT a.message_id FROM mail_attachments a WHERE a.r2_key = quote_files.r2_key))
        WHERE quote_id = ? AND r2_key IN (SELECT a.r2_key FROM mail_attachments a WHERE ${where})`,
    )
    .bind(jobId, target.quoteId, key)
    .run();
}

/** Stavy před odesláním nabídky; skutečné odeslání z nich vždy vede do Nabídka odeslána. */
export const SENDABLE_STAGES = ['poptavka', 'podklady', 'nabidka', 'jednani'] as const;

/** Nabídka odešla klientovi: zakázka → Nabídka odeslána (připomínky počítá followup.ts z odeslání). */
export async function markQuoteSent(db: JobsDb, quoteId: number, jobId: number, actor: string | null): Promise<void> {
  await transitionStage(db, jobId, 'odeslano', { actor, onlyFrom: SENDABLE_STAGES, event: { quoteId } });
}

/**
 * Zapíše zprávu do vlákna. Vlákno hledá podle In-Reply-To/References mezi už uloženými
 * zprávami, jinak vezme otevřené vlákno zakázky, jinak založí nové. Zpráva bez zakázky
 * (jobId null) a bez známého vlákna skončí ve vlákně bez zakázky = fronta „Čeká na přiřazení“.
 * Stejné Message-ID se uloží jen jednou.
 */
export async function recordMessage(
  db: JobsDb,
  input: {
    jobId: number | null;
    /** Jen u zprávy bez zakázky: zákazník, kterému patří. */
    customerId?: number | null;
    direction: 'in' | 'out';
    kind: MessageKind;
    messageId?: string | null;
    inReplyTo?: string | null;
    references?: string | null;
    fromEmail?: string | null;
    fromName?: string | null;
    toEmail?: string | null;
    subject?: string | null;
    bodyText?: string | null;
    aiLabel?: string | null;
    matchRule?: MatchRule | null;
    matchConfidence?: number | null;
    status?: 'ok' | 'error';
    error?: string | null;
    createdBy: string | null;
    at?: string | null;
  },
): Promise<number> {
  const messageId = input.messageId?.trim() || null;
  if (messageId) {
    const existing = await db.prepare('SELECT id FROM messages WHERE message_id = ?').bind(messageId).first<{ id: number }>();
    if (existing) return existing.id;
  }
  const at = input.at || nowIso();
  const refs = referenceIds(input.inReplyTo, input.references);

  let thread: { id: number; job_id: number | null } | null = null;
  if (refs.length) {
    thread = await db
      .prepare(
        `SELECT t.id, t.job_id FROM messages m JOIN threads t ON t.id = m.thread_id
         WHERE m.message_id IN (${refs.map(() => '?').join(',')}) ORDER BY m.created_at DESC LIMIT 1`,
      )
      .bind(...refs)
      .first<{ id: number; job_id: number | null }>();
  }
  if (!thread && input.jobId) {
    thread = await db
      .prepare(`SELECT id, job_id FROM threads WHERE job_id = ? AND status = 'open' ORDER BY last_message_at DESC LIMIT 1`)
      .bind(input.jobId)
      .first<{ id: number; job_id: number | null }>();
  }
  if (!thread) {
    const id = await insertId(
      db,
      `INSERT INTO threads (job_id, root_message_id, subject_norm, last_message_at, last_direction, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'open', ?)`,
      [input.jobId, refs[0] ?? messageId, subjectNorm(input.subject), at, input.direction, at],
    );
    thread = { id, job_id: input.jobId };
  } else if (!thread.job_id && input.jobId) {
    await db.prepare('UPDATE threads SET job_id = ? WHERE id = ?').bind(input.jobId, thread.id).run();
    thread.job_id = input.jobId;
  }
  const jobId = input.jobId ?? thread.job_id;

  const id = await insertId(
    db,
    `INSERT INTO messages (thread_id, job_id, direction, kind, message_id, in_reply_to, references_ids, from_email, from_name, to_email,
       subject, body_text, ai_label, match_rule, match_confidence, status, error, created_at, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      thread.id,
      jobId,
      input.direction,
      input.kind,
      messageId,
      input.inReplyTo ?? null,
      refs.length ? refs.join(' ') : null,
      input.fromEmail ?? null,
      input.fromName ?? null,
      input.toEmail ?? null,
      input.subject ?? null,
      input.bodyText ? input.bodyText.slice(0, 100_000) : null,
      input.aiLabel ?? null,
      input.matchRule ?? null,
      input.matchConfidence ?? null,
      input.status ?? 'ok',
      input.error ?? null,
      at,
      input.createdBy,
    ],
  );
  if (input.customerId && !jobId) await db.prepare('UPDATE messages SET customer_id = ? WHERE id = ?').bind(input.customerId, id).run();
  if ((input.status ?? 'ok') === 'ok') {
    await db
      .prepare('UPDATE threads SET last_message_at = ?, last_direction = ? WHERE id = ? AND (last_message_at IS NULL OR last_message_at <= ?)')
      .bind(at, input.direction, thread.id, at)
      .run();
    // Aktivita = čas zprávy (u přenosu historie starý), nikdy ne posun dozadu.
    if (jobId) await db.prepare('UPDATE jobs SET updated_at = ? WHERE id = ? AND updated_at < ?').bind(at, jobId, at).run();
  }
  return id;
}
