// izodiamant-quotes – interní API pro cenové nabídky.
//
// Není na internetu (workers_dev = false, žádné routy): volá ho jen admin webu
// /sprava přes service binding QUOTES (autorizaci řeší web – Google login +
// ADMIN_EMAILS) a cron. Kdo akci spustil, posílá web v hlavičce X-Admin-Email.

import { SPREADSHEET_TYPES, attachedVykazFiles, isSpreadsheet, versionFilename, vykazFilename, type QuoteFile } from '../../src/lib/quotes/model';
import { maybeAutoGenerate, queueAttachment, runAttachmentJob } from './attachments';
import { getFile, getItems, getQuote, getState, logQuoteMessage, updateQuote } from './db';
import { flag, mailboxConfigured, nowIso, type Env, type Job } from './env';
import { UserError, draftEmailText, emailVersion, generateQuote, rewriteIntro } from './generate';
import { addDatasetItem, runEvalJob, startExperiment } from './evals';
import { draftFollowUp, isSendableKind, sendFollowUp } from './followup';
import { createQuoteFromJob, pollInbox } from './inbox';
import { autoSendReviews, suggestSalutation } from './reviews';
import { currentTrace, flushLangfuse, parseScores, sendScores, setTraceSession, withTrace } from './langfuse';
import { saveDraft, sendMail, sendTransactional, type OutgoingMail } from './mailbox';
import { bestEffort, ensureQuoteJob, markQuoteSent, recordMessage } from '../../src/lib/quotes/jobs';
import { pdfToImages } from './plans';
import { clearRevisionStep } from './revision';
import { isEmailAudit } from '../../src/lib/quotes/emailAudit';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_UPLOADS = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

/** Typ nahraného souboru, nebo null = nepodporovaný. Tabulky i podle přípony (prohlížeče je hlásí různě). */
function uploadType(file: File): string | null {
  if (ALLOWED_UPLOADS.includes(file.type)) return file.type;
  const ext = /\.(xlsx|xls|csv)$/i.exec(file.name)?.[1]?.toLowerCase();
  return ext ? SPREADSHEET_TYPES[ext] : null;
}

const json = (data: unknown, status = 200) => Response.json(data, { status });

/** Název trasy pro Langfuse: metoda + cesta s čísly nahrazenými :id. */
const routeName = (request: Request) => `${request.method} ${new URL(request.url).pathname.replace(/\/\d+(?=\/|$)/g, '/:id')}`;

const MAX_MAIL_ATTACHMENT_BYTES = 3 * 1024 * 1024;

