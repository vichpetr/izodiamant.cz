// Celý průchod odpovědi klienta schránkou (quotes-worker/src/inbox.ts handleEmail) nad
// db/schema.sql v SQLite: AI, R2, fronta a parser e-mailu jsou nahrazené – ověřuje se
// uložení textu, štítku a příloh, retry bez duplicit a chybový stav při selhání vazeb.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const GLOBALS = { console: { warn() {} }, Date, JSON, Number, Set, Map, Object, Error, String, Math, Array, Promise, Uint8Array, ArrayBuffer, TextEncoder, crypto };

function load(path, modules = {}) {
  const source = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const context = { exports: {}, require: (m) => modules[m], ...GLOBALS };
  vm.runInNewContext(source, context);
  return context.exports;
}

const pipeline = load('src/lib/quotes/pipeline.ts');
const jobs = load('src/lib/quotes/jobs.ts', { './pipeline': pipeline });
const contact = load('src/lib/quotes/contact.ts');
const matching = load('src/lib/quotes/matching.ts', { './contact': contact, './jobs': jobs });
const replies = load('src/lib/quotes/replies.ts', { './pipeline': pipeline, './jobs': jobs });

/** Stav nahrazených služeb; každý test si ho nastaví. */
const fake = { ai: async () => ({}), queue: async () => {} };

