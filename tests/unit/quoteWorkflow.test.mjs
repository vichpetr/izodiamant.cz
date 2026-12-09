import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as react from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';

function load(path, modules = {}, globals = {}) {
  const source = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const context = { exports: {}, require: (m) => modules[m], Date, URLSearchParams, ...globals };
  vm.runInNewContext(source, context);
  return context.exports;
}

const pipeline = load('src/lib/quotes/pipeline.ts');
const ui = { cardCls: '', headingCls: '', inputCls: '', primarySmall: '', ghostBtn: '' };
const action = async () => null;

function renderCard(stage, overrides = {}) {
  const confirmations = [];
  const card = load('src/app/sprava/nabidky/NextStepCard.tsx', {
    react, 'react/jsx-runtime': jsxRuntime, '@/lib/quotes/pipeline': pipeline,
    '@/lib/quotes/reviews': { REVIEW_STATUS_LABELS: { nevyzadano: 'Nevyžádáno' } },
    '../useConfirmSubmit': { useConfirmSubmit: () => ({ dialog: null, confirmSubmit: (opts) => { confirmations.push(opts); return () => {}; } }) },
    './ui': ui, './useToastAction': { useToastAction: (action) => [action, false], submitWithoutReset: () => () => {} },
  });
  const html = renderToStaticMarkup(react.createElement(card.default, {
    jobId: 7, stage, nextStep: null, nextStepAt: null, lostReason: null, realizedAt: null, reviewStatus: null,
    action, acceptAction: action, realizeAction: action, stageAction: action, ...overrides,
  }));
  return { html, confirmations };
}

const titles = {
  poptavka: 'Nová poptávka', podklady: 'Čeká na podklady', nabidka: 'Zpět do přípravy',
  odeslano: 'Nabídka odeslána', jednani: 'Jednání', prijato: 'Klient přijal', realizace: 'Naplánovat termín',
  hotovo: 'Realizováno', hodnoceni: 'Hodnocení vyžádáno', uzavreno: 'Uzavřeno', odmitnuto: 'Ztraceno', dotaz: 'Jen dotaz',
};

test('karta zakázky nabízí jen dovolené přechody, přeplánování a připomenutí', () => {
  for (const stage of [...pipeline.STAGES, null, 'neznámý']) {
    const { html, confirmations } = renderCard(stage);
    const expected = Array.from(pipeline.allowedTargets(stage), (s) => (stage === 'realizace' && s === 'prijato' ? 'Zrušit termín' : titles[s]));
    if (stage === 'realizace') expected.push('Přeplánovat');
    assert.deepEqual(confirmations.map((c) => c.title), expected);
    assert.doesNotMatch(html, /<select|name="planned_at"|name="realized_at"|Změnit stav|Další krok/);
    assert.match(html, /Připomenout/);
    assert.match(html, /V ten den se zakázka ukáže v Dnes udělat\./);
    assert.match(html, /focus-visible/);
  }
});

