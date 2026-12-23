import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as react from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';

function load(path, modules = {}, extraSource = '') {
  const source = ts.transpileModule(readFileSync(path, 'utf8') + extraSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const context = { exports: {}, require: (m) => modules[m], console: { warn() {} }, Date, JSON, Number, Set, Map, Object, Error, String, Math, Array, Promise, Uint8Array, ArrayBuffer, TextEncoder, crypto };
  vm.runInNewContext(source, context);
  return context.exports;
}

const lib = '../../src/lib/quotes/';
const envModule = { nowIso: () => new Date().toISOString(), flag: () => true, mailboxConfigured: () => true };
const pipeline = load('src/lib/quotes/pipeline.ts');
const jobs = load('src/lib/quotes/jobs.ts', { './pipeline': pipeline });
const contact = load('src/lib/quotes/contact.ts');
const matching = load('src/lib/quotes/matching.ts', { './contact': contact, './jobs': jobs, './pipeline': pipeline });
const replies = load('src/lib/quotes/replies.ts', { './pipeline': pipeline });
const model = load('src/lib/quotes/model.ts', { '../../data/calculator.json': JSON.parse(readFileSync('src/data/calculator.json', 'utf8')) });
const pricing = load('src/lib/quotes/pricing.ts', { './model': model, '../../data/pricing.json': JSON.parse(readFileSync('src/data/pricing.json', 'utf8')) });
const calc = load('src/lib/quotes/calc.ts', { './model': model, './pricing': pricing });
const inputs = load('src/lib/quotes/inputs.ts', { './model': model, './calc': calc, './pricing': pricing });
const followup = load('src/lib/quotes/followup.ts', { './jobs': jobs, './pipeline': pipeline });
const dbModule = load('quotes-worker/src/db.ts', { './env': envModule });
const ai = { ...load('quotes-worker/src/ai.ts'), runJson: (env, opts) => env.ai(opts) };
const prompts = { getSystemPrompt: async (_env, key) => `system:${key}` };
const fake = { render: async () => new Uint8Array([37, 80, 68, 70]) };
const generate = load('quotes-worker/src/generate.ts', {
  '@cloudflare/puppeteer': { __esModule: true, default: { launch: async () => ({
    newPage: async () => ({ setContent: async () => {}, pdf: () => fake.render() }), close: async () => {},
  }) } },
  [`${lib}calc`]: calc, [`${lib}model`]: model,
  [`${lib}template`]: { renderQuoteHtml: () => '<html>PDF</html>' },
  './db': dbModule, './env': envModule, './ai': ai, './prompts': prompts,
});
const revision = load('quotes-worker/src/revision.ts', {
  [`${lib}calc`]: calc, [`${lib}model`]: model, [`${lib}inputs`]: inputs, [`${lib}pricing`]: pricing,
  [`${lib}jobs`]: jobs, [`${lib}followup`]: followup,
  './db': dbModule, './env': envModule, './ai': ai, './prompts': prompts, './generate': generate,
});
const inbox = load('quotes-worker/src/inbox.ts', {
  'postal-mime': { __esModule: true, default: { parse: async (parsed) => parsed } },
  [`${lib}contact`]: contact, [`${lib}jobs`]: jobs, [`${lib}matching`]: matching, [`${lib}replies`]: replies,
  [`${lib}model`]: model, [`${lib}calc`]: calc, [`${lib}pricing`]: pricing, [`${lib}inputs`]: inputs,
  './ai': ai, './db': dbModule, './env': envModule, './prompts': prompts, './revision': revision,
  './langfuse': { currentTrace: () => null }, './attachments': { queueAttachment: async () => {} },
  './mailbox': { WEB_FORM_HEADER: 'X-Izodiamant-Web-Form' }, './util': { htmlToText: (h) => h },
});

const now = () => new Date().toISOString();
function setup(ctx, { status = 'odeslano', pdf = true } = {}) {
  const raw = new DatabaseSync(':memory:');
  ctx.after(() => raw.close());
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(readFileSync('db/schema.sql', 'utf8'));
  const failOnce = new Set();
  const db = { prepare(sql) {
    const stmt = raw.prepare(sql);
    const guard = () => {
      for (const fragment of failOnce) if (sql.includes(fragment)) {
        failOnce.delete(fragment);
        throw new Error(`Simulované selhání ${fragment}`);
      }
    };
    return { bind: (...values) => ({
      first: async () => { guard(); return stmt.get(...values) ?? null; },
      all: async () => { guard(); return { results: stmt.all(...values) }; },
      run: async () => { guard(); const r = stmt.run(...values); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } }; },
    }) };
  }, async batch(statements) {
    raw.exec('BEGIN');
    try { const results = []; for (const s of statements) results.push(await s.run()); raw.exec('COMMIT'); return results; }
    catch (e) { raw.exec('ROLLBACK'); throw e; }
  } };
  const ins = (sql, ...v) => Number(raw.prepare(sql).run(...v).lastInsertRowid);
  const customerId = ins(`INSERT INTO customers (name, email, created_at) VALUES ('Anna', 'anna@x.cz', ?)`, now());
  const jobId = ins(`INSERT INTO jobs (customer_id, stage, created_at, updated_at) VALUES (?, 'odeslano', ?, ?)`, customerId, now(), now());
  const threadId = ins(`INSERT INTO threads (job_id, status, created_at) VALUES (?, 'open', ?)`, jobId, now());
  ins(`INSERT INTO messages (thread_id, job_id, direction, kind, message_id, created_at) VALUES (?, ?, 'out', 'nabidka', '<out@x.cz>', ?)`, threadId, jobId, now());
  const quoteId = ins(`INSERT INTO quotes (job_id, customer_id, number, client_name, client_email, status, site_address, city, material, length_m, thickness_cm, transport_calc, distance_km, region, email_subject, email_body, email_version, field_sources, created_at, updated_at)
    VALUES (?, ?, '20261201-001', 'Anna', 'anna@x.cz', ?, 'Hlavní 1', 'Tábor', 'cihla', 20, 45, ?, 120, 'jihocesky', 'Re: Sanace domu', 'Původní ruční e-mail', 1, '{"length_m":"e-mail","client_name":"konverzace"}', ?, ?)`,
    jobId, customerId, status, JSON.stringify(pricing.transportCalcFor(pricing.DEFAULT_PRICING, 'jihocesky')), now(), now());
  ins(`INSERT INTO quote_items (quote_id, position, technology, length_m, thickness_cm, area_m2, price_per_m2) VALUES (?, 0, 'retezova-pila', 20, 45, 9, 4321)`, quoteId);
  const inputs = [], puts = [], sent = [];
  const env = { DB: db, MAILBOX_USER: 'info@izodiamant.cz', JOBS: { send: async (job) => sent.push(job) },
    BUCKET: { head: async () => ({}), put: async (key) => puts.push(key) },
    ai: async (opts) => {
      inputs.push(opts);
      if (opts.prompt === 'triage') return { replyLabel: 'doplneni' };
      if (opts.prompt === 'revize') return { changes: { lengthM: 30 }, summary: 'Klient změnil délku zdiva na 30 m.' };
      if (opts.prompt === 'email') return { subject: 'Jiný předmět od AI', body: 'Upravená nabídka podle Vaší odpovědi.' };
      assert.fail(`Nečekaný prompt ${opts.prompt}`);
    },
  };
  fake.render = async () => new Uint8Array([37, 80, 68, 70]);
  if (pdf) {
    const q = raw.prepare('SELECT * FROM quotes').get();
    const items = raw.prepare('SELECT * FROM quote_items').all();
    // Verze má úmyslně jiný hash: skutečný generátor si další otisk spočítá sám.
    ins(`INSERT INTO quote_versions (quote_id, version, pdf_key, input_hash, created_at, sent_at) VALUES (?, 1, 'old.pdf', ?, ?, ?)`, quoteId, calc.quoteFingerprint(q, items), now(), now());
  }
  const process = async () => {
    raw.prepare(`DELETE FROM inbox_messages WHERE message_id = '<reply@x.cz>'`).run();
    const inboxId = ins(`INSERT INTO inbox_messages (mailbox, message_id, status, processed_at) VALUES ('info@izodiamant.cz', '<reply@x.cz>', 'chyba', ?)`, now());
    return inbox.handleEmail(env, { from: { name: 'Anna', address: 'anna@x.cz' }, subject: 'Re: Sanace domu', text: 'Prosím změňte délku na 30 metrů.', headers: [], messageId: '<reply@x.cz>', inReplyTo: '<out@x.cz>', references: '<out@x.cz>', attachments: [], date: now() }, inboxId);
  };
  const quote = () => raw.prepare('SELECT * FROM quotes WHERE id = ?').get(quoteId);
  const versions = () => raw.prepare('SELECT * FROM quote_versions ORDER BY version').all();
  return { raw, db, env, jobId, quoteId, inputs, puts, sent, process, quote, versions, failOnce };
}

