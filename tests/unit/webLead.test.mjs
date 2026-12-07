// Poptávky z webu jako zakázka (src/lib/quotes/webLead.ts) nad db/schema.sql v SQLite.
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
  const context = { exports: {}, require: (m) => modules[m], console: { warn() {} }, Date, JSON, Number, Set, Object, Error, String };
  vm.runInNewContext(source, context);
  return context.exports;
}

const pipeline = load('src/lib/quotes/pipeline.ts');
const jobs = load('src/lib/quotes/jobs.ts', { './pipeline': pipeline });
const calculator = JSON.parse(readFileSync('src/data/calculator.json', 'utf8'));
const { applyAttribution, calculatorSpec, createWebQuote, recentWebJob, sanitizeAttribution } = load('src/lib/quotes/webLead.ts', { './pipeline': pipeline,
  './jobs': jobs,
  '../../data/calculator.json': { __esModule: true, default: calculator },
});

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

const now = () => new Date().toISOString();
const ins = (raw, sql, ...v) => Number(raw.prepare(sql).run(...v).lastInsertRowid);

test('sanitizeAttribution: čistí, zahodí query vstupní stránky a nesmysly', () => {
  assert.equal(sanitizeAttribution(null), null);
  assert.equal(sanitizeAttribution({ utm_source: '' }), null);
  const a = sanitizeAttribution({
    utm_source: 'google',
    utm_medium: 'cpc',
    utm_campaign: 'Sanace – jaro 2027',
    gclid: 'Cj0KCQ_abc-123',
    landing_page: '/sluzby/retezova-pila?email=x@y.cz',
    extra: 'x',
  });
  assert.deepEqual({ ...a }, {
    utm_source: 'google',
    utm_medium: 'cpc',
    utm_campaign: 'Sanace – jaro 2027',
    gclid: 'Cj0KCQ_abc-123',
    landing_page: '/sluzby/retezova-pila',
  });
  const bad = sanitizeAttribution({ utm_source: '<script>', gclid: 'a b', landing_page: 'https://evil.cz/' });
  assert.equal(bad, null);
});

test('calculatorSpec: popisky z kalkulačky na id, nevybráno = null', () => {
  assert.deepEqual({ ...calculatorSpec({ material: 'Cihla', service: 'Řetězová pila', length: '12', thickness: 45 }) }, {
    material: 'cihla',
    technology: 'retezova-pila',
    lengthM: 12,
    thicknessCm: 45,
  });
  const none = calculatorSpec({ material: 'Nevybráno', service: 'Nevybráno (rozpětí všech variant)', length: 0, thickness: 'x' });
  assert.deepEqual({ ...none }, { material: null, technology: null, lengthM: null, thicknessCm: null });
  // Technologie, kterou zvolený materiál nenabízí, se nepřevezme.
  assert.equal(calculatorSpec({ material: 'Beton / Železobeton', service: 'Řetězová pila' }).technology, null);
});

test('původ návštěvy k zakázce: první dotek se nepřepíše', async () => {
  const { raw, db } = freshDb();
  const job = ins(raw, `INSERT INTO jobs (stage, source, created_at, updated_at) VALUES ('poptavka', 'kalkulacka', ?, ?)`, now(), now());
  await applyAttribution(db, job, sanitizeAttribution({ utm_source: 'google', gclid: 'G1' }));
  await applyAttribution(db, job, sanitizeAttribution({ utm_source: 'seznam', utm_medium: 'cpc', gclid: 'G2' }));
  await applyAttribution(db, job, null);
  const row = raw.prepare('SELECT utm_source, utm_medium, gclid FROM jobs WHERE id = ?').get(job);
  assert.deepEqual({ ...row }, { utm_source: 'google', utm_medium: 'cpc', gclid: 'G1' });
});