/** Přílohy z /mail/send (rozesílka): jen PDF v base64, celkem do 3 MB. Neplatné → null. */
function parseMailAttachments(raw: unknown): OutgoingMail['attachments'] | null {
  if (raw == null) return undefined;
  if (!Array.isArray(raw) || raw.length > 3) return null;
  const out: NonNullable<OutgoingMail['attachments']> = [];
  let total = 0;
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null;
    const { filename, contentBase64, mimeType } = item as Record<string, unknown>;
    if (typeof filename !== 'string' || !/^[^\\/:*?"<>|\r\n]{1,120}\.pdf$/i.test(filename)) return null;
    if (mimeType !== 'application/pdf' || typeof contentBase64 !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(contentBase64)) return null;
    let bytes: Uint8Array;
    try {
      bytes = Uint8Array.from(atob(contentBase64), (c) => c.charCodeAt(0));
    } catch {
      return null;
    }
    total += bytes.byteLength;
    if (total > MAX_MAIL_ATTACHMENT_BYTES || String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') return null;
    out.push({ filename, data: bytes.buffer as ArrayBuffer, mimeType });
  }
  return out;
}

async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const admin = request.headers.get('X-Admin-Email');
  const parts = url.pathname.split('/').filter(Boolean);
  const method = request.method;

  if (method === 'POST' && parts.length === 3 && parts[0] === 'jobs' && parts[2] === 'quote') {
    const jobId = Number(parts[1]);
    if (!/^\d+$/.test(parts[1]) || !Number.isSafeInteger(jobId) || jobId <= 0) return json({ error: 'Neplatná zakázka.' }, 400);
    const quoteId = await createQuoteFromJob(env, jobId, admin);
    return quoteId === null ? json({ error: 'Zakázka neexistuje.' }, 404) : json({ ok: true, quoteId });
  }

  if (method === 'GET' && url.pathname === '/status') {
    const last = await getState(env, 'inbox_last');
    return json({
      environment: env.ENVIRONMENT,
      mailbox: env.MAILBOX_USER || null,
      mailboxConfigured: mailboxConfigured(env),
      inboxEnabled: flag(env.INBOX_ENABLED),
      sendEnabled: flag(env.SEND_ENABLED),
      archiveFolder: env.INBOX_ARCHIVE_FOLDER,
      models: {
        triage: env.AI_TRIAGE_MODEL,
        attachment: env.AI_ATTACHMENT_MODEL,
        extract: env.AI_EXTRACT_MODEL,
        text: env.AI_TEXT_MODEL,
        fallback: env.AI_FALLBACK_MODEL,
      },
      // Jen jestli klíč je – hodnota secretu nikdy neopustí worker.
      aiKeyConfigured: Boolean(env.OPENCODE_API_KEY || env.ANTHROPIC_API_KEY || env.OPENROUTER_API_KEY),
      lastPoll: last ? JSON.parse(last) : null,
    });
  }

  if (method === 'POST' && url.pathname === '/inbox/poll') {
    return json({ ok: true, result: await pollInbox(env, { manual: true }) });
  }

  // POST /mail/send { to, subject, html, replyTo?, saveToSent?, webForm?, inReplyTo?, references?, attachments?, listUnsubscribe? } – e-maily z webu přes SMTP schránky.
  if (method === 'POST' && url.pathname === '/mail/send') {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const isEmail = (v: unknown): v is string => typeof v === 'string' && v.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v);
    const { to, subject, html, replyTo, inReplyTo, references } = body;
    if (!isEmail(to)) return json({ error: 'Neplatný příjemce.' }, 400);
    if (typeof subject !== 'string' || !subject.trim() || subject.length > 300) return json({ error: 'Neplatný předmět.' }, 400);
    if (typeof html !== 'string' || !html.trim() || html.length > 200_000) return json({ error: 'Chybí text e-mailu.' }, 400);
    if (replyTo != null && replyTo !== '' && !isEmail(replyTo)) return json({ error: 'Neplatná adresa pro odpověď.' }, 400);
    if (inReplyTo != null && !(typeof inReplyTo === 'string' && /^<[^<>\s]{3,250}>$/.test(inReplyTo))) return json({ error: 'Neplatné In-Reply-To.' }, 400);
    if (references != null && !(typeof references === 'string' && references.length <= 8000 && /^<[^<>\s]{3,250}>( <[^<>\s]{3,250}>)*$/.test(references))) return json({ error: 'Neplatné References.' }, 400);
    if (body.audit !== undefined && !isEmailAudit(body.audit)) return json({ error: 'Neplatné údaje pro audit e-mailu.' }, 400);
    const listUnsubscribe = body.listUnsubscribe;
    if (listUnsubscribe != null && !(typeof listUnsubscribe === 'string' && listUnsubscribe.length <= 600 && /^https:\/\/[^\s<>]+$/.test(listUnsubscribe))) {
      return json({ error: 'Neplatný odkaz na odhlášení.' }, 400);
    }
    const attachments = parseMailAttachments(body.attachments);
    if (attachments === null) return json({ error: 'Neplatná příloha (jen PDF do 3 MB).' }, 400);
    const result = await sendTransactional(env, {
      to,
      subject: subject.replace(/[\r\n]+/g, ' ').trim(),
      html,
      replyTo: (replyTo as string | null | undefined) || null,
      saveToSent: body.saveToSent !== false,
      webForm: body.webForm === true,
      inReplyTo: (inReplyTo as string | null | undefined) ?? null,
      references: (references as string | null | undefined) ?? null,
      attachments,
      listUnsubscribe: (listUnsubscribe as string | null | undefined) ?? null,
    }, body.audit);
    return json({ ok: true, ...result });
  }

  // POST /ai/salutation { name } – oslovení v 5. pádě pro poděkování (nic neukládá).
  if (method === 'POST' && url.pathname === '/ai/salutation') {
    const { name } = (await request.json().catch(() => ({}))) as { name?: unknown };
    if (typeof name !== 'string') return json({ error: 'Chybí jméno.' }, 400);
    return json({ ok: true, salutation: await suggestSalutation(env, name) });
  }

  // POST /feedback { scores } – zpětná vazba z adminu (opravy údajů od AI) jako skóre do Langfuse.
  if (method === 'POST' && url.pathname === '/feedback') {
    const body = (await request.json().catch(() => ({}))) as { scores?: unknown };
    const scores = parseScores(body.scores);
    return json({ ok: true, received: scores.length, sent: await sendScores(env, scores) });
  }

  // POST /eval/dataset-item { fileId } – příloha do testovací sady (Langfuse dataset).
  if (method === 'POST' && url.pathname === '/eval/dataset-item') {
    const { fileId } = (await request.json().catch(() => ({}))) as { fileId?: unknown };
    if (!Number.isInteger(fileId)) return json({ error: 'Neplatný soubor.' }, 400);
    return json({ ok: true, ...(await addDatasetItem(env, fileId as number)) });
  }

  // POST /eval/run { name?, model? } – experiment nad testovací sadou (úlohy do fronty).
  if (method === 'POST' && url.pathname === '/eval/run') {
    const body = (await request.json().catch(() => ({}))) as { name?: unknown; model?: unknown };
    const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 200) : null);
    return json({ ok: true, ...(await startExperiment(env, { name: str(body.name), model: str(body.model) })) });
  }

  // POST /inbox/:id/retry – smaže záznam o chybném zpracování, příští běh zprávu zpracuje znovu.
  if (method === 'POST' && parts[0] === 'inbox' && parts[2] === 'retry') {
    await env.DB.prepare(`DELETE FROM inbox_messages WHERE id = ? AND status = 'chyba'`).bind(Number(parts[1])).run();
    return json({ ok: true });
  }

  // GET /files?key=… – stažení PDF / přílohy z R2 (jen klíče nabídek a příloh).
  if (method === 'GET' && url.pathname === '/files') {
    const key = url.searchParams.get('key') ?? '';
    if (!/^(nabidky|prilohy)\//.test(key) || key.includes('..')) return json({ error: 'Neplatný klíč.' }, 400);
    const object = await env.BUCKET.get(key);
    if (!object) return json({ error: 'Soubor neexistuje.' }, 404);
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('Cache-Control', 'private, no-store');
    return new Response(object.body, { headers });
  }

  // POST /files/delete { keys } – úklid R2 po smazání nabídky.
  if (method === 'POST' && url.pathname === '/files/delete') {
    const { keys } = (await request.json().catch(() => ({ keys: [] }))) as { keys?: unknown };
    const valid = (Array.isArray(keys) ? keys : []).filter((k): k is string => typeof k === 'string' && /^(nabidky|prilohy)\//.test(k));
    if (valid.length) await env.BUCKET.delete(valid);
    return json({ ok: true, deleted: valid.length });
  }

  // GET /files/:id/preview – náhled přílohy k rychlé kontrole v adminu.
  // Obrázek se vrátí rovnou, u PDF se vykreslí první stránka a uloží do R2,
  // takže druhé otevření už je okamžité.
  if (method === 'GET' && parts[0] === 'files' && parts[2] === 'preview') {
    const file = await getFile(env, Number(parts[1]));
    if (!file) return json({ error: 'Soubor neexistuje.' }, 404);

    if (file.content_type.startsWith('image/')) {
      const object = await env.BUCKET.get(file.r2_key);
      if (!object) return json({ error: 'Soubor v úložišti chybí.' }, 404);
      return new Response(object.body, { headers: { 'Content-Type': file.content_type } });
    }
    if (file.content_type !== 'application/pdf' || isSpreadsheet(file)) return json({ error: 'Náhled není k dispozici.' }, 415);

    const previewKey = `${file.r2_key}.nahled.jpg`;
    const cached = await env.BUCKET.get(previewKey);
    if (cached) return new Response(cached.body, { headers: { 'Content-Type': 'image/jpeg' } });

    const source = await env.BUCKET.get(file.r2_key);
    if (!source) return json({ error: 'Soubor v úložišti chybí.' }, 404);
    const [firstPage] = await pdfToImages(env, await source.arrayBuffer(), 1);
    if (!firstPage) throw new UserError('Náhled PDF se nepodařilo vykreslit.');
    await env.BUCKET.put(previewKey, firstPage.data, { httpMetadata: { contentType: 'image/jpeg' } });
    return new Response(firstPage.data, { headers: { 'Content-Type': 'image/jpeg' } });
  }

  // POST /files/:id/analyze { hint?, force? } – zařadí zpracování přílohy do fronty a hned se vrátí.
  // Ruční „Přečíst“ je force (čte i to, co AI označila za nerelevantní).
  if (method === 'POST' && parts[0] === 'files' && parts[2] === 'analyze') {
    const file = await getFile(env, Number(parts[1]));
    if (!file) return json({ error: 'Soubor neexistuje.' }, 404);
    const body = (await request.json().catch(() => ({}))) as { hint?: string; force?: boolean };
    await queueAttachment(env, file.id, body.hint?.slice(0, 500) || null, body.force !== false);
    return json({ ok: true, pending: true }, 202);
  }

  if (parts[0] !== 'quotes' || !parts[1]) return json({ error: 'Nenalezeno.' }, 404);
  const quoteId = Number(parts[1]);
  if (!Number.isInteger(quoteId)) return json({ error: 'Neplatné id.' }, 400);
  const trace = currentTrace();
  if (trace) setTraceSession(trace, `nabidka-${quoteId}`);
  const action = parts[2];

  if (method === 'POST' && action === 'generate') {
    const body = (await request.json().catch(() => ({}))) as { force?: boolean };
    return json({ ok: true, ...(await generateQuote(env, quoteId, { createdBy: admin, force: body.force === true })) });
  }

  if (method === 'POST' && action === 'email-text') {
    const quote = await getQuote(env, quoteId);
    if (!quote) return json({ error: 'Nabídka neexistuje.' }, 404);
    const text = await draftEmailText(env, quote, await getItems(env, quoteId));
    await updateQuote(env, quoteId, text);
    return json({ ok: true, ...text });
  }

  // POST /quotes/:id/followup-draft { kind } – koncept připomínky klientovi (neukládá se).
  if (method === 'POST' && action === 'followup-draft') {
    const quote = await getQuote(env, quoteId);
    if (!quote) return json({ error: 'Nabídka neexistuje.' }, 404);
    const { kind } = (await request.json().catch(() => ({}))) as { kind?: unknown };
    if (!isSendableKind(kind)) throw new UserError('Neplatný druh připomínky.');
    return json({ ok: true, ...(await draftFollowUp(env, quote, kind)) });
  }

  // POST /quotes/:id/followup-send { kind, subject, body, mode: send|draft } – potvrzená připomínka.
  if (method === 'POST' && action === 'followup-send') {
    const quote = await getQuote(env, quoteId);
    if (!quote) return json({ error: 'Nabídka neexistuje.' }, 404);
    const body = (await request.json().catch(() => ({}))) as { kind?: unknown; subject?: unknown; body?: unknown; mode?: unknown };
    if (!isSendableKind(body.kind)) throw new UserError('Neplatný druh připomínky.');
    const result = await sendFollowUp(
      env,
      quote,
      { kind: body.kind, subject: String(body.subject ?? ''), body: String(body.body ?? ''), mode: body.mode === 'draft' ? 'draft' : 'send' },
      admin,
    );
    return json({ ok: true, ...result });
  }

  // POST /quotes/:id/rewrite-intro { text } – návrh přeformulovaného úvodního odstavce (neukládá se).
  if (method === 'POST' && action === 'rewrite-intro') {
    const quote = await getQuote(env, quoteId);
    if (!quote) return json({ error: 'Nabídka neexistuje.' }, 404);
    const { text } = (await request.json().catch(() => ({}))) as { text?: unknown };
    const draft = typeof text === 'string' ? text.trim().slice(0, 3000) : '';
    if (!draft) throw new UserError('Napište do pole alespoň pár slov, AI je přeformuluje.');
    return json({ ok: true, text: await rewriteIntro(env, quote, await getItems(env, quoteId), draft) });
  }

  // POST /quotes/:id/plans – multipart `files` (+ volitelně `hint`): uloží do R2 a zařadí ke čtení.
  if (method === 'POST' && action === 'plans') {
    const quote = await getQuote(env, quoteId);
    if (!quote) return json({ error: 'Nabídka neexistuje.' }, 404);
    const form = await request.formData();
    const hint = String(form.get('hint') ?? '').slice(0, 500) || null;
    const uploads = form.getAll('files').filter((f): f is File => typeof f !== 'string');
    if (uploads.length === 0) return json({ error: 'Nevybrali jste žádný soubor.' }, 400);
    const saved: Pick<QuoteFile, 'id' | 'filename' | 'analysis'>[] = [];
    for (const upload of uploads.slice(0, 5)) {
      const type = uploadType(upload);
      if (!type) throw new UserError(`${upload.name}: podporované jsou JPG, PNG, WEBP, PDF a výkazy XLSX/XLS/CSV.`);
      if (upload.size > MAX_UPLOAD_BYTES) throw new UserError(`${upload.name}: soubor je větší než 10 MB.`);
      const data = await upload.arrayBuffer();
      const filename = upload.name.replace(/[/\\]/g, '_').slice(0, 120);
      const key = `prilohy/${quoteId}/${crypto.randomUUID()}-${filename}`;
      await env.BUCKET.put(key, data, { httpMetadata: { contentType: type } });
      const res = await env.DB.prepare(
        `INSERT INTO quote_files (quote_id, r2_key, filename, content_type, size, kind, analysis, created_at) VALUES (?, ?, ?, ?, ?, 'plan', NULL, ?)`,
      )
        .bind(quoteId, key, filename, type, data.byteLength, nowIso())
        .run();
      const fileId = Number(res.meta.last_row_id);
      // I ručně nahraný soubor se nejdřív ohodnotí – silný model čte jen relevantní
      // (nerelevantní jde v adminu přečíst tlačítkem „Přečíst“).
      await queueAttachment(env, fileId, hint, false);
      saved.push({ id: fileId, filename, analysis: null });
    }
    return json({ ok: true, files: saved });
  }

  // POST /quotes/:id/draft | /send – koncept do schránky / přímé odeslání.
  // Příloha = zvolená verze (email_version), jinak poslední; k ní vyplněný výkaz.
  if (method === 'POST' && (action === 'draft' || action === 'send')) {
    const quote = await getQuote(env, quoteId);
    if (!quote) return json({ error: 'Nabídka neexistuje.' }, 404);
    if (!quote.client_email) throw new UserError('Nabídka nemá e-mail klienta.');
    if (!quote.number) throw new UserError('Nejdřív vygenerujte PDF.');
    if (!quote.email_subject || !quote.email_body) throw new UserError('Chybí předmět nebo text e-mailu.');
    const version = await emailVersion(env, quote);
    const pdfKey = version?.pdf_key ?? quote.pdf_key;
    if (!pdfKey) throw new UserError('Nejdřív vygenerujte PDF.');
    const pdf = await env.BUCKET.get(pdfKey);
    if (!pdf) throw new UserError('PDF v úložišti chybí – vygenerujte ho znovu.');

    const attachments: NonNullable<OutgoingMail['attachments']> = [
      { filename: versionFilename(quote.number, version?.version ?? 1), data: await pdf.arrayBuffer(), mimeType: 'application/pdf' },
    ];
    // Vyplněné výkazy jen ty, u jejichž zdroje je zaškrtnuté „přiložit k e-mailu“.
    const quoteFiles = version
      ? (await env.DB.prepare('SELECT id, include_in_email, analysis FROM quote_files WHERE quote_id = ?').bind(quoteId).all<Pick<QuoteFile, 'id' | 'include_in_email' | 'analysis'>>()).results
      : [];
    for (const file of version ? attachedVykazFiles(version, quoteFiles) : []) {
      const vykaz = await env.BUCKET.get(file.key);
      if (vykaz) {
        attachments.push({
          filename: vykazFilename(quote.number, version!.version, file.technology),
          data: await vykaz.arrayBuffer(),
          mimeType: SPREADSHEET_TYPES.xlsx,
        });
      }
    }

    let inReplyTo: string | null = null;
    if (quote.inbox_message_id) {
      const src = await env.DB.prepare('SELECT message_id FROM inbox_messages WHERE id = ?').bind(quote.inbox_message_id).first<{ message_id: string }>();
      inReplyTo = src?.message_id ?? null;
    }
    const mail: OutgoingMail = { to: quote.client_email, subject: quote.email_subject, text: quote.email_body, inReplyTo, attachments };
    const label = version ? ` (verze ${version.version})` : '';
    const log = { quoteId, direction: 'out' as const, subject: `${quote.email_subject}${label}`, counterpart: quote.client_email, createdBy: admin };
    try {
      if (action === 'draft') {
        const { messageId, folder } = await saveDraft(env, mail);
        await logQuoteMessage(env, { ...log, kind: 'draft', messageId, status: 'ok' });
        await recordOutbound(env, quoteId, mail, log.subject, messageId, 'koncept', admin);
        return json({ ok: true, folder, version: version?.version ?? null, attachments: attachments.map((a) => a.filename) });
      }
      const { messageId } = await sendMail(env, mail, {
        kind: 'nabidka', sentBy: admin ?? 'system', customerId: quote.customer_id, jobId: quote.job_id,
      });
      await logQuoteMessage(env, { ...log, kind: 'sent', messageId, status: 'ok' });
      await recordOutbound(env, quoteId, mail, log.subject, messageId, 'nabidka', admin);
      await updateQuote(env, quoteId, { status: 'odeslano' });
      if (version) await env.DB.prepare('UPDATE quote_versions SET sent_at = ? WHERE id = ?').bind(nowIso(), version.id).run();
      if (version && quote.job_id) await clearRevisionStep(env, quote.job_id, version.version);
      return json({ ok: true, version: version?.version ?? null });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await logQuoteMessage(env, { ...log, kind: action === 'draft' ? 'draft' : 'sent', messageId: null, status: 'error', error: message });
      throw new UserError(message);
    }
  }

  return json({ error: 'Nenalezeno.' }, 404);
}

/** Odeslaná nabídka / koncept i do modelu zakázky (best-effort, crm/zapis-zakazek). */
async function recordOutbound(
  env: Env,
  quoteId: number,
  mail: OutgoingMail,
  subject: string,
  messageId: string | null,
  kind: 'nabidka' | 'koncept',
  admin: string | null,
): Promise<void> {
  await bestEffort(`odchozí ${kind}`, async () => {
    const jobId = await ensureQuoteJob(env.DB, quoteId, admin);
    await recordMessage(env.DB, {
      jobId,
      direction: 'out',
      kind,
      messageId,
      inReplyTo: mail.inReplyTo ?? null,
      toEmail: mail.to,
      subject,
      bodyText: mail.text ?? null,
      createdBy: admin,
    });
    if (kind === 'nabidka') await markQuoteSent(env.DB, quoteId, jobId, admin);
  });
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    try {
      return await withTrace(env, { name: routeName(request), tags: ['admin'] }, () => handle(request, env));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!(err instanceof UserError)) console.error('quotes-worker:', err);
      return json({ error: message }, err instanceof UserError ? 400 : 500);
    } finally {
      ctx.waitUntil(flushLangfuse(env));
    }
  },

  // Consumer fronty: hodnocení a čtení příloh, automatické PDF (limit 15 min na dávku).
  async queue(batch, env): Promise<void> {
    for (const message of batch.messages) {
      try {
        const job = message.body;
        if (job?.type === 'attachment' || job?.type === 'plan') {
          await withTrace(env, { name: 'priloha', tags: ['fronta'], metadata: { fileId: job.fileId, force: Boolean(job.force) } }, () => runAttachmentJob(env, job));
        } else if (job?.type === 'eval') {
          await runEvalJob(env, job);
        } else if (job?.type === 'autogen') {
          await withTrace(env, { name: 'autogen', tags: ['fronta'], sessionId: `nabidka-${job.quoteId}` }, () => maybeAutoGenerate(env, job.quoteId));
        }
        message.ack();
      } catch (err) {
        console.error('Úloha z fronty selhala:', err);
        message.retry();
      }
    }
    await flushLangfuse(env);
  },

  async scheduled(_event, env, ctx): Promise<void> {
    ctx.waitUntil(
      pollInbox(env, { manual: false })
        .then(
          (r) => console.log('Čtení schránky:', JSON.stringify(r)),
          (err) => console.error('Čtení schránky selhalo:', err),
        )
        .then(() => autoSendReviews(env))
        .then(
          (r) => r && console.log('Poděkování:', JSON.stringify(r)),
          (err) => console.error('Automatická poděkování selhala:', err),
        )
        .finally(() => flushLangfuse(env)),
    );
  },
} satisfies ExportedHandler<Env, Job>;
