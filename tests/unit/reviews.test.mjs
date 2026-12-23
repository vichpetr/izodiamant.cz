// Realizace a prosba o hodnocení (src/lib/quotes/reviews.ts) nad db/schema.sql v SQLite.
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
  const context = { exports: {}, require: (m) => modules[m], console: { warn() {} }, Date, JSON, Number, Set, Object, Error, String, Math, Array, crypto, btoa, Uint8Array };
  vm.runInNewContext(source, context);
  return context.exports;
}

const pipeline = load('src/lib/quotes/pipeline.ts');
const jobs = load('src/lib/quotes/jobs.ts', { './pipeline': pipeline });
const model = { QUOTE_AUTHOR: { name: 'Václav Ropek', company: 'IZODIAMANT – sanace zdiva' } };
const reviewLink = load('src/lib/quotes/reviewLink.ts');
const reviews = load('src/lib/quotes/reviews.ts', { './pipeline': pipeline, './jobs': jobs, './model': model, './reviewLink': reviewLink });
const { acceptJob, confirmRealization, dueReviewRequests, realizationJobFor, recordReviewRequest, reviewEmail, reviewThreadAnchor, setReviewStatus } = reviews;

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
        }),
      };
    },
  };
  return { raw, db };
}

const ins = (raw, sql, ...v) => Number(raw.prepare(sql).run(...v).lastInsertRowid);
const NOW = new Date('2026-12-10T08:00:00.000Z');
const daysAgo = (n) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const later = (n) => new Date(NOW.getTime() + n * 86_400_000);

function setup(raw, { email = 'anna@x.cz' } = {}) {
  const c = ins(raw, `INSERT INTO customers (name, email, source, created_at) VALUES ('Anna', ?, 'kontakt', ?)`, email, daysAgo(60));
  const job = ins(raw, `INSERT INTO jobs (customer_id, stage, source, created_at, updated_at) VALUES (?, 'odeslano', 'email', ?, ?)`, c, daysAgo(60), daysAgo(60));
  const quote = ins(
    raw,
    `INSERT INTO quotes (customer_id, client_name, client_email, status, job_id, created_at, updated_at) VALUES (?, 'Anna', ?, 'odeslano', ?, ?, ?)`,
    c, email, job, daysAgo(50), daysAgo(50),
  );
  return { c, job, quote };
}

test('přijato s termínem → naplánováno, realizace → hotovo, nabídka přijatá, kontakt s datem realizace', async () => {
  const { raw, db } = freshDb();
  const { job, quote, c } = setup(raw);
  await acceptJob(db, job, '2026-12-20T06:00:00.000Z', 'admin@x.cz', NOW);
  let j = raw.prepare('SELECT stage, next_step, next_step_at FROM jobs WHERE id = ?').get(job);
  assert.deepEqual({ ...j }, { stage: 'realizace', next_step: 'Realizace', next_step_at: '2026-12-20T06:00:00.000Z' });
  assert.equal(raw.prepare('SELECT status FROM quotes WHERE id = ?').get(quote).status, 'prijato');

  await confirmRealization(db, job, '2026-12-09', 'admin@x.cz', NOW);
  j = raw.prepare('SELECT stage, realized_at, review_status, next_step FROM jobs WHERE id = ?').get(job);
  assert.deepEqual({ ...j }, { stage: 'hotovo', realized_at: '2026-12-09', review_status: 'nevyzadano', next_step: null });
  assert.equal(raw.prepare('SELECT realized_at FROM customers WHERE id = ?').get(c).realized_at, '2026-12-09');
  const stages = raw.prepare(`SELECT payload FROM job_events WHERE job_id = ? AND type = 'stage' ORDER BY id`).all(job).map((r) => JSON.parse(r.payload).to);
  assert.deepEqual(stages, ['realizace', 'hotovo']);
});