const lib = '../../src/lib/quotes/';
const inbox = load('quotes-worker/src/inbox.ts', {
  'postal-mime': { __esModule: true, default: { parse: async (parsed) => parsed } },
  [`${lib}contact`]: contact,
  [`${lib}jobs`]: jobs,
  [`${lib}matching`]: matching,
  [`${lib}replies`]: replies,
  [`${lib}calc`]: {},
  [`${lib}pricing`]: {},
  [`${lib}model`]: { SPREADSHEET_TYPES: { xlsx: 'x', xls: 'y', csv: 'text/csv' }, isTechnology: () => false },
  './ai': { runJson: (...a) => fake.ai(...a), num: () => null, str: () => null },
  './langfuse': { currentTrace: () => null, setTraceSession() {}, withTrace: (_e, _o, f) => f() },
  './prompts': { getSystemPrompt: async () => 'system' },
  './attachments': { queueAttachment: (_env, fileId) => fake.queue(fileId) },
  './db': {
    logQuoteMessage: async (env, i) =>
      env.DB.prepare(
        `INSERT INTO quote_messages (quote_id, direction, kind, subject, counterpart, message_id, status, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(i.quoteId, i.direction, i.kind, i.subject, i.counterpart, i.messageId, i.status, new Date().toISOString(), i.createdBy)
        .run(),
  },
  './env': { nowIso: () => new Date().toISOString(), flag: () => true, mailboxConfigured: () => true },
  './mailbox': { WEB_FORM_HEADER: 'X-Izodiamant-Web-Form' },
  './util': { htmlToText: (h) => h },
});

function setup() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(readFileSync('db/schema.sql', 'utf8'));
  const failOnce = new Set();
  const db = {
    prepare(q) {
      const stmt = raw.prepare(q);
      const guard = () => {
        for (const frag of failOnce) {
          if (q.includes(frag)) {
            failOnce.delete(frag);
            throw new Error(`simulované selhání: ${frag}`);
          }
        }
      };
      return {
        bind: (...v) => ({
          first: async () => (guard(), stmt.get(...v) ?? null),
          all: async () => (guard(), { results: stmt.all(...v).map((r) => ({ ...r })) }),
          run: async () => {
            guard();
            const r = stmt.run(...v);
            return { meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } };
          },
        }),
      };
    },
  };
  const puts = [];
  const env = {
    DB: db,
    BUCKET: { put: async (key) => void puts.push(key) },
    JOBS: { send: async () => {} },
    MAILBOX_USER: 'info@izodiamant.cz',
  };
  return { raw, db, env, puts, failOnce };
}

const now = () => new Date().toISOString();
const ins = (raw, sql, ...v) => Number(raw.prepare(sql).run(...v).lastInsertRowid);
const count = (raw, sql, ...v) => raw.prepare(sql).get(...v).n;

function seed(raw, { withQuote = true } = {}) {
  const c = ins(raw, `INSERT INTO customers (name, email, source, created_at) VALUES ('Anna', 'anna@x.cz', 'kontakt', ?)`, now());
  const job = ins(raw, `INSERT INTO jobs (customer_id, stage, source, created_at, updated_at) VALUES (?, ?, 'email', ?, ?)`, c, withQuote ? 'odeslano' : 'poptavka', now(), now());
  const thread = ins(raw, `INSERT INTO threads (job_id, status, created_at) VALUES (?, 'open', ?)`, job, now());
  ins(raw, `INSERT INTO messages (thread_id, job_id, direction, kind, message_id, created_at) VALUES (?, ?, 'out', 'nabidka', '<out@izodiamant.cz>', ?)`, thread, job, now());
  const q = withQuote
    ? ins(raw, `INSERT INTO quotes (customer_id, client_name, client_email, status, job_id, created_at, updated_at) VALUES (?, 'Anna', 'anna@x.cz', 'odeslano', ?, ?, ?)`, c, job, now(), now())
    : null;
  return { c, job, q };
}

function startRecord(raw, messageId) {
  return ins(raw, `INSERT INTO inbox_messages (mailbox, message_id, status, error, processed_at) VALUES ('info@izodiamant.cz', ?, 'chyba', 'Zpracování nedokončeno', ?)`, messageId, now());
}

/** Retry z administrace: záznam se smaže a zpráva se zpracuje znovu. */
async function process(t, parsed) {
  t.raw.prepare('DELETE FROM inbox_messages WHERE message_id = ?').run(parsed.messageId);
  const inboxId = startRecord(t.raw, parsed.messageId);
  return { inboxId, outcome: await inbox.handleEmail(t.env, parsed, inboxId) };
}

function reply(extra = {}) {
  return {
    from: { address: 'anna@x.cz', name: 'Anna' },
    subject: 'Re: Nabídka',
    text: 'Posílám půdorys.\n\nDne 1. 12. 2026 IZODIAMANT <info@izodiamant.cz> napsal(a):\n> Nabídka',
    headers: [],
    messageId: '<reply@x.cz>',
    inReplyTo: '<out@izodiamant.cz>',
    references: '<out@izodiamant.cz>',
    date: '2026-12-05T10:00:00.000Z',
    attachments: [
      { filename: 'pudorys.pdf', mimeType: 'application/pdf', content: new Uint8Array([1, 2, 3]) },
      { filename: 'skript.svg', mimeType: 'image/svg+xml', content: new Uint8Array([1]) },
    ],
    ...extra,
  };
}

test('odpověď k nabídce: text bez citace, štítek a příloha v podkladech u zakázky a zprávy', async () => {
  const t = setup();
  const { q, job } = seed(t.raw);
  const queued = [];
  fake.ai = async () => ({ category: 'pokracovani', replyLabel: 'doplneni' });
  fake.queue = async (id) => void queued.push(id);

  const { inboxId, outcome } = await process(t, reply());
  assert.equal(outcome, 'odpoved');
  const msg = t.raw.prepare(`SELECT id, job_id, body_text, ai_label FROM messages WHERE message_id = '<reply@x.cz>'`).get();
  assert.deepEqual({ ...msg, id: undefined }, { id: undefined, job_id: job, body_text: 'Posílám půdorys.', ai_label: 'doplneni' });
  const file = t.raw.prepare('SELECT id, quote_id, job_id, message_id, filename FROM quote_files').get();
  assert.deepEqual({ ...file, id: undefined }, { id: undefined, quote_id: q, job_id: job, message_id: msg.id, filename: 'pudorys.pdf' });
  assert.deepEqual(queued, [file.id]);
  assert.equal(t.puts.length, 1, 'SVG se nepřijímá');
  assert.equal(t.raw.prepare('SELECT status FROM inbox_messages WHERE id = ?').get(inboxId).status, 'odpoved');
  assert.equal(count(t.raw, `SELECT count(*) n FROM quote_messages WHERE direction = 'in'`), 1);
});

test('neplatný štítek i selhání AI = jine, odpověď se uloží', async () => {
  const t = setup();
  seed(t.raw);
  fake.queue = async () => {};
  fake.ai = async () => ({ replyLabel: 'zaplatit fakturu' });
  await process(t, reply({ attachments: [] }));
  fake.ai = async () => {
    throw new Error('AI nedostupná');
  };
  await process(t, reply({ messageId: '<reply2@x.cz>', attachments: [] }));
  assert.deepEqual(
    t.raw.prepare(`SELECT ai_label FROM messages WHERE direction = 'in' ORDER BY id`).all().map((r) => r.ai_label),
    ['jine', 'jine'],
  );
});

test('retry po selhání fronty: soubor, podklad, zpráva ani záznam v quote_messages se nezdvojí', async () => {
  const t = setup();
  const { q } = seed(t.raw);
  fake.ai = async () => ({ replyLabel: 'doplneni' });
  fake.queue = async () => {
    throw new Error('fronta nedostupná');
  };
  const failed = reply();
  await assert.rejects(process(t, failed), /fronta/);
  assert.equal(t.raw.prepare('SELECT status FROM inbox_messages WHERE message_id = ?').get(failed.messageId).status, 'chyba');

  const queued = [];
  fake.queue = async (id) => void queued.push(id);
  const { outcome } = await process(t, reply());
  assert.equal(outcome, 'odpoved');
  assert.equal(count(t.raw, 'SELECT count(*) n FROM quote_files WHERE quote_id = ?', q), 1);
  assert.equal(count(t.raw, 'SELECT count(*) n FROM mail_attachments'), 1);
  assert.equal(new Set(t.puts).size, 1);
  assert.equal(count(t.raw, `SELECT count(*) n FROM messages WHERE message_id = '<reply@x.cz>'`), 1);
  assert.equal(count(t.raw, `SELECT count(*) n FROM quote_messages WHERE direction = 'in'`), 1);
  assert.equal(queued.length, 1, 'podklad, jehož zařazení selhalo, jde do fronty znovu');
});

test('selhání zápisu vazeb nechá zprávu ve stavu chyba, retry vazby doplní', async () => {
  const t = setup();
  const { q, job } = seed(t.raw);
  fake.ai = async () => ({ replyLabel: 'souhlas' });
  fake.queue = async () => {};
  t.failOnce.add('UPDATE inbox_messages SET msg_id');
  const failed = reply();
  await assert.rejects(process(t, failed), /simulované selhání/);
  assert.equal(t.raw.prepare('SELECT status FROM inbox_messages WHERE message_id = ?').get(failed.messageId).status, 'chyba');
  assert.equal(count(t.raw, `SELECT count(*) n FROM quote_messages WHERE direction = 'in'`), 0);

  const { outcome } = await process(t, reply());
  assert.equal(outcome, 'odpoved');
  const msgId = t.raw.prepare(`SELECT id FROM messages WHERE message_id = '<reply@x.cz>'`).get().id;
  assert.deepEqual({ ...t.raw.prepare('SELECT quote_id, job_id, message_id FROM quote_files').get() }, { quote_id: q, job_id: job, message_id: msgId });
  assert.equal(count(t.raw, 'SELECT count(*) n FROM quote_files'), 1);
});

test('zakázka bez nabídky: přílohy čekají u zprávy, s první nabídkou jdou do podkladů', async () => {
  const t = setup();
  const { c, job } = seed(t.raw, { withQuote: false });
  fake.ai = async () => ({ replyLabel: 'doplneni' });
  fake.queue = async () => {};
  const { outcome } = await process(t, reply());
  assert.equal(outcome, 'odpoved');
  const msgId = t.raw.prepare(`SELECT id FROM messages WHERE message_id = '<reply@x.cz>'`).get().id;
  assert.deepEqual({ ...t.raw.prepare('SELECT message_id, filename FROM mail_attachments').get() }, { message_id: msgId, filename: 'pudorys.pdf' });
  assert.equal(count(t.raw, 'SELECT count(*) n FROM quote_files'), 0);

  const quote = ins(t.raw, `INSERT INTO quotes (customer_id, client_name, source, created_at, updated_at) VALUES (?, 'Anna', 'manual', ?, ?)`, c, now(), now());
  // Převzetí jednou selže (nabídka už má zakázku) – další ensureQuoteJob ho doplní.
  t.failOnce.add('INSERT INTO quote_files');
  assert.equal(await jobs.ensureQuoteJob(t.db, quote, 'admin'), job);
  assert.equal(count(t.raw, 'SELECT count(*) n FROM quote_files'), 0);
  assert.equal(await jobs.ensureQuoteJob(t.db, quote, 'admin'), job);
  assert.equal(await jobs.ensureQuoteJob(t.db, quote, 'admin'), job);
  assert.deepEqual({ ...t.raw.prepare('SELECT quote_id, job_id, message_id FROM quote_files').get() }, { quote_id: quote, job_id: job, message_id: msgId });
  assert.equal(count(t.raw, 'SELECT count(*) n FROM quote_files'), 1);
  // Nově převzatý podklad je nezařazený – volající (nová nabídka) ho pošle ke čtení.
  const fileId = t.raw.prepare('SELECT id FROM quote_files').get().id;
  assert.deepEqual([...(await replies.pendingMailFiles(t.db, quote))], [fileId]);
  t.raw.prepare(`UPDATE quote_files SET relevance = 'vysoka', analysis = '{}' WHERE id = ?`).run(fileId);
  assert.deepEqual([...(await replies.pendingMailFiles(t.db, quote))], []);
});

test('fronta „K zařazení“: příloha čeká u zprávy, ruční přiřazení ji převezme', async () => {
  const t = setup();
  const { q, job } = seed(t.raw);
  fake.ai = async () => ({ category: 'pokracovani', replyLabel: 'doplneni' });
  fake.queue = async () => {};
  const unknown = reply({ from: { address: 'kolega@jinde.cz', name: 'Kolega' }, inReplyTo: null, references: null, messageId: '<lost@x.cz>' });
  const { inboxId, outcome } = await process(t, unknown);
  assert.equal(outcome, 'dotaz');
  const msg = t.raw.prepare(`SELECT id, job_id, ai_label FROM messages WHERE message_id = '<lost@x.cz>'`).get();
  assert.deepEqual({ ...msg, id: undefined }, { id: undefined, job_id: null, ai_label: 'doplneni' });
  assert.equal(t.raw.prepare('SELECT message_id FROM mail_attachments').get().message_id, msg.id);
  assert.equal(count(t.raw, 'SELECT count(*) n FROM quote_files'), 0);

  // Převzetí příloh selže: zpráva zůstává ve frontě, opakované přiřazení ji dokončí.
  t.failOnce.add('INSERT INTO quote_files');
  await assert.rejects(matching.assignInboxMessage(t.db, inboxId, q, 'admin'), /simulované selhání/);
  assert.equal(t.raw.prepare('SELECT status FROM inbox_messages WHERE id = ?').get(inboxId).status, 'dotaz');
  const mailKey = await matching.assignInboxMessage(t.db, inboxId, q, 'admin');
  assert.equal(t.raw.prepare('SELECT status FROM inbox_messages WHERE id = ?').get(inboxId).status, 'odpoved');
  assert.equal(count(t.raw, `SELECT count(*) n FROM quote_messages WHERE direction = 'in'`), 1);
  assert.deepEqual({ ...t.raw.prepare('SELECT quote_id, job_id, message_id FROM quote_files').get() }, { quote_id: q, job_id: job, message_id: msg.id });
  assert.equal((await replies.pendingMailFiles(t.db, q, mailKey)).length, 1);
});

test('nová poptávka bez Re: od známého klienta nezíská shodu odesílatelem, revizi spustí jen vlákno nebo číslo nabídky', () => {
  assert.equal(matching.senderOnlyMatch({ rule: 'odesilatel' }, 'Poptávka podřezání zdiva – RD Borovnice'), true);
  assert.equal(matching.senderOnlyMatch({ rule: 'odesilatel' }, 'Re: Nabídka'), false);
  assert.equal(matching.senderOnlyMatch({ rule: 'hlavicky' }, 'Poptávka'), false);
  assert.equal(matching.revisesQuote({ rule: 'hlavicky' }), true);
  assert.equal(matching.revisesQuote({ rule: 'nabidka' }), true);
  assert.equal(matching.revisesQuote({ rule: 'odesilatel' }), false);
});

test('nová poptávka od klienta s rozjetou zakázkou se nepřilepí jako odpověď', async () => {
  const t = setup();
  const { job } = seed(t.raw);
  fake.ai = async () => ({ category: 'poptavka' });
  const mail = reply({ subject: 'Poptávka – další dům', messageId: '<new@x.cz>', inReplyTo: null, references: null, attachments: [] });
  // Cesta nové poptávky v tomto testu nemá ceník, stačí ověřit, že zpráva nešla do staré zakázky.
  await process(t, mail).catch(() => {});
  assert.equal(count(t.raw, `SELECT count(*) n FROM messages WHERE job_id = ? AND message_id = '<new@x.cz>'`, job), 0);
});

test('e-mail bez Re: od známého klienta, který není poptávkou, zůstane odpovědí k jeho zakázce', async () => {
  const t = setup();
  const { job } = seed(t.raw);
  fake.ai = async () => ({ category: 'pokracovani', replyLabel: 'dotaz' });
  const mail = reply({ subject: 'Dotaz k nabídce', messageId: '<q@x.cz>', inReplyTo: null, references: null, attachments: [] });
  const { outcome } = await process(t, mail);
  assert.equal(outcome, 'odpoved');
  assert.equal(count(t.raw, `SELECT count(*) n FROM messages WHERE job_id = ? AND message_id = '<q@x.cz>'`, job), 1);
});
