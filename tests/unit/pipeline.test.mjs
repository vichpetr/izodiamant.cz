// Pipeline stav zakázky (src/lib/quotes/pipeline.ts) nad db/schema.sql v SQLite.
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
const model = { QUOTE_AUTHOR: { name: 'Václav Ropek', company: 'IZODIAMANT – sanace zdiva' } };
const reviews = load('src/lib/quotes/reviews.ts', { './jobs': jobs, './model': model, './pipeline': pipeline });
const { STAGES, TRANSITIONS, LOST_REASONS, allowedTargets, canTransition, lostReasonLabel, stageLabel, transitionStage } = pipeline;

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

const T0 = '2026-12-01T08:00:00.000Z';
const NOW = '2026-12-10T08:00:00.000Z';

function job(raw, stage, extra = {}) {
  const c = Number(raw.prepare(`INSERT INTO customers (name, email, source, created_at) VALUES ('Anna', 'anna@x.cz', 'kontakt', ?)`).run(T0).lastInsertRowid);
  const id = Number(
    raw
      .prepare(`INSERT INTO jobs (customer_id, stage, source, next_step, next_step_at, lost_reason, created_at, updated_at) VALUES (?, ?, 'email', ?, ?, ?, ?, ?)`)
      .run(c, stage, extra.nextStep ?? null, extra.nextStepAt ?? null, extra.lostReason ?? null, T0, T0).lastInsertRowid,
  );
  return { id, c };
}
const row = (raw, id) => ({ ...raw.prepare('SELECT stage, lost_reason, next_step, updated_at FROM jobs WHERE id = ?').get(id) });
const events = (raw, id) => raw.prepare(`SELECT payload FROM job_events WHERE job_id = ? AND type = 'stage' ORDER BY id`).all(id).map((r) => JSON.parse(r.payload));

test('stavy: české popisky, staré kódy se čtou jako nové stavy, neznámý kód se ukáže tak, jak je', () => {
  for (const s of STAGES) assert.ok(stageLabel(s) && stageLabel(s) !== s, `popisek pro ${s}`);
  assert.equal(stageLabel('realizace'), 'Naplánováno');
  assert.equal(stageLabel('hotovo'), 'Realizováno');
  assert.equal(stageLabel('hodnoceni'), 'Hodnocení vyžádáno');
  assert.equal(stageLabel('odmitnuto'), 'Ztraceno');
  assert.equal(stageLabel('poptavka'), 'Nová poptávka');
  assert.equal(stageLabel('nabidka'), 'Nabídka v přípravě');
  assert.equal(stageLabel('neco_noveho'), 'neco_noveho');
  assert.equal(stageLabel(null), '—');
  assert.equal(lostReasonLabel('bez_odpovedi'), 'Bez odpovědi');
  assert.equal(lostReasonLabel('bez reakce klienta'), 'bez reakce klienta', 'starý volný text zůstane');
  assert.equal(lostReasonLabel(null), null);
  assert.deepEqual(Object.keys(LOST_REASONS), ['cena', 'termin', 'konkurence', 'bez_odpovedi', 'mimo_obor']);
});

test('graf přechodů: jen známé stavy, bez smyček, uzavřeno je konečné, dotaz jde převést na poptávku', () => {
  assert.deepEqual(Object.keys(TRANSITIONS).sort(), [...STAGES].sort());
  for (const [from, targets] of Object.entries(TRANSITIONS)) {
    for (const to of targets) {
      assert.ok(STAGES.includes(to), `${from} → ${to}`);
      assert.notEqual(from, to);
    }
  }
  assert.deepEqual([...allowedTargets('uzavreno')], []);
  assert.ok(canTransition('dotaz', 'poptavka'));
  assert.ok(canTransition('odeslano', 'jednani'));
  assert.ok(canTransition('jednani', 'prijato'));
  assert.ok(canTransition('realizace', 'hotovo'));
  assert.ok(canTransition('hotovo', 'hodnoceni'));
  assert.ok(canTransition('odmitnuto', 'nabidka'), 'ztracenou zakázku lze znovu otevřít');
  assert.ok(!canTransition('hotovo', 'nabidka'));
  assert.ok(!canTransition('uzavreno', 'poptavka'));
  assert.ok(!canTransition('hotovo', 'odmitnuto'), 'realizovaná zakázka se neztrácí');
  assert.ok(!canTransition('dotaz', 'odeslano'));
  assert.ok(!canTransition('neznamy', 'nabidka'));
  assert.deepEqual([...allowedTargets('hotovo')], ['hodnoceni', 'uzavreno']);
});

