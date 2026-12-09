import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as react from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);

function editor({ novaSprava = true, quote: overrides = {}, items: itemOverrides, result = { ok: true, message: 'Uloženo' } } = {}) {
  const slots = [];
  let cursor = 0;
  let effects = [];
  const saved = [];
  const actions = [];
  const steps = [];
  const state = (initial) => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
    return [slots[index], (next) => { slots[index] = typeof next === 'function' ? next(slots[index]) : next; }];
  };
  const hooks = {
    ...react,
    useState: state,
    useRef: (initial) => state(() => ({ current: initial }))[0],
    useEffect(fn, deps) {
      const index = cursor++;
      if (!slots[index] || deps.some((v, i) => !Object.is(v, slots[index][i]))) effects.push(fn);
      slots[index] = deps;
    },
    useActionState(action, initial) {
      const index = cursor;
      const [value, set] = state(initial);
      return [value, (fd) => {
        const promise = (async () => { set(await action(slots[index], fd)); })();
        actions.push(promise);
        return promise;
      }, false];
    },
    startTransition: (fn) => fn(),
  };
  const wizard = { step: 2, goTo: (step) => steps.push(step), registerApply() {} };
  const cache = new Map();
  function load(path) {
    path = resolve(path);
    if (cache.has(path)) return cache.get(path);
    const exports = {};
    cache.set(path, exports);
    const source = ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    vm.runInNewContext(source, {
      exports, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: (fn) => fn(),
      window: { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false }) },
      require(m) {
        if (m === 'react') return hooks;
        if (m === '../toast') return { toast() {} };
        if (m === './actions') return {};
        if (m === './QuoteWizard') return { useWizard: () => wizard };
        if (m === './SuggestionsPanel' || m === './Working') return { default: () => null, __esModule: true };
        if (m.endsWith('.module.css')) return { __esModule: true, default: {} };
        if (m === './useToastAction') {
          return { ...load(resolve(dirname(path), 'useToastAction.ts')), submitWithoutReset: (fn) => async (fd) => { fn(fd); await Promise.all(actions); } };
        }
        if (!m.startsWith('.') && !m.startsWith('@/')) return require(m);
        const target = m.startsWith('@/') ? resolve('src', m.slice(2)) : resolve(dirname(path), m);
        if (target.endsWith('.json')) return JSON.parse(readFileSync(target, 'utf8'));
        return load(['.ts', '.tsx'].map((ext) => target + ext).find(existsSync));
      },
    });
    return exports;
  }
  const { DEFAULT_PRICING: pricing, transportCalcFor } = load('src/lib/quotes/pricing.ts');
  const calc = load('src/lib/quotes/calc.ts');
  const quote = { id: 1, client_name: 'Novák', client_email: 'novak@example.cz', city: 'Borovany', region: 'jihocesky',
    conditions: '[]', mode: 'kombinace', transport_price: 4000, transport_calc: null, distance_km: 80, ...overrides };
  const items = itemOverrides ?? [{ technology: 'diamantove-lano', length_m: 25, thickness_cm: 50, price_per_m2: 4800, area_m2: 12.5 }];
  const Component = load('src/app/sprava/nabidky/QuoteEditor.tsx').default;
  const props = { novaSprava, quote, items, files: [], pricing, saveAction: async (_prev, fd) => { saved.push(fd); return result; } };
  let tree;
  const render = () => {
    for (let i = 0; i < 3; i++) {
      cursor = 0; effects = [];
      tree = Component(props);
      effects.forEach((fn) => fn());
    }
    return tree;
  };
  const visit = (predicate, node) => {
    if (!node || typeof node !== 'object') return [];
    if (Array.isArray(node)) return node.flatMap((child) => visit(predicate, child));
    return [...(predicate(node) ? [node] : []), ...(node.props?.children !== undefined ? visit(predicate, node.props.children) : [])];
  };
  const nodes = (predicate) => visit(predicate, tree);
  const section = (id) => nodes((node) => node.props?.id === id && typeof node.type === 'function')[0];
  const formData = () => {
    const fd = new FormData();
    nodes((node) => node.type === 'input' && node.props.type === 'hidden').forEach((node) => fd.set(node.props.name, node.props.value));
    fd.set('intent', 'save');
    return fd;
  };
  render();
  return { render, nodes, section, formData, saved, steps, calc, quote, items, transportCalcFor, pricing,
    html: () => renderToStaticMarkup(tree), setStep: (step) => { wizard.step = step; render(); } };
}

test('mobil: pět sbalených sekcí a vždy nejvýš jedna otevřená; marker jen v aktivním kroku', () => {
  const ui = editor();
  const ids = ['client', 'wall', 'technology', 'transport', 'texts'];
  assert.ok(ids.every((id) => !ui.section(id).props.open));
  assert.match(ui.section('client').props.summary, /Novák · Borovany/);
  for (const id of ids) {
    ui.section(id).props.onToggle(); ui.render();
    assert.deepEqual(ids.filter((key) => ui.section(key).props.open), [id]);
  }
  ui.section('texts').props.onToggle(); ui.render();
  assert.ok(ids.every((id) => !ui.section(id).props.open));
  assert.match(ui.html(), /data-hide-bottom-nav/);
  ui.setStep(3);
  assert.doesNotMatch(ui.html(), /data-hide-bottom-nav/);
});

