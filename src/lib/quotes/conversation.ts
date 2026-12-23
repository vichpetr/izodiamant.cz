import type { FollowUpDb } from './followup';
import { recordMessage, referenceIds, subjectNorm } from './jobs';
import type { TimelineMessage } from './timeline';
import type { EmailAudit } from './emailAudit';

const MESSAGE_ID = /^<[^<>\s]{3,250}>$/;
export const MAX_MESSAGE_CHARS = 20_000;

export function replyHeaders(message: Pick<TimelineMessage, 'message_id' | 'in_reply_to' | 'references_ids' | 'subject'>) {
  const inReplyTo = message.message_id && MESSAGE_ID.test(message.message_id) ? message.message_id : null;
  const ids = referenceIds(message.in_reply_to, message.references_ids).filter((id) => MESSAGE_ID.test(id) && id !== inReplyTo);
  if (inReplyTo) ids.push(inReplyTo);
  return {
    inReplyTo,
    references: inReplyTo ? ids.slice(-20).join(' ') : null,
    subject: `Re: ${subjectNorm((message.subject ?? '').replace(/[\r\n\x00-\x1f]+/g, ' ')) ?? 'Zakázka'}`,
  };
}

export interface ReplyMail {
  to: string;
  subject: string;
  html: string;
  inReplyTo: string | null;
  references: string | null;
  audit: EmailAudit;
}

function htmlBody(body: string): string {
  const escaped = body.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  return `<div style="white-space:pre-wrap">${escaped}</div>`;
}

export async function latestIncoming(db: FollowUpDb, jobId: number): Promise<TimelineMessage | null> {
  return db.prepare(
    `SELECT * FROM messages WHERE job_id = ? AND direction = 'in' AND status = 'ok' AND kind <> 'koncept'
     ORDER BY julianday(created_at) DESC, id DESC LIMIT 1`,
  ).bind(jobId).first<TimelineMessage>();
}

export async function sendJobReply(
  db: FollowUpDb,
  input: { jobId: number; incomingId: number; body: string; actor: string },
  send: (mail: ReplyMail) => Promise<{ messageId: string }>,
): Promise<void> {
  const body = input.body.trim();
  if (!body || body.length > MAX_MESSAGE_CHARS || body.includes('\0')) throw new Error(`Zadejte text odpovědi (nejvýše ${MAX_MESSAGE_CHARS} znaků).`);
  const job = await db.prepare('SELECT id, customer_id FROM jobs WHERE id = ?').bind(input.jobId).first<{ id: number; customer_id: number | null }>();
  if (!job) throw new Error('Zakázka neexistuje.');
  const incoming = await latestIncoming(db, input.jobId);
  if (!incoming) throw new Error('Zakázka nemá příchozí zprávu, na kterou lze odpovědět.');
  if (incoming.id !== input.incomingId) throw new Error('Přišla nová zpráva. Obnovte stránku a zkontrolujte odpověď.');
  const to = incoming.from_email?.trim() ?? '';
  if (to.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to)) throw new Error('Příchozí zpráva nemá platný e-mail odesílatele.');
  const headers = replyHeaders(incoming);
  const result = await send({
    to, ...headers, html: htmlBody(body),
    audit: { kind: 'odpoved', sentBy: input.actor, jobId: input.jobId, customerId: job.customer_id },
  });
  try {
    await recordMessage(db, {
      jobId: input.jobId, direction: 'out', kind: 'odpoved', messageId: result.messageId,
      inReplyTo: headers.inReplyTo, references: headers.references, toEmail: to,
      subject: headers.subject, bodyText: body, createdBy: input.actor,
    });
  } catch {
    throw new Error('E-mail byl odeslán, ale nepodařilo se uložit zprávu do historie. Neodesílejte jej znovu; zkontrolujte složku Odeslané.');
  }
}

/** Nový e-mail zákazníkovi, který neodpovídá na žádnou zprávu (z detailu zakázky nebo zákazníka). */
export async function sendNewMessage(
  db: FollowUpDb,
  input: { jobId: number | null; customerId: number | null; to: string; subject: string; body: string; actor: string },
  send: (mail: ReplyMail) => Promise<{ messageId: string }>,
): Promise<void> {
  const body = input.body.trim();
  const subject = input.subject.replace(/[\r\n\x00-\x1f]+/g, ' ').trim().slice(0, 200);
  const to = input.to.trim();
  if (!subject) throw new Error('Zadejte předmět.');
  if (!body || body.length > MAX_MESSAGE_CHARS || body.includes('\0')) throw new Error(`Zadejte text e-mailu (nejvýše ${MAX_MESSAGE_CHARS} znaků).`);
  if (to.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to)) throw new Error('Zákazník nemá platný e-mail.');
  const result = await send({
    to, subject, html: htmlBody(body), inReplyTo: null, references: null,
    audit: { kind: 'zprava', sentBy: input.actor, jobId: input.jobId, customerId: input.customerId },
  });
  try {
    await recordMessage(db, {
      jobId: input.jobId, customerId: input.customerId, direction: 'out', kind: 'zprava', messageId: result.messageId,
      toEmail: to, subject, bodyText: body, createdBy: input.actor,
    });
  } catch {
    throw new Error('E-mail byl odeslán, ale nepodařilo se uložit zprávu do historie. Neodesílejte jej znovu; zkontrolujte složku Odeslané.');
  }
}