test('transitionStage: povolený přechod zapíše stav, updated_at a událost s from/to', async () => {
  const { raw, db } = freshDb();
  const { id } = job(raw, 'odeslano');
  assert.equal(await transitionStage(db, id, 'jednani', { actor: 'admin@x.cz', at: NOW }), true);
  assert.deepEqual(row(raw, id), { stage: 'jednani', lost_reason: null, next_step: null, updated_at: NOW });
  assert.deepEqual(events(raw, id), [{ from: 'odeslano', to: 'jednani' }]);
  assert.equal(raw.prepare(`SELECT actor FROM job_events WHERE job_id = ?`).get(id).actor, 'admin@x.cz');
});

test('transitionStage: zakázaný přechod vyhodí chybu a nic nezmění', async () => {
  const { raw, db } = freshDb();
  const { id } = job(raw, 'hotovo');
  await assert.rejects(transitionStage(db, id, 'nabidka', { actor: null, at: NOW }), /Realizováno.*Nabídka v přípravě/);
  assert.equal(row(raw, id).stage, 'hotovo');
  assert.deepEqual(events(raw, id), []);
  await assert.rejects(transitionStage(db, 999, 'nabidka', { actor: null }), /neexistuje/);
});

test('Ztraceno: bez platného důvodu nejde; s důvodem uloží kód a smaže další krok; znovuotevření důvod smaže', async () => {
  const { raw, db } = freshDb();
  const { id } = job(raw, 'odeslano', { nextStep: 'Zavolat', nextStepAt: NOW });
  await assert.rejects(transitionStage(db, id, 'odmitnuto', { actor: null, at: NOW }), /důvod/);
  await assert.rejects(transitionStage(db, id, 'odmitnuto', { actor: null, reason: 'drahé', at: NOW }), /důvod/);
  assert.equal(row(raw, id).stage, 'odeslano');

  await transitionStage(db, id, 'odmitnuto', { actor: null, reason: 'cena', at: NOW });
  assert.deepEqual(row(raw, id), { stage: 'odmitnuto', lost_reason: 'cena', next_step: null, updated_at: NOW });
  assert.deepEqual(events(raw, id), [{ from: 'odeslano', to: 'odmitnuto', reason: 'cena' }]);

  await transitionStage(db, id, 'jednani', { actor: null, at: NOW });
  assert.deepEqual(row(raw, id), { stage: 'jednani', lost_reason: null, next_step: null, updated_at: NOW });
});

test('automatický přechod (onlyFrom) a stejný stav jsou tiché; force jen pro přenos historie', async () => {
  const { raw, db } = freshDb();
  const { id } = job(raw, 'odeslano');
  assert.equal(await transitionStage(db, id, 'nabidka', { actor: 'system', onlyFrom: ['poptavka'] }), false);
  assert.equal(await transitionStage(db, id, 'odeslano', { actor: 'system' }), false);
  assert.equal(row(raw, id).updated_at, T0);
  assert.deepEqual(events(raw, id), []);

  const lost = job(raw, 'odmitnuto', { lostReason: 'bez reakce klienta' }).id;
  assert.equal(await transitionStage(db, lost, 'hotovo', { actor: 'system', force: true, event: { source: 'backfill' } }), true);
  assert.deepEqual(events(raw, lost), [{ from: 'odmitnuto', to: 'hotovo', source: 'backfill' }]);
});

test('nabídka odeslána: zakázka → Nabídka odeslána; po přijetí už se stav nevrací', async () => {
  const { raw, db } = freshDb();
  const { id } = job(raw, 'nabidka');
  await jobs.markQuoteSent(db, 1, id, 'admin@x.cz');
  assert.equal(row(raw, id).stage, 'odeslano');
  assert.deepEqual(events(raw, id), [{ from: 'nabidka', to: 'odeslano', quoteId: 1 }]);

  const accepted = job(raw, 'prijato').id;
  await jobs.markQuoteSent(db, 2, accepted, 'admin@x.cz');
  assert.equal(row(raw, accepted).stage, 'prijato');
});

