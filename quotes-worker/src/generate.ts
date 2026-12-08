// Vygenerování PDF nabídky (HTML šablona → Browser Rendering → R2) a návrh
// průvodního e-mailu. Čísla v PDF počítá computeTotals(), AI píše jen text e-mailu.
//
// Verze: každé vygenerování se změněnými vstupy (otisk v quote_versions.input_hash)
// založí novou verzi s vlastním PDF (nabidky/<číslo>-v<n>.pdf) a případně
// vyplněným výkazem výměr. Beze změny se nová verze nezakládá. K e-mailu se
// přikládá quotes.email_version, a když není zvolená, poslední verze.

import puppeteer from '@cloudflare/puppeteer';
import { computeTotals, itemArea, variantsError, fingerprintHash, formatArea, formatCzk, formatNumber, nextDaySequence, quoteDayPrefix, quoteNumber } from '../../src/lib/quotes/calc';
import {
  QUOTE_AUTHOR,
  fillableVykazIds,
  isVykaz,
  parseFileAnalysis,
  technologyLabel,
  type Quote,
  type QuoteFile,
  type QuoteItem,
  type QuoteVersion,
  type TechnologyId,
  type VersionVykaz,
  versionVykazFiles,
} from '../../src/lib/quotes/model';
import { renderQuoteHtml } from '../../src/lib/quotes/template';
import { runJson, runText, str } from './ai';
import { getSystemPrompt } from './prompts';
import { getItems, getQuote, updateQuote } from './db';
import { nowIso, type Env } from './env';
import { fillVykaz } from './vykaz';

export class UserError extends Error {}

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Číslo nabídky se přidělí při prvním PDF a hned se zapíše (UNIQUE) – dvě
 * souběžná generování tak nedostanou stejné pořadí dne.
 */
async function assignNumber(env: Env, quote: Quote): Promise<string> {
  if (quote.number) return quote.number;
  const now = new Date();
  const prefix = quoteDayPrefix(now);
  for (let attempt = 0; attempt < 5; attempt++) {
    const { results } = await env.DB.prepare('SELECT number FROM quotes WHERE number LIKE ?').bind(`${prefix}-%`).all<{ number: string }>();
    const number = quoteNumber(now, nextDaySequence(prefix, results.map((r) => r.number)) + attempt, quote.city);
    try {
      const res = await env.DB.prepare('UPDATE quotes SET number = ? WHERE id = ? AND number IS NULL').bind(number, quote.id).run();
      if ((res.meta.changes ?? 0) > 0) return number;
      const current = await getQuote(env, quote.id);
      if (current?.number) return current.number;
    } catch (err) {
      if (!/UNIQUE/i.test(err instanceof Error ? err.message : String(err))) throw err;
    }
  }
  throw new Error('Nepodařilo se přidělit číslo nabídky.');
}

export async function renderPdf(env: Env, html: string): Promise<ArrayBuffer> {
  const browser = await puppeteer.launch(env.BROWSER);
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 30_000 });
    const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
    return pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) as ArrayBuffer;
  } finally {
    await browser.close();
  }
}

export async function getVersions(env: Env, quoteId: number): Promise<QuoteVersion[]> {
  const { results } = await env.DB.prepare('SELECT * FROM quote_versions WHERE quote_id = ? ORDER BY version DESC').bind(quoteId).all<QuoteVersion>();
  return results;
}

async function getFiles(env: Env, quoteId: number): Promise<QuoteFile[]> {
  const { results } = await env.DB.prepare('SELECT * FROM quote_files WHERE quote_id = ? ORDER BY created_at').bind(quoteId).all<QuoteFile>();
  return results;
}

function totalLabel(quote: Quote, items: QuoteItem[]): string {
  const totals = computeTotals(quote, items);
  return quote.mode === 'varianty' ? totals.variantTotals.map((t) => formatCzk(t)).join(' / ') : formatCzk(totals.total);
}

export interface GenerateResult {
  number: string;
  version: number;
  pdfKey: string;
  /** Vstupy se od poslední verze nezměnily – nová verze nevznikla. */
  unchanged: boolean;
  /** Kolik vyplněných výkazů vzniklo spolu s PDF. */
  vykazCount?: number;
}

interface GenerateOptions {
  auto?: boolean;
  createdBy?: string | null;
  force?: boolean;
  revision?: {
    note: string;
    sourceMessageId: number;
    expectedUpdatedAt: string;
    fields: Partial<Record<keyof Quote, unknown>>;
    items: QuoteItem[];
  };
}

