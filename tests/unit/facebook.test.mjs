import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const PAGE = '100094338553106';
const TOKEN = 'test-page-token+secret';
const plain = (value) => JSON.parse(JSON.stringify(value));
const recommendation = (overrides = {}) => ({
  created_time: '2026-12-06T09:30:00+0000',
  recommendation_type: 'positive',
  review_text: '  Doporučuji.  ',
  reviewer: { name: 'Jan Novák' },
  ...overrides,
});

function load(file, globals = {}, modules = {}, extra = '') {
  const source = ts.transpileModule(readFileSync(file, 'utf8') + extra, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const context = {
    exports: {}, URL, Response, AbortController, setTimeout, clearTimeout,
    console: { warn() { assert.fail('Unexpected log'); }, log() { assert.fail('Unexpected log'); }, error() { assert.fail('Unexpected log'); } },
    require(name) {
      assert.ok(Object.hasOwn(modules, name), `Unexpected module: ${name}`);
      return modules[name];
    },
    ...globals,
  };
  vm.runInNewContext(source, context, { filename: file });
  return context.exports;
}

function worker(fetch, globals) {
  return load('worker/src/index.js', { fetch, ...globals }, {}, '\nexport { fetchFacebook };');
}

test('Facebook bez tokenu nebo ID nevolá síť', async () => {
  const api = worker(() => assert.fail('Network must not be called'));
  for (const [page, token] of [[PAGE, undefined], [PAGE, ''], [undefined, TOKEN], ['', TOKEN]]) {
    assert.deepEqual(plain(await api.fetchFacebook(page, token)), { reviews: [], positive: 0, negative: 0, error: null });
  }
});

test('Graph API se mapuje na doporučení bez hvězdiček včetně chybějícího autora a textu', async () => {
  let calls = 0;
  const api = worker(async (input, init) => {
    calls++;
    const url = new URL(input);
    assert.equal(url.origin + url.pathname, `https://graph.facebook.com/v24.0/${PAGE}/ratings`);
    assert.equal(url.searchParams.get('fields'), 'created_time,recommendation_type,review_text,reviewer');
    assert.equal(url.searchParams.has('access_token'), false);
    assert.equal(input.includes(TOKEN), false);
    assert.equal(init.headers.Authorization, `Bearer ${TOKEN}`);
    assert.ok(init.signal instanceof AbortSignal);
    return Response.json({ data: [
      recommendation(),
      recommendation({ reviewer: undefined, review_text: undefined, recommendation_type: 'negative', created_time: '2026-12-05T23:30:00-0200' }),
      recommendation({ reviewer: { name: '  ' }, review_text: '' }),
      recommendation({ recommendation_type: undefined, rating: 5 }),
      recommendation({ recommendation_type: 'unknown' }),
      recommendation({ created_time: 'invalid' }),
      null,
    ] });
  });
  const result = await api.fetchFacebook(PAGE, TOKEN);
  assert.equal(calls, 1);
  assert.deepEqual(plain(result), {
    positive: 2, negative: 1, error: null,
    reviews: [
      { id: 'facebook-2026-12-06-jan-novak', source: 'facebook', author: 'Jan Novák', text: 'Doporučuji.', date: '2026-12-06', rating: null, recommendation: 'positive', sourceUrl: `https://www.facebook.com/${PAGE}/reviews/` },
      { id: 'facebook-2026-12-06-uzivatel-facebooku', source: 'facebook', author: 'Uživatel Facebooku', text: '', date: '2026-12-06', rating: null, recommendation: 'negative', sourceUrl: `https://www.facebook.com/${PAGE}/reviews/` },
      { id: 'facebook-2026-12-06-uzivatel-facebooku', source: 'facebook', author: 'Uživatel Facebooku', text: '', date: '2026-12-06', rating: null, recommendation: 'positive', sourceUrl: `https://www.facebook.com/${PAGE}/reviews/` },
    ],
  });
  assert.equal(JSON.stringify(result).includes(TOKEN), false);
});

test('stránkování zůstává na Graph API a zahrne další doporučení', async () => {
  const urls = [];
  const api = worker(async (input) => {
    urls.push(new URL(input));
    if (urls.length === 1) return Response.json({ data: [recommendation()], paging: { next: `https://untrusted.invalid/?access_token=${TOKEN}`, cursors: { after: 'cursor+1' } } });
    assert.equal(urls.at(-1).searchParams.get('after'), 'cursor+1');
    return Response.json({ data: [recommendation({ recommendation_type: 'negative' })] });
  });
  const result = await api.fetchFacebook(PAGE, TOKEN);
  assert.equal(urls.length, 2);
  assert.ok(urls.every((url) => url.origin === 'https://graph.facebook.com'));
  assert.equal(result.positive, 1);
  assert.equal(result.negative, 1);
});

test('chyby tokenu, oprávnění a HTTP nevrací token ani zprávu API', async () => {
  for (const [status, code] of [[400, 190], [403, 200], [200, 190], [503, undefined]]) {
    const api = worker(async () => Response.json({ error: { code, message: `Sensitive ${TOKEN}`, type: TOKEN } }, { status }));
    const result = await api.fetchFacebook(PAGE, TOKEN);
    assert.equal(result.error, `facebook: API error (HTTP ${status}${code ? `, code ${code}` : ''})`);
    assert.deepEqual(plain(result.reviews), []);
    assert.equal(result.positive + result.negative, 0);
    assert.equal(JSON.stringify(result).includes(TOKEN), false);
  }
});

test('neplatný JSON, tělo odpovědi a síťová chyba se bezpečně izolují', async () => {
  for (const fetch of [
    async () => new Response(`Invalid JSON with ${TOKEN}`),
    async () => Response.json({ data: null }),
    async () => { throw new Error(`Network URL with ${TOKEN}`); },
  ]) {
    const result = await worker(fetch).fetchFacebook(PAGE, TOKEN);
    assert.ok(result.error.startsWith('facebook:'));
    assert.equal(JSON.stringify(result).includes(TOKEN), false);
    assert.equal(result.reviews.length, 0);
  }
});

test('timeout ukončí probíhající požadavek a uvolní časovač', async () => {
  let abort;
  let cleared = false;
  const api = worker((url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error(TOKEN)), { once: true });
  }), {
    setTimeout(callback, ms) { assert.equal(ms, 10_000); abort = callback; return 42; },
    clearTimeout(id) { assert.equal(id, 42); cleared = true; },
  });
  const pending = api.fetchFacebook(PAGE, TOKEN);
  abort();
  const result = await pending;
  assert.equal(result.error, 'facebook: Request timed out');
  assert.equal(result.reviews.length, 0);
  assert.equal(cleared, true);
});

