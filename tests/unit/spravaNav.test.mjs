import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as react from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';

function load(path, modules) {
  const source = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const context = { exports: {}, require: (name) => modules[name]?.default ? { __esModule: true, ...modules[name] } : modules[name] };
  vm.runInNewContext(source, context);
  return context.exports;
}

const links = [];
const link = { default: ({ prefetch, ...props }) => {
  links.push({ href: props.href, prefetch });
  return react.createElement('a', props);
} };
const tabletMenu = load('src/app/sprava/SpravaTabletMenu.tsx', {
  react, 'react/jsx-runtime': jsxRuntime, 'next/link': link,
}).default;
let tabletProps;
const nav = load('src/app/sprava/SpravaNav.tsx', {
  'react/jsx-runtime': jsxRuntime,
  'next/link': link,
  '@/lib/db': { getDB: () => null },
  '@/lib/uiFlags': { UI_FLAGS: {}, getUiFlags: async () => ({}) },
  '@/lib/utils': { cn: (...classes) => classes.join(' ') },
  './actions': { setUiFlagAction: async () => null },
  './SignOutButton': { default: ({ className }) => react.createElement('button', { className }, 'Odhlásit') },
  './toast': { Toaster: () => null },
  './ActivityTracker': () => null,
  './UiFlagsMenu': { default: () => null },
  './SpravaMobileNav': { default: () => null },
  './SpravaTabletMenu': { default: (props) => {
    tabletProps = props;
    return react.createElement(tabletMenu, props);
  } },
}).default;

test('tablet ukazuje aktivní sekci ze společných záložek včetně Dnes', async () => {
  renderToStaticMarkup(await nav({ active: '/sprava/zakazky' }));
  const tabs = tabletProps.links;
  assert.equal(tabs[0].href, '/sprava/dnes');
  for (const { href, label } of tabs) {
    links.length = 0;
    const html = renderToStaticMarkup(await nav({ active: href, email: 'admin@example.cz' }));
    assert.equal(tabletProps.label, label);
    assert.equal(tabletProps.active, href);
    assert.equal(tabletProps.links, tabs);
    assert.match(html, new RegExp(`href="${href}" aria-current="page"`));
    assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1);
    assert.match(html, /admin@example.cz/);
    assert.ok(links.every((item) => item.prefetch === false));
  }
});

test('tabletové menu začíná zavřené a tlačítko odkazuje na jeho panel', async () => {
  const html = renderToStaticMarkup(await nav({ active: '/sprava/log' }));
  const panelId = html.match(/aria-expanded="false" aria-controls="([^"]+)"/)?.[1];
  assert.ok(panelId);
  assert.ok(html.includes(`id="${panelId}" hidden=""`));
  assert.match(html, />Odhlásit<\/button>/);
  assert.doesNotMatch(html, /admin@example.cz/);
});
