// Přenos historie do modelu zakázky (src/lib/quotes/backfill.ts) nad skutečným schématem
// db/schema.sql v SQLite (node:sqlite) – stejný engine jako D1.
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

const pipeline = load('src/lib/quotes/pipeline.ts');
const jobs = load('src/lib/quotes/jobs.ts', { './pipeline': pipeline });
const { backfillPreview, runBackfill, stageOfQuote } = load('src/lib/quotes/backfill.ts', { './pipeline': pipeline, './jobs': jobs });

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
          all: async () => ({ results: stmt.all(...v) }),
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

function seed(raw) {
  const ins = (sql, ...v) => Number(raw.prepare(sql).run(...v).lastInsertRowid);
  const anna = ins(`INSERT INTO customers (name, email, phone, source, created_at) VALUES ('Anna', ' Anna@X.cz ', '+420 777 123 456', 'kontakt', '2026-10-01T10:00:00.000Z')`);
  const bob = ins(`INSERT INTO customers (name, email, source, realized_at, created_at) VALUES ('Bob', 'bob@x.cz', 'manual', '2026-11-01', '2026-09-01T10:00:00.000Z')`);
  const cyril = ins(`INSERT INTO customers (name, email, source, realized_at, created_at) VALUES ('Cyril', 'c@x.cz', 'kalkulacka', '2026-11-15', '2026-09-05T10:00:00.000Z')`);
  const q1 = ins(
    `INSERT INTO quotes (customer_id, client_name, site_name, city, status, source, created_at, updated_at) VALUES (?, 'Anna', 'Dům Anna', 'Tábor', 'odeslano', 'email', '2026-10-02T10:00:00.000Z', '2026-10-02T11:00:00.000Z')`,
    anna,
  );
  const q2 = ins(
    `INSERT INTO quotes (customer_id, client_name, status, source, created_at, updated_at) VALUES (?, 'Cyril', 'prijato', 'manual', '2026-09-06T10:00:00.000Z', 'x')`,
    cyril,
  );
  ins(`INSERT INTO quote_files (quote_id, r2_key, filename, content_type, size, created_at) VALUES (?, 'k', 'plan.pdf', 'application/pdf', 1, 'x')`, q1);
  ins(
    `INSERT INTO inbox_messages (mailbox, message_id, from_email, subject, received_at, status, body_text, quote_id, processed_at) VALUES ('m', '<in1@x>', 'anna@x.cz', 'Sanace', '2026-10-01T09:00:00.000Z', 'nabidka', 'Dobrý den', ?, 'x')`,
    q1,
  );
  ins(`INSERT INTO inbox_messages (mailbox, message_id, from_email, subject, status, processed_at) VALUES ('m', '<spam@x>', 's@x.cz', 'Akce', 'ignorovano', '2026-10-03T00:00:00.000Z')`);
  ins(`INSERT INTO inbox_messages (mailbox, message_id, from_email, subject, status, processed_at) VALUES ('m', '<q@x>', 'neznamy@x.cz', 'Dotaz', 'dotaz', '2026-10-04T00:00:00.000Z')`);
  ins(
    `INSERT INTO quote_messages (quote_id, direction, kind, subject, counterpart, message_id, status, created_at) VALUES (?, 'out', 'sent', 'Nabídka', 'anna@x.cz', '<out1@x>', 'ok', '2026-10-02T12:00:00.000Z')`,
    q1,
  );
  // Odpověď, kterou už zapsal i inbox (stejné Message-ID) – nesmí vzniknout dvakrát.
  ins(
    `INSERT INTO quote_messages (quote_id, direction, kind, subject, counterpart, message_id, status, created_at) VALUES (?, 'in', 'reply', 'Sanace', 'anna@x.cz', '<in1@x>', 'ok', '2026-10-01T09:00:00.000Z')`,
    q1,
  );
  ins(
    `INSERT INTO email_log (customer_id, to_email, subject, status, resend_id, sent_by, sent_at) VALUES (?, 'bob@x.cz', 'Děkujeme', 'error', NULL, 'admin', '2026-11-02T10:00:00.000Z')`,
    bob,
  );
  return { anna, bob, cyril, q1, q2 };
}

test('stageOfQuote', () => {
  assert.equal(stageOfQuote('odeslano'), 'odeslano');
  assert.equal(stageOfQuote('koncept'), 'nabidka');
  assert.equal(stageOfQuote(null), 'nabidka');
});