test('změna délky: nová verze s poznámkou, zachovaná ruční sazba, připraveno a dnešní další krok', async (ctx) => {
  const t = setup(ctx);
  assert.equal(await t.process(), 'odpoved');
  const q = t.quote();
  const item = t.raw.prepare('SELECT * FROM quote_items').get();
  assert.equal(q.length_m, 30);
  assert.equal(item.area_m2, 13.5);
  assert.equal(item.length_m, 30);
  assert.equal(item.price_per_m2, 4321);
  assert.equal(q.status, 'pripraveno');
  assert.equal(q.transport_price, calc.computeTotals(q, [item]).transport);
  assert.equal(q.email_body, 'Upravená nabídka podle Vaší odpovědi.');
  assert.equal(q.email_subject, 'Re: Sanace domu');
  assert.equal(q.email_version, null, 'odeslání musí přikládat upravenou verzi');
  assert.equal(JSON.parse(q.field_sources).length_m, 'odpověď klienta');
  assert.equal(JSON.parse(q.field_sources).items, 'odpověď klienta');
  assert.equal(JSON.parse(q.field_sources).client_name, 'konverzace');
  const [original, version] = t.versions();
  assert.equal(version.version, 2);
  assert.equal(version.note, 'Klient změnil délku zdiva na 30 m.');
  assert.equal(version.source_message_id, t.raw.prepare(`SELECT id FROM messages WHERE direction = 'in'`).get().id);
  assert.equal(version.created_by, 'system');
  assert.equal(version.sent_at, null);
  assert.equal(original.pdf_key, 'old.pdf');
  assert.equal(q.pdf_key, version.pdf_key);
  assert.match(t.inputs.find((i) => i.prompt === 'email').user, /Jde o upravenou nabídku podle odpovědi klienta: Klient změnil/);
  const revInput = t.inputs.find((i) => i.prompt === 'revize');
  assert.equal(revInput.system, 'system:revize');
  assert.equal(JSON.parse(revInput.user).current.mode, 'kombinace');
  assert.doesNotMatch(revInput.user, /4321/);
  const job = t.raw.prepare('SELECT next_step, next_step_at FROM jobs WHERE id = ?').get(t.jobId);
  assert.equal(job.next_step, 'Zkontrolovat a poslat upravenou nabídku (verze 2)');
  assert.equal(job.next_step_at, `${new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' })}T06:00:00.000Z`);
  const event = t.raw.prepare(`SELECT * FROM job_events WHERE type = 'quote_revision'`).get();
  assert.equal(JSON.parse(event.payload).version, 2);
  assert.equal(JSON.parse(event.payload).summary, version.note);
  assert.equal(t.puts.length, 1);
  assert.equal(t.sent.length, 0);
  assert.equal(t.raw.prepare(`SELECT count(*) n FROM quote_messages WHERE direction = 'out'`).get().n, 0);
});

