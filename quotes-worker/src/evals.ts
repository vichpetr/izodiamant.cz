// Testovací sada pro čtení výkresů a výkazů (Langfuse datasets + experimenty).
//
// 1. Admin u přečtené přílohy klikne „Do testovací sady“: do datasetu se uloží odkaz
//    na soubor v R2 (vstup) a údaje, které v nabídce potvrdil člověk (očekávaný výstup).
//    Do Langfuse nejde obsah souboru ani údaje klienta – jen klíč souboru a rozměry.
// 2. „Spustit experiment“ zařadí každou položku sady do fronty. Úloha soubor znovu
//    přečte (případně jiným modelem), nic neukládá do D1 a výsledek pošle do Langfuse
//    jako trasu experimentu (OTLP atributy langfuse.experiment.*) se skóre shody.
//
// Experimenty v Langfuse: https://langfuse.com/integrations/native/opentelemetry/experiments
// (starý endpoint dataset-run-items Langfuse Cloud zrušil 16. 11. 2026).

import { isSpreadsheet, type PlanAnalysis, type VykazAnalysis } from '../../src/lib/quotes/model';
import { itemArea } from '../../src/lib/quotes/calc';
import { UserError } from './generate';
import { getFile, getItems, getQuote } from './db';
import type { Env, Job } from './env';
import { clip, flushLangfuse, langfuseAuthHeader, langfuseBaseUrl, langfuseEnabled, maskPersonalData, sendScores, withTrace } from './langfuse';
import { analyzePlan } from './plans';
import { analyzeVykaz } from './vykaz';

export const DATASET_NAME = 'izodiamant-cteni-podkladu';
/** Tolerance shody čísel (délka, tloušťka, plocha). */
const TOLERANCE = 0.05;
const MAX_ITEMS_PER_RUN = 50;

export interface EvalInput {
  fileKey: string;
  filename: string;
  contentType: string;
  kind: 'plan' | 'vykaz';
  hint: string | null;
}

export interface EvalExpected {
  lengthM: number | null;
  thicknessCm: number | null;
  areaM2: number | null;
  material: string | null;
}

export type EvalJob = Extract<Job, { type: 'eval' }>;

