// Zápis do modelu zakázky (src/lib/quotes/jobs.ts) proti skutečnému schématu db/schema.sql
// v SQLite (node:sqlite) – stejný engine jako D1.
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
  const context = { exports: {}, require: (m) => modules[m], console: { warn() {} }, Date, JSON, Number, Set };
  vm.runInNewContext(source, context);
  return context.exports;
}

const contact = load('src/lib/quotes/contact.ts');
const pipeline = load('src/lib/quotes/pipeline.ts');
const undo = load('src/lib/quotes/undo.ts', { './pipeline': pipeline });
const { findDuplicateGroups, markCustomersDistinct } = load('src/lib/quotes/merge.ts', { './contact': contact, './pipeline': pipeline, './undo': undo });

const { bestEffort, createJob, ensureQuoteJob, openJobOf, recordMessage, referenceIds, subjectNorm } = load('src/lib/quotes/jobs.ts', { './pipeline': pipeline });

function freshDb() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(readFileSync('db/schema.sql', 'utf8'));
  const db = {
    batch: async (statements) => {
      raw.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        raw.exec('COMMIT');
        return results;
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
    prepare(q) {
      const stmt = raw.prepare(q);
      return {
        all: async () => ({ results: stmt.all() }),
        bind: (...v) => ({
          first: async () => stmt.get(...v) ?? null,
          run: async () => {
            const r = stmt.run(...v);
            return { meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } };
          },
        }),
      };
    },
  };
  return { raw, db };
}

function seedCustomer(raw, email = 'a@x.cz') {
  return Number(raw.prepare(`INSERT INTO customers (name, email, source, created_at) VALUES ('A', ?, 'kontakt', '2026-12-01')`).run(email).lastInsertRowid);
}

function seedQuote(raw, customerId) {
  return Number(
    raw.prepare(`INSERT INTO quotes (customer_id, client_name, site_address, city, source, created_at, updated_at) VALUES (?, 'A', 'Hlavní 1', 'Tábor', 'email', 'x', 'x')`).run(customerId).lastInsertRowid,
  );
}

test('subjectNorm a referenceIds', () => {
  assert.equal(subjectNorm('Re: RE: Fwd: Sanace sklepa'), 'Sanace sklepa');
  assert.equal(subjectNorm('Odp: Nabídka'), 'Nabídka');
  assert.equal(subjectNorm(''), null);
  assert.deepEqual([...referenceIds('<b>', '<a> <b>')], ['<a>', '<b>']);
  assert.deepEqual([...referenceIds(null, null)], []);
});

test('poptávka z webu → nabídka se připojí ke stejné zakázce', async () => {
  const { raw, db } = freshDb();
  const c = seedCustomer(raw);
  const lead = await createJob(db, { customerId: c, stage: 'poptavka', source: 'kalkulacka', createdBy: 'system' });
  assert.equal(await openJobOf(db, c), lead);
  const q = seedQuote(raw, c);
  assert.equal(await ensureQuoteJob(db, q, 'admin'), lead);
  assert.equal(raw.prepare('SELECT job_id FROM quotes WHERE id = ?').get(q).job_id, lead);
  assert.equal(raw.prepare('SELECT stage FROM jobs WHERE id = ?').get(lead).stage, 'nabidka');
  // Druhá nabídka už živou poptávku bez nabídky nenajde → nová zakázka.
  const q2 = seedQuote(raw, c);
  assert.notEqual(await ensureQuoteJob(db, q2, 'admin'), lead);
  // Opakované volání vrátí přiřazenou zakázku.
  assert.equal(await ensureQuoteJob(db, q, 'admin'), lead);
  assert.equal(raw.prepare(`SELECT count(*) n FROM job_events WHERE job_id = ? AND type = 'stage'`).get(lead).n, 2);
});

test('vlákno: odpověď podle hlaviček, duplicitní Message-ID jen jednou', async () => {
  const { raw, db } = freshDb();
  const c = seedCustomer(raw);
  const q = seedQuote(raw, c);
  const job = await ensureQuoteJob(db, q, 'system');
  const first = await recordMessage(db, { jobId: job, direction: 'in', kind: 'poptavka', messageId: '<p1@x>', subject: 'Sanace', createdBy: 'system', at: '2026-12-01T10:00:00Z' });
  const out = await recordMessage(db, { jobId: job, direction: 'out', kind: 'nabidka', messageId: '<n1@izo>', inReplyTo: '<p1@x>', subject: 'Re: Sanace', createdBy: 'admin', at: '2026-12-02T10:00:00Z' });
  // Odpověď bez zakázky, jen s hlavičkami → najde vlákno i zakázku.
  const reply = await recordMessage(db, { jobId: null, direction: 'in', kind: 'odpoved', messageId: '<r1@x>', inReplyTo: '<n1@izo>', references: '<p1@x> <n1@izo>', createdBy: 'system', at: '2026-12-03T10:00:00Z' });
  const rows = raw.prepare('SELECT id, thread_id, job_id FROM messages ORDER BY id').all();
  assert.equal(new Set(rows.map((r) => r.thread_id)).size, 1);
  assert.equal(raw.prepare('SELECT job_id FROM messages WHERE id = ?').get(reply).job_id, job);
  assert.ok(first && out);
  const thread = raw.prepare('SELECT * FROM threads').get();
  assert.equal(thread.last_direction, 'in');
  assert.equal(thread.last_message_at, '2026-12-03T10:00:00Z');
  assert.equal(thread.subject_norm, 'Sanace');
  // Stejné Message-ID podruhé (opakované zpracování schránky) nic nepřidá.
  assert.equal(await recordMessage(db, { jobId: job, direction: 'in', kind: 'odpoved', messageId: '<r1@x>', createdBy: 'system' }), reply);
  assert.equal(raw.prepare('SELECT count(*) n FROM messages').get().n, 3);
});

