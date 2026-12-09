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
  const context = { exports: {}, require: (m) => modules[m], console, Date, JSON, Number, Set, Map, Object, Error, String, Math, Array, Uint8Array, TextEncoder, crypto, URL, Request, Response };
  vm.runInNewContext(source, context);
  return context.exports;
}

const pipeline = load('src/lib/quotes/pipeline.ts');
const jobs = load('src/lib/quotes/jobs.ts', { './pipeline': pipeline });
const replies = load('src/lib/quotes/replies.ts', { './pipeline': pipeline });
const reviews = load('src/lib/quotes/reviews.ts', { './jobs': jobs, './pipeline': pipeline, './model': {} });
const timeline = load('src/lib/quotes/timeline.ts', { './pipeline': pipeline, './replies': replies, './reviews': reviews });
const conversation = load('src/lib/quotes/conversation.ts', { './jobs': jobs });
const detail = load('src/lib/quotes/jobDetail.ts', { './timeline': timeline });

function freshDb(t) {
  const raw = new DatabaseSync(':memory:');
  t.after(() => raw.close());
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(readFileSync('db/schema.sql', 'utf8'));
  const db = {
    prepare(q) {
      const stmt = raw.prepare(q);
      return {
        bind: (...values) => ({
          first: async () => stmt.get(...values) ?? null,
          all: async () => ({ results: stmt.all(...values).map((r) => ({ ...r })) }),
          run: async () => {
            const result = stmt.run(...values);
            return { meta: { last_row_id: Number(result.lastInsertRowid), changes: result.changes } };
          },
        }),
      };
    },
  };
  raw.exec(`INSERT INTO customers (id, name, email, created_at) VALUES (1, 'Anna', 'anna@example.cz', '2026-12-01');
    INSERT INTO jobs (id, customer_id, title, created_at, updated_at) VALUES
      (1, 1, 'Dům', '2026-12-01', '2026-12-01'), (2, 1, 'Chata', '2026-12-01', '2026-12-07');`);
  return { raw, db };
}

const incoming = (overrides = {}) => ({
  jobId: 1, direction: 'in', kind: 'odpoved', messageId: '<incoming@example.cz>', fromEmail: 'anna@example.cz',
  subject: 'Re: Sanace domu', bodyText: 'Dobrý den,\n<script>alert(1)</script>\n> Citovaná historie',
  createdBy: 'system', at: '2026-12-07T10:00:00Z', ...overrides,
});

test('osa: časové pořadí, typy, celý příchozí text, události a izolace zakázek; pouze SELECT', async (t) => {
  const { db, raw } = freshDb(t);
  const full = `${incoming().bodyText}\n${'x'.repeat(9000)}`;
  await jobs.recordMessage(db, incoming({ bodyText: full, aiLabel: 'dotaz', at: '2026-12-07T11:00:00+01:00' }));
  await jobs.recordMessage(db, incoming({ direction: 'out', kind: 'nabidka', messageId: '<out@example.cz>', at: '2026-12-07T09:00:00Z' }));
  await jobs.recordMessage(db, incoming({ jobId: 2, messageId: '<other@example.cz>' }));
  await jobs.logEvent(db, 1, 'stage', { from: 'poptavka', to: 'odmitnuto', reason: 'cena' }, 'admin', '2026-12-07T10:30:00Z');
  await jobs.logEvent(db, 1, 'review', { status: 'kliknuto' }, 'system', '2026-12-07T10:31:00Z');
  await jobs.logEvent(db, 1, 'review_click', { site: 'google' }, 'system', '2026-12-07T10:32:00Z');
  await jobs.logEvent(db, 1, 'note', { text: '<img src=x onerror=alert(1)>' }, 'admin', '2026-12-07T10:33:00Z');
  raw.exec(`INSERT INTO job_events (job_id, type, payload, created_at) VALUES (1, 'unknown', 'invalid json', '2026-12-07T10:34:00Z')`);
  const before = raw.prepare('SELECT total_changes() AS n').get().n;
  const items = await timeline.loadTimeline(db, 1);
  assert.deepEqual(Array.from(items, (item) => item.type), ['outgoing', 'incoming', 'event', 'event', 'event', 'event', 'event']);
  assert.equal(items[1].text, full);
  assert.match(items[1].label, /Dotaz/);
  assert.equal(items[2].text, 'Nová poptávka → Ztraceno · Cena');
  assert.equal(items[3].text, 'Hodnocení: kliknuto');
  assert.equal(items[4].text, 'Proklik · google');
  assert.equal(items[5].text, '<img src=x onerror=alert(1)>');
  assert.match(items[6].text, /invalid json/);
  assert.equal(raw.prepare('SELECT total_changes() AS n').get().n, before);
  assert.equal((await timeline.loadTimeline(db, 999)).length, 0);
});

