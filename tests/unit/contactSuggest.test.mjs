import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function load(path, modules = {}) {
  const source = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const context = { exports: {}, require: (m) => modules[m] };
  vm.runInNewContext(source, context);
  return context.exports;
}
const contact = load('src/lib/quotes/contact.ts');
const { filterContacts, contactConflicts, selectContactValues, contactMode, quoteContactValues } = load('src/lib/quotes/contactSuggest.ts', { './contact': contact });
const jan = { id: 1, name: 'Jan Novák', email: 'JÁN@příklad.cz', phone: '+420 777 123 456' };
const eva = { id: 2, name: 'Eva Nováková', email: 'eva@example.cz', phone: '777 987 654' };
const empty = { name: '', email: '', phone: '' };
const plain = (value) => JSON.parse(JSON.stringify(value));

test('hledání ignoruje velikost písmen i diakritiku ve jménu a e-mailu', () => {
  for (const [query, field] of [['NOVAK'], ['jan@priklad'], ['NOVAK', 'name'], ['JAN@PRIKLAD', 'email']]) {
    assert.equal(filterContacts([jan], query, field)[0]?.id, jan.id);
  }
  assert.equal(filterContacts([jan], 'eva', 'name').length, 0);
});

test('telefon: číslice, mezery a česká předvolba v dotazu i evidenci', () => {
  for (const query of ['777 123', '+420 777123', '00420 777 123', '123456']) {
    assert.equal(filterContacts([jan], query)[0]?.id, jan.id);
    assert.equal(filterContacts([jan], query, 'phone')[0]?.id, jan.id);
  }
  assert.equal(filterContacts([eva], '+420 777987', 'phone')[0]?.id, eva.id);
  assert.equal(filterContacts([jan], 'ab', 'phone').length, 0);
});

test('pole napovídají od dvou znaků a seznam má nejvýše osm výsledků', () => {
  assert.equal(filterContacts([jan], '', 'name').length, 0);
  assert.equal(filterContacts([jan], 'J', 'name').length, 0);
  assert.equal(filterContacts([jan], '7', 'phone').length, 0);
  assert.equal(filterContacts([jan], 'Ja', 'name').length, 1);
  assert.equal(filterContacts(Array.from({ length: 15 }, (_, id) => ({ ...jan, id })), 'jan').length, 8);
});

test('konflikty ignorují u jména diakritiku, velikost písmen a mezery, e-mail a telefon normalizují', () => {
  const same = { name: '  JAN NOVÁK ', email: ' ján@příklad.cz ', phone: '777123456' };
  assert.deepEqual([...contactConflicts(same, jan)], []);
  assert.deepEqual([...contactConflicts({ ...same, name: 'Jan Novak' }, jan)], []);
  assert.deepEqual([...contactConflicts(empty, jan)], []);
  assert.deepEqual([...contactConflicts({ name: 'Eva', email: 'jiný@x.cz', phone: '123' }, jan, 'email')], ['name', 'phone']);
  assert.deepEqual([...contactConflicts({ name: 'Eva', email: 'e@x.cz', phone: '123' }, { ...jan, email: null, phone: null }, 'name')], []);
});

test('výběr pole přebírá jeho hodnotu a doplní ostatní prázdná pole', () => {
  assert.deepEqual(plain(selectContactValues(empty, jan, 'email')), { name: jan.name, email: jan.email, phone: jan.phone });
  const values = { name: 'Eva', email: 'vlastni@x.cz', phone: '111222333' };
  assert.deepEqual(plain(selectContactValues(values, jan, 'email', { name: 'keep', phone: 'keep' })), { ...values, email: jan.email });
  assert.deepEqual(plain(values), { name: 'Eva', email: 'vlastni@x.cz', phone: '111222333' });
});

test('výchozí volba přebírá údaje, prázdné hodnoty kontaktu nemažou vlastní údaje', () => {
  assert.deepEqual(plain(selectContactValues({ name: 'Eva', email: 'e@x.cz', phone: '123' }, jan)), { name: jan.name, email: jan.email, phone: jan.phone });
  assert.deepEqual(plain(selectContactValues({ name: 'Eva', email: 'e@x.cz', phone: '123' }, { ...jan, email: null, phone: null })), { name: jan.name, email: 'e@x.cz', phone: '123' });
});

test('o samostatném kontaktu rozhoduje výsledné jméno vůči zvolenému kontaktu', () => {
  const values = { name: 'Eva', email: jan.email, phone: jan.phone };
  assert.equal(contactMode(selectContactValues(values, jan, 'email', { name: 'keep' }), jan), 'separate');
  assert.equal(contactMode(selectContactValues(values, jan, 'email'), jan), 'link');
  assert.equal(contactMode({ ...values, name: ' JAN NOVÁK ' }, jan), 'link');
  assert.equal(contactMode({ ...values, name: eva.name }, eva), 'link', 'zvolený kontakt A/B určuje režim');
});

test('nabídka zachová vlastní hodnoty, prázdná pole doplní z kontaktu', () => {
  assert.deepEqual(plain(quoteContactValues({ name: ' Eva ', email: ' e@x.cz ', phone: ' 123 ' }, jan)), { name: 'Eva', email: 'e@x.cz', phone: '123' });
  assert.deepEqual(plain(quoteContactValues(empty, jan)), { name: jan.name, email: jan.email, phone: jan.phone });
  assert.deepEqual(plain(quoteContactValues(empty)), empty);
});

test('jméno lišící se jen diakritikou, velikostí písmen nebo mezerami je stejný kontakt', () => {
  const typed = { name: 'jan  novak', email: '', phone: '' };
  assert.equal(contactMode(typed, jan), 'link');
  assert.deepEqual(plain(contactConflicts(typed, jan, 'email')), []);
  assert.equal(contactMode({ ...typed, name: 'Jana Nováková' }, jan), 'separate');
});
