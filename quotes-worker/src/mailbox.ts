// IMAP/SMTP nad schránkou z konfigurace (MAILBOX_USER + secret MAILBOX_PASSWORD).
// Seznam Email Profi nemá API – jen standardní IMAP (imap.seznam.cz:993) a SMTP
// (smtp.seznam.cz:465). Oboje běží přímo ve Workers přes TCP sockety
// (imapflow přes nodejs_compat, worker-mailer přes cloudflare:sockets).
// Stejnou cestou odchází i e-maily z webu (formulář, kalkulačka, poděkování) – viz sendTransactional.

import { ImapFlow } from 'imapflow';
import { Email, WorkerMailer, type EmailOptions } from 'worker-mailer';
import { flag, mailboxConfigured, type Env } from './env';
import { htmlToText, toBase64 } from './util';
import type { EmailAudit } from '../../src/lib/quotes/emailAudit';

export async function withImap<T>(env: Env, fn: (client: ImapFlow) => Promise<T>): Promise<T> {
  if (!mailboxConfigured(env)) throw new Error('Schránka není nastavená (MAILBOX_USER / secret MAILBOX_PASSWORD).');
  const client = new ImapFlow({
    host: env.IMAP_HOST,
    port: Number(env.IMAP_PORT) || 993,
    secure: true,
    auth: { user: env.MAILBOX_USER.trim(), pass: env.MAILBOX_PASSWORD! },
    logger: false,
    disableAutoIdle: true,
  });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.logout().catch(() => undefined);
  }
}

/** Složka podle konfigurace, jinak podle IMAP special-use příznaku (\Drafts, \Sent). */
export async function resolveFolder(client: ImapFlow, override: string, specialUse: '\\Drafts' | '\\Sent', fallback: string): Promise<string> {
  if (override.trim()) return override.trim();
  const folders = await client.list();
  return folders.find((f) => f.specialUse === specialUse)?.path ?? fallback;
}

export async function ensureFolder(client: ImapFlow, path: string): Promise<void> {
  const folders = await client.list();
  if (folders.some((f) => f.path === path || f.name === path)) return;
  await client.mailboxCreate(path);
}

/**
 * worker-mailer umí sestavit MIME, ale rovnou pro SMTP DATA (dot-stuffing +
 * ukončovací „.“). Pro IMAP APPEND potřebujeme čistou RFC 5322 zprávu.
 */
export function buildRfc822(options: EmailOptions): string {
  const data = new Email(options).getEmailData();
  return data.replace(/\r\n\.\r\n$/, '\r\n').replace(/\r\n\.\./g, '\r\n.').replace(/^\.\./, '.');
}

export function newMessageId(env: Env): string {
  const domain = env.MAILBOX_USER.split('@')[1] || 'izodiamant.cz';
  return `<${crypto.randomUUID()}@${domain}>`;
}

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string | null;
  inReplyTo?: string | null;
  references?: string | null;
  /** PDF nabídky, případně vyplněný výkaz výměr. */
  attachments?: { filename: string; data: ArrayBuffer; mimeType: string }[];
  /** Upozornění na poptávku z webu – čtení schránky ho přeskočí (WEB_FORM_HEADER). */
  webForm?: boolean;
  /** Rozesílka: URL pro one-click odhlášení (hlavičky List-Unsubscribe, RFC 8058). */
  listUnsubscribe?: string | null;
}

/** Hlavička upozornění z webového formuláře; poptávka už je v evidenci z webu, schránka ji nezpracuje znovu. */
export const WEB_FORM_HEADER = 'X-Izodiamant-Web-Form';

function mailOptions(env: Env, mail: OutgoingMail, messageId: string): EmailOptions {
  const headers: Record<string, string> = { 'Message-ID': messageId };
  if (mail.webForm) headers[WEB_FORM_HEADER] = '1';
  if (mail.listUnsubscribe) {
    headers['List-Unsubscribe'] = `<${mail.listUnsubscribe}>`;
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }
  if (mail.inReplyTo) {
    headers['In-Reply-To'] = mail.inReplyTo;
    headers.References = mail.references || mail.inReplyTo;
  }
  return {
    from: { name: env.MAILBOX_SENDER_NAME, email: env.MAILBOX_USER.trim() },
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
    reply: mail.replyTo || undefined,
    headers,
    attachments: mail.attachments?.length
      ? mail.attachments.map((a) => ({ filename: a.filename, content: toBase64(a.data), mimeType: a.mimeType }))
      : undefined,
  };
}

/** Fáze 3a: uloží koncept do složky Koncepty – uživatel ho odešle sám ze Seznamu. */
export async function saveDraft(env: Env, mail: OutgoingMail): Promise<{ messageId: string; folder: string }> {
  const messageId = newMessageId(env);
  const raw = buildRfc822(mailOptions(env, mail, messageId));
  const folder = await withImap(env, async (client) => {
    const drafts = await resolveFolder(client, env.DRAFTS_FOLDER, '\\Drafts', 'Drafts');
    await client.append(drafts, raw, ['\\Draft', '\\Seen']);
    return drafts;
  });
  return { messageId, folder };
}