test('osa: shodné časy mají stabilní pořadí, interní zprávy a koncepty jsou rozlišitelné', () => {
  const at = '2026-12-07T10:00:00Z';
  const messages = [10, 2].map((id) => ({ id, direction: 'internal', kind: 'koncept', body_text: 'text', created_at: at }));
  const items = timeline.buildTimeline(messages, [{ id: 1, type: 'review', payload: '[]', created_at: at }]);
  assert.deepEqual(Array.from(items, (item) => item.key), ['event-1', 'message-2', 'message-10']);
  assert.equal(items[1].type, 'internal');
  assert.equal(items[1].label, 'Koncept');
  assert.deepEqual(messages.map((message) => message.id), [10, 2]);
});

test('Čeká na nás: koncept, chyba ani interní zpráva nenahradí poslední skutečnou zprávu', async (t) => {
  const { db, raw } = freshDb(t);
  assert.equal(timeline.waitingForUs(null), false);
  assert.equal(timeline.waitingForUs({ direction: 'in', kind: 'odpoved', status: 'ok' }), true);
  assert.equal(timeline.waitingForUs({ direction: 'in', kind: 'odpoved', status: 'error' }), false);
  await jobs.recordMessage(db, incoming());
  for (const [kind, status] of [['odpoved', 'error'], ['koncept', 'ok']]) {
    await jobs.recordMessage(db, incoming({ direction: 'out', kind, status, messageId: `<${kind}@example.cz>`, at: '2026-12-07T11:00:00Z' }));
  }
  raw.exec(`INSERT INTO messages (job_id, direction, kind, created_at) VALUES (1, 'internal', 'interni', '2026-12-07T12:00:00Z')`);
  let list = await timeline.listJobs(db);
  assert.equal(list[0].id, 1);
  assert.equal(list[0].waiting, 1);
  assert.equal(list[0].last_direction, 'in');
  assert.equal(list[0].last_message_at, '2026-12-07T10:00:00Z');
  await jobs.recordMessage(db, incoming({ direction: 'out', messageId: '<sent@example.cz>', at: '2026-12-07T11:30:00Z' }));
  list = await timeline.listJobs(db);
  assert.equal(list.find((job) => job.id === 1).waiting, 0);
  assert.equal(list.find((job) => job.id === 1).last_direction, 'out');
  assert.equal(list.find((job) => job.id === 2).last_message_at, null);
  await jobs.recordMessage(db, incoming({ messageId: '<next@example.cz>', at: '2026-12-07T12:31:00+01:00' }));
  assert.equal((await timeline.listJobs(db))[0].waiting, 1);
});

test('seznam nejdřív řadí čekající zakázky a teprve poté uplatní limit', async (t) => {
  const { db, raw } = freshDb(t);
  const insert = raw.prepare(`INSERT INTO jobs (created_at, updated_at) VALUES ('2026-12-07', '2026-12-07')`);
  for (let i = 0; i < timeline.JOB_LIST_LIMIT + 10; i++) insert.run();
  await jobs.recordMessage(db, incoming({ at: '2026-01-01' }));
  const list = await timeline.listJobs(db);
  assert.equal(list.length, timeline.JOB_LIST_LIMIT);
  assert.equal(list[0].id, 1);
});

