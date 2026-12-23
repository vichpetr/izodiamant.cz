import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function load(path, modules = {}) {
  const source = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const context = { exports: {}, require: (m) => modules[m], console: { warn() {}, error() {} }, Date, JSON, Number, Set, Map, Object, Error, String, Math, Array, Promise, Uint8Array, ArrayBuffer, TextEncoder, crypto, URL, Response };
  vm.runInNewContext(source, context);
  return context.exports;
}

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
const ai = load('quotes-worker/src/ai.ts');
const dbModule = load('quotes-worker/src/db.ts', { './env': envModule });
const tracing = { currentTrace: () => null, setTraceSession() {}, withTrace: (_e, _o, f) => f(), flushLangfuse: async () => {} };
const lib = '../../src/lib/quotes/';
const inbox = load('quotes-worker/src/inbox.ts', {
  'postal-mime': { __esModule: true, default: { parse: async (parsed) => parsed } },
  [`${lib}contact`]: contact,
  [`${lib}jobs`]: jobs,
  [`${lib}pipeline`]: pipeline,
  [`${lib}matching`]: matching,
  [`${lib}replies`]: replies,
  [`${lib}model`]: model,
  [`${lib}pricing`]: pricing,
  [`${lib}calc`]: calc,
  [`${lib}inputs`]: inputs,
  './ai': { ...ai, runJson: (env, opts) => env.triage(opts) },
  './langfuse': tracing,
  './prompts': { getSystemPrompt: async () => 'triage system' },
  './attachments': { queueAttachment: async (env, fileId, hint, force) => {
    env.queued.push({ fileId, hint, force });
    await env.JOBS.send({ type: 'attachment', fileId, hint, force });
  } },
  './db': dbModule,
  './env': envModule,
  './mailbox': { WEB_FORM_HEADER: 'X-Izodiamant-Web-Form' },
  './util': { htmlToText: (html) => html },
});
const worker = load('quotes-worker/src/index.ts', {
  './inbox': inbox, './langfuse': tracing, './env': envModule,
  './generate': { UserError: class UserError extends Error {} },
}).default;

const now = () => new Date().toISOString();
const ins = (raw, sql, ...v) => Number(raw.prepare(sql).run(...v).lastInsertRowid);

function setup(t, stage = 'poptavka') {
  const raw = new DatabaseSync(':memory:');
  t.after(() => raw.close());
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(readFileSync('db/schema.sql', 'utf8'));
  const db = { prepare(sql) {
    const stmt = raw.prepare(sql);
    return { bind: (...v) => ({
      first: async () => stmt.get(...v) ?? null,
      all: async () => ({ results: stmt.all(...v) }),
      run: async () => {
        const result = stmt.run(...v);
        return { meta: { last_row_id: Number(result.lastInsertRowid), changes: result.changes } };
      },
    }) };
  } };
  const customerId = ins(raw, `INSERT INTO customers (name, email, phone, created_at) VALUES ('Anna', 'anna@x.cz', '+420111222333', ?)`, now());
  const jobId = ins(raw, `INSERT INTO jobs (customer_id, title, site_address, city, stage, source, created_at, updated_at) VALUES (?, 'Sanace sklepa', 'Hlavní 1', 'Tábor', ?, 'kontakt', ?, ?)`, customerId, stage, now(), now());
  const queued = [], sent = [], inputs = [];
  const extracted = { category: 'poptavka', summary: 'Podříznutí sklepa', name: 'AI jméno', email: 'ai@x.cz', phone: '999999999', material: 'cihla', thicknessCm: 45, lengthM: 20, technologies: ['retezova-pila'] };
  const env = { DB: db, queued, JOBS: { send: async (job) => void sent.push({ ...job }) },
    MAILBOX_USER: 'info@izodiamant.cz', BUCKET: { put: async () => {} },
    triage: async (opts) => { inputs.push(opts); return extracted; },
  };
  const request = (id = jobId) => worker.fetch(new Request(`https://quotes.internal/jobs/${id}/quote`, { method: 'POST', headers: { 'X-Admin-Email': 'admin@x.cz' } }), env, { waitUntil() {} });
  return { raw, db, env, jobId, customerId, queued, sent, inputs, extracted, request };
}

