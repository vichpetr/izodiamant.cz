import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import * as zod from 'zod';

function load(path, modules = {}, globals = {}) {
  const source = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const context = {
    exports: {}, require: (m) => modules[m], console: { warn() {}, error() {} },
    Date, Error, crypto, btoa, Uint8Array, Response, URL, ...globals,
  };
  vm.runInNewContext(source, context);
  return context.exports;
}

const auditModule = load('src/lib/quotes/emailAudit.ts');
const pipeline = load('src/lib/quotes/pipeline.ts');
const jobs = load('src/lib/quotes/jobs.ts', { './pipeline': pipeline });
const reviews = load('src/lib/quotes/reviews.ts', {
  './pipeline': pipeline, './jobs': jobs, './reviewLink': load('src/lib/quotes/reviewLink.ts'),
  './model': { QUOTE_AUTHOR: { name: 'Václav Ropek', company: 'IZODIAMANT' } },
});
const schema = readFileSync('db/schema.sql', 'utf8');
const migration = readFileSync('db/migrations/2026-12-09-email-log-kind.sql', 'utf8');

function setup(t, { migrated = false } = {}) {
  const raw = new DatabaseSync(':memory:');
  t.after(() => raw.close());
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(migrated ? schema.replace(/^  (kind TEXT|job_id INTEGER),[^\n]*email-log-kind.sql\n/gm, '') : schema);
  if (migrated) raw.exec(migration);
  const db = {
    prepare(sql) {
      const stmt = raw.prepare(sql);
      return { bind: (...v) => ({
        first: async () => stmt.get(...v) ?? null,
        all: async () => ({ results: stmt.all(...v) }),
        run: async () => {
          const r = stmt.run(...v);
          return { meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } };
        },
      }) };
    },
  };
  raw.exec(`INSERT INTO customers (name, email, source, created_at) VALUES ('Anna', 'anna@example.cz', 'manual', '2026-01-01');
    INSERT INTO jobs (customer_id, stage, source, realized_at, created_at, updated_at)
    VALUES (1, 'hotovo', 'manual', '2026-01-02', '2026-01-01', '2026-01-02');`);
  const sent = [];
  const copies = [];
  let smtpError = null;
  let imapError = null;
  const mailbox = load('quotes-worker/src/mailbox.ts', {
    imapflow: { ImapFlow: class {
      async connect() { if (imapError) throw imapError; }
      async list() { return []; }
      async append(...args) { copies.push(args); }
      async logout() {}
    } },
    'worker-mailer': {
      Email: class { getEmailData() { return 'MIME\r\n.\r\n'; } },
      WorkerMailer: { async send(_config, options) { if (smtpError) throw smtpError; sent.push(options); } },
    },
    './env': load('quotes-worker/src/env.ts'),
    './util': load('quotes-worker/src/util.ts'),
  });
  const env = {
    DB: db, ENVIRONMENT: 'production', SEND_ENABLED: 'true', MAILBOX_USER: 'info@izodiamant.cz',
    MAILBOX_PASSWORD: 'test-password', MAILBOX_SENDER_NAME: 'IZODIAMANT', SENT_FOLDER: '', DRAFTS_FOLDER: '',
  };
  return {
    raw, db, env, mailbox, sent, copies,
    failSmtp: (error) => { smtpError = error; }, failImap: (error) => { imapError = error; },
    logs: () => raw.prepare('SELECT * FROM email_log ORDER BY id').all(),
  };
}

const mail = { to: 'anna@example.cz', subject: 'Zpráva', text: 'Dobrý den', html: '<p>Dobrý den</p>' };
const audit = { kind: 'nabidka', sentBy: 'admin@example.cz', customerId: 1, jobId: 1 };

