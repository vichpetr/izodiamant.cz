// Odpovědi klienta v konverzaci (src/lib/quotes/replies.ts + recordMessage z jobs.ts)
// nad db/schema.sql v SQLite (node:sqlite) – stejný engine jako D1.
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
  const context = { exports: {}, require: (m) => modules[m], console: { warn() {} }, Date, JSON, Number, Set, Object, Error, String, Math, Array };
  vm.runInNewContext(source, context);
  return context.exports;
}

const pipeline = load('src/lib/quotes/pipeline.ts');
const jobs = load('src/lib/quotes/jobs.ts', { './pipeline': pipeline });
const replies = load('src/lib/quotes/replies.ts', { './pipeline': pipeline, './jobs': jobs });
const { MAX_REPLY_CHARS, REPLY_LABELS, insertMailAttachment, listReplies, parseReplyLabel, replyAction, replyText } = replies;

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
          all: async () => ({ results: stmt.all(...v).map((r) => ({ ...r })) }),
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

function seedJobWithQuote(raw, stage = 'odeslano') {
  const c = Number(raw.prepare(`INSERT INTO customers (name, email, source, created_at) VALUES ('Anna', 'anna@x.cz', 'email', '2026-12-01')`).run().lastInsertRowid);
  const jobId = Number(raw.prepare(`INSERT INTO jobs (customer_id, stage, source, created_at, updated_at) VALUES (?, ?, 'email', '2026-12-01', '2026-12-01')`).run(c, stage).lastInsertRowid);
  const quoteId = Number(
    raw.prepare(`INSERT INTO quotes (customer_id, job_id, client_name, source, created_at, updated_at) VALUES (?, ?, 'Anna', 'email', 'x', 'x')`).run(c, jobId).lastInsertRowid,
  );
  return { jobId, quoteId };
}

test('štítek: platné hodnoty projdou, cokoli jiného je jine', () => {
  for (const label of REPLY_LABELS) assert.equal(parseReplyLabel(label), label);
  assert.equal(parseReplyLabel('SOUHLAS'), 'jine');
  assert.equal(parseReplyLabel('prijato'), 'jine');
  assert.equal(parseReplyLabel(null), 'jine');
  assert.equal(parseReplyLabel(undefined), 'jine');
  assert.equal(parseReplyLabel({ label: 'souhlas' }), 'jine');
});

test('text odpovědi: bez citované historie (Gmail, Seznam, Outlook, > řádky)', () => {
  assert.equal(
    replyText('Dobrý den,\nnabídku přijímáme.\n\nDne 1. 12. 2026 v 10:00 IZODIAMANT <info@izodiamant.cz> napsal(a):\n> Posíláme nabídku\n> NAB-20261201-001'),
    'Dobrý den,\nnabídku přijímáme.',
  );
  assert.equal(replyText('Hodí se nám úterý.\r\n\r\nOn Mon, Dec 1, 2026 at 10:00 AM Izodiamant <info@izodiamant.cz> wrote:\r\n> text'), 'Hodí se nám úterý.');
  assert.equal(replyText('Posílám půdorys.\n\n---------- Původní e-mail ----------\nOd: info@izodiamant.cz\nText'), 'Posílám půdorys.');
  assert.equal(
    replyText('Díky, ozveme se.\n\nOd: IZODIAMANT <info@izodiamant.cz>\nOdesláno: pondělí 1. prosince 2026 10:00\nKomu: anna@x.cz\nPředmět: Nabídka'),
    'Díky, ozveme se.',
  );
  assert.equal(replyText('Ano.\n> citace\nJeště dotaz.'), 'Ano.\nJeště dotaz.');
  // Věta „Od: …“ uprostřed textu bez hlavičky Outlooku se neřeže.
  assert.equal(replyText('Od: pondělí můžeme začít.\nDěkuji'), 'Od: pondělí můžeme začít.\nDěkuji');
  // Vlastní věta končící „napsal:“ bez data a adresy není úvod citace.
  assert.equal(replyText('Jak jste napsal:\nprohlídka v úterý.'), 'Jak jste napsal:\nprohlídka v úterý.');
});