test('modaly mají popisky, správné názvy a povinnost polí; běžné změny mají jen potvrzení', () => {
  const { confirmations } = renderCard('odeslano');
  for (const opts of confirmations) {
    const fields = opts.formContent ? renderToStaticMarkup(opts.formContent) : '';
    if (opts.title === 'Klient přijal') {
      assert.match(fields, /name="planned_at"/);
      assert.match(fields, /Termín realizace \(nepovinné\)/);
      assert.doesNotMatch(fields, /required/);
    } else if (opts.title === 'Naplánovat termín') {
      assert.match(fields, /name="planned_at"/);
      assert.match(fields, /required=""/);
    } else if (opts.title === 'Realizováno') {
      assert.match(fields, /name="realized_at"/);
      assert.match(fields, /required=""/);
      assert.ok(fields.includes(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' })));
    } else if (opts.title === 'Ztraceno') {
      assert.match(fields, /name="lost_reason" required/);
      assert.equal(opts.danger, true);
      for (const [value, label] of Object.entries(pipeline.LOST_REASONS)) {
        assert.ok(fields.includes(`value="${value}"`));
        assert.ok(fields.includes(label));
      }
    } else assert.equal(fields, '');
    if (fields) assert.match(fields, /<label for="([^"]+)"[\s\S]*id="\1"/);
  }
  const reschedule = renderCard('realizace', { nextStepAt: '2026-12-20T06:00:00Z' }).confirmations.find((c) => c.title === 'Přeplánovat');
  assert.match(renderToStaticMarkup(reschedule.formContent), /value="2026-12-20"/);
});

test('karta zachová datum realizace, hodnocení a důvod ztráty', () => {
  assert.match(renderCard('hotovo', { realizedAt: '2026-12-08', reviewStatus: 'nevyzadano' }).html, /realizace 8\. 12\. 2026 · hodnocení: Nevyžádáno/);
  assert.match(renderCard('odmitnuto', { lostReason: 'cena' }).html, /důvod: Cena/);
});

test('potvrzovací dialog odešle hodnoty až po potvrzení, zachová původní tlačítko a při opakování neduplikuje pole', () => {
  let pending = null;
  const refs = [];
  let cursor;
  class Input {
    constructor() { this.value = ''; }
  }
  class Button {
    focused = false;
    focus() { this.focused = true; }
  }
  const hookModule = load('src/app/sprava/useConfirmSubmit.tsx', {
    react: {
      useState: () => [pending, (next) => { pending = next; }],
      useRef: (initial) => refs[cursor++] ?? (refs[cursor - 1] = { current: initial }),
      useId: () => 'dialog-field', useEffect() {},
    },
    'react/jsx-runtime': jsxRuntime,
  }, {
    HTMLInputElement: Input, HTMLButtonElement: Button,
    FormData: class { constructor(form) { return Object.entries(form.values)[Symbol.iterator](); } },
    document: { createElement: () => new Input() },
  });
  const render = () => { cursor = 0; return hookModule.useConfirmSubmit(); };
  let hook = render();
  const submitter = new Button();
  const inputs = new Map();
  let submissions = 0;
  const opts = { title: 'Naplánovat termín', message: '', confirmLabel: 'Uložit' };
  const event = (form) => ({ currentTarget: form, nativeEvent: { submitter }, prevented: false, preventDefault() { this.prevented = true; } });
  const form = {
    elements: { namedItem: (name) => inputs.get(name) },
    append: (input) => { assert.ok(!inputs.has(input.name)); inputs.set(input.name, input); },
    requestSubmit(button) {
      assert.equal(button, submitter);
      const e = event(form);
      hook.confirmSubmit(opts)(e);
      assert.equal(e.prevented, false);
      submissions++;
    },
  };
  const open = () => {
    const e = event(form);
    hook.confirmSubmit(opts)(e);
    assert.equal(e.prevented, true);
    hook = render();
    const dialogForm = hook.dialog.props.children;
    dialogForm.props.ref.current = { values: { planned_at: '2026-12-20' } };
    return dialogForm;
  };
  open();
  hook.dialog.props.onCancel({ preventDefault() {} });
  assert.equal(submissions, 0);
  assert.equal(inputs.size, 0);
  assert.equal(submitter.focused, true);
  hook = render();
  let dialogForm = open();
  dialogForm.props.onSubmit({ preventDefault() {} });
  assert.equal(submissions, 1);
  assert.equal(inputs.get('planned_at').value, '2026-12-20');
  hook = render();
  dialogForm = open();
  dialogForm.props.ref.current.values.planned_at = '2026-12-21';
  dialogForm.props.onSubmit({ preventDefault() {} });
  assert.equal(submissions, 2);
  assert.equal(inputs.size, 1);
  assert.equal(inputs.get('planned_at').value, '2026-12-21');
});

test('seznam zakázek: GET hledání zachová filtr a záložky zachovají hledaný text', async () => {
  const timeline = load('src/lib/quotes/timeline.ts', { './pipeline': pipeline, './replies': {}, './reviews': {} });
  const calls = [];
  const page = load('src/app/sprava/zakazky/page.tsx', {
    'react/jsx-runtime': jsxRuntime, 'next/link': (props) => react.createElement('a', props),
    '@/lib/db': { getDB: () => ({}) }, '@/lib/quotes/pipeline': pipeline,
    '@/lib/quotes/timeline': { ...timeline,
      listJobs: async (_db, opts) => { calls.push(opts); return []; },
      countJobs: async (_db, q) => { assert.equal(q, 'Anna & Dům'); return { aktivni: 12, ceka: 2, odeslane: 3, realizovane: 4, ztracene: 5, vse: 21 }; },
    },
    '@/lib/quotesDb': { listCustomerOptions: async () => [] }, '@/lib/quotesWorker': { getWorkerStatus: async () => null }, '../SpravaNav': () => null,
    '../nabidky/actions': {}, '../nabidky/DailyWork': () => null, '../nabidky/NewQuoteModal': () => null,
    '../nabidky/ui': ui,
    './auth': { requireAdmin: async () => 'admin@example.cz' },
  });
  const html = renderToStaticMarkup(await page.default({ searchParams: Promise.resolve({ filtr: 'realizovane', q: '  Anna & Dům  ' }) }));
  assert.deepEqual({ ...calls[0] }, { filter: 'realizovane', q: 'Anna & Dům' });
  assert.match(html, /<form[^>]*action="\/sprava\/zakazky" method="get"/);
  assert.match(html, /name="filtr" value="realizovane"/);
  assert.match(html, /name="q" value="Anna &amp; Dům"/);
  assert.match(html, /aria-current="page"[^>]*>Realizované <span[^>]*>\(4\)/);
  for (const key of Object.keys(timeline.JOB_FILTERS)) {
    assert.ok(html.includes(`filtr=${key}&amp;q=Anna+%26+D%C5%AFm`));
  }
});