for (const migrated of [false, true]) {
  for (const method of ['sendMail', 'sendTransactional']) {
    test(`${method}: úspěch a chyba nad ${migrated ? 'migrovanou' : 'novou'} DB, každý pokus právě jednou`, async (t) => {
      const s = setup(t, { migrated });
      const result = await s.mailbox[method](s.env, mail, audit);
      const [row] = s.logs();
      assert.equal(s.sent.length, 1);
      assert.equal(s.copies.length, 1);
      assert.equal(row.status, 'sent');
      assert.equal(row.resend_id, result.messageId);
      assert.equal(row.kind, 'nabidka');
      assert.equal(row.customer_id, 1);
      assert.equal(row.job_id, 1);
      assert.equal(row.sent_by, audit.sentBy);
      assert.equal(row.error, null);
      assert.ok(Number.isFinite(Date.parse(row.sent_at)));
      const error = new Error('SMTP odmítlo příjemce');
      s.failSmtp(error);
      await assert.rejects(s.mailbox[method](s.env, mail, audit), (err) => err === error);
      assert.equal(s.logs().length, 2);
      const failed = s.logs()[1];
      assert.equal(failed.status, 'error');
      assert.equal(failed.error, error.message);
      assert.equal(failed.resend_id, null);
      assert.equal(failed.to_email, mail.to);
      assert.equal(failed.kind, audit.kind);
      assert.equal(failed.sent_by, audit.sentBy);
      assert.equal(failed.customer_id, 1);
      assert.equal(failed.job_id, 1);
    });
  }
}

for (const method of ['sendMail', 'sendTransactional']) {
  test(`${method}: výpadek D1 nezmění úspěch ani původní chybu SMTP`, async (t) => {
    const s = setup(t);
    s.raw.exec('DROP TABLE email_log');
    const result = await s.mailbox[method](s.env, mail, audit);
    assert.equal(result.messageId, s.sent[0].headers['Message-ID']);
    const error = new Error('SMTP nedostupné');
    s.failSmtp(error);
    await assert.rejects(s.mailbox[method](s.env, mail, audit), (err) => err === error);
  });
}

test('preview: audit obsahuje původní adresu a předmět, SMTP testovací adresu', async (t) => {
  const s = setup(t);
  s.env.ENVIRONMENT = 'preview';
  s.env.MAIL_REDIRECT_TO = 'test@example.cz';
  await s.mailbox.sendMail(s.env, mail, audit);
  assert.equal(s.sent[0].to, 'test@example.cz');
  assert.match(s.sent[0].subject, /TEST/);
  assert.equal(s.logs()[0].to_email, mail.to);
  assert.equal(s.logs()[0].subject, mail.subject);
});

test('bez metadat se úspěch i chyba zapíší jako web s prázdným typem', async (t) => {
  const s = setup(t);
  await s.mailbox.sendTransactional(s.env, { ...mail, saveToSent: false });
  s.failSmtp('SMTP error');
  await assert.rejects(s.mailbox.sendTransactional(s.env, mail), (err) => err === 'SMTP error');
  assert.equal(s.copies.length, 0);
  for (const row of s.logs()) {
    assert.equal(row.sent_by, 'web');
    assert.equal(row.kind, null);
    assert.equal(row.job_id, null);
    assert.equal(row.customer_id, null);
  }
  assert.equal(s.logs()[1].error, 'SMTP error');
});

test('chyba kopie do Odeslaných nezmění audit na chybu, koncept nevytvoří audit', async (t) => {
  const s = setup(t);
  await s.mailbox.saveDraft(s.env, mail);
  assert.equal(s.logs().length, 0);
  assert.equal(s.sent.length, 0);
  s.failImap(new Error('IMAP nedostupné'));
  await s.mailbox.sendMail(s.env, mail, audit);
  assert.equal(s.logs().length, 1);
  assert.equal(s.logs()[0].status, 'sent');
});

test('vypnuté odesílání nabídky se zapíše jako chyba, transakční pošta dál odchází', async (t) => {
  const s = setup(t);
  s.env.SEND_ENABLED = 'false';
  await assert.rejects(s.mailbox.sendMail(s.env, mail, audit), /SEND_ENABLED/);
  await s.mailbox.sendTransactional(s.env, mail, { ...audit, kind: 'potvrzeni' });
  assert.deepEqual(s.logs().map((r) => r.status), ['error', 'sent']);
  assert.equal(s.sent.length, 1);
});

