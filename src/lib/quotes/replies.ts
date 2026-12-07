// Odpovědi klienta v konverzaci zakázky: text bez citované historie, štítek obsahu od AI
// a akce, kterou administrace nabídne jedním klikem. E-mail je nedůvěryhodný vstup –
// štítek jen navrhuje, stav zakázky mění vždy člověk. Sdílí web i quotes-worker –
// relativní importy, žádné `@/` aliasy.

import { canTransition, type JobStage } from './pipeline';
import type { JobsDb } from './jobs';

export const REPLY_LABELS = ['doplneni', 'dotaz', 'souhlas', 'odmitnuti', 'termin', 'reklamace', 'jine'] as const;
export type ReplyLabel = (typeof REPLY_LABELS)[number];

export const REPLY_LABEL_TEXT: Record<ReplyLabel, string> = {
  doplneni: 'Doplnění',
  dotaz: 'Dotaz',
  souhlas: 'Souhlas',
  odmitnuti: 'Odmítnutí',
  termin: 'Termín',
  reklamace: 'Reklamace',
  jine: 'Jiné',
};

/** Výstup AI → štítek; cokoli mimo seznam je `jine`. */
export function parseReplyLabel(value: unknown): ReplyLabel {
  return typeof value === 'string' && (REPLY_LABELS as readonly string[]).includes(value) ? (value as ReplyLabel) : 'jine';
}

export const MAX_REPLY_CHARS = 8000;

/** Úvod citace „Dne <datum> … napsal(a):“ / „On <datum> … wrote:“ (s datem nebo adresou, ne vlastní věta). */
const QUOTE_INTRO = /(napsal\(a\)|napsala|napsal|wrote)\s*:\s*$/i;
const QUOTE_SEPARATOR = /^\s*-{2,}\s*(original message|původní (zpráva|e-mail)|puvodni (zprava|e-mail)|forwarded message|přeposlaná zpráva)/i;
const OUTLOOK_FROM = /^\s*\*?(from|od)\s*:\*?\s+\S/i;
const OUTLOOK_NEXT = /^\s*\*?(sent|date|to|cc|subject|odesláno|datum|komu|kopie|předmět)\s*:/i;

const isQuoted = (line: string) => /^\s*>/.test(line);
const isIntro = (line: string) => QUOTE_INTRO.test(line) && /\d|@/.test(line) && line.length < 300;
const isOutlookHeader = (lines: string[], i: number) => OUTLOOK_FROM.test(lines[i]) && lines.slice(i + 1, i + 4).some((l) => OUTLOOK_NEXT.test(l));

function clip(body: string): string {
  return body.length > MAX_REPLY_CHARS ? `${body.slice(0, MAX_REPLY_CHARS).trimEnd()}…` : body;
}

/**
 * Text odpovědi bez citované historie, ořezaný na MAX_REPLY_CHARS. Když zpráva cituje
 * řádky „>“, vynechají se jen ty a úvody / hlavičky citací – vlastní text klienta kdekoli
 * mezi nimi zůstává. Historie bez „>“ pod oddělovačem nebo hlavičkou Outlooku se odřízne
 * (vlastní text od ní odlišit nejde). Úvod „Dne … napsal(a):“ bez řádků „>“ je nejistý –
 * vrátí se celý text.
 */
export function replyText(text: string | null | undefined): string | null {
  const full = (text ?? '').replace(/\r\n?/g, '\n').trim();
  if (!full) return null;
  const lines = full.split('\n');
  const quotedAfter = (i: number) => lines.slice(i + 1).some(isQuoted);
  const kept: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (isQuoted(line)) continue;
    if (isIntro(line)) {
      if (quotedAfter(i)) continue;
      return clip(full);
    }
    if (QUOTE_SEPARATOR.test(line) || isOutlookHeader(lines, i)) {
      if (!quotedAfter(i)) break;
      // Hlavička citace (Od/Odesláno/Komu/Předmět, prázdné řádky) až po první další text.
      while (i + 1 < lines.length && (!lines[i + 1].trim() || OUTLOOK_FROM.test(lines[i + 1]) || OUTLOOK_NEXT.test(lines[i + 1]))) i++;
      continue;
    }
    kept.push(line);
  }
  const own = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return clip(own || full);
}

export type ReplyAction = 'prijato' | 'ztraceno' | 'pruvodce' | 'naplanovat';

export const REPLY_ACTION_TEXT: Record<ReplyAction, string> = {
  prijato: 'Přijato',
  ztraceno: 'Ztraceno',
  pruvodce: 'Otevřít průvodce nabídkou',
  naplanovat: 'Naplánovat',
};

