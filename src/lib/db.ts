// Datová vrstva pro admin sekci /sprava nad Cloudflare D1.
//
// D1 je nabindovaná jako `DB` ve `wrangler.toml` (viz deployment.MD). Přístup přes
// getCfEnv(), který funguje jen v Cloudflare runtime – lokálně s `next dev` vrátí null, proto getDB() vrací null a čtecí funkce degradují
// (prázdný seznam), aby web nespadl. Zápisy (insertLead) jsou best-effort.

import { getCfEnv } from './cfEnv';
import { appendInquiry, findContact, normalizeEmail, type ContactMatch } from './quotes/contact';
import { bestEffort, createJob, openJobOf, recordMessage } from './quotes/jobs';
import { cutArea, missingInputs } from './quotes/calc';
import { loadPricing, regionalPrice, siteConditions, transportCalcFor } from './quotes/pricing';
import { applyAttribution, createWebQuote, recentWebJob, type Attribution, type CalculatorSpec } from './quotes/webLead';

// Minimální typ D1, ať nemusíme přidávat @cloudflare/workers-types.
interface D1Result<T> {
  results: T[];
}
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  run(): Promise<{ success: boolean; meta: { last_row_id?: number } }>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}
export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>;
}

export interface Customer {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  project: string | null;
  job_size: string | null;       // velikost / hodnota zakázky (Kč nebo m²)
  source: string;
  realized_at: string | null;    // datum realizace zakázky
  created_at: string;
  created_by: string | null;
  last_contact_at?: string | null; // poslední další poptávka téhož člověka (NULL = jen ta první)
  last_email_at?: string | null;
  last_email_status?: string | null;
  last_email_by?: string | null;   // kdo odeslal poslední poděkování
}

export interface EmailLogRow {
  id: number;
  customer_id: number | null;
  to_email: string;
  subject: string;
  status: string;
  resend_id: string | null;
  error: string | null;
  sent_by: string;
  sent_at: string;
}

/** Vrátí D1 binding, nebo null když nejsme v Cloudflare runtime (lokální dev). */
export function getDB(): D1Database | null {
  return (getCfEnv()?.DB as D1Database | undefined) ?? null;
}

/** Je databáze dostupná? (Pro UI hlášku, když binding chybí.) */
export function isDbAvailable(): boolean {
  return getDB() !== null;
}

const SOURCE_TITLE: Record<string, string> = {
  kontakt: 'Poptávka z kontaktního formuláře',
  kalkulacka: 'Poptávka z kalkulačky',
  zednictvi: 'Poptávka zednických prací',
};

const SOURCE_LABEL: Record<string, string> = {
  kontakt: 'Další poptávka (kontaktní formulář)',
  kalkulacka: 'Další poptávka (kalkulačka)',
  zednictvi: 'Další poptávka (zednické práce)',
  manual: 'Doplněno ručně',
};

/**
 * Doplní existujícího zákazníka o údaje z další poptávky: prázdná pole vyplní, popis
 * zakázky připojí (nepřepíše) a zaznamená čas posledního kontaktu. Jméno nemění.
 */
async function mergeIntoCustomer(
  db: D1Database,
  match: ContactMatch,
  input: { email?: string | null; phone?: string | null; project?: string | null; jobSize?: string | null; realized_at?: string | null },
  source: string,
): Promise<void> {
  const now = new Date().toISOString();
  const label = SOURCE_LABEL[source] ?? 'Další poptávka';
  let project = appendInquiry(match.project, input.project, label, now);
  // Jiný kontakt téhož člověka (druhý e-mail / telefon) neztratíme – zatím do popisu.
  const otherEmail = normalizeEmail(input.email);
  if (otherEmail && match.email && normalizeEmail(match.email) !== otherEmail) {
    project = appendInquiry(project, `Další e-mail: ${input.email!.trim()}`, label, now);
  }
  const values = [
    match.email || input.email || null,
    match.phone || input.phone || null,
    project,
    match.job_size || input.jobSize || null,
    match.realized_at || input.realized_at || null,
  ];
  const base = 'UPDATE customers SET email = ?, phone = ?, project = ?, job_size = ?, realized_at = ?';
  try {
    await db.prepare(`${base}, last_contact_at = ? WHERE id = ?`).bind(...values, now, match.id).run();
  } catch (err) {
    // Sloupec přidává migrace 2026-12-06-crm-model.sql; web se může nasadit dřív než ona.
    if (!/no such column/i.test(err instanceof Error ? err.message : String(err))) throw err;
    await db.prepare(`${base} WHERE id = ?`).bind(...values, match.id).run();
  }
}

