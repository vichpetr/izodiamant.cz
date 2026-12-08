// Přiřazení příchozího e-mailu k zakázce (src/lib/quotes/matching.ts) nad db/schema.sql v SQLite.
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
  const context = { exports: {}, require: (m) => modules[m], console: { warn() {} }, Date, JSON, Number, Set, Object, Error };
  vm.runInNewContext(source, context);
  return context.exports;
}

const contact = load('src/lib/quotes/contact.ts');
const pipeline = load('src/lib/quotes/pipeline.ts');
const jobs = load('src/lib/quotes/jobs.ts', { './pipeline': pipeline });
const { assignInboxMessage, isReplySubject, matchInbound, quoteNumberCandidates } = load('src/lib/quotes/matching.ts', { './contact': contact, './jobs': jobs });

function freshDb() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(readFileSync('db/schema.sql', 'utf8'));
  const db = {
    prepare(q) {
      const stmt = raw.prepare(q);
      return {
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

const now = () => new Date().toISOString();
const ins = (raw, sql, ...v) => Number(raw.prepare(sql).run(...v).lastInsertRowid);

function seed(raw) {
  const c = ins(raw, `INSERT INTO customers (name, email, source, created_at) VALUES ('Anna', 'anna@x.cz', 'kontakt', ?)`, now());
  const job = ins(raw, `INSERT INTO jobs (customer_id, stage, source, created_at, updated_at) VALUES (?, 'odeslano', 'email', ?, ?)`, c, now(), now());
  const q = ins(
    raw,
    `INSERT INTO quotes (number, customer_id, client_name, client_email, status, job_id, created_at, updated_at) VALUES ('NAB-20261201-001', ?, 'Anna', 'Anna@x.cz', 'odeslano', ?, ?, ?)`,
    c,
    job,
    now(),
    now(),
  );
  return { c, job, q };
}

test('isReplySubject', () => {
  assert.equal(isReplySubject('Re: Nabídka'), true);
  assert.equal(isReplySubject('ODP: x'), true);
  assert.equal(isReplySubject('Fwd: podklady'), false, 'přeposlaná poptávka může být nová');
  assert.equal(isReplySubject('Poptávka sanace'), false);
  assert.equal(isReplySubject('Rekonstrukce: sklep'), false);
});

test('vlákno: odpověď na naši odeslanou nabídku i na jeho dřívější e-mail', async () => {
  const { raw, db } = freshDb();
  const { q, job } = seed(raw);
  ins(raw, `INSERT INTO quote_messages (quote_id, direction, kind, message_id, status, created_at) VALUES (?, 'out', 'sent', '<out@x>', 'ok', ?)`, q, now());
  const m = await matchInbound(db, { fromEmail: 'cizi@y.cz', subject: 'Re: Nabídka', inReplyTo: '<out@x>' });
  assert.equal(m.quoteId, q);
  assert.equal(m.jobId, job);
  assert.equal(m.rule, 'hlavicky');

  // Jeho původní poptávka v modelu zakázky (References) – i od jiné adresy.
  ins(raw, `INSERT INTO threads (job_id, status, created_at) VALUES (?, 'open', ?)`, job, now());
  ins(raw, `INSERT INTO messages (thread_id, job_id, direction, kind, message_id, created_at) VALUES (1, ?, 'in', 'poptavka', '<in1@x>', ?)`, job, now());
  const m2 = await matchInbound(db, { fromEmail: 'manzel@y.cz', subject: 'Re: Sanace', references: '<in1@x>' });
  assert.equal(m2.jobId, job);
  assert.equal(m2.quoteId, q);
});

test('číslo nabídky v předmětu', async () => {
  const { raw, db } = freshDb();
  const { q } = seed(raw);
  const m = await matchInbound(db, { fromEmail: 'kolega@firma.cz', subject: 'Dotaz k nab-20261201-001' });
  assert.equal(m.quoteId, q);
  assert.equal(m.rule, 'nabidka');
});

test('číslo nabídky s obcí v předmětu (NAB-…-06-BOR)', async () => {
  const { raw, db } = freshDb();
  const { c, job } = seed(raw);
  const q2 = ins(
    raw,
    `INSERT INTO quotes (number, customer_id, client_name, client_email, status, job_id, created_at, updated_at) VALUES ('NAB-20261208-06-BOR', ?, 'Anna', 'anna@x.cz', 'odeslano', ?, ?, ?)`,
    c, job, now(), now(),
  );
  const m = await matchInbound(db, { fromEmail: 'kolega@firma.cz', subject: 'Re: Cenová nabídka NAB-20261208-06-BOR (verze 2)' });
  assert.equal(m.quoteId, q2);
  assert.equal(m.rule, 'nabidka');
  assert.deepEqual([...quoteNumberCandidates('Odp: nab-20261208-06-bor-v2')], ['NAB-20261208-06-BOR-V2', 'NAB-20261208-06-BOR', 'NAB-20261208-06']);
  assert.deepEqual([...quoteNumberCandidates('Bez čísla')], []);
});

test('odesílatel: otevřená nabídka; odmítnutá ne; zakázka bez nabídky ano', async () => {
  const { raw, db } = freshDb();
  const { q, c } = seed(raw);
  const m = await matchInbound(db, { fromEmail: ' ANNA@x.cz', subject: 'Dobrý den' });
  assert.equal(m.quoteId, q);
  assert.equal(m.rule, 'odesilatel');

  raw.prepare(`UPDATE quotes SET status = 'odmitnuto'`).run();
  raw.prepare(`UPDATE jobs SET stage = 'odmitnuto'`).run();
  assert.equal(await matchInbound(db, { fromEmail: 'anna@x.cz', subject: 'Nová stavba' }), null);

  // Lead z webu bez nabídky (živá zakázka) – a druhá adresa kontaktu po sloučení.
  const lead = ins(raw, `INSERT INTO jobs (customer_id, stage, source, created_at, updated_at) VALUES (?, 'poptavka', 'kontakt', ?, ?)`, c, now(), now());
  ins(raw, `INSERT INTO contact_identities (customer_id, kind, value_norm, created_at) VALUES (?, 'email', 'anna.prace@z.cz', ?)`, c, now());
  const m3 = await matchInbound(db, { fromEmail: 'anna.prace@z.cz', subject: 'Posílám plánek' });
  assert.equal(m3.jobId, lead);
  assert.equal(m3.quoteId, null);
});

test('neznámý odesílatel bez vlákna → nic', async () => {
  const { raw, db } = freshDb();
  seed(raw);
  assert.equal(await matchInbound(db, { fromEmail: 'novy@z.cz', subject: 'Poptávka', inReplyTo: '<nikdo@x>' }), null);
});

test('ruční přiřazení z fronty K zařazení', async () => {
  const { raw, db } = freshDb();
  const { q, job } = seed(raw);
  // Zpráva ve frontě: vlákno bez zakázky.
  const msgId = await jobs.recordMessage(db, { jobId: null, direction: 'in', kind: 'dotaz', messageId: '<d@x>', subject: 'Re: ?', createdBy: 'system' });
  const inbox = ins(
    raw,
    `INSERT INTO inbox_messages (mailbox, message_id, from_email, subject, status, msg_id, processed_at) VALUES ('m', '<d@x>', 'anna@x.cz', 'Re: ?', 'dotaz', ?, ?)`,
    msgId,
    now(),
  );
  await assignInboxMessage(db, inbox, q, 'admin');
  const row = raw.prepare('SELECT status, quote_id FROM inbox_messages WHERE id = ?').get(inbox);
  assert.equal(row.status, 'odpoved');
  assert.equal(row.quote_id, q);
  const msg = raw.prepare('SELECT job_id, kind, match_rule FROM messages WHERE id = ?').get(msgId);
  assert.deepEqual({ ...msg }, { job_id: job, kind: 'odpoved', match_rule: 'rucne' });
  assert.equal(raw.prepare('SELECT job_id FROM threads').get().job_id, job);
  assert.equal(raw.prepare(`SELECT count(*) n FROM quote_messages WHERE kind = 'reply'`).get().n, 1);
  // Opakované přiřazení nic nezdvojí.
  await assignInboxMessage(db, inbox, q, 'admin');
  assert.equal(raw.prepare(`SELECT count(*) n FROM quote_messages WHERE kind = 'reply'`).get().n, 1);
});