for (const label of ['souhlas', 'odmitnuti', 'termin', 'reklamace']) test(`štítek ${label} nespouští revizi`, async (ctx) => {
  const t = setup(ctx);
  t.env.ai = async (input) => { assert.equal(input.prompt, 'triage'); return { replyLabel: label }; };
  await t.process();
  assert.equal(t.versions().length, 1);
  assert.equal(t.quote().status, 'odeslano');
});

for (const changes of [{}, { lengthM: null }, { lengthM: 20 }, { lengthM: -20, thicknessCm: 999, technologies: ['neplatná'], material: 'zlato' }]) test(`žádná platná změna ${JSON.stringify(changes)} nezaloží verzi`, async (ctx) => {
  const t = setup(ctx);
  t.env.ai = async (input) => input.prompt === 'triage' ? { replyLabel: 'dotaz' } : { changes, summary: 'Beze změny' };
  await t.process();
  assert.equal(t.versions().length, 1);
  assert.equal(t.puts.length, 0);
  assert.equal(t.quote().email_body, 'Původní ruční e-mail');
});

test('selhání AI revize zachová uloženou odpověď i původní nabídku', async (ctx) => {
  const t = setup(ctx);
  t.env.ai = async (input) => { if (input.prompt === 'triage') return { replyLabel: 'doplneni' }; throw new Error('AI nedostupná'); };
  assert.equal(await t.process(), 'odpoved');
  assert.equal(t.raw.prepare('SELECT status FROM inbox_messages').get().status, 'odpoved');
  assert.equal(t.raw.prepare(`SELECT count(*) n FROM messages WHERE direction = 'in'`).get().n, 1);
  assert.equal(t.versions().length, 1);
  assert.equal(t.quote().length_m, 20);
});

