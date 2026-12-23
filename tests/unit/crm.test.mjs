import assert from 'node:assert/strict';
import test from 'node:test';
import { createDb, createLoader, snapshot } from './helpers/crm.mjs';

const load = createLoader();
const lib = (name) => load(`src/lib/quotes/${name}.ts`);
const { mergeCustomers, mergeJobs } = lib('merge');
const { undo, listUndo, mergedJobTarget } = lib('undo');
const { attachMessages, addNote, customerTimeline, defaultJobFor, listUnassigned, moveMessage } = lib('communication');
const { transitionStage, ACTIVE_STAGES } = lib('pipeline');
const { eventText, listJobs } = lib('timeline');
const { markHandled, setNextStep } = lib('followup');
const { dayAfter, fmtDate, jobSite, matchesSearch, remindAt } = lib('jobList');
const { jobActions } = lib('jobActions');
const { recordMessage, ensureQuoteJob } = lib('jobs');
const { acceptJob } = lib('reviews');
const { reviewJob } = lib('reviewLink');
const { parseJobChoice, planInbound, senderJobs } = lib('matching');

const TABLES = ['customers', 'jobs', 'quotes', 'threads', 'messages', 'quote_files', 'inbox_messages', 'quote_messages'];
const at = '2026-12-10T10:00:00.000Z';

function seed(raw) {
  raw.exec(`INSERT INTO customers (id, name, email, phone, created_at) VALUES (1, 'Anna', 'anna@x.cz', NULL, '${at}'), (2, 'Anna B.', 'anna2@x.cz', '777123456', '${at}');
    INSERT INTO jobs (id, customer_id, title, stage, created_at, updated_at) VALUES (1, 1, 'Dům', 'poptavka', '${at}', '${at}'), (2, 1, 'Dům znovu', 'odeslano', '${at}', '${at}'), (3, 2, 'Chata', 'hotovo', '${at}', '${at}');
    INSERT INTO quotes (id, customer_id, job_id, client_name, status, created_at, updated_at) VALUES (1, 1, 2, 'Anna', 'odeslano', '${at}', '${at}'), (2, 2, 3, 'Anna B.', 'prijato', '${at}', '${at}');
    INSERT INTO threads (id, job_id, status, created_at) VALUES (1, 1, 'open', '${at}'), (2, 2, 'open', '${at}');
    INSERT INTO messages (id, thread_id, job_id, direction, kind, message_id, subject, status, created_at) VALUES
      (1, 1, 1, 'in', 'poptavka', '<a@x>', 'Poptávka', 'ok', '${at}'), (2, 2, 2, 'out', 'nabidka', '<b@x>', 'Nabídka', 'ok', '${at}');`);
}

test('sloučení zakázek: vše na jedné, vyšší stav vyhrává, vrácení obnoví původní data', async (t) => {
  const { raw, db } = createDb(t);
  seed(raw);
  const before = snapshot(raw, TABLES);
  const { undoId } = await mergeJobs(db, 1, 2, 'admin');
  assert.equal(raw.prepare('SELECT count(*) n FROM jobs WHERE customer_id = 1').get().n, 1);
  assert.equal(raw.prepare('SELECT stage FROM jobs WHERE id = 1').get().stage, 'odeslano');
  assert.equal(raw.prepare('SELECT count(*) n FROM messages WHERE job_id = 1').get().n, 2);
  assert.equal(raw.prepare('SELECT job_id FROM quotes WHERE id = 1').get().job_id, 1);
  assert.equal(await mergedJobTarget(db, 2), 1, 'starý odkaz vede na sloučenou zakázku');
  assert.equal((await listUndo(db, { jobId: 1 })).length, 1);
  await undo(db, undoId, 'admin');
  assert.deepEqual(snapshot(raw, TABLES), before);
  await assert.rejects(undo(db, undoId, 'admin'), 'podruhé vrátit nejde');
});