function message(t, { jobId = t.jobId, direction = 'in', text = 'Poptávka z kontaktního formuláře', at = '2026-12-01T10:00:00Z' } = {}) {
  return ins(t.raw, `INSERT INTO messages (job_id, direction, kind, from_name, from_email, subject, body_text, created_at) VALUES (?, ?, 'poptavka', 'Odesílatel', 'odesilatel@x.cz', 'Sanace', ?, ?)`, jobId, direction, text, at);
}

function attachment(t, messageId, idx) {
  return ins(t.raw, `INSERT INTO mail_attachments (mail_key, idx, r2_key, filename, content_type, size, message_id, created_at) VALUES (?, ?, ?, ?, 'application/pdf', 123, ?, ?)`, `mail:${messageId}`, idx, `prilohy/${messageId}-${idx}.pdf`, `plan-${idx}.pdf`, messageId, now());
}

test('nabídka patří vybrané zakázce, údaje zákazníka mají přednost a příchozí zprávy jdou do AI chronologicky', async (ctx) => {
  const t = setup(ctx, 'podklady');
  const otherJob = ins(t.raw, `INSERT INTO jobs (customer_id, title, stage, created_at, updated_at) VALUES (?, 'Novější zakázka', 'poptavka', ?, ?)`, t.customerId, now(), now());
  message(t, { text: 'Pozdější e-mail: délka 20 metrů', at: '2026-12-02T10:00:00Z' });
  message(t, { text: 'První poptávka z kalkulačky: tloušťka 45 cm' });
  message(t, { direction: 'out', text: 'Naše odpověď' });
  message(t, { jobId: otherJob, text: 'Cizí objekt' });
  const response = await t.request();
  assert.equal(response.status, 200);
  const { quoteId } = await response.json();
  const quote = t.raw.prepare('SELECT * FROM quotes WHERE id = ?').get(quoteId);
  assert.equal(quote.job_id, t.jobId);
  assert.equal(quote.customer_id, t.customerId);
  assert.equal(quote.client_name, 'Anna');
  assert.equal(quote.client_email, 'anna@x.cz');
  assert.equal(quote.client_phone, '+420111222333');
  assert.equal(quote.created_by, 'admin@x.cz');
  assert.equal(quote.source, 'zakazka');
  assert.equal(quote.status, 'ceka_na_udaje');
  assert.equal(quote.site_address, 'Hlavní 1');
  assert.equal(quote.city, 'Tábor');
  assert.equal(quote.region, 'jihocesky');
  const items = t.raw.prepare('SELECT * FROM quote_items WHERE quote_id = ?').all(quoteId);
  assert.equal(items.length, 1);
  assert.equal(items[0].area_m2, 9);
  assert.equal(items[0].price_per_m2, calc.suggestedPricePerM2('retezova-pila', await pricing.loadPricing(t.db), 'jihocesky'));
  assert.equal(quote.transport_price, calc.computeTotals(quote, items).transport);
  assert.ok(JSON.parse(quote.transport_calc));
  assert.ok(JSON.parse(quote.conditions).length);
  assert.deepEqual(JSON.parse(quote.missing), [...calc.missingInputs(quote, items)]);
  const sources = JSON.parse(quote.field_sources);
  assert.equal(sources.items, 'konverzace');
  assert.equal(sources.length_m, 'konverzace');
  assert.equal(sources.client_name, undefined);
  assert.equal(sources.client_email, undefined);
  assert.equal(sources.client_phone, undefined);
  const input = t.inputs[0];
  assert.equal(input.task, 'triage');
  assert.equal(input.prompt, 'triage');
  assert.equal(input.system, 'triage system');
  assert.ok(input.user.indexOf('První poptávka') < input.user.indexOf('Pozdější e-mail'));
  assert.doesNotMatch(input.user, /Naše odpověď|Cizí objekt/);
  assert.equal(t.raw.prepare('SELECT stage FROM jobs WHERE id = ?').get(t.jobId).stage, 'nabidka');
  assert.equal(t.raw.prepare('SELECT stage FROM jobs WHERE id = ?').get(otherJob).stage, 'poptavka');
  const event = t.raw.prepare('SELECT * FROM job_events WHERE job_id = ?').get(t.jobId);
  assert.deepEqual(JSON.parse(event.payload), { from: 'podklady', to: 'nabidka', quoteId });
  assert.equal(event.actor, 'admin@x.cz');
  assert.deepEqual(t.sent, [{ type: 'autogen', quoteId }]);
});