test('filtry zakázek: všechny stavy, čekání podle poslední skutečné zprávy a počty', async (t) => {
  const { db, raw } = freshDb(t);
  raw.exec('DELETE FROM jobs');
  const insert = raw.prepare("INSERT INTO jobs (id, customer_id, title, stage, created_at, updated_at) VALUES (?, 1, ?, ?, '2026-12-01', '2026-12-07')");
  pipeline.STAGES.forEach((stage, i) => insert.run(i + 1, stage, stage));
  const idFor = (stage) => pipeline.STAGES.indexOf(stage) + 1;
  for (const stage of ['poptavka', 'hotovo', 'odmitnuto']) {
    await jobs.recordMessage(db, incoming({ jobId: idFor(stage), messageId: `<${stage}@test.cz>` }));
  }
  await jobs.recordMessage(db, incoming({ direction: 'out', status: 'error', at: '2026-12-08', messageId: '<failed@test.cz>' }));
  await jobs.recordMessage(db, incoming({ direction: 'out', kind: 'koncept', at: '2026-12-08', messageId: '<draft@test.cz>' }));
  const expected = {
    aktivni: pipeline.ACTIVE_STAGES, ceka: ['poptavka', 'hotovo', 'odmitnuto'],
    odeslane: ['odeslano', 'jednani'], realizovane: pipeline.REALIZED_STAGES,
    ztracene: ['odmitnuto'], vse: pipeline.STAGES,
  };
  const before = raw.prepare('SELECT total_changes() AS n').get().n;
  const counts = await timeline.countJobs(db);
  for (const [filter, stages] of Object.entries(expected)) {
    const list = await timeline.listJobs(db, { filter });
    assert.deepEqual(Array.from(list, (job) => job.stage).sort(), Array.from(stages).sort());
    assert.equal(counts[filter], stages.length);
  }
  assert.equal((await timeline.listJobs(db)).length, pipeline.ACTIVE_STAGES.length);
  for (const invalid of ['neexistuje', '__proto__', 'constructor', "' OR 1=1 --"]) {
    assert.equal(timeline.jobFilter(invalid), 'aktivni');
    assert.equal((await timeline.listJobs(db, { filter: invalid })).length, pipeline.ACTIVE_STAGES.length);
  }
  assert.equal(raw.prepare('SELECT total_changes() AS n').get().n, before);
});

test('hledání zakázek: klient, název, adresa, kombinace s filtrem a doslovné SQL znaky', async (t) => {
  const { db, raw } = freshDb(t);
  raw.exec("UPDATE jobs SET site_address = 'Brno, Hlavní 10' WHERE id = 1; UPDATE jobs SET stage = 'odmitnuto' WHERE id = 2;");
  const ids = async (q, filter = 'vse') => Array.from(await timeline.listJobs(db, { filter, q }), (job) => job.id);
  assert.deepEqual(await ids('  aNNa  '), [2, 1]);
  assert.deepEqual(await ids('Dům'), [1]);
  assert.deepEqual(await ids('Brno'), [1]);
  assert.deepEqual(await ids('Chata', 'aktivni'), []);
  assert.deepEqual(await ids('Chata', 'ztracene'), [2]);
  for (const q of ["' OR 1=1 --", '%', '_']) assert.deepEqual(await ids(q), []);
  raw.prepare('UPDATE jobs SET title = ? WHERE id = 1').run("100%_ ' OR 1=1 --");
  for (const q of ["' OR 1=1 --", '%', '_']) assert.deepEqual(await ids(q), [1]);
  const counts = await timeline.countJobs(db, '  Chata  ');
  assert.deepEqual({ ...counts }, { aktivni: 0, ceka: 0, odeslane: 0, realizovane: 0, ztracene: 1, vse: 1 });
});

test('počty nejsou omezené limitem seznamu; filtr a hledání se uplatní před limitem', async (t) => {
  const { db, raw } = freshDb(t);
  const insert = raw.prepare("INSERT INTO jobs (title, stage, created_at, updated_at) VALUES ('Archiv', 'hotovo', '2026-12-08', '2026-12-08')");
  for (let i = 0; i < timeline.JOB_LIST_LIMIT + 10; i++) insert.run();
  assert.equal((await timeline.listJobs(db, { filter: 'vse' })).length, timeline.JOB_LIST_LIMIT);
  assert.equal((await timeline.countJobs(db)).vse, timeline.JOB_LIST_LIMIT + 12);
  assert.deepEqual(Array.from(await timeline.listJobs(db), (job) => job.id), [2, 1]);
  assert.deepEqual(Array.from(await timeline.listJobs(db, { filter: 'vse', q: 'Dům' }), (job) => job.id), [1]);
});

test('hlavičky: Re předmět, In-Reply-To poslední příchozí zprávy a celý řetězec References', () => {
  const headers = conversation.replyHeaders({ message_id: '<last@example.cz>', in_reply_to: '<previous@example.cz>', references_ids: '<root@example.cz> <previous@example.cz> <root@example.cz>', subject: 'Odp: Re: Sanace domu' });
  assert.equal(headers.subject, 'Re: Sanace domu');
  assert.equal(headers.inReplyTo, '<last@example.cz>');
  assert.equal(headers.references, '<root@example.cz> <previous@example.cz> <last@example.cz>');
  const invalid = conversation.replyHeaders({ message_id: '<x>\r\nBcc: other@example.cz', in_reply_to: null, references_ids: 'invalid', subject: '\r\n' });
  assert.equal(invalid.inReplyTo, null);
  assert.equal(invalid.references, null);
  assert.equal(invalid.subject, 'Re: Zakázka');
  const web = conversation.replyHeaders({ message_id: null, in_reply_to: null, references_ids: null, subject: 'Poptávka z webu' });
  assert.equal(web.inReplyTo, null);
  assert.equal(web.subject, 'Re: Poptávka z webu');
  const long = conversation.replyHeaders({ message_id: '<last@example.cz>', references_ids: Array.from({ length: 60 }, (_, i) => `<${i}@example.cz>`).join(' '), subject: 'a'.repeat(500) });
  assert.equal(long.references.split(' ').length, 20);
  assert.ok(long.references.endsWith('<last@example.cz>'));
  assert.ok(long.subject.length <= 204);
});

