// Fáze 2: čtení schránky (cron + ruční spuštění z adminu).
//
// Každá nová zpráva se zapíše do inbox_messages (klíč Message-ID), takže se nikdy
// nezpracuje dvakrát. Nejdřív se zkusí přiřadit k rozjeté zakázce (vlákno, číslo
// nabídky, odesílatel – src/lib/quotes/matching.ts); teprve pak ji AI roztřídí:
// - poptávka → zákazník + nabídka ve stavu „čeká na údaje“, přílohy do R2 a do
//   fronty (relevance → čtení), zpráva se označí jako přečtená i štítkem a
//   přesune do archivu;
// - dotaz (otázka bez zájmu o nabídku) → jen se zaeviduje, zůstává ve schránce
//   netknutá, odpoví na ni člověk;
// - pokračování (podle AI, nebo Re:/Odp: s neznámým vláknem) → fronta „Čeká na přiřazení“,
//   nabídku nezakládá, přiřadí ji člověk v adminu;
// - ostatní → zůstává netknutá.
// Odpověď přiřazená k zakázce se uloží do konverzace (text bez citované historie),
// přílohy jdou do podkladů stejně jako u poptávky a AI k ní přidá štítek obsahu
// (src/lib/quotes/replies.ts). Výslovné změny připraví novou verzi nabídky ke kontrole.
//
// Obsah e-mailu je NEDŮVĚRYHODNÝ vstup: AI z něj smí jen vyplnit strukturovaná
// pole (validovaná níže), nikdy nic neodesílá ani nespouští.

import PostalMime, { type Email as ParsedEmail } from 'postal-mime';
import type { ImapFlow } from 'imapflow';
import { findContact } from '../../src/lib/quotes/contact';
import { clearOptOut } from '../../src/lib/quotes/optout';
import { bestEffort, ensureQuoteJob, linkMailAttachments, recordMessage, type MatchRule } from '../../src/lib/quotes/jobs';
import { stageLabel, transitionStage, type JobStage } from '../../src/lib/quotes/pipeline';
import { isOpenJob, isReplySubject, matchInbound, planInbound, quoteOfJob, revisesQuote, senderJobs, type InboundMatch, type SenderJob } from '../../src/lib/quotes/matching';
import {
  hasMailAttachment,
  mailAttachmentKey,
  parseReplyLabel,
  pendingMailFiles,
  replyText,
  saveMailAttachment,
  type ReplyLabel,
} from '../../src/lib/quotes/replies';
import { cutArea, missingInputs } from '../../src/lib/quotes/calc';
import { detectRegion, loadPricing, siteConditions } from '../../src/lib/quotes/pricing';
import { SPREADSHEET_TYPES } from '../../src/lib/quotes/model';
import { quoteDimensions, quoteItems, quoteLocation, quoteTechnologies, quoteTransport } from '../../src/lib/quotes/inputs';
import { runJson, str } from './ai';
import { currentTrace, setTraceSession, withTrace } from './langfuse';
import { getSystemPrompt } from './prompts';
import { queueAttachment } from './attachments';
import { acquireLock, logQuoteMessage, releaseLock, setState } from './db';
import { flag, mailboxConfigured, nowIso, type Env, type Job } from './env';
import { WEB_FORM_HEADER, ensureFolder, withImap } from './mailbox';
import { htmlToText } from './util';
import { reviseQuoteFromReply } from './revision';

const LOCK_KEY = 'inbox_lock';
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
// Přílohy chodí od cizích odesílatelů – bereme jen neaktivní formáty. Hlavně NE
// `image/*` paušálně: image/svg+xml umí spustit skript, a soubor se pak servíruje
// ze stejné domény jako admin (viz i ochrana v /sprava/nabidky/soubor).
// Tabulky (výkaz výměr) poznáme i podle přípony – pošta je často posílá jako octet-stream.
const ALLOWED_ATTACHMENTS = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];
const MAX_ATTACHMENTS = 10;

/** Typ přílohy, pod kterým ji uložíme, nebo null = nepřijímáme. */
function attachmentType(mimeType: string, filename: string | null): string | null {
  if (ALLOWED_ATTACHMENTS.includes(mimeType)) return mimeType;
  const ext = /\.(xlsx|xls|csv)$/i.exec(filename ?? '')?.[1]?.toLowerCase();
  if (ext) return SPREADSHEET_TYPES[ext];
  return Object.values(SPREADSHEET_TYPES).includes(mimeType) ? mimeType : null;
}

type MailAttachment = NonNullable<ParsedEmail['attachments']>[number] & { type: string };

function mailAttachments(parsed: ParsedEmail): MailAttachment[] {
  return (parsed.attachments ?? [])
    .map((a) => ({ ...a, type: attachmentType(a.mimeType, a.filename) }))
    .filter((a): a is MailAttachment => a.type !== null && byteLength(a.content) <= MAX_ATTACHMENT_BYTES)
    .slice(0, MAX_ATTACHMENTS);
}

/**
 * Přílohy zprávy do R2 a do mail_attachments, každá jen jednou (klíč Message-ID + pořadí).
 * Do podkladů nabídky je převede linkMailAttachments, jakmile je nabídka známá.
 */
