// Připomínky (src/lib/quotes/followup.ts) nad db/schema.sql v SQLite.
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
  const context = { exports: {}, require: (m) => modules[m], console: { warn() {} }, Date, JSON, Number, Set, Object, Error, String, Math, Array };
  vm.runInNewContext(source, context);
  return context.exports;
}

const pipeline = load('src/lib/quotes/pipeline.ts');
const jobs = load('src/lib/quotes/jobs.ts', { './pipeline': pipeline });
const { dueFollowUps, dueNextSteps, markLost, setNextStep, snoozeJob } = load('src/lib/quotes/followup.ts', { './pipeline': pipeline, './jobs': jobs });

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

function setup(raw, { status, created, updated = created, stage = 'nabidka', email = 'anna@x.cz', missing = null }) {
  const c = ins(raw, `INSERT INTO customers (name, email, source, created_at) VALUES ('Anna', ?, 'kontakt', ?)`, email, created);
  const job = ins(raw, `INSERT INTO jobs (customer_id, stage, source, created_at, updated_at) VALUES (?, ?, 'email', ?, ?)`, c, stage, created, created);
  const quote = ins(
    raw,
    `INSERT INTO quotes (number, customer_id, client_name, client_email, city, status, missing, job_id, created_at, updated_at)
     VALUES ('NAB-' || abs(random()), ?, 'Anna', ?, 'Kolín', ?, ?, ?, ?, ?)`,
    c, email, status, missing, job, created, updated,
  );
  return { c, job, quote };
}

const qm = (raw, quote, kind, at, direction = 'out') =>
  ins(raw, `INSERT INTO quote_messages (quote_id, direction, kind, subject, status, created_at) VALUES (?, ?, ?, 'S', 'ok', ?)`, quote, direction, kind, at);

test('čeká na údaje: po 5 dnech bez pohybu dotaz na podklady, po připomínce a týdnu návrh ztraceno', async () => {
  const { raw, db } = freshDb();
  const fresh = setup(raw, { status: 'ceka_na_udaje', created: daysAgo(3) });
  const old = setup(raw, { status: 'ceka_na_udaje', created: daysAgo(6), missing: '["délka zdí"]' });
  // Upravená nabídka (člověk na ní pracuje) hodiny posouvá.
  const edited = setup(raw, { status: 'ceka_na_udaje', created: daysAgo(20), updated: daysAgo(2) });

  let due = await dueFollowUps(db, NOW);
  assert.deepEqual(due.map((f) => [f.quoteId, f.kind]), [[old.quote, 'podklady']]);
  assert.deepEqual([...due[0].missing], ['délka zdí']);
  assert.equal(due[0].days, 6);
  assert.ok(fresh.quote);

  qm(raw, old.quote, 'pripominka', daysAgo(2));
  assert.equal((await dueFollowUps(db, NOW)).length, 0);
  // O pět dní později: poslední připomínka je týden stará, klient mlčí.
  due = await dueFollowUps(db, new Date(NOW.getTime() + 5 * 86_400_000));
  const byQuote = Object.fromEntries(due.map((f) => [f.quoteId, f.kind]));
  assert.equal(byQuote[old.quote], 'ztraceno');
  assert.equal(byQuote[fresh.quote], 'podklady');
  assert.equal(byQuote[edited.quote], 'podklady');
});

test('odeslaná nabídka: 7 dní → 1. připomínka, 21 dní → 2., pak po týdnu návrh ztraceno', async () => {
  const { raw, db } = freshDb();
  const { quote } = setup(raw, { status: 'odeslano', created: daysAgo(40) });
  qm(raw, quote, 'sent', daysAgo(6));
  assert.equal((await dueFollowUps(db, NOW)).length, 0);

  raw.prepare('UPDATE quote_messages SET created_at = ?').run(daysAgo(8));
  assert.deepEqual((await dueFollowUps(db, NOW)).map((f) => f.kind), ['pripominka1']);

  qm(raw, quote, 'pripominka', daysAgo(1));
  assert.equal((await dueFollowUps(db, NOW)).length, 0, 'po první připomínce se čeká do 21. dne');

  raw.prepare(`UPDATE quote_messages SET created_at = ? WHERE kind = 'sent'`).run(daysAgo(22));
  raw.prepare(`UPDATE quote_messages SET created_at = ? WHERE kind = 'pripominka'`).run(daysAgo(14));
  assert.deepEqual((await dueFollowUps(db, NOW)).map((f) => f.kind), ['pripominka2']);

  qm(raw, quote, 'pripominka', daysAgo(6));
  assert.equal((await dueFollowUps(db, NOW)).length, 0);
  raw.prepare(`UPDATE quote_messages SET created_at = ? WHERE kind = 'pripominka' AND created_at = ?`).run(daysAgo(7), daysAgo(6));
  const [lost] = await dueFollowUps(db, NOW);
  assert.equal(lost.kind, 'ztraceno');
  assert.equal(lost.reminders, 2);
});

