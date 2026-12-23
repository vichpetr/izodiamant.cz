// Duplicity a sloučení kontaktů (src/lib/quotes/merge.ts) nad db/schema.sql v SQLite (node:sqlite).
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
  const context = { exports: {}, require: (m) => modules[m], Date, JSON, Number, Set, Map, Object, Error, crypto };
  vm.runInNewContext(source, context);
  return context.exports;
}

const contact = load('src/lib/quotes/contact.ts');
const pipeline = load('src/lib/quotes/pipeline.ts');
const undo = load('src/lib/quotes/undo.ts', { './pipeline': pipeline });
const { findDuplicateGroups, mergeCustomers } = load('src/lib/quotes/merge.ts', { './contact': contact, './pipeline': pipeline, './undo': undo });

function freshDb() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(readFileSync('db/schema.sql', 'utf8'));
  const wrap = (q, v = []) => {
    const stmt = raw.prepare(q);
    const s = {
      bind: (...nv) => wrap(q, nv),
      first: async () => stmt.get(...v) ?? null,
      all: async () => ({ results: stmt.all(...v) }),
      run: async () => stmt.run(...v),
      exec: () => stmt.run(...v),
    };
    return s;
  };
  const db = {
    prepare: (q) => wrap(q),
    async batch(stmts) {
      raw.exec('BEGIN');
      try {
        const out = stmts.map((s) => s.exec());
        raw.exec('COMMIT');
        return out;
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return { raw, db };
}

const ins = (raw, sql, ...v) => Number(raw.prepare(sql).run(...v).lastInsertRowid);

function seed(raw) {
  const a = ins(raw, `INSERT INTO customers (name, email, phone, project, source, created_at) VALUES ('Jan Novák', 'jan@seznam.cz', NULL, 'Sklep', 'kontakt', '2026-10-01')`);
  const b = ins(raw, `INSERT INTO customers (name, email, phone, project, source, realized_at, created_at) VALUES ('Jan Novák ml.', 'JAN@seznam.cz ', '+420 777 123 456', 'Garáž', 'manual', '2026-11-01', '2026-10-05')`);
  const c = ins(raw, `INSERT INTO customers (name, email, phone, source, created_at) VALUES ('Eva Malá', 'eva@x.cz', '777 123 456', 'kontakt', '2026-10-07')`);
  const d = ins(raw, `INSERT INTO customers (name, email, source, created_at) VALUES ('Petr Firma', 'petr@stavby.cz', 'kontakt', '2026-10-08')`);
  const e = ins(raw, `INSERT INTO customers (name, email, source, created_at) VALUES ('Karel Firma', 'karel@stavby.cz', 'kontakt', '2026-10-09')`);
  ins(raw, `INSERT INTO customers (name, email, source, created_at) VALUES ('Sám', 'sam@gmail.com', 'kontakt', '2026-10-10')`);
  ins(raw, `INSERT INTO customers (name, email, source, created_at) VALUES ('Jiný', 'jiny@gmail.com', 'kontakt', '2026-10-11')`);
  const q = ins(raw, `INSERT INTO quotes (customer_id, client_name, created_at, updated_at) VALUES (?, 'Jan', 'x', 'x')`, b);
  const job = ins(raw, `INSERT INTO jobs (customer_id, stage, source, created_at, updated_at) VALUES (?, 'nabidka', 'email', 'x', 'x')`, b);
  ins(raw, `INSERT INTO email_log (customer_id, to_email, subject, status, sent_by, sent_at) VALUES (?, 'jan@seznam.cz', 'Díky', 'sent', 'a', 'x')`, b);
  return { a, b, c, d, e, q, job };
}

test('skupiny: e-mail a telefon řetězí, firemní doména zvlášť, freemail ne', async () => {
  const { raw, db } = freshDb();
  const ids = seed(raw);
  const groups = await findDuplicateGroups(db);
  assert.equal(groups.length, 2);
  const people = groups.find((g) => g.reasons.includes('email'));
  assert.deepEqual(Array.from(people.members, (m) => m.id).sort(), [ids.a, ids.b, ids.c].sort());
  assert.deepEqual([...people.reasons], ['email', 'telefon']);
  assert.equal(people.primaryId, ids.b, 'hlavní je ten s nabídkou');
  const firm = groups.find((g) => g.reasons.includes('domena'));
  assert.deepEqual(Array.from(firm.members, (m) => m.id), [ids.d, ids.e]);
});

test('sloučení přepojí nabídky, zakázky, e-maily, doplní údaje a nic nesmaže', async () => {
  const { raw, db } = freshDb();
  const ids = seed(raw);
  await mergeCustomers(db, ids.a, ids.b, 'admin');

  const keep = raw.prepare('SELECT * FROM customers WHERE id = ?').get(ids.a);
  assert.equal(keep.phone, '+420 777 123 456');
  assert.equal(keep.realized_at, '2026-11-01');
  assert.match(keep.project, /^Sklep\n\n— Sloučeno z kontaktu „Jan Novák ml\.“:\nGaráž$/);
  assert.equal(keep.phone_norm, '777123456');
  assert.equal(keep.last_contact_at, '2026-10-05');

  const dup = raw.prepare('SELECT merged_into_id FROM customers WHERE id = ?').get(ids.b);
  assert.equal(dup.merged_into_id, ids.a);
  assert.equal(raw.prepare('SELECT customer_id FROM quotes WHERE id = ?').get(ids.q).customer_id, ids.a);
  assert.equal(raw.prepare('SELECT customer_id FROM jobs WHERE id = ?').get(ids.job).customer_id, ids.a);
  assert.equal(raw.prepare('SELECT customer_id FROM email_log').get().customer_id, ids.a);
  assert.equal(raw.prepare(`SELECT count(*) n FROM job_events WHERE type = 'merge' AND job_id = ?`).get(ids.job).n, 1);
  assert.equal(raw.prepare('SELECT count(*) n FROM customers').get().n, 7, 'nic se nesmazalo');

  // Stejný e-mail jako hlavní → žádná nová identita; telefon hlavní dosud neměl → také ne.
  assert.equal(raw.prepare('SELECT count(*) n FROM contact_identities').get().n, 0);

  // Sloučený záznam se neukazuje ve skupinách a findContact vrátí hlavní.
  const groups = await findDuplicateGroups(db);
  assert.ok(!groups.some((g) => g.members.some((m) => m.id === ids.b)));
  const found = await contact.findContact(db, { email: 'jan@seznam.cz' });
  assert.equal(found.id, ids.a);

  await assert.rejects(() => mergeCustomers(db, ids.a, ids.b, 'admin'), /už je sloučený/);
  await assert.rejects(() => mergeCustomers(db, ids.a, ids.a, 'admin'), /sám se sebou/);
});

test('jiná adresa duplikátu zůstane jako identita a findContact ji najde', async () => {
  const { raw, db } = freshDb();
  const ids = seed(raw);
  await mergeCustomers(db, ids.c, ids.a, 'admin');
  const idents = raw.prepare('SELECT kind, value_norm, customer_id FROM contact_identities').all();
  assert.deepEqual(idents.map((i) => ({ ...i })), [{ kind: 'email', value_norm: 'jan@seznam.cz', customer_id: ids.c }]);
  // b má stejný e-mail jako sloučený a — vrátí se nejnovější nesloučený s tou adresou (b nebo c).
  const found = await contact.findContact(db, { email: 'jan@seznam.cz' });
  assert.ok([ids.b, ids.c].includes(found.id));
});