test('retry stejné zprávy vytvoří jedinou revizi i událost, po odeslání nevrátí stav zpět', async (ctx) => {
  const t = setup(ctx);
  await t.process();
  await t.process();
  assert.equal(t.versions().length, 2);
  assert.equal(t.inputs.filter((i) => i.prompt === 'revize').length, 1);
  assert.equal(t.raw.prepare(`SELECT count(*) n FROM job_events WHERE type = 'quote_revision'`).get().n, 1);
  t.raw.prepare(`UPDATE quote_versions SET sent_at = ? WHERE version = 2`).run(now());
  t.raw.prepare(`UPDATE quotes SET status = 'odeslano'`).run();
  t.raw.prepare('UPDATE jobs SET next_step = NULL, next_step_at = NULL').run();
  await t.process();
  assert.equal(t.versions().length, 2);
  assert.equal(t.quote().status, 'odeslano');
  assert.equal(t.raw.prepare('SELECT next_step FROM jobs').get().next_step, null);
});

test('selhání PDF obnoví původní údaje, retry revizi dokončí', async (ctx) => {
  const t = setup(ctx);
  fake.render = async () => { throw new Error('Browser Rendering nedostupný'); };
  assert.equal(await t.process(), 'odpoved');
  assert.equal(t.quote().length_m, 20);
  assert.equal(t.quote().email_body, 'Původní ruční e-mail');
  assert.equal(t.raw.prepare('SELECT area_m2 FROM quote_items').get().area_m2, 9);
  assert.equal(t.versions().length, 1);
  fake.render = async () => new Uint8Array([37, 80, 68, 70]);
  await t.process();
  assert.equal(t.versions().length, 2);
});

for (const status of ['pripraveno', 'vygenerovano']) test(`stav ${status} připraví revizi`, async (ctx) => {
  const t = setup(ctx, { status });
  await t.process();
  assert.equal(t.versions().length, 2);
});
for (const opts of [{ status: 'prijato' }, { status: 'koncept' }, { status: 'odmitnuto' }, { pdf: false }]) test(`nesplněný spouštěč ${JSON.stringify(opts)} nevolá AI revize`, async (ctx) => {
  const t = setup(ctx, opts);
  await t.process();
  assert.equal(t.inputs.some((i) => i.prompt === 'revize'), false);
});

test('změna technologií: původní ruční cena zůstane, nová pochází z ceníku, odebraná zmizí', async (ctx) => {
  const t = setup(ctx);
  const originalAi = t.env.ai;
  t.env.ai = async (input) => input.prompt === 'revize' ? { changes: { technologies: ['retezova-pila', 'diamantove-lano'] }, summary: 'Klient chce také lano.' } : originalAi(input);
  await t.process();
  const items = t.raw.prepare('SELECT * FROM quote_items ORDER BY position').all();
  assert.equal(items.length, 2);
  assert.equal(items[0].price_per_m2, 4321);
  assert.equal(items[1].price_per_m2, calc.suggestedPricePerM2('diamantove-lano', pricing.DEFAULT_PRICING, 'jihocesky'));
  assert.equal(items[1].area_m2, 9);
  assert.equal(t.quote().mode, 'varianty');
  // Další zpráva se stejnými hlavičkami musí mít vlastní Message-ID.
  await revision.reviseQuoteFromReply({ ...t.env, ai: async (input) => input.prompt === 'revize' ? { changes: { technologies: ['diamantove-lano'] }, summary: 'Klient chce pouze lano.' } : originalAi(input) }, t.quoteId, 999, 'Pouze lano');
  assert.equal(t.raw.prepare('SELECT count(*) n FROM quote_items').get().n, 1);
  assert.equal(t.quote().mode, 'kombinace');
});