test('sloučit nejde zakázky různých zákazníků ani zakázku se sebou', async (t) => {
  const { raw, db } = createDb(t);
  seed(raw);
  const before = snapshot(raw, TABLES);
  await assert.rejects(mergeJobs(db, 1, 3, 'admin'));
  await assert.rejects(mergeJobs(db, 1, 1, 'admin'));
  assert.deepEqual(snapshot(raw, TABLES), before);
});

test('sloučení zákazníků a jeho vrácení', async (t) => {
  const { raw, db } = createDb(t);
  seed(raw);
  const before = snapshot(raw, TABLES);
  const { undoId } = await mergeCustomers(db, 1, 2, 'admin');
  assert.equal(raw.prepare('SELECT count(*) n FROM jobs WHERE customer_id = 1').get().n, 3);
  assert.equal(raw.prepare('SELECT merged_into_id FROM customers WHERE id = 2').get().merged_into_id, 1);
  await undo(db, undoId, 'admin');
  const after = snapshot(raw, TABLES);
  for (const customer of after.customers) customer.updated_at = null;
  assert.deepEqual(after, before);
});

test('vrácení přiřazené zprávy odebere z nabídky i její přílohy, dřívější nechá a jdou převzít znovu', async (t) => {
  const { raw, db } = createDb(t);
  seed(raw);
  raw.exec(`INSERT INTO messages (id, direction, kind, message_id, from_email, subject, status, created_at) VALUES (9, 'in', 'dotaz', '<c@x>', 'c@x.cz', 'Plány', 'ok', '${at}');
    INSERT INTO mail_attachments (id, mail_key, idx, r2_key, filename, content_type, size, message_id, created_at) VALUES (1, '<c@x>', 0, 'mail/1', 'plan.pdf', 'application/pdf', 5, 9, '${at}');
    INSERT INTO quote_files (quote_id, r2_key, filename, content_type, size, created_at) VALUES (1, 'vlastni', 'a.pdf', 'application/pdf', 5, '${at}');`);
  const files = () => raw.prepare('SELECT r2_key FROM quote_files WHERE quote_id = 1 ORDER BY id').all().map((f) => f.r2_key);
  for (let i = 0; i < 2; i++) {
    const { undoId } = await attachMessages(db, ['zprava-9'], { customerId: 1, jobId: 2 }, 'admin');
    assert.deepEqual(files(), ['vlastni', 'mail/1']);
    await undo(db, undoId, 'admin');
    assert.deepEqual(files(), ['vlastni']);
    assert.equal(raw.prepare('SELECT file_id FROM mail_attachments').get().file_id, null);
  }
});

test('vrácení přiřazení a přesunu v opačném pořadí nenechá přílohu bez souboru', async (t) => {
  const { raw, db } = createDb(t);
  seed(raw);
  raw.exec(`INSERT INTO messages (id, direction, kind, message_id, from_email, subject, status, created_at) VALUES (9, 'in', 'dotaz', '<c@x>', 'c@x.cz', 'Plány', 'ok', '${at}');
    INSERT INTO quotes (id, customer_id, job_id, client_name, status, created_at, updated_at) VALUES (7, 1, 1, 'Anna', 'odeslano', '${at}', '${at}');
    INSERT INTO mail_attachments (id, mail_key, idx, r2_key, filename, content_type, size, message_id, created_at) VALUES (1, '<c@x>', 0, 'mail/1', 'plan.pdf', 'application/pdf', 5, 9, '${at}');`);
  const attached = await attachMessages(db, ['zprava-9'], { customerId: 1, jobId: 2 }, 'admin');
  const moved = await moveMessage(db, 9, { customerId: 1, jobId: 1 }, 'admin');
  await undo(db, attached.undoId, 'admin');
  await undo(db, moved.undoId, 'admin');
  assert.equal(raw.prepare('SELECT file_id FROM mail_attachments').get().file_id, null);
  assert.equal(raw.prepare('SELECT count(*) n FROM quote_files').get().n, 0);
});