for (const actor of ['admin@example.cz', null]) {
  test(`poděkování (${actor ?? 'system'}): jediný audit a jeden pokus i při UNION s historií`, async (t) => {
    const s = setup(t);
    await reviews.sendReviewRequest(s.db, 1, (m) => s.mailbox.sendTransactional(s.env, m, m.audit), actor);
    assert.equal(s.logs().length, 1);
    const row = s.logs()[0];
    assert.equal(row.kind, 'podekovani');
    assert.equal(row.sent_by, actor ?? 'system');
    assert.equal(row.customer_id, 1);
    assert.equal(row.job_id, 1);
    const message = s.raw.prepare("SELECT * FROM messages WHERE kind = 'podekovani'").get();
    assert.equal(message.message_id, row.resend_id);
    const later = new Date(Date.now() + 7 * 86_400_000);
    assert.equal((await reviews.dueReviewRequests(s.db, later))[0].attempt, 2);
    s.raw.exec("DELETE FROM messages WHERE kind = 'podekovani'");
    assert.equal((await reviews.dueReviewRequests(s.db, later))[0].attempt, 2, 'audit pokryje selhání zápisu historie');
  });
}

test('ostatní typy a chyby neblokují první poděkování; poděkování patří jen své zakázce', async (t) => {
  const s = setup(t);
  for (const kind of auditModule.EMAIL_KINDS.filter((k) => k !== 'podekovani')) {
    await s.mailbox.sendTransactional(s.env, mail, { ...audit, kind });
  }
  s.failSmtp(new Error('SMTP error'));
  await assert.rejects(s.mailbox.sendTransactional(s.env, mail, { ...audit, kind: 'podekovani' }));
  s.failSmtp(null);
  await s.mailbox.sendTransactional(s.env, mail, { ...audit, kind: 'podekovani', jobId: 2 });
  assert.equal((await reviews.dueReviewRequests(s.db))[0].attempt, 1);
});