test('opakovaný stránkovací kurzor neuvízne ve smyčce', async () => {
  let calls = 0;
  const api = worker(async () => {
    calls++;
    return Response.json({ data: [recommendation()], paging: { next: 'next', cursors: { after: 'same' } } });
  });
  const result = await api.fetchFacebook(PAGE, TOKEN);
  assert.equal(calls, 2);
  assert.equal(result.error, 'facebook: Invalid pagination');
  assert.equal(result.reviews.length, 0);
});

test('Facebook doporučení ani jeho výpadek nemění vážený průměr a počet ostatních zdrojů', async () => {
  const api = worker(async (input) => {
    const url = new URL(input);
    if (url.hostname === 'firmy.test') return new Response('<div class="badge green">4,5</div><span class="ratingCount">10 hodnocení</span><div class="item"><div class="authorName"><span>Firma</span></div><span class="date">4.12.2026</span><div class="text">Dobré</div><span title="80 %"></span>');
    if (url.hostname === 'maps.googleapis.com') return Response.json({ status: 'OK', result: { rating: 5, user_ratings_total: 30, reviews: [{ author_name: 'Google', time: 1796428800, text: 'Skvělé', rating: 5 }] } });
    assert.equal(url.hostname, 'graph.facebook.com');
    if (url.pathname.includes('failure')) return Response.json({ error: { code: 190, message: TOKEN } }, { status: 400 });
    return Response.json({ data: [recommendation(), recommendation({ recommendation_type: 'negative' })] });
  }).default;
  const env = { FIRMY_PROFILE_URL: 'https://firmy.test', GOOGLE_PLACE_ID: 'place', GOOGLE_API_KEY: 'test-google', FACEBOOK_PAGE_ID: PAGE };
  const request = new Request('https://worker.test');
  const disabled = await (await api.fetch(request, env)).json();
  const enabled = await (await api.fetch(request, { ...env, FACEBOOK_PAGE_TOKEN: TOKEN })).json();
  const failed = await (await api.fetch(request, { ...env, FACEBOOK_PAGE_ID: 'failure', FACEBOOK_PAGE_TOKEN: TOKEN })).json();
  for (const result of [disabled, enabled, failed]) {
    assert.equal(result.rating, 4.9);
    assert.equal(result.count, 40);
    assert.deepEqual(result.sources.firmy, { rating: 4.5, count: 10, error: null });
    assert.equal(result.sources.google.count, 30);
    assert.equal(JSON.stringify(result).includes(TOKEN), false);
    assert.deepEqual(result.reviews.map((r) => r.date), result.reviews.map((r) => r.date).sort().reverse());
  }
  assert.equal(enabled.reviews.length, disabled.reviews.length + 2);
  assert.deepEqual(enabled.sources.facebook, { positive: 1, negative: 1, error: null });
  assert.equal(failed.reviews.length, disabled.reviews.length);
  assert.match(failed.sources.facebook.error, /code 190/);
});

