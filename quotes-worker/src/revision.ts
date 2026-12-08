import { missingInputs } from '../../src/lib/quotes/calc';
import { setNextStep } from '../../src/lib/quotes/followup';
import { quoteDimensions, quoteItems, quoteLocation, quoteTransport } from '../../src/lib/quotes/inputs';
import { logEvent } from '../../src/lib/quotes/jobs';
import { isTechnology, type Quote, type QuoteVersion } from '../../src/lib/quotes/model';
import { loadPricing, siteConditions } from '../../src/lib/quotes/pricing';
import { runJson, str } from './ai';
import { acquireLock, getItems, getQuote, releaseLock } from './db';
import { nowIso, type Env } from './env';
import { generateQuote } from './generate';
import { getSystemPrompt } from './prompts';

interface RevisionResponse {
  changes?: { lengthM?: unknown; thicknessCm?: unknown; material?: unknown; technologies?: unknown; siteAddress?: unknown; city?: unknown };
  summary?: unknown;
}

type DraftFields = Partial<Record<keyof Quote, unknown>>;

async function revisionVersion(env: Env, quoteId: number, messageId: number): Promise<QuoteVersion | null> {
  return env.DB.prepare('SELECT * FROM quote_versions WHERE quote_id = ? AND source_message_id = ?')
    .bind(quoteId, messageId).first<QuoteVersion>();
}

const REVISION_STEP = /^Zkontrolovat a poslat upravenou nabídku \(verze (\d+)\)$/;

export function revisionStep(version: number): string {
  return `Zkontrolovat a poslat upravenou nabídku (verze ${version})`;
}

/** Po odeslání verze N už krok „poslat upravenou nabídku (verze ≤ N)“ nemá co dělat v Dnes udělat. */
export async function clearRevisionStep(env: Env, jobId: number, sentVersion: number): Promise<void> {
  const job = await env.DB.prepare('SELECT next_step FROM jobs WHERE id = ?').bind(jobId).first<{ next_step: string | null }>();
  const step = job?.next_step?.match(REVISION_STEP);
  if (step && Number(step[1]) <= sentVersion) await setNextStep(env.DB, jobId, null, null, 'system');
}

async function finishRevision(env: Env, quote: Quote, version: QuoteVersion): Promise<void> {
  // Retry nesmí po pozdějším odeslání znovu otevřít dokončený krok.
  const done = quote.job_id ? await env.DB.prepare(
    `SELECT id FROM job_events WHERE job_id = ? AND type = 'quote_revision' AND json_extract(payload, '$.quoteId') = ? AND json_extract(payload, '$.version') = ?`,
  ).bind(quote.job_id, quote.id, version.version).first() : null;
  if (done || version.sent_at) return;
  const latest = await env.DB.prepare('SELECT version, sent_at FROM quote_versions WHERE quote_id = ? ORDER BY version DESC LIMIT 1')
    .bind(quote.id).first<{ version: number; sent_at: string | null }>();
  if (latest?.version !== version.version || latest.sent_at) return;
  if (quote.job_id) {
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });
    await setNextStep(env.DB, quote.job_id, revisionStep(version.version), `${today}T06:00:00.000Z`, 'system');
    await logEvent(env.DB, quote.job_id, 'quote_revision', { quoteId: quote.id, version: version.version, summary: version.note, sourceMessageId: version.source_message_id }, 'system');
  }
}