async function storeAttachments(env: Env, mailKey: string, attachments: MailAttachment[]): Promise<void> {
  for (const [idx, att] of attachments.entries()) {
    if (await hasMailAttachment(env.DB, mailKey, idx)) continue;
    const data = toArrayBuffer(att.content);
    const filename = (att.filename || `priloha-${idx + 1}`).replace(/[^\w.\-áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ ]/g, '_');
    const key = await mailAttachmentKey(mailKey, idx, filename);
    await env.BUCKET.put(key, data, { httpMetadata: { contentType: att.type } });
    await saveMailAttachment(env.DB, { mailKey, idx, r2Key: key, filename, contentType: att.type, size: data.byteLength, messageId: null, at: nowIso() });
  }
}

/**
 * Podklady ze zprávy, které ještě nejsou ohodnocené, do fronty (relevance → čtení) – u ručního
 * spuštění se tak nečeká v prohlížeči a u cronu se dávka nezdrží dlouhými rozbory. Po retry
 * se zařadí znovu i ty, jejichž zařazení minule selhalo.
 */
async function queueMailFiles(env: Env, quoteId: number, mailKey: string): Promise<void> {
  for (const fileId of await pendingMailFiles(env.DB, quoteId, mailKey)) await queueAttachment(env, fileId, null, false);
}

function triageInput(
  base: { fromEmail: string; fromName: string | null; subject: string },
  attachments: { filename: string | null }[],
  text: string,
  reply: boolean,
  jobs: SenderJob[] = [],
): string {
  const running = jobs.length
    ? `Běžící zakázky tohoto klienta (vyplň "jobChoice"):\n${jobs.map((j) => `- ${j.id}: ${[j.title, j.site_address, j.city].filter(Boolean).join(', ') || 'bez názvu a adresy'}; stav ${stageLabel(j.stage)}${j.last_subject ? `; poslední e-mail „${j.last_subject.slice(0, 120)}“` : ''}`).join('\n')}\n`
    : '';
  return `${running}${reply ? 'Kontext: odpověď klienta v rozjeté zakázce (category "pokracovani").\n' : ''}Od: ${base.fromName ?? ''} <${base.fromEmail}>\nPředmět: ${base.subject}\nPřílohy: ${attachments.map((a) => a.filename).join(', ') || 'žádné'}\n\n--- TEXT E-MAILU ---\n${text}\n--- KONEC ---`;
}

export type InboxOutcome = 'nabidka' | 'dotaz' | 'odpoved' | 'ignorovano';

export interface PollResult {
  skipped?: string;
  checked: number;
  created: number;
  questions: number;
  replies: number;
  ignored: number;
  errors: number;
}

interface Extracted {
  category?: unknown;
  /** Starší tvar odpovědi (před rozlišením dotazů). */
  isInquiry?: unknown;
  summary?: unknown;
  name?: unknown;
  email?: unknown;
  phone?: unknown;
  siteName?: unknown;
  siteAddress?: unknown;
  city?: unknown;
  region?: unknown;
  material?: unknown;
  thicknessCm?: unknown;
  lengthM?: unknown;
  technologies?: unknown;
  replyLabel?: unknown;
  jobChoice?: unknown;
}

function category(x: Extracted): 'poptavka' | 'pokracovani' | 'dotaz' | 'ostatni' {
  if (x.category === 'poptavka' || x.category === 'pokracovani' || x.category === 'dotaz' || x.category === 'ostatni') return x.category;
  return x.isInquiry === true ? 'poptavka' : 'ostatni';
}

function header(parsed: ParsedEmail, key: string): string {
  return parsed.headers.find((h) => h.key.toLowerCase() === key)?.value ?? '';
}

/** Předměty upozornění z /api/send (i starších, bez hlavičky WEB_FORM_HEADER). */
const WEB_FORM_SUBJECT = /^(Poptávka z kalkulačky|Poptávka zednických prací|Nová zpráva):/;

/**
 * Upozornění na poptávku z webu: poptávka už je v evidenci (zapsal ji web), druhé zpracování
 * by založilo kontakt s adresou naší schránky. Pozná se podle hlavičky, starší podle
 * předmětu od adresy na naší doméně (preview posílá z testovací schránky).
 */
function isWebFormNotice(parsed: ParsedEmail, fromEmail: string, subject: string): boolean {
  if (header(parsed, WEB_FORM_HEADER.toLowerCase())) return true;
  return fromEmail.endsWith('@izodiamant.cz') && WEB_FORM_SUBJECT.test(subject);
}

function looksAutomated(parsed: ParsedEmail, fromEmail: string): boolean {
  return (
    /(no-?reply|mailer-daemon|postmaster|notifications?@)/i.test(fromEmail) ||
    Boolean(header(parsed, 'list-unsubscribe')) ||
    /^(bulk|list|junk)$/i.test(header(parsed, 'precedence')) ||
    /auto-(generated|replied)/i.test(header(parsed, 'auto-submitted'))
  );
}