test('dotaz bez zakázky skončí ve vlákně bez zakázky (K zařazení)', async () => {
  const { raw, db } = freshDb();
  await recordMessage(db, { jobId: null, direction: 'in', kind: 'dotaz', messageId: '<d@x>', subject: 'Dotaz', createdBy: 'system' });
  const t = raw.prepare('SELECT job_id FROM threads').get();
  assert.equal(t.job_id, null);
});

test('chyba v zápisu nevyhodí, smazání zákazníka projde', async () => {
  const { raw, db } = freshDb();
  assert.equal(await bestEffort('test', async () => { throw new Error('boom'); }), null);
  const c = seedCustomer(raw);
  const job = await createJob(db, { customerId: c, stage: 'poptavka', source: 'kontakt', createdBy: 'system' });
  await recordMessage(db, { jobId: job, direction: 'in', kind: 'poptavka', createdBy: 'system' });
  raw.prepare('DELETE FROM customers WHERE id = ?').run(c);
  assert.equal(raw.prepare('SELECT customer_id FROM jobs WHERE id = ?').get(job).customer_id, null);
});


test('označené kontakty se stejnou adresou a telefonem nejsou duplicitami', async () => {
  const { raw, db } = freshDb();
  const a = seedCustomer(raw);
  const b = seedCustomer(raw);
  raw.prepare('UPDATE customers SET phone = ?').run('777123456');
  assert.equal((await findDuplicateGroups(db)).length, 1);
  await markCustomersDistinct(db, [b, a], 'admin');
  await markCustomersDistinct(db, [a, b], 'admin');
  assert.equal((await findDuplicateGroups(db)).length, 0);
  const pair = raw.prepare('SELECT * FROM customer_distinct_pairs').get();
  assert.equal(pair.a_id, a);
  assert.equal(pair.b_id, b);
  assert.equal(pair.created_by, 'admin');
  assert.ok(pair.created_at);
  raw.prepare('DELETE FROM customers WHERE id = ?').run(a);
  assert.equal(raw.prepare('SELECT count(*) n FROM customer_distinct_pairs').get().n, 0);
});

test('výjimku duplicit nelze obejít řetězením přes třetí kontakt', async () => {
  const { raw, db } = freshDb();
  const ids = [seedCustomer(raw), seedCustomer(raw), seedCustomer(raw)];
  await markCustomersDistinct(db, [ids[0], ids[2]], 'admin');
  const groups = await findDuplicateGroups(db);
  assert.ok(groups.length > 0);
  assert.ok(!groups.some((group) => group.members.some((m) => m.id === ids[0]) && group.members.some((m) => m.id === ids[2])));
  await markCustomersDistinct(db, ids, 'admin');
  assert.equal(raw.prepare('SELECT count(*) n FROM customer_distinct_pairs').get().n, 3);
  assert.equal((await findDuplicateGroups(db)).length, 0);
});

test('shodný klíč lze spojit i s pozdějším kontaktem, když první dvojice má výjimku', async () => {
  const { raw, db } = freshDb();
  const ids = [seedCustomer(raw), seedCustomer(raw), seedCustomer(raw)];
  await markCustomersDistinct(db, [ids[0], ids[1]], 'admin');
  await markCustomersDistinct(db, [ids[0], ids[2]], 'admin');
  const groups = await findDuplicateGroups(db);
  assert.equal(groups.length, 1);
  assert.deepEqual(Array.from(groups[0].members, (m) => m.id), [ids[1], ids[2]]);
});

test('výjimky u sloučených kontaktů nezablokují hledání a neznámé id nelze uložit', async () => {
  const { raw, db } = freshDb();
  const a = seedCustomer(raw);
  const b = seedCustomer(raw);
  const c = seedCustomer(raw);
  await markCustomersDistinct(db, [a, b], 'admin');
  raw.prepare('UPDATE customers SET merged_into_id = ? WHERE id = ?').run(c, b);
  assert.equal((await findDuplicateGroups(db)).length, 1);
  await assert.rejects(() => markCustomersDistinct(db, [a, b], 'admin'), /sloučený/);
  await assert.rejects(() => markCustomersDistinct(db, [a, 999], 'admin'), /nalezen/);
  await assert.rejects(() => markCustomersDistinct(db, [a, a], 'admin'), /alespoň dva/);
});

test('chybějící tabulka výjimek zachová původní hledání duplicit', async () => {
  const { raw, db } = freshDb();
  seedCustomer(raw);
  seedCustomer(raw);
  raw.exec('DROP TABLE customer_distinct_pairs');
  assert.equal((await findDuplicateGroups(db)).length, 1);
});
