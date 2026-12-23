import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function load(path, modules = {}) {
  const source = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const context = { exports: {}, require: (m) => modules[m], console: { warn() {} }, Error, Date, JSON, Number, Set, Map, Object, crypto };
  vm.runInNewContext(source, context);
  return context.exports;
}
const contact = load('src/lib/quotes/contact.ts');
const suggest = load('src/lib/quotes/contactSuggest.ts', { './contact': contact });
const pipeline = load('src/lib/quotes/pipeline.ts');
const undo = load('src/lib/quotes/undo.ts', { './pipeline': pipeline });
const merge = load('src/lib/quotes/merge.ts', { './contact': contact, './pipeline': pipeline, './undo': undo });
const validators = load('src/lib/validators.ts');

function setup() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(readFileSync('db/schema.sql', 'utf8'));
  const wrap = (query, values = []) => ({
    bind: (...v) => wrap(query, v),
    first: async () => raw.prepare(query).get(...values) ?? null,
    all: async () => ({ results: raw.prepare(query).all(...values) }),
    run: async () => {
      const result = raw.prepare(query).run(...values);
      return { meta: { last_row_id: Number(result.lastInsertRowid) } };
    },
  });
  const db = { prepare: wrap, batch: async (statements) => Promise.all(statements.map((s) => s.run())) };
  let authorized = true;
  let addCalls = 0;
  const data = load('src/lib/db.ts', { './cfEnv': { getCfEnv: () => ({ DB: db }) }, './quotes/contact': contact });
  const { createQuoteAction } = load('src/app/sprava/nabidky/actions.ts', {
    '@/auth': { safeAuth: async () => authorized ? { user: { email: 'admin@x.cz' } } : null, isAllowed: () => true },
    'next/cache': { revalidatePath() {} },
    'next/navigation': { redirect: (url) => { throw new Error(`REDIRECT:${url}`); } },
    '@/lib/db': { getDB: () => db, addCustomer: (...args) => { addCalls++; return data.addCustomer(...args); } },
    '@/lib/quotes/contact': contact,
    '@/lib/quotes/contactSuggest': suggest,
    '@/lib/quotes/merge': merge,
    '@/lib/validators': validators,
    '@/lib/quotesDb': { createQuote: async (input) => Number(raw.prepare(`INSERT INTO quotes (customer_id, client_name, client_email, client_phone, created_at, updated_at) VALUES (?, ?, ?, ?, 'now', 'now')`)
      .run(input.customerId, input.clientName, input.clientEmail, input.clientPhone).lastInsertRowid) },
  });
  const { markCustomersDistinctAction } = load('src/app/sprava/actions.ts', {
    '@/auth': { safeAuth: async () => authorized ? { user: { email: 'admin@x.cz' } } : null, isAllowed: () => true },
    'next/cache': { revalidatePath() {} },
    '@/lib/db': { getDB: () => db },
    '@/lib/quotes/merge': merge,
  });
  const customerId = Number(raw.prepare(`INSERT INTO customers (name, email, phone, project, created_at) VALUES ('Jan Novák', 'rodina@x.cz', '+420 777 123 456', 'Původní poznámka', '2026-01-01')`).run().lastInsertRowid);
  const form = (values = {}) => {
    const fd = new FormData();
    for (const [key, value] of Object.entries({ customer_id: String(customerId), client_name: 'Jan Novák', contact_mode: 'link', ...values })) fd.set(key, value);
    return fd;
  };
  return { raw, db, customerId, form, createQuoteAction, markCustomersDistinctAction, data, addCalls: () => addCalls, deny: () => { authorized = false; } };
}

async function created(action, form) {
  await assert.rejects(() => action(null, form), /REDIRECT:\/sprava\/nabidky\?id=/);
}

test('propojená nabídka má vlastní údaje, kontakt ani jeho poznámka se nemění', async () => {
  const ctx = setup();
  const before = ctx.raw.prepare('SELECT * FROM customers').get();
  await created(ctx.createQuoteAction, ctx.form({ client_email: 'jiny@x.cz', client_phone: '123456789', add_to_crm: 'on' }));
  const quote = ctx.raw.prepare('SELECT * FROM quotes').get();
  assert.equal(quote.customer_id, ctx.customerId);
  assert.equal(quote.client_email, 'jiny@x.cz');
  assert.equal(quote.client_phone, '123456789');
  assert.equal(ctx.addCalls(), 0);
  assert.deepEqual(ctx.raw.prepare('SELECT * FROM customers').get(), before);
});

test('prázdná pole propojené nabídky se doplní z kontaktu', async () => {
  const ctx = setup();
  await created(ctx.createQuoteAction, ctx.form({ client_name: '', client_email: '  ', client_phone: '' }));
  const quote = ctx.raw.prepare('SELECT * FROM quotes').get();
  assert.equal(quote.client_name, 'Jan Novák');
  assert.equal(quote.client_email, 'rodina@x.cz');
  assert.equal(quote.client_phone, '+420 777 123 456');
});

