// Poptávky z webu jako zakázka (crm/web-poptavky): původ návštěvy (UTM, gclid) k zakázce
// a z kalkulačky rovnou nabídka s předvyplněnou položkou. Sdílí web i quotes-worker –
// relativní importy, žádné `@/` aliasy.

import calculatorData from '../../data/calculator.json';
import { logEvent, type JobsDb } from './jobs';
import type { QuoteItem, TechnologyId } from './model';

export interface Attribution {
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  gclid: string | null;
  landing_page: string | null;
}

const ATTR_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'gclid', 'landing_page'] as const;

function clean(value: unknown, max: number, pattern: RegExp): string | null {
  if (typeof value !== 'string') return null;
  const s = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
  return s && pattern.test(s) ? s : null;
}

/** Očistí původ návštěvy z formuláře (nedůvěryhodný vstup). Nic použitelného → null. */
export function sanitizeAttribution(raw: unknown): Attribution | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  // Text kampaně bez znaků, které by se hodily jen na HTML / skripty.
  const text = /^[^<>"'`{}\\]+$/u;
  const landing = clean(r.landing_page, 300, /^\/[^\s]*$/);
  const out: Attribution = {
    utm_source: clean(r.utm_source, 100, text),
    utm_medium: clean(r.utm_medium, 100, text),
    utm_campaign: clean(r.utm_campaign, 150, text),
    gclid: clean(r.gclid, 200, /^[A-Za-z0-9_\-.]+$/),
    // Jen cesta bez dotazu – v query můžou být osobní údaje.
    landing_page: landing ? landing.split(/[?#]/)[0] : null,
  };
  return ATTR_KEYS.some((k) => out[k]) ? out : null;
}

/** Doplní zakázce původ návštěvy; už uložený nepřepíše (první dotek vyhrává). */
export async function applyAttribution(db: JobsDb, jobId: number, attr: Attribution | null): Promise<void> {
  if (!attr) return;
  await db
    .prepare(
      `UPDATE jobs SET ${ATTR_KEYS.map((k) => `${k} = coalesce(${k}, ?)`).join(', ')} WHERE id = ?`,
    )
    .bind(...ATTR_KEYS.map((k) => attr[k]), jobId)
    .run();
}

/**
 * Zakázka pro poptávku z webu. Každá poptávka je samostatná zakázka (klient jich může mít
 * víc, starou člověk případně označí jako nerealizovanou); jen stejný formulář téhož člověka
 * znovu během {@link RESUBMIT_MINUTES} minut (dvojklik, zpět a znovu) se připojí k té právě založené.
 */
export async function recentWebJob(db: JobsDb, customerId: number, source: string): Promise<number | null> {
  const since = new Date(Date.now() - RESUBMIT_MINUTES * 60_000).toISOString();
  const row = await db
    .prepare('SELECT id FROM jobs WHERE customer_id = ? AND source = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 1')
    .bind(customerId, source, since)
    .first<{ id: number }>();
  return row?.id ?? null;
}

export interface CalculatorSpec {
  /** Materiál nabídky (cihla | kamen | beton), null = nevybráno. */
  material: string | null;
  technology: TechnologyId | null;
  lengthM: number | null;
  thicknessCm: number | null;
}

const positive = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 && n < 100_000 ? n : null;
};

/** Údaje z kalkulačky (posílá popisky, ne id) převedené na pole nabídky. */
export function calculatorSpec(input: { material?: string | null; service?: string | null; length?: unknown; thickness?: unknown }): CalculatorSpec {
  const material = calculatorData.find((m) => m.label === input.material?.trim()) ?? null;
  const service = material?.availableServices.find((s) => s.label === input.service?.trim()) ?? null;
  return {
    material: material?.id ?? null,
    technology: (service?.id as TechnologyId | undefined) ?? null,
    lengthM: positive(input.length),
    thicknessCm: positive(input.thickness),
  };
}

/** Stejné odeslání kalkulačky v tomhle okně se bere jako opakované. */
export const RESUBMIT_MINUTES = 15;

export interface WebQuoteDraft {
  customerId: number;
  clientName: string;
  clientEmail: string | null;
  clientPhone: string | null;
  spec: CalculatorSpec;
  items: QuoteItem[];
  transportCalc: string;
  conditions: string;
  missing: string[];
  note: string | null;
}

/**
 * Nabídka z kalkulačky ve stavu „čeká na údaje“ (adresa z kalkulačky nikdy nepřijde),
 * připojená k zakázce poptávky. Vznikne i u zakázky, která už nabídku má – kalkulačku
 * člověk vyplní záměrně a s rozměry, často k jinému objektu. Jen stejné odeslání znovu
 * během {@link RESUBMIT_MINUTES} minut (dvojklik, zpět a znovu) druhou nabídku nezaloží.
 */
export async function createWebQuote(db: JobsDb, jobId: number, draft: WebQuoteDraft): Promise<number | null> {
  const since = new Date(Date.now() - RESUBMIT_MINUTES * 60_000).toISOString();
  const resubmit = await db
    .prepare(
      `SELECT id FROM quotes WHERE job_id = ? AND source = 'kalkulacka' AND created_at >= ?
         AND coalesce(material, '') = ? AND coalesce(length_m, 0) = ? AND coalesce(thickness_cm, 0) = ? LIMIT 1`,
    )
    .bind(jobId, since, draft.spec.material ?? '', draft.spec.lengthM ?? 0, draft.spec.thicknessCm ?? 0)
    .first<{ id: number }>();
  if (resubmit) return null;
  const now = new Date().toISOString();
  const sources: Record<string, string> = { client_name: 'kalkulačka' };
  if (draft.clientPhone) sources.client_phone = 'kalkulačka';
  if (draft.spec.material) sources.material = 'kalkulačka';
  if (draft.spec.thicknessCm !== null) sources.thickness_cm = 'kalkulačka';
  if (draft.spec.lengthM !== null) sources.length_m = 'kalkulačka';
  if (draft.items.length) sources.items = 'kalkulačka';
  const res = await db
    .prepare(
      `INSERT INTO quotes (customer_id, client_name, client_email, client_phone, material, thickness_cm, length_m, mode, transport_price,
         transport_calc, conditions, note, status, missing, source, field_sources, created_at, created_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'kombinace', 0, ?, ?, ?, 'ceka_na_udaje', ?, 'kalkulacka', ?, ?, 'system', ?)`,
    )
    .bind(
      draft.customerId,
      draft.clientName,
      draft.clientEmail,
      draft.clientPhone,
      draft.spec.material,
      draft.spec.thicknessCm,
      draft.spec.lengthM,
      draft.transportCalc,
      draft.conditions,
      draft.note,
      JSON.stringify(draft.missing),
      JSON.stringify(sources),
      now,
      now,
    )
    .run();
  const quoteId = Number(res.meta.last_row_id);
  for (const item of draft.items) {
    await db
      .prepare('INSERT INTO quote_items (quote_id, position, technology, length_m, thickness_cm, area_m2, price_per_m2) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(quoteId, item.position, item.technology, item.length_m ?? null, item.thickness_cm ?? null, item.area_m2, item.price_per_m2)
      .run();
  }
  await db.prepare('UPDATE quotes SET job_id = ? WHERE id = ?').bind(jobId, quoteId).run();
  await db.prepare(`UPDATE jobs SET stage = 'nabidka', updated_at = ? WHERE id = ? AND stage = 'poptavka'`).bind(now, jobId).run();
  await logEvent(db, jobId, 'stage', { to: 'nabidka', quoteId }, 'system', now);
  return quoteId;
}