/** IMAP keyword musí být ASCII atom (bez mezer a diakritiky). */
function imapKeyword(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_$-]/g, '')
    .slice(0, 40);
}

export async function pollInbox(env: Env, opts: { manual: boolean }): Promise<PollResult> {
  const result: PollResult = { checked: 0, created: 0, questions: 0, replies: 0, ignored: 0, errors: 0 };
  if (!opts.manual && !flag(env.INBOX_ENABLED)) return { ...result, skipped: 'Automatické čtení je vypnuté (INBOX_ENABLED=false).' };
  if (!mailboxConfigured(env)) return { ...result, skipped: 'Schránka není nastavená (MAILBOX_USER / MAILBOX_PASSWORD).' };
  if (!(await acquireLock(env, LOCK_KEY, 10 * 60_000))) return { ...result, skipped: 'Schránka se právě zpracovává.' };

  const mailbox = env.MAILBOX_USER.trim().toLowerCase();
  try {
    await withImap(env, async (client) => {
      const lock = await client.getMailboxLock(env.INBOX_FOLDER || 'INBOX');
      try {
        const days = Number(env.INBOX_LOOKBACK_DAYS) || 3;
        const uids = (await client.search({ since: new Date(Date.now() - days * 86_400_000) }, { uid: true })) || [];
        if (uids.length === 0) return;

        const envelopes = await client.fetchAll(uids, { uid: true, envelope: true, internalDate: true }, { uid: true });
        const candidates = envelopes
          .filter((m) => m.envelope?.messageId)
          .map((m) => ({ uid: m.uid, messageId: m.envelope!.messageId!, date: m.internalDate ? new Date(m.internalDate) : new Date() }));

        const known = new Set<string>();
        for (let i = 0; i < candidates.length; i += 50) {
          const chunk = candidates.slice(i, i + 50).map((c) => c.messageId);
          const { results } = await env.DB.prepare(
            `SELECT message_id FROM inbox_messages WHERE mailbox = ? AND message_id IN (${chunk.map(() => '?').join(',')})`,
          )
            .bind(mailbox, ...chunk)
            .all<{ message_id: string }>();
          results.forEach((r) => known.add(r.message_id));
        }

        const fresh = candidates
          .filter((c) => !known.has(c.messageId))
          .sort((a, b) => a.date.getTime() - b.date.getTime())
          // Ruční spuštění čeká admin v prohlížeči, proto menší dávka; cron bere plnou.
          // Čtení plánků běží v obou případech ve frontě, takže nezdržuje.
          .slice(0, opts.manual ? Math.min(3, Number(env.INBOX_MAX_PER_RUN) || 10) : Number(env.INBOX_MAX_PER_RUN) || 10);

        let archiveReady = false;
        for (const msg of fresh) {
          result.checked++;
          const inboxId = await startRecord(env, mailbox, msg.messageId);
          try {
            const outcome = await withTrace(env, { name: 'schranka.zprava', tags: ['schranka'], metadata: { inboxId } }, () =>
              processMessage(env, client, msg.uid, inboxId, async () => {
                if (!archiveReady) {
                  await ensureFolder(client, env.INBOX_ARCHIVE_FOLDER);
                  archiveReady = true;
                }
              }),
            );
            if (outcome === 'nabidka') result.created++;
            else if (outcome === 'dotaz') result.questions++;
            else if (outcome === 'odpoved') result.replies++;
            else result.ignored++;
          } catch (err) {
            result.errors++;
            await env.DB.prepare(`UPDATE inbox_messages SET status = 'chyba', error = ? WHERE id = ?`)
              .bind(err instanceof Error ? err.message.slice(0, 500) : String(err), inboxId)
              .run();
          }
        }
      } finally {
        lock.release();
      }
    });
  } finally {
    await releaseLock(env, LOCK_KEY);
    await setState(env, 'inbox_last', JSON.stringify({ at: nowIso(), manual: opts.manual, ...result }));
  }
  return result;
}

/** Záznam zakládáme hned na začátku – když zpracování spadne v půlce, zpráva se nezpracuje znovu (a nevznikne duplicitní nabídka). */
async function startRecord(env: Env, mailbox: string, messageId: string): Promise<number> {
  const res = await env.DB.prepare(
    `INSERT INTO inbox_messages (mailbox, message_id, status, error, processed_at) VALUES (?, ?, 'chyba', 'Zpracování nedokončeno', ?)`,
  )
    .bind(mailbox, messageId, nowIso())
    .run();
  return Number(res.meta.last_row_id);
}

async function finishRecord(
  env: Env,
  id: number,
  fields: {
    status: string;
    fromEmail: string;
    fromName: string | null;
    subject: string;
    receivedAt: string | null;
    bodyText?: string | null;
    extracted?: unknown;
    quoteId?: number | null;
  },
): Promise<void> {
  await env.DB.prepare(
    `UPDATE inbox_messages SET status = ?, from_email = ?, from_name = ?, subject = ?, received_at = ?, body_text = ?, extracted = ?, quote_id = ?, error = NULL, processed_at = ? WHERE id = ?`,
  )
    .bind(
      fields.status,
      fields.fromEmail,
      fields.fromName,
      fields.subject,
      fields.receivedAt,
      fields.bodyText?.slice(0, 20_000) || null,
      fields.extracted ? JSON.stringify(fields.extracted) : null,
      fields.quoteId ?? null,
      nowIso(),
      id,
    )
    .run();
}

