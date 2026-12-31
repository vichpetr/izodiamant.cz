// Připomínky klientovi (crm/follow-up): návrh textu přes AI a odeslání ve vlákně
// původní komunikace. Co je kdy „na řadě“, počítá sdílené src/lib/quotes/followup.ts;
// tady se jen píše a posílá – vždy až po potvrzení člověkem v adminu.

import { QUOTE_AUTHOR, type Quote } from '../../src/lib/quotes/model';
import { FOLLOW_UP_LABELS, type FollowUpKind } from '../../src/lib/quotes/followup';
import { bestEffort, ensureQuoteJob, recordMessage, subjectNorm } from '../../src/lib/quotes/jobs';
import { runJson, str } from './ai';
import { logQuoteMessage } from './db';
import { nowIso, type Env } from './env';
import { UserError } from './generate';
import { saveDraft, sendMail, type OutgoingMail } from './mailbox';
import { getSystemPrompt } from './prompts';

export const SENDABLE: FollowUpKind[] = ['podklady', 'pripominka1', 'pripominka2'];

export function isSendableKind(value: unknown): value is FollowUpKind {
  return typeof value === 'string' && (SENDABLE as string[]).includes(value);
}

/** Poslední zpráva, na kterou se připomínka napojí: naše odeslaná nabídka / připomínka, jinak původní poptávka. */
async function threadAnchor(env: Env, quote: Quote): Promise<{ messageId: string | null; subject: string | null }> {
  const sent = await env.DB.prepare(
    `SELECT message_id, subject FROM quote_messages
      WHERE quote_id = ? AND kind IN ('sent', 'pripominka') AND status = 'ok' AND message_id IS NOT NULL
      ORDER BY created_at DESC LIMIT 1`,
  )
    .bind(quote.id)
    .first<{ message_id: string; subject: string | null }>();
  if (sent) return { messageId: sent.message_id, subject: sent.subject };
  if (quote.inbox_message_id) {
    const src = await env.DB.prepare('SELECT message_id, subject FROM inbox_messages WHERE id = ?')
      .bind(quote.inbox_message_id)
      .first<{ message_id: string; subject: string | null }>();
    if (src) return { messageId: src.message_id, subject: src.subject };
  }
  return { messageId: null, subject: null };
}

/** „Re: …“ k předmětu vlákna; verzi nabídky „(verze 2)“ z našeho logu odstraní. */
function replySubject(subject: string | null): string | null {
  const base = subjectNorm(subject?.replace(/\s*\(verze \d+\)\s*$/, ''));
  return base ? `Re: ${base}` : null;
}