test('nabídka z kalkulačky: čeká na údaje, položka, zakázka v kroku nabídka, dvojklik nezdvojí', async () => {
  const { raw, db } = freshDb();
  const c = ins(raw, `INSERT INTO customers (name, phone, source, created_at) VALUES ('Jana', '777', 'kalkulacka', ?)`, now());
  const job = ins(raw, `INSERT INTO jobs (customer_id, stage, source, created_at, updated_at) VALUES (?, 'poptavka', 'kalkulacka', ?, ?)`, c, now(), now());
  const draft = {
    customerId: c,
    clientName: 'Jana',
    clientEmail: null,
    clientPhone: '777',
    spec: { material: 'cihla', technology: 'retezova-pila', lengthM: 10, thicknessCm: 45 },
    items: [{ position: 0, technology: 'retezova-pila', length_m: 10, thickness_cm: 45, area_m2: 4.5, price_per_m2: 3000 }],
    transportCalc: '{}',
    conditions: '[]',
    missing: ['místo realizace'],
    note: 'Z kalkulačky na webu.',
  };
  const id = await createWebQuote(db, job, draft);
  const q = raw.prepare('SELECT status, source, material, length_m, job_id, missing, field_sources FROM quotes WHERE id = ?').get(id);
  assert.equal(q.status, 'ceka_na_udaje');
  assert.equal(q.source, 'kalkulacka');
  assert.equal(q.material, 'cihla');
  assert.equal(q.length_m, 10);
  assert.equal(q.job_id, job);
  assert.deepEqual(JSON.parse(q.missing), ['místo realizace']);
  assert.equal(JSON.parse(q.field_sources).items, 'kalkulačka');
  const item = raw.prepare('SELECT technology, area_m2, price_per_m2 FROM quote_items WHERE quote_id = ?').get(id);
  assert.deepEqual({ ...item }, { technology: 'retezova-pila', area_m2: 4.5, price_per_m2: 3000 });
  assert.equal(raw.prepare('SELECT stage FROM jobs WHERE id = ?').get(job).stage, 'nabidka');
  assert.equal(raw.prepare(`SELECT count(*) n FROM job_events WHERE job_id = ? AND type = 'stage'`).get(job).n, 1);

  // Stejné odeslání znovu (dvojklik) druhou nabídku nezaloží…
  assert.equal(await createWebQuote(db, job, draft), null);
  assert.equal(raw.prepare('SELECT count(*) n FROM quotes').get().n, 1);
  // …jiné rozměry ano, ve stejné zakázce (známý klient s rozjetou nabídkou).
  const other = await createWebQuote(db, job, { ...draft, spec: { ...draft.spec, lengthM: 20 } });
  assert.ok(other);
  assert.equal(raw.prepare('SELECT job_id FROM quotes WHERE id = ?').get(other).job_id, job);
  assert.equal(raw.prepare('SELECT count(*) n FROM quotes').get().n, 2);
});

test('recentWebJob: nová poptávka = nová zakázka, jen dvojklik se připojí', async () => {
  const { raw, db } = freshDb();
  const c = ins(raw, `INSERT INTO customers (name, source, created_at) VALUES ('Jana', 'kalkulacka', ?)`, now());
  // Stará rozjetá zakázka téhož klienta se nepoužije.
  ins(raw, `INSERT INTO jobs (customer_id, stage, source, created_at, updated_at) VALUES (?, 'nabidka', 'kalkulacka', '2026-09-25T07:00:00.000Z', ?)`, c, now());
  assert.equal(await recentWebJob(db, c, 'kalkulacka'), null);
  const fresh = ins(raw, `INSERT INTO jobs (customer_id, stage, source, created_at, updated_at) VALUES (?, 'poptavka', 'kalkulacka', ?, ?)`, c, now(), now());
  assert.equal(await recentWebJob(db, c, 'kalkulacka'), fresh);
  assert.equal(await recentWebJob(db, c, 'kontakt'), null, 'jiný formulář = jiná poptávka');
});