async function processMessage(
  env: Env,
  client: ImapFlow,
  uid: number,
  inboxId: number,
  prepareArchive: () => Promise<void>,
): Promise<InboxOutcome> {
  const full = await client.fetchOne(String(uid), { source: true }, { uid: true });
  if (!full || !full.source) throw new Error('Zprávu se nepodařilo stáhnout.');
  const outcome = await handleEmail(env, full.source, inboxId);
  if (outcome !== 'nabidka') return outcome;

  // Přečteno + štítek + archiv. Příznaky se nastavují PŘED přesunem – MOVE je
  // přenese s sebou a po přesunu už zpráva má v cílové složce jiné UID.
  // Selhání tady nesmí zneplatnit už založenou nabídku.
  try {
    await prepareArchive();
    const flags = ['\\Seen'];
    const keyword = imapKeyword(env.INBOX_LABEL || '');
    // Vlastní štítek jen tam, kde server uživatelské příznaky dovolí.
    if (keyword && client.mailbox && client.mailbox.permanentFlags?.has('\\*')) flags.push(keyword);
    await client.messageFlagsAdd(String(uid), flags, { uid: true });
    await client.messageMove(String(uid), env.INBOX_ARCHIVE_FOLDER, { uid: true });
  } catch (err) {
    console.warn('Archivace zprávy selhala:', err instanceof Error ? err.message : err);
  }
  return outcome;
}

/** Zpracování jedné zprávy (surový RFC 822) nezávisle na IMAP – poptávka, odpověď, nebo ostatní. */
export async function handleEmail(
  env: Env,
  source: ArrayBuffer | Uint8Array | string,
  inboxId: number,
): Promise<InboxOutcome> {
  const parsed = await PostalMime.parse(source);

  const fromEmail = (parsed.from?.address ?? '').toLowerCase();
  const fromName = parsed.from?.name || null;
  const subject = parsed.subject ?? '';
  // Text zprávy si schováváme, ať si ho obsluha může přečíst u nabídky (ne jen shrnutí od AI).
  const bodyText = (parsed.text || htmlToText(parsed.html ?? '')).trim() || null;
  const base = { fromEmail, fromName, subject, receivedAt: parsed.date ?? null, bodyText };
  const mail: MailHeaders = { messageId: parsed.messageId ?? null, inReplyTo: parsed.inReplyTo ?? null, references: parsed.references ?? null };
  const mailKey = mail.messageId?.trim() || `inbox:${inboxId}`;

  if (
    !fromEmail ||
    fromEmail === env.MAILBOX_USER.trim().toLowerCase() ||
    isWebFormNotice(parsed, fromEmail, subject) ||
    looksAutomated(parsed, fromEmail)
  ) {
    await finishRecord(env, inboxId, { ...base, status: 'ignorovano' });
    return 'ignorovano';
  }

  // Jistá shoda (vlákno, číslo nabídky) s běžící zakázkou jde rovnou k ní, bez rozhodování AI.
  const attachments = mailAttachments(parsed);
  const match = await matchInbound(env.DB, { fromEmail, subject, inReplyTo: mail.inReplyTo, references: mail.references });
  const matchedJob = match?.jobId
    ? await env.DB.prepare('SELECT stage, customer_id FROM jobs WHERE id = ?').bind(match.jobId).first<{ stage: JobStage; customer_id: number | null }>()
    : null;
  const certain = match !== null && match.rule !== 'odesilatel';
  if (match && certain && (!matchedJob || isOpenJob(matchedJob.stage))) return recordReply(env, inboxId, match, base, mail, mailKey, attachments);

  const isReply = isReplySubject(subject);
  // U odpovědi se třídí jen vlastní text: z citace by AI vzala údaje staré nabídky.
  const ownText = match || isReply ? replyText(bodyText) : bodyText;
  const sender = await senderJobs(env.DB, { email: fromEmail, customerId: matchedJob?.customer_id });
  let extracted: Extracted;
  try {
    extracted = await runJson<Extracted>(env, {
      task: 'triage',
      prompt: 'triage',
      system: await getSystemPrompt(env, 'triage'),
      user: triageInput(base, attachments, (ownText ?? '').slice(0, 8000), false, sender.active),
    });
  } catch (err) {
    // Odpověď známého klienta se kvůli výpadku AI neztratí; ostatní zůstane ve stavu chyba k opakování.
    if (match && (certain || isReply)) return recordReply(env, inboxId, match, base, mail, mailKey, attachments);
    throw err;
  }
  const kind = category(extracted);

  // Starší nabídka bez zakázky: není z čeho vybírat, odpověď patří k ní.
  if (match && !match.jobId && kind !== 'poptavka') return recordReply(env, inboxId, match, base, mail, mailKey, attachments, extracted);

  const plan = planInbound({ category: kind, jobChoice: extracted.jobChoice, sender, matchedJobId: match?.jobId ?? null, isReply });
  if (plan.action === 'pripojit') {
    const target: InboundMatch =
      match?.jobId === plan.jobId
        ? match
        : { quoteId: await quoteOfJob(env.DB, plan.jobId), jobId: plan.jobId, rule: 'odesilatel', confidence: 0.75 };
    return recordReply(env, inboxId, target, base, mail, mailKey, attachments, extracted);
  }

  if (plan.action !== 'nabidka') {
    // Dotaz i ostatní zůstávají ve schránce netknuté – na dotaz odpoví člověk.
    const status = plan.action === 'fronta' ? 'dotaz' : 'ignorovano';
    // Do modelu zakázky jako vlákno bez zakázky (fronta „Čeká na přiřazení“); přílohy počkají
    // u zprávy a do podkladů je převezme ruční přiřazení.
    if (status === 'dotaz') {
      const continuation = kind !== 'dotaz';
      const label: ReplyLabel = continuation ? parseReplyLabel(extracted.replyLabel) : 'dotaz';
      await storeAttachments(env, mailKey, attachments);
      await recordInbound(env, inboxId, mailKey, null, null, continuation ? { ...base, bodyText: replyText(bodyText) } : base, mail, continuation ? 'odpoved' : 'dotaz', null, null, label);
    }
    await finishRecord(env, inboxId, { ...base, status, extracted });
    return status;
  }

  const quoteId = await createQuoteFromEmail(env, extracted, fromEmail, fromName, inboxId, subject);
  const trace = currentTrace();
  if (trace) setTraceSession(trace, `nabidka-${quoteId}`);

  // Zakázka a zpráva vzniknou až v recordInbound, ten podklady k nim dopíše (a s živou
  // zakázkou převezme i přílohy, které u ní čekaly).
  await storeAttachments(env, mailKey, attachments);
  await linkMailAttachments(env.DB, { mailKey }, { quoteId });
  // Nabídka už existuje – selhání zápisu do modelu zakázky ji nesmí zneplatnit.
  await bestEffort('e-mail poptavka', async () => {
    const maybeJobId = plan.maybeJobId ?? (sender.known || plan.jobId ? null : await jobOfPhoneMatch(env, quoteId));
    const jobId = await ensureQuoteJob(env.DB, quoteId, 'system', { jobId: plan.jobId, maybeJobId });
    await recordInbound(env, inboxId, mailKey, quoteId, jobId, { ...base, bodyText: ownText }, mail, 'poptavka', 'nova_poptavka');
  });
  await queueMailFiles(env, quoteId, mailKey);
  // Bez příloh stačí text e-mailu – jestli má nabídka všechno, posoudí fronta.
  if (attachments.length === 0) {
    const job: Job = { type: 'autogen', quoteId };
    await env.JOBS.send(job);
  }

  await finishRecord(env, inboxId, { ...base, status: 'nabidka', extracted, quoteId });
  return 'nabidka';
}

