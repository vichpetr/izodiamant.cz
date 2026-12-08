// Párování recenzí se zakázkou (src/lib/quotes/reviewMatch.ts) nad db/schema.sql v SQLite.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function load(path, modules = {}) {
  const source = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const context = { exports: {}, require: (m) => modules[m], console: { warn() {} }, Date, JSON, Number, Set, Map, Object, Error, String, Math, Array, Promise, AbortSignal };
  vm.runInNewContext(source, context);
  return context.exports;
}

const pipeline = load('src/lib/quotes/pipeline.ts');
const jobs = load('src/lib/quotes/jobs.ts', { './pipeline': pipeline });
const model = { QUOTE_AUTHOR: { name: 'Václav Ropek', company: 'IZODIAMANT – sanace zdiva' } };
const reviews = load('src/lib/quotes/reviews.ts', { './pipeline': pipeline, './jobs': jobs, './model': model });
const match = load('src/lib/quotes/reviewMatch.ts', { './pipeline': pipeline });
const { MATCH_THRESHOLD, confirmReviewMatch, fetchWorkerReviews, matchJobOptions, nameMatch, nameTokens, parseWorkerReviews, pendingReviewMatches, rejectReviewMatch, suggestMatches } = match;
const { confirmRealization, dueReviewRequests, recordReviewRequest } = reviews;