test('realizace a hodnocení: přes pipeline, oprava data realizace stav nemění, poděkování → Hodnocení vyžádáno', async () => {
  const { raw, db } = freshDb();
  const { id } = job(raw, 'odeslano');
  await assert.rejects(reviews.acceptJob(db, job(raw, 'hotovo').id, null, 'admin@x.cz'), /nelze přejít/);

  await reviews.confirmRealization(db, id, '2026-12-05', 'admin@x.cz', new Date(NOW));
  assert.equal(row(raw, id).stage, 'hotovo');
  await reviews.recordReviewRequest(db, { jobId: id, customerId: 1, to: 'anna@x.cz', subject: 'Děkujeme', text: 'Děkujeme', messageId: '<a@x>', inReplyTo: null, attempt: 1, actor: 'admin@x.cz', at: NOW });
  assert.equal(row(raw, id).stage, 'hodnoceni');

  await reviews.confirmRealization(db, id, '2026-12-06', 'admin@x.cz', new Date(NOW));
  assert.deepEqual({ ...raw.prepare('SELECT stage, realized_at FROM jobs WHERE id = ?').get(id) }, { stage: 'hodnoceni', realized_at: '2026-12-06' });
  assert.deepEqual(events(raw, id).map((e) => e.to), ['hotovo', 'hodnoceni']);

  const reminder = await reviews.dueReviewRequests(db, new Date('2026-12-20T08:00:00.000Z'));
  assert.deepEqual(reminder.map((r) => [r.jobId, r.attempt]), [[id, 2]], 'připomínka hodnocení běží i ve stavu Hodnocení vyžádáno');
});

test('odeslání nabídky převede do Nabídka odeslána z každého stavu před odesláním', async () => {
  const { raw, db } = freshDb();
  for (const from of jobs.SENDABLE_STAGES) {
    assert.ok(canTransition(from, 'odeslano'), `graf: ${from} → odeslano`);
    const { id } = job(raw, from);
    await jobs.markQuoteSent(db, 1, id, 'admin@x.cz');
    assert.equal(row(raw, id).stage, 'odeslano', `z ${from}`);
  }
});

test('realizace u kontaktu: uzavřený dotaz bez data realizace se přeskočí, datum dostane otevřená poptávka', async () => {
  const { raw, db } = freshDb();
  const { id: closed, c } = job(raw, 'uzavreno');
  const open = Number(
    raw.prepare(`INSERT INTO jobs (customer_id, stage, source, created_at, updated_at) VALUES (?, 'poptavka', 'kontakt', ?, ?)`).run(c, T0, T0).lastInsertRowid,
  );
  const picked = await reviews.realizationJobFor(db, c, 'admin@x.cz');
  assert.equal(picked, open);
  await reviews.confirmRealization(db, picked, '2026-12-05', 'admin@x.cz', new Date(NOW));
  assert.deepEqual({ ...raw.prepare('SELECT stage, realized_at FROM jobs WHERE id = ?').get(open) }, { stage: 'hotovo', realized_at: '2026-12-05' });
  assert.equal(raw.prepare('SELECT realized_at FROM jobs WHERE id = ?').get(closed).realized_at, null);

  raw.prepare(`UPDATE jobs SET stage = 'uzavreno' WHERE id = ?`).run(open);
  assert.equal(await reviews.realizationJobFor(db, c, 'admin@x.cz'), open, 'uzavřená zakázka s realizací se vybere');
});

test('zrušení plánování: Naplánováno → Přijato smaže termín realizace z dalšího kroku, přeplánování ho změní', async () => {
  const { raw, db } = freshDb();
  const { id } = job(raw, 'odeslano');
  await reviews.acceptJob(db, id, '2026-12-20T06:00:00.000Z', 'admin@x.cz', new Date(NOW));
  await reviews.acceptJob(db, id, '2026-12-22T06:00:00.000Z', 'admin@x.cz', new Date(NOW));
  assert.deepEqual({ ...raw.prepare('SELECT stage, next_step, next_step_at FROM jobs WHERE id = ?').get(id) }, { stage: 'realizace', next_step: 'Realizace', next_step_at: '2026-12-22T06:00:00.000Z' });
  await reviews.acceptJob(db, id, null, 'admin@x.cz', new Date(NOW));
  assert.deepEqual({ ...raw.prepare('SELECT stage, next_step, next_step_at FROM jobs WHERE id = ?').get(id) }, { stage: 'prijato', next_step: null, next_step_at: null });

  const other = job(raw, 'realizace', { nextStep: 'Zavolat', nextStepAt: NOW }).id;
  await reviews.acceptJob(db, other, null, 'admin@x.cz', new Date(NOW));
  assert.equal(row(raw, other).next_step, 'Zavolat', 'jiný ruční krok zůstane');
});