test('text odpovědi: prázdný → null, jen citace → celý text, dlouhý → ořez', () => {
  assert.equal(replyText(''), null);
  assert.equal(replyText('   \n '), null);
  assert.equal(replyText(null), null);
  const onlyQuote = '> Posíláme nabídku\n> NAB-1';
  assert.equal(replyText(onlyQuote), onlyQuote);
  const long = replyText('a'.repeat(MAX_REPLY_CHARS + 500));
  assert.equal(long.length, MAX_REPLY_CHARS + 1);
  assert.ok(long.endsWith('…'));
});

test('uložení: text a štítek u zprávy, přílohy v podkladech se zakázkou a zprávou', async () => {
  const { raw, db } = freshDb();
  const { jobId, quoteId } = seedJobWithQuote(raw);
  const msgId = await jobs.recordMessage(db, {
    jobId,
    direction: 'in',
    kind: 'odpoved',
    messageId: '<r1@x.cz>',
    fromEmail: 'anna@x.cz',
    fromName: 'Anna',
    subject: 'Re: Nabídka',
    bodyText: replyText('Posílám půdorys sklepa.\n\nDne 1. 12. 2026 IZODIAMANT napsal(a):\n> Nabídka'),
    aiLabel: parseReplyLabel('doplneni'),
    matchRule: 'hlavicky',
    createdBy: 'system',
    at: '2026-12-05T10:00:00.000Z',
  });
  const stored = raw.prepare('SELECT job_id, body_text, ai_label FROM messages WHERE id = ?').get(msgId);
  assert.deepEqual({ ...stored }, { job_id: jobId, body_text: 'Posílám půdorys sklepa.', ai_label: 'doplneni' });

  const fileId = await insertMailAttachment(db, {
    quoteId,
    r2Key: `prilohy/${quoteId}/x-pudorys.pdf`,
    filename: 'pudorys.pdf',
    contentType: 'application/pdf',
    size: 1234,
    jobId,
    messageId: msgId,
    at: '2026-12-05T10:00:01.000Z',
  });
  const file = raw.prepare('SELECT quote_id, job_id, message_id, kind, analysis, relevance FROM quote_files WHERE id = ?').get(fileId);
  assert.deepEqual({ ...file }, { quote_id: quoteId, job_id: jobId, message_id: msgId, kind: 'plan', analysis: null, relevance: null });

  // Poptávková cesta: zakázka a zpráva se dopíšou později.
  const orphan = await insertMailAttachment(db, { quoteId, r2Key: 'k', filename: 'a.png', contentType: 'image/png', size: 1, at: 'x' });
  assert.deepEqual({ ...raw.prepare('SELECT job_id, message_id FROM quote_files WHERE id = ?').get(orphan) }, { job_id: null, message_id: null });
});

