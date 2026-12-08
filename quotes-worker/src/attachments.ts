// Přílohy nabídky: ohodnocení relevance → čtení silným modelem → převzetí údajů.
//
// 1. Levný model rozhodne, k čemu příloha je (půdorys, řez, logo, výkaz…) a jak
//    moc pomůže. Logo, podpis nebo řez silný model nečte – šetří čas i peníze.
// 2. Relevantní přílohy (nebo ty, které si uživatel vyžádal) přečte silný model:
//    výkres → rozměry obvodových zdí, výkaz výměr → řádky s naší prací + rozměry.
// 3. U nabídek z e-mailu se vyčtené rozměry propíšou do PRÁZDNÝCH polí nabídky
//    (ruční zadání se nikdy nepřepisuje) a zapíše se, odkud údaj je.
// 4. Když má nabídka z e-mailu všechno, vygeneruje se PDF („připraveno k odeslání“).
//    Odeslání klientovi zůstává vždy na člověku.
//
// Všechno běží ve frontě (JOBS) – consumer má na úlohu 15 minut.

import { computeTotals, cutArea, itemArea, missingInputs, recommendedTechnology, suggestedPricePerM2 } from '../../src/lib/quotes/calc';
import { loadPricing } from '../../src/lib/quotes/pricing';
import {
  RELEVANT,
  effectiveRelevance,
  isSpreadsheet,
  type DocKind,
  type FileAnalysis,
  type PlanAnalysis,
  type QuoteFile,
  type Relevance,
  type VykazAnalysis,
  vykazSegments,
} from '../../src/lib/quotes/model';
import { runJson, str, type AiImage } from './ai';
import { getSystemPrompt } from './prompts';
import { currentTrace, setTraceSession } from './langfuse';
import { getFile, getItems, getQuote, updateQuote } from './db';
import { nowIso, type Env, type Job } from './env';
import { generateQuote } from './generate';
import { analyzePlan, fitImage, pdfToImages } from './plans';
import { analyzeVykaz, workbookText } from './vykaz';

const DOC_KINDS: DocKind[] = ['pudorys', 'rez', 'pohled', 'situace', 'foto', 'vykaz', 'logo', 'jine'];
const RELEVANCES: Relevance[] = ['vysoka', 'stredni', 'nizka', 'zadna'];
/** Obrázky pod touto velikostí jsou skoro vždy loga a podpisy z patičky e-mailu. */
const TINY_IMAGE_BYTES = 12 * 1024;

interface Rating {
  relevance: Relevance;
  docKind: DocKind;
  reason: string;
}

// ─── Fronta ──────────────────────────────────────────────────────────────────

interface PendingMark {
  pending: true;
  startedAt: string;
  request: string;
  /** Hodnota `analysis` před značkou – vrací se, když úloha do fronty nedojde. */
  previous: string | null;
}

function pendingMark(previous: string | null): string {
  const mark: PendingMark = { pending: true, startedAt: nowIso(), request: crypto.randomUUID(), previous };
  return JSON.stringify(mark);
}

function readMark(analysis: string | null): PendingMark | null {
  if (!analysis) return null;
  try {
    const parsed = JSON.parse(analysis);
    return parsed?.pending === true && typeof parsed.request === 'string' ? (parsed as PendingMark) : null;
  } catch {
    return null;
  }
}

async function currentAnalysis(env: Env, fileId: number): Promise<string | null | undefined> {
  const row = await env.DB.prepare('SELECT analysis FROM quote_files WHERE id = ?').bind(fileId).first<{ analysis: string | null }>();
  return row ? row.analysis : undefined;
}

/** Změní `analysis` jen tehdy, když má pořád hodnotu `expected` (porovnej a zapiš). */
async function swapAnalysis(env: Env, fileId: number, expected: string | null, next: string | null): Promise<boolean> {
  const res = await env.DB.prepare('UPDATE quote_files SET analysis = ? WHERE id = ? AND analysis IS ?').bind(next, fileId, expected).run();
  return (res.meta?.changes ?? 0) > 0;
}

const SWAP_ATTEMPTS = 5;