test('AI doplní jen prázdná kontaktní pole, zákazníka nepřepisuje ani nezakládá nového', async (ctx) => {
  const t = setup(ctx);
  t.raw.prepare(`UPDATE customers SET name = '', email = NULL, phone = '' WHERE id = ?`).run(t.customerId);
  message(t);
  const { quoteId } = await (await t.request()).json();
  const quote = t.raw.prepare('SELECT * FROM quotes WHERE id = ?').get(quoteId);
  assert.equal(quote.client_name, 'AI jméno');
  assert.equal(quote.client_email, 'ai@x.cz');
  assert.equal(quote.client_phone, '999999999');
  assert.equal(quote.customer_id, t.customerId);
  assert.equal(JSON.parse(quote.field_sources).client_email, 'konverzace');
  assert.equal(t.raw.prepare('SELECT count(*) n FROM customers').get().n, 1);
  assert.equal(t.raw.prepare('SELECT email FROM customers').get().email, null);
});

test('přílohy zpráv zakázky se převezmou a pendingMailFiles bez mailKey je všechny pošle ke zpracování', async (ctx) => {
  const t = setup(ctx);
  const first = message(t), second = message(t, { text: 'Další plán', at: '2026-12-02' });
  attachment(t, first, 0);
  attachment(t, second, 1);
  const unrelated = message(t, { jobId: null });
  attachment(t, unrelated, 2);
  const { quoteId } = await (await t.request()).json();
  const files = t.raw.prepare('SELECT * FROM quote_files ORDER BY id').all();
  assert.equal(files.length, 2);
  assert.deepEqual(files.map((file) => file.message_id), [first, second]);
  assert.ok(files.every((file) => file.quote_id === quoteId && file.job_id === t.jobId));
  assert.deepEqual([...(await replies.pendingMailFiles(t.db, quoteId))], files.map((file) => file.id));
  assert.deepEqual(t.queued, files.map((file) => ({ fileId: file.id, hint: null, force: false })));
  assert.deepEqual(t.sent.map((job) => job.type), ['attachment', 'attachment']);
  assert.equal(t.raw.prepare('SELECT file_id FROM mail_attachments WHERE message_id = ?').get(unrelated).file_id, null);
  assert.match(t.inputs[0].user, /plan-0.pdf, plan-1.pdf/);
  const again = await (await t.request()).json();
  assert.equal(again.quoteId, quoteId);
  assert.equal(t.queued.length, 2);
});

test('bez zpráv vznikne nabídka z názvu a adresy zakázky, bez příloh autogen', async (ctx) => {
  const t = setup(ctx);
  t.env.triage = async (input) => { t.inputs.push(input); return {}; };
  const { quoteId } = await (await t.request()).json();
  const quote = t.raw.prepare('SELECT * FROM quotes WHERE id = ?').get(quoteId);
  assert.match(t.inputs[0].user, /Sanace sklepa/);
  assert.match(t.inputs[0].user, /Hlavní 1, Tábor/);
  assert.equal(quote.site_name, 'Sanace sklepa');
  assert.equal(quote.job_id, t.jobId);
  assert.ok(JSON.parse(quote.missing).includes('rozměry zdiva'));
  assert.equal(t.raw.prepare('SELECT count(*) n FROM quote_items').get().n, 0);
  assert.deepEqual(t.sent, [{ type: 'autogen', quoteId }]);
});

