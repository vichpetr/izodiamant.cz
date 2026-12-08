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
  const context = { exports: {}, require: (m) => modules[m], console: { warn() {} }, Date, JSON, Number, Set, Object, Error, String, Math, Array, Uint8Array, TextEncoder, crypto };
  vm.runInNewContext(source, context);
  return context.exports;
}

const pipeline = load('src/lib/quotes/pipeline.ts');
const jobs = load('src/lib/quotes/jobs.ts', { './pipeline': pipeline });
const replies = load('src/lib/quotes/replies.ts', { './pipeline': pipeline, './jobs': jobs });
const contact = load('src/lib/quotes/contact.ts');
const matching = load('src/lib/quotes/matching.ts', { './contact': contact, './jobs': jobs });
const { MAX_REPLY_CHARS, REPLY_LABELS, listReplies, mailAttachmentKey, parseReplyLabel, pendingMailFiles, replyAction, replyText, saveMailAttachment } = replies;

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
  // Odpověď vložená do citace: vlastní řádky pod úvodem citace zůstávají.
  assert.equal(
    replyText('Dobrý den, odpovídám níže.\n\nDne 1. 12. 2026 v 10:00 IZODIAMANT <info@izodiamant.cz> napsal(a):\n> Máte o nabídku zájem?\nNe, nabídku odmítám, je pro nás drahá.\n> Termín by byl v lednu.\nDěkuji, Anna'),
    'Dobrý den, odpovídám níže.\n\nNe, nabídku odmítám, je pro nás drahá.\nDěkuji, Anna',
  );
  assert.equal(
    replyText('Viz níže.\n-----Original Message-----\nFrom: IZODIAMANT <info@izodiamant.cz>\nSent: Monday\n> Cena 50 000 Kč\nSouhlasím.'),
    'Viz níže.\nSouhlasím.',
  );
  // Oddělovač, prázdný řádek, hlavičky, citace „>“ a pod ní vlastní odmítnutí.
  assert.equal(
    replyText(
      'Dobrý den, odpovídám níže.\n\n-----Original Message-----\n\nFrom: IZODIAMANT <info@izodiamant.cz>\nSent: Monday, December 1, 2026 10:00 AM\nTo: anna@x.cz\nSubject: Nabídka NAB-20261201-001\n\n> Máte o nabídku zájem?\n\nNe, nabídku odmítám, je pro nás drahá.\nAnna',
    ),
    'Dobrý den, odpovídám níže.\n\nNe, nabídku odmítám, je pro nás drahá.\nAnna',
  );
  // Úvod citace bez řádků „>“ – nejisté, vrátí se celý text.
  const unsure = 'Odpovídám.\nDne 1. 12. 2026 IZODIAMANT napsal(a):\nNabídka 50 000 Kč\nNe, děkujeme.';
  assert.equal(replyText(unsure), unsure);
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

async function saveAttachments(db, mailKey, names, messageId = null) {
  for (const [idx, filename] of names.entries()) {
    await saveMailAttachment(db, {
      mailKey,
      idx,
      r2Key: await mailAttachmentKey(mailKey, idx, filename),
      filename,
      contentType: 'application/pdf',
      size: 10,
      messageId,
      at: '2026-12-05T10:00:00.000Z',
    });
  }
}

const count = (raw, sql, ...v) => raw.prepare(sql).get(...v).n;