test('přenese nabídky, kontakty, e-maily i podklady a podruhé nic nezdvojí', async () => {
  const { raw, db } = freshDb();
  const ids = seed(raw);

  const before = await backfillPreview(db);
  assert.equal(before.zakazkyKNabidkam, 2);
  assert.equal(before.zakazkyBezNabidky, 1);
  assert.equal(before.prijateEmaily, 2);

  const first = await runBackfill(db, 'admin');
  assert.equal(first.hotovo, true);

  const anna = raw.prepare('SELECT email_norm, phone_norm FROM customers WHERE id = ?').get(ids.anna);
  assert.equal(anna.email_norm, 'anna@x.cz');
  assert.equal(anna.phone_norm, '777123456');

  const job1 = raw.prepare('SELECT j.* FROM jobs j JOIN quotes q ON q.job_id = j.id WHERE q.id = ?').get(ids.q1);
  assert.equal(job1.stage, 'odeslano');
  assert.equal(job1.created_at, '2026-10-02T10:00:00.000Z');
  assert.equal(job1.title, 'Dům Anna');
  assert.equal(job1.updated_at, '2026-10-02T12:00:00.000Z', 'aktivita = poslední zpráva, ne čas přenosu');

  const bobJob = raw.prepare('SELECT * FROM jobs WHERE customer_id = ?').get(ids.bob);
  assert.equal(bobJob.stage, 'hotovo');
  assert.equal(bobJob.realized_at, '2026-11-01');
  assert.equal(bobJob.updated_at, '2026-09-01T10:00:00.000Z', 'neodeslané poděkování aktivitu neposouvá');

  const cyrilJob = raw.prepare('SELECT * FROM jobs WHERE customer_id = ?').get(ids.cyril);
  assert.equal(cyrilJob.stage, 'hotovo', 'realizace se propíše i na zakázku s nabídkou');

  const msgs = raw.prepare('SELECT kind, direction, job_id, status FROM messages ORDER BY created_at').all();
  assert.deepEqual(
    msgs.map((m) => m.kind),
    ['poptavka', 'nabidka', 'dotaz', 'podekovani'],
  );
  assert.equal(msgs.find((m) => m.kind === 'dotaz').job_id, null, 'dotaz bez nabídky čeká na zařazení');
  assert.equal(msgs.find((m) => m.kind === 'podekovani').job_id, bobJob.id);
  assert.equal(msgs.find((m) => m.kind === 'podekovani').status, 'error');
  assert.equal(raw.prepare(`SELECT count(*) n FROM inbox_messages WHERE msg_id IS NOT NULL`).get().n, 2);
  assert.equal(raw.prepare('SELECT job_id FROM quote_files').get().job_id, job1.id);

  const counts = () => raw.prepare('SELECT (SELECT count(*) FROM jobs) j, (SELECT count(*) FROM messages) m, (SELECT count(*) FROM threads) t').get();
  const snapshot = counts();
  const second = await runBackfill(db, 'admin');
  assert.equal(second.hotovo, true);
  assert.equal(second.zakazkyKNabidkam + second.zakazkyBezNabidky + second.prijateEmaily + second.zpravyKNabidkam + second.podekovani, 0);
  assert.deepEqual(counts(), snapshot);

  // Oprava aktivity zapsané dřívějším přenosem (čas běhu místo času zprávy).
  raw.prepare(`UPDATE jobs SET updated_at = '2026-12-06T19:07:00.000Z' WHERE id = ?`).run(job1.id);
  assert.equal((await backfillPreview(db)).aktivitaZakazek, 1);
  const third = await runBackfill(db, 'admin');
  assert.equal(third.aktivitaZakazek, 1);
  assert.equal(raw.prepare('SELECT updated_at FROM jobs WHERE id = ?').get(job1.id).updated_at, '2026-10-02T12:00:00.000Z');
  assert.equal((await backfillPreview(db)).aktivitaZakazek, 0);
});

test('malý rozpočet dotazů: doběhne na víc běhů bez zdvojení', async () => {
  const { raw, db } = freshDb();
  seed(raw);
  let runs = 0;
  let res;
  do {
    res = await runBackfill(db, 'admin', 45);
    runs++;
  } while (!res.hotovo && runs < 30);
  assert.equal(res.hotovo, true);
  assert.ok(runs > 1);
  assert.equal(raw.prepare('SELECT count(*) n FROM jobs').get().n, 3);
  assert.equal(raw.prepare('SELECT count(*) n FROM quotes WHERE job_id IS NULL').get().n, 0);
  assert.equal(raw.prepare('SELECT count(*) n FROM messages').get().n, 4);
});
