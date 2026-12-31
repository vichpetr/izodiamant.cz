// Realizace a prosba o hodnocení (crm/realizace-a-hodnoceni). Zakázka jde Přijato →
// Naplánováno (stage 'realizace' s termínem v dalším kroku) → Realizováno ('hotovo') →
// Hodnocení vyžádáno ('hodnoceni', viz pipeline.ts). Po realizaci se klientovi pošle poděkování s prosbou o hodnocení, po 6 dnech nanejvýš
// jedna připomínka. Sdílí web (panel „Dnes udělat“) i quotes-worker (automatické
// odesílání, když ho admin zapne) – relativní importy, žádné `@/` aliasy.

import type { FollowUpDb } from './followup';
import { createJob, logEvent, recordMessage, type JobsDb } from './jobs';
import { REALIZED_STAGES, jobStage, transitionStage } from './pipeline';
import { QUOTE_AUTHOR } from './model';
import { ensureReviewToken, reviewLink } from './reviewLink';
import type { EmailAudit } from './emailAudit';

export const REVIEW_REMINDER_DAYS = 6;
/** Poděkování + jedna připomínka. */
export const REVIEW_MAX_ATTEMPTS = 2;
/** Klíč v tabulce settings: '1' = poděkování odcházejí samy (cron quotes-workeru). */
export const REVIEWS_AUTO_KEY = 'reviews_auto';
/** Text dalšího kroku, kterým se zakázce plánuje realizace. */
export const REALIZATION_STEP = 'Realizace';

export type ReviewStatus = 'nevyzadano' | 'vyzadano' | 'kliknuto' | 'napsano' | 'odmitl' | 'reklamace';

export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  nevyzadano: 'nevyžádáno',
  vyzadano: 'vyžádáno',
  kliknuto: 'kliknuto',
  napsano: 'napsáno',
  odmitl: 'nechce hodnotit',
  reklamace: 'reklamace',
};

export const REVIEW_URLS = {
  google: 'https://g.page/r/CUCprMsY1UeiEBM/review',
  firmy: 'https://www.firmy.cz/detail/13505805-izodiamant-nove-hrady-mokra-lhota.html#hodnoceni',
  facebook: 'https://www.facebook.com/profile.php?id=100094338553106&sk=reviews',
};
export type ReviewUrls = typeof REVIEW_URLS;

const DAY = 86_400_000;
const nowIso = () => new Date().toISOString();

// ─── Přechody stavu zakázky ─────────────────────────────────────────────────

/** Klient nabídku přijal; s termínem je realizace rovnou naplánovaná. */
export async function acceptJob(db: JobsDb, jobId: number, plannedAt: string | null, actor: string | null, now = new Date()): Promise<void> {
  const at = now.toISOString();
  const stage = plannedAt ? 'realizace' : 'prijato';
  await transitionStage(db, jobId, stage, { actor, at, event: { plannedAt } });
  if (plannedAt) {
    await db.prepare('UPDATE jobs SET next_step = ?, next_step_at = ?, handled_at = ?, updated_at = ? WHERE id = ?').bind(REALIZATION_STEP, plannedAt, at, at, jobId).run();
  } else {
    // Zrušené plánování: termín realizace v dalším kroku by jinak dál visel v „Dnes udělat“.
    await db
      .prepare('UPDATE jobs SET next_step = NULL, next_step_at = NULL WHERE id = ? AND next_step = ?')
      .bind(jobId, REALIZATION_STEP)
      .run();
  }
  await acceptLatestQuote(db, jobId, at);
}

/**
 * Realizace proběhla: zakázka hotová, čeká na poděkování s prosbou o hodnocení.
 * U už realizované zakázky se jen opraví datum.
 */
