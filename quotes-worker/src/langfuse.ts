// Trasování LLM volání do Langfuse (https://langfuse.com) přes OpenTelemetry.
//
// Bez knihovny: Langfuse přijímá OTLP/HTTP JSON na /api/public/otel/v1/traces, takže
// spany skládáme sami a posíláme fetchem. Oficiální SDK stojí na Node.js NodeSDK, ve
// Workers není podporované.
//
// Spany se během požadavku jen sbírají do paměti. Odešle je flushLangfuse(), kterou
// volají handlery v index.ts přes ctx.waitUntil (fetch, cron) nebo na konci dávky (queue).
// Bez secretů LANGFUSE_PUBLIC_KEY + LANGFUSE_SECRET_KEY se nic nesbírá ani neposílá.
// Chyba exportu se jen zaloguje – trasování nesmí shodit samotnou úlohu.
//
// Ochrana osobních údajů (LANGFUSE_CAPTURE_IO):
//   masked (výchozí) – vstupy a výstupy se posílají, ale e-maily a telefonní čísla
//                      se nahradí značkou [e-mail] / [telefon]
//   full             – posílá se vše beze změny (jen na preview s testovacími daty)
//   none             – žádný obsah, jen model, tokeny, doba a chyba

import { AsyncLocalStorage } from 'node:async_hooks';
import type { Env } from './env';

const DEFAULT_BASE_URL = 'https://cloud.langfuse.com';
const EXPORT_TIMEOUT_MS = 5000;
/** Langfuse ukládá vstup/výstup jako text – dlouhé texty z PDF zkrátíme. */
const MAX_TEXT = 20_000;
/** Pojistka proti rostoucí paměti, kdyby se flush dlouho nevolal. */
const MAX_PENDING = 500;

type AttrValue = string | number | boolean | string[] | null | undefined;

interface OtlpSpan {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: number;
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  attributes: { key: string; value: Record<string, unknown> }[];
  status: { code: number; message?: string };
}

/** Stav celé trasy sdílený všemi jejími spany. */
interface TraceRoot {
  /** Kořen se odešle, jen když pod ním proběhlo aspoň jedno volání modelu. */
  used: boolean;
  attributes: Record<string, AttrValue>;
  tags: Set<string>;
}

export interface TraceContext {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  startMs: number;
  root: TraceRoot;
  /** Atributy jen tohoto spanu (vstup, metadata). */
  spanAttributes: Record<string, AttrValue>;
}

/** Aktuální pracovní postup (zpráva ze schránky, příloha, akce v adminu) – volání AI se k němu připojí. */
const current = new AsyncLocalStorage<TraceContext>();

export interface GenerationRecord {
  name: string;
  model: string;
  provider: string;
  input: unknown;
  output?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  /** Cena v USD od poskytovatele; jinak ji Langfuse dopočítá podle modelu. */
  costUsd?: number | null;
  startMs: number;
  endMs: number;
  error?: string | null;
  modelParameters?: Record<string, unknown>;
  metadata?: Record<string, AttrValue>;
}

let pending: OtlpSpan[] = [];

export type CaptureMode = 'masked' | 'full' | 'none';

export function captureMode(env: Env): CaptureMode {
  const mode = env.LANGFUSE_CAPTURE_IO?.trim().toLowerCase();
  return mode === 'full' || mode === 'none' ? mode : 'masked';
}

const EMAIL_RE = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
// Česká a slovenská čísla: volitelná předvolba +420/+421/00420, pak 9 číslic po skupinách.
const PHONE_RE = /(?<!\d|\d[.,\s-])(?:(?:\+|00)42[01][\s-]?)?(?:\d{3}[\s-]?){2}\d{3}(?!\d|[.,\s-]\d)/g;

/** Skryje e-mailové adresy a telefonní čísla (jména a adresy staveb zůstávají – potřebujeme je k ladění). */
export function maskPersonalData(text: string): string {
  return text.replace(EMAIL_RE, '[e-mail]').replace(PHONE_RE, '[telefon]');
}

export function langfuseEnabled(env: Env): boolean {
  return Boolean(env.LANGFUSE_PUBLIC_KEY && env.LANGFUSE_SECRET_KEY);
}

function randomHex(bytes: number): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

const nanos = (ms: number) => `${BigInt(Math.round(ms)) * 1_000_000n}`;

export function clip(text: string, max = MAX_TEXT): string {
  return text.length > max ? `${text.slice(0, max)}… [zkráceno z ${text.length} znaků]` : text;
}