/** Zařadí zpracování přílohy do fronty. `force` = přečíst i nerelevantní (ruční požadavek). */
export async function queueAttachment(env: Env, fileId: number, hint: string | null, force: boolean): Promise<void> {
  let mark: string | null = null;
  for (let i = 0; i < SWAP_ATTEMPTS && mark === null; i++) {
    const previous = await currentAnalysis(env, fileId);
    if (previous === undefined) return;
    const candidate = pendingMark(previous);
    if (await swapAnalysis(env, fileId, previous, candidate)) mark = candidate;
  }
  if (mark === null) throw new Error('Přílohu teď zpracovává jiný požadavek, zkuste to znovu.');
  const job: Job = { type: 'attachment', fileId, hint, force };
  try {
    await env.JOBS.send(job);
  } catch (err) {
    await releaseMark(env, fileId, mark);
    throw err;
  }
}

/** Hodnota `analysis` bez značky požadavku `request`, kdekoli v řetězu překrývajících se značek. */
function withoutMark(analysis: string | null, request: string): { found: boolean; value: string | null } {
  const mark = readMark(analysis);
  if (!mark) return { found: false, value: analysis };
  if (mark.request === request) return { found: true, value: mark.previous };
  const below = withoutMark(mark.previous, request);
  return below.found ? { found: true, value: JSON.stringify({ ...mark, previous: below.value }) } : below;
}

/**
 * Úloha do fronty nedošla: značka zmizí a zbytek řetězu převezme hodnotu, kterou přepsala. Pozdější
 * značka tak při svém návratu neobnoví „zpracovává se“ bez úlohy. Rozbor dokončený mezitím zůstane.
 */
async function releaseMark(env: Env, fileId: number, mark: string): Promise<void> {
  const request = readMark(mark)!.request;
  for (let i = 0; i < SWAP_ATTEMPTS; i++) {
    const current = await currentAnalysis(env, fileId);
    if (current === undefined) return;
    const next = withoutMark(current, request);
    if (!next.found || (await swapAnalysis(env, fileId, current, next.value))) return;
  }
}

export async function runAttachmentJob(env: Env, job: Extract<Job, { type: 'attachment' | 'plan' }>): Promise<void> {
  let file = await getFile(env, job.fileId);
  if (!file) return;
  const trace = currentTrace();
  if (trace) setTraceSession(trace, `nabidka-${file.quote_id}`);
  const force = job.type === 'plan' || Boolean(job.force);

  let analysis: FileAnalysis | null = null;
  try {
    const object = await env.BUCKET.get(file.r2_key);
    if (!object) throw new Error('Soubor v úložišti chybí.');
    const data = await object.arrayBuffer();

    if (!file.relevance) {
      const rating = await rateSafely(env, file, data);
      await env.DB.prepare('UPDATE quote_files SET relevance = ?, doc_kind = ?, relevance_reason = ? WHERE id = ?')
        .bind(rating.relevance, rating.docKind, rating.reason, file.id)
        .run();
      file = { ...file, relevance: rating.relevance, doc_kind: rating.docKind, relevance_reason: rating.reason };
    }

    const relevance = effectiveRelevance(file);
    if (!force && !(relevance && RELEVANT.includes(relevance))) {
      // Nerelevantní příloha: rozbor nechceme, jen zrušíme značku „zpracovává se“.
      await env.DB.prepare('UPDATE quote_files SET analysis = NULL WHERE id = ?').bind(file.id).run();
    } else {
      const input = { name: file.filename, type: file.content_type, data };
      analysis = isSpreadsheet(file)
        ? await analyzeVykaz(env, input, job.hint, file.quote_id)
        : await analyzePlan(env, input, job.hint, file.quote_id);
      const fillableVykaz = analysis.kind === 'vykaz' && analysis.fillable && analysis.rows.length > 0;
      await env.DB.prepare(`UPDATE quote_files SET analysis = ?, include_in_email = ?, doc_kind = COALESCE(?, doc_kind) WHERE id = ?`)
        .bind(JSON.stringify(analysis), fillableVykaz ? 1 : file.include_in_email, analysis.kind === 'vykaz' ? 'vykaz' : null, file.id)
        .run();
    }
  } catch (err) {
    await env.DB.prepare('UPDATE quote_files SET analysis = ? WHERE id = ?')
      .bind(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }), file.id)
      .run();
    return;
  }

  if (analysis) await autoApply(env, file.quote_id, analysis, file.filename);
  await maybeAutoGenerate(env, file.quote_id);
}

// ─── 1. Relevance ────────────────────────────────────────────────────────────