export async function confirmRealization(db: JobsDb, jobId: number, date: string, actor: string | null, now = new Date()): Promise<void> {
  const at = now.toISOString();
  const from = await jobStage(db, jobId);
  if (!from || !(REALIZED_STAGES as readonly string[]).includes(from)) {
    await transitionStage(db, jobId, 'hotovo', { actor, at, event: { realizedAt: date } });
  }
  await db
    .prepare(
      `UPDATE jobs SET realized_at = ?, review_status = coalesce(review_status, 'nevyzadano'),
              next_step = CASE WHEN next_step = ? THEN NULL ELSE next_step END,
              next_step_at = CASE WHEN next_step = ? THEN NULL ELSE next_step_at END, updated_at = ? WHERE id = ?`,
    )
    .bind(date, REALIZATION_STEP, REALIZATION_STEP, at, jobId)
    .run();
  await acceptLatestQuote(db, jobId, at);
  // Přehled Zákazníci zatím čte datum realizace z kontaktu.
  await db
    .prepare('UPDATE customers SET realized_at = ? WHERE id = (SELECT customer_id FROM jobs WHERE id = ?)')
    .bind(date, jobId)
    .run();
}

/**
 * Zakázka, ke které patří realizace zadaná u kontaktu (seznam Zákazníci):
 * naplánovaná, přijatá, už realizovaná (s datem), jinak nejnovější otevřená. Když kontakt
 * žádnou nemá, založí se hotová ruční zakázka.
 */
export async function realizationJobFor(db: JobsDb, customerId: number, actor: string | null): Promise<number> {
  const row = await db
    .prepare(
      `SELECT id FROM jobs WHERE customer_id = ? AND stage NOT IN ('odmitnuto', 'dotaz')
          AND (stage NOT IN ('hotovo', 'hodnoceni', 'uzavreno') OR realized_at IS NOT NULL)
        ORDER BY CASE stage WHEN 'realizace' THEN 0 WHEN 'prijato' THEN 1 WHEN 'hotovo' THEN 2 WHEN 'hodnoceni' THEN 2 WHEN 'uzavreno' THEN 2 ELSE 3 END,
                 coalesce(realized_at, '') DESC, updated_at DESC, id DESC LIMIT 1`,
    )
    .bind(customerId)
    .first<{ id: number }>();
  return row?.id ?? createJob(db, { customerId, stage: 'hotovo', source: 'manual', createdBy: actor });
}

/** Nejnovější živá nabídka zakázky → Přijato (ostatní zůstanou, jak jsou). */
async function acceptLatestQuote(db: JobsDb, jobId: number, at: string): Promise<void> {
  await db
    .prepare(
      `UPDATE quotes SET status = 'prijato', updated_at = ? WHERE id = (
         SELECT id FROM quotes WHERE job_id = ? AND status NOT IN ('odmitnuto', 'prijato') ORDER BY updated_at DESC LIMIT 1)
       AND NOT EXISTS (SELECT 1 FROM quotes WHERE job_id = ? AND status = 'prijato')`,
    )
    .bind(at, jobId, jobId)
    .run();
}

export async function setReviewStatus(db: JobsDb, jobId: number, status: ReviewStatus, actor: string | null): Promise<void> {
  await db.prepare('UPDATE jobs SET review_status = ? WHERE id = ?').bind(status, jobId).run();
  await logEvent(db, jobId, 'review', { status }, actor);
}

// ─── Kdy poslat poděkování ──────────────────────────────────────────────────

export interface ReviewRequest {
  jobId: number;
  customerId: number;
  customerName: string;
  /** Uložené oslovení kontaktu (navržené AI nebo upravené ručně), jinak null. */
  salutation: string | null;
  email: string;
  title: string | null;
  realizedAt: string;
  /** 1 = poděkování, 2 = připomínka. */
  attempt: number;
  lastSentAt: string | null;
  quoteId: number | null;
}

export interface ReviewRow {
  jobId: number;
  customerId: number;
  customerName: string;
  salutation: string | null;
  email: string | null;
  title: string | null;
  realizedAt: string;
  reviewStatus: string | null;
  nextStepAt: string | null;
  quoteId: number | null;
  /** Odeslaná poděkování (model zakázky + starý audit log), čárkou oddělená. */
  sent: string | null;
  lastIn: string | null;
}

