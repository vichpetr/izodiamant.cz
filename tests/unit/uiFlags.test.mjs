import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = ts.transpileModule(readFileSync('src/lib/uiFlags.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const context = { exports: {}, JSON, Object, Error };
vm.runInNewContext(source, context);
const { getUiFlags, parseUiFlags, setUiFlag, uiFlagsKey } = context.exports;
const KNOWN = ['ukazka', 'jiny'];
const plain = (v) => JSON.parse(JSON.stringify(v));

function freshDb() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(readFileSync('db/schema.sql', 'utf8'));
  return {
    raw,
    prepare: (q) => ({
      bind: (...v) => ({
        first: async () => raw.prepare(q).get(...v) ?? null,
        run: async () => raw.prepare(q).run(...v),
      }),
    }),
  };
}

test('bez uložené hodnoty, bez databáze nebo bez e-mailu je všechno vypnuté', async () => {
  const db = freshDb();
  assert.deepEqual(plain(await getUiFlags(db, 'a@izodiamant.cz', KNOWN)), { ukazka: false, jiny: false });
  assert.deepEqual(plain(await getUiFlags(null, 'a@izodiamant.cz', KNOWN)), { ukazka: false, jiny: false });
  assert.deepEqual(plain(await getUiFlags(db, null, KNOWN)), { ukazka: false, jiny: false });
});

test('přepínač platí jen pro jednoho uživatele a e-mail nezávisle na velikosti písmen', async () => {
  const db = freshDb();
  await setUiFlag(db, 'Petr@Example.cz', 'ukazka', true, '2026-12-08T12:00:00Z', KNOWN);
  assert.equal((await getUiFlags(db, 'petr@example.cz', KNOWN)).ukazka, true);
  assert.equal((await getUiFlags(db, 'klient@izodiamant.cz', KNOWN)).ukazka, false);
  await setUiFlag(db, 'petr@example.cz', 'jiny', true, '2026-12-08T12:01:00Z', KNOWN);
  await setUiFlag(db, 'petr@example.cz', 'ukazka', false, '2026-12-08T12:02:00Z', KNOWN);
  assert.deepEqual(plain(await getUiFlags(db, 'petr@example.cz', KNOWN)), { ukazka: false, jiny: true });
  const row = db.raw.prepare('SELECT updated_by FROM settings WHERE key = ?').get(uiFlagsKey('petr@example.cz'));
  assert.equal(row.updated_by, 'petr@example.cz');
});

test('neznámý přepínač se neuloží', async () => {
  const db = freshDb();
  await assert.rejects(setUiFlag(db, 'a@b.cz', 'zlomyslny', true, '2026-12-08T12:00:00Z', KNOWN), /Neznámý přepínač/);
  assert.equal(db.raw.prepare('SELECT count(*) AS n FROM settings').get().n, 0);
});

test('poškozená nebo cizí hodnota se čte jako vypnuto', () => {
  assert.deepEqual(plain(parseUiFlags('{nejde', KNOWN)), { ukazka: false, jiny: false });
  assert.deepEqual(plain(parseUiFlags('{"ukazka":"ano","cizi":true}', KNOWN)), { ukazka: false, jiny: false });
});

test('prázdný registr ignoruje uložené přepínače a nedovolí je změnit', async () => {
  const db = freshDb();
  await setUiFlag(db, 'admin@example.cz', 'ukazka', true, '2026-12-09T12:00:00Z', KNOWN);
  const before = db.raw.prepare('SELECT * FROM settings').all();
  assert.deepEqual(plain(context.exports.UI_FLAGS), {});
  assert.deepEqual(plain(await getUiFlags({ prepare() { assert.fail('Prázdný registr nemá číst DB'); } }, 'admin@example.cz')), {});
  assert.deepEqual(plain(await getUiFlags(db, 'admin@example.cz')), {});
  await assert.rejects(setUiFlag(db, 'admin@example.cz', 'ukazka', false, '2026-12-09T12:01:00Z'), /Neznámý přepínač/);
  assert.deepEqual(db.raw.prepare('SELECT * FROM settings').all(), before);
});