test('odeslání přes nahrazený transport: bezpečný text, poslední příchozí zpráva a záznam do téhož vlákna', async (t) => {
  const { db, raw } = freshDb(t);
  await jobs.recordMessage(db, incoming({ references: '<root@example.cz>' }));
  const id = await jobs.recordMessage(db, incoming({ messageId: '<latest@example.cz>', inReplyTo: '<incoming@example.cz>', references: '<root@example.cz> <incoming@example.cz>', at: '2026-12-07T11:00:00Z' }));
  const body = 'Dobrý den,\n<script>alert("x")</script> & děkujeme.';
  let calls = 0;
  await conversation.sendJobReply(db, { jobId: 1, incomingId: id, body, actor: 'admin@example.cz' }, async (mail) => {
    calls++;
    assert.equal(mail.to, 'anna@example.cz');
    assert.equal(mail.inReplyTo, '<latest@example.cz>');
    assert.equal(mail.references, '<root@example.cz> <incoming@example.cz> <latest@example.cz>');
    assert.equal(mail.subject, 'Re: Sanace domu');
    assert.deepEqual({ ...mail.audit }, { kind: 'odpoved', sentBy: 'admin@example.cz', jobId: 1, customerId: 1 });
    assert.ok(!mail.html.includes('<script>'));
    assert.match(mail.html, /&lt;script&gt;/);
    assert.match(mail.html, /&amp; děkujeme/);
    return { messageId: '<sent@example.cz>' };
  });
  assert.equal(calls, 1);
  const sent = raw.prepare(`SELECT * FROM messages WHERE direction = 'out'`).get();
  assert.equal(sent.body_text, body);
  assert.equal(sent.created_by, 'admin@example.cz');
  assert.equal(sent.in_reply_to, '<latest@example.cz>');
  assert.equal(sent.references_ids, '<root@example.cz> <incoming@example.cz> <latest@example.cz>');
  assert.equal(sent.thread_id, raw.prepare('SELECT thread_id FROM messages WHERE id = ?').get(id).thread_id);
  assert.equal((await timeline.listJobs(db)).find((job) => job.id === 1).waiting, 0);
});

test('validace a selhání transportu nikdy nezapíší odchozí zprávu', async (t) => {
  const { db, raw } = freshDb(t);
  const id = await jobs.recordMessage(db, incoming());
  let calls = 0;
  const send = async () => { calls++; throw new Error('SMTP nedostupné'); };
  const input = { jobId: 1, incomingId: id, body: 'Odpověď', actor: 'admin' };
  for (const body of ['', ' ', 'x'.repeat(conversation.MAX_MESSAGE_CHARS + 1), '\0']) {
    await assert.rejects(conversation.sendJobReply(db, { ...input, body }, send), /text odpovědi/);
  }
  await assert.rejects(conversation.sendJobReply(db, { ...input, jobId: 999 }, send), /neexistuje/);
  await assert.rejects(conversation.sendJobReply(db, { ...input, jobId: 2 }, send), /příchozí zprávu/);
  await assert.rejects(conversation.sendJobReply(db, { ...input, incomingId: id + 1 }, send), /nová zpráva/);
  assert.equal(calls, 0);
  await assert.rejects(conversation.sendJobReply(db, input, send), /SMTP nedostupné/);
  assert.equal(calls, 1);
  raw.prepare('UPDATE messages SET from_email = ? WHERE id = ?').run('anna@example.cz\r\nBcc:x@x.cz', id);
  await assert.rejects(conversation.sendJobReply(db, input, send), /platný e-mail/);
  assert.equal(calls, 1);
  assert.equal(raw.prepare(`SELECT count(*) AS n FROM messages WHERE direction = 'out'`).get().n, 0);
});

