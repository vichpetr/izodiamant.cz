// Rozesílka z /sprava/zakaznici (PF, přání): jeden text a příloha, každý příjemce zvlášť
// s vlastním oslovením a odkazem na odhlášení. Odesílá se po jednom (klient volá akci pro
// každého příjemce), stav je v mail_campaign_recipients, takže opakované kliknutí nepošle
// nic dvakrát. Relativní importy, žádné `@/` aliasy.

import { COMPANY, QUOTE_AUTHOR } from './model';
import { normalizeEmail } from './contact';
import { DEFAULT_SALUTATION, normalizeSalutation } from './reviews';
import { isOptedOut, optOutOneClickUrl, optOutPageUrl, optOutToken, type OptOutDb } from './optout';
import type { EmailAudit } from './emailAudit';
import type { Segment } from './customers';

/** Příloha nejvýš 3 MB (v base64 ~4 MB) – projde akcí i workerem. */
export const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024;
export const MAX_RECIPIENTS = 300;
/** Rozpracované odeslání po pádu: po této době smí příjemce zkusit znovu. */
const STALE_SENDING_MS = 10 * 60_000;

export interface CampaignPreset {
  name: string;
  subject: string;
  body: string;
}

/** Předvyplněné texty podle skupiny (oslovení a podpis se doplní samy). V lednu novoroční, jinak vánoční. */
export function greetingPresets(now = new Date()): Record<Segment, CampaignPreset> {
  const [year, month] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit' })
    .format(now).split('-').map(Number);
  return month === 1 ? newYearPresets(year) : christmasPresets(year + 1);
}

function newYearPresets(year: number): Record<Segment, CampaignPreset> {
  const wish = `přeji Vám i Vašim blízkým do nového roku ${year} hodně zdraví, štěstí a pohody v domě, ve kterém se dobře žije.`;
  const closing = 'Kdybyste v novém roce cokoli potřebovali nebo chtěli poradit, stačí odpovědět na tento e-mail nebo zavolat. Malé přání posílám v příloze.';
  return {
    A: {
      name: `PF ${year} – zákazníci`,
      subject: `Vše dobré do roku ${year} a poděkování za spolupráci`,
      body: [wish, `Zároveň Vám děkuji za spolupráci a důvěru v roce ${year - 1}. Velmi si jich vážím.`, closing].join('\n\n'),
    },
    B: {
      name: `PF ${year} – kontakty z roku ${year - 1}`,
      subject: `Vše dobré do roku ${year} od IZODIAMANT`,
      body: [wish, `Zároveň Vám děkuji, že jste se v roce ${year - 1} obrátili na IZODIAMANT.`, closing].join('\n\n'),
    },
  };
}