async function rateSafely(env: Env, file: QuoteFile, data: ArrayBuffer): Promise<Rating> {
  try {
    return await rateAttachment(env, file, data);
  } catch (err) {
    console.warn('Hodnocení přílohy selhalo:', err instanceof Error ? err.message : err);
    // Radši přečíst zbytečně než přehlédnout plánek.
    return { relevance: 'stredni', docKind: isSpreadsheet(file) ? 'vykaz' : 'jine', reason: 'Nepodařilo se ohodnotit – čte se pro jistotu.' };
  }
}

async function rateAttachment(env: Env, file: QuoteFile, data: ArrayBuffer): Promise<Rating> {
  if (file.content_type.startsWith('image/') && data.byteLength < TINY_IMAGE_BYTES) {
    return { relevance: 'zadna', docKind: 'logo', reason: 'Malý obrázek – nejspíš logo nebo podpis z e-mailu.' };
  }

  const rateSystem = await getSystemPrompt(env, 'attachment');
  const user = `Soubor: ${file.filename} (${Math.round(data.byteLength / 1024)} kB)`;
  let raw: Record<string, unknown>;
  if (isSpreadsheet(file)) {
    const text = workbookText(data).slice(0, 8000);
    raw = await runJson(env, { task: 'attachment', prompt: 'attachment', system: rateSystem, user: `${user}\n\n--- OBSAH TABULKY ---\n${text}\n--- KONEC ---`, quoteId: file.quote_id, maxTokens: 400 });
  } else {
    let images: AiImage[];
    if (file.content_type === 'application/pdf') {
      // Dvě stránky – projektová dokumentace často začíná titulním listem.
      images = await pdfToImages(env, data, 2);
      // První stránka zároveň poslouží jako náhled v adminu (stejný klíč jako /files/:id/preview).
      if (images[0]) await env.BUCKET.put(`${file.r2_key}.nahled.jpg`, images[0].data, { httpMetadata: { contentType: 'image/jpeg' } });
    } else {
      images = [await fitImage(env, { mediaType: file.content_type, data })];
    }
    if (images.length === 0) throw new Error('Přílohu se nepodařilo zobrazit.');
    raw = await runJson(env, { task: 'attachment', prompt: 'attachment', system: rateSystem, user, images, quoteId: file.quote_id, maxTokens: 400 });
  }

  const relevance = RELEVANCES.includes(raw.relevance as Relevance) ? (raw.relevance as Relevance) : 'stredni';
  const docKind = DOC_KINDS.includes(raw.docKind as DocKind) ? (raw.docKind as DocKind) : 'jine';
  return { relevance, docKind, reason: str(raw.reason, 160) ?? '' };
}

/** Nabídky založené AI (z e-mailu nebo konverzace zakázky); ruční nabídky si obsluha vyplňuje sama. */
const AI_SOURCES: readonly string[] = ['email', 'zakazka'];

// ─── 3. Převzetí údajů do nabídky ────────────────────────────────────────────

type Dims = Pick<PlanAnalysis, 'lengthM' | 'thicknessCm' | 'areaM2' | 'material' | 'confidence'>;