test('dvojklik vrátí stejnou nabídku; starší nabídka ani jiný zdroj nové nabídce nebrání', async (ctx) => {
  const t = setup(ctx);
  ins(t.raw, `INSERT INTO quotes (job_id, client_name, source, created_at, updated_at) VALUES (?, 'Anna', 'manual', ?, ?)`, t.jobId, now(), now());
  ins(t.raw, `INSERT INTO quotes (job_id, client_name, source, created_at, updated_at) VALUES (?, 'Anna', 'zakazka', ?, ?)`, t.jobId, new Date(Date.now() - 121_000).toISOString(), now());
  const first = await (await t.request()).json();
  const second = await (await t.request()).json();
  assert.equal(first.quoteId, second.quoteId);
  assert.equal(t.inputs.length, 1);
  assert.equal(t.sent.length, 1);
  assert.equal(t.raw.prepare('SELECT count(*) n FROM quotes').get().n, 3);
});

test('souběžné požadavky nevytvoří dvě nabídky ani duplicitní položky a autogen', async (ctx) => {
  const t = setup(ctx);
  const results = await Promise.all([t.request(), t.request()]);
  const data = await Promise.all(results.map((response) => response.json()));
  assert.ok(data[0].quoteId);
  assert.equal(data[0].quoteId, data[1].quoteId);
  assert.equal(t.raw.prepare('SELECT count(*) n FROM quotes').get().n, 1);
  assert.equal(t.raw.prepare('SELECT count(*) n FROM quote_items').get().n, 1);
  assert.equal(t.sent.length, 1);
});

test('nabídka nemění pokročilejší stav zakázky', async (ctx) => {
  const t = setup(ctx, 'odeslano');
  assert.equal((await t.request()).status, 200);
  assert.equal(t.raw.prepare('SELECT stage FROM jobs WHERE id = ?').get(t.jobId).stage, 'odeslano');
  assert.equal(t.raw.prepare('SELECT count(*) n FROM job_events').get().n, 0);
});

test('zakázka bez zákazníka zůstane bez nového zákazníka', async (ctx) => {
  const t = setup(ctx);
  t.raw.prepare('UPDATE jobs SET customer_id = NULL WHERE id = ?').run(t.jobId);
  const { quoteId } = await (await t.request()).json();
  assert.equal(t.raw.prepare('SELECT customer_id FROM quotes WHERE id = ?').get(quoteId).customer_id, null);
  assert.equal(t.raw.prepare('SELECT count(*) n FROM customers').get().n, 1);
});

test('neexistující zakázka vrací 404, neplatné ID 400, nic nevytváří ani nevolá AI', async (ctx) => {
  const t = setup(ctx);
  const missing = await t.request(999);
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: 'Zakázka neexistuje.' });
  for (const id of ['0', '-1', 'abc', '1e1', '9007199254740992']) assert.equal((await t.request(id)).status, 400);
  assert.equal(t.inputs.length, 0);
  assert.equal(t.sent.length, 0);
  assert.equal(t.raw.prepare('SELECT count(*) n FROM quotes').get().n, 0);
});