test('uložení: text a štítek u zprávy, přílohy v podkladech se zakázkou a zprávou', async () => {
  const { raw, db } = freshDb();
  const { jobId, quoteId } = seedJobWithQuote(raw);
  const msgId = await jobs.recordMessage(db, {
    jobId,
    direction: 'in',
    kind: 'odpoved',
    messageId: '<r1@x.cz>',
    fromEmail: 'anna@x.cz',
    subject: 'Re: Nabídka',
    bodyText: replyText('Posílám půdorys sklepa.\n\nDne 1. 12. 2026 IZODIAMANT napsal(a):\n> Nabídka'),
    aiLabel: parseReplyLabel('doplneni'),
    matchRule: 'hlavicky',
    createdBy: 'system',
    at: '2026-12-05T10:00:00.000Z',
  });
  assert.deepEqual({ ...raw.prepare('SELECT job_id, body_text, ai_label FROM messages WHERE id = ?').get(msgId) }, {
    job_id: jobId,
    body_text: 'Posílám půdorys sklepa.',
    ai_label: 'doplneni',
  });

  await saveAttachments(db, '<r1@x.cz>', ['pudorys.pdf'], msgId);
  await jobs.linkMailAttachments(db, { mailKey: '<r1@x.cz>' }, { quoteId, jobId, messageId: msgId });
  const file = raw.prepare('SELECT id, quote_id, job_id, message_id, kind, analysis, relevance, r2_key FROM quote_files').get();
  assert.deepEqual(
    { ...file, id: undefined },
    { id: undefined, quote_id: quoteId, job_id: jobId, message_id: msgId, kind: 'plan', analysis: null, relevance: null, r2_key: await mailAttachmentKey('<r1@x.cz>', 0, 'pudorys.pdf') },
  );
  assert.equal(raw.prepare('SELECT file_id FROM mail_attachments').get().file_id, file.id);
  assert.deepEqual([...(await pendingMailFiles(db, quoteId, '<r1@x.cz>'))], [file.id]);
  raw.prepare(`UPDATE quote_files SET relevance = 'nizka' WHERE id = ?`).run(file.id);
  assert.deepEqual([...(await pendingMailFiles(db, quoteId, '<r1@x.cz>'))], []);
});

test('retry: příloha i podklad jen jednou, nezařazený podklad jde do fronty znovu', async () => {
  const { raw, db } = freshDb();
  const { jobId, quoteId } = seedJobWithQuote(raw);
  assert.equal(await mailAttachmentKey('<m@x>', 0, 'a.pdf'), await mailAttachmentKey('<m@x>', 0, 'a.pdf'));
  assert.notEqual(await mailAttachmentKey('<m@x>', 0, 'a.pdf'), await mailAttachmentKey('<n@x>', 0, 'a.pdf'));
  assert.ok((await mailAttachmentKey('<m@x>', 0, 'a.pdf')).startsWith('prilohy/'));

  for (let attempt = 0; attempt < 2; attempt++) {
    await saveAttachments(db, '<m@x>', ['a.pdf', 'b.pdf']);
    await jobs.linkMailAttachments(db, { mailKey: '<m@x>' }, { quoteId, jobId });
  }
  assert.equal(count(raw, 'SELECT count(*) n FROM mail_attachments'), 2);
  assert.equal(count(raw, 'SELECT count(*) n FROM quote_files WHERE quote_id = ?', quoteId), 2);
  // Zařazení do fronty minule selhalo po markPending – podklad visí jako „pending“.
  raw.prepare(`UPDATE quote_files SET analysis = '{"pending":true}'`).run();
  assert.equal((await pendingMailFiles(db, quoteId, '<m@x>')).length, 2);
});

test('zakázka bez nabídky: přílohy čekají u zprávy, první nabídka je převezme', async () => {
  const { raw, db } = freshDb();
  const c = Number(raw.prepare(`INSERT INTO customers (name, email, source, created_at) VALUES ('Anna', 'anna@x.cz', 'kontakt', '2026-12-01')`).run().lastInsertRowid);
  const jobId = await jobs.createJob(db, { customerId: c, stage: 'poptavka', source: 'kontakt', createdBy: 'system' });
  const msgId = await jobs.recordMessage(db, { jobId, direction: 'in', kind: 'odpoved', messageId: '<j@x>', createdBy: 'system' });
  await saveAttachments(db, '<j@x>', ['plan.pdf'], msgId);
  assert.equal(count(raw, 'SELECT count(*) n FROM quote_files'), 0);

  const quoteId = Number(
    raw.prepare(`INSERT INTO quotes (customer_id, client_name, source, created_at, updated_at) VALUES (?, 'Anna', 'manual', 'x', 'x')`).run(c).lastInsertRowid,
  );
  assert.equal(await jobs.ensureQuoteJob(db, quoteId, 'admin'), jobId);
  assert.deepEqual({ ...raw.prepare('SELECT quote_id, job_id, message_id, filename FROM quote_files').get() }, { quote_id: quoteId, job_id: jobId, message_id: msgId, filename: 'plan.pdf' });
  const rows = await listReplies(db, jobId);
  assert.equal(rows[0].attachments, 'plan.pdf');
});

