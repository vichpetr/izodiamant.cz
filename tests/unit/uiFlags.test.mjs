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
const KNOWN = ['novaSprava', 'jiny'];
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
  assert.deepEqual(plain(await getUiFlags(db, 'a@izodiamant.cz', KNOWN)), { novaSprava: false, jiny: false });
  assert.deepEqual(plain(await getUiFlags(null, 'a@izodiamant.cz', KNOWN)), { novaSprava: false, jiny: false });
  assert.deepEqual(plain(await getUiFlags(db, null, KNOWN)), { novaSprava: false, jiny: false });
});

test('přepínač platí jen pro jednoho uživatele a e-mail nezávisle na velikosti písmen', async () => {
  const db = freshDb();
  await setUiFlag(db, 'Petr@Example.cz', 'novaSprava', true, '2026-12-08T12:00:00Z', KNOWN);
  assert.equal((await getUiFlags(db, 'petr@example.cz', KNOWN)).novaSprava, true);
  assert.equal((await getUiFlags(db, 'klient@izodiamant.cz', KNOWN)).novaSprava, false);
  await setUiFlag(db, 'petr@example.cz', 'jiny', true, '2026-12-08T12:01:00Z', KNOWN);
  await setUiFlag(db, 'petr@example.cz', 'novaSprava', false, '2026-12-08T12:02:00Z', KNOWN);
  assert.deepEqual(plain(await getUiFlags(db, 'petr@example.cz', KNOWN)), { novaSprava: false, jiny: true });
  const row = db.raw.prepare('SELECT updated_by FROM settings WHERE key = ?').get(uiFlagsKey('petr@example.cz'));
  assert.equal(row.updated_by, 'petr@example.cz');
});

test('neznámý přepínač se neuloží', async () => {
  const db = freshDb();
  await assert.rejects(setUiFlag(db, 'a@b.cz', 'zlomyslny', true, '2026-12-08T12:00:00Z', KNOWN), /Neznámý přepínač/);
  assert.equal(db.raw.prepare('SELECT count(*) AS n FROM settings').get().n, 0);
});

test('poškozená nebo cizí hodnota se čte jako vypnuto', () => {
  assert.deepEqual(plain(parseUiFlags('{nejde', KNOWN)), { novaSprava: false, jiny: false });
  assert.deepEqual(plain(parseUiFlags('{"novaSprava":"ano","cizi":true}', KNOWN)), { novaSprava: false, jiny: false });
});