/**
 * Best-effort zápis poptávky z webu (kontaktní formulář / kalkulačka). Nikdy nevyhodí.
 * Známého člověka (stejný e-mail, jinak telefon) nezakládá znovu, jen ho doplní.
 */
export async function insertLead(input: {
  name: string;
  email?: string | null;
  phone?: string | null;
  project?: string | null;
  jobSize?: string | null;
  source: 'kontakt' | 'kalkulacka' | 'zednictvi';
  /** Původ návštěvy (UTM, gclid) – uloží se k zakázce. */
  attribution?: Attribution | null;
  /** Z kalkulačky: založí nabídku s předvyplněnou položkou. */
  calculator?: CalculatorSpec | null;
}): Promise<void> {
  const db = getDB();
  if (!db) return;
  try {
    const match = await findContact(db, input);
    let customerId: number;
    if (match) {
      await mergeIntoCustomer(db, match, input, input.source);
      customerId = match.id;
    } else {
      const res = await db
        .prepare(
          `INSERT INTO customers (name, email, phone, project, job_size, source, created_at, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'system')`,
        )
        .bind(
          input.name,
          input.email || null,
          input.phone || null,
          input.project || null,
          input.jobSize || null,
          input.source,
          new Date().toISOString(),
        )
        .run();
      customerId = Number(res.meta.last_row_id);
    }
    // Model zakázky: každá poptávka z webu je nová zakázka (klient jich může mít víc).
    const jobId = await bestEffort('poptávka z webu', async () => {
      const jobId =
        (await recentWebJob(db, customerId, input.source)) ??
        (await createJob(db, { customerId, title: SOURCE_TITLE[input.source], stage: 'poptavka', source: input.source, createdBy: 'system' }));
      await recordMessage(db, {
        jobId,
        direction: 'in',
        kind: 'poptavka',
        fromEmail: input.email || null,
        fromName: input.name,
        subject: SOURCE_TITLE[input.source],
        bodyText: [input.project, input.phone && `Telefon: ${input.phone}`, input.jobSize && `Odhad: ${input.jobSize}`].filter(Boolean).join('\n\n') || null,
        matchRule: 'web',
        createdBy: 'system',
      });
      return jobId;
    });
    if (jobId) {
      await bestEffort('původ poptávky', () => applyAttribution(db, jobId, input.attribution ?? null));
      const spec = input.calculator;
      if (spec) await bestEffort('nabídka z kalkulačky', () => createCalculatorQuote(db, jobId, customerId, input, spec));
    }
  } catch (err) {
    console.warn('insertLead selhal (D1):', err instanceof Error ? err.message : String(err));
  }
}