function christmasPresets(year: number): Record<Segment, CampaignPreset> {
  return {
    A: {
      name: `PF ${year} – zákazníci`,
      subject: 'Děkujeme za letošní spolupráci a přejeme krásné Vánoce',
      body: [
        'blíží se konec roku, a tak bych Vám rád poděkoval, že jste nám letos svěřili svou stavbu. Vážím si Vaší důvěry a věřím, že jste s naší prací spokojeni.',
        `Přeji Vám i Vašim blízkým klidné Vánoce, hodně zdraví a úspěšný rok ${year}. Malé přání posílám v příloze.`,
        'Kdybyste cokoli potřebovali nebo chtěli poradit, stačí odpovědět na tento e-mail nebo zavolat.',
      ].join('\n\n'),
    },
    B: {
      name: `PF ${year} – letošní kontakty`,
      subject: 'Krásné Vánoce od IZODIAMANT',
      body: [
        'děkuji, že jste se letos obrátili na IZODIAMANT a že jsme pro Vás mohli připravit nabídku. Kdybyste k sanaci zdiva cokoli potřebovali, jsme tu pro Vás i v novém roce.',
        `Přeji Vám klidné Vánoce, hodně zdraví a pohody v roce ${year}. Malé přání posílám v příloze.`,
      ].join('\n\n'),
    },
  };
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function paragraphs(body: string): string[] {
  return body.replace(/\r\n/g, '\n').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

export const OPT_OUT_NOTE = `Tento e-mail je obchodní sdělení firmy IZODIAMANT (${QUOTE_AUTHOR.name}).`;

/** Hotový e-mail pro jednoho příjemce. */
export function campaignEmail(input: { salutation: string | null; body: string; optOutUrl: string | null }): { html: string; text: string } {
  const greeting = normalizeSalutation(input.salutation) ?? DEFAULT_SALUTATION;
  const parts = paragraphs(input.body);
  const p = (t: string, extra = '') =>
    `<p style="font-size:16px; line-height:1.6; margin:0 0 16px;${extra}">${escapeHtml(t).replace(/\n/g, '<br>')}</p>`;
  const signature = `S pozdravem\n${QUOTE_AUTHOR.name}\nIZODIAMANT · Vracíme zdraví vaší stavbě\n${COMPANY.phone} · izodiamant.cz`;
  const optOut = input.optOutUrl
    ? `${escapeHtml(OPT_OUT_NOTE)} Pokud si nepřejete dostávat další, <a href="${escapeHtml(input.optOutUrl)}" style="color:#8a9600;">odhlaste se zde</a>.`
    : escapeHtml(OPT_OUT_NOTE);

  const html = `
  <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; color: #1a1a1a; background:#ffffff; border-radius:20px; overflow:hidden;">
    <div style="background-color:#1a1a1a; padding:32px; text-align:center;">
      <h1 style="color:#c4d600; margin:0; font-size:24px; text-transform:uppercase; letter-spacing:2px; font-style:italic;">IZODIAMANT</h1>
      <p style="color:rgba(255,255,255,0.5); margin:6px 0 0; font-size:12px; text-transform:uppercase; letter-spacing:1px;">Vracíme zdraví vaší stavbě.</p>
    </div>
    <div style="padding:40px;">
      <div style="width:60px; height:6px; background-color:#c4d600; border-radius:3px; margin-bottom:24px;"></div>
      ${p(greeting)}
      ${parts.map((t) => p(t)).join('\n      ')}
      ${p(signature, ' margin-top:24px;')}
    </div>
    <div style="background-color:#f8f9fa; padding:20px 40px; border-top:1px solid #f0f1f2;">
      <p style="font-size:12px; line-height:1.5; color:#999; margin:0;">${optOut}</p>
    </div>
  </div>`;

  const text = [
    greeting,
    '',
    ...parts.flatMap((t) => [t, '']),
    signature,
    '',
    '--',
    input.optOutUrl ? `${OPT_OUT_NOTE} Odhlášení: ${input.optOutUrl}` : OPT_OUT_NOTE,
  ].join('\n');
  return { html, text };
}

// ─── Uložení a odeslání ─────────────────────────────────────────────────────

export interface CampaignRecipientInput {
  customerId: number | null;
  email: string;
  name: string | null;
  salutation: string | null;
}

export interface CampaignInput {
  name: string;
  subject: string;
  body: string;
  attachmentName: string | null;
  attachmentB64: string | null;
  recipients: CampaignRecipientInput[];
  createdBy: string | null;
}

interface RunResult {
  meta?: { changes?: number; last_row_id?: number };
}

export async function createCampaign(db: OptOutDb, input: CampaignInput, now = new Date()): Promise<number> {
  const at = now.toISOString();
  const res = (await db
    .prepare('INSERT INTO mail_campaigns (name, subject, body, attachment_name, attachment_b64, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(input.name, input.subject, input.body, input.attachmentName, input.attachmentB64, at, input.createdBy)
    .run()) as RunResult;
  const id = Number(res.meta?.last_row_id);
  if (!id) throw new Error('Rozesílku se nepodařilo uložit.');
  for (const r of input.recipients) {
    const norm = normalizeEmail(r.email);
    if (!norm) continue;
    await db
      .prepare(
        `INSERT INTO mail_campaign_recipients (campaign_id, email_norm, customer_id, email, name, salutation) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(campaign_id, email_norm) DO NOTHING`,
      )
      .bind(id, norm, r.customerId, r.email.trim(), r.name, normalizeSalutation(r.salutation))
      .run();
  }
  return id;
}

export interface CampaignRecipient {
  email_norm: string;
  customer_id: number | null;
  email: string;
  name: string | null;
  salutation: string | null;
  status: string;
  error: string | null;
  sent_at: string | null;
}

export async function campaignRecipients(db: OptOutDb, campaignId: number): Promise<CampaignRecipient[]> {
  const { results } = await db
    .prepare('SELECT email_norm, customer_id, email, name, salutation, status, error, sent_at FROM mail_campaign_recipients WHERE campaign_id = ? ORDER BY rowid')
    .bind(campaignId)
    .all<CampaignRecipient>();
  return results;
}

export interface CampaignMail {
  to: string;
  subject: string;
  html: string;
  attachment: { filename: string; contentBase64: string; mimeType: string } | null;
  listUnsubscribe: string | null;
  audit: EmailAudit;
}

export type CampaignMailer = (mail: CampaignMail) => Promise<{ messageId: string }>;

export type RecipientStatus = 'odeslano' | 'chyba' | 'odhlasen' | 'probiha';

/**
 * Pošle e-mail jednomu příjemci rozesílky. Příjemce se nejdřív „zabere“ (status
 * 'odesila'), takže dvě souběžná volání nepošlou e-mail dvakrát.
 */
export async function sendCampaignRecipient(
  db: OptOutDb,
  campaignId: number,
  emailNorm: string,
  mailer: CampaignMailer,
  opts: { secret: string | null | undefined; origin: string; actor: string; now?: Date },
): Promise<{ status: RecipientStatus; error?: string }> {
  const now = opts.now ?? new Date();
  const campaign = await db
    .prepare('SELECT id, subject, body, attachment_name, attachment_b64 FROM mail_campaigns WHERE id = ?')
    .bind(campaignId)
    .first<{ id: number; subject: string; body: string; attachment_name: string | null; attachment_b64: string | null }>();
  if (!campaign) throw new Error('Rozesílka nenalezena.');
  const recipient = await db
    .prepare('SELECT email_norm, customer_id, email, name, salutation, status, sent_at FROM mail_campaign_recipients WHERE campaign_id = ? AND email_norm = ?')
    .bind(campaignId, emailNorm)
    .first<CampaignRecipient>();
  if (!recipient) throw new Error('Příjemce v rozesílce není.');
  if (recipient.status === 'odeslano') return { status: 'odeslano' };

  if (await isOptedOut(db, recipient.email)) {
    await db.prepare(`UPDATE mail_campaign_recipients SET status = 'odhlasen', error = NULL WHERE campaign_id = ? AND email_norm = ? AND status <> 'odeslano'`).bind(campaignId, emailNorm).run();
    return { status: 'odhlasen' };
  }

  const token = await optOutToken(recipient.email, opts.secret);
  if (!token) throw new Error('Chybí tajný klíč pro odkaz na odhlášení (AUTH_SECRET).');

  const staleBefore = new Date(now.getTime() - STALE_SENDING_MS).toISOString();
  const claim = (await db
    .prepare(
      `UPDATE mail_campaign_recipients SET status = 'odesila', sent_at = ?, error = NULL
        WHERE campaign_id = ? AND email_norm = ? AND (status IN ('ceka', 'chyba', 'odhlasen') OR (status = 'odesila' AND coalesce(sent_at, '') < ?))`,
    )
    .bind(now.toISOString(), campaignId, emailNorm, staleBefore)
    .run()) as RunResult;
  if (!claim.meta?.changes) return { status: 'probiha' };

  const mail = campaignEmail({ salutation: recipient.salutation, body: campaign.body, optOutUrl: optOutPageUrl(token, opts.origin) });
  try {
    const { messageId } = await mailer({
      to: recipient.email,
      subject: campaign.subject,
      html: mail.html,
      attachment: campaign.attachment_b64 && campaign.attachment_name
        ? { filename: campaign.attachment_name, contentBase64: campaign.attachment_b64, mimeType: 'application/pdf' }
        : null,
      listUnsubscribe: optOutOneClickUrl(token, opts.origin),
      audit: { kind: 'rozesilka', sentBy: opts.actor, customerId: recipient.customer_id ?? null, jobId: null },
    });
    await db
      .prepare(`UPDATE mail_campaign_recipients SET status = 'odeslano', message_id = ?, sent_at = ?, error = NULL WHERE campaign_id = ? AND email_norm = ?`)
      .bind(messageId, new Date().toISOString(), campaignId, emailNorm)
      .run();
    // Oslovení upravené v rozesílce si kontakt pamatuje (jako u poděkování). Předvyplněné
    // obecné „Dobrý den,“ se k prázdnému kontaktu neukládá, jinak by se už nenavrhlo jméno.
    if (recipient.customer_id && recipient.salutation) {
      await db
        .prepare('UPDATE customers SET salutation = ? WHERE id = ? AND (salutation IS NOT NULL OR ? <> ?)')
        .bind(recipient.salutation, recipient.customer_id, recipient.salutation, DEFAULT_SALUTATION)
        .run();
    }
    return { status: 'odeslano' };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    await db
      .prepare(`UPDATE mail_campaign_recipients SET status = 'chyba', error = ? WHERE campaign_id = ? AND email_norm = ?`)
      .bind(error.slice(0, 500), campaignId, emailNorm)
      .run();
    return { status: 'chyba', error };
  }
}