test('odkazy na hodnocení obou sloučených zakázek platí dál, i po dalším sloučení', async (t) => {
  const { raw, db } = createDb(t);
  seed(raw);
  const [a, b] = ['a', 'b'].map((c) => c.repeat(43));
  raw.exec(`INSERT INTO jobs (id, customer_id, title, stage, created_at, updated_at) VALUES (4, 1, 'Další', 'hotovo', '${at}', '${at}');
    INSERT INTO review_links (token, job_id, created_at) VALUES ('${a}', 1, '${at}'), ('${b}', 2, '${at}');`);
  const jobOf = async (token) => (await reviewJob(db, token))?.id ?? null;
  const first = await mergeJobs(db, 1, 2, 'admin');
  assert.deepEqual([await jobOf(a), await jobOf(b)], [1, 1]);
  const second = await mergeJobs(db, 4, 1, 'admin');
  assert.deepEqual([await jobOf(a), await jobOf(b)], [4, 4]);
  await undo(db, second.undoId, 'admin');
  await undo(db, first.undoId, 'admin');
  assert.deepEqual([await jobOf(a), await jobOf(b)], [1, 2]);
  assert.equal(await jobOf('c'.repeat(43)), null);
});

test('přesun zprávy: k jiné zakázce, jen k zákazníkovi, do nové zakázky; vrácení', async (t) => {
  const { raw, db } = createDb(t);
  seed(raw);
  const before = snapshot(raw, TABLES);
  const moved = await moveMessage(db, 1, { customerId: 1, jobId: 2 }, 'admin');
  assert.equal(raw.prepare('SELECT job_id FROM messages WHERE id = 1').get().job_id, 2);
  await assert.rejects(moveMessage(db, 1, { customerId: 1, jobId: 2 }, 'admin'), /už tam je/);
  await assert.rejects(moveMessage(db, 1, { customerId: 1, jobId: 3 }, 'admin'), /nepatří/);
  await undo(db, moved.undoId, 'admin');
  assert.deepEqual(snapshot(raw, TABLES), before);

  const alone = await moveMessage(db, 1, { customerId: 2, jobId: null }, 'admin');
  assert.deepEqual({ ...raw.prepare('SELECT job_id, customer_id FROM messages WHERE id = 1').get() }, { job_id: null, customer_id: 2 });
  assert.ok(Array.from(await customerTimeline(db, 2)).some((item) => item.message?.id === 1));
  await undo(db, alone.undoId, 'admin');

  const fresh = await moveMessage(db, 1, { customerId: 1, jobId: 'nova' }, 'admin');
  assert.equal(raw.prepare('SELECT title FROM jobs WHERE id = ?').get(fresh.jobId).title, 'Poptávka');
  await undo(db, fresh.undoId, 'admin');
  assert.equal(raw.prepare('SELECT count(*) n FROM jobs').get().n, 3, 'založená zakázka zmizí');
});

test('nepřiřazená zpráva: k zakázce i s přílohou, podruhé už ne, vrácení ji pošle zpět do fronty', async (t) => {
  const { raw, db } = createDb(t);
  seed(raw);
  const msg = await recordMessage(db, { jobId: null, direction: 'in', kind: 'dotaz', messageId: '<q@x>', subject: 'Dotaz', bodyText: 'Text', createdBy: 'system' });
  raw.prepare(`INSERT INTO inbox_messages (mailbox, message_id, from_email, subject, status, msg_id, processed_at) VALUES ('m', '<q@x>', 'z@z.cz', 'Dotaz', 'dotaz', ?, ?)`).run(msg, at);
  raw.prepare(`INSERT INTO mail_attachments (mail_key, idx, r2_key, filename, content_type, size, message_id, created_at) VALUES ('<q@x>', 0, 'k', 'plan.pdf', 'application/pdf', 1, ?, ?)`).run(msg, at);
  const [free] = await listUnassigned(db);
  assert.ok(free);
  const { undoId } = await attachMessages(db, [free.key], { customerId: 1, jobId: 2 }, 'admin');
  assert.equal(raw.prepare('SELECT job_id FROM messages WHERE id = ?').get(msg).job_id, 2);
  assert.equal(raw.prepare('SELECT quote_id FROM quote_files').get().quote_id, 1);
  assert.equal((await listUnassigned(db)).length, 0);
  await assert.rejects(attachMessages(db, [free.key], { customerId: 1, jobId: 2 }, 'admin'), /už je přiřazená/);
  await undo(db, undoId, 'admin');
  assert.equal((await listUnassigned(db)).length, 1);
});