/** Nabídka z kalkulačky: materiál, technologie a rozměry, cena z ceníku v adminu. */
async function createCalculatorQuote(
  db: D1Database,
  jobId: number,
  customerId: number,
  lead: { name: string; email?: string | null; phone?: string | null; project?: string | null; jobSize?: string | null },
  spec: CalculatorSpec,
): Promise<void> {
  const pricing = await loadPricing(db);
  const area = cutArea(spec.lengthM, spec.thicknessCm);
  const items = spec.technology && area
    ? [{ position: 0, technology: spec.technology, length_m: spec.lengthM, thickness_cm: spec.thicknessCm, area_m2: area, price_per_m2: regionalPrice(pricing, spec.technology, null) }]
    : [];
  const transportCalc = JSON.stringify(transportCalcFor(pricing, null));
  const draft = {
    client_name: lead.name,
    client_email: lead.email || null,
    client_phone: lead.phone || null,
    site_address: null,
    city: null,
    mode: 'kombinace' as const,
    transport_price: 0,
    distance_km: null,
    transport_calc: transportCalc,
  };
  const missing = missingInputs(draft, items);
  if (!spec.technology) missing.push('technologie (v kalkulačce nevybrána)');
  await createWebQuote(db, jobId, {
    customerId,
    clientName: lead.name,
    clientEmail: lead.email || null,
    clientPhone: lead.phone || null,
    spec,
    items,
    transportCalc,
    conditions: JSON.stringify(siteConditions(pricing, spec.technology ? [spec.technology] : [])),
    missing: [...new Set(missing)],
    note: ['Z kalkulačky na webu.', lead.jobSize && `Odhad zákazníkovi: ${lead.jobSize}`, lead.project].filter(Boolean).join('\n'),
  });
}

/**
 * Ruční přidání zákazníka z admin UI. Když už člověk v evidenci je (e-mail, jinak
 * telefon), doplní se a vrátí se jeho id s `existing` – nový záznam nevzniká.
 */
export async function addCustomer(input: {
  name: string;
  email?: string | null;
  phone?: string | null;
  project?: string | null;
  jobSize?: string | null;
  realized_at?: string | null;
  createdBy: string;
}): Promise<{ id: number; existing: ContactMatch | null }> {
  const db = getDB();
  if (!db) throw new Error('Databáze není dostupná (chybí binding DB).');
  const match = await findContact(db, input);
  if (match) {
    await mergeIntoCustomer(db, match, input, 'manual');
    return { id: match.id, existing: match };
  }
  const res = await db
    .prepare(
      `INSERT INTO customers (name, email, phone, project, job_size, source, realized_at, created_at, created_by)
       VALUES (?, ?, ?, ?, ?, 'manual', ?, ?, ?)`,
    )
    .bind(
      input.name,
      input.email || null,
      input.phone || null,
      input.project || null,
      input.jobSize || null,
      input.realized_at || null,
      new Date().toISOString(),
      input.createdBy,
    )
    .run();
  return { id: Number(res.meta.last_row_id), existing: null };
}

/** Seznam zákazníků + stav posledního odeslaného e-mailu. */
export async function listCustomers(): Promise<Customer[]> {
  const db = getDB();
  if (!db) return [];
  const { results } = await db
    .prepare(
      `SELECT c.*,
              (SELECT sent_at FROM email_log e WHERE e.customer_id = c.id ORDER BY e.sent_at DESC LIMIT 1) AS last_email_at,
              (SELECT status  FROM email_log e WHERE e.customer_id = c.id ORDER BY e.sent_at DESC LIMIT 1) AS last_email_status,
              (SELECT sent_by FROM email_log e WHERE e.customer_id = c.id ORDER BY e.sent_at DESC LIMIT 1) AS last_email_by
       FROM customers c
       WHERE c.merged_into_id IS NULL
       ORDER BY c.created_at DESC
       LIMIT 500`,
    )
    .all<Customer>();
  // Kdo poptal znovu, patří nahoru. Řazení v JS, ať dotaz funguje i před migrací last_contact_at.
  const activity = (c: Customer) => (c.last_contact_at && c.last_contact_at > c.created_at ? c.last_contact_at : c.created_at);
  return results.sort((a, b) => activity(b).localeCompare(activity(a)));
}

export async function getCustomer(id: number): Promise<Customer | null> {
  const db = getDB();
  if (!db) return null;
  return db.prepare(`SELECT * FROM customers WHERE id = ?`).bind(id).first<Customer>();
}

