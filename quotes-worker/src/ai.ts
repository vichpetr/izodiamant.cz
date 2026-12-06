// Vrstva nad jazykovými modely. Model se volí podle ÚLOHY (wrangler.toml):
//   AI_TRIAGE_MODEL      třídění pošty a vytažení údajů z textu poptávky
//   AI_ATTACHMENT_MODEL  hodnocení relevance příloh (levný model s viděním)
//   AI_EXTRACT_MODEL     čtení plánků a výkazů výměr (silný model)
//   AI_TEXT_MODEL        texty e-mailů klientům
// ve tvaru "<ovladač>:<model>", případně víc čárkou oddělených (zkouší se popořadě):
//   zen:claude-sonnet-5               OpenCode Zen – hlavní brána (secret OPENCODE_API_KEY)
//   zen:gpt-5-nano                    GPT modely v Zen (Responses API)
//   anthropic:claude-opus-5           Claude API přímo (secret ANTHROPIC_API_KEY)
//   or:anthropic/claude-sonnet-5      OpenRouter (secret OPENROUTER_API_KEY) – volitelný, OpenAI tvar
//   cf:@cf/google/gemma-4-26b-a4b-it  Workers AI
// Když komerční volání selže (výpadek, došel kredit, chybí klíč), úloha se zopakuje
// na AI_FALLBACK_MODEL. Každé volání se zapíše do ai_usage kvůli nákladům a –
// jsou-li nastavené klíče – i do Langfuse jako trasa (viz langfuse.ts).
//
// Výstup AI je vždy jen NÁVRH: volající ho validuje a člověk potvrzuje.

import type { Env } from './env';
import { nowIso } from './env';
import { endTrace, recordGeneration, startTrace, type TraceContext } from './langfuse';
import { promptFingerprint, type PromptKey } from '../../src/lib/quotes/prompts';
import { toBase64 } from './util';

export type AiTask = 'triage' | 'attachment' | 'extract' | 'text';

export interface AiImage {
  mediaType: string;
  data: ArrayBuffer;
}

interface CallOpts {
  task: AiTask;
  system: string;
  user: string;
  images?: AiImage[];
  maxTokens?: number;
  /** Jen Workers AI (Gemma 4): zapnout „přemýšlení“ – pomalejší, ale přesnější. */
  think?: boolean;
  quoteId?: number | null;
  /** Klíč promptu z registru (src/lib/quotes/prompts.ts) – do Langfuse se zapíše s otiskem textu. */
  prompt?: PromptKey;
  /** Nastavuje runJson: k systémovému promptu se přidá pokyn odpovědět jen JSONem. */
  json?: boolean;
}

const JSON_ONLY = '\n\nOdpověz VÝHRADNĚ jedním platným JSON objektem, bez dalšího textu a bez markdownu.';

interface CallResult {
  text: string;
  inputTokens: number | null;
  outputTokens: number | null;
  /** Skutečná cena v USD, když ji poskytovatel vrátí (OpenRouter `usage.cost`). */
  costUsd?: number | null;
}

type Provider = 'zen' | 'anthropic' | 'cf' | 'or';

const ZEN_BASE = 'https://opencode.ai/zen/v1';
const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';
const ANTHROPIC_BASE = 'https://api.anthropic.com/v1';
const TIMEOUT_MS = 240_000;

const TASK_VARS: Record<AiTask, keyof Env> = {
  triage: 'AI_TRIAGE_MODEL',
  attachment: 'AI_ATTACHMENT_MODEL',
  extract: 'AI_EXTRACT_MODEL',
  text: 'AI_TEXT_MODEL',
};

function parseSpec(spec: string): { provider: Provider; model: string } {
  const i = spec.indexOf(':');
  const provider = spec.slice(0, i) as Provider;
  if (i < 1 || !['zen', 'anthropic', 'cf', 'or'].includes(provider)) {
    throw new Error(`Neplatné nastavení modelu „${spec}“ – čekám tvar zen:…, anthropic:…, or:… nebo cf:…`);
  }
  return { provider, model: spec.slice(i + 1) };
}

// ─── Ovladače ────────────────────────────────────────────────────────────────