export async function reviseQuoteFromReply(env: Env, quoteId: number, messageId: number, text: string): Promise<void> {
  const initial = await getQuote(env, quoteId);
  if (!initial || !['pripraveno', 'vygenerovano', 'odeslano'].includes(initial.status)) return;
  const pdf = await env.DB.prepare('SELECT id FROM quote_versions WHERE quote_id = ? LIMIT 1').bind(quoteId).first();
  if (!pdf) return;
  const lock = `quote_revision:${quoteId}`;
  if (!await acquireLock(env, lock, 10 * 60_000)) return;
  try {
    const quote = await getQuote(env, quoteId);
    if (!quote || !['pripraveno', 'vygenerovano', 'odeslano'].includes(quote.status)) return;
    const existing = await revisionVersion(env, quoteId, messageId);
    if (existing) {
      await finishRevision(env, quote, existing);
      return;
    }
    const items = await getItems(env, quoteId);
    const response = await runJson<RevisionResponse>(env, {
      task: 'extract', prompt: 'revize', quoteId,
      system: await getSystemPrompt(env, 'revize'),
      user: JSON.stringify({
        current: {
          siteAddress: quote.site_address, city: quote.city, material: quote.material,
          thicknessCm: quote.thickness_cm, lengthM: quote.length_m, mode: quote.mode,
          items: items.map((item) => ({ technology: item.technology, lengthM: item.length_m, thicknessCm: item.thickness_cm })),
        },
        reply: text.slice(0, 20_000),
      }),
    });
    const changes = response?.changes;
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return;
    const dimensions = quoteDimensions(changes);
    const fields: DraftFields = {};
    if (dimensions.lengthM !== null && dimensions.lengthM !== quote.length_m) fields.length_m = dimensions.lengthM;
    if (dimensions.thicknessCm !== null && dimensions.thicknessCm !== quote.thickness_cm) fields.thickness_cm = dimensions.thicknessCm;
    if (dimensions.material !== null && dimensions.material !== quote.material) fields.material = dimensions.material;
    const siteAddress = str(changes.siteAddress, 200);
    const city = str(changes.city, 80);
    if (siteAddress && siteAddress !== quote.site_address) fields.site_address = siteAddress;
    if (city && city !== quote.city) fields.city = city;
    let technologies = [...new Set(items.map((item) => item.technology))];
    const requested = changes.technologies;
    const validTechnologies = Array.isArray(requested) && requested.length > 0 && requested.every(isTechnology);
    let technologiesChanged = false;
    if (validTechnologies) {
      const unique = [...new Set(requested)];
      if (unique.length !== technologies.length || unique.some((tech) => !technologies.includes(tech))) {
        technologies = unique;
        technologiesChanged = true;
        fields.mode = technologies.length > 1 ? 'varianty' : 'kombinace';
      }
    }
    if (!Object.keys(fields).length && !technologiesChanged) return;
    const pricing = await loadPricing(env.DB);
    const updated = { ...quote, ...fields } as Quote;
    const locationChanged = fields.site_address !== undefined || fields.city !== undefined;
    if (locationChanged) Object.assign(fields, quoteLocation(pricing, updated.site_address, updated.city));
    if (technologiesChanged) fields.conditions = JSON.stringify(siteConditions(pricing, technologies));
    Object.assign(updated, fields);
    const changed = { length: fields.length_m !== undefined, thickness: fields.thickness_cm !== undefined };
    if (changed.length && quote.mode === 'kombinace' && items.length > 1
      && (technologies.length < items.length || items.some((item) => item.length_m !== quote.length_m))) {
      throw new Error('Změnu celkové délky u členěné nabídky musí upřesnit majitel.');
    }
    const revisedItems = changed.length || changed.thickness || technologiesChanged
      ? quoteItems({ lengthM: updated.length_m, thicknessCm: updated.thickness_cm }, technologies, pricing, updated.region, items, changed)
      : items;
    fields.transport_price = quoteTransport(updated, revisedItems);
    fields.missing = JSON.stringify(missingInputs(updated, revisedItems));
    let sources: Record<string, string> = {};
    try { sources = JSON.parse(quote.field_sources ?? '{}'); } catch {}
    if (!sources || typeof sources !== 'object' || Array.isArray(sources)) sources = {};
    for (const key of Object.keys(fields)) if (key !== 'missing') sources[key] = 'odpověď klienta';
    if (changed.length || changed.thickness || technologiesChanged) sources.items = 'odpověď klienta';
    fields.field_sources = JSON.stringify(sources);
    fields.email_body = null;
    fields.email_version = null;
    fields.updated_at = nowIso();
    const summary = str(response.summary, 500) ?? 'Klient požádal o úpravu údajů nabídky';
    await generateQuote(env, quoteId, {
      auto: true, createdBy: 'system',
      revision: { note: summary, sourceMessageId: messageId, fields, items: revisedItems, expectedUpdatedAt: quote.updated_at },
    });
    const version = await revisionVersion(env, quoteId, messageId);
    const generated = await getQuote(env, quoteId);
    if (version && generated) await finishRevision(env, generated, version);
  } finally {
    await releaseLock(env, lock);
  }
}
