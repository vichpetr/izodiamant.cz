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

export interface TraceContext {
  traceId: string;
  spanId: string;
  name: string;
  startMs: number;
  attributes: Record<string, AttrValue>;
}

export interface GenerationRecord {
  name: string;
  model: string;
  provider: string;
  input: unknown;
  output?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  startMs: number;
  endMs: number;
  error?: string | null;
  modelParameters?: Record<string, unknown>;
  metadata?: Record<string, AttrValue>;
}

let pending: OtlpSpan[] = [];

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
  return { 'langfuse.environment': env.ENVIRONMENT || 'default', ...trace.attributes };
}

/**
 * Založí trasu (kořenový span). `sessionId` seskupí trasy jedné nabídky,
 * `tags` umožní filtrovat podle úlohy.
 */
export function startTrace(
  env: Env,
  opts: { name: string; sessionId?: string | null; tags?: string[]; input?: unknown; metadata?: Record<string, AttrValue> },
): TraceContext {
  const attributes: Record<string, AttrValue> = {
    'langfuse.trace.name': opts.name,
    'langfuse.session.id': opts.sessionId ?? undefined,
    'langfuse.trace.tags': opts.tags?.length ? opts.tags : undefined,
  };
  for (const [k, v] of Object.entries(opts.metadata ?? {})) attributes[`langfuse.trace.metadata.${k}`] = v;
  if (opts.input !== undefined && langfuseEnabled(env)) attributes['langfuse.trace.input'] = toJson(opts.input);
  return { traceId: randomHex(16), spanId: randomHex(8), name: opts.name, startMs: Date.now(), attributes };
}

/** Uzavře kořenový span trasy a zařadí ho k odeslání. */
export function endTrace(env: Env, trace: TraceContext, result: { output?: unknown; error?: string | null } = {}): void {
  if (!langfuseEnabled(env)) return;
  const attrs: Record<string, AttrValue> = {
    ...traceAttributes(env, trace),
    'langfuse.observation.type': 'span',
    'langfuse.trace.output': result.output !== undefined ? toJson(result.output) : undefined,
  };
  if (result.error) {
    attrs['langfuse.observation.level'] = 'ERROR';
    attrs['langfuse.observation.status_message'] = clip(result.error, 1000);
  }
  push({
    traceId: trace.traceId,
    spanId: trace.spanId,
    name: trace.name,
    kind: 1,
    startTimeUnixNano: nanos(trace.startMs),
    endTimeUnixNano: nanos(Date.now()),
    attributes: otlpAttributes(attrs),
    status: result.error ? { code: 2, message: clip(result.error, 1000) } : { code: 1 },
  });
}

/** Jedno volání modelu jako „generation“ pod danou trasou. */
export function recordGeneration(env: Env, trace: TraceContext, g: GenerationRecord): void {
  if (!langfuseEnabled(env)) return;
  const usage: Record<string, number> = {};
  if (g.inputTokens != null) usage.input = g.inputTokens;
  if (g.outputTokens != null) usage.output = g.outputTokens;
  const attrs: Record<string, AttrValue> = {
    ...traceAttributes(env, trace),
    'langfuse.observation.type': 'generation',
    'langfuse.observation.model.name': g.model,
    'langfuse.observation.input': toJson(g.input),
    'langfuse.observation.output': g.output != null ? clip(g.output) : undefined,
    'langfuse.observation.usage_details': Object.keys(usage).length ? JSON.stringify(usage) : undefined,
    'langfuse.observation.model.parameters': g.modelParameters ? JSON.stringify(g.modelParameters) : undefined,
    'langfuse.observation.metadata.provider': g.provider,
  };
  for (const [k, v] of Object.entries(g.metadata ?? {})) attrs[`langfuse.observation.metadata.${k}`] = v;
  if (g.error) {
    attrs['langfuse.observation.level'] = 'ERROR';
    attrs['langfuse.observation.status_message'] = clip(g.error, 1000);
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
    status: g.error ? { code: 2, message: clip(g.error, 1000) } : { code: 1 },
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
