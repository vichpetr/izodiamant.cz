// Rozesílka, odhlášení a přehled zákazníků (src/lib/quotes/{optout,customers,campaign}.ts)
// proti skutečnému schématu db/schema.sql v SQLite (node:sqlite).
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
  const context = {
    exports: {}, require: (m) => modules[m], console: { warn() {} },
    crypto, btoa, atob, TextEncoder, TextDecoder, Uint8Array, Date, Intl, JSON, Number, Set, Promise, String,
  };
  vm.runInNewContext(source, context);
  return context.exports;
}

const contact = load('src/lib/quotes/contact.ts');
const optout = load('src/lib/quotes/optout.ts', { './contact': contact });
const customers = load('src/lib/quotes/customers.ts');
const reviewsStub = {
  DEFAULT_SALUTATION: 'Dobrý den,',
  normalizeSalutation: (s) => {
    const v = (s ?? '').trim();
    if (!v) return null;
    return /^Dobrý den/.test(v) ? (v.endsWith(',') ? v : `${v},`) : null;
  },
};
const campaign = load('src/lib/quotes/campaign.ts', {
  './model': { QUOTE_AUTHOR: { name: 'Václav Ropek', company: 'IZODIAMANT' }, COMPANY: { phone: '+420 737 017 012' } },
  './contact': contact,
  './reviews': reviewsStub,
  './optout': optout,
});

const SECRET = 'test-secret';
const NOW = new Date('2026-12-18T12:00:00.000Z');

function freshDb() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(readFileSync('db/schema.sql', 'utf8'));
  const db = {
    prepare(sql) {
      const stmt = raw.prepare(sql);
      return {
        bind(...values) {
          return {
            first: async () => stmt.get(...values) ?? null,
            all: async () => ({ results: stmt.all(...values) }),
            run: async () => {
              const r = stmt.run(...values);
              return { meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } };
            },
          };
        },
      };
    },
  };
  return { raw, db };
}