test('e-mailová cesta dál zakládá nabídku se zákazníkem a e-mailovým původem údajů', async (ctx) => {
  const t = setup(ctx);
  const inboxId = ins(t.raw, `INSERT INTO inbox_messages (mailbox, message_id, status, processed_at) VALUES ('info@izodiamant.cz', '<new@x.cz>', 'chyba', ?)`, now());
  const result = await inbox.handleEmail(t.env, { from: { name: 'Boris', address: 'boris@x.cz' }, subject: 'Sanace nového domu', text: 'Podříznutí 20 metrů, tloušťka 45 cm', headers: [], messageId: '<new@x.cz>', attachments: [], date: now() }, inboxId);
  assert.equal(result, 'nabidka');
  const quote = t.raw.prepare('SELECT * FROM quotes').get();
  assert.equal(quote.source, 'email');
  assert.equal(quote.client_email, 'boris@x.cz');
  assert.equal(quote.client_name, 'AI jméno');
  assert.equal(quote.created_by, 'system');
  assert.equal(quote.inbox_message_id, inboxId);
  assert.equal(quote.email_subject, 'Re: Sanace nového domu');
  assert.equal(quote.note, 'Z e-mailu: Podříznutí sklepa');
  assert.equal(JSON.parse(quote.field_sources).client_name, 'e-mail');
  assert.equal(JSON.parse(quote.field_sources).client_phone, 'e-mail');
  assert.equal(JSON.parse(quote.field_sources).items, 'e-mail');
  assert.equal(t.raw.prepare('SELECT count(*) n FROM quote_items').get().n, 1);
  assert.ok(quote.job_id);
  assert.equal(t.raw.prepare('SELECT email FROM customers WHERE id = ?').get(quote.customer_id).email, 'boris@x.cz');
});

test('server action vyžaduje administrátora a při chybě nevolá worker', async () => {
  const actions = load('src/app/sprava/zakazky/actions.ts', {
    './auth': { requireAdmin: async () => { throw new Error('Nemáte oprávnění.'); } },
    '@/lib/quotesWorker': { callQuotesWorker: async () => assert.fail('Bez administrátora se worker nesmí volat') },
  });
  const result = await actions.createQuoteFromConversation(null, new FormData());
  assert.equal(result.ok, false);
  assert.match(result.message, /Nemáte oprávnění/);
});

test('server action předá autora workeru a úspěch přesměruje na první krok nabídky', async () => {
  const calls = [], refreshed = [];
  const redirected = new Error('redirect');
  const actions = load('src/app/sprava/zakazky/actions.ts', {
    './auth': { requireAdmin: async () => 'admin@x.cz' },
    '@/lib/quotesWorker': { callQuotesWorker: async (path, opts) => { calls.push({ path, ...opts }); return { quoteId: 42 }; } },
    'next/cache': { revalidatePath: (...args) => refreshed.push(args) },
    'next/navigation': { redirect: (url) => { assert.equal(url, '/sprava/nabidky?id=42&krok=1'); throw redirected; } },
  });
  const form = new FormData();
  form.set('job_id', '17');
  await assert.rejects(actions.createQuoteFromConversation(null, form), (err) => err === redirected);
  assert.deepEqual(calls, [{ path: '/jobs/17/quote', method: 'POST', admin: 'admin@x.cz' }]);
  assert.deepEqual(refreshed, [['/sprava/zakazky/17'], ['/sprava', 'layout']]);
});

test('server action vrátí českou chybu workeru a nepřesměruje', async () => {
  const actions = load('src/app/sprava/zakazky/actions.ts', {
    './auth': { requireAdmin: async () => 'admin@x.cz' },
    '@/lib/quotesWorker': { callQuotesWorker: async () => { throw new Error('Zakázka neexistuje.'); } },
    'next/navigation': { redirect: () => assert.fail('Po chybě se nesmí přesměrovat') },
  });
  const form = new FormData();
  form.set('job_id', '17');
  const result = await actions.createQuoteFromConversation(null, form);
  assert.equal(result.ok, false);
  assert.match(result.message, /Nabídku se nepodařilo vytvořit: Zakázka neexistuje/);
});

