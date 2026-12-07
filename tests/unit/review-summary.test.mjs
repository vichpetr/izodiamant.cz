import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function load(path, modules = {}, globals = {}) {
  const source = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const context = { exports: {}, require: (name) => modules[name], process: { env: {} }, ...globals };
  vm.runInNewContext(source, context);
  return context.exports;
}

const summary = load('src/lib/reviewSummary.ts');
const parse = (data) => JSON.parse(JSON.stringify(summary.parseReviewSummary(data)));
const empty = { firmy: null, google: null };

test('souhrn rozlišuje oba zdroje a podporuje starou odpověď workeru', () => {
  const both = parse({ sources: { firmy: { rating: 4.7, count: 17 }, google: { rating: 4.3, count: 3 } } });
  assert.equal(both.firmy.rating, 4.7);
  assert.equal(both.firmy.count, 17);
  assert.match(both.firmy.url, /^https:\/\/www.firmy.cz\//);
  assert.equal(both.google.rating, 4.3);
  assert.equal(both.google.count, 3);
  assert.match(both.google.url, /^https:\/\/www.google.com\/maps/);
  assert.deepEqual(parse({ rating: 4.7, count: 17 }), { firmy: both.firmy, google: null });
});

test('neplatný zdroj neodstraní platný souhrn druhého zdroje', () => {
  const result = parse({ sources: { firmy: { error: 'unavailable', rating: 5, count: 10 }, google: { rating: 1, count: 1 } } });
  assert.equal(result.firmy, null);
  assert.equal(result.google.rating, 1);
  assert.equal(parse({ sources: { firmy: { rating: 5, count: 1 } } }).firmy.rating, 5);
});

test('neplatné hodnocení, počty a tvary odpovědi se nezobrazují', () => {
  const invalid = [
    null, undefined, [], {}, 'bad response',
    ...[0, 0.9, 5.1, NaN, Infinity, '5', null].map((rating) => ({ rating, count: 1 })),
    ...[0, -1, 1.5, NaN, Infinity, '3', null].map((count) => ({ rating: 5, count })),
    { rating: 5, count: 1, error: 'unavailable' },
    { sources: { firmy: false, google: [] } },
    { rating: 5, count: 1, sources: {} },
    { rating: 5, count: 1, sources: 'invalid' },
  ];
  for (const data of invalid) assert.deepEqual(parse(data), empty);
});

test('server používá společnou validaci, statickou cache a omezenou dobu čekání', async () => {
  let options;
  const { loadReviewSummary } = load('src/lib/loadReviewSummary.ts', {
    './reviewsApi': { reviewsApiUrl: () => 'https://reviews.example.test' },
    './reviewSummary': summary,
  }, {
    AbortSignal,
    fetch: async (url, init) => {
      assert.equal(url, 'https://reviews.example.test');
      options = init;
      return Response.json({ sources: { google: { rating: 4.3, count: 3 } } });
    },
  });
  const result = await loadReviewSummary();
  assert.equal(result.google.rating, 4.3);
  assert.equal(result.firmy, null);
  assert.equal(options.cache, 'force-cache');
  assert.ok(options.signal instanceof AbortSignal);
});

test('server vrací prázdný souhrn při chybě HTTP, JSON, sítě i timeoutu', async () => {
  for (const fetch of [
    async () => new Response('', { status: 503 }),
    async () => new Response('invalid json'),
    async () => Response.json(null),
    async () => Response.json({ rating: 6, count: 2 }),
    async () => { throw new Error('network unavailable'); },
    async () => { throw new DOMException('timeout', 'TimeoutError'); },
  ]) {
    const { loadReviewSummary } = load('src/lib/loadReviewSummary.ts', {
      './reviewsApi': { reviewsApiUrl: () => 'https://reviews.example.test' },
      './reviewSummary': summary,
    }, { AbortSignal, fetch });
    assert.deepEqual(JSON.parse(JSON.stringify(await loadReviewSummary())), empty);
  }
});

test('bez platné URL server žádný požadavek neposílá', async () => {
  const { loadReviewSummary } = load('src/lib/loadReviewSummary.ts', {
    './reviewsApi': { reviewsApiUrl: () => null },
    './reviewSummary': summary,
  }, { fetch: () => assert.fail('fetch nesmí běžet') });
  assert.equal(await loadReviewSummary(), summary.EMPTY_REVIEW_SUMMARY);
});

test('první render hooku zachová serverovou hodnotu a klient ji aktualizuje', async () => {
  const initial = summary.parseReviewSummary({ rating: 4.7, count: 17 });
  let state;
  let effect;
  const { useReviewSummary: renderSummary } = load('src/lib/useReviewSummary.ts', {
    react: {
      useState: (value) => { state = value; return [value, (next) => { state = next; }]; },
      useEffect: (callback) => { effect = callback; },
    },
    './reviewsApi': { reviewsApiUrl: () => 'https://reviews.example.test' },
    './reviewSummary': summary,
  }, { fetch: async () => Response.json({ sources: { google: { rating: 4.3, count: 3 } } }) });
  assert.equal(renderSummary(initial), initial);
  const cleanup = effect();
  await new Promise(setImmediate);
  assert.equal(state.google.rating, 4.3);
  assert.equal(state.firmy, null);
  cleanup();
});

test('výpadek klientského fetch zachová poslední známý serverový souhrn', async () => {
  const initial = summary.parseReviewSummary({ rating: 4.7, count: 17 });
  for (const fetch of [
    async () => { throw new Error('offline'); },
    async () => new Response('', { status: 503 }),
  ]) {
    let effect;
    const { useReviewSummary: renderSummary } = load('src/lib/useReviewSummary.ts', {
      react: {
        useState: (value) => [value, () => assert.fail('Souhrn se při výpadku nesmí měnit')],
        useEffect: (callback) => { effect = callback; },
      },
      './reviewsApi': { reviewsApiUrl: () => 'https://reviews.example.test' },
      './reviewSummary': summary,
    }, { fetch });
    assert.equal(renderSummary(initial), initial);
    const cleanup = effect();
    await new Promise(setImmediate);
    cleanup();
  }
});