function freshDb() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(readFileSync('db/schema.sql', 'utf8'));
  const db = {
    prepare(q) {
      const stmt = raw.prepare(q);
      return {
        bind: (...v) => ({
          first: async () => stmt.get(...v) ?? null,
          all: async () => ({ results: stmt.all(...v) }),
          run: async () => {
            const r = stmt.run(...v);
            return { meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } };
          },
          exec: () => stmt.run(...v),
        }),
      };
    },
    // D1 batch = jedna transakce.
    async batch(stmts) {
      raw.exec('BEGIN');
      try {
        const out = stmts.map((s) => s.exec());
        raw.exec('COMMIT');
        return out;
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return { raw, db };
}

// Pole z vm kontextu mají jiný Array.prototype – deepEqual je bez převodu nebere jako shodná.
const plain = (v) => JSON.parse(JSON.stringify(v));
const ins = (raw, sql, ...v) => Number(raw.prepare(sql).run(...v).lastInsertRowid);
const NOW = new Date('2026-12-10T08:00:00.000Z');

function job(raw, name, { stage = 'odeslano', email = 'x@x.cz' } = {}) {
  const c = ins(raw, `INSERT INTO customers (name, email, source, created_at) VALUES (?, ?, 'kontakt', '2026-10-01')`, name, email);
  return { c, job: ins(raw, `INSERT INTO jobs (customer_id, stage, source, created_at, updated_at) VALUES (?, ?, 'email', '2026-10-01', '2026-10-01')`, c, stage) };
}

const review = (over = {}) => ({ id: 'google-2026-12-08-jan-novak', source: 'google', author: 'Jan Novák', date: '2026-12-08', rating: 5, text: 'Super', ...over });
const candidate = (over = {}) => ({ jobId: 1, customerName: 'Ing. Jan Novák', title: null, stage: 'hodnoceni', realizedAt: '2026-12-01', requestedAt: null, ...over });

test('normalizace jmen: diakritika, velikost písmen, pořadí, tituly, iniciála příjmení', () => {
  assert.deepEqual(plain(nameTokens('Ing. Jiří  ŠŤASTNÝ, Ph.D.')), ['jiri', 'stastny']);
  assert.equal(nameMatch('jan novak', 'Jan Novák').score, 1);
  assert.equal(nameMatch('Novák Jan', 'Jan Novák').score, 1);
  assert.equal(nameMatch('Jan N.', 'Jan Novák').score, 0.85);
  assert.equal(nameMatch('N. Jan', 'Jan Novák').reason, 'jméno a iniciála příjmení');
  assert.equal(nameMatch('Jan', 'Jan Novák').score, 0.55);
  assert.equal(nameMatch('Jan Dvořák', 'Jan Novák'), null, 'jiné příjmení');
  assert.equal(nameMatch('Jan D.', 'Jan Novák'), null, 'jiná iniciála');
  assert.equal(nameMatch('Petr', 'Jan Novák'), null);
  // Iniciála nesmí „spotřebovat“ slovo, které je u autora celé.
  assert.equal(nameMatch('N. Novák', 'Novák Jan'), null);
});

test('okno dat: po realizaci / prosbě a nejvýš 60 dní po pozdějším z nich; pod prahem nic', () => {
  assert.equal(suggestMatches(review({ date: '2026-11-30' }), [candidate()]).length, 0, 'den před realizací');
  const [same] = suggestMatches(review({ date: '2026-12-01' }), [candidate()]);
  assert.equal(same.score, 1);
  assert.match(same.reason, /celé jméno, v den realizace/);
  assert.equal(suggestMatches(review({ date: '2027-01-30' }), [candidate()]).length, 1, '60 dní po realizaci');
  assert.equal(suggestMatches(review({ date: '2027-01-31' }), [candidate()]).length, 0, '61 dní po realizaci');
  // Prosba odešla později → okno se počítá od ní.
  assert.equal(suggestMatches(review({ date: '2027-02-20' }), [candidate({ requestedAt: '2026-12-25T09:00:00.000Z' })]).length, 1);
  // Jen prosba, bez data realizace.
  assert.equal(suggestMatches(review(), [candidate({ realizedAt: null, requestedAt: '2026-12-02T09:00:00.000Z' })]).length, 1);
  assert.equal(suggestMatches(review(), [candidate({ realizedAt: null })]).length, 0, 'bez kotvy se nenavrhuje');

  // Iniciála do 14 dní projde, po nich spadne na 0.85 – pořád nad prahem; samotné jméno nikdy.
  assert.equal(suggestMatches(review({ author: 'Jan N.' }), [candidate()])[0].score, 0.95);
  assert.equal(suggestMatches(review({ author: 'Jan N.', date: '2027-01-20' }), [candidate()])[0].score, 0.85);
  const alone = suggestMatches(review({ author: 'Jan' }), [candidate()]);
  assert.equal(alone.length, 0);
  assert.ok(0.55 + 0.1 < MATCH_THRESHOLD);

  // Víc kandidátů: lepší shoda první.
  const ranked = suggestMatches(review({ author: 'Jan N.' }), [candidate({ jobId: 1, customerName: 'Jan Dvořák' }), candidate({ jobId: 2 }), candidate({ jobId: 3, customerName: 'Jana Nová' })]);
  assert.deepEqual(plain(ranked.map((s) => s.jobId)), [2]);
});

test('odpověď workeru: neplatné položky pryč, hodnocení 1–5', () => {
  const parsed = parseWorkerReviews({
    reviews: [
      review(),
      { ...review({ id: 'firmy-2026-12-01-eva', source: 'firmy', author: ' Eva ' }), rating: 4.4 },
      { ...review(), source: 'facebook' },
      { ...review(), date: '1.12.2026' },
      { ...review(), id: '' },
    ],
  });
  assert.deepEqual(plain(parsed.map((r) => [r.id, r.author, r.rating])), [['google-2026-12-08-jan-novak', 'Jan Novák', 5], ['firmy-2026-12-01-eva', 'Eva', 4]]);
  assert.deepEqual(plain(parseWorkerReviews(null)), []);
  assert.deepEqual(plain(parseWorkerReviews({ error: 'x' })), []);
});

test('potvrzení: párování uloženo, napsáno, Uzavřeno, událost review s id recenze, připomínky končí', async () => {
  const { raw, db } = freshDb();
  const a = job(raw, 'Jan Novák');
  await confirmRealization(db, a.job, '2026-12-01', null, NOW);
  await recordReviewRequest(db, { jobId: a.job, customerId: a.c, to: 'x@x.cz', subject: 'S', text: 'T', messageId: '<p@x>', inReplyTo: null, attempt: 1, actor: null, at: '2026-12-02T09:00:00.000Z' });
  assert.equal(raw.prepare('SELECT stage FROM jobs WHERE id = ?').get(a.job).stage, 'hodnoceni');
  const later = new Date('2026-12-20T08:00:00.000Z');
  assert.deepEqual((await dueReviewRequests(db, later)).map((r) => r.jobId), [a.job], 'bez párování by šla připomínka');

  const { pending } = await pendingReviewMatches(db, [review(), review({ id: 'google-x', author: 'Petr Svoboda' })]);
  assert.deepEqual(plain(pending.map((p) => [p.review.id, p.suggestion.jobId, p.suggestion.customerName])), [['google-2026-12-08-jan-novak', a.job, 'Jan Novák']]);
  assert.match(pending[0].suggestion.reason, /6 dní po realizaci/);

  const res = await confirmReviewMatch(db, review(), a.job, 'admin@x.cz', NOW);
  assert.deepEqual({ ...res }, { closed: true });
  const j = raw.prepare('SELECT stage, review_status FROM jobs WHERE id = ?').get(a.job);
  assert.deepEqual({ ...j }, { stage: 'uzavreno', review_status: 'napsano' });
  const m = raw.prepare('SELECT source, job_id, status, author, rating, reviewed_at, decided_by FROM review_matches').get();
  assert.deepEqual({ ...m }, { source: 'google', job_id: a.job, status: 'potvrzeno', author: 'Jan Novák', rating: 5, reviewed_at: '2026-12-08', decided_by: 'admin@x.cz' });
  const ev = raw.prepare(`SELECT payload FROM job_events WHERE job_id = ? AND type = 'review' ORDER BY id DESC`).get(a.job);
  assert.deepEqual(JSON.parse(ev.payload), { status: 'napsano', reviewId: 'google-2026-12-08-jan-novak', source: 'google', rating: 5 });
  const stage = raw.prepare(`SELECT payload FROM job_events WHERE job_id = ? AND type = 'stage' ORDER BY id DESC`).get(a.job);
  assert.deepEqual(JSON.parse(stage.payload), { from: 'hodnoceni', to: 'uzavreno', reviewId: 'google-2026-12-08-jan-novak' });

  assert.equal((await dueReviewRequests(db, later)).length, 0, 'připomínka se už nenabízí');
  assert.equal((await pendingReviewMatches(db, [review()])).pending.length, 0, 'rozhodnutá recenze se nenabízí');
  await assert.rejects(confirmReviewMatch(db, review(), a.job, 'admin@x.cz', NOW), /už bylo rozhodnuto/);
});

test('napsáno zastaví i první poděkování (stav hotovo, bez prosby)', async () => {
  const { raw, db } = freshDb();
  const a = job(raw, 'Jan Novák');
  await confirmRealization(db, a.job, '2026-12-01', null, NOW);
  assert.equal((await dueReviewRequests(db, NOW)).length, 1);
  assert.deepEqual({ ...(await confirmReviewMatch(db, review(), a.job, null, NOW)) }, { closed: true });
  assert.equal((await dueReviewRequests(db, NOW)).length, 0);
});

test('zamítnutí: recenze se už nenabídne a nic na zakázce nemění', async () => {
  const { raw, db } = freshDb();
  const a = job(raw, 'Jan Novák');
  await confirmRealization(db, a.job, '2026-12-01', null, NOW);
  assert.equal((await pendingReviewMatches(db, [review()])).pending.length, 1);
  await rejectReviewMatch(db, review(), 'admin@x.cz', NOW);
  assert.equal((await pendingReviewMatches(db, [review()])).pending.length, 0);
  const m = raw.prepare('SELECT job_id, status FROM review_matches').get();
  assert.deepEqual({ ...m }, { job_id: null, status: 'zamitnuto' });
  const j = raw.prepare('SELECT stage, review_status FROM jobs WHERE id = ?').get(a.job);
  assert.deepEqual({ ...j }, { stage: 'hotovo', review_status: 'nevyzadano' });
  await assert.rejects(confirmReviewMatch(db, review(), a.job, 'admin@x.cz', NOW), /už bylo rozhodnuto/);
  assert.equal(raw.prepare('SELECT review_status FROM jobs WHERE id = ?').get(a.job).review_status, 'nevyzadano');
});

test('nepovolený přechod do Uzavřeno: párování a napsáno se uloží, stav zůstane', async () => {
  const { raw, db } = freshDb();
  const a = job(raw, 'Jan Novák', { stage: 'prijato' });
  raw.prepare(`UPDATE jobs SET realized_at = '2026-12-01' WHERE id = ?`).run(a.job);
  const { pending } = await pendingReviewMatches(db, [review()]);
  assert.equal(pending[0].suggestion.jobId, a.job);
  assert.deepEqual({ ...(await confirmReviewMatch(db, review(), a.job, 'admin@x.cz', NOW)) }, { closed: false });
  const j = raw.prepare('SELECT stage, review_status FROM jobs WHERE id = ?').get(a.job);
  assert.deepEqual({ ...j }, { stage: 'prijato', review_status: 'napsano' });
  assert.equal(raw.prepare(`SELECT count(*) n FROM review_matches WHERE status = 'potvrzeno'`).get().n, 1);
  assert.equal(raw.prepare(`SELECT count(*) n FROM job_events WHERE job_id = ? AND type = 'stage'`).get(a.job).n, 0);
  await assert.rejects(confirmReviewMatch(db, review({ id: 'other' }), 99999, null, NOW), /neexistuje/);
});

test('kandidáti: ztracené a nerealizované zakázky ani sloučené kontakty se nenabízí', async () => {
  const { raw, db } = freshDb();
  job(raw, 'Jan Novák', { stage: 'odeslano' });
  const merged = job(raw, 'Jan Novák', { stage: 'hotovo' });
  const main = job(raw, 'Jan Novák', { stage: 'hotovo' });
  raw.prepare('UPDATE jobs SET realized_at = ? WHERE id IN (?, ?)').run('2026-12-01', merged.job, main.job);
  raw.prepare('UPDATE customers SET merged_into_id = ? WHERE id = ?').run(main.c, merged.c);
  const { pending, candidates } = await pendingReviewMatches(db, [review()]);
  assert.deepEqual(candidates.map((c) => c.jobId), [main.job]);
  assert.equal(pending[0].suggestion.jobId, main.job);
});

test('selhání uprostřed potvrzení nic neuloží a potvrzení jde zopakovat', async () => {
  const { raw, db } = freshDb();
  const a = job(raw, 'Jan Novák');
  await confirmRealization(db, a.job, '2026-12-01', null, NOW);
  await recordReviewRequest(db, { jobId: a.job, customerId: a.c, to: 'x@x.cz', subject: 'S', text: 'T', messageId: '<p@x>', inReplyTo: null, attempt: 1, actor: null, at: '2026-12-02T09:00:00.000Z' });
  const later = new Date('2026-12-20T08:00:00.000Z');
  const eventsBefore = raw.prepare('SELECT count(*) n FROM job_events').get().n;

  // Zápis události selže až po vložení párování a změně zakázky.
  raw.exec(`CREATE TRIGGER fail_events BEFORE INSERT ON job_events BEGIN SELECT RAISE(ABORT, 'boom'); END`);
  await assert.rejects(confirmReviewMatch(db, review(), a.job, 'admin@x.cz', NOW), /boom/);
  assert.equal(raw.prepare('SELECT count(*) n FROM review_matches').get().n, 0);
  const j = raw.prepare('SELECT stage, review_status FROM jobs WHERE id = ?').get(a.job);
  assert.deepEqual({ ...j }, { stage: 'hodnoceni', review_status: 'vyzadano' });
  assert.equal(raw.prepare('SELECT count(*) n FROM job_events').get().n, eventsBefore);
  assert.equal((await pendingReviewMatches(db, [review()])).pending.length, 1, 'recenze se dál nabízí');
  assert.equal((await dueReviewRequests(db, later)).length, 1, 'připomínka zatím běží');

  raw.exec('DROP TRIGGER fail_events');
  assert.deepEqual({ ...(await confirmReviewMatch(db, review(), a.job, 'admin@x.cz', NOW)) }, { closed: true });
  const done = raw.prepare('SELECT stage, review_status FROM jobs WHERE id = ?').get(a.job);
  assert.deepEqual({ ...done }, { stage: 'uzavreno', review_status: 'napsano' });
  assert.equal((await dueReviewRequests(db, later)).length, 0);
});

test('souběžné potvrzení téže recenze: druhé skončí hláškou a nic nezdvojí', async () => {
  const { raw, db } = freshDb();
  const a = job(raw, 'Jan Novák');
  const b = job(raw, 'Jan Novák');
  raw.prepare(`UPDATE jobs SET stage = 'hotovo', realized_at = '2026-12-01' WHERE id IN (?, ?)`).run(a.job, b.job);
  // Druhé potvrzení prošlo kontrolou dřív, než první zapsalo – rozhodne PRIMARY KEY v dávce.
  const first = db.prepare.bind(db);
  let injected = false;
  const racing = {
    ...db,
    prepare(q) {
      if (!injected && q.startsWith('SELECT 1 AS x FROM review_matches')) {
        injected = true;
        raw.prepare(`INSERT INTO review_matches (review_id, source, job_id, status, decided_at) VALUES (?, 'google', ?, 'potvrzeno', ?)`).run(review().id, a.job, NOW.toISOString());
        return { bind: () => ({ first: async () => null }) };
      }
      return first(q);
    },
  };
  await assert.rejects(confirmReviewMatch(racing, review(), b.job, 'admin@x.cz', NOW), /už bylo rozhodnuto/);
  const j = raw.prepare('SELECT stage, review_status FROM jobs WHERE id = ?').get(b.job);
  assert.deepEqual({ ...j }, { stage: 'hotovo', review_status: null });
});

test('výběr „Jiná zakázka“ nabízí všechny kandidáty (i nad 100)', async () => {
  const { raw, db } = freshDb();
  for (let i = 0; i < 101; i++) {
    const { job: id } = job(raw, `Zákazník ${i}`, { stage: 'hotovo' });
    raw.prepare('UPDATE jobs SET realized_at = ? WHERE id = ?').run(new Date(Date.UTC(2026, 0, 1) + i * 86_400_000).toISOString().slice(0, 10), id);
  }
  const { candidates } = await pendingReviewMatches(db, [review()]);
  const options = plain(matchJobOptions(candidates));
  assert.equal(options.length, 101);
  assert.match(options[0].label, /^Zákazník 100 · realizace 2026-04-11$/, 'nejnovější realizace první');
  assert.match(options[100].label, /^Zákazník 0 · realizace 2026-01-01$/);
});

test('načtení z workeru: výpadek, chybový status, timeout a chybějící URL = prázdný seznam', async () => {
  const ok = await fetchWorkerReviews('https://w.test', { fetch: async () => ({ ok: true, json: async () => ({ reviews: [review()] }) }) });
  assert.deepEqual(plain(ok.map((r) => r.id)), ['google-2026-12-08-jan-novak']);
  assert.equal((await fetchWorkerReviews('https://w.test', { fetch: async () => { throw new Error('network'); } })).length, 0);
  assert.equal((await fetchWorkerReviews('https://w.test', { fetch: async () => ({ ok: false, json: async () => ({}) }) })).length, 0);
  assert.equal((await fetchWorkerReviews('https://w.test', { fetch: async () => ({ ok: true, json: async () => { throw new SyntaxError('html'); } }) })).length, 0);
  const hanging = (_url, init) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(init.signal.reason)));
  const started = Date.now();
  // AbortSignal.timeout nedrží event loop; bez vlastního časovače by Node test ukončil dřív, než timeout vyprší.
  const keepAlive = setInterval(() => {}, 1000);
  try {
    assert.equal((await fetchWorkerReviews('https://w.test', { fetch: hanging, timeoutMs: 30 })).length, 0);
  } finally {
    clearInterval(keepAlive);
  }
  assert.ok(Date.now() - started < 2000, 'timeout nečeká na worker');
  assert.equal((await fetchWorkerReviews(null)).length, 0);
});