export async function generateQuote(
  env: Env,
  id: number,
  opts: GenerateOptions = {},
): Promise<GenerateResult> {
  const stored = await getQuote(env, id);
  if (!stored) throw new UserError('Nabídka neexistuje.');
  if (opts.revision && stored.updated_at !== opts.revision.expectedUpdatedAt) {
    throw new UserError('Nabídka se během přípravy revize změnila.');
  }
  const quote = { ...stored, ...opts.revision?.fields } as Quote;
  const items = opts.revision?.items ?? await getItems(env, id);
  if (!quote.client_name.trim()) throw new UserError('Chybí jméno klienta.');
  if (items.length === 0) throw new UserError('Nabídka nemá žádnou položku (technologie + m²).');
  if (items.some((i) => !(itemArea(i) > 0) || !(i.price_per_m2 > 0))) {
    throw new UserError('Každá položka musí mít délku a tloušťku zdi (řeznou plochu) i cenu za m² větší než 0.');
  }
  const variants = variantsError(quote.mode, items);
  if (variants) throw new UserError(variants);

  const files = await getFiles(env, id);
  const vykazIds = fillableVykazIds(files);
  const hash = await fingerprintHash(quote, items, vykazIds);
  let [latest] = await getVersions(env, id);

  if (latest && latest.input_hash === hash && !opts.force && (await env.BUCKET.head(latest.pdf_key))) {
    return { number: quote.number ?? '', version: latest.version, pdfKey: latest.pdf_key, unchanged: true, vykazCount: versionVykazFiles(latest).length };
  }

  // Nabídka z doby před verzováním: dosavadní PDF zapíšeme jako verzi 1.
  if (!latest && quote.pdf_key && quote.number) {
    await env.DB.prepare(
      `INSERT INTO quote_versions (quote_id, version, pdf_key, vykaz_key, input_hash, total_label, created_at, created_by) VALUES (?, 1, ?, NULL, '', NULL, ?, NULL)`,
    )
      .bind(id, quote.pdf_key, quote.pdf_generated_at ?? nowIso())
      .run();
    [latest] = await getVersions(env, id);
  }

  const version = (latest?.version ?? 0) + 1;
  const number = await assignNumber(env, quote);
  const numbered = { ...quote, number };
  // Na PDF je vidět i verze, ať se při telefonátu s klientem ví, o které se mluví.
  const shown = { ...numbered, number: version > 1 ? `${number} (verze ${version})` : number };
  const pdf = await renderPdf(env, renderQuoteHtml(shown, items, new Date()));
  // Revize nesmí přepsat přílohy souběžného ručního generování.
  const artifactName = `${number}-v${version}${opts.revision ? `-${crypto.randomUUID()}` : ''}`;
  const pdfKey = `nabidky/${artifactName}.pdf`;
  await env.BUCKET.put(pdfKey, pdf, {
    httpMetadata: { contentType: 'application/pdf', contentDisposition: `inline; filename="${number}-v${version}.pdf"` },
  });

  // Přílohy vznikají společně: k PDF i vyplněný výkaz výměr (je-li na vstupu), ceny
  // z téže verze nabídky. Jestli jde k e-mailu, rozhoduje až odeslání. U variant
  // (klient si vybere jednu technologii) vznikne samostatný výkaz za každou variantu;
  // u kombinace jeden, kde má každý řádek cenu své technologie.
  const vykazFiles: VersionVykaz[] = [];
  // Víc výkazů v jedné poptávce je vzácné – vyplní se ten zaškrtnutý, jinak první.
  const vykazFile = files.find((f) => vykazIds.includes(f.id) && f.include_in_email === 1) ?? files.find((f) => vykazIds.includes(f.id));
  const vykazAnalysis = vykazFile ? parseFileAnalysis(vykazFile.analysis) : null;
  if (vykazFile && isVykaz(vykazAnalysis)) {
    const original = await env.BUCKET.get(vykazFile.r2_key);
    const data = original ? await original.arrayBuffer() : null;
    const thickness = quote.thickness_cm ?? vykazAnalysis.thicknessCm;
    const groups =
      quote.mode === 'varianty' && items.length > 1
        ? items.map((item) => ({ technology: item.technology as TechnologyId | null, items: [item] }))
        : [{ technology: null, items }];
    for (const [i, group] of groups.entries()) {
      const filled = data ? fillVykaz(data, vykazAnalysis, group.items, thickness) : null;
      if (!filled) continue;
      const key = `nabidky/${artifactName}-vykaz${groups.length > 1 ? `-${i + 1}` : ''}.xlsx`;
      await env.BUCKET.put(key, filled.data, { httpMetadata: { contentType: XLSX_TYPE } });
      vykazFiles.push({ key, technology: group.technology, fileId: vykazFile.id });
    }
  }

  // NULL otisk při souběžné úpravě zneplatní celou transakci.
  const inputHashValue = opts.revision ? '(SELECT CASE WHEN updated_at = ? THEN ? ELSE NULL END FROM quotes WHERE id = ?)' : '?';
  const insertVersion = env.DB.prepare(
    `INSERT INTO quote_versions (quote_id, version, pdf_key, vykaz_key, vykaz_files, input_hash, total_label, created_at, created_by, note, source_message_id)
     VALUES (?, ?, ?, ?, ?, ${inputHashValue}, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      version,
      pdfKey,
      vykazFiles[0]?.key ?? null,
      vykazFiles.length ? JSON.stringify(vykazFiles) : null,
      ...(opts.revision ? [opts.revision.expectedUpdatedAt, hash, id] : [hash]),
      totalLabel(quote, items),
      nowIso(),
      opts.createdBy ?? null,
      opts.revision?.note ?? null,
      opts.revision?.sourceMessageId ?? null,
    );

  const fields: Partial<Record<keyof Quote, unknown>> = {
    ...opts.revision?.fields,
    number,
    pdf_key: pdfKey,
    pdf_generated_at: nowIso(),
    status: opts.revision ? 'pripraveno' : quote.status === 'odeslano' || quote.status === 'prijato' ? quote.status : opts.auto ? 'pripraveno' : 'vygenerovano',
    missing: '[]',
  };
  // Text e-mailu navrhujeme jen poprvé – ruční úpravy nepřepisujeme. Předmět u nabídky
  // z e-mailu („Re: …“) zůstává, aby odpověď zůstala ve vlákně.
  if (!quote.email_body) {
    const text = await draftEmailText(env, numbered, items, opts.revision?.note);
    fields.email_body = text.email_body;
    fields.email_subject = quote.email_subject || text.email_subject;
  }
  if (opts.revision) {
    const entries = Object.entries({ ...fields, updated_at: nowIso() });
    await env.DB.batch([
      insertVersion,
      env.DB.prepare(`UPDATE quotes SET ${entries.map(([key]) => `${key} = ?`).join(', ')} WHERE id = ?`)
        .bind(...entries.map(([, value]) => value ?? null), id),
      env.DB.prepare('DELETE FROM quote_items WHERE quote_id = ?').bind(id),
      ...items.map((item) => env.DB.prepare(
        'INSERT INTO quote_items (quote_id, position, technology, length_m, thickness_cm, area_m2, price_per_m2) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).bind(id, item.position, item.technology, item.length_m ?? null, item.thickness_cm ?? null, item.area_m2, item.price_per_m2)),
    ]);
  } else {
    await insertVersion.run();
    await updateQuote(env, id, fields);
  }
  return { number, version, pdfKey, unchanged: false, vykazCount: vykazFiles.length };
}

/** Verze, která jde k e-mailu: zvolená (email_version), jinak poslední. */
export async function emailVersion(env: Env, quote: Quote): Promise<QuoteVersion | null> {
  const versions = await getVersions(env, quote.id);
  return versions.find((v) => v.version === quote.email_version) ?? versions[0] ?? null;
}

// ─── Průvodní e-mail ─────────────────────────────────────────────────────────

/** „36 m × 45 cm = 16,2 m² řezné plochy“, u ručně zadané plochy jen m². */
function scope(l: QuoteItem): string {
  return l.length_m && l.thickness_cm
    ? `${formatNumber(l.length_m)} m × ${formatNumber(l.thickness_cm)} cm = ${formatArea(l.area_m2)} řezné plochy`
    : `${formatArea(l.area_m2)} řezné plochy`;
}

function priceSummary(quote: Quote, items: QuoteItem[]): string {
  const totals = computeTotals(quote, items);
  if (quote.mode === 'varianty') {
    return totals.lines
      .map((l, i) => `- ${technologyLabel(l.technology)}: ${scope(l)} × ${formatCzk(l.price_per_m2)}/m², celkem ${formatCzk(totals.variantTotals[i])} včetně dopravy`)
      .join('\n');
  }
  const lines = totals.lines.map((l) => `- ${technologyLabel(l.technology)}: ${scope(l)} × ${formatCzk(l.price_per_m2)}/m² = ${formatCzk(l.workPrice)}`);
  return [...lines, `- Doprava: ${formatCzk(totals.transport)}`, `Celkem: ${formatCzk(totals.total)}`].join('\n');
}

export function fallbackEmail(quote: Quote, items: QuoteItem[], revisionSummary?: string): { email_subject: string; email_body: string } {
  const place = quote.site_name || quote.site_address || quote.city;
  return {
    email_subject: `Cenová nabídka ${quote.number ?? ''}${place ? ` – ${place}` : ''}`.trim(),
    email_body: [
      'Dobrý den,',
      '',
      `v příloze Vám posílám ${revisionSummary ? 'upravenou cenovou nabídku podle Vaší odpovědi' : 'cenovou nabídku'}${place ? ` na sanaci zdiva – ${place}` : ' na sanaci zdiva'}.`,
      '',
      priceSummary(quote, items),
      '',
      'Nejsme plátci DPH, uvedené ceny jsou konečné. Výslednou cenu potvrdíme po osobní prohlídce objektu; konečná částka se stanoví podle skutečně provedeného rozsahu prací.',
      '',
      'V případě zájmu nebo jakýchkoli dotazů se mi prosím ozvěte.',
      '',
      'S pozdravem',
      QUOTE_AUTHOR.name,
      'IZODIAMANT – sanace zdiva',
      '+420 737 017 012 · info@izodiamant.cz · izodiamant.cz',
    ].join('\n'),
  };
}

export async function draftEmailText(
  env: Env,
  quote: Quote,
  items: QuoteItem[],
  revisionSummary?: string,
): Promise<{ email_subject: string; email_body: string }> {
  const fallback = fallbackEmail(quote, items, revisionSummary);
  try {
    const raw = await runJson<{ subject?: unknown; body?: unknown }>(env, {
      task: 'text',
      prompt: 'email',
      quoteId: quote.id,
      system: await getSystemPrompt(env, 'email'),
      user: `${revisionSummary ? `Jde o upravenou nabídku podle odpovědi klienta: ${revisionSummary}\n` : ''}Klient: ${quote.client_name}
Místo: ${[quote.site_name, quote.site_address, quote.city].filter(Boolean).join(', ') || 'neuvedeno'}
Číslo nabídky: ${quote.number}
Režim: ${quote.mode === 'varianty' ? 'varianty (klient platí jen jednu z nich)' : 'kombinace technologií (položky se sčítají)'}
Ceny:
${priceSummary(quote, items)}${quote.intro?.trim() ? `\nÚvodní text v PDF (e-mail mu nesmí odporovat, neopakuj ho): ${quote.intro.trim()}` : ''}`,
    });
    const subject = str(raw.subject, 200);
    const body = str(raw.body, 5000);
    if (!subject || !body) return fallback;
    return { email_subject: subject, email_body: body };
  } catch (err) {
    console.warn('Návrh e-mailu přes AI selhal, použije se šablona:', err instanceof Error ? err.message : err);
    return fallback;
  }
}

// ─── Přeformulování textu do PDF ─────────────────────────────────────────────

/**
 * Z hrubého textu od majitele (např. ústní domluva) udělá odstavec do PDF.
 * Do kontextu dostane údaje nabídky a vypočtené ceny, ale žádná čísla si nesmí
 * přidat ani změnit – ceny počítá computeTotals(), AI jen formuluje.
 */
export async function rewriteIntro(env: Env, quote: Quote, items: QuoteItem[], draft: string): Promise<string> {
  const text = await runText(env, {
    task: 'text',
    prompt: 'intro',
    quoteId: quote.id,
    maxTokens: 1500,
    system: await getSystemPrompt(env, 'intro'),
    user: `Hrubý text od majitele:
${draft}

Údaje nabídky:
Klient: ${quote.client_name}
Místo: ${[quote.site_name, quote.site_address, quote.city].filter(Boolean).join(', ') || 'neuvedeno'}
Režim: ${quote.mode === 'varianty' ? 'varianty (zákazník platí jen jednu z nich)' : 'kombinace technologií (položky se sčítají)'}
Ceny (počítá aplikace):
${priceSummary(quote, items)}${quote.note?.trim() ? `\nInterní poznámka (jen kontext, nepřepisovat do textu): ${quote.note.trim()}` : ''}`,
  });
  // Modely občas obalí odpověď do uvozovek nebo ```.
  const clean = text.replace(/^```\w*\n?|```$/g, '').trim().replace(/^[„"“](.*)[“"”]$/s, '$1').trim();
  const result = str(clean, 1500);
  if (!result) throw new Error('AI nevrátila žádný text.');
  return result;
}