/** Rozhodnutí pro jednu zakázku (bez DB – kvůli testům). */
export function reviewRequestFor(row: ReviewRow, now: Date): ReviewRequest | null {
  if (!row.email) return null;
  if (row.reviewStatus && !['nevyzadano', 'vyzadano'].includes(row.reviewStatus)) return null;
  if (row.nextStepAt && row.nextStepAt > now.toISOString()) return null;
  // Realizace s datem v budoucnu (překlep) – poděkování až po ní.
  if (row.realizedAt.slice(0, 10) > now.toISOString().slice(0, 10)) return null;
  const sent = (row.sent ?? '').split(',').filter(Boolean).sort();
  if (sent.length >= REVIEW_MAX_ATTEMPTS) return null;
  const last = sent[sent.length - 1] ?? null;
  if (last) {
    // Klient po poděkování odpověděl (dotaz, reklamace) – připomínku neposílat, řeší člověk.
    if (row.lastIn && row.lastIn > last) return null;
    if (now.getTime() - Date.parse(last) < REVIEW_REMINDER_DAYS * DAY) return null;
  }
  return {
    jobId: row.jobId,
    customerId: row.customerId,
    customerName: row.customerName,
    salutation: row.salutation ?? null,
    email: row.email,
    title: row.title,
    realizedAt: row.realizedAt,
    attempt: sent.length + 1,
    lastSentAt: last,
    quoteId: row.quoteId,
  };
}

/** Hotové zakázky, kterým je dnes čas poděkovat / připomenout hodnocení. */
export async function dueReviewRequests(db: FollowUpDb, now = new Date()): Promise<ReviewRequest[]> {
  const { results } = await db
    .prepare(
      `SELECT j.id AS jobId, c.id AS customerId, c.name AS customerName, c.salutation, c.email, j.title, j.realized_at AS realizedAt,
              j.review_status AS reviewStatus, j.next_step_at AS nextStepAt,
              (SELECT max(id) FROM quotes WHERE job_id = j.id) AS quoteId,
              (SELECT group_concat(at) FROM (
                 SELECT created_at AS at FROM messages WHERE job_id = j.id AND kind = 'podekovani' AND direction = 'out' AND status = 'ok'
                 UNION SELECT sent_at FROM email_log WHERE customer_id = c.id AND status = 'sent' AND sent_at >= j.realized_at
                   AND (kind IS NULL OR kind = 'podekovani') AND (job_id IS NULL OR job_id = j.id)
                   AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.job_id = j.id AND m.kind = 'podekovani' AND m.message_id = email_log.resend_id))) AS sent,
              (SELECT max(created_at) FROM messages WHERE job_id = j.id AND direction = 'in' AND status = 'ok') AS lastIn
         FROM jobs j JOIN customers c ON c.id = j.customer_id
        WHERE j.stage IN ('hotovo', 'hodnoceni') AND j.realized_at IS NOT NULL AND c.merged_into_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM email_optouts o WHERE o.email_norm = lower(trim(c.email)) AND o.removed_at IS NULL)
          -- Jeden kontakt = jedno poděkování: rozhoduje jeho poslední realizovaná zakázka.
          AND NOT EXISTS (SELECT 1 FROM jobs j2 WHERE j2.customer_id = j.customer_id AND j2.stage IN ('hotovo', 'hodnoceni', 'uzavreno') AND j2.realized_at IS NOT NULL
                           AND (j2.realized_at > j.realized_at OR (j2.realized_at = j.realized_at AND j2.id > j.id)))`,
    )
    .bind()
    .all<ReviewRow>();
  return results
    .map((r) => reviewRequestFor(r, now))
    .filter((r): r is ReviewRequest => r !== null)
    .sort((a, b) => a.realizedAt.localeCompare(b.realizedAt));
}

/** Uloží oslovení ke kontaktu (příště se už AI neptá). */
export async function saveSalutation(db: JobsDb, customerId: number, salutation: string): Promise<void> {
  const value = normalizeSalutation(salutation);
  if (value) await db.prepare('UPDATE customers SET salutation = ? WHERE id = ?').bind(value, customerId).run();
}