test('výchozí zakázka pro zprávu je jen jediná živá; poznámka je v komunikaci zákazníka', async (t) => {
  const { raw, db } = createDb(t);
  seed(raw);
  assert.equal(await defaultJobFor(db, 1), null);
  raw.exec("UPDATE jobs SET stage = 'odmitnuto' WHERE id = 2");
  assert.equal(await defaultJobFor(db, 1), 1);
  await addNote(db, { jobId: null, customerId: 1, kind: 'hovor', text: 'Volala Anna', actor: 'admin' });
  assert.ok(Array.from(await customerTimeline(db, 1)).some((item) => item.text === 'Volala Anna'));
  await assert.rejects(addNote(db, { jobId: 1, customerId: null, kind: 'interni', text: '  ', actor: 'admin' }));
});

test('ztracená zakázka zavře otevřenou nabídku, znovuotevření ji vrátí', async (t) => {
  const { raw, db } = createDb(t);
  seed(raw);
  const status = () => raw.prepare('SELECT status FROM quotes WHERE id = 1').get().status;
  await transitionStage(db, 2, 'odmitnuto', { actor: 'admin', reason: 'cena' });
  assert.equal(status(), 'odmitnuto');
  await transitionStage(db, 2, 'nabidka', { actor: 'admin' });
  assert.equal(status(), 'odeslano');
});

test('Vyřízeno ukončí čekání do další zprávy klienta', async (t) => {
  const { raw, db } = createDb(t);
  seed(raw);
  const waiting = async () => (await listJobs(db, { jobId: 1 }))[0].waiting;
  assert.equal(await waiting(), 1);
  await markHandled(db, 1, 'admin');
  assert.equal(await waiting(), 0);
  await recordMessage(db, { jobId: 1, direction: 'in', kind: 'odpoved', messageId: '<n@x>', createdBy: 'system', at: new Date(Date.now() + 60_000).toISOString() });
  assert.equal(await waiting(), 1);
});

test('zadaný termín realizace ukončí Čeká na nás až do další zprávy klienta', async (t) => {
  const { raw, db } = createDb(t);
  seed(raw);
  const waiting = async () => (await listJobs(db, { jobId: 1 }))[0].waiting;
  assert.equal(await waiting(), 1);
  await acceptJob(db, 1, '2027-01-02T06:00:00.000Z', 'admin', new Date('2026-12-22T20:00:00Z'));
  assert.equal(await waiting(), 0);
  raw.exec('UPDATE jobs SET handled_at = NULL WHERE id = 1');
  assert.equal(await waiting(), 0, 'platí i pro termíny zadané dřív');
  raw.exec(`INSERT INTO messages (id, thread_id, job_id, direction, kind, message_id, subject, status, created_at) VALUES (8, 1, 1, 'in', 'odpoved', '<d@x>', 'Změna', 'ok', '2026-12-23T08:00:00Z')`);
  assert.equal(await waiting(), 1);
  await acceptJob(db, 1, '2027-01-05T06:00:00.000Z', 'admin', new Date('2026-12-23T09:00:00Z'));
  assert.equal(await waiting(), 0, 'změna termínu zprávu také vyřídí');
});

test('připomenutí na pozdější den ukončí Čeká na nás do toho dne nebo do další zprávy', async (t) => {
  const { raw, db } = createDb(t);
  seed(raw);
  const waiting = async () => (await listJobs(db, { jobId: 1 }))[0].waiting;
  const day = 86_400_000;
  const step = (offset) => setNextStep(db, 1, 'Ozvat se klientovi', new Date(Date.now() + offset).toISOString(), 'admin');
  assert.equal(await waiting(), 1);
  await step(7 * day);
  assert.equal(await waiting(), 0);
  await step(-day);
  assert.equal(await waiting(), 1, 'v den připomenutí zase čeká');
  await step(7 * day);
  await recordMessage(db, { jobId: 1, direction: 'in', kind: 'odpoved', messageId: '<n@x>', createdBy: 'system', at: new Date(Date.now() + 60_000).toISOString() });
  assert.equal(await waiting(), 1, 'nová zpráva klienta má přednost');
});