test('validace audit: všechny typy, null ID, bezpečná celá kladná ID a délka odesílatele', () => {
  for (const kind of auditModule.EMAIL_KINDS) assert.equal(auditModule.isEmailAudit({ ...audit, kind }), true);
  assert.equal(auditModule.isEmailAudit({ ...audit, customerId: null, jobId: null, sentBy: 'x'.repeat(254) }), true);
  for (const invalid of [null, [], 'x', {}, { ...audit, kind: 'koncept' }, { ...audit, sentBy: 1 }, { ...audit, sentBy: 'x'.repeat(255) }]) {
    assert.equal(auditModule.isEmailAudit(invalid), false);
  }
  for (const value of [-1, 0, 1.5, '1', false, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(auditModule.isEmailAudit({ ...audit, customerId: value }), false);
    assert.equal(auditModule.isEmailAudit({ ...audit, jobId: value }), false);
  }
});

function workerFor(mailbox, modules = {}) {
  return load('quotes-worker/src/index.ts', {
    './mailbox': mailbox,
    './generate': { UserError: class extends Error {} },
    '../../src/lib/quotes/emailAudit': auditModule,
    './langfuse': { withTrace: (_env, _input, fn) => fn(), flushLangfuse: async () => {}, currentTrace: () => null },
    ...modules,
  }).default;
}

test('POST /mail/send: předá metadata do transportu, bez audit také odešle, neplatná metadata odmítne', async (t) => {
  const s = setup(t);
  const worker = workerFor(s.mailbox);
  const request = (body) => worker.fetch(new Request('https://worker/mail/send', { method: 'POST', body: JSON.stringify(body) }), s.env, { waitUntil() {} });
  assert.equal((await request({ ...mail, audit })).status, 200);
  assert.equal((await request(mail)).status, 200);
  for (const invalid of [null, { ...audit, kind: 'draft' }, { ...audit, sentBy: 'x'.repeat(255) }, { ...audit, jobId: 0 }, { ...audit, customerId: 1.1 }]) {
    assert.equal((await request({ ...mail, audit: invalid })).status, 400);
  }
  assert.equal(s.logs().length, 2);
  assert.equal(s.logs()[0].kind, 'nabidka');
  assert.equal(s.logs()[1].kind, null);
});

test('migrace zachová historický audit s prázdným typem a zakázkou', (t) => {
  const raw = new DatabaseSync(':memory:');
  t.after(() => raw.close());
  raw.exec(schema.replace(/^  (kind TEXT|job_id INTEGER),[^\n]*email-log-kind.sql\n/gm, ''));
  raw.exec(`INSERT INTO email_log (to_email, subject, status, sent_by, sent_at) VALUES ('anna@example.cz', 'Děkujeme', 'sent', 'admin', '2026-01-03')`);
  raw.exec(migration);
  const row = raw.prepare('SELECT * FROM email_log').get();
  assert.equal(row.subject, 'Děkujeme');
  assert.equal(row.kind, null);
  assert.equal(row.job_id, null);
});

test('odeslání nabídky z API předá typ i vazby, koncepty ani zde audit nevytvářejí', async (t) => {
  const s = setup(t);
  const quote = { id: 1, customer_id: 1, job_id: 1, client_email: mail.to, number: 'NAB-1', email_subject: mail.subject, email_body: mail.text, pdf_key: 'pdf' };
  const worker = workerFor(s.mailbox, {
    '../../src/lib/quotes/model': { versionFilename: () => 'nabidka.pdf' },
    '../../src/lib/quotes/jobs': { bestEffort: async () => null },
    './db': { getQuote: async () => quote, logQuoteMessage: async () => {}, updateQuote: async () => {} },
    './generate': { UserError: class extends Error {}, emailVersion: async () => null },
  });
  s.env.BUCKET = { get: async () => ({ arrayBuffer: async () => new ArrayBuffer(0) }) };
  const request = (action) => worker.fetch(new Request(`https://worker/quotes/1/${action}`, {
    method: 'POST', headers: { 'X-Admin-Email': audit.sentBy },
  }), s.env, { waitUntil() {} });
  assert.equal((await request('draft')).status, 200);
  assert.equal(s.logs().length, 0);
  assert.equal((await request('send')).status, 200);
  s.failSmtp(new Error('SMTP nedostupné'));
  assert.equal((await request('send')).status, 400);
  assert.equal(s.logs().length, 2);
  for (const row of s.logs()) {
    assert.equal(row.kind, 'nabidka');
    assert.equal(row.sent_by, audit.sentBy);
    assert.equal(row.customer_id, 1);
    assert.equal(row.job_id, 1);
  }
});

test('připomínka předá typ i vazby při úspěchu a chybě; koncept je bez auditu', async (t) => {
  const s = setup(t);
  const followup = load('quotes-worker/src/followup.ts', {
    '../../src/lib/quotes/model': { QUOTE_AUTHOR: { name: 'Václav Ropek' } },
    './mailbox': s.mailbox,
    './env': load('quotes-worker/src/env.ts'),
    './generate': { UserError: class extends Error {} },
    './db': { logQuoteMessage: async () => {} },
    '../../src/lib/quotes/jobs': { bestEffort: async () => null },
  });
  const quote = { id: 1, customer_id: 1, job_id: 1, client_email: mail.to };
  const input = { kind: 'pripominka1', subject: mail.subject, body: mail.text, mode: 'send' };
  await followup.sendFollowUp(s.env, quote, { ...input, mode: 'draft' }, audit.sentBy);
  assert.equal(s.logs().length, 0);
  await followup.sendFollowUp(s.env, quote, input, audit.sentBy);
  s.failSmtp(new Error('SMTP nedostupné'));
  await assert.rejects(followup.sendFollowUp(s.env, quote, input, audit.sentBy), /SMTP nedostupné/);
  await s.env.DB.prepare(`INSERT INTO email_optouts (email_norm, source, created_at) VALUES (lower(trim(?)), 'odkaz', '2026-12-01')`).bind(mail.to).run();
  await assert.rejects(followup.sendFollowUp(s.env, quote, input, audit.sentBy), /odhlásil/);
  assert.equal(s.logs().length, 2);
  for (const row of s.logs()) {
    assert.equal(row.kind, 'pripominka');
    assert.equal(row.sent_by, audit.sentBy);
    assert.equal(row.customer_id, 1);
    assert.equal(row.job_id, 1);
  }
});

test('formulář zapíše zvlášť upozornění a potvrzení; chyba potvrzení neztratí poptávku', async (t) => {
  const s = setup(t);
  let leads = 0;
  let failConfirmation = false;
  const route = load('src/app/api/send/route.ts', {
    'next/server': { NextResponse: { json: Response.json } },
    zod,
    '@/lib/db': { insertLead: async () => { leads++; } },
    '@/lib/mailer': { isMailerAvailable: () => true, sendWebMail: async (m) => {
      s.failSmtp(m.audit.kind === 'potvrzeni' && failConfirmation ? new Error('SMTP potvrzení selhalo') : null);
      return s.mailbox.sendTransactional(s.env, m, m.audit);
    } },
    '@/lib/quotes/webLead': { sanitizeAttribution: () => null, calculatorSpec: () => null },
  }, { process: { env: {} } });
  const request = () => route.POST(new Request('https://web/api/send', { method: 'POST', body: JSON.stringify({
    name: 'Anna', email: mail.to, phone: '777123456', material: 'kontakt', message: 'Poptávám sanaci',
  }) }));
  assert.equal((await request()).status, 200);
  failConfirmation = true;
  assert.equal((await request()).status, 200);
  assert.equal(leads, 2);
  assert.deepEqual(s.logs().map((r) => [r.kind, r.status, r.sent_by]), [
    ['poptavka', 'sent', 'web'], ['potvrzeni', 'sent', 'web'],
    ['poptavka', 'sent', 'web'], ['potvrzeni', 'error', 'web'],
  ]);
});

test('Audit log vykreslí všechny české typy, odkaz na zakázku i escapovaný text chyby', async () => {
  const rows = [...auditModule.EMAIL_KINDS, null].map((kind, id) => ({
    id, kind, job_id: id === 0 ? 42 : null, to_email: mail.to, subject: mail.subject,
    status: id === 0 ? 'error' : 'sent', error: '<script>SMTP selhalo</script>', sent_by: 'web', sent_at: '2026-12-09T12:00:00Z',
  }));
  const page = load('src/app/sprava/log/page.tsx', {
    'react/jsx-runtime': jsxRuntime,
    'next/link': ({ href, children, ...props }) => jsxRuntime.jsx('a', { href, ...props, children }),
    'next/navigation': { redirect() { throw new Error('redirect'); } },
    '@/auth': { safeAuth: async () => ({ user: { email: 'admin@example.cz' } }), isAllowed: () => true },
    '@/lib/db': { listEmailLog: async () => rows },
    '../SpravaNav': () => null,
    '@/lib/utils': { cn: (...names) => names.filter(Boolean).join(' ') },
    '../nabidky/ui': { cardCls: '', headingCls: '', titleCls: '' },
    './ActivityOverview': () => null,
  });
  const html = renderToStaticMarkup(await page.default({ searchParams: Promise.resolve({}) }));
  for (const label of ['Typ', 'Nabídka', 'Připomínka', 'Poděkování', 'Odpověď', 'Poptávka z webu', 'Potvrzení']) assert.ok(html.includes(label));
  assert.match(html, /href="\/sprava\/zakazky\/42"/);
  assert.match(html, /&lt;script&gt;SMTP selhalo&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
});