test('nová adresa přepočítá kraj a dopravu, rozměry a ruční cena zůstanou', async (ctx) => {
  const t = setup(ctx);
  const originalAi = t.env.ai;
  t.env.ai = async (input) => input.prompt === 'revize' ? { changes: { siteAddress: 'Nová 10, 100 00', city: 'Praha' }, summary: 'Realizace bude v Praze.' } : originalAi(input);
  await t.process();
  const q = t.quote();
  assert.equal(q.region, 'praha');
  assert.equal(q.distance_km, pricing.regionDistance(pricing.DEFAULT_PRICING, 'praha'));
  assert.equal(q.transport_calc, JSON.stringify(pricing.transportCalcFor(pricing.DEFAULT_PRICING, 'praha')));
  assert.equal(q.transport_price, calc.computeTotals(q, t.raw.prepare('SELECT * FROM quote_items').all()).transport);
  assert.equal(JSON.parse(q.field_sources).site_address, 'odpověď klienta');
  assert.equal(t.raw.prepare('SELECT price_per_m2 FROM quote_items').get().price_per_m2, 4321);
});

test('selhání návrhu e-mailu použije šablonu pro upravenou nabídku', async (ctx) => {
  const t = setup(ctx);
  const originalAi = t.env.ai;
  t.env.ai = async (input) => { if (input.prompt === 'email') throw new Error('AI email selhal'); return originalAi(input); };
  await t.process();
  assert.match(t.quote().email_body, /upravenou cenovou nabídku podle Vaší odpovědi/);
  assert.equal(t.quote().email_subject, 'Re: Sanace domu');
});


async function renderRevisionNotice(note, sentAt = null) {
  const page = load('src/app/sprava/nabidky/page.tsx', {
    'react/jsx-runtime': jsxRuntime,
    'next/link': { __esModule: true, default: ({ children, ...props }) => react.createElement('a', props, children) },
    '@/lib/quotesDb': {
      getPricing: async () => pricing.DEFAULT_PRICING,
      getQuoteBundle: async () => ({
        quote: { id: 1, number: '20261201-001', client_name: 'Anna', status: 'pripraveno', created_at: now(), missing: '[]' },
        items: [], files: [], messages: [], source: null,
        versions: [{ id: 1, version: 2, input_hash: '', pdf_key: 'new.pdf', note, sent_at: sentAt }],
      }),
    },
    '@/lib/db': { getDB: () => null }, '@/lib/quotes/calc': calc, '@/lib/quotes/model': model,
    './ui': { fmtDateTime: (date) => date, StatusBadge: () => null },
    './QuoteActions': { __esModule: true, default: () => null },
    './QuoteWizard': { __esModule: true, default: () => null },
    './actions': {},
    '../zakazky/Breadcrumb': { __esModule: true, default: () => null },
    '../zakazky/JobActions': { __esModule: true, default: () => null },
    '@/lib/quotes/timeline': { getJobSummary: async () => null },
  }, '\nexport { QuoteDetail };');
  return renderToStaticMarkup(await page.QuoteDetail({ id: 1, step: 3, status: {} }));
}

test('detail upozorní na neodeslanou revizi a bezpečně vypíše poznámku, odeslanou už nezdůrazňuje', async () => {
  const html = await renderRevisionNotice('Klient chce 30 m <script>');
  assert.match(html, /role="status"/);
  assert.match(html, /Verze 2 vznikla podle odpovědi klienta:/);
  assert.match(html, /Klient chce 30 m &lt;script&gt;/);
  assert.match(html, /Zkontrolujte ji a odešlete/);
  assert.doesNotMatch(await renderRevisionNotice('Klient chce 30 m', now()), /vznikla podle odpovědi klienta/);
  assert.doesNotMatch(await renderRevisionNotice(null), /vznikla podle odpovědi klienta/);
});