test('původní správa nemá mobilní akordeon ani spodní ukládání', () => {
  const ui = editor({ novaSprava: false });
  assert.doesNotMatch(ui.html(), /data-hide-bottom-nav|aria-expanded|value="save"/);
  assert.equal(ui.section('client').props.mobile, false);
});

test('ruční doprava ignoruje neplatné km; přepínání zachová model a částku z computeTotals', () => {
  const ui = editor({ quote: { distance_km: 8000 } });
  assert.equal(ui.section('transport').props.error, undefined);
  const switchTo = (auto) => ui.nodes((node) => node.type === 'button' && node.key === String(auto))[0].props.onClick();
  switchTo(true); ui.render();
  assert.equal(ui.section('transport').props.open, true);
  assert.match(ui.section('transport').props.error, /0–3000/);
  let fd = ui.formData();
  assert.ok(JSON.parse(fd.get('transport_calc')));
  const expected = ui.calc.computeTotals({ ...ui.quote, distance_km: 8000, transport_calc: fd.get('transport_calc') }, ui.items).transport;
  switchTo(false); ui.render();
  fd = ui.formData();
  assert.equal(fd.get('transport_calc'), '');
  assert.equal(fd.get('distance_km'), '');
  const transportInput = ui.nodes((node) => node.type === 'input' && node.props.name === 'transport_price')[0];
  assert.equal(Number(transportInput.props.value), expected);
  assert.equal(ui.section('transport').props.error, undefined);
});

test('nativní i serverová validace otevře a označí odpovídající sekci', async () => {
  const ui = editor({ result: { ok: false, message: 'Tloušťka zdiva: zadejte číslo mezi 1 a 300.' } });
  const form = () => ui.nodes((node) => node.type === 'form')[0];
  let focused = false;
  form().props.onInvalidCapture({ preventDefault() {}, target: {
    closest: () => ({ dataset: { quoteSection: 'client' } }), validationMessage: 'Vyplňte jméno.',
    focus: () => { focused = true; }, scrollIntoView() {},
  } });
  ui.render();
  assert.equal(ui.section('client').props.open, true);
  assert.equal(ui.section('client').props.error, 'Vyplňte jméno.');
  assert.ok(focused);
  form().props.onChangeCapture();
  await form().props.onSubmit(ui.formData()); ui.render();
  assert.equal(ui.section('wall').props.open, true);
  assert.match(ui.section('wall').props.error, /Tloušťka/);
  assert.match(ui.html(), /data-error="true"/);
});

test('Uložit používá intent save, stav neuložených změn a nepřepne krok', async () => {
  const ui = editor();
  ui.nodes((node) => node.type === 'input' && node.props.name === 'client_name')[0].props.onChange({ target: { value: 'Nováková' } });
  ui.render();
  assert.match(ui.html(), /Neuložené změny/);
  await ui.nodes((node) => node.type === 'form')[0].props.onSubmit(ui.formData()); ui.render();
  assert.equal(ui.saved[0].get('intent'), 'save');
  assert.match(ui.html(), /✓ Uloženo/);
  assert.deepEqual(ui.steps, []);
});

test('chybějící údaje pro generování otevřou první sekci a další po opravě', () => {
  const ui = editor({ quote: { client_email: '', client_phone: '', city: '', site_address: '' }, items: [] });
  const generate = ui.nodes((node) => node.type === 'button' && node.props.value === 'generate')[0];
  generate.props.onClick({ preventDefault() {} }); ui.render();
  assert.equal(ui.section('client').props.open, true);
  assert.match(ui.section('client').props.error, /kontakt/);
  assert.match(ui.section('technology').props.error, /technologie/);
  for (const [name, value] of [['client_email', 'novak@example.cz'], ['city', 'Borovany']]) {
    ui.nodes((node) => node.type === 'input' && node.props.name === name)[0].props.onChange({ target: { value } });
  }
  ui.render();
  assert.equal(ui.section('technology').props.open, true);
  assert.equal(ui.section('client').props.error, undefined);
});

test('nativní validace klienta má přednost před chybou vzdálenosti', () => {
  const ui = editor({ quote: { distance_km: 8000, transport_calc: JSON.stringify({ kmRate: 12, nightRate: 0,
    m2PerDay: { 'diamantove-lano': 10, 'retezova-pila': 20, 'chemicka-injektaz': 15 } }) } });
  assert.equal(ui.section('transport').props.open, true);
  ui.nodes((node) => node.type === 'form')[0].props.onInvalidCapture({ preventDefault() {}, target: {
    closest: () => ({ dataset: { quoteSection: 'client' } }), validationMessage: 'Vyplňte jméno.', focus() {}, scrollIntoView() {},
  } });
  ui.render();
  assert.equal(ui.section('client').props.open, true);
  assert.equal(ui.section('transport').props.open, false);
});

test('při variantách lišta zobrazuje ceny variant z computeTotals, nesčítá je', () => {
  const ui = editor({ quote: { mode: 'varianty' }, items: [
    { technology: 'diamantove-lano', area_m2: 10, price_per_m2: 4800 },
    { technology: 'retezova-pila', area_m2: 10, price_per_m2: 3000 },
  ] });
  const expected = ui.calc.computeTotals(ui.quote, ui.items);
  const footer = ui.nodes((node) => node.props?.className?.startsWith('fixed inset-x-0'))[0];
  const html = renderToStaticMarkup(footer);
  for (const total of expected.variantTotals) assert.ok(html.includes(ui.calc.formatCzk(total)));
  assert.match(html, /Varianty včetně dopravy/);
});