test('fronta „K zařazení“: přílohy čekají, ruční přiřazení je převezme do podkladů', async () => {
  const { raw, db } = freshDb();
  const { jobId, quoteId } = seedJobWithQuote(raw);
  const msgId = await jobs.recordMessage(db, { jobId: null, direction: 'in', kind: 'odpoved', messageId: '<k@x>', bodyText: 'Posílám výkres', createdBy: 'system' });
  await saveAttachments(db, '<k@x>', ['vykres.pdf'], msgId);
  const inboxId = Number(
    raw
      .prepare(`INSERT INTO inbox_messages (mailbox, message_id, from_email, subject, status, body_text, processed_at, msg_id) VALUES ('box', '<k@x>', 'anna@x.cz', 'Re: x', 'dotaz', 'Posílám výkres', 'x', ?)`)
      .run(msgId).lastInsertRowid,
  );
  assert.equal(await matching.assignInboxMessage(db, inboxId, quoteId, 'admin'), '<k@x>');
  assert.equal(await matching.assignInboxMessage(db, inboxId, quoteId, 'admin'), '<k@x>');
  assert.deepEqual({ ...raw.prepare('SELECT quote_id, job_id, message_id FROM quote_files').get() }, { quote_id: quoteId, job_id: jobId, message_id: msgId });
  assert.equal(count(raw, 'SELECT count(*) n FROM quote_files'), 1);
  assert.equal((await pendingMailFiles(db, quoteId, '<k@x>')).length, 1);
});

test('chybějící tabulka mail_attachments (web dřív než schéma): odpovědi bez příloh, přiřazení skončí jasnou chybou', async () => {
  const { raw, db } = freshDb();
  const { jobId, quoteId } = seedJobWithQuote(raw);
  const msgId = await jobs.recordMessage(db, { jobId: null, direction: 'in', kind: 'odpoved', messageId: '<t@x>', bodyText: 'Ano', createdBy: 'system' });
  await jobs.recordMessage(db, { jobId, direction: 'in', kind: 'odpoved', messageId: '<u@x>', bodyText: 'Souhlas', createdBy: 'system' });
  const inboxId = Number(
    raw.prepare(`INSERT INTO inbox_messages (mailbox, message_id, status, processed_at, msg_id) VALUES ('box', '<t@x>', 'dotaz', 'x', ?)`).run(msgId).lastInsertRowid,
  );
  raw.exec('DROP TABLE mail_attachments');
  const rows = await listReplies(db, jobId);
  assert.deepEqual(rows.map((r) => [r.body_text, r.attachments]), [['Souhlas', null]]);
  const err = await matching.assignInboxMessage(db, inboxId, quoteId, 'admin').catch((e) => e);
  assert.ok(replies.isMissingMailAttachments(err), String(err));
  assert.equal(raw.prepare('SELECT status FROM inbox_messages WHERE id = ?').get(inboxId).status, 'dotaz');
});

test('podklad smazané nabídky se do jiné nabídky znovu nepřevezme', async () => {
  const { raw, db } = freshDb();
  const first = seedJobWithQuote(raw);
  const second = seedJobWithQuote(raw);
  await saveAttachments(db, '<d@x>', ['a.pdf']);
  await jobs.linkMailAttachments(db, { mailKey: '<d@x>' }, { quoteId: first.quoteId });
  raw.prepare('DELETE FROM quote_files WHERE quote_id = ?').run(first.quoteId);
  await jobs.linkMailAttachments(db, { mailKey: '<d@x>' }, { quoteId: second.quoteId });
  assert.equal(count(raw, 'SELECT count(*) n FROM quote_files'), 0);
});

test('výpis odpovědí: jen příchozí odpovědi zakázky, nejnovější první, s přílohami', async () => {
  const { raw, db } = freshDb();
  const { jobId } = seedJobWithQuote(raw);
  const other = seedJobWithQuote(raw);
  const base = { jobId, direction: 'in', kind: 'odpoved', fromEmail: 'anna@x.cz', createdBy: 'system' };
  const first = await jobs.recordMessage(db, { ...base, messageId: '<a@x>', bodyText: 'První', aiLabel: 'dotaz', at: '2026-12-02T10:00:00.000Z' });
  const second = await jobs.recordMessage(db, { ...base, messageId: '<b@x>', bodyText: 'Souhlasím', aiLabel: 'souhlas', at: '2026-12-03T10:00:00.000Z' });
  await jobs.recordMessage(db, { ...base, direction: 'out', kind: 'nabidka', messageId: '<c@x>', at: '2026-12-04T10:00:00.000Z' });
  await jobs.recordMessage(db, { ...base, jobId: other.jobId, messageId: '<d@x>', at: '2026-12-04T10:00:00.000Z' });
  await saveAttachments(db, '<b@x>', ['a.pdf', 'b.png'], second);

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