test('seznam verzí ukazuje poznámku i po odeslání', () => {
  const panel = load('src/app/sprava/nabidky/VersionsPanel.tsx', {
    'react/jsx-runtime': jsxRuntime, '@/lib/quotes/model': model, '@/components/Icons': { Icons: { FileText: () => null } },
    './ui': { fmtDateTime: (date) => date, fileUrl: (key) => key },
    './useToastAction': { useToastAction: () => [() => {}, false] },
  });
  const html = renderToStaticMarkup(react.createElement(panel.default, {
    quote: { id: 1, number: '20261201-001', email_version: null },
    versions: [{ id: 2, version: 2, pdf_key: 'new.pdf', note: 'Délka nově 30 metrů.', sent_at: now(), created_at: now() }],
    stale: false,
  }));
  assert.match(html, /Délka nově 30 metrů/);
});

test('retry dokončí další krok po selhání zápisu zakázky za uloženou verzí', async (ctx) => {
  const t = setup(ctx);
  t.failOnce.add('UPDATE jobs SET next_step =');
  assert.equal(await t.process(), 'odpoved');
  assert.equal(t.versions().length, 2);
  assert.equal(t.quote().status, 'pripraveno');
  await t.process();
  assert.equal(t.versions().length, 2);
  assert.equal(t.quote().status, 'pripraveno');
  assert.equal(t.quote().pdf_key, t.versions()[1].pdf_key);
  assert.match(t.quote().email_body, /Upravená nabídka/);
  assert.match(t.raw.prepare('SELECT next_step FROM jobs').get().next_step, /verze 2/);
});

test('migrace rozšíří starou tabulku a zabrání druhé verzi ze stejné zprávy', () => {
  const raw = new DatabaseSync(':memory:');
  try {
    raw.exec('CREATE TABLE quote_versions (quote_id INTEGER, version INTEGER)');
    raw.exec(readFileSync('db/migrations/2026-12-08-revize-nabidky.sql', 'utf8'));
    raw.exec("INSERT INTO quote_versions (quote_id, version, note, source_message_id) VALUES (1, 2, 'Změna délky', 5)");
    assert.throws(() => raw.exec('INSERT INTO quote_versions (quote_id, version, source_message_id) VALUES (1, 3, 5)'), /UNIQUE/);
  } finally { raw.close(); }
});


test('změna tloušťky přepočítá každou položku z její délky, materiál sám technologii nemění', async (ctx) => {
  const t = setup(ctx);
  t.raw.prepare(`INSERT INTO quote_items (quote_id, position, technology, length_m, thickness_cm, area_m2, price_per_m2) VALUES (?, 1, 'chemicka-injektaz', 10, 30, 3, 7654)`).run(t.quoteId);
  const originalAi = t.env.ai;
  t.env.ai = async (input) => input.prompt === 'revize' ? { changes: { thicknessCm: 60, material: 'kamen' }, summary: 'Zdivo je kamenné a má tloušťku 60 cm.' } : originalAi(input);
  await t.process();
  const items = t.raw.prepare('SELECT * FROM quote_items ORDER BY position').all();
  assert.deepEqual(items.map((item) => item.area_m2), [12, 6]);
  assert.deepEqual(items.map((item) => item.price_per_m2), [4321, 7654]);
  assert.deepEqual(items.map((item) => item.technology), ['retezova-pila', 'chemicka-injektaz']);
  assert.equal(t.quote().material, 'kamen');
  assert.equal(t.quote().mode, 'kombinace');
});