/** Tvar Anthropic Messages API – Claude přímo i Claude modely v OpenCode Zen. */
async function callMessages(url: string, headers: Record<string, string>, model: string, o: CallOpts): Promise<CallResult> {
  const content = [
    ...(o.images ?? []).map((img) => ({
      type: 'image',
      source: { type: 'base64', media_type: img.mediaType, data: toBase64(img.data) },
    })),
    { type: 'text', text: o.user },
  ];
  // Pozor: temperature/top_p nový Claude (Opus 5, Sonnet 5) odmítá s chybou 400 – neposílat.
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01', ...headers },
    body: JSON.stringify({ model, max_tokens: o.maxTokens ?? 16_000, system: o.system, messages: [{ role: 'user', content }] }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = (await res.json().catch(() => null)) as {
    content?: { type: string; text?: string }[];
    stop_reason?: string;
    usage?: { input_tokens?: number; output_tokens?: number };
    error?: { message?: string };
  } | null;
  if (!res.ok) throw new Error(`${res.status}: ${data?.error?.message ?? 'chyba modelu'}`);
  if (data?.stop_reason === 'refusal') throw new Error('Model požadavek odmítl.');
  const text = (data?.content ?? [])
    .filter((b) => b.type === 'text' && b.text)
    .map((b) => b.text)
    .join('\n')
    .trim();
  if (!text) throw new Error(data?.stop_reason === 'max_tokens' ? 'Model nestihl odpovědět (limit tokenů).' : 'Model nevrátil text.');
  return { text, inputTokens: data?.usage?.input_tokens ?? null, outputTokens: data?.usage?.output_tokens ?? null };
}

/**
 * Tvar OpenAI Chat Completions – ostatní modely v OpenCode Zen a OpenRouter.
 * `extra` = pole navíc v těle požadavku (OpenRouter: session_id, trace).
 */
async function callChat(
  url: string,
  key: string,
  model: string,
  o: CallOpts,
  extra: Record<string, unknown> = {},
  extraHeaders: Record<string, string> = {},
): Promise<CallResult> {
  const content = o.images?.length
    ? [
        { type: 'text', text: o.user },
        ...o.images.map((img) => ({ type: 'image_url', image_url: { url: `data:${img.mediaType};base64,${toBase64(img.data)}` } })),
      ]
    : o.user;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, ...extraHeaders },
    body: JSON.stringify({
      model,
      max_tokens: o.maxTokens ?? 16_000,
      messages: [
        { role: 'system', content: o.system },
        { role: 'user', content },
      ],
      ...extra,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = (await res.json().catch(() => null)) as {
    choices?: { message?: { content?: string }; finish_reason?: string }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
    error?: { message?: string };
  } | null;
  if (!res.ok) throw new Error(`${res.status}: ${data?.error?.message ?? 'chyba modelu'}`);
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error(data?.choices?.[0]?.finish_reason === 'length' ? 'Model nestihl odpovědět (limit tokenů).' : 'Model nevrátil text.');
  return {
    text,
    inputTokens: data?.usage?.prompt_tokens ?? null,
    outputTokens: data?.usage?.completion_tokens ?? null,
    costUsd: typeof data?.usage?.cost === 'number' ? data.usage.cost : null,
  };
}

/**
 * OpenAI Responses API – GPT modely v OpenCode Zen (/responses, klíč jako Bearer).
 * GPT-5 „přemýšlí“ a přemýšlení se počítá do max_output_tokens, proto nízké úsilí
 * a rezerva tokenů.
 */
async function callResponses(url: string, key: string, model: string, o: CallOpts): Promise<CallResult> {
  const content = [
    { type: 'input_text', text: o.user },
    ...(o.images ?? []).map((img) => ({ type: 'input_image', image_url: `data:${img.mediaType};base64,${toBase64(img.data)}` })),
  ];
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      instructions: o.system,
      input: [{ role: 'user', content }],
      max_output_tokens: Math.max(o.maxTokens ?? 16_000, 4000),
      reasoning: { effort: 'low' },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = (await res.json().catch(() => null)) as {
    status?: string;
    output_text?: string;
    output?: { type: string; content?: { type: string; text?: string }[] }[];
    usage?: { input_tokens?: number; output_tokens?: number };
    error?: { message?: string } | null;
    incomplete_details?: { reason?: string } | null;
  } | null;
  if (!res.ok) throw new Error(`${res.status}: ${data?.error?.message ?? 'chyba modelu'}`);
  const text = (
    data?.output_text ??
    (data?.output ?? [])
      .filter((o) => o.type === 'message')
      .flatMap((o) => o.content ?? [])
      .filter((c) => c.type === 'output_text' && c.text)
      .map((c) => c.text)
      .join('\n')
  ).trim();
  if (!text) throw new Error(data?.status === 'incomplete' ? `Model nedokončil odpověď (${data.incomplete_details?.reason ?? 'limit'}).` : 'Model nevrátil text.');
  return { text, inputTokens: data?.usage?.input_tokens ?? null, outputTokens: data?.usage?.output_tokens ?? null };
}

/** Workers AI modely vrací buď `{ response }`, nebo OpenAI tvar `{ choices[].message.content }`. */
async function callCf(env: Env, model: string, o: CallOpts): Promise<CallResult> {
  const content = o.images?.length
    ? [
        { type: 'text', text: o.user },
        ...o.images.map((img) => ({ type: 'image_url', image_url: { url: `data:${img.mediaType};base64,${toBase64(img.data)}` } })),
      ]
    : o.user;
  const result = (await env.AI.run(model as keyof AiModels, {
    messages: [
      { role: 'system', content: o.system },
      { role: 'user', content },
    ],
    // S „přemýšlením“ spotřebuje Gemma na velkém výkresu i přes 8 000 tokenů.
    max_tokens: o.maxTokens ?? (o.think ? 16_384 : 8192),
    temperature: 0.2,
    // Gemma 4 standardně „přemýšlí“ (desítky sekund) – pro běžný text vypnuto.
    ...(model.includes('gemma-4') && !o.think ? { chat_template_kwargs: { enable_thinking: false } } : {}),
  } as never)) as {
    response?: unknown;
    choices?: { finish_reason?: string; message?: { content?: unknown } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  let text = '';
  if (typeof result?.response === 'string') text = result.response;
  else if (result?.response && typeof result.response === 'object') text = JSON.stringify(result.response);
  else if (typeof result?.choices?.[0]?.message?.content === 'string') text = result.choices[0].message.content as string;
  if (!text.trim()) {
    throw new Error(result?.choices?.[0]?.finish_reason === 'length' ? 'AI nestihla odpovědět (limit tokenů).' : 'AI nevrátila žádný text.');
  }
  return { text: text.trim(), inputTokens: result?.usage?.prompt_tokens ?? null, outputTokens: result?.usage?.completion_tokens ?? null };
}

async function dispatch(env: Env, spec: string, o: CallOpts, trace?: TraceContext): Promise<CallResult> {
  const { provider, model } = parseSpec(spec);
  if (provider === 'cf') return callCf(env, model, o);
  if (provider === 'or') {
    if (!env.OPENROUTER_API_KEY) throw new Error('Chybí secret OPENROUTER_API_KEY.');
    // session_id a trace použije OpenRouter Broadcast (je-li zapnutý) – generace se pak
    // v Langfuse připojí pod naši trasu místo samostatné. Bez Broadcastu se ignorují.
    return callChat(
      `${OPENROUTER_BASE}/chat/completions`,
      env.OPENROUTER_API_KEY,
      model,
      o,
      {
        usage: { include: true },
        ...(o.quoteId ? { session_id: `nabidka-${o.quoteId}` } : {}),
        ...(trace ? { trace: { trace_id: trace.traceId, parent_span_id: trace.spanId, generation_name: `${o.task}:or`, environment: env.ENVIRONMENT } } : {}),
      },
      { 'X-Title': 'izodiamant-quotes' },
    );
  }
  if (provider === 'anthropic') {
    if (!env.ANTHROPIC_API_KEY) throw new Error('Chybí secret ANTHROPIC_API_KEY.');
    return callMessages(`${ANTHROPIC_BASE}/messages`, { 'x-api-key': env.ANTHROPIC_API_KEY }, model, o);
  }
  if (!env.OPENCODE_API_KEY) throw new Error('Chybí secret OPENCODE_API_KEY.');
  // Claude modely má Zen v Anthropic tvaru (/messages), ostatní v OpenAI tvaru.
  // Pozor: /messages čte klíč jen z `x-api-key` (s Bearer vrací „Missing API key“,
  // i když dokumentace Zen uvádí Bearer); /chat/completions naopak chce Bearer.
  if (model.startsWith('claude-')) return callMessages(`${ZEN_BASE}/messages`, { 'x-api-key': env.OPENCODE_API_KEY }, model, o);
  if (model.startsWith('gpt-')) return callResponses(`${ZEN_BASE}/responses`, env.OPENCODE_API_KEY, model, o);
  return callChat(`${ZEN_BASE}/chat/completions`, env.OPENCODE_API_KEY, model, o);
}

async function logUsage(env: Env, o: CallOpts, spec: string, started: number, result: CallResult | null, error: string | null) {
  try {
    const { provider, model } = parseSpec(spec);
    await env.DB.prepare(
      `INSERT INTO ai_usage (task, provider, model, input_tokens, output_tokens, ms, ok, error, quote_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(o.task, provider, model, result?.inputTokens ?? null, result?.outputTokens ?? null, Date.now() - started, result ? 1 : 0, error?.slice(0, 500) ?? null, o.quoteId ?? null, nowIso())
      .run();
  } catch {
    // záznam spotřeby je jen evidence – nesmí shodit samotnou úlohu
  }
}

/**
 * Zavolá model pro danou úlohu. Úloha může mít víc modelů (čárkou) – zkouší se
 * popořadě, nakonec záloha AI_FALLBACK_MODEL (Workers AI).
 */
export async function runText(env: Env, o: CallOpts): Promise<string> {
  const specs = [
    ...((env[TASK_VARS[o.task]] as string | undefined) ?? '').split(','),
    ...(env.AI_FALLBACK_MODEL ?? '').split(','),
  ]
    .map((s) => s.trim())
    .filter(Boolean);
  const attempts = [...new Set(specs)];
  if (attempts.length === 0) throw new Error('Není nastavený žádný AI model.');

  // Otisk se počítá ze složeného promptu (bez JSON pokynu) – stejně ho ukazuje /sprava/prompty.
  const promptVersion = await promptFingerprint(o.system);
  if (o.json) o = { ...o, system: `${o.system}${JSON_ONLY}` };
  const trace = startTrace(env, {
    name: `ai.${o.task}`,
    sessionId: o.quoteId ? `nabidka-${o.quoteId}` : null,
    tags: [o.task],
    metadata: { quoteId: o.quoteId ?? undefined, prompt: o.prompt, promptVersion },
  });
  let lastError: unknown;
  for (const spec of attempts) {
    const started = Date.now();
    try {
      const result = await dispatch(env, spec, o, trace);
      await logUsage(env, o, spec, started, result, null);
      traceAttempt(env, trace, o, spec, started, result, null, promptVersion);
      endTrace(env, trace, { output: result.text });
      return result.text;
    } catch (err) {
      lastError = err;
      const message = err instanceof Error ? err.message : String(err);
      await logUsage(env, o, spec, started, null, message);
      traceAttempt(env, trace, o, spec, started, null, message, promptVersion);
      console.warn(`AI (${o.task}) přes ${spec} selhala:`, message);
    }
  }
  endTrace(env, trace, { error: lastError instanceof Error ? lastError.message : 'AI selhala.' });
  throw lastError instanceof Error ? lastError : new Error('AI selhala.');
}

/** Vstup pro Langfuse: obrázky jen jako popis (data by trasu zbytečně nafoukla). */
function traceInput(o: CallOpts) {
  const images = (o.images ?? []).map((img) => `[obrázek ${img.mediaType}, ${Math.round(img.data.byteLength / 1024)} kB]`);
  return [
    { role: 'system', content: o.system },
    { role: 'user', content: images.length ? [o.user, ...images].join('\n') : o.user },
  ];
}

function traceAttempt(
  env: Env,
  trace: TraceContext,
  o: CallOpts,
  spec: string,
  started: number,
  result: CallResult | null,
  error: string | null,
  promptVersion: string,
) {
  try {
    const { provider, model } = parseSpec(spec);
    recordGeneration(env, trace, {
      name: `${o.task}:${provider}`,
      model,
      provider,
      input: traceInput(o),
      output: result?.text ?? null,
      inputTokens: result?.inputTokens,
      outputTokens: result?.outputTokens,
      costUsd: result?.costUsd,
      startMs: started,
      endMs: Date.now(),
      error,
      modelParameters: { max_tokens: o.maxTokens ?? null, think: o.think ?? false },
      metadata: { prompt: o.prompt, promptVersion },
    });
  } catch {
    // trasování je jen evidence – nesmí shodit samotnou úlohu
  }
}

/** Zavolá model a z odpovědi vytáhne první JSON objekt (modely občas přidají ```json nebo text okolo). */
export async function runJson<T>(env: Env, o: CallOpts): Promise<T> {
  const text = await runText(env, { ...o, json: true });
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error(`AI nevrátila JSON: ${text.slice(0, 200)}`);
  return JSON.parse(text.slice(start, end + 1)) as T;
}

/** PDF → text přes Workers AI toMarkdown (záloha, když se PDF nepodaří vykreslit). */
export async function pdfToText(env: Env, name: string, data: ArrayBuffer): Promise<string> {
  const [result] = await env.AI.toMarkdown([{ name, blob: new Blob([data], { type: 'application/pdf' }) }]);
  if (!result || result.format === 'error') return '';
  return result.data ?? '';
}

// ─── Validace čísel z AI ─────────────────────────────────────────────────────

export function num(value: unknown, min: number, max: number): number | null {
  const n = typeof value === 'string' ? Number(value.replace(',', '.').replace(/[^\d.]/g, '')) : Number(value);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 100) / 100;
}

export function str(value: unknown, maxLen = 300): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t ? t.slice(0, maxLen) : null;
}