async function api<T>(env: Env, path: string, init: RequestInit = {}): Promise<{ status: number; data: T | null }> {
  const res = await fetch(`${langfuseBaseUrl(env)}/api/public${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', authorization: langfuseAuthHeader(env), ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => null)) as T | null;
  return { status: res.status, data };
}

function requireLangfuse(env: Env) {
  if (!langfuseEnabled(env)) throw new UserError('Langfuse není nastavený (chybí secrets LANGFUSE_PUBLIC_KEY / LANGFUSE_SECRET_KEY).');
}

/** Id datasetu; když ještě neexistuje, založí ho. */
async function ensureDataset(env: Env): Promise<string> {
  const found = await api<{ id?: string }>(env, `/v2/datasets/${encodeURIComponent(DATASET_NAME)}`);
  if (found.status === 200 && found.data?.id) return found.data.id;
  const created = await api<{ id?: string; message?: string }>(env, '/v2/datasets', {
    method: 'POST',
    body: JSON.stringify({
      name: DATASET_NAME,
      description: 'Výkresy a výkazy výměr s rozměry potvrzenými člověkem v nabídce (izodiamant.cz /sprava).',
    }),
  });
  if (!created.data?.id) throw new UserError(`Testovací sadu se nepodařilo založit (Langfuse ${created.status}).`);
  return created.data.id;
}

/** Očekávané hodnoty = to, co je teď v nabídce (potvrdil člověk), ne návrh AI. */
async function expectedFromQuote(env: Env, quoteId: number): Promise<EvalExpected> {
  const quote = await getQuote(env, quoteId);
  if (!quote) throw new UserError('Nabídka neexistuje.');
  const items = await getItems(env, quoteId);
  const area = items.reduce((sum, i) => sum + (itemArea(i) || 0), 0);
  return {
    lengthM: quote.length_m ?? null,
    thicknessCm: quote.thickness_cm ?? null,
    areaM2: area > 0 ? Math.round(area * 100) / 100 : null,
    material: quote.material ?? null,
  };
}

/** Přidá (nebo aktualizuje) přílohu jako položku testovací sady. */
export async function addDatasetItem(env: Env, fileId: number): Promise<{ id: string; expected: EvalExpected }> {
  requireLangfuse(env);
  const file = await getFile(env, fileId);
  if (!file) throw new UserError('Soubor neexistuje.');
  const expected = await expectedFromQuote(env, file.quote_id);
  if (expected.lengthM === null && expected.thicknessCm === null && expected.areaM2 === null) {
    throw new UserError('Nabídka zatím nemá rozměry – nejdřív je v kroku 2 doplňte nebo potvrďte.');
  }
  await ensureDataset(env);
  const id = `soubor-${env.ENVIRONMENT}-${file.id}`;
  const input: EvalInput = {
    fileKey: file.r2_key,
    filename: maskPersonalData(file.filename),
    contentType: file.content_type,
    kind: isSpreadsheet(file) ? 'vykaz' : 'plan',
    hint: null,
  };
  const res = await api<{ id?: string }>(env, '/dataset-items', {
    method: 'POST',
    body: JSON.stringify({ id, datasetName: DATASET_NAME, input, expectedOutput: expected, metadata: { environment: env.ENVIRONMENT } }),
  });
  if (res.status >= 300) throw new UserError(`Položku se nepodařilo uložit (Langfuse ${res.status}).`);
  return { id, expected };
}

interface DatasetItem {
  id: string;
  input: EvalInput;
  expectedOutput: EvalExpected;
  status?: string;
  metadata?: { environment?: string } | null;
}

/**
 * Zařadí experiment: každá aktivní položka sady z tohoto prostředí = jedna úloha ve frontě.
 * `model` přepíše AI_EXTRACT_MODEL (např. "zen:claude-sonnet-5"), jinak platí aktuální.
 */
export async function startExperiment(env: Env, opts: { name?: string | null; model?: string | null }): Promise<{ runName: string; queued: number }> {
  requireLangfuse(env);
  const model = opts.model?.trim() || null;
  if (model && !/^(zen|anthropic|cf|or):[\w@./:-]+$/.test(model)) throw new UserError('Model zadejte ve tvaru zen:…, anthropic:…, or:… nebo cf:….');
  const datasetId = await ensureDataset(env);
  const res = await api<{ data?: DatasetItem[] }>(env, `/dataset-items?datasetName=${encodeURIComponent(DATASET_NAME)}&page=1&limit=${MAX_ITEMS_PER_RUN}`);
  const items = (res.data?.data ?? []).filter(
    (i) => i.status !== 'ARCHIVED' && i.input?.fileKey && (i.metadata?.environment ?? env.ENVIRONMENT) === env.ENVIRONMENT,
  );
  if (items.length === 0) throw new UserError('Testovací sada je prázdná – přidejte přílohy tlačítkem „Do testovací sady“.');

  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const runName = (opts.name?.trim() || `${model ?? env.AI_EXTRACT_MODEL} · ${stamp}`).slice(0, 120);
  const runId = crypto.randomUUID();
  await env.JOBS.sendBatch(
    items.map((item) => ({ body: { type: 'eval', run: { id: runId, name: runName, datasetId }, model, item: { id: item.id, input: item.input, expectedOutput: item.expectedOutput } } satisfies Job })),
  );
  return { runName, queued: items.length };
}

/** Podíl shodných údajů (0–1): čísla v toleranci 5 %, materiál přesně. Prázdná očekávání se nepočítají. */
export function matchScore(expected: EvalExpected, actual: EvalExpected): { value: number; details: Record<string, boolean> } {
  const details: Record<string, boolean> = {};
  const near = (e: number, a: number | null) => a !== null && Math.abs(a - e) <= Math.max(Math.abs(e) * TOLERANCE, 0.01);
  for (const key of ['lengthM', 'thicknessCm', 'areaM2'] as const) {
    const e = expected[key];
    if (e !== null && e !== undefined) details[key] = near(e, actual[key]);
  }
  if (expected.material) details.material = actual.material === expected.material;
  const checks = Object.values(details);
  return { value: checks.length ? checks.filter(Boolean).length / checks.length : 0, details };
}

function actualFrom(a: PlanAnalysis | VykazAnalysis): EvalExpected {
  if (a.kind === 'vykaz') {
    const area = a.rows.reduce((sum, r) => sum + (r.areaM2 ?? 0), 0);
    return {
      lengthM: a.lengthM ?? null,
      thicknessCm: a.thicknessCm ?? null,
      areaM2: a.areaM2 ?? (area > 0 ? Math.round(area * 100) / 100 : null),
      material: a.material ?? null,
    };
  }
  return { lengthM: a.lengthM, thicknessCm: a.thicknessCm, areaM2: a.areaM2, material: a.material };
}

/** Jedna položka experimentu (z fronty): přečte soubor, nic neukládá, výsledek a skóre do Langfuse. */
export async function runEvalJob(env: Env, job: EvalJob): Promise<void> {
  const { item, run } = job;
  const runEnv: Env = job.model ? { ...env, AI_EXTRACT_MODEL: job.model } : env;
  let rootSpanId = '';
  let traceId = '';
  let actual: EvalExpected | null = null;
  try {
    await withTrace(
      runEnv,
      {
        name: `experiment · ${run.name}`,
        newRoot: true,
        tags: ['experiment'],
        input: item.input,
        attributes: {
          'langfuse.experiment.id': run.id,
          'langfuse.experiment.name': run.name,
          'langfuse.experiment.dataset.id': run.datasetId,
          'langfuse.experiment.item.id': item.id,
          'langfuse.experiment.item.expected_output': JSON.stringify(item.expectedOutput),
          'langfuse.experiment.metadata.model': job.model ?? env.AI_EXTRACT_MODEL,
        },
      },
      async (trace) => {
        traceId = trace.traceId;
        rootSpanId = trace.spanId;
        trace.root.attributes['langfuse.experiment.item.root_observation_id'] = trace.spanId;
        const object = await env.BUCKET.get(item.input.fileKey);
        if (!object) throw new Error('Soubor v úložišti chybí (smazaná nabídka?).');
        const file = { name: item.input.filename, type: item.input.contentType, data: await object.arrayBuffer() };
        const analysis = item.input.kind === 'vykaz' ? await analyzeVykaz(runEnv, file, item.input.hint, null) : await analyzePlan(runEnv, file, item.input.hint, null);
        actual = actualFrom(analysis);
        return actual;
      },
      (result) => clip(JSON.stringify(result)),
    );
  } catch (err) {
    console.warn('Experiment – položka selhala:', err instanceof Error ? err.message : err);
  }
  await flushLangfuse(env);
  if (!traceId) return;
  const score = actual ? matchScore(item.expectedOutput, actual) : { value: 0, details: {} };
  await sendScores(env, [
    {
      id: `${run.id}-${item.id}-shoda`,
      name: 'eval_shoda',
      value: score.value,
      traceId,
      observationId: rootSpanId,
      comment: actual ? JSON.stringify(score.details) : 'čtení selhalo',
    },
  ]);
}