function seed(raw) {
  const at = '2026-03-01T10:00:00.000Z';
  const ins = raw.prepare('INSERT INTO customers (id, name, email, created_at) VALUES (?, ?, ?, ?)');
  ins.run(1, 'Jana Realizovaná', 'jana@example.cz', at);
  ins.run(2, 'Petr Psal', 'petr@example.cz', at);
  ins.run(3, 'Web Bez Odpovědi', 'web@example.cz', at);
  ins.run(5, 'Naplánovaný', 'plan@example.cz', at);
  ins.run(6, 'Jen Psal', 'psal@example.cz', at);
  ins.run(4, 'Starý Zákazník', 'stary@example.cz', '2025-01-01T10:00:00.000Z');
  const job = raw.prepare('INSERT INTO jobs (id, customer_id, stage, realized_at, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  job.run(1, 1, 'hotovo', '2026-10-06', 'email', at, at);
  job.run(2, 1, 'odmitnuto', null, 'email', at, at);
  job.run(3, 2, 'odeslano', null, 'email', at, at);
  job.run(4, 3, 'poptavka', null, 'kalkulacka', at, at);
  job.run(5, 4, 'hotovo', '2025-02-01', 'manual', '2025-01-01T10:00:00.000Z', '2025-02-01T10:00:00.000Z');
  job.run(6, 5, 'realizace', null, 'email', at, at);
  job.run(7, 6, 'podklady', null, 'email', at, at);
  raw.prepare(`INSERT INTO quotes (customer_id, client_name, status, job_id, created_at, updated_at) VALUES (5, 'Naplánovaný', 'prijato', 6, ?, ?)`).run(at, at);
  const msg = raw.prepare('INSERT INTO messages (job_id, direction, kind, match_rule, created_at) VALUES (?, ?, ?, ?, ?)');
  msg.run(3, 'out', 'nabidka', null, '2026-11-02T10:00:00.000Z');
  msg.run(3, 'out', 'koncept', null, '2026-12-01T10:00:00.000Z');
  msg.run(7, 'in', 'odpoved', null, '2026-11-02T10:00:00.000Z');
  msg.run(4, 'in', 'poptavka', 'web', '2026-11-20T10:00:00.000Z');
  msg.run(1, 'out', 'podekovani', null, '2026-10-08T10:00:00.000Z');
}

test('token odhlášení: platný vrátí e-mail, podvržený ne', async () => {
  const token = await optout.optOutToken(' Jana@Example.cz ', SECRET);
  assert.equal(await optout.verifyOptOutToken(token, SECRET), 'jana@example.cz');
  assert.equal(await optout.verifyOptOutToken(token, 'jiny-klic'), null);
  const [, sig] = token.split('.');
  const forged = `${Buffer.from('cizi@example.cz').toString('base64url')}.${sig}`;
  assert.equal(await optout.verifyOptOutToken(forged, SECRET), null);
  assert.equal(await optout.verifyOptOutToken('nesmysl', SECRET), null);
  assert.equal(await optout.optOutToken('jana@example.cz', ''), null);
});

test('odhlášení a jeho zrušení novou poptávkou', async () => {
  const { raw, db } = freshDb();
  seed(raw);
  await optout.optOut(db, 'JANA@example.cz', 'odkaz');
  assert.equal(await optout.isOptedOut(db, 'jana@example.cz'), true);
  const row = raw.prepare('SELECT customer_id, source FROM email_optouts').get();
  assert.equal(row.customer_id, 1);
  await optout.clearOptOut(db, 'jana@example.cz', 'poptavka-web');
  assert.equal(await optout.isOptedOut(db, 'jana@example.cz'), false);
  await optout.optOut(db, 'jana@example.cz', 'hlavicka');
  assert.equal(await optout.isOptedOut(db, 'jana@example.cz'), true);
});

test('přehled: zakázky poptané/vyhrané, komunikace a skupiny A/B', async () => {
  const { raw, db } = freshDb();
  seed(raw);
  await optout.optOut(db, 'petr@example.cz', 'rucne');
  raw.prepare(`INSERT INTO quotes (customer_id, client_name, status, job_id, created_at, updated_at) VALUES (6, 'Jen Psal', 'odeslano', 7, '2025-11-01', '2026-12-01')`).run();
  raw.prepare(`INSERT INTO customers (id, name, email, source, created_at) VALUES (90, 'Domluveno telefonem', 'tel@example.cz', 'manual', '2026-11-01')`).run();
  raw.prepare(`INSERT INTO jobs (customer_id, stage, source, created_at, updated_at) VALUES (90, 'realizace', 'manual', '2026-11-01', '2026-11-01')`).run();
  const rows = await customers.listCustomerOverview(db);
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(customers.segmentOf(by[90], NOW), 'B', 'naplánovaná realizace bez nabídky ve správě');
  assert.equal(by[1].jobs_total, 2);
  assert.equal(by[1].jobs_won, 1);
  assert.equal(by[2].last_talk_at, '2026-11-02T10:00:00.000Z', 'koncept se nepočítá');
  assert.equal(by[2].opted_out, true);
  assert.equal(by[1].review_requested_at, '2026-10-08T10:00:00.000Z');
  assert.equal(by[2].review_requested_at, null);
  assert.equal(by[3].last_talk_at, null, 'samotná poptávka z webu není komunikace');
  assert.equal(by[3].last_activity_at, '2026-11-20T10:00:00.000Z');
  assert.equal(customers.segmentOf(by[1], NOW), 'A');
  assert.equal(customers.segmentOf(by[2], NOW), 'B');
  assert.equal(customers.segmentOf(by[3], NOW), null);
  assert.equal(customers.segmentOf(by[5], NOW), 'B', 'přijatá zakázka před realizací ještě není realizace');
  assert.equal(customers.segmentOf(by[6], NOW), null, 'loňská nabídka, letos jen upravená');
  assert.equal(customers.segmentOf(by[4], NOW), null, 'realizace před víc než rokem');
  assert.equal(customers.segmentOf(by[2], new Date('2027-01-02T20:00:00Z')), 'B', 'nabídka z loňska v lednu nezmizí');
  assert.equal(customers.segmentOf(by[1], NOW, customers.internalEmails('jana@example.cz, x@y.cz')), null, 'interní adresa');
});

test('e-mail rozesílky: oslovení, odstavce, odkaz na odhlášení a escapování', () => {
  const { html, text } = campaign.campaignEmail({ salutation: 'Dobrý den, paní Nováková,', body: 'První <b>odstavec</b>.\n\nDruhý.', optOutUrl: 'https://izodiamant.cz/odhlasit/abc' });
  assert.match(html, /Dobrý den, paní Nováková,/);
  assert.match(html, /První &lt;b&gt;odstavec&lt;\/b&gt;\./);
  assert.match(html, /href="https:\/\/izodiamant.cz\/odhlasit\/abc"/);
  assert.match(html, /obchodní sdělení/);
  assert.match(text, /Odhlášení: https:\/\/izodiamant.cz\/odhlasit\/abc/);
  assert.match(campaign.campaignEmail({ salutation: 'Ahoj', body: 'x', optOutUrl: null }).html, /Dobrý den,/);
});

test('rozesílka: každý dostane e-mail jednou, odhlášený nic, chyba jde zopakovat', async () => {
  const { raw, db } = freshDb();
  seed(raw);
  const id = await campaign.createCampaign(db, {
    name: 'PF', subject: 'Krásné Vánoce', body: 'Text', attachmentName: 'pf.pdf', attachmentB64: 'JVBERi0x',
    recipients: [
      { customerId: 1, email: 'jana@example.cz', name: 'Jana', salutation: 'Dobrý den, paní Jano,' },
      { customerId: 1, email: 'JANA@example.cz', name: 'Jana duplicitně', salutation: null },
      { customerId: 2, email: 'petr@example.cz', name: 'Petr', salutation: null },
    ],
    createdBy: 'admin@example.cz',
  }, NOW);
  const list = await campaign.campaignRecipients(db, id);
  assert.equal(list.length, 2, 'stejný e-mail jen jednou');

  await optout.optOut(db, 'petr@example.cz', 'odkaz');
  const sent = [];
  let fail = true;
  const mailer = async (mail) => {
    if (fail) { fail = false; throw new Error('SMTP nedostupné'); }
    sent.push(mail);
    return { messageId: `<m${sent.length}@x>` };
  };
  const opts = { secret: SECRET, origin: 'https://izodiamant.cz', actor: 'admin@example.cz', now: NOW };

  assert.equal((await campaign.sendCampaignRecipient(db, id, 'jana@example.cz', mailer, opts)).status, 'chyba');
  assert.equal((await campaign.sendCampaignRecipient(db, id, 'jana@example.cz', mailer, opts)).status, 'odeslano');
  assert.equal((await campaign.sendCampaignRecipient(db, id, 'jana@example.cz', mailer, opts)).status, 'odeslano');
  assert.equal(sent.length, 1, 'podruhé už se neposílá');
  assert.equal((await campaign.sendCampaignRecipient(db, id, 'petr@example.cz', mailer, opts)).status, 'odhlasen');
  assert.equal(sent.length, 1);

  const mail = sent[0];
  assert.equal(mail.attachment.filename, 'pf.pdf');
  assert.match(mail.listUnsubscribe, /^https:\/\/izodiamant\.cz\/api\/odhlasit\/.+\..+$/);
  assert.match(mail.html, /Dobrý den, paní Jano,/);
  assert.equal(mail.audit.kind, 'rozesilka');
  const token = mail.listUnsubscribe.split('/').pop();
  assert.equal(await optout.verifyOptOutToken(token, SECRET), 'jana@example.cz');
  assert.equal(raw.prepare('SELECT salutation FROM customers WHERE id = 1').get().salutation, 'Dobrý den, paní Jano,');
});

test('rozesílka: upravené oslovení přepíše uložené, obecné se k prázdnému kontaktu neuloží', async () => {
  const { raw, db } = freshDb();
  seed(raw);
  raw.prepare("UPDATE customers SET salutation = 'Dobrý den, pane Ďurovci,' WHERE id = 1").run();
  const id = await campaign.createCampaign(db, {
    name: 'PF', subject: 'S', body: 'B', attachmentName: null, attachmentB64: null,
    recipients: [
      { customerId: 1, email: 'jana@example.cz', name: 'Ďurovec', salutation: 'Dobrý den, pane Ďurovče,' },
      { customerId: 2, email: 'petr@example.cz', name: 'Petr', salutation: 'Dobrý den,' },
    ],
    createdBy: null,
  }, NOW);
  const opts = { secret: SECRET, origin: 'https://izodiamant.cz', actor: 'a', now: NOW };
  const mailer = async () => ({ messageId: '<m@x>' });
  await campaign.sendCampaignRecipient(db, id, 'jana@example.cz', mailer, opts);
  await campaign.sendCampaignRecipient(db, id, 'petr@example.cz', mailer, opts);
  const saved = (cid) => raw.prepare('SELECT salutation FROM customers WHERE id = ?').get(cid).salutation;
  assert.equal(saved(1), 'Dobrý den, pane Ďurovče,');
  assert.equal(saved(2), null);
});

test('předvyplněný text: v lednu novoroční na právě začatý rok, v prosinci vánoční na příští', () => {
  const january = campaign.greetingPresets(new Date('2027-01-02T19:36:00Z'));
  assert.equal(january.A.name, 'PF 2027 – zákazníci');
  assert.match(january.A.body, /do nového roku 2027/);
  for (const p of [january.A, january.B]) {
    assert.match(p.body, /v roce 2026/);
    assert.doesNotMatch(p.subject + p.body, /Vánoc|2028/);
  }
  const december = campaign.greetingPresets(new Date('2026-12-18T12:00:00Z'));
  assert.match(december.A.body, /Vánoce, hodně zdraví a úspěšný rok 2027/);
  assert.equal(campaign.greetingPresets(new Date('2026-12-31T23:30:00Z')).A.name, 'PF 2027 – zákazníci', 'půlnoc podle Prahy');
});

test('rozesílka bez tajného klíče neodejde', async () => {
  const { raw, db } = freshDb();
  seed(raw);
  const id = await campaign.createCampaign(db, {
    name: 'PF', subject: 'S', body: 'B', attachmentName: null, attachmentB64: null,
    recipients: [{ customerId: 1, email: 'jana@example.cz', name: 'Jana', salutation: null }], createdBy: null,
  });
  await assert.rejects(
    campaign.sendCampaignRecipient(db, id, 'jana@example.cz', async () => ({ messageId: 'x' }), { secret: '', origin: 'https://izodiamant.cz', actor: 'a' }),
    /AUTH_SECRET/,
  );
});