test('jen Facebook ponechá hvězdičkový počet nulový a OPTIONS nevolá zdroje', async () => {
  const api = worker(async () => Response.json({ data: [recommendation()] })).default;
  const env = { FACEBOOK_PAGE_ID: PAGE, FACEBOOK_PAGE_TOKEN: TOKEN };
  const result = await (await api.fetch(new Request('https://worker.test'), env)).json();
  assert.equal(result.count, 0);
  assert.equal(result.rating, 5);
  assert.equal(result.reviews[0].rating, null);
  const options = worker(() => assert.fail('Unexpected network request')).default;
  const response = await options.fetch(new Request('https://worker.test', { method: 'OPTIONS' }), env);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
});

test('homepage při parsování přeskočí Facebook a null rating, staré hvězdičkové recenze zůstanou', () => {
  const { normalizeReview } = load('src/components/HomeReviews.tsx', {}, {
    react: {}, 'react/jsx-runtime': {}, './Icons': {}, './ExpandableText': {}, '@/lib/reviewsApi': {},
  }, '\nexport { normalizeReview };');
  const review = { id: 'facebook-2026-12-06-jan', author: 'Jan', text: 'Doporučuji', date: '2026-12-06', source: 'facebook', rating: null };
  assert.equal(normalizeReview(review), null);
  assert.equal(normalizeReview({ ...review, rating: 5 }), null);
  assert.equal(normalizeReview({ ...review, source: 'firmy' }), null);
  assert.equal(normalizeReview({ ...review, source: 'google', rating: 4 }).source, 'google');
  assert.equal(normalizeReview({ ...review, source: undefined, rating: '5' }).rating, 5);
});

test('souhrnný hook ignoruje Facebook a recenze reference nezobrazí null rating', async () => {
  const data = {
    sources: { firmy: { rating: 4.5, count: 10 }, google: { rating: 5, count: 30 }, facebook: { positive: 2, negative: 1, error: null } },
    reviews: [{ id: 'facebook-2026-12-06-jan', source: 'facebook', rating: null, author: 'Jan', text: 'Doporučuji', date: '2026-12-06' }],
  };
  const states = [];
  const effects = [];
  const modules = {
    react: { useState(initial) { states.push(initial); return [initial, (value) => states.push(value)]; }, useEffect(fn) { effects.push(fn); } },
    'react/jsx-runtime': {}, './Icons': {}, './ExpandableText': {},
    './reviewsApi': { reviewsApiUrl: () => 'https://worker.test' },
    '@/lib/reviewsApi': { reviewsApiUrl: () => 'https://worker.test' },
  };
  const globals = { fetch: async () => Response.json(data), process: { env: {} } };
  modules['./reviewSummary'] = load('src/lib/reviewSummary.ts', globals);
  const hook = load('src/lib/useReviewSummary.ts', globals, modules);
  hook.useReviewSummary();
  effects.pop()();
  await new Promise(setImmediate);
  assert.deepEqual(Object.keys(states.at(-1)), ['firmy', 'google']);
  assert.equal(states.at(-1).firmy.rating, 4.5);
  assert.equal(states.at(-1).google.count, 30);

  const { default: ProjectReview } = load('src/components/ProjectReview.tsx', globals, modules);
  for (const source of ['facebook', 'firmy']) {
    data.reviews[0].source = source;
    states.length = 0;
    assert.equal(ProjectReview({ reviewId: data.reviews[0].id }), null);
    effects.pop()();
    await new Promise(setImmediate);
    assert.deepEqual(states, [null]);
  }
});