/** Message-ID poslední naší zprávy k zakázce – poděkování jde jako odpověď v tom vlákně. */
export async function reviewThreadAnchor(db: JobsDb, jobId: number): Promise<string | null> {
  const row = await db
    .prepare(
      `SELECT message_id FROM messages WHERE job_id = ? AND message_id IS NOT NULL AND status = 'ok'
        ORDER BY CASE WHEN direction = 'out' THEN 0 ELSE 1 END, created_at DESC LIMIT 1`,
    )
    .bind(jobId)
    .first<{ message_id: string }>();
  return row?.message_id ?? null;
}

/** Zápis odeslaného poděkování: zpráva v zakázce, starý audit log a stav hodnocení. */
export async function recordReviewRequest(
  db: JobsDb,
  input: { jobId: number; customerId: number; to: string; subject: string; text: string; messageId: string | null; inReplyTo: string | null; attempt: number; actor: string | null; at?: string },
): Promise<void> {
  const at = input.at ?? nowIso();
  await recordMessage(db, {
    jobId: input.jobId,
    direction: 'out',
    kind: 'podekovani',
    messageId: input.messageId,
    inReplyTo: input.inReplyTo,
    toEmail: input.to,
    subject: input.subject,
    bodyText: input.text,
    createdBy: input.actor,
    at,
  });
  await db.prepare(`UPDATE jobs SET review_status = 'vyzadano' WHERE id = ? AND coalesce(review_status, 'nevyzadano') IN ('nevyzadano', 'vyzadano')`).bind(input.jobId).run();
  await logEvent(db, input.jobId, 'review', { status: 'vyzadano', attempt: input.attempt }, input.actor, at);
  await transitionStage(db, input.jobId, 'hodnoceni', { actor: input.actor, at, onlyFrom: ['hotovo'] });
}

// ─── Text e-mailu ───────────────────────────────────────────────────────────

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Loga leží na webu (public/images/email) – e-mailoví klienti obrázky v datech ani SVG neukážou. */
export const EMAIL_ASSETS = 'https://izodiamant.cz/images/email';

export const REVIEW_SITES: { key: keyof ReviewUrls; label: string; logo: string }[] = [
  { key: 'google', label: 'Google', logo: 'google.png' },
  { key: 'firmy', label: 'Mapy.com', logo: 'mapy.png' },
  { key: 'facebook', label: 'Facebook', logo: 'facebook.png' },
];

/** Odkaz bez https:// a www., aby se vešel pod logo. */
export function shortUrl(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, '');
}

/** Zkrácený text odkazu do karty (celý odkaz je v href – podržením / pravým tlačítkem jde zkopírovat). */
function linkLabel(url: string): string {
  const s = shortUrl(url);
  return s.length > 22 ? `${s.slice(0, 20)}…` : s;
}

/**
 * Karta jednoho portálu: logo, tlačítko Hodnotit a pod ním odkaz s ikonkou. E-mail neumí
 * skript, takže skutečné tlačítko „kopírovat“ v něm být nemůže – odkaz jde otevřít pro
 * kontrolu nebo zkopírovat podržením (mobil) či pravým tlačítkem (počítač).
 */
function reviewCard(site: (typeof REVIEW_SITES)[number], url: string): string {
  const href = escapeHtml(url);
  return `<div style="display:inline-block; vertical-align:top; width:150px; margin:4px; padding:14px 6px 12px; border:1px solid #ececec; border-radius:16px; text-align:center; font-size:14px;">
          <a href="${href}" target="_blank" style="text-decoration:none;"><img src="${EMAIL_ASSETS}/${site.logo}" width="136" height="48" alt="${site.label}" style="display:block; margin:0 auto 10px; border:0; width:136px; height:48px;"></a>
          <a href="${href}" target="_blank" style="display:inline-block; background-color:#1a1a1a; color:#c4d600; text-decoration:none; font-weight:bold; text-transform:uppercase; letter-spacing:1px; font-size:13px; padding:10px 22px; border-radius:10px;">Hodnotit</a>
          <p style="margin:10px 0 0; font-size:11px; line-height:1.4; white-space:nowrap;">
            <a href="${href}" target="_blank" title="${href}" style="color:#888; text-decoration:none;"><img src="${EMAIL_ASSETS}/odkaz.png" width="12" height="12" alt="" style="vertical-align:middle; border:0; margin-right:4px;">${escapeHtml(linkLabel(url))}</a>
          </p>
        </div>`;
}