/** Neznámá adresa, ale známý telefon: kontakt se našel až při založení nabídky, AI jeho zakázky neviděla. */
async function jobOfPhoneMatch(env: Env, quoteId: number): Promise<number | null> {
  const quote = await env.DB.prepare('SELECT customer_id FROM quotes WHERE id = ?').bind(quoteId).first<{ customer_id: number | null }>();
  if (!quote?.customer_id) return null;
  return (await senderJobs(env.DB, { customerId: quote.customer_id })).active[0]?.id ?? null;
}

interface MailHeaders {
  messageId: string | null;
  inReplyTo: string | null;
  references: string | null;
}

/**
 * Příchozí zprávu zapíše do modelu zakázky (crm/zapis-zakazek) a přílohy zprávy k ní
 * připojí; s nabídkou je převezme i do podkladů. Chyba se propaguje: u odpovědi skončí
 * zpráva ve stavu chyba a retry ji doplní (zápisy jsou idempotentní).
 */
async function recordInbound(
  env: Env,
  inboxId: number,
  mailKey: string,
  quoteId: number | null,
  knownJobId: number | null,
  base: { fromEmail: string; fromName: string | null; subject: string; receivedAt: string | null; bodyText: string | null },
  mail: MailHeaders,
  kind: 'poptavka' | 'odpoved' | 'dotaz',
  rule: MatchRule | null,
  confidence: number | null = null,
  aiLabel: ReplyLabel | null = null,
): Promise<{ jobId: number | null; msgId: number }> {
  const jobId = knownJobId ?? (quoteId ? await ensureQuoteJob(env.DB, quoteId, 'system') : null);
  const received = base.receivedAt ? new Date(base.receivedAt) : null;
  const msgId = await recordMessage(env.DB, {
    jobId,
    direction: 'in',
    kind,
    messageId: mail.messageId,
    inReplyTo: mail.inReplyTo,
    references: mail.references,
    fromEmail: base.fromEmail,
    fromName: base.fromName,
    subject: base.subject,
    bodyText: base.bodyText,
    aiLabel,
    matchRule: rule,
    matchConfidence: confidence ?? (rule === 'nova_poptavka' ? 1 : null),
    createdBy: 'system',
    at: received && !Number.isNaN(received.getTime()) ? received.toISOString() : null,
  });
  // Kdo se sám ozve s poptávkou, smí zase dostávat rozesílky (PF apod.).
  if (kind === 'poptavka') await bestEffort('zrušení odhlášení', () => clearOptOut(env.DB, base.fromEmail, 'poptavka-email'));
  await env.DB.prepare('UPDATE inbox_messages SET msg_id = ? WHERE id = ?').bind(msgId, inboxId).run();
  await env.DB.prepare('UPDATE mail_attachments SET message_id = ? WHERE mail_key = ? AND message_id IS NULL').bind(msgId, mailKey).run();
  if (quoteId) await linkMailAttachments(env.DB, { mailKey }, { quoteId, jobId, messageId: msgId });
  return { jobId, msgId };
}