test('poděkování hned po realizaci, připomínka po 6 dnech, víc ne; odpověď klienta připomínku zastaví', async () => {
  const { raw, db } = freshDb();
  const a = setup(raw);
  const b = setup(raw, { email: 'bob@x.cz' });
  setup(raw, { email: null }); // bez e-mailu nikdy
  await confirmRealization(db, a.job, '2026-12-09', null, NOW);
  await confirmRealization(db, b.job, '2026-12-09', null, NOW);
  // Realizace s budoucím datem počká.
  const c = setup(raw, { email: 'cyril@x.cz' });
  await confirmRealization(db, c.job, '2026-12-15', null, NOW);

  let due = await dueReviewRequests(db, NOW);
  assert.deepEqual(due.map((r) => [r.jobId, r.attempt]).sort(), [[a.job, 1], [b.job, 1]].sort());

  for (const job of [a.job, b.job]) {
    raw.prepare(`INSERT INTO messages (job_id, direction, kind, message_id, status, created_at) VALUES (?, 'out', 'nabidka', ?, 'ok', ?)`).run(job, `<n${job}@x>`, daysAgo(40));
  }
  assert.equal(await reviewThreadAnchor(db, a.job), `<n${a.job}@x>`);
  for (const r of due) {
    await recordReviewRequest(db, { jobId: r.jobId, customerId: r.customerId, to: r.email, subject: 'S', text: 'T', messageId: `<p${r.jobId}@x>`, inReplyTo: null, attempt: 1, actor: null, at: NOW.toISOString() });
  }
  assert.equal(raw.prepare('SELECT review_status FROM jobs WHERE id = ?').get(a.job).review_status, 'vyzadano');
  assert.equal(raw.prepare(`SELECT count(*) n FROM email_log`).get().n, 0, 'audit zapisuje jen transport');
  assert.equal((await dueReviewRequests(db, NOW)).length, 0);
  assert.deepEqual((await dueReviewRequests(db, later(5))).map((r) => r.jobId), [c.job], 'jen Cyril, jehož realizace mezitím proběhla');

  // Bob mezitím odpověděl – připomínka jde jen Anně.
  raw.prepare(`INSERT INTO messages (job_id, direction, kind, status, created_at) VALUES (?, 'in', 'odpoved', 'ok', ?)`).run(b.job, later(1).toISOString());
  due = (await dueReviewRequests(db, later(7))).filter((r) => r.jobId !== c.job);
  assert.deepEqual(due.map((r) => [r.jobId, r.attempt]), [[a.job, 2]]);

  await recordReviewRequest(db, { jobId: a.job, customerId: a.c, to: 'anna@x.cz', subject: 'S2', text: 'T', messageId: '<reminder@x>', inReplyTo: null, attempt: 2, actor: null, at: later(7).toISOString() });
  assert.equal((await dueReviewRequests(db, later(30))).filter((r) => r.jobId === a.job).length, 0, 'víc než 2 pokusy ne');
});

test('napsáno / reklamace zastaví prosbu; staré poděkování z audit logu se započítá', async () => {
  const { raw, db } = freshDb();
  const a = setup(raw);
  const b = setup(raw, { email: 'bob@x.cz' });
  await confirmRealization(db, a.job, '2026-12-01', null, NOW);
  await confirmRealization(db, b.job, '2026-12-01', null, NOW);
  await setReviewStatus(db, a.job, 'reklamace', 'admin@x.cz');
  // Bob dostal poděkování starým tlačítkem v Zákaznících před 3 dny.
  raw.prepare(`INSERT INTO email_log (customer_id, to_email, subject, status, sent_by, sent_at) VALUES (?, 'bob@x.cz', 'S', 'sent', 'admin', ?)`).run(b.c, daysAgo(3));
  assert.equal((await dueReviewRequests(db, NOW)).length, 0);
  const [r] = await dueReviewRequests(db, later(4));
  assert.equal(r.jobId, b.job);
  assert.equal(r.attempt, 2);
});

