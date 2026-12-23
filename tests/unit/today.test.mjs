import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsxRuntime from 'react/jsx-runtime';
import { createDb, createLoader } from './helpers/crm.mjs';

const { loadSnoozed, todayRows } = createLoader()('src/lib/quotes/today.ts');
const plain = (value) => JSON.parse(JSON.stringify(value));

const now = new Date('2026-12-23T12:00:00Z');
const job = (id, extra = {}) => ({
  id, customer_id: id, customer_name: `Klient ${id}`, customer_email: 'k@example.cz', customer_phone: null, customer_salutation: null, title: `Dům ${id}`,
  site_address: null, city: null, stage: 'odeslano', next_step: null, next_step_at: null, realized_at: null, lost_reason: null, maybe_job_id: null,
  created_at: '2026-12-01T08:00:00Z', updated_at: '2026-12-01T08:00:00Z', last_message_at: '2026-12-10T08:00:00Z', last_direction: 'out', waiting: 0,
  quote_id: id * 10, quote_number: null, quote_status: 'odeslano', quote_text: null, customer_jobs: 1, ...extra,
});
const followUp = (jobId, extra = {}) => ({ kind: 'pripominka1', quoteId: (jobId ?? 9) * 10, jobId, number: null, status: 'odeslano', clientName: 'Klient', clientEmail: 'k@example.cz', place: 'Brno', waitingSince: '', days: 9, missing: [], reminders: 0, ...extra });
const rows = (input) => todayRows({ jobs: [], followUps: [], nextSteps: [], reviews: [], snoozed: new Map(), now, ...input });
const brief = (list) => plain(list).map((r) => [r.key, r.first ?? null, r.note]);

test('Dnes: zakázka je jen jednou a čekající klient má přednost', () => {
  const list = rows({
    jobs: [job(1, { waiting: 1, last_direction: 'in' }), job(2), job(3, { stage: 'hotovo' }), job(4, { stage: 'hotovo', customer_email: null })],
    followUps: [followUp(1), followUp(2)],
    reviews: [{ jobId: 3, attempt: 1, salutation: 'Dobrý den, pane Nováku,' }],
  });
  assert.deepEqual(brief(list), [
    ['z1', null, 'Klient napsal, čeká na odpověď'],
    ['z2', 'pripomenout', 'Bez reakce 9 dní, čas na připomínku'],
    ['z3', 'podekovat', 'Čeká na poděkování'],
    ['z4', null, 'Chybí e-mail, poděkování nejde poslat'],
  ]);
  assert.equal(list[2].job.customer_salutation, 'Dobrý den, pane Nováku,');
});

test('Dnes: odložená čekající zakázka zmizí, dokud klient znovu nenapíše', () => {
  const waiting = job(1, { waiting: 1, last_direction: 'in', next_step: 'Ozvat se klientovi', next_step_at: '2026-12-30T08:00:00Z' });
  assert.equal(rows({ jobs: [waiting], snoozed: new Map([[1, '2026-12-11T08:00:00Z']]) }).length, 0);
  assert.equal(rows({ jobs: [waiting], snoozed: new Map([[1, '2026-12-09T08:00:00Z']]) }).length, 1);
  assert.equal(rows({ jobs: [waiting] }).length, 1);
});

test('Dnes: další krok, realizace, podklady, ztráta a nabídka bez zakázky', () => {
  const step = (jobId, nextStep) => ({ jobId, nextStep, nextStepAt: '2026-12-22T06:00:00Z', title: null, customerName: null, quoteId: null });
  const list = rows({
    jobs: [job(1, { stage: 'realizace' }), job(2), job(3), job(4), job(5)],
    nextSteps: [step(1, 'Realizace'), step(2, 'Zavolat')],
    followUps: [followUp(3, { kind: 'podklady', missing: ['délka'], days: 5 }), followUp(4, { kind: 'ztraceno', days: 8 }), followUp(5, { clientEmail: null }), followUp(null)],
  });
  assert.deepEqual(plain(list).map((r) => [r.key, r.first, r.followUp ?? null]), [
    ['z1', 'realizace', null], ['z2', 'splneno', null], ['z3', 'pripomenout', 'podklady'], ['z4', 'ztraceno', 'ztraceno'], ['z5', 'poznamka', 'pripominka1'], ['n90', 'pripomenout', 'pripominka1'],
  ]);
  assert.match(list[1].note, /^Zavolat, termín 22\. 12\.$/);
  assert.match(list[2].note, /Chybí délka, bez reakce 5 dní/);
  assert.match(list[4].note, /Nemá e-mail, zavolejte/);
  assert.equal(list[5].title, 'Klient · Brno');
});

test('Dnes: obecné připomenutí ustoupí připomínce nabídky a po naší zprávě zmizí', () => {
  const step = (jobId) => ({ jobId, nextStep: 'Ozvat se klientovi', nextStepAt: '2026-12-22T06:00:00Z', title: null, customerName: null, quoteId: null });
  const list = rows({
    jobs: [job(1), job(2), job(3, { last_message_at: '2026-12-22T09:00:00Z' })],
    nextSteps: [step(1), step(2), step(3)],
    followUps: [followUp(2)],
  });
  assert.deepEqual(plain(list).map((r) => [r.key, r.first]), [['z1', 'splneno'], ['z2', 'pripomenout']]);
});

test('odložení se čte z historie zakázky, splněný krok se nepočítá', async (t) => {
  const { raw, db } = createDb(t);
  raw.exec(`INSERT INTO jobs (id, stage, created_at, updated_at) VALUES (1, 'odeslano', 'x', 'x'), (2, 'odeslano', 'x', 'x');
    INSERT INTO job_events (job_id, type, payload, created_at) VALUES (1, 'next_step', '{"snooze":true,"at":"2026-12-30"}', '2026-12-11'), (1, 'next_step', '{"step":null,"at":null}', '2026-12-12'), (2, 'next_step', '{"step":null,"at":null}', '2026-12-12')`);
  assert.deepEqual(plain([...(await loadSnoozed(db))]), [[1, '2026-12-11']]);
});

function loadComponent(path, modules, globals = {}) {
  const source = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const context = { exports: {}, require: (name) => name === 'react/jsx-runtime' ? jsxRuntime : modules[name], ...globals };
  vm.runInNewContext(source, context);
  return context.exports.default;
}

test('vstup do správy vyžaduje přihlášení a otevře Dnes', async () => {
  const calls = [];
  const Page = loadComponent('src/app/sprava/page.tsx', {
    './zakazky/auth': { requireAdmin: async (toLogin) => void calls.push(['admin', toLogin]) },
    'next/navigation': { redirect: (url) => void calls.push(['redirect', url]) },
  });
  await Page();
  assert.deepEqual(calls, [['admin', true], ['redirect', '/sprava/dnes']]);
});
