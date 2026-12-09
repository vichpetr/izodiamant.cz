import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as react from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';

const source = ts.transpileModule(readFileSync('src/lib/quotes/today.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const context = { exports: {} };
vm.runInNewContext(source, context);
const { groupTodayItems } = context.exports;
const empty = { followUps: [], nextSteps: [], reviews: [], reviewMatches: [], toSort: 0 };
const plain = (value) => JSON.parse(JSON.stringify(value));

test('prázdná fronta nemá žádné skupiny', () => {
  assert.deepEqual(plain(groupTodayItems(empty)), []);
});

test('každá položka je právě jednou ve své skupině, v pořadí denní práce', () => {
  const input = {
    followUps: [
      { kind: 'pripominka1', quoteId: 1 },
      { kind: 'podklady', quoteId: 2 },
      { kind: 'pripominka2', quoteId: 3 },
      { kind: 'ztraceno', quoteId: 4 },
    ],
    nextSteps: [{ jobId: 10 }, { jobId: 11 }],
    reviews: [{ jobId: 12 }],
    reviewMatches: [{ review: { id: 'google-13' } }],
    toSort: 3,
  };
  const snapshot = structuredClone(input);
  const groups = groupTodayItems(input);
  assert.deepEqual(plain(groups.map((g) => [g.id, g.label, g.items.map((i) => i.type)])), [
    ['odpovedet', 'Odpovědět', ['nextStep', 'nextStep', 'followUp']],
    ['pripomenout', 'Připomenout se', ['followUp', 'followUp', 'followUp']],
    ['hodnoceni', 'Poděkovat a hodnocení', ['review', 'reviewMatch']],
    ['posta', 'Roztřídit poštu', ['inbox']],
  ]);
  assert.deepEqual(plain(groups[1].items.map((i) => i.value.quoteId)), [1, 3, 4]);
  const values = groups.flatMap((g) => g.items.map((i) => i.value));
  for (const item of [...input.followUps, ...input.nextSteps, ...input.reviews, ...input.reviewMatches, input.toSort]) {
    assert.equal(values.filter((value) => value === item).length, 1);
  }
  assert.deepEqual(input, snapshot);
});

test('vynechá prázdné skupiny a uchová i více než osm připomínek', () => {
  const followUps = Array.from({ length: 12 }, (_, quoteId) => ({ kind: 'pripominka1', quoteId }));
  const groups = groupTodayItems({ ...empty, followUps });
  assert.equal(groups.length, 1);
  assert.equal(groups[0].id, 'pripomenout');
  assert.deepEqual(plain(groups[0].items.map((i) => i.value)), followUps);
});

test('pošta sama vytvoří jednu kartu s počtem zpráv', () => {
  assert.deepEqual(plain(groupTodayItems({ ...empty, toSort: 4 })), [
    { id: 'posta', label: 'Roztřídit poštu', items: [{ type: 'inbox', value: 4 }] },
  ]);
});

function loadComponent(path, modules, globals = {}) {
  const source = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const context = { exports: {}, require: (name) => name === 'react/jsx-runtime' ? jsxRuntime : modules[name], ...globals };
  vm.runInNewContext(source, context);
  return context.exports.default;
}

for (const mobile of [true, false]) {
  test(`vstup do nové správy: ${mobile ? 'mobil → Dnes' : 'desktop → Zakázky'}, bez JS odkazy na obojí`, () => {
    let effect;
    let destination;
    const Landing = loadComponent('src/app/sprava/SpravaLanding.tsx', {
      react: { ...react, useEffect: (callback) => { effect = callback; } },
      'next/link': ({ children, href }) => react.createElement('a', { href }, children),
      'next/navigation': { useRouter: () => ({ replace: (url) => { destination = url; } }) },
    }, { window: { matchMedia: (query) => {
      assert.equal(query, '(max-width: 639px)');
      return { matches: mobile };
    } } });
    const html = renderToStaticMarkup(react.createElement(Landing));
    assert.match(html, /href="\/sprava\/dnes"/);
    assert.match(html, /href="\/sprava\/zakazky"/);
    assert.equal(destination, undefined);
    effect();
    assert.equal(destination, mobile ? '/sprava/dnes' : '/sprava/zakazky');
  });
}

test('původní správa stále přesměruje na zákazníky, nová vykreslí klientský rozcestník', async () => {
  for (const nova of [false, true]) {
    const redirected = new Error('redirect');
    let destination;
    const Page = loadComponent('src/app/sprava/page.tsx', {
      'next/navigation': { redirect: (url) => { destination = url; throw redirected; } },
      './uiFlag': { uiFlag: async () => nova },
      './zakazky/auth': { requireAdmin: async () => 'admin@example.cz' },
      './SpravaLanding': () => react.createElement('div', null, 'Rozcestník'),
    });
    if (nova) {
      assert.match(renderToStaticMarkup(await Page()), /Rozcestník/);
      assert.equal(destination, undefined);
    } else {
      await assert.rejects(Page(), (error) => error === redirected);
      assert.equal(destination, '/sprava/zakaznici');
    }
  }
});