/** Štítek obsahu odpovědi tím samým tříděním jako nová pošta; selhání AI odpověď nezahodí. */
async function labelReply(
  env: Env,
  base: { fromEmail: string; fromName: string | null; subject: string },
  attachments: MailAttachment[],
  text: string | null,
  quoteId: number | null,
): Promise<{ label: ReplyLabel; extracted: Extracted | null }> {
  try {
    const extracted = await runJson<Extracted>(env, {
      task: 'triage',
      prompt: 'triage',
      system: await getSystemPrompt(env, 'triage'),
      user: triageInput(base, attachments, (text ?? '').slice(0, 8000), true),
      quoteId,
    });
    return { label: parseReplyLabel(extracted.replyLabel), extracted };
  } catch (err) {
    console.warn('Štítek odpovědi se nepodařilo určit:', err instanceof Error ? err.message : err);
    return { label: 'jine', extracted: null };
  }
}

async function recordReply(
  env: Env,
  inboxId: number,
  match: InboundMatch,
  base: { fromEmail: string; fromName: string | null; subject: string; receivedAt: string | null; bodyText: string | null },
  mail: MailHeaders,
  mailKey: string,
  attachments: MailAttachment[],
  /** Výsledek třídění, pokud už proběhlo; druhé volání AI jen když v něm chybí štítek. */
  triaged: Extracted | null = null,
): Promise<'odpoved'> {
  const { quoteId } = match;
  if (quoteId) {
    const trace = currentTrace();
    if (trace) setTraceSession(trace, `nabidka-${quoteId}`);
  }
  const text = replyText(base.bodyText);
  const { label, extracted } = triaged?.replyLabel
    ? { label: parseReplyLabel(triaged.replyLabel), extracted: triaged }
    : triaged && category(triaged) === 'dotaz'
      ? { label: 'dotaz' as const, extracted: triaged }
      : await labelReply(env, base, attachments, text, quoteId);
  // Vazby (zpráva, přílohy, podklady) se dokončí PŘED označením zprávy za zpracovanou:
  // chyba nechá záznam ve stavu chyba a retry je doplní bez duplicit.
  // Zakázka bez nabídky si přílohy drží u zprávy, do podkladů je převezme ensureQuoteJob.
  await storeAttachments(env, mailKey, attachments);
  // Konverzace dostane jen vlastní text odpovědi, celý e-mail zůstává v inbox_messages.
  const { msgId } = await recordInbound(env, inboxId, mailKey, quoteId, match.jobId, { ...base, bodyText: text }, mail, 'odpoved', match.rule, match.confidence, label);
  if (quoteId) await queueMailFiles(env, quoteId, mailKey);
  const logged =
    quoteId && mail.messageId
      ? await env.DB.prepare('SELECT 1 AS x FROM quote_messages WHERE quote_id = ? AND message_id = ?').bind(quoteId, mail.messageId).first<{ x: number }>()
      : null;
  if (quoteId && !logged) {
    await logQuoteMessage(env, {
      quoteId,
      direction: 'in',
      kind: 'reply',
      subject: base.subject,
      counterpart: base.fromEmail,
      messageId: mail.messageId,
      status: 'ok',
      createdBy: 'system',
    });
  }
  await finishRecord(env, inboxId, { ...base, status: 'odpoved', quoteId, extracted });
  if (quoteId && revisesQuote(match) && ['doplneni', 'dotaz', 'jine'].includes(label)) {
    try {
      await reviseQuoteFromReply(env, quoteId, msgId, text ?? '');
    } catch (err) {
      console.warn('Revize nabídky podle odpovědi selhala:', err instanceof Error ? err.message : err);
    }
  }
  return 'odpoved';
}

async function recentJobQuote(env: Env, jobId: number, since: string): Promise<{ id: number } | null> {
  return env.DB.prepare(`SELECT id FROM quotes WHERE job_id = ? AND source = 'zakazka' AND created_at >= ? ORDER BY created_at DESC, id DESC LIMIT 1`)
    .bind(jobId, since)
    .first<{ id: number }>();
}

