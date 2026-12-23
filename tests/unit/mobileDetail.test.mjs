import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as react from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';

const source = ts.transpileModule(readFileSync('src/lib/quotes/mobileDetail.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const context = { exports: {} };
vm.runInNewContext(source, context);
const { conversationPreview, messageCountLabel } = context.exports;

const message = (id) => ({ key: `message-${id}`, at: `2026-12-0${id}T12:00:00Z`, type: 'incoming', label: 'Odpověď', text: `Zpráva ${id}`, message: { id, direction: 'in', status: 'ok', kind: 'odpoved' } });
const event = { key: 'event-1', at: '2026-12-09T12:00:00Z', type: 'event' };

test('mobilní konverzace vybírá poslední dvě zprávy i při novějších událostech', () => {
  const items = Object.freeze([message(1), message(2), message(3), event]);
  const preview = conversationPreview(items);
  assert.deepEqual(Array.from(preview.recent, (item) => item.key), ['message-2', 'message-3']);
  assert.equal(preview.count, 3);
  assert.equal(preview.lastAt, items[2].at);
  assert.equal(preview.hasMore, true);
  assert.equal(items.length, 4);
});

test('prázdná konverzace a jedna či dvě zprávy nemají skrytý obsah', () => {
  for (const items of [[], [message(1)], [message(1), message(2)]]) {
    const preview = conversationPreview(items);
    assert.equal(preview.count, items.length);
    assert.equal(preview.recent.length, items.length);
    assert.equal(preview.lastAt, items.at(-1)?.at ?? null);
    assert.equal(preview.hasMore, false);
  }
});

test('události jsou dostupné přes Zobrazit vše i bez zpráv', () => {
  const preview = conversationPreview([event]);
  assert.equal(preview.count, 0);
  assert.equal(preview.lastAt, null);
  assert.equal(preview.recent.length, 0);
  assert.equal(preview.hasMore, true);
});

test('shrnutí používá české tvary počtu zpráv', () => {
  for (const [count, expected] of [[0, '0 zpráv'], [1, '1 zpráva'], [2, '2 zprávy'], [4, '4 zprávy'], [5, '5 zpráv'], [21, '21 zpráv']]) {
    assert.equal(messageCountLabel(count), expected);
  }
});

function load(path, modules) {
  const source = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const context = { exports: {}, require: (name) => modules[name]?.default ? { __esModule: true, ...modules[name] } : modules[name] };
  vm.runInNewContext(source, context);
  return context.exports;
}

async function renderPage(hasContact = true) {
  const reads = { detail: 0, incoming: 0 };
  const actions = Object.fromEntries(['acceptJob', 'changeStage', 'createQuoteFromConversation', 'realizeJob', 'replyAction', 'saveNextStep'].map((name) => [name, async () => null]));
  const actionCards = [];
  const ui = { cardCls: '', headingCls: '', primarySmall: '', ghostBtn: '', fmtDateTime: (at) => at ?? '—' };
  const mobile = load('src/app/sprava/zakazky/MobileJobDetail.tsx', {
    react, 'react/jsx-runtime': jsxRuntime, '../nabidky/ui': ui,
  }).default;
  const page = load('src/app/sprava/zakazky/[id]/page.tsx', {
    'react/jsx-runtime': jsxRuntime,
    'next/link': { default: ({ href, className, children }) => react.createElement('a', { href, className }, children) },
    'next/navigation': { notFound() { throw new Error('not found'); }, redirect() {} },
    '@/lib/db': { getDB: () => ({}) },
    '@/lib/mailer': { isMailerAvailable: () => true },
    '@/lib/quotes/conversation': {
      latestIncoming: async () => { reads.incoming++; return hasContact ? { id: 3, from_email: 'jana@example.cz' } : null; },
      replyHeaders: () => ({ subject: 'Re: Sanace' }),
    },
    '@/lib/quotes/jobDetail': { getJobDetail: async () => {
      reads.detail++;
      return {
        job: { id: 7, title: 'Sanace domu', customer_name: 'Jana Novotná', customer_email: hasContact ? 'jana@example.cz' : null, customer_phone: hasContact ? '+420777123456' : null, stage: 'poptavka' },
        timeline: [message(1), message(2), message(3), event], quotes: [], files: [],
      };
    } },
    '@/lib/quotes/mobileDetail': { conversationPreview, messageCountLabel },
    '@/lib/quotes/pipeline': { REALIZED_STAGES: ['hotovo', 'hodnoceni', 'uzavreno'] },
    '@/lib/quotes/reviews': { REALIZATION_STEP: 'Realizace', REVIEW_STATUS_LABELS: { nevyzadano: 'Nevyžádáno' } },
    '@/lib/quotes/timeline': { getJobSummary: async () => ({ id: 7, waiting: 0 }), listJobs: async () => [] },
    '@/lib/quotes/jobList': { jobLabel: () => 'Sanace domu', jobPlace: () => '', jobNote: () => '', fmtDay: () => '' },
    '@/lib/quotes/undo': { listUndo: async () => [], mergedJobTarget: async () => null },
    '../Breadcrumb': { default: () => null },
    '../JobActions': { default: () => react.createElement('div', null, 'Akce zakázky') },
    '../Pills': { default: () => null },
    '../../zakaznici/customerForm': { loadCustomerForm: async () => null },
    '../../zakaznici/CustomerActions': { EditCustomerButton: () => null },
    '../JobPager': { default: () => null },
    '../JobPanels': { EditJobButton: () => null, EditRealizedButton: () => null, MaybeBanner: () => null },
    '../MessageTarget': { UndoList: () => null },
    '../Timeline': { default: ({ items }) => react.createElement('div', null, items.map((item) => item.text).join(' ')) },
    '@/lib/thankYouEmail': { reviewUrls: {} },
    '@/lib/quotesWorker': { isQuotesWorkerAvailable: () => true },
    '../../SpravaNav': { default: () => null },
    '../../nabidky/NextStepCard': { default: (props) => { actionCards.push(props); return react.createElement('section', null, 'Stávající akce zakázky'); } },
    '@/lib/quotes/model': { QUOTE_STATUSES: {} },
    '../../nabidky/ui': ui,
    '../actions': actions,
    '../auth': { requireAdmin: async () => 'admin@example.cz' },
    '../ReplyForm': { default: () => react.createElement('form', null, 'Stávající odpověď') },
    '../QuoteFromConversation': { default: () => react.createElement('button', null, 'Vytvořit nabídku') },
    '../MobileJobDetail': { default: mobile },
  }).default;
  const html = renderToStaticMarkup(await page({ params: Promise.resolve({ id: '7' }) }));
  return { html, reads, actionCards, actions };
}

test('detail vykreslí mobilní sekce a značku pro navigaci bez dalších dotazů', async () => {
  const { html: page, reads, actionCards, actions } = await renderPage();
  assert.match(page, /data-hide-bottom-nav="true"/);
  const html = page.slice(page.indexOf('px-4 pt-4 sm:hidden'));
  assert.equal((html.match(/<details/g) ?? []).length, 5);
  assert.doesNotMatch(html, /<details[^>]*\sopen(?:[\s=>])/);
  assert.match(html, /3 zprávy · poslední 2026-12-03/);
  assert.match(html, /href="tel:\+420777123456"/);
  assert.match(html, /href="mailto:jana@example.cz"/);
  assert.match(html, /Zobrazit vše/);
  assert.match(html, /Změnit stav/);
  const previewHtml = html.match(/<details[\s\S]*?<\/details>/)?.[0];
  assert.ok(previewHtml);
  assert.match(previewHtml, /Zpráva 2/);
  assert.match(previewHtml, /Zpráva 3/);
  assert.doesNotMatch(previewHtml, /Zpráva 1/);
  assert.deepEqual(reads, { detail: 1, incoming: 1 });
  for (const card of actionCards) {
    assert.equal(card.action, actions.saveNextStep);
    assert.equal(card.acceptAction, actions.acceptJob);
    assert.equal(card.realizeAction, actions.realizeJob);
    assert.equal(card.stageAction, actions.changeStage);
  }
});

test('chybějící kontakty nevytvářejí prázdné odkazy a odpověď je zakázaná s vysvětlením', async () => {
  const { html } = await renderPage(false);
  assert.doesNotMatch(html, /href="(?:tel:|mailto:)/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Zavolat/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>E-mail/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Odpovědět/);
  assert.match(html, /Pro odpověď je potřeba příchozí zpráva/);
});
