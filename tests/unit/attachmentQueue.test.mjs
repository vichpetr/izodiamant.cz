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
const isPending = (analysis) => analysis !== null && JSON.parse(analysis).pending === true;

function setup(analysis, send) {
  const raw = new DatabaseSync(':memory:');
  raw.exec('CREATE TABLE quote_files (id INTEGER PRIMARY KEY, analysis TEXT)');
  raw.prepare('INSERT INTO quote_files (id, analysis) VALUES (1, ?)').run(analysis);
  const DB = {
    prepare: (q) => ({
      bind: (...v) => ({
        first: async () => raw.prepare(q).get(...v) ?? null,
        run: async () => ({ meta: { changes: raw.prepare(q).run(...v).changes } }),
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
  assert.ok(isPending(read()));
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

/** Fronta, ve které každé volání čeká na ruční uvolnění a pak uspěje, nebo selže. */
function gatedQueue(outcomes) {
  const gates = [];
  let call = 0;
  const send = () => {
    const outcome = outcomes[call++];
    return new Promise((resolve, reject) => gates.push(() => (outcome === 'ok' ? resolve() : reject(new Error('fronta nedostupná')))));
  };
  return { send, release: (i) => gates[i]() };
}
const tick = () => new Promise((r) => setImmediate(r));

test('úspěšné první a neúspěšné druhé zařazení nechá značku běžící úlohy', async () => {
  const q = gatedQueue(['ok', 'fail']);
  const { env, read } = setup(null, q.send);
  const first = queueAttachment(env, 1, null, false);
  await tick();
  const second = queueAttachment(env, 1, null, false);
  const settled = Promise.allSettled([first, second]);
  await tick();
  q.release(0);
  q.release(1);
  await settled;
  assert.ok(isPending(read()));
});

for (const order of [[0, 1], [1, 0]]) {
  test(`dvě neúspěšná zařazení nad hotovým rozborem ho vrátí (pořadí selhání ${order.join(',')})`, async () => {
    const previous = JSON.stringify({ kind: 'plan', lengthM: 3 });
    const q = gatedQueue(['fail', 'fail']);
    const { env, read } = setup(previous, q.send);
    const first = queueAttachment(env, 1, null, false);
    await tick();
    const second = queueAttachment(env, 1, null, false);
    const settled = Promise.allSettled([first, second]);
    await tick();
    q.release(order[0]);
    await tick();
    q.release(order[1]);
    await settled;
    assert.equal(read(), previous);
  });
}

test('rozbor dokončený mezi čtením a zápisem značky se nepřepíše bez návratu', async () => {
  const done = JSON.stringify({ kind: 'plan', lengthM: 9 });
  let injected = false;
  const state = setup(null, async () => { throw new Error('fronta nedostupná'); });
  const prepare = state.env.DB.prepare;
  state.env.DB.prepare = (q) => {
    const stmt = prepare(q);
    if (!injected && q.startsWith('SELECT')) {
      return { bind: (...v) => ({ first: async () => { const row = await stmt.bind(...v).first(); injected = true; await prepare('UPDATE quote_files SET analysis = ? WHERE id = ?').bind(done, 1).run(); return row; } }) };
    }
    return stmt;
  };
  await assert.rejects(queueAttachment(state.env, 1, null, false));
  assert.equal(state.read(), done);
});

const PERMUTATIONS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
for (const order of PERMUTATIONS) {
  test(`tři neúspěšná překrývající se zařazení vrátí původní rozbor (pořadí ${order.join(',')})`, async () => {
    const previous = JSON.stringify({ kind: 'plan', lengthM: 4 });
    const q = gatedQueue(['fail', 'fail', 'fail']);
    const { env, read } = setup(previous, q.send);
    const calls = [];
    for (let i = 0; i < 3; i++) {
      calls.push(queueAttachment(env, 1, null, false));
      await tick();
    }
    const settled = Promise.allSettled(calls);
    for (const i of order) {
      q.release(i);
      await tick();
    }
    await settled;
    assert.equal(read(), previous);
  });
}

test('prostřední úspěšné ze tří zařazení nechá značku běžící úlohy', async () => {
  const q = gatedQueue(['fail', 'ok', 'fail']);
  const { env, read } = setup(null, q.send);
  const calls = [];
  for (let i = 0; i < 3; i++) {
    calls.push(queueAttachment(env, 1, null, false));
    await tick();
  }
  const settled = Promise.allSettled(calls);
  for (const i of [2, 0, 1]) {
    q.release(i);
    await tick();
  }
  await settled;
  assert.ok(isPending(read()));
});
