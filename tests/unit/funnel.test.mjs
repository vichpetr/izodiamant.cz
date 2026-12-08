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
  const context = { exports: {}, require: (m) => modules[m], Date, Intl };
  vm.runInNewContext(source, context);
  return context.exports;
}

const pipeline = load('src/lib/quotes/pipeline.ts');
const { weeklyInquiries, inquiryWarning, funnelConversions, funnelPeriod, loadFunnel, loadInquiryWarning } = load('src/lib/quotes/funnel.ts', { './pipeline': pipeline });
const NOW = new Date('2026-12-10T08:00:00.000Z');
const PERIOD = { from: '2026-12-01', to: '2026-12-10' };
const plain = (value) => JSON.parse(JSON.stringify(value));

function job(id, values = {}) {
  return { id, stage: 'poptavka', source: 'kontakt', created_at: '2026-12-02T09:00:00.000Z', realized_at: null, review_status: null, lost_reason: null, ...values };
}

function freshDb(t) {
  const raw = new DatabaseSync(':memory:');
  t.after(() => raw.close());
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(readFileSync('db/schema.sql', 'utf8'));
  const queries = [];
  const db = {
    prepare(q) {
      assert.match(q.trim(), /^SELECT\b/);
      queries.push(q);
      const stmt = raw.prepare(q);
      return { bind: (...values) => ({ all: async () => ({ results: stmt.all(...values) }) }) };
    },
  };
  const addJob = (values = {}) => {
    const row = job(0, values);
    return Number(raw.prepare(`INSERT INTO jobs (stage, source, created_at, updated_at, realized_at, review_status, lost_reason) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(row.stage, row.source, row.created_at, row.created_at, row.realized_at, row.review_status, row.lost_reason).lastInsertRowid);
  };
  const event = (id, payload, at = '2026-12-03T08:00:00.000Z', type = 'stage') => raw.prepare('INSERT INTO job_events (job_id, type, payload, created_at) VALUES (?, ?, ?, ?)').run(id, type, typeof payload === 'string' ? payload : JSON.stringify(payload), at);
  const message = (id, at, direction = 'out', kind = 'odpoved', status = 'ok') => raw.prepare('INSERT INTO messages (job_id, direction, kind, status, created_at) VALUES (?, ?, ?, ?, ?)').run(id, direction, kind, status, at);
  return { raw, db, queries, addJob, event, message };
}

test('12 ISO týdnů v Praze: přelom roku, pondělní půlnoc a všechny zdroje', () => {
  const now = new Date('2027-01-04T01:00:00Z');
  const rows = [
    job(1, { created_at: '2027-01-03T22:59:59Z', source: 'kontakt' }),
    ...['manual', 'kalkulacka', 'zednictvi', 'email', 'neznamy'].map((source, i) => job(i + 2, { created_at: '2027-01-03T23:00:00Z', source })),
    job(8, { stage: 'dotaz', created_at: '2027-01-03T23:00:00Z' }),
    job(9, { created_at: '2025-01-01T00:00:00Z' }),
    job(10, { created_at: '2027-01-04T02:00:00Z' }),
    job(11, { created_at: 'neplatne' }),
  ];
  const weeks = weeklyInquiries(rows, now);
  assert.equal(weeks.length, 12);
  assert.equal(weeks[10].key, '2026-W53');
  assert.equal(weeks[10].total, 1);
  assert.equal(weeks[11].key, '2027-W01');
  assert.equal(weeks[11].start, '2027-01-04');
  assert.equal(weeks[11].complete, false);
  assert.equal(weeks[11].total, 5);
  assert.deepEqual(plain(weeks[11].sources), { manual: 1, kontakt: 0, kalkulacka: 1, zednictvi: 1, email: 1, jine: 1 });
  assert.equal(weeks[0].total, 0);
});

test('letní čas: půlnoc v pondělí se počítá podle Prahy', () => {
  const weeks = weeklyInquiries([
    job(1, { created_at: '2026-03-29T21:59:59Z' }),
    job(2, { created_at: '2026-03-29T22:00:00Z' }),
  ], new Date('2026-03-30T06:00:00Z'));
  assert.equal(weeks[10].total, 1);
  assert.equal(weeks[11].total, 1);
});

test('konverze: historie včetně návratu zpět, ztracené, bez historie a recenze', () => {
  const rows = [
    job(1, { stage: 'nabidka' }),
    job(2, { stage: 'odmitnuto', lost_reason: 'cena' }),
    job(3, { stage: 'prijato' }),
    job(4, { stage: 'hotovo' }),
    job(5, { stage: 'uzavreno', review_status: 'napsano' }),
    job(6, { stage: 'hodnoceni', review_status: 'kliknuto' }),
    job(7, { stage: 'dotaz' }),
    job(8, { created_at: '2026-11-30T22:59:59Z' }),
    job(9, { created_at: '2026-12-10T23:00:00Z' }),
  ];
  const result = funnelConversions(rows, [
    { job_id: 1, payload: JSON.stringify({ from: 'odeslano', to: 'nabidka' }) },
    { job_id: 1, payload: JSON.stringify({ to: 'odeslano' }) },
    { job_id: 2, payload: JSON.stringify({ from: 'prijato', to: 'odmitnuto' }) },
    { job_id: 1, payload: '{broken' },
    { job_id: 1, payload: 'null' },
    { job_id: 1, payload: JSON.stringify({ to: 'neznamo' }) },
  ], PERIOD);
  assert.deepEqual(plain(result.steps.map((s) => s.count)), [6, 6, 5, 3, 2]);
  assert.equal(result.steps[2].percent, 100 * 5 / 6);
  assert.equal(result.steps[4].previousPercent, 100 * 2 / 3);
  assert.equal(result.lost.cena, 1);
});

test('uzavření bez realizace nezvyšuje konverzi ani v historii stavů', () => {
  const cases = [
    { stage: 'uzavreno', events: [], expected: [1, 0, 0, 0, 0] },
    { stage: 'uzavreno', events: [{ from: 'dotaz', to: 'uzavreno' }], expected: [1, 0, 0, 0, 0] },
    { stage: 'poptavka', events: [{ from: 'uzavreno', to: 'poptavka' }], expected: [1, 0, 0, 0, 0] },
    { stage: 'uzavreno', events: [{ from: 'odeslano', to: 'uzavreno' }], expected: [1, 1, 0, 0, 0] },
    { stage: 'uzavreno', events: [{ from: 'prijato', to: 'uzavreno' }], expected: [1, 1, 1, 0, 0] },
    { stage: 'uzavreno', realized_at: '2026-12-03T08:00:00Z', events: [], expected: [1, 1, 1, 1, 0] },
  ];
  for (const { stage, realized_at = null, events, expected } of cases) {
    const result = funnelConversions([job(1, { stage, realized_at })], events.map((payload) => ({
      job_id: 1, payload: JSON.stringify(payload),
    })), PERIOD);
    assert.deepEqual(plain(result.steps.map((s) => s.count)), expected, JSON.stringify({ stage, realized_at, events }));
  }
});

test('ztráty: všechny kódy pipeline, staré texty a chybějící důvod; prázdná kohorta', () => {
  const reasons = [...Object.keys(pipeline.LOST_REASONS), 'domluveno jinde', null];
  const rows = reasons.map((lost_reason, i) => job(i, { stage: 'odmitnuto', lost_reason }));
  const result = funnelConversions(rows, [], PERIOD);
  for (const reason of Object.keys(pipeline.LOST_REASONS)) assert.equal(result.lost[reason], 1);
  assert.equal(result.lost.jine, 2);
  assert.deepEqual(plain(result.steps.map((s) => s.count)), [7, 0, 0, 0, 0]);
  const empty = funnelConversions([], [], PERIOD);
  assert.equal(empty.steps[0].percent, null);
  assert.equal(empty.response.medianMs, null);
});

test('varování: přesně 70 % ne, pod 70 % ano; malé průměry a neukončený týden', () => {
  const weeks = weeklyInquiries([], NOW);
  const set = (counts) => counts.forEach((total, i) => { weeks[i + 6].total = total; });
  weeks[11].total = 900;
  set([10, 10, 10, 10, 7]);
  assert.deepEqual(plain(inquiryWarning(weeks)), { warn: false, current: 7, average: 10 });
  weeks[10].total = 6;
  assert.deepEqual(plain(inquiryWarning(weeks)), { warn: true, current: 6, average: 10 });
  set([1, 2, 1, 3, 0]);
  assert.deepEqual(plain(inquiryWarning(weeks)), { warn: false, current: 0, average: 1.75 });
  set([2, 2, 2, 2, 0]);
  assert.equal(inquiryWarning(weeks).warn, true);
  assert.equal(inquiryWarning(weeks.slice(-3)).warn, false);
});

test('období: validace, omezení délky a pražské datum', () => {
  assert.deepEqual(plain(funnelPeriod('2026-12-01', '2026-12-10', NOW)), PERIOD);
  for (const [from, to] of [['2026-12-10', '2026-12-01'], ['2026-02-30', '2026-12-10'], ['2024-01-01', '2026-12-10'], ['2026-12-01', '2026-12-11'], ['x', 'y']]) {
    assert.deepEqual(plain(funnelPeriod(from, to, NOW)), plain(funnelPeriod(undefined, undefined, NOW)));
  }
  assert.equal(funnelPeriod(undefined, undefined, new Date('2026-12-09T23:05:00Z')).to, '2026-12-10');
});

test('D1 SELECT: kohorta, historie po období, první skutečná odpověď a medián', async (t) => {
  const { db, addJob, event, message } = freshDb(t);
  const first = addJob({ created_at: '2026-12-01T09:00:00Z', stage: 'nabidka' });
  message(first, '2026-12-01T08:00:00Z');
  message(first, '2026-12-01T09:01:00Z', 'in');
  message(first, '2026-12-01T09:02:00Z', 'out', 'koncept');
  message(first, '2026-12-01T09:03:00Z', 'internal', 'interni');
  message(first, '2026-12-01T09:04:00Z', 'out', 'odpoved', 'error');
  message(first, '2026-12-01 10:00:00');
  message(first, '2026-12-01T12:00:00Z');
  event(first, { to: 'odeslano' });
  event(first, { to: 'hotovo' }, '2026-12-12T10:00:00Z');
  const second = addJob({ created_at: '2026-12-01T09:00:00Z' });
  message(second, '2026-12-01T12:00:00Z');
  event(second, { to: 'hotovo' }, '2026-12-03T10:00:00Z', 'note');
  const third = addJob();
  message(third, '2026-12-15T10:00:00Z');
  addJob({ created_at: '2024-12-01T09:00:00Z', stage: 'hotovo' });
  addJob({ stage: 'dotaz' });
  addJob({ created_at: '2026-12-15T09:00:00Z' });
  const result = await loadFunnel(db, { from: '2026-12-01', to: '2026-12-02' }, NOW);
  assert.deepEqual(plain(result.steps.map((s) => s.count)), [3, 1, 0, 0, 0]);
  assert.deepEqual(plain(result.response), { medianMs: 2 * 3_600_000, sample: 2, total: 3 });
  message(third, '2026-12-02T14:00:00Z');
  const odd = await loadFunnel(db, PERIOD, NOW);
  assert.equal(odd.response.medianMs, 3 * 3_600_000);
});

test('D1: lokální půlnoc na hraně 12 týdnů a kohorta v létě i zimě', async (t) => {
  const { db, addJob } = freshDb(t);
  for (const [now, from, boundary] of [
    [new Date('2026-12-10T08:00:00Z'), '2026-09-21', '2026-09-20T22:00:00Z'],
    [new Date('2026-07-14T08:00:00Z'), '2026-04-27', '2026-04-26T22:00:00Z'],
    [new Date('2027-02-09T08:00:00Z'), '2026-11-23', '2026-11-22T23:00:00Z'],
  ]) {
    addJob({ created_at: boundary });
    addJob({ created_at: new Date(Date.parse(boundary) - 1).toISOString() });
    const result = await loadFunnel(db, { from, to: from }, now);
    assert.equal(result.weeks[0].total, 1);
    assert.equal(result.steps[0].count, 1);
  }
});

test('varování z D1 odpovídá přehledu a lze ho zavolat samostatně', async (t) => {
  const { db, addJob, queries } = freshDb(t);
  for (const day of ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']) {
    for (let i = 0; i < 10; i++) addJob({ created_at: `${day}T08:00:00Z` });
  }
  for (let i = 0; i < 6; i++) addJob({ created_at: '2026-12-01T08:00:00Z' });
  addJob({ stage: 'dotaz', created_at: '2026-12-01T08:00:00Z' });
  addJob({ created_at: '2026-12-06T23:00:00Z' });
  const before = queries.length;
  const warning = await loadInquiryWarning(db, NOW);
  assert.equal(queries.length - before, 1);
  assert.deepEqual(plain(warning), { warn: true, current: 6, average: 10 });
  assert.deepEqual(plain((await loadFunnel(db, PERIOD, NOW)).warning), plain(warning));
});