test('text e-mailu: loga Google, Mapy.com a Facebook s tlačítkem Hodnotit a odkazem, escapované jméno, bez podmínek', () => {
  const first = reviewEmail('Dobrý den, pane Nováku');
  assert.match(first.html, /Dobrý den, pane Nováku,</);
  // Nesmysl nebo HTML v oslovení → neutrální „Dobrý den,“.
  assert.match(reviewEmail('Dobrý den, <b>x</b>,').html, /<p[^>]*>Dobrý den,<\/p>/);
  assert.match(reviewEmail('Ahoj Jane,').html, /<p[^>]*>Dobrý den,<\/p>/);
  for (const logo of ['google.png', 'mapy.png', 'facebook.png']) assert.match(first.html, new RegExp(`https://izodiamant\\.cz/images/email/${logo}`));
  assert.equal(first.html.match(/>Hodnotit</g).length, 3);
  assert.match(first.html, /odkaz\.png[^>]*>g\.page\/r\/CUCprMsY1Ue…</);
  assert.match(first.html, /odkaz\.png[^>]*>firmy\.cz\/detail\/1350…</);
  assert.doesNotMatch(first.html + first.text, /sleva|doživotní/i);
  assert.match(first.text, /g\.page/);
  const second = reviewEmail(null, 2);
  assert.notEqual(second.subject, first.subject);
  assert.match(second.html, /Dobrý den,/);
});

test('datum realizace u kontaktu: hotová zakázka, jedno poděkování na kontakt i při dvou hotových zakázkách', async () => {
  const { raw, db } = freshDb();
  const { c, job } = setup(raw);
  const lost = ins(raw, `INSERT INTO jobs (customer_id, stage, source, created_at, updated_at) VALUES (?, 'odmitnuto', 'email', ?, ?)`, c, daysAgo(1), daysAgo(1));
  const planned = ins(raw, `INSERT INTO jobs (customer_id, stage, source, created_at, updated_at) VALUES (?, 'realizace', 'email', ?, ?)`, c, daysAgo(40), daysAgo(40));
  assert.equal(await realizationJobFor(db, c, 'admin@x.cz'), planned, 'naplánovaná zakázka má přednost před novější i ztracenou');
  assert.ok(lost && job);

  // Kontakt bez zakázky dostane ruční hotovou.
  const solo = ins(raw, `INSERT INTO customers (name, email, source, created_at) VALUES ('Cyril', 'cyril@x.cz', 'manual', ?)`, daysAgo(5));
  const created = await realizationJobFor(db, solo, 'admin@x.cz');
  assert.equal(raw.prepare('SELECT customer_id, source FROM jobs WHERE id = ?').get(created).customer_id, solo);

  // Dvě hotové zakázky téhož kontaktu (např. duplicita) = jedno poděkování, k té poslední.
  await confirmRealization(db, planned, '2026-12-05', 'admin@x.cz', NOW);
  await confirmRealization(db, job, '2026-12-05', 'admin@x.cz', NOW);
  const due = (await dueReviewRequests(db, NOW)).filter((r) => r.customerId === c);
  assert.deepEqual(due.map((r) => r.jobId), [Math.max(planned, job)]);
});

test('odhlášenému klientovi se poděkování nenabízí, po nové poptávce zase ano', async () => {
  const { raw, db } = freshDb();
  const { job } = setup(raw, { email: 'Anna@x.cz' });
  await confirmRealization(db, job, '2026-12-01', 'admin', NOW);
  assert.equal((await dueReviewRequests(db, NOW)).length, 1);
  raw.prepare(`INSERT INTO email_optouts (email_norm, source, created_at) VALUES ('anna@x.cz', 'odkaz', ?)`).run(daysAgo(1));
  assert.equal((await dueReviewRequests(db, NOW)).length, 0);
  await assert.rejects(reviews.sendReviewRequest(db, job, async () => assert.fail('nesmí odejít'), 'admin', undefined, { now: NOW }), /odhlásil/);
  raw.prepare(`UPDATE email_optouts SET removed_at = ?, removed_reason = 'poptavka-web'`).run(daysAgo(0));
  assert.equal((await dueReviewRequests(db, NOW)).length, 1);
});