/** Akce navržená ke štítku, jen když ji pipeline ze stavu zakázky dovolí. */
export function replyAction(label: string | null | undefined, stage: string | null | undefined): ReplyAction | null {
  const can = (to: JobStage) => canTransition(stage, to);
  switch (label) {
    case 'souhlas':
      return can('prijato') ? 'prijato' : null;
    case 'odmitnuti':
      return can('odmitnuto') ? 'ztraceno' : null;
    case 'termin':
      return stage === 'realizace' || can('realizace') ? 'naplanovat' : null;
    case 'doplneni':
      return stage === 'nabidka' || can('nabidka') ? 'pruvodce' : null;
    default:
      return null;
  }
}

export interface ReplyRow {
  id: number;
  from_email: string | null;
  from_name: string | null;
  subject: string | null;
  body_text: string | null;
  ai_label: string | null;
  created_at: string;
  /** Názvy příloh, které s odpovědí přišly (oddělené čárkou). */
  attachments: string | null;
}

export interface RepliesDb {
  prepare(query: string): { bind(...values: unknown[]): { all<T = Record<string, unknown>>(): Promise<{ results: T[] }> } };
}

/** Je chyba „tabulka mail_attachments ještě není“ (web nasazený dřív než schéma)? */
export function isMissingMailAttachments(err: unknown): boolean {
  return /no such table:?\s*mail_attachments/i.test(err instanceof Error ? err.message : String(err));
}

/** Příchozí odpovědi zakázky, nejnovější první. */
export async function listReplies(db: RepliesDb, jobId: number, limit = 20): Promise<ReplyRow[]> {
  const query = (attachments: string) =>
    db
      .prepare(
        `SELECT m.id, m.from_email, m.from_name, m.subject, m.body_text, m.ai_label, m.created_at, ${attachments} AS attachments
           FROM messages m
          WHERE m.job_id = ? AND m.direction = 'in' AND m.kind = 'odpoved' AND m.status = 'ok'
          ORDER BY m.created_at DESC, m.id DESC
          LIMIT ?`,
      )
      .bind(jobId, limit)
      .all<ReplyRow>();
  try {
    return (await query(`(SELECT group_concat(a.filename, ', ') FROM mail_attachments a WHERE a.message_id = m.id)`)).results;
  } catch (err) {
    if (!isMissingMailAttachments(err)) throw err;
    return (await query('NULL')).results;
  }
}

// ─── Přílohy e-mailů (mail_attachments) ─────────────────────────────────────
// Přijatá příloha má stálou identitu podle Message-ID a pořadí: opakované zpracování
// zprávy (retry) ji znovu nenahraje ani nezaloží druhý podklad. Do podkladů nabídky
// se převezme přes linkMailAttachments (jobs.ts), jakmile je nabídka známá.

/** Klíč v R2 odvozený z Message-ID a pořadí – opakované nahrání přepíše týž objekt. */
export async function mailAttachmentKey(mailKey: string, idx: number, filename: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(mailKey));
  const hex = Array.from(new Uint8Array(digest).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
  return `prilohy/posta/${hex}/${idx + 1}-${filename}`;
}

export async function hasMailAttachment(db: JobsDb, mailKey: string, idx: number): Promise<boolean> {
  const row = await db.prepare('SELECT 1 AS x FROM mail_attachments WHERE mail_key = ? AND idx = ?').bind(mailKey, idx).first<{ x: number }>();
  return Boolean(row);
}

export async function saveMailAttachment(
  db: JobsDb,
  input: { mailKey: string; idx: number; r2Key: string; filename: string; contentType: string; size: number; messageId: number | null; at: string },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO mail_attachments (mail_key, idx, r2_key, filename, content_type, size, message_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (mail_key, idx) DO UPDATE SET message_id = coalesce(mail_attachments.message_id, excluded.message_id)`,
    )
    .bind(input.mailKey, input.idx, input.r2Key, input.filename, input.contentType, input.size, input.messageId, input.at)
    .run();
}

/**
 * Podklady nabídky z příloh e-mailů, které ještě nikdo neohodnotil – patří do fronty. U zprávy
 * `mailKey` (retry) i ty, které visí jako „zpracovává se“, protože jejich zařazení mohlo selhat.
 */
export async function pendingMailFiles(db: RepliesDb, quoteId: number, mailKey: string | null = null): Promise<number[]> {
  const { results } = await db
    .prepare(
      `SELECT f.id FROM quote_files f JOIN mail_attachments a ON a.r2_key = f.r2_key
        WHERE f.quote_id = ? AND f.relevance IS NULL
          AND (f.analysis IS NULL OR (a.mail_key = ? AND f.analysis LIKE '%"pending":true%'))
        ORDER BY f.id`,
    )
    .bind(quoteId, mailKey)
    .all<{ id: number }>();
  return results.map((r) => r.id);
}