function toJson(value: unknown): string {
  return typeof value === 'string' ? clip(value) : clip(JSON.stringify(value));
}

/** Obsah (vstup, výstup, chybová hláška) podle režimu LANGFUSE_CAPTURE_IO; undefined = neposílat. */
function content(env: Env, value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  const mode = captureMode(env);
  if (mode === 'none') return undefined;
  const text = toJson(value);
  return mode === 'full' ? text : maskPersonalData(text);
}

function statusMessage(env: Env, error: string): string {
  return captureMode(env) === 'full' ? clip(error, 1000) : maskPersonalData(clip(error, 1000));
}

function otlpValue(value: Exclude<AttrValue, null | undefined>): Record<string, unknown> {
  if (Array.isArray(value)) return { arrayValue: { values: value.map((v) => ({ stringValue: v })) } };
  if (typeof value === 'boolean') return { boolValue: value };
  if (typeof value === 'number') return Number.isInteger(value) ? { intValue: String(value) } : { doubleValue: value };
  return { stringValue: value };
}

function otlpAttributes(attrs: Record<string, AttrValue>): OtlpSpan['attributes'] {
  return Object.entries(attrs)
    .filter((entry): entry is [string, Exclude<AttrValue, null | undefined>] => entry[1] !== null && entry[1] !== undefined)
    .map(([key, value]) => ({ key, value: otlpValue(value) }));
}

function push(span: OtlpSpan) {
  if (pending.length >= MAX_PENDING) pending.shift();
  pending.push(span);
}

/** Atributy společné celé trase – Langfuse je chce na každém spanu, aby šly filtrovat. */
function traceAttributes(env: Env, trace: TraceContext): Record<string, AttrValue> {
  const tags = [...trace.root.tags];
  return {
    'langfuse.environment': env.ENVIRONMENT || 'default',
    ...trace.root.attributes,
    'langfuse.trace.tags': tags.length ? tags : undefined,
  };
}

type TraceOpts = {
  name: string;
  sessionId?: string | null;
  tags?: string[];
  input?: unknown;
  metadata?: Record<string, AttrValue>;
  /** Další atributy celé trasy (např. langfuse.experiment.*) – propíšou se na všechny spany. */
  attributes?: Record<string, AttrValue>;
  /** Nová trasa i uvnitř withTrace() (experiment: jedna trasa na položku sady). */
  newRoot?: boolean;
};

/**
 * Založí span. Běží-li uvnitř withTrace(), připojí se pod aktuální pracovní postup
 * (stejná trasa), jinak založí novou trasu. `sessionId` seskupí trasy jedné nabídky,
 * `tags` umožní filtrovat podle úlohy.
 */
export function startTrace(env: Env, opts: TraceOpts): TraceContext {
  const parent = opts.newRoot ? undefined : current.getStore();
  const spanAttributes: Record<string, AttrValue> = {};
  if (parent) {
    for (const tag of opts.tags ?? []) parent.root.tags.add(tag);
    if (opts.sessionId) setTraceSession(parent, opts.sessionId);
    for (const [k, v] of Object.entries(opts.metadata ?? {})) spanAttributes[`langfuse.observation.metadata.${k}`] = v;
    if (langfuseEnabled(env)) spanAttributes['langfuse.observation.input'] = content(env, opts.input);
    return { traceId: parent.traceId, spanId: randomHex(8), parentSpanId: parent.spanId, name: opts.name, startMs: Date.now(), root: parent.root, spanAttributes };
  }
  const attributes: Record<string, AttrValue> = {
    'langfuse.trace.name': opts.name,
    'langfuse.session.id': opts.sessionId ?? undefined,
    ...opts.attributes,
  };
  for (const [k, v] of Object.entries(opts.metadata ?? {})) attributes[`langfuse.trace.metadata.${k}`] = v;
  if (langfuseEnabled(env)) {
    spanAttributes['langfuse.trace.input'] = content(env, opts.input);
    spanAttributes['langfuse.observation.input'] = spanAttributes['langfuse.trace.input'];
  }
  return {
    traceId: randomHex(16),
    spanId: randomHex(8),
    name: opts.name,
    startMs: Date.now(),
    root: { used: false, attributes, tags: new Set(opts.tags ?? []) },
    spanAttributes,
  };
}

/** Doplní trase session (nabídku), když ji ještě nemá – např. po založení nabídky z e-mailu. */
export function setTraceSession(trace: TraceContext, sessionId: string): void {
  if (!trace.root.attributes['langfuse.session.id']) trace.root.attributes['langfuse.session.id'] = sessionId;
}