test('seznam zakázek: místo realizace a kdy přišla poptávka', async (t) => {
  const { raw, db } = createDb(t);
  seed(raw);
  raw.exec(`UPDATE messages SET created_at = '2026-12-07T09:00:00Z' WHERE id = 1; UPDATE quotes SET site_address = 'Lipina 35', city = 'Zbraslavice' WHERE id = 1;
    INSERT INTO customers (id, name, project, created_at) VALUES (8, 'Ivan', 'Cihla · 20 m' || char(10, 10) || 'Poznámka zákazníka:' || char(10) || 'Předměřice 156', '${at}');
    INSERT INTO jobs (id, customer_id, title, source, created_at, updated_at) VALUES (8, 8, 'Cihla · 20 m', 'kalkulacka', '${at}', '${at}'), (9, 8, 'Jiná', 'kalkulacka', '${at}', '${at}')`);
  const list = new Map(Array.from(await listJobs(db), (job) => [job.id, job]));
  assert.equal(fmtDate(list.get(1).asked_at).replace(/\u00a0/g, ' '), '7. 12. 2026');
  assert.equal(list.get(2).asked_at, at);
  assert.equal(jobSite(list.get(1)), '');
  assert.equal(jobSite(list.get(2)), 'Lipina 35, Zbraslavice');
  assert.equal(jobSite(list.get(8)), 'Předměřice 156');
  assert.equal(jobSite(list.get(9)), '', 'poznámka patří jen k poptávce, ze které vznikla');
  assert.equal(jobSite({ ...list.get(8), request_note: 'Dobrý den, '.repeat(9) }), '');
  assert.ok(matchesSearch(list.get(8), 'predmerice'));
});

test('datum připomenutí: výchozí za týden, nejdřív zítra', () => {
  const now = new Date('2026-12-30T23:30:00Z'); // v Praze už 31. 12.
  assert.equal(dayAfter(7, now), '2027-01-07');
  assert.equal(remindAt('2027-01-01', now), '2027-01-01T06:00:00.000Z');
  assert.throws(() => remindAt('2026-12-31', now), /nejdřív zítra/);
  for (const bad of ['', '2027-02-30', '1. 1. 2027']) assert.throws(() => remindAt(bad, now), /Vyberte datum/);
});

test('připomenutí v historii má čitelné datum', () => {
  const text = (payload) => eventText({ id: 1, type: 'next_step', payload: JSON.stringify(payload), actor: null, created_at: '' }).replace(/\u00a0/g, ' ');
  assert.equal(text({ snooze: true, at: '2026-12-30T17:05:08.337Z' }), 'Připomenout 30. 12. 2026');
  assert.equal(text({ step: 'Zavolat', at: '2026-12-30T06:00:00.000Z' }), 'Připomenout 30. 12. 2026: Zavolat');
});

test('akce zakázky: každý stav má další krok, kódy se neopakují víc než jednou jinak pojmenované', () => {
  const base = { waiting: 0, next_step: null, next_step_at: null, quote_id: 1, quote_status: 'odeslano', customer_id: 1, customer_jobs: 1 };
  const labels = (extra) => Array.from(jobActions({ ...base, ...extra }), (a) => a.label);
  assert.equal(labels({ stage: 'odeslano' })[0], 'Připomenout nabídku');
  assert.equal(labels({ stage: 'odeslano', waiting: 1 })[0], 'Odpovědět');
  assert.equal(labels({ stage: 'hotovo' })[0], 'Poděkovat a požádat o hodnocení');
  assert.equal(labels({ stage: 'odmitnuto' })[0], 'Napsat e-mail');
  assert.ok(labels({ stage: 'odmitnuto' }).includes('Znovu otevřít'));
  assert.equal(labels({ stage: 'realizace', next_step_at: at })[0], 'Potvrdit realizaci');
  assert.equal(labels({ stage: 'poptavka', quote_id: null, quote_status: null })[0], 'Vytvořit nabídku');
  for (const stage of ACTIVE_STAGES) assert.ok(labels({ stage }).includes('Ztraceno…'), stage);
  assert.ok(labels({ stage: 'odeslano' }).includes('Připomenout v…'));
  assert.ok(!labels({ stage: 'realizace', next_step_at: at }).includes('Připomenout v…'));
  assert.ok(!labels({ stage: 'hotovo' }).includes('Ztraceno…'));
  assert.ok(labels({ stage: 'odeslano', customer_jobs: 2 }).includes('Sloučit s jinou zakázkou…'));
});