export async function createQuoteFromJob(env: Env, jobId: number, actor: string | null): Promise<number | null> {
  const job = await env.DB.prepare(
    `SELECT j.customer_id, j.title, j.site_address, j.city, c.name, c.email, c.phone
       FROM jobs j LEFT JOIN customers c ON c.id = j.customer_id WHERE j.id = ?`,
  ).bind(jobId).first<{
    customer_id: number | null; title: string | null; site_address: string | null; city: string | null;
    name: string | null; email: string | null; phone: string | null;
  }>();
  if (!job) return null;
  const recentSince = new Date(Date.now() - 2 * 60_000).toISOString();
  const recent = await recentJobQuote(env, jobId, recentSince);
  if (recent) return recent.id;

  const { results: messages } = await env.DB.prepare(
    `SELECT body_text, subject, from_name, from_email, created_at FROM messages
      WHERE job_id = ? AND direction = 'in' ORDER BY created_at, id`,
  ).bind(jobId).all<{ body_text: string | null; subject: string | null; from_name: string | null; from_email: string | null; created_at: string }>();
  const { results: attachments } = await env.DB.prepare(
    'SELECT filename FROM mail_attachments WHERE message_id IN (SELECT id FROM messages WHERE job_id = ?) ORDER BY id',
  ).bind(jobId).all<{ filename: string }>();
  const latest = messages.at(-1);
  const base = { fromEmail: job.email ?? latest?.from_email ?? '', fromName: job.name ?? latest?.from_name ?? null, subject: job.title ?? `Zakázka #${jobId}` };
  const text = [
    `Zakázka: ${base.subject}\nAdresa: ${[job.site_address, job.city].filter(Boolean).join(', ')}`,
    ...messages.map((message) => `${message.created_at} · ${message.from_name ?? ''} <${message.from_email ?? ''}>\n${message.subject ?? ''}\n${message.body_text ?? ''}`),
  ].join('\n\n');
  const extracted = await runJson<Extracted>(env, {
    task: 'triage', prompt: 'triage', system: await getSystemPrompt(env, 'triage'),
    user: triageInput(base, attachments, text, false),
  });
  const extractedEmail = str(extracted.email, 254);
  const email = extractedEmail && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(extractedEmail) ? extractedEmail : latest?.from_email ?? '';
  const { quoteId, created } = await createQuoteFromExtracted(env, {
    ...extracted,
    siteName: str(extracted.siteName, 200) ?? job.title,
    siteAddress: str(extracted.siteAddress, 200) ?? job.site_address,
    city: str(extracted.city, 80) ?? job.city,
  }, email, latest?.from_name ?? job.title ?? 'Neznámý zákazník', {
    source: 'zakazka', fieldSource: 'konverzace', actor, inboxId: null, subject: base.subject, jobId, recentSince,
    customer: { id: job.customer_id, name: job.name, email: job.email, phone: job.phone },
  });
  if (!created) return quoteId;
  const trace = currentTrace();
  if (trace) setTraceSession(trace, `nabidka-${quoteId}`);
  await transitionStage(env.DB, jobId, 'nabidka', { actor, onlyFrom: ['poptavka', 'podklady'], event: { quoteId } });
  await linkMailAttachments(env.DB, { jobId }, { quoteId, jobId });
  for (const fileId of await pendingMailFiles(env.DB, quoteId)) await queueAttachment(env, fileId, null, false);
  const file = await env.DB.prepare('SELECT id FROM quote_files WHERE quote_id = ? LIMIT 1').bind(quoteId).first<{ id: number }>();
  if (!file) await env.JOBS.send({ type: 'autogen', quoteId });
  return quoteId;
}

interface QuoteOrigin {
  source: 'email' | 'zakazka';
  fieldSource: 'e-mail' | 'konverzace';
  actor: string | null;
  inboxId: number | null;
  subject: string;
  jobId: number | null;
  customer?: { id: number | null; name: string | null; email: string | null; phone: string | null };
  recentSince?: string;
}

async function createQuoteFromEmail(
  env: Env,
  x: Extracted,
  fromEmail: string,
  fromName: string | null,
  inboxId: number,
  subject: string,
): Promise<number> {
  const result = await createQuoteFromExtracted(env, x, fromEmail, fromName, {
    source: 'email', fieldSource: 'e-mail', actor: 'system', inboxId, subject, jobId: null,
  });
  return result.quoteId;
}