export async function deleteCustomer(id: number): Promise<void> {
  const db = getDB();
  if (!db) throw new Error('Databáze není dostupná.');
  // email_log.customer_id nemá ON DELETE – bez odpojení by smazání zákazníka
  // s odeslaným poděkováním spadlo na cizím klíči. Záznam v logu zůstane (adresa, předmět).
  await db.batch([
    db.prepare(`UPDATE email_log SET customer_id = NULL WHERE customer_id = ?`).bind(id),
    db.prepare(`DELETE FROM customers WHERE id = ?`).bind(id),
  ]);
}

/** Doplnění/změna data realizace u existujícího zákazníka (lead → hotová zakázka). */
export async function updateRealizedAt(id: number, realizedAt: string | null): Promise<void> {
  const db = getDB();
  if (!db) throw new Error('Databáze není dostupná.');
  await db.prepare(`UPDATE customers SET realized_at = ? WHERE id = ?`).bind(realizedAt, id).run();
}

/** Bylo už tomuto zákazníkovi úspěšně odesláno poděkování? (Z admin sekce se
 *  posílá jen poděkování, takže status='sent' v email_log = poděkování odesláno.) */
export async function thankYouAlreadySent(customerId: number): Promise<boolean> {
  const db = getDB();
  if (!db) return false;
  const row = await db
    .prepare(`SELECT 1 AS x FROM email_log WHERE customer_id = ? AND status = 'sent' LIMIT 1`)
    .bind(customerId)
    .first<{ x: number }>();
  return !!row;
}

/** Zápis do audit logu odeslaných e-mailů. */
export async function logEmail(input: {
  customerId: number | null;
  toEmail: string;
  subject: string;
  status: 'sent' | 'error';
  /** Message-ID odeslané zprávy (sloupec se jmenuje resend_id z dob Resendu). */
  messageId?: string | null;
  error?: string | null;
  sentBy: string;
}): Promise<void> {
  const db = getDB();
  if (!db) return;
  try {
    await db
      .prepare(
        `INSERT INTO email_log (customer_id, to_email, subject, status, resend_id, error, sent_by, sent_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        input.customerId,
        input.toEmail,
        input.subject,
        input.status,
        input.messageId || null,
        input.error || null,
        input.sentBy,
        new Date().toISOString(),
      )
      .run();
  } catch (err) {
    console.warn('logEmail selhal (D1):', err instanceof Error ? err.message : String(err));
  }
}

export async function listEmailLog(): Promise<EmailLogRow[]> {
  const db = getDB();
  if (!db) return [];
  const { results } = await db
    .prepare(`SELECT * FROM email_log ORDER BY sent_at DESC LIMIT 500`)
    .all<EmailLogRow>();
  return results;
}

/**
 * Poděkování do modelu zakázky (best-effort): k živé, jinak poslední zakázce zákazníka;
 * zákazník bez zakázky dostane zakázku ve stavu „hotovo“ s datem realizace.
 */
export async function recordThankYouMessage(input: {
  customerId: number;
  realizedAt: string | null;
  toEmail: string;
  subject: string;
  messageId: string | null;
  status: 'ok' | 'error';
  error?: string | null;
  sentBy: string;
}): Promise<void> {
  const db = getDB();
  if (!db) return;
  await bestEffort('poděkování', async () => {
    const last = await db
      .prepare('SELECT id FROM jobs WHERE customer_id = ? ORDER BY updated_at DESC LIMIT 1')
      .bind(input.customerId)
      .first<{ id: number }>();
    const jobId =
      (await openJobOf(db, input.customerId)) ??
      last?.id ??
      (await createJob(db, { customerId: input.customerId, stage: 'hotovo', source: 'manual', realizedAt: input.realizedAt, createdBy: input.sentBy }));
    await recordMessage(db, {
      jobId,
      direction: 'out',
      kind: 'podekovani',
      messageId: input.messageId,
      toEmail: input.toEmail,
      subject: input.subject,
      status: input.status,
      error: input.error ?? null,
      createdBy: input.sentBy,
    });
  });
}