test('kraj z AI doplní obec, kterou adresa neprozradí; PSČ v adrese má přednost a bez obce se AI kraj nebere', async (ctx) => {
  const send = (t, id) => {
    const inboxId = ins(t.raw, `INSERT INTO inbox_messages (mailbox, message_id, status, processed_at) VALUES ('info@izodiamant.cz', ?, 'chyba', ?)`, id, now());
    return inbox.handleEmail(t.env, { from: { name: 'Jan', address: `${id}@x.cz` }, subject: 'Poptávka', text: 'Podříznutí 32 m, 45 cm', headers: [], messageId: id, attachments: [], date: now() }, inboxId);
  };
  const latest = (t) => t.raw.prepare('SELECT * FROM quotes ORDER BY id DESC').get();

  const t = setup(ctx);
  Object.assign(t.extracted, { siteAddress: 'Zahradní 112', city: 'Borovnice u Potštejna', region: 'kralovehradecky' });
  await send(t, '<vesnice@x.cz>');
  let quote = latest(t);
  assert.equal(quote.region, 'kralovehradecky');
  assert.equal(quote.distance_km, 70);
  assert.ok(!JSON.parse(quote.missing).includes('vzdálenost pro dopravu (km)'));
  assert.equal(JSON.parse(quote.field_sources).region, 'e-mail');

  Object.assign(t.extracted, { siteAddress: 'Zahradní 112, 572 01', region: 'kralovehradecky' });
  await send(t, '<psc@x.cz>');
  quote = latest(t);
  assert.equal(quote.region, 'pardubicky');
  assert.equal(JSON.parse(quote.field_sources).region, undefined);

  Object.assign(t.extracted, { siteAddress: null, city: null, region: 'praha' });
  await send(t, '<bez-obce@x.cz>');
  assert.equal(latest(t).region, null);
});

test('uložení nabídky drží štítek AI u nezměněného kraje a ruční změna ho ruší', async (ctx) => {
  const t = setup(ctx);
  const db = { prepare: t.db.prepare, batch: async (stmts) => { for (const s of stmts) await s.run(); } };
  const quotesDb = load('src/lib/quotesDb.ts', {
    './db': { getDB: () => db }, './quotes/calc': calc, './quotes/pricing': pricing, './quotes/jobs': jobs, './quotes/model': model,
  });
  Object.assign(t.extracted, { siteAddress: 'Zahradní 112', city: 'Borovnice u Potštejna', region: 'kralovehradecky' });
  const inboxId = ins(t.raw, `INSERT INTO inbox_messages (mailbox, message_id, status, processed_at) VALUES ('info@izodiamant.cz', '<kraj@x.cz>', 'chyba', ?)`, now());
  await inbox.handleEmail(t.env, { from: { name: 'Jan', address: 'jan@x.cz' }, subject: 'Poptávka', text: '32 m, 45 cm', headers: [], messageId: '<kraj@x.cz>', attachments: [], date: now() }, inboxId);
  const quote = t.raw.prepare('SELECT * FROM quotes').get();
  const items = t.raw.prepare('SELECT * FROM quote_items WHERE quote_id = ?').all(quote.id);
  const fields = (region) => ({
    client_name: quote.client_name, client_email: quote.client_email, client_phone: quote.client_phone, site_name: quote.site_name,
    site_address: quote.site_address, city: quote.city, material: quote.material, thickness_cm: quote.thickness_cm, length_m: quote.length_m,
    mode: quote.mode, transport_price: quote.transport_price, region, distance_km: quote.distance_km, transport_calc: quote.transport_calc,
    intro: quote.intro, conditions: quote.conditions, note: quote.note,
  });

  let result = await quotesDb.saveQuote(quote.id, fields('kralovehradecky'), items);
  assert.equal(result.aiFields.kept.region, 'e-mail');
  assert.equal(result.aiFields.corrected.region, undefined);
  assert.equal(JSON.parse(t.raw.prepare('SELECT field_sources FROM quotes').get().field_sources).region, 'e-mail');

  result = await quotesDb.saveQuote(quote.id, fields('pardubicky'), items);
  assert.equal(result.aiFields.corrected.region, 'e-mail');
  assert.equal(JSON.parse(t.raw.prepare('SELECT field_sources FROM quotes').get().field_sources).region, undefined);
});
