import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = ts.transpileModule(readFileSync('src/lib/quotes/contact.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const context = { exports: {} };
vm.runInNewContext(source, context);
const { normalizeEmail, phoneKey, findContact, appendInquiry } = context.exports;

test('normalizeEmail', () => {
  assert.equal(normalizeEmail('  Jan.Novak@Seznam.CZ '), 'jan.novak@seznam.cz');
  assert.equal(normalizeEmail(''), null);
  assert.equal(normalizeEmail(null), null);
  assert.equal(normalizeEmail('bez zavináče'), null);
});

test('phoneKey bere posledních 9 číslic', () => {
  assert.equal(phoneKey('+420 777 123 456'), '777123456');
  assert.equal(phoneKey('00420777123456'), '777123456');
  assert.equal(phoneKey('777-123-456'), '777123456');
  assert.equal(phoneKey('12345'), null);
  assert.equal(phoneKey(null), null);
});

function fakeDb(rowsByQuery) {
  const calls = [];
  return {
    calls,
    prepare(q) {
      return {
        bind(...v) {
          calls.push({ q, v });
          return { first: async () => rowsByQuery(q, v) };
        },
      };
    },
  };
}

test('findContact: e-mail má přednost, pak telefon', async () => {
  const row = { id: 7, name: 'A', email: 'a@x.cz', phone: null, project: null, job_size: null, realized_at: null };
  const byEmail = fakeDb((q) => (q.includes('lower(trim(email))') ? row : null));
  assert.equal((await findContact(byEmail, { email: 'A@x.cz', phone: '777123456' })).matchedBy, 'email');
  assert.equal(byEmail.calls.length, 1);
  assert.deepEqual([...byEmail.calls[0].v], ['a@x.cz', 'a@x.cz']);

  const byPhone = fakeDb((q) => (q.includes('substr(') ? row : null));
  const m = await findContact(byPhone, { email: 'jiny@x.cz', phone: '+420 777 123 456' });
  assert.equal(m.matchedBy, 'phone');
  assert.deepEqual([...byPhone.calls[1].v], ['777123456', '777123456']);

  const none = fakeDb(() => null);
  assert.equal(await findContact(none, { email: null, phone: '123' }), null);
  assert.equal(none.calls.length, 0);
});

test('appendInquiry připojí a nepřepíše', () => {
  assert.equal(appendInquiry(null, 'nová', 'X', '2026-12-06T10:00:00Z'), 'nová');
  assert.equal(appendInquiry('stará', '', 'X', '2026-12-06T10:00:00Z'), 'stará');
  assert.equal(appendInquiry('stará nová', 'nová', 'X', '2026-12-06T10:00:00Z'), 'stará nová');
  assert.equal(appendInquiry('stará', 'nová', 'Další poptávka', '2026-12-06T10:00:00Z'), 'stará\n\n— Další poptávka 2026-12-06:\nnová');
});