test('detail podkladů: soubory nabídek i nepřevzaté přílohy zpráv, bez duplicit a bez zápisů', async (t) => {
  const { db, raw } = freshDb(t);
  const message = await jobs.recordMessage(db, incoming());
  raw.exec(`INSERT INTO quotes (id, job_id, client_name, created_at, updated_at) VALUES (1, 1, 'Anna', '2026-12-01', '2026-12-01');
    INSERT INTO quote_files (id, quote_id, r2_key, filename, content_type, size, created_at) VALUES (1, 1, 'prilohy/plan.pdf', 'Plán.pdf', 'application/pdf', 100, '2026-12-01');`);
  const attachment = raw.prepare(`INSERT INTO mail_attachments (mail_key, idx, r2_key, filename, content_type, size, message_id, file_id, created_at) VALUES (?, ?, ?, ?, 'application/pdf', 100, ?, ?, '2026-12-07')`);
  attachment.run('mail', 1, 'prilohy/plan.pdf', 'Plán.pdf', message, 1);
  attachment.run('mail', 2, 'prilohy/new.pdf', 'Nový.pdf', message, null);
  attachment.run('mail', 3, 'prilohy/deleted.pdf', 'Smazaný.pdf', message, 999);
  const before = raw.prepare('SELECT total_changes() AS n').get().n;
  const result = await detail.getJobDetail(db, 1);
  assert.equal(result.job.customer_name, 'Anna');
  assert.equal(result.quotes.length, 1);
  assert.deepEqual(Array.from(result.files, (file) => file.filename), ['Plán.pdf', 'Nový.pdf']);
  assert.equal((await detail.getJobDetail(db, 2)).files.length, 0);
  assert.equal(await detail.getJobDetail(db, 999), null);
  assert.equal(raw.prepare('SELECT total_changes() AS n').get().n, before);
});

test('server action: bez administrátora se nečte DB ani neposílá e-mail', async () => {
  const actions = load('src/app/sprava/zakazky/actions.ts', {
    'next/cache': { revalidatePath() { assert.fail('Bez přihlášení se nesmí invalidovat cache'); } },
    '@/lib/db': { getDB() { assert.fail('Bez přihlášení se nesmí číst DB'); } },
    '@/lib/mailer': { sendWebMail() { assert.fail('Bez přihlášení se nesmí odesílat'); } },
    '@/lib/quotes/conversation': conversation,
    '../nabidky/actions': {},
    './auth': { requireAdmin: async () => { throw new Error('Nemáte oprávnění.'); } },
  });
  const result = await actions.replyAction(null, new FormData());
  assert.equal(result.ok, false);
  assert.equal(result.message, 'Nemáte oprávnění.');
});

test('worker: References dorazí do SMTP a preview stále přesměruje poštu; transport je nahrazený', async () => {
  const sent = [];
  const mailbox = load('quotes-worker/src/mailbox.ts', {
    imapflow: {},
    'worker-mailer': { WorkerMailer: { send: async (_config, options) => { sent.push(options); } } },
    './env': { mailboxConfigured: () => true },
    './util': { htmlToText: (html) => html },
  });
  const worker = load('quotes-worker/src/index.ts', {
    './mailbox': mailbox,
    './langfuse': { withTrace: (_env, _options, fn) => fn(), flushLangfuse: async () => {} },
    './generate': { UserError: class UserError extends Error {} },
  }).default;
  const env = { ENVIRONMENT: 'preview', MAILBOX_USER: 'mailbox@example.cz', MAIL_REDIRECT_TO: 'test@example.cz' };
  const ctx = { waitUntil() {} };
  const mail = { to: 'anna@example.cz', subject: 'Re: Sanace domu', html: '<p>Odpověď</p>', inReplyTo: '<last@example.cz>', references: '<root@example.cz> <last@example.cz>', saveToSent: false };
  const request = (body) => new Request('https://quotes.internal/mail/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const response = await worker.fetch(request(mail), env, ctx);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.ok(result.messageId);
  assert.equal(sent[0].to, 'test@example.cz');
  assert.equal(sent[0].subject, '[TEST → anna@example.cz] Re: Sanace domu');
  assert.equal(sent[0].headers['In-Reply-To'], '<last@example.cz>');
  assert.equal(sent[0].headers.References, '<root@example.cz> <last@example.cz>');
  assert.equal(sent[0].headers['Message-ID'], result.messageId);
  for (const references of ['<last@example.cz>\r\nBcc: other@example.cz', 'invalid', 12, 'x'.repeat(8001)]) {
    assert.equal((await worker.fetch(request({ ...mail, references }), env, ctx)).status, 400);
  }
  assert.equal(sent.length, 1);
  assert.equal((await worker.fetch(request({ ...mail, references: undefined }), { ...env, ENVIRONMENT: 'production' }, ctx)).status, 200);
  assert.equal(sent[1].to, 'anna@example.cz');
  assert.equal(sent[1].headers.References, '<last@example.cz>');
});