export const DEFAULT_SALUTATION = 'Dobrý den,';

/**
 * Oslovení na první řádek e-mailu („Dobrý den, pane Nováku,“). Jen jeden řádek, začíná
 * „Dobrý den“ a končí čárkou – cokoli jiného (výstup AI, ruční překlep) → null.
 */
export function normalizeSalutation(raw: string | null | undefined): string | null {
  let s = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!s || s.length > 80 || /[<>{}]/.test(s)) return null;
  if (!s.endsWith(',')) s = `${s.replace(/[.!]$/, '')},`;
  return /^Dobrý den(,| ,)/.test(s) ? s : null;
}

export function reviewSubject(attempt = 1): string {
  return attempt > 1 ? 'Ještě jednou díky – najdete chvilku na hodnocení?' : 'Děkujeme za důvěru – budeme rádi za vaše hodnocení';
}

export function reviewEmail(salutation: string | null, attempt = 1, urls: ReviewUrls = REVIEW_URLS, token?: string | null, origin?: string): { subject: string; html: string; text: string } {
  const url = token ? reviewLink(token, origin) : null;
  const greeting = normalizeSalutation(salutation) ?? DEFAULT_SALUTATION;
  const intro =
    attempt > 1
      ? [
          'před pár dny jsme Vám děkovali za zakázku a prosili o krátké hodnocení. Pokud jste se k němu ještě nedostali, budeme moc rádi – zabere to jen chvilku a pomůže to dalším lidem, kteří řeší vlhké zdivo.',
        ]
      : [
          'děkujeme, že jste svěřili sanaci svého zdiva právě nám. Vážíme si Vaší důvěry a věříme, že Vám Vaše stavba bude ještě dlouho dělat radost – suchá a zdravá.',
          'Pokud jste byli s naší prací spokojeni, budeme moc rádi za krátké hodnocení. Pomůže to nám i dalším lidem, kteří řeší vlhké zdivo a hledají, komu můžou věřit.',
        ];
  const help =
    'Kdybyste cokoli potřebovali – poradit s dalším postupem nebo řešit reklamaci – stačí odpovědět na tento e-mail nebo zavolat na +420 737 017 012.';
  const p = (t: string, extra = '') => `<p style="font-size:16px; line-height:1.6; margin:0 0 16px;${extra}">${escapeHtml(t)}</p>`;

  const html = `
  <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; color: #1a1a1a; background:#ffffff; border-radius:20px; overflow:hidden;">
    <div style="background-color:#1a1a1a; padding:32px; text-align:center;">
      <h1 style="color:#c4d600; margin:0; font-size:24px; text-transform:uppercase; letter-spacing:2px; font-style:italic;">IZODIAMANT</h1>
      <p style="color:rgba(255,255,255,0.5); margin:6px 0 0; font-size:12px; text-transform:uppercase; letter-spacing:1px;">Vracíme zdraví vaší stavbě.</p>
    </div>
    <div style="padding:40px;">
      <div style="width:60px; height:6px; background-color:#c4d600; border-radius:3px; margin-bottom:24px;"></div>
      ${p(greeting)}
      ${intro.map((t) => p(t)).join('\n      ')}
      <div style="text-align:center; margin:8px 0 28px; font-size:0;">
        ${url
          ? `<a href="${escapeHtml(url)}" target="_blank" style="display:inline-block; background-color:#1a1a1a; color:#c4d600; text-decoration:none; font-weight:bold; font-size:16px; padding:14px 24px; border-radius:10px;">Ohodnotit naši práci</a>`
          : REVIEW_SITES.map((site) => reviewCard(site, urls[site.key])).join('\n        ')}
      </div>
      <div style="background-color:#f8f9fa; border-radius:15px; padding:20px 24px;">
        <p style="font-size:14px; line-height:1.6; color:#555; margin:0;">${escapeHtml(help)}</p>
      </div>
      ${p(`S pozdravem\n${QUOTE_AUTHOR.name}, ${QUOTE_AUTHOR.company}`, ' margin-top:24px; white-space:pre-line;')}
    </div>
    <div style="background-color:#f8f9fa; padding:24px 40px; text-align:center; border-top:1px solid #f0f1f2;">
      <p style="font-size:12px; color:#999; margin:0;">
        &copy; ${new Date().getFullYear()} IZODIAMANT &nbsp;·&nbsp;
        <a href="https://izodiamant.cz" style="color:#8a9600; text-decoration:none;">www.izodiamant.cz</a>
      </p>
    </div>
  </div>`;

  const text = [
    greeting,
    '',
    ...intro.flatMap((t) => [t, '']),
    ...(url ? [`Ohodnotit naši práci: ${url}`] : [
      `Hodnocení na Google: ${urls.google}`,
      `Mapy.com: ${urls.firmy}`,
      `Facebook: ${urls.facebook}`,
    ]),
    '',
    help,
    '',
    'S pozdravem',
    `${QUOTE_AUTHOR.name}, ${QUOTE_AUTHOR.company}`,
  ].join('\n');
  return { subject: reviewSubject(attempt), html, text };
}