test('neúplné rozměry nesmí vytvořit revizi s původní plochou ani vynechat novou technologii', async (ctx) => {
  for (const changes of [{ lengthM: 30 }, { technologies: ['retezova-pila', 'diamantove-lano'] }]) {
    const t = setup(ctx);
    t.raw.prepare('UPDATE quotes SET length_m = NULL, thickness_cm = NULL').run();
    t.raw.prepare('UPDATE quote_items SET length_m = NULL, thickness_cm = NULL').run();
    const originalAi = t.env.ai;
    t.env.ai = async (input) => input.prompt === 'revize' ? { changes, summary: 'Změna položek' } : originalAi(input);
    assert.equal(await t.process(), 'odpoved');
    assert.equal(t.versions().length, 1);
    assert.equal(t.quote().length_m, null);
    assert.equal(t.raw.prepare('SELECT count(*) n FROM quote_items').get().n, 1);
    assert.equal(t.raw.prepare('SELECT area_m2 FROM quote_items').get().area_m2, 9);
  }
});


test('chyba D1 mezi vložením verze a uložením údajů neuloží ani jednu změnu, retry vytvoří verzi', async (ctx) => {
  const t = setup(ctx);
  t.failOnce.add('DELETE FROM quote_items');
  assert.equal(await t.process(), 'odpoved');
  assert.equal(t.quote().length_m, 20);
  assert.equal(t.quote().status, 'odeslano');
  assert.equal(t.quote().email_body, 'Původní ruční e-mail');
  assert.equal(t.versions().length, 1);
  await t.process();
  assert.equal(t.versions().length, 2);
  assert.equal(t.quote().length_m, 30);
  assert.equal(t.quote().status, 'pripraveno');
});

test('celková nová délka se nesmí násobit počtem úseků v kombinované nabídce', async (ctx) => {
  const t = setup(ctx);
  t.raw.prepare(`INSERT INTO quote_items (quote_id, position, technology, length_m, thickness_cm, area_m2, price_per_m2) VALUES (?, 1, 'retezova-pila', 10, 30, 3, 7654)`).run(t.quoteId);
  assert.equal(await t.process(), 'odpoved');
  assert.equal(t.quote().length_m, 20);
  assert.equal(t.versions().length, 1);
  assert.deepEqual(t.raw.prepare('SELECT length_m FROM quote_items ORDER BY position').all().map((i) => i.length_m), [20, 10]);
});


test('souběžná ruční úprava při renderování PDF se nepřepíše starým snímkem', async (ctx) => {
  const t = setup(ctx);
  fake.render = async () => {
    t.raw.prepare("UPDATE quotes SET updated_at = '2099-01-01T10:00:00Z', email_body = 'Nový ruční text'").run();
    t.raw.prepare('UPDATE quote_items SET price_per_m2 = 9999').run();
    return new Uint8Array([37, 80, 68, 70]);
  };
  assert.equal(await t.process(), 'odpoved');
  assert.equal(t.versions().length, 1);
  assert.equal(t.quote().length_m, 20);
  assert.equal(t.quote().email_body, 'Nový ruční text');
  assert.equal(t.raw.prepare('SELECT price_per_m2 FROM quote_items').get().price_per_m2, 9999);
});

test('neúspěšný a opakovaný pokus revize mají různé R2 klíče, aby nepřepsaly PDF souběžného generování', async (ctx) => {
  const t = setup(ctx);
  t.failOnce.add('DELETE FROM quote_items');
  await t.process();
  await t.process();
  assert.equal(t.puts.length, 2);
  assert.notEqual(t.puts[0], t.puts[1]);
  assert.notEqual(t.puts[0], 'nabidky/20261201-001-v2.pdf');
  assert.equal(t.versions()[1].pdf_key, t.puts[1]);
});

test('odeslání revize uklidí krok „poslat upravenou nabídku“, jiný krok nechá', async (ctx) => {
  const t = setup(ctx);
  await t.process();
  const step = () => t.raw.prepare('SELECT next_step FROM jobs WHERE id = ?').get(t.jobId).next_step;
  assert.equal(step(), revision.revisionStep(2));
  await revision.clearRevisionStep(t.env, t.jobId, 1);
  assert.equal(step(), revision.revisionStep(2));
  await revision.clearRevisionStep(t.env, t.jobId, 2);
  assert.equal(step(), null);
  t.raw.prepare(`UPDATE jobs SET next_step = 'Zavolat klientovi', next_step_at = ? WHERE id = ?`).run(now(), t.jobId);
  await revision.clearRevisionStep(t.env, t.jobId, 3);
  assert.equal(step(), 'Zavolat klientovi');
});