test('výpis odpovědí: jen příchozí odpovědi zakázky, nejnovější první, s přílohami', async () => {
  const { raw, db } = freshDb();
  const { jobId, quoteId } = seedJobWithQuote(raw);
  const other = seedJobWithQuote(raw);
  const base = { jobId, direction: 'in', kind: 'odpoved', fromEmail: 'anna@x.cz', createdBy: 'system' };
  const first = await jobs.recordMessage(db, { ...base, messageId: '<a@x>', bodyText: 'První', aiLabel: 'dotaz', at: '2026-12-02T10:00:00.000Z' });
  const second = await jobs.recordMessage(db, { ...base, messageId: '<b@x>', bodyText: 'Souhlasím', aiLabel: 'souhlas', at: '2026-12-03T10:00:00.000Z' });
  await jobs.recordMessage(db, { ...base, direction: 'out', kind: 'nabidka', messageId: '<c@x>', at: '2026-12-04T10:00:00.000Z' });
  await jobs.recordMessage(db, { ...base, jobId: other.jobId, messageId: '<d@x>', at: '2026-12-04T10:00:00.000Z' });
  await insertMailAttachment(db, { quoteId, r2Key: 'k1', filename: 'a.pdf', contentType: 'application/pdf', size: 1, jobId, messageId: second, at: 'x' });
  await insertMailAttachment(db, { quoteId, r2Key: 'k2', filename: 'b.png', contentType: 'image/png', size: 1, jobId, messageId: second, at: 'x' });

  const rows = await listReplies(db, jobId);
  assert.deepEqual(
    rows.map((r) => [r.id, r.body_text, r.ai_label]),
    [
      [second, 'Souhlasím', 'souhlas'],
      [first, 'První', 'dotaz'],
    ],
  );
  assert.deepEqual(rows[0].attachments.split(', ').sort(), ['a.pdf', 'b.png']);
  assert.equal(rows[1].attachments, null);
});

test('navržená akce podle štítku', () => {
  assert.equal(replyAction('souhlas', 'odeslano'), 'prijato');
  assert.equal(replyAction('odmitnuti', 'jednani'), 'ztraceno');
  assert.equal(replyAction('termin', 'prijato'), 'naplanovat');
  assert.equal(replyAction('termin', 'realizace'), 'naplanovat');
  assert.equal(replyAction('doplneni', 'podklady'), 'pruvodce');
  assert.equal(replyAction('doplneni', 'nabidka'), 'pruvodce');
  for (const label of ['dotaz', 'reklamace', 'jine', null, undefined, 'nesmysl']) assert.equal(replyAction(label, 'odeslano'), null);
});

test('navržená akce: nepovolený přechod se nenabízí', () => {
  // Už přijatá, realizovaná, uzavřená nebo ztracená zakázka.
  assert.equal(replyAction('souhlas', 'prijato'), null);
  assert.equal(replyAction('souhlas', 'hotovo'), null);
  assert.equal(replyAction('odmitnuti', 'odmitnuto'), null);
  assert.equal(replyAction('odmitnuti', 'uzavreno'), null);
  assert.equal(replyAction('odmitnuti', 'hotovo'), null);
  assert.equal(replyAction('termin', 'hotovo'), null);
  assert.equal(replyAction('termin', 'odmitnuto'), null);
  assert.equal(replyAction('doplneni', 'prijato'), null);
  assert.equal(replyAction('doplneni', 'uzavreno'), null);
  assert.equal(replyAction('souhlas', null), null);
  assert.equal(replyAction('souhlas', 'neznamy'), null);

  // Každá nabídnutá akce odpovídá přechodu, který pipeline povolí.
  const target = { prijato: 'prijato', ztraceno: 'odmitnuto', naplanovat: 'realizace', pruvodce: 'nabidka' };
  for (const stage of pipeline.STAGES) {
    for (const label of REPLY_LABELS) {
      const action = replyAction(label, stage);
      if (action) assert.ok(stage === target[action] || pipeline.canTransition(stage, target[action]), `${label} v ${stage} → ${action}`);
    }
  }
});

test('navržená akce projde přechodem v pipeline (Přijato, Ztraceno s důvodem)', async () => {
  const { raw, db } = freshDb();
  const { jobId } = seedJobWithQuote(raw, 'odeslano');
  assert.equal(replyAction('odmitnuti', 'odeslano'), 'ztraceno');
  await assert.rejects(pipeline.transitionStage(db, jobId, 'odmitnuto', { actor: 'admin' }), /důvod/);
  assert.equal(await pipeline.transitionStage(db, jobId, 'odmitnuto', { actor: 'admin', reason: 'cena' }), true);
  assert.equal(replyAction('odmitnuti', 'odmitnuto'), null);
  assert.equal(replyAction('souhlas', 'odmitnuto'), null);
});
