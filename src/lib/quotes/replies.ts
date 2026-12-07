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

/** Začátek citované historie: „Dne <datum> … napsal(a):“, „On <datum> … wrote:“, oddělovače původní zprávy. */
const QUOTE_INTRO = /(napsal\(a\)|napsala|napsal|wrote)\s*:\s*$/i;
const QUOTE_SEPARATOR = /^\s*-{2,}\s*(original message|původní (zpráva|e-mail)|puvodni (zprava|e-mail)|forwarded message|přeposlaná zpráva)/i;
const OUTLOOK_FROM = /^\s*\*?(from|od)\s*:\*?\s+\S/i;
const OUTLOOK_NEXT = /^\s*\*?(sent|date|to|subject|odesláno|datum|komu|předmět)\s*:/i;

/**
 * Text odpovědi bez citované historie, ořezaný na MAX_REPLY_CHARS. Řeže se na prvním
 * jistém znaku citace; když by z textu nic nezbylo, vrátí se celý (radši víc než nic).
 */
export function replyText(text: string | null | undefined): string | null {
  const full = (text ?? '').replace(/\r\n?/g, '\n').trim();
  if (!full) return null;
  const lines = full.split('\n');
  let cut = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (QUOTE_SEPARATOR.test(line) || (QUOTE_INTRO.test(line) && /\d|@/.test(line) && line.length < 300)) {
      cut = i;
      break;
    }
    if (OUTLOOK_FROM.test(line) && lines.slice(i + 1, i + 4).some((l) => OUTLOOK_NEXT.test(l))) {
      cut = i;
      break;
    }
  }
  const own = lines
    .slice(0, cut)
    .filter((l) => !/^\s*>/.test(l))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const body = own || full;
  return body.length > MAX_REPLY_CHARS ? `${body.slice(0, MAX_REPLY_CHARS).trimEnd()}…` : body;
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

/** Příchozí odpovědi zakázky, nejnovější první. */
export async function listReplies(db: RepliesDb, jobId: number, limit = 20): Promise<ReplyRow[]> {
  const { results } = await db
    .prepare(
      `SELECT m.id, m.from_email, m.from_name, m.subject, m.body_text, m.ai_label, m.created_at,
              (SELECT group_concat(f.filename, ', ') FROM quote_files f WHERE f.message_id = m.id) AS attachments
         FROM messages m
        WHERE m.job_id = ? AND m.direction = 'in' AND m.kind = 'odpoved' AND m.status = 'ok'
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT ?`,
    )
    .bind(jobId, limit)
    .all<ReplyRow>();
  return results;
}

/** Řádek podkladu z přílohy e-mailu; relevanci a čtení doplní fronta quotes-workeru. */
export async function insertMailAttachment(
  db: JobsDb,
  input: {
    quoteId: number;
    r2Key: string;
    filename: string;
    contentType: string;
    size: number;
    jobId?: number | null;
    messageId?: number | null;
    at: string;
  },
): Promise<number> {
  const res = await db
    .prepare(
      `INSERT INTO quote_files (quote_id, r2_key, filename, content_type, size, kind, analysis, job_id, message_id, created_at)
       VALUES (?, ?, ?, ?, ?, 'plan', NULL, ?, ?, ?)`,
    )
    .bind(input.quoteId, input.r2Key, input.filename, input.contentType, input.size, input.jobId ?? null, input.messageId ?? null, input.at)
    .run();
  const id = Number(res.meta.last_row_id);
  if (!Number.isFinite(id) || id <= 0) throw new Error('INSERT nevrátil id');
  return id;
}