test('e-mail od klienta: kam patří podle zakázek a volby AI', () => {
  const job = (id, quote_id = 10) => ({ id, quote_id, stage: 'odeslano' });
  const sender = (active, lastJobId = active[0]?.id ?? null, known = true) => ({ known, active, lastJobId });
  const plan = (category, jobChoice, who, extra = {}) => ({ ...planInbound({ category, jobChoice, sender: who, matchedJobId: null, isReply: false, ...extra }) });
  const stranger = sender([], null, false);
  const two = sender([job(1), job(2, null)]);
  const create = (jobId, maybeJobId) => ({ action: 'nabidka', jobId, maybeJobId });

  assert.deepEqual(plan('poptavka', null, stranger), create(null, null));
  assert.deepEqual(plan('poptavka', null, stranger, { isReply: true }), { action: 'fronta' });
  assert.deepEqual(plan('dotaz', null, stranger), { action: 'fronta' });
  assert.deepEqual(plan('ostatni', null, stranger), { action: 'ignorovat' });
  assert.deepEqual(plan('poptavka', null, sender([], 9)), create(null, null));
  assert.deepEqual(plan('pokracovani', null, sender([], 9)), { action: 'pripojit', jobId: 9 });
  assert.deepEqual(plan('poptavka', 'nova', two), create(null, null));
  assert.deepEqual(plan('poptavka', 'nejiste', two), create(null, 1));
  assert.deepEqual(plan('poptavka', 999, two), create(null, 1), 'cizí číslo zakázky = nejisté');
  assert.deepEqual(plan('poptavka', 1, two), { action: 'pripojit', jobId: 1 });
  assert.deepEqual(plan('poptavka', '2', two), create(2, null), 'zakázka bez nabídky ji dostane');
  assert.deepEqual(plan('dotaz', 'nejiste', two), { action: 'pripojit', jobId: 1 });
  assert.deepEqual(plan('dotaz', 2, two), { action: 'pripojit', jobId: 2 });
  assert.equal(parseJobChoice('', two.active), null);
  assert.equal(parseJobChoice(null, two.active), null);
});

test('zakázky odesílatele: všechny kontakty se stejnou adresou, nová zakázka s odkazem na možnou původní', async (t) => {
  const { raw, db } = createDb(t);
  seed(raw);
  raw.exec("UPDATE customers SET email = 'ANNA@x.cz' WHERE id = 2");
  const sender = await senderJobs(db, { email: 'anna@x.cz' });
  assert.equal(sender.known, true);
  assert.deepEqual(Array.from(sender.active, (j) => j.id).sort(), [1, 2]);
  assert.deepEqual({ ...(await senderJobs(db, { email: 'nikdo@x.cz' })), active: 0 }, { known: false, active: 0, lastJobId: null });

  raw.exec(`INSERT INTO quotes (id, customer_id, client_name, status, source, created_at, updated_at) VALUES (5, 1, 'Anna', 'ceka_na_udaje', 'email', '${at}', '${at}')`);
  const jobId = await ensureQuoteJob(db, 5, 'system', { jobId: null, maybeJobId: 2 });
  assert.ok(jobId > 3, 'zakázka 1 bez nabídky se nepoužije');
  assert.deepEqual({ ...raw.prepare('SELECT stage, maybe_job_id FROM jobs WHERE id = ?').get(jobId) }, { stage: 'nabidka', maybe_job_id: 2 });
});