// ─── Odeslání ───────────────────────────────────────────────────────────────

export type ReviewMailer = (mail: { to: string; subject: string; html: string; inReplyTo: string | null; audit: EmailAudit }) => Promise<{ messageId: string }>;

/**
 * Pošle poděkování / připomínku jedné zakázce a zapíše ho. Web (tlačítko v „Dnes udělat“)
 * i cron quotes-workeru (automatika) volají totéž, liší se jen odesílač.
 */
export async function sendReviewRequest(
  db: FollowUpDb,
  jobId: number,
  mailer: ReviewMailer,
  actor: string | null,
  urls: ReviewUrls = REVIEW_URLS,
  opts: {
    /** Oslovení upravené v adminu (má přednost a uloží se ke kontaktu). */
    salutation?: string | null;
    /** Návrh oslovení přes AI, když kontakt žádné uložené nemá. */
    suggest?: (name: string) => Promise<string | null>;
    now?: Date;
    /** Web, na který vede odkaz na hodnocení (preview vede na sebe, ne na produkci). */
    origin?: string;
  } = {},
): Promise<ReviewRequest> {
  const request = (await dueReviewRequests(db, opts.now)).find((r) => r.jobId === jobId);
  if (!request) throw new Error('Zakázka teď na poděkování nečeká (už odešlo, klient odpověděl, odhlásil se z e-mailů nebo nemá e-mail).');
  let salutation = normalizeSalutation(opts.salutation) ?? request.salutation;
  if (!salutation && opts.suggest) salutation = normalizeSalutation(await opts.suggest(request.customerName).catch(() => null));
  if (salutation && salutation !== request.salutation) await saveSalutation(db, request.customerId, salutation);
  const token = await ensureReviewToken(db, jobId).catch(() => null);
  const mail = reviewEmail(salutation, request.attempt, urls, token, opts.origin);
  const inReplyTo = await reviewThreadAnchor(db, jobId);
  const { messageId } = await mailer({
    to: request.email, subject: mail.subject, html: mail.html, inReplyTo,
    audit: { kind: 'podekovani', sentBy: actor ?? 'system', customerId: request.customerId, jobId },
  });
  await recordReviewRequest(db, {
    jobId,
    customerId: request.customerId,
    to: request.email,
    subject: mail.subject,
    text: mail.text,
    messageId,
    inReplyTo,
    attempt: request.attempt,
    actor,
  });
  return request;
}