/**
 * Mimo produkci (ENVIRONMENT ≠ "production") nesmí odejít nic skutečným příjemcům –
 * preview D1 i formuláře mohou obsahovat reálné adresy. Vše jde do testovací schránky
 * (MAIL_REDIRECT_TO, jinak MAILBOX_USER) a původní příjemce je vidět v předmětu.
 */
export function redirectForTesting(env: Pick<Env, 'ENVIRONMENT' | 'MAIL_REDIRECT_TO' | 'MAILBOX_USER'>, options: EmailOptions): EmailOptions {
  if (env.ENVIRONMENT?.trim() === 'production') return options;
  const target = env.MAIL_REDIRECT_TO?.trim() || env.MAILBOX_USER.trim();
  const original = [options.to, options.cc, options.bcc]
    .flatMap((r) => (r == null ? [] : Array.isArray(r) ? r : [r]))
    .map((r) => (typeof r === 'string' ? r : r.email))
    .join(', ');
  return {
    ...options,
    to: target,
    cc: undefined,
    bcc: undefined,
    subject: `[TEST → ${original}] ${options.subject}`,
  };
}

async function smtpSend(env: Env, options: EmailOptions): Promise<void> {
  if (!mailboxConfigured(env)) throw new Error('Schránka není nastavená (MAILBOX_USER / secret MAILBOX_PASSWORD).');
  await WorkerMailer.send(
    {
      host: env.SMTP_HOST,
      port: Number(env.SMTP_PORT) || 465,
      secure: true,
      credentials: { username: env.MAILBOX_USER.trim(), password: env.MAILBOX_PASSWORD! },
      authType: ['plain', 'login'],
    },
    options,
  );
}

async function copyToSent(env: Env, options: EmailOptions): Promise<void> {
  try {
    await withImap(env, async (client) => {
      const sent = await resolveFolder(client, env.SENT_FOLDER, '\\Sent', 'Sent');
      await client.append(sent, buildRfc822(options), ['\\Seen']);
    });
  } catch (err) {
    // E-mail už odešel – chybějící kopie v Odeslaných nesmí akci shodit.
    console.warn('Uložení do Odeslaných selhalo:', err instanceof Error ? err.message : err);
  }
}

/** Fáze 3b: odeslání přes SMTP + kopie do Odeslaných (Seznam ji sám neukládá). */
export async function sendMail(env: Env, mail: OutgoingMail, audit?: EmailAudit): Promise<{ messageId: string }> {
  return auditedSend(env, mail, audit, async () => {
    if (!flag(env.SEND_ENABLED)) throw new Error('Přímé odesílání je vypnuté (SEND_ENABLED=false). Použijte koncept.');
    const messageId = newMessageId(env);
    const options = redirectForTesting(env, mailOptions(env, mail, messageId));
    await smtpSend(env, options);
    await copyToSent(env, options);
    return { messageId };
  });
}

/**
 * E-maily z webu (upozornění na poptávku, potvrzení zákazníkovi, poděkování).
 * SEND_ENABLED se na ně nevztahuje – ten hlídá jen odesílání nabídek.
 * `saveToSent: false` pro zprávy do vlastní schránky (upozornění na poptávku).
 */
export async function sendTransactional(
  env: Env,
  mail: {
    to: string; subject: string; html: string; replyTo?: string | null; saveToSent?: boolean; webForm?: boolean; inReplyTo?: string | null; references?: string | null;
    attachments?: OutgoingMail['attachments']; listUnsubscribe?: string | null;
  },
  audit?: EmailAudit,
): Promise<{ messageId: string }> {
  return auditedSend(env, mail, audit, async () => {
    const messageId = newMessageId(env);
    const options = redirectForTesting(env, mailOptions(env, { ...mail, text: htmlToText(mail.html) }, messageId));
    await smtpSend(env, options);
    if (mail.saveToSent !== false) await copyToSent(env, options);
    return { messageId };
  });
}

async function auditedSend(
  env: Env,
  mail: { to: string; subject: string },
  audit: EmailAudit | undefined,
  send: () => Promise<{ messageId: string }>,
): Promise<{ messageId: string }> {
  let result: { messageId: string };
  try {
    result = await send();
  } catch (err) {
    await recordEmail(env, mail, audit, null, err instanceof Error ? err.message : String(err));
    throw err;
  }
  await recordEmail(env, mail, audit, result.messageId, null);
  return result;
}

async function recordEmail(
  env: Env,
  mail: { to: string; subject: string },
  audit: EmailAudit | undefined,
  messageId: string | null,
  error: string | null,
): Promise<void> {
  try {
    await env.DB.prepare(
      `INSERT INTO email_log (customer_id, job_id, kind, to_email, subject, status, resend_id, error, sent_by, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      audit?.customerId ?? null, audit?.jobId ?? null, audit?.kind ?? null, mail.to, mail.subject,
      messageId === null ? 'error' : 'sent', messageId, error, audit?.sentBy ?? 'web', new Date().toISOString(),
    ).run();
  } catch (err) {
    console.warn('Zápis do audit logu e-mailů selhal:', err instanceof Error ? err.message : String(err));
  }
}