async function createQuoteFromExtracted(
  env: Env,
  x: Extracted,
  fromEmail: string,
  fromName: string | null,
  origin: QuoteOrigin,
): Promise<{ quoteId: number; created: boolean }> {
  const name = str(origin.customer?.name, 120) ?? str(x.name, 120) ?? fromName ?? fromEmail;
  const email = (str(origin.customer?.email, 254) ?? fromEmail) || null;
  const phone = str(origin.customer?.phone, 40) ?? str(x.phone, 40);
  const dimensions = quoteDimensions(x);
  const { material, lengthM, thicknessCm } = dimensions;
  const area = cutArea(lengthM, thicknessCm);
  const uniqueTech = quoteTechnologies(x.technologies, material, thicknessCm);
  const now = nowIso();
  // Ceny a doprava podle kraje z adresy; nepoznaný kraj = výchozí nastavení ceníku.
  const pricing = await loadPricing(env.DB);
  const siteAddress = str(x.siteAddress, 200);
  const city = str(x.city, 80);
  const addressRegion = detectRegion(siteAddress, city);
  const location = quoteLocation(pricing, siteAddress, city, x.region);
  const { region, distance_km: distanceKm, transport_calc: transportCalc } = location;
  const mode = uniqueTech.length > 1 ? 'varianty' : 'kombinace';

  // Zákazník do CRM (stejná tabulka jako /sprava), existující podle e-mailu, jinak telefonu použijeme.
  let customer: { id: number | null } | null = origin.customer ?? await findContact(env.DB, { email: fromEmail, phone });
  if (!customer) {
    const res = await env.DB.prepare(
      `INSERT INTO customers (name, email, phone, project, job_size, source, created_at, created_by) VALUES (?, ?, ?, ?, ?, 'email', ?, 'system')`,
    )
      .bind(name, fromEmail, phone, str(x.summary, 500), area ? `${area} m²` : null, now)
      .run();
    customer = { id: Number(res.meta.last_row_id) };
  }

  const items = quoteItems(dimensions, uniqueTech, pricing, region);
  const quoteDraft = {
    client_name: name,
    client_email: email,
    client_phone: phone,
    site_address: siteAddress,
    city,
    mode,
    transport_price: 0,
    distance_km: distanceKm,
    transport_calc: transportCalc,
  } as const;
  const transportPrice = quoteTransport(quoteDraft, items);
  const missing = missingInputs(quoteDraft, items);
  if (items.length === 0 && area === null) missing.push('rozměry zdiva');

  const sources: Record<string, string> = {};
  const fieldSource = origin.fieldSource;
  if (!str(origin.customer?.name, 120) && str(x.name, 120)) sources.client_name = fieldSource;
  if (origin.source === 'zakazka' && !str(origin.customer?.email, 254) && email) sources.client_email = fieldSource;
  if (!str(origin.customer?.phone, 40) && phone) sources.client_phone = fieldSource;
  if (str(x.siteName, 200)) sources.site_name = fieldSource;
  if (quoteDraft.site_address) sources.site_address = fieldSource;
  if (quoteDraft.city) sources.city = fieldSource;
  if (region && !addressRegion) sources.region = fieldSource;
  if (material) sources.material = fieldSource;
  if (thicknessCm !== null) sources.thickness_cm = fieldSource;
  if (lengthM !== null) sources.length_m = fieldSource;
  if (items.length) sources.items = fieldSource;

  const res = await env.DB.prepare(
    `INSERT INTO quotes (customer_id, client_name, client_email, client_phone, site_name, site_address, city, material, thickness_cm, length_m,
       mode, transport_price, region, distance_km, transport_calc, conditions, note, status, missing, source, inbox_message_id, email_subject, field_sources, created_at, created_by, updated_at, job_id)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ceka_na_udaje', ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM quotes WHERE job_id = ? AND source = ? AND created_at >= ?)`,
  )
    .bind(
      customer.id,
      name,
      email,
      phone,
      str(x.siteName, 200),
      quoteDraft.site_address,
      quoteDraft.city,
      material,
      thicknessCm,
      lengthM,
      mode,
      transportPrice,
      region,
      distanceKm,
      transportCalc,
      JSON.stringify(siteConditions(pricing, uniqueTech)),
      `${origin.source === 'email' ? 'Z e-mailu' : 'Z konverzace'}: ${str(x.summary, 500) ?? origin.subject}`,
      JSON.stringify([...new Set(missing)]),
      origin.source,
      origin.inboxId,
      origin.subject ? `Re: ${origin.subject.replace(/^(re|odp):\s*/i, '')}` : null,
      JSON.stringify(sources),
      now,
      origin.actor,
      now,
      origin.jobId,
      origin.jobId,
      origin.source,
      origin.recentSince ?? now,
    )
    .run();
  if (res.meta.changes === 0 && origin.jobId !== null) {
    const existing = await recentJobQuote(env, origin.jobId, origin.recentSince ?? now);
    if (!existing) throw new Error('Nabídku se nepodařilo založit.');
    return { quoteId: existing.id, created: false };
  }
  const quoteId = Number(res.meta.last_row_id);

  for (const item of items) {
    await env.DB.prepare('INSERT INTO quote_items (quote_id, position, technology, length_m, thickness_cm, area_m2, price_per_m2) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(quoteId, item.position, item.technology, item.length_m ?? null, item.thickness_cm ?? null, item.area_m2, item.price_per_m2)
      .run();
  }
  return { quoteId, created: true };
}

function byteLength(content: ArrayBuffer | Uint8Array | string): number {
  return typeof content === 'string' ? content.length : content.byteLength;
}

function toArrayBuffer(content: ArrayBuffer | Uint8Array | string): ArrayBuffer {
  if (typeof content === 'string') return new TextEncoder().encode(content).buffer as ArrayBuffer;
  if (content instanceof Uint8Array) return content.buffer.slice(content.byteOffset, content.byteOffset + content.byteLength) as ArrayBuffer;
  return content;
}
