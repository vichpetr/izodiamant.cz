// Zařazení přílohy do fronty (quotes-worker/src/attachments.ts queueAttachment): když fronta
// úlohu nepřijme, příloha nesmí zůstat ve stavu „zpracovává se“.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = ts.transpileModule(readFileSync('quotes-worker/src/attachments.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const context = {
  exports: {},
  require: (m) => (m === './env' ? { nowIso: () => '2026-12-08T12:00:00.000Z' } : {}),
  JSON,
  Error,
  crypto,
};
vm.runInNewContext(source, context);
const { queueAttachment } = context.exports;

function setup(analysis, send) {
  const raw = new DatabaseSync(':memory:');
  raw.exec('CREATE TABLE quote_files (id INTEGER PRIMARY KEY, analysis TEXT)');
  raw.prepare('INSERT INTO quote_files (id, analysis) VALUES (1, ?)').run(analysis);
  const DB = {
    prepare: (q) => ({
      bind: (...v) => ({
        first: async () => raw.prepare(q).get(...v) ?? null,
        run: async () => raw.prepare(q).run(...v),
      }),
    }),
  };
  const read = () => raw.prepare('SELECT analysis FROM quote_files WHERE id = 1').get().analysis;
  return { env: { DB, JOBS: { send } }, read };
}

test('výpadek fronty vrátí nepřečtenou přílohu do stavu, kdy jde přečíst', async () => {
  const { env, read } = setup(null, async () => { throw new Error('fronta nedostupná'); });
  await assert.rejects(queueAttachment(env, 1, null, false), /fronta nedostupná/);
  assert.equal(read(), null);
});

test('výpadek fronty zachová předchozí rozbor přílohy', async () => {
  const previous = JSON.stringify({ kind: 'plan', lengthM: 12 });
  const { env, read } = setup(previous, async () => { throw new Error('fronta nedostupná'); });
  await assert.rejects(queueAttachment(env, 1, null, true));
  assert.equal(read(), previous);
});

test('přijatá úloha nechá přílohu ve stavu „zpracovává se“', async () => {
  const sent = [];
  const { env, read } = setup(null, async (job) => void sent.push(job));
  await queueAttachment(env, 1, 'nápověda', false);
  assert.equal(JSON.parse(read()).pending, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].fileId, 1);
});

test('rozbor dokončený během neúspěšného zařazení se nepřepíše', async () => {
  const done = JSON.stringify({ kind: 'plan', lengthM: 7 });
  let state;
  state = setup(null, async () => {
    state.env.DB.prepare('UPDATE quote_files SET analysis = ? WHERE id = ?').bind(done, 1).run();
    throw new Error('fronta nedostupná');
  });
  await assert.rejects(queueAttachment(state.env, 1, null, false));
  assert.equal(state.read(), done);
});

test('dvě souběžná neúspěšná zařazení nenechají přílohu ve stavu „zpracovává se“', async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  const { env, read } = setup(null, async () => {
    await gate;
    throw new Error('fronta nedostupná');
  });
  const first = queueAttachment(env, 1, null, false);
  await new Promise((r) => setImmediate(r));
  const second = queueAttachment(env, 1, null, false);
  await new Promise((r) => setImmediate(r));
  release();
  await Promise.allSettled([first, second]);
  assert.equal(read(), null);
});