/** Aktuální pracovní postup, nebo undefined mimo withTrace(). */
export function currentTrace(): TraceContext | undefined {
  return current.getStore();
}

/** Uzavře span a zařadí ho k odeslání. Kořen bez jediného volání modelu se zahodí. */
export function endTrace(env: Env, trace: TraceContext, result: { output?: unknown; error?: string | null } = {}): void {
  if (!langfuseEnabled(env)) return;
  const isRoot = !trace.parentSpanId;
  if (isRoot && !trace.root.used) return;
  trace.root.used = true;
  const attrs: Record<string, AttrValue> = {
    ...traceAttributes(env, trace),
    ...trace.spanAttributes,
    'langfuse.observation.type': 'span',
    'langfuse.observation.output': content(env, result.output),
    ...(isRoot ? { 'langfuse.trace.output': content(env, result.output) } : {}),
  };
  if (result.error) {
    attrs['langfuse.observation.level'] = 'ERROR';
    attrs['langfuse.observation.status_message'] = statusMessage(env, result.error);
  }
  push({
    traceId: trace.traceId,
    spanId: trace.spanId,
    parentSpanId: trace.parentSpanId,
    name: trace.name,
    kind: 1,
    startTimeUnixNano: nanos(trace.startMs),
    endTimeUnixNano: nanos(Date.now()),
    attributes: otlpAttributes(attrs),
    status: result.error ? { code: 2, message: statusMessage(env, result.error) } : { code: 1 },
  });
}

/**
 * Spustí pracovní postup jako jednu trasu: všechna volání AI uvnitř `fn` (i zanořená)
 * budou pod ní. Postup bez volání AI se do Langfuse neposílá.
 */
export async function withTrace<T>(
  env: Env,
  opts: TraceOpts,
  fn: (trace: TraceContext) => Promise<T>,
  output?: (result: T) => unknown,
): Promise<T> {
  const trace = startTrace(env, opts);
  return current.run(trace, async () => {
    try {
      const result = await fn(trace);
      endTrace(env, trace, { output: output?.(result) });
      return result;
    } catch (err) {
      endTrace(env, trace, { error: err instanceof Error ? err.message : String(err) });
      throw err;
    }
  });
}

/** Jedno volání modelu jako „generation“ pod danou trasou. */
export function recordGeneration(env: Env, trace: TraceContext, g: GenerationRecord): void {
  if (!langfuseEnabled(env)) return;
  trace.root.used = true;
  const usage: Record<string, number> = {};
  if (g.inputTokens != null) usage.input = g.inputTokens;
  if (g.outputTokens != null) usage.output = g.outputTokens;
  const attrs: Record<string, AttrValue> = {
    ...traceAttributes(env, trace),
    'langfuse.observation.type': 'generation',
    'langfuse.observation.model.name': g.model,
    'langfuse.observation.input': content(env, g.input),
    'langfuse.observation.output': content(env, g.output),
    'langfuse.observation.usage_details': Object.keys(usage).length ? JSON.stringify(usage) : undefined,
    'langfuse.observation.cost_details': g.costUsd != null ? JSON.stringify({ total: g.costUsd }) : undefined,
    'langfuse.observation.model.parameters': g.modelParameters ? JSON.stringify(g.modelParameters) : undefined,
    'langfuse.observation.metadata.provider': g.provider,
  };
  for (const [k, v] of Object.entries(g.metadata ?? {})) attrs[`langfuse.observation.metadata.${k}`] = v;
  if (g.error) {
    attrs['langfuse.observation.level'] = 'ERROR';
    attrs['langfuse.observation.status_message'] = statusMessage(env, g.error);
  }
  push({
    traceId: trace.traceId,
    spanId: randomHex(8),
    parentSpanId: trace.spanId,
    name: g.name,
    kind: 3, // CLIENT
    startTimeUnixNano: nanos(g.startMs),
    endTimeUnixNano: nanos(g.endMs),
    attributes: otlpAttributes(attrs),
    status: g.error ? { code: 2, message: statusMessage(env, g.error) } : { code: 1 },
  });
}

export function langfuseBaseUrl(env: Env): string {
  return (env.LANGFUSE_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '');
}

export function langfuseAuthHeader(env: Env): string {
  return `Basic ${btoa(`${env.LANGFUSE_PUBLIC_KEY}:${env.LANGFUSE_SECRET_KEY}`)}`;
}