function missingList(quote: Quote): string[] {
  try {
    const v = JSON.parse(quote.missing ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

const SIGNATURE = ['S pozdravem', QUOTE_AUTHOR.name, 'IZODIAMANT – sanace zdiva', '+420 737 017 012 · info@izodiamant.cz · izodiamant.cz'];

export function fallbackFollowUp(quote: Quote, kind: FollowUpKind): { subject: string; body: string } {
  const place = quote.site_name || quote.site_address || quote.city;
  const missing = missingList(quote);
  const lines =
    kind === 'podklady'
      ? [
          'Dobrý den,',
          '',
          `ozývám se k Vaší poptávce sanace zdiva${place ? ` – ${place}` : ''}. Abychom Vám mohli připravit cenovou nabídku, potřebujeme ještě doplnit${missing.length ? `: ${missing.join(', ')}` : ' několik údajů o objektu'}.`,
          'Stačí fotka, náčrt nebo půdorys nejnižšího podlaží s rozměry, případně se domluvíme po telefonu.',
        ]
      : kind === 'pripominka1'
        ? [
            'Dobrý den,',
            '',
            `před časem jsem Vám posílal cenovou nabídku${quote.number ? ` ${quote.number}` : ''}${place ? ` na sanaci zdiva – ${place}` : ' na sanaci zdiva'}. Chtěl jsem se zeptat, zda k Vám dorazila a jestli k ní máte nějaké dotazy.`,
            'Rád se také přijedu na objekt podívat nebo vše proberu po telefonu.',
          ]
        : [
            'Dobrý den,',
            '',
            `ještě jednou se připomínám s cenovou nabídkou${quote.number ? ` ${quote.number}` : ''}${place ? ` – ${place}` : ''}. Pokud je sanace stále aktuální, rád pomohu; pokud už ji neřešíte, stačí krátká odpověď a nebudu Vás dál obtěžovat.`,
          ];
  return {
    subject: kind === 'podklady' ? `Poptávka sanace zdiva${place ? ` – ${place}` : ''}` : `Cenová nabídka${quote.number ? ` ${quote.number}` : ''}`,
    body: [...lines, '', ...SIGNATURE].join('\n'),
  };
}

/** Koncept připomínky (předmět ve vlákně + text od AI, při chybě šablona). Nic neukládá. */
export async function draftFollowUp(env: Env, quote: Quote, kind: FollowUpKind): Promise<{ subject: string; body: string; threaded: boolean }> {
  const anchor = await threadAnchor(env, quote);
  const fallback = fallbackFollowUp(quote, kind);
  let text = fallback;
  try {
    const raw = await runJson<{ subject?: unknown; body?: unknown }>(env, {
      task: 'text',
      prompt: 'followup',
      quoteId: quote.id,
      system: await getSystemPrompt(env, 'followup'),
      user: `Druh e-mailu: ${kind} (${FOLLOW_UP_LABELS[kind]})
Klient: ${quote.client_name}
Místo: ${[quote.site_name, quote.site_address, quote.city].filter(Boolean).join(', ') || 'neuvedeno'}
Číslo nabídky: ${quote.number ?? 'zatím není'}
${kind === 'podklady' ? `Chybějící údaje: ${missingList(quote).join(', ') || 'neuvedeno – zeptej se obecně na rozměry a materiál zdiva'}` : ''}`.trim(),
    });
    const subject = str(raw.subject, 200);
    const body = str(raw.body, 4000);
    if (body) text = { subject: subject ?? fallback.subject, body };
  } catch (err) {
    console.warn('Návrh připomínky přes AI selhal, použije se šablona:', err instanceof Error ? err.message : err);
  }
  const threaded = replySubject(anchor.subject);
  return { subject: threaded ?? text.subject, body: text.body, threaded: Boolean(anchor.messageId) };
}

/**
 * Odešle (nebo uloží jako koncept do schránky) připomínku potvrzenou člověkem, ve vlákně
 * poslední naší zprávy. Zapíše ji k nabídce (quote_messages, kind 'pripominka' – podle
 * toho se počítají další kroky) i do modelu zakázky.
 */
export async function sendFollowUp(
  env: Env,
  quote: Quote,
  input: { kind: FollowUpKind; subject: string; body: string; mode: 'send' | 'draft' },
  admin: string | null,
): Promise<{ folder?: string }> {
  if (!quote.client_email) throw new UserError('Nabídka nemá e-mail klienta – ozvěte se telefonicky.');
  const subject = input.subject.trim().slice(0, 200);
  const body = input.body.trim().slice(0, 8000);
  if (!subject || !body) throw new UserError('Chybí předmět nebo text e-mailu.');
  const optedOut = await env.DB.prepare('SELECT 1 AS x FROM email_optouts WHERE email_norm = lower(trim(?)) AND removed_at IS NULL')
    .bind(quote.client_email)
    .first();
  if (optedOut) throw new UserError('Klient se odhlásil z e-mailů, připomínku mu neposíláme. Ozvěte se telefonicky, nebo odhlášení zrušte v detailu zákazníka.');
  const anchor = await threadAnchor(env, quote);
  const mail: OutgoingMail = { to: quote.client_email, subject, text: body, inReplyTo: anchor.messageId };
  const log = { quoteId: quote.id, direction: 'out' as const, subject, counterpart: quote.client_email, createdBy: admin };
  try {
    if (input.mode === 'draft') {
      const { messageId, folder } = await saveDraft(env, mail);
      // Koncept potvrdil člověk a odešle ho ze schránky – počítá se jako připomínka,
      // jinak by panel tutéž připomínku nabízel znovu.
      await logQuoteMessage(env, { ...log, kind: 'pripominka', messageId, status: 'ok' });
      await record(env, quote.id, mail, messageId, admin);
      return { folder };
    }
    const { messageId } = await sendMail(env, mail, {
      kind: 'pripominka', sentBy: admin ?? 'system', customerId: quote.customer_id, jobId: quote.job_id,
    });
    await logQuoteMessage(env, { ...log, kind: 'pripominka', messageId, status: 'ok' });
    await record(env, quote.id, mail, messageId, admin);
    return {};
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await logQuoteMessage(env, { ...log, kind: 'pripominka', messageId: null, status: 'error', error: message });
    throw new UserError(message);
  }
}

async function record(env: Env, quoteId: number, mail: OutgoingMail, messageId: string | null, admin: string | null) {
  await bestEffort('odchozí připomínka', async () => {
    const jobId = await ensureQuoteJob(env.DB, quoteId, admin);
    await recordMessage(env.DB, {
      jobId,
      direction: 'out',
      kind: 'pripominka',
      messageId,
      inReplyTo: mail.inReplyTo ?? null,
      toEmail: mail.to,
      subject: mail.subject,
      bodyText: mail.text,
      createdBy: admin,
      at: nowIso(),
    });
  });
}