/** Rozměry z přílohy do PRÁZDNÝCH polí nabídky z e-mailu. Ruční údaje se nepřepisují. */
async function autoApply(env: Env, quoteId: number, a: PlanAnalysis | VykazAnalysis, filename: string): Promise<void> {
  const quote = await getQuote(env, quoteId);
  if (!quote || !AI_SOURCES.includes(quote.source) || quote.pdf_key) return;
  const dims: Dims = a;
  if (dims.confidence === 'nizka') return; // nejistý návrh jen ukážeme, nepropisujeme

  const label = `${a.kind === 'vykaz' ? 'výkaz' : 'příloha'}: ${filename}`;
  const sources = parseSources(quote.field_sources);
  const fields: Record<string, unknown> = {};
  if (quote.length_m === null && dims.lengthM !== null) {
    fields.length_m = dims.lengthM;
    sources.length_m = label;
  }
  if (quote.thickness_cm === null && dims.thicknessCm !== null) {
    fields.thickness_cm = dims.thicknessCm;
    sources.thickness_cm = label;
  }
  const material = quote.material ?? dims.material;
  if (!quote.material && dims.material) {
    fields.material = dims.material;
    sources.material = label;
  }

  const thickness = (fields.thickness_cm as number | undefined) ?? quote.thickness_cm;
  const length = (fields.length_m as number | undefined) ?? quote.length_m;
  // Řezná plocha z délky × tloušťky; samotná m² jen z výkazu (řádek v m² = řezná plocha).
  const byDims = cutArea(length, thickness);
  const itemLength = byDims !== null ? length : null;
  const itemThickness = byDims !== null ? thickness : null;
  const area = byDims ?? dims.areaM2;
  const items = await getItems(env, quoteId);
  const pricing = await loadPricing(env.DB);
  const statements: D1PreparedStatement[] = [];
  const segments = a.kind === 'vykaz' ? vykazSegments(a) : [];
  if (segments.length > 1 && items.every((i) => !(itemArea(i) > 0))) {
    // Výkaz s víc řádky (každý úsek zdi má jinou tloušťku) → položka za každý úsek, sčítají se.
    statements.push(env.DB.prepare('DELETE FROM quote_items WHERE quote_id = ?').bind(quoteId));
    segments.forEach((seg, position) => {
      const technology = seg.technology ?? recommendedTechnology(material, seg.thicknessCm);
      const byDims = cutArea(seg.lengthM, seg.thicknessCm);
      statements.push(
        env.DB.prepare(
          'INSERT INTO quote_items (quote_id, position, technology, length_m, thickness_cm, area_m2, price_per_m2) VALUES (?, ?, ?, ?, ?, ?, ?)',
        ).bind(
          quoteId,
          position,
          technology,
          byDims !== null ? seg.lengthM : null,
          byDims !== null ? seg.thicknessCm : null,
          byDims ?? seg.areaM2 ?? 0,
          suggestedPricePerM2(technology, pricing, quote.region),
        ),
      );
    });
    fields.mode = 'kombinace';
    sources.items = label;
  } else if (area && items.every((i) => !(itemArea(i) > 0))) {
    if (items.length === 0) {
      const fromVykaz = a.kind === 'vykaz' ? a.rows.find((r) => r.technology)?.technology : null;
      const technology = fromVykaz ?? recommendedTechnology(material, thickness);
      statements.push(
        env.DB.prepare(
          'INSERT INTO quote_items (quote_id, position, technology, length_m, thickness_cm, area_m2, price_per_m2) VALUES (?, 0, ?, ?, ?, ?, ?)',
        ).bind(quoteId, technology, itemLength, itemThickness, area, suggestedPricePerM2(technology, pricing, quote.region)),
      );
    } else {
      statements.push(
        env.DB.prepare('UPDATE quote_items SET length_m = ?, thickness_cm = ?, area_m2 = ? WHERE quote_id = ?').bind(itemLength, itemThickness, area, quoteId),
      );
    }
    sources.items = label;
  }

  if (Object.keys(fields).length === 0 && statements.length === 0) return;
  if (statements.length) await env.DB.batch(statements);
  await updateQuote(env, quoteId, { ...fields, field_sources: JSON.stringify(sources) });
}

export function parseSources(raw: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

// ─── 4. Automatické PDF ──────────────────────────────────────────────────────

/**
 * Nabídka z e-mailu, která má všechny údaje (a na nic se nečeká), dostane PDF
 * a stav „připraveno k odeslání“. Jinak se jen aktualizuje seznam chybějících údajů.
 */
export async function maybeAutoGenerate(env: Env, quoteId: number): Promise<void> {
  const quote = await getQuote(env, quoteId);
  if (!quote || !AI_SOURCES.includes(quote.source) || !['ceka_na_udaje', 'koncept'].includes(quote.status) || quote.pdf_key) return;
  const pending = await env.DB.prepare(`SELECT COUNT(*) AS n FROM quote_files WHERE quote_id = ? AND analysis LIKE '%"pending":true%'`)
    .bind(quoteId)
    .first<{ n: number }>();
  if (pending && pending.n > 0) return; // počkáme na zbylé přílohy

  const items = await getItems(env, quoteId);
  const missing = missingInputs(quote, items);
  await updateQuote(env, quoteId, {
    missing: JSON.stringify(missing),
    status: missing.length ? 'ceka_na_udaje' : quote.status,
    // Uložená doprava je jen pro přehled nabídek – po převzetí rozměrů ji přepočítáme.
    transport_price: computeTotals(quote, items).transport,
  });
  if (missing.length) return;
  await generateQuote(env, quoteId, { auto: true, createdBy: 'system' });
}