test('odpověď klienta hodiny vynuluje, odložení a uzavřená zakázka připomínku skryjí', async () => {
  const { raw, db } = freshDb();
  const a = setup(raw, { status: 'odeslano', created: daysAgo(30) });
  qm(raw, a.quote, 'sent', daysAgo(10));
  qm(raw, a.quote, 'reply', daysAgo(3), 'in');
  const b = setup(raw, { status: 'odeslano', created: daysAgo(30) });
  qm(raw, b.quote, 'sent', daysAgo(10));
  // Odpověď zapsaná jen v modelu zakázky (messages) se počítá taky.
  raw.prepare(`INSERT INTO messages (job_id, direction, kind, created_at) VALUES (?, 'in', 'odpoved', ?)`).run(b.job, daysAgo(2));
  const c = setup(raw, { status: 'odeslano', created: daysAgo(30), stage: 'realizace' });
  qm(raw, c.quote, 'sent', daysAgo(10));
  const d = setup(raw, { status: 'odeslano', created: daysAgo(30) });
  qm(raw, d.quote, 'sent', daysAgo(10));
  // Nabídka bez záznamu o odeslání: počítá se od poslední úpravy.
  const e = setup(raw, { status: 'odeslano', created: daysAgo(30), updated: daysAgo(9) });

  assert.deepEqual((await dueFollowUps(db, NOW)).map((f) => f.quoteId).sort(), [d.quote, e.quote].sort());

  await snoozeJob(db, d.job, new Date(NOW.getTime() + 7 * 86_400_000).toISOString(), 'admin@x.cz');
  assert.deepEqual((await dueFollowUps(db, NOW)).map((f) => f.quoteId), [e.quote]);
  assert.deepEqual((await dueFollowUps(db, new Date(NOW.getTime() + 8 * 86_400_000))).map((f) => f.quoteId).sort(), [a.quote, b.quote, d.quote, e.quote].sort());
});

test('markLost: nabídka i zakázka ztracené s důvodem, jen když zakázka nemá jinou živou nabídku', async () => {
  const { raw, db } = freshDb();
  const { quote, job, c } = setup(raw, { status: 'odeslano', created: daysAgo(30) });
  const other = ins(raw, `INSERT INTO quotes (customer_id, client_name, status, job_id, created_at, updated_at) VALUES (?, 'Anna', 'ceka_na_udaje', ?, ?, ?)`, c, job, daysAgo(1), daysAgo(1));

  await assert.rejects(markLost(db, quote, '  ', 'admin@x.cz', NOW), /důvod/);
  await assert.rejects(markLost(db, quote, 'jiná firma', 'admin@x.cz', NOW), /důvod/);
  assert.equal(raw.prepare('SELECT status FROM quotes WHERE id = ?').get(quote).status, 'odeslano', 'bez důvodu se nic nezmění');

  await markLost(db, quote, 'bez_odpovedi', 'admin@x.cz', NOW);
  assert.equal(raw.prepare('SELECT status FROM quotes WHERE id = ?').get(quote).status, 'odmitnuto');
  assert.equal(raw.prepare('SELECT stage FROM jobs WHERE id = ?').get(job).stage, 'nabidka');

  await markLost(db, other, 'konkurence', 'admin@x.cz', NOW);
  const j = raw.prepare('SELECT stage, lost_reason FROM jobs WHERE id = ?').get(job);
  assert.deepEqual({ ...j }, { stage: 'odmitnuto', lost_reason: 'konkurence' });
  const ev = JSON.parse(raw.prepare(`SELECT payload FROM job_events WHERE job_id = ? AND type = 'stage'`).get(job).payload);
  assert.deepEqual({ from: ev.from, to: ev.to, reason: ev.reason }, { from: 'nabidka', to: 'odmitnuto', reason: 'konkurence' });
  assert.equal((await dueFollowUps(db, NOW)).length, 0);
});

test('další krok: v den termínu v Dnes udělat, prázdný text ho smaže', async () => {
  const { raw, db } = freshDb();
  const { job, quote } = setup(raw, { status: 'vygenerovano', created: daysAgo(3) });
  await setNextStep(db, job, 'Zavolat po prohlídce', daysAgo(-1), 'admin@x.cz');
  assert.equal((await dueNextSteps(db, NOW)).length, 0);
  const [step] = await dueNextSteps(db, new Date(NOW.getTime() + 2 * 86_400_000));
  assert.equal(step.nextStep, 'Zavolat po prohlídce');
  assert.equal(step.customerName, 'Anna');
  assert.equal(step.quoteId, quote);

  await setNextStep(db, job, '  ', daysAgo(1), 'admin@x.cz');
  const j = raw.prepare('SELECT next_step, next_step_at FROM jobs WHERE id = ?').get(job);
  assert.deepEqual({ ...j }, { next_step: null, next_step_at: null });
  // Odložení bez textu kroku v Dnes udělat nezobrazí nic.
  await snoozeJob(db, job, daysAgo(3), 'admin@x.cz');
  assert.equal((await dueNextSteps(db, NOW)).length, 0);
});

test('odhlášenému klientovi se připomínka nenabízí', async () => {
  const { raw, db } = freshDb();
  setup(raw, { status: 'ceka_na_udaje', created: daysAgo(6), email: ' Anna@x.cz' });
  assert.equal((await dueFollowUps(db, NOW)).length, 1);
  ins(raw, `INSERT INTO email_optouts (email_norm, source, created_at) VALUES ('anna@x.cz', 'odkaz', ?)`, daysAgo(1));
  assert.equal((await dueFollowUps(db, NOW)).length, 0);
});