/** Odešle nasbírané spany. Volat přes ctx.waitUntil nebo await na konci úlohy. */
export async function flushLangfuse(env: Env): Promise<void> {
  if (!langfuseEnabled(env) || pending.length === 0) {
    pending = [];
    return;
  }
  const spans = pending;
  pending = [];
  try {
    const res = await fetch(`${langfuseBaseUrl(env)}/api/public/otel/v1/traces`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: langfuseAuthHeader(env),
        // Bez této hlavičky Langfuse zpracovává data se zpožděním až 10 minut.
        'x-langfuse-ingestion-version': '4',
      },
      body: JSON.stringify({
        resourceSpans: [
          {
            resource: { attributes: otlpAttributes({ 'service.name': 'izodiamant-quotes', 'deployment.environment.name': env.ENVIRONMENT }) },
            scopeSpans: [{ scope: { name: 'izodiamant-quotes-ai' }, spans }],
          },
        ],
      }),
      signal: AbortSignal.timeout(EXPORT_TIMEOUT_MS),
    });
    if (!res.ok) console.warn(`Langfuse export selhal: ${res.status} ${(await res.text().catch(() => '')).slice(0, 300)}`);
  } catch (err) {
    console.warn('Langfuse export selhal:', err instanceof Error ? err.message : err);
  }
}

// ─── Skóre (zpětná vazba od člověka) ─────────────────────────────────────────

export interface FeedbackScore {
  /** Stabilní id – Langfuse skóre se stejným id, názvem a dnem přepíše. */
  id: string;
  name: string;
  value: number;
  /** Cíl: session nabídky… */
  quoteId?: number;
  /** …nebo konkrétní trasa / span (experimenty). */
  traceId?: string;
  observationId?: string;
  comment?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
}

const SCORE_NAME_RE = /^[a-z0-9_]{1,60}$/;

/** Ověří skóre z adminu; neplatné zahodí. */
export function parseScores(raw: unknown): FeedbackScore[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 50)
    .filter(
      (s): s is FeedbackScore =>
        !!s &&
        typeof s === 'object' &&
        typeof s.id === 'string' &&
        s.id.length <= 120 &&
        typeof s.name === 'string' &&
        SCORE_NAME_RE.test(s.name) &&
        typeof s.value === 'number' &&
        Number.isFinite(s.value) &&
        Number.isInteger(s.quoteId),
    );
}

function scoreBody(env: Env, s: FeedbackScore) {
  return {
    id: s.id,
    name: s.name,
    value: s.value,
    dataType: 'NUMERIC',
    ...(s.traceId ? { traceId: s.traceId, observationId: s.observationId } : { sessionId: `nabidka-${s.quoteId}` }),
    environment: env.ENVIRONMENT || 'default',
    comment: s.comment ? statusMessage(env, s.comment) : undefined,
    metadata: s.metadata,
  };
}

async function postScores(env: Env, body: unknown): Promise<Response> {
  return fetch(`${langfuseBaseUrl(env)}/api/public/scores`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: langfuseAuthHeader(env) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(EXPORT_TIMEOUT_MS),
  });
}

/**
 * Pošle skóre k session nabídky (`nabidka-<id>`) přes /api/public/scores.
 * Dokumentace Langfuse posílá pole skóre (dávka, 202/207); kdyby server dávku
 * odmítl (400/422), pošlou se jednotlivě jako objekt. Chyby se jen zalogují.
 * Skóre se stejným id, názvem a dnem se v Langfuse přepíše, jindy vznikne nové.
 */
export async function sendScores(env: Env, scores: FeedbackScore[]): Promise<number> {
  if (!langfuseEnabled(env) || scores.length === 0) return 0;
  try {
    const res = await postScores(env, scores.map((s) => scoreBody(env, s)));
    if (res.ok && res.status !== 207) return scores.length;
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    if (res.status !== 400 && res.status !== 422) {
      console.warn(`Langfuse skóre: ${res.status} ${detail}`);
      return 0;
    }
  } catch (err) {
    console.warn('Langfuse skóre selhalo:', err instanceof Error ? err.message : err);
    return 0;
  }
  const results = await Promise.all(
    scores.map(async (s) => {
      try {
        const res = await postScores(env, scoreBody(env, s));
        if (!res.ok) console.warn(`Langfuse skóre ${s.name} selhalo: ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`);
        return res.ok;
      } catch (err) {
        console.warn('Langfuse skóre selhalo:', err instanceof Error ? err.message : err);
        return false;
      }
    }),
  );
  return results.filter(Boolean).length;
}