test('ponechané jiné jméno vytvoří samostatný kontakt se sdílenými údaji a výjimkou', async () => {
  const ctx = setup();
  await created(ctx.createQuoteAction, ctx.form({ contact_mode: 'separate', client_name: 'Eva Nováková', client_email: 'rodina@x.cz', client_phone: '777123456' }));
  const customers = ctx.raw.prepare('SELECT * FROM customers ORDER BY id').all();
  assert.equal(customers.length, 2);
  assert.equal(customers[0].name, 'Jan Novák');
  assert.equal(customers[0].project, 'Původní poznámka');
  assert.equal(customers[1].name, 'Eva Nováková');
  assert.equal(customers[1].email, 'rodina@x.cz');
  assert.equal(customers[1].phone, '777123456');
  assert.equal(ctx.raw.prepare('SELECT customer_id FROM quotes').get().customer_id, customers[1].id);
  assert.equal(ctx.raw.prepare('SELECT count(*) n FROM contact_identities').get().n, 0);
  const pair = ctx.raw.prepare('SELECT * FROM customer_distinct_pairs').get();
  assert.equal(pair.a_id, ctx.customerId);
  assert.equal(pair.b_id, customers[1].id);
  assert.equal(pair.created_by, 'admin@x.cz');
  assert.equal((await merge.findDuplicateGroups(ctx.db)).length, 0);
});

test('bez propojení se zachová add_to_crm a hledání kontaktu', async () => {
  for (const add of [false, true]) {
    const ctx = setup();
    await created(ctx.createQuoteAction, ctx.form({ customer_id: '', client_name: 'Jan', client_email: 'rodina@x.cz', ...(add ? { add_to_crm: 'on' } : {}) }));
    assert.equal(ctx.raw.prepare('SELECT customer_id FROM quotes').get().customer_id, ctx.customerId);
    assert.equal(ctx.raw.prepare('SELECT count(*) n FROM customers').get().n, 1);
    assert.equal(ctx.addCalls(), add ? 1 : 0);
  }
});

test('server odmítne neplatný e-mail i při propojení a neexistující nebo sloučený kontakt', async () => {
  const ctx = setup();
  for (const fields of [{ client_email: 'neplatny' }, { customer_id: '999' }, { customer_id: '-1' }, { customer_id: '1.5' }, { contact_mode: 'invalid' }, { contact_mode: 'separate' }]) {
    assert.equal((await ctx.createQuoteAction(null, ctx.form(fields))).ok, false);
  }
  ctx.raw.prepare('UPDATE customers SET merged_into_id = id').run();
  assert.equal((await ctx.createQuoteAction(null, ctx.form())).ok, false);
  assert.equal(ctx.raw.prepare('SELECT count(*) n FROM quotes').get().n, 0);
  assert.equal(ctx.addCalls(), 0);
});

test('nový klient vyžaduje jméno a režim separate vyžaduje původní kontakt', async () => {
  const ctx = setup();
  assert.equal((await ctx.createQuoteAction(null, ctx.form({ customer_id: '', client_name: '' }))).ok, false);
  assert.equal((await ctx.createQuoteAction(null, ctx.form({ customer_id: '', client_name: 'Eva', contact_mode: 'separate' }))).ok, false);
});

test('bez tabulky výjimek nevznikne osiřelý samostatný kontakt', async () => {
  const ctx = setup();
  ctx.raw.exec('DROP TABLE customer_distinct_pairs');
  const result = await ctx.createQuoteAction(null, ctx.form({ client_name: 'Eva', contact_mode: 'separate' }));
  assert.equal(result.ok, false);
  assert.equal(ctx.raw.prepare('SELECT count(*) n FROM customers').get().n, 1);
  assert.equal(ctx.addCalls(), 0);
});

test('akce bez administrátora nic nezapíše', async () => {
  const ctx = setup();
  ctx.deny();
  assert.equal((await ctx.createQuoteAction(null, ctx.form({ client_name: 'Eva', contact_mode: 'separate' }))).ok, false);
  assert.equal(ctx.raw.prepare('SELECT count(*) n FROM quotes').get().n, 0);
  assert.equal(ctx.addCalls(), 0);
});


test('nový klient mimo evidenci může mít prázdný e-mail a telefon', async () => {
  const ctx = setup();
  await created(ctx.createQuoteAction, ctx.form({ customer_id: '', client_name: 'Nový klient' }));
  const quote = ctx.raw.prepare('SELECT * FROM quotes').get();
  assert.equal(quote.customer_id, null);
  assert.equal(quote.client_email, null);
  assert.equal(quote.client_phone, null);
  assert.equal(ctx.addCalls(), 0);
});

test('akce Nejsou duplicita zapíše všechny páry členů skupiny', async () => {
  const ctx = setup();
  const ids = [ctx.customerId];
  for (const name of ['Eva', 'Marie']) ids.push(Number(ctx.raw.prepare("INSERT INTO customers (name, email, created_at) VALUES (?, 'rodina@x.cz', 'now')").run(name).lastInsertRowid));
  const fd = new FormData();
  ids.forEach((id) => fd.append('customer_id', String(id)));
  assert.equal((await ctx.markCustomersDistinctAction(null, fd)).ok, true);
  assert.equal(ctx.raw.prepare('SELECT count(*) n FROM customer_distinct_pairs').get().n, 3);
  assert.equal((await merge.findDuplicateGroups(ctx.db)).length, 0);
});

test('akce Nejsou duplicita vyžaduje administrátora', async () => {
  const ctx = setup();
  const id = Number(ctx.raw.prepare("INSERT INTO customers (name, created_at) VALUES ('Eva', 'now')").run().lastInsertRowid);
  const fd = new FormData();
  [ctx.customerId, id].forEach((value) => fd.append('customer_id', String(value)));
  ctx.deny();
  assert.equal((await ctx.markCustomersDistinctAction(null, fd)).ok, false);
  assert.equal(ctx.raw.prepare('SELECT count(*) n FROM customer_distinct_pairs').get().n, 0);
});
