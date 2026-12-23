import assert from 'node:assert/strict';
import test from 'node:test';
import { createDb, createLoader } from './helpers/crm.mjs';

const { deviceOf, formatDuration, loadActivity, recordActivity } = createLoader()('src/lib/adminActivity.ts');
const start = Date.parse('2026-12-20T08:00:00Z');
const minute = (n) => new Date(start + n * 60_000);

test('návštěva: přičítá čas i změny, po 30 minutách začne nová, mobil je zvlášť', async (t) => {
  const { raw, db } = createDb(t);
  const send = (at, seconds, edits = 0, device = 'pocitac') => recordActivity(db, { email: 'Petr@X.cz', device, seconds, edits }, minute(at));
  await send(0, 0);
  await send(1, 60, 2);
  await send(2, 60);
  await send(2, 60);
  await send(20, 60);
  await send(20, 10, 0, 'mobil');
  await send(51, 30);
  const rows = raw.prepare('SELECT email, device, active_seconds, edits FROM admin_visits ORDER BY id').all().map((r) => ({ ...r }));
  assert.deepEqual(rows, [
    { email: 'petr@x.cz', device: 'pocitac', active_seconds: 180, edits: 2 },
    { email: 'petr@x.cz', device: 'mobil', active_seconds: 10, edits: 0 },
    { email: 'petr@x.cz', device: 'pocitac', active_seconds: 30, edits: 0 },
  ]);
});

test('nesmyslná hlášení nic nepokazí a staré záznamy se smažou', async (t) => {
  const { raw, db } = createDb(t);
  raw.exec("INSERT INTO admin_visits (email, device, started_at, last_seen_at) VALUES ('a@x.cz', 'mobil', '2025-12-01T00:00:00Z', '2025-12-01T00:00:00Z')");
  for (const seconds of ['x', -5, null, 1e9]) await recordActivity(db, { email: 'a@x.cz', device: 'pocitac', seconds, edits: seconds }, minute(0));
  const rows = raw.prepare('SELECT active_seconds, edits FROM admin_visits').all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].active_seconds, 0);
});

test('přehled: 30 dní, správce bez záznamu zůstane v seznamu', async (t) => {
  const { raw, db } = createDb(t);
  await recordActivity(db, { email: 'a@x.cz', device: 'pocitac', seconds: 90, edits: 1 }, minute(0));
  raw.exec("INSERT INTO admin_visits (email, device, started_at, last_seen_at, active_seconds) VALUES ('a@x.cz', 'mobil', '2026-10-01T00:00:00Z', '2026-10-01T01:00:00Z', 999)");
  const { summary, visits } = await loadActivity(db, ['a@x.cz', 'b@x.cz'], minute(5));
  assert.deepEqual(Array.from(summary, (s) => [s.email, s.visits, s.active_seconds, s.edits]), [['a@x.cz', 1, 90, 1], ['b@x.cz', 0, 0, 0]]);
  assert.equal(visits.length, 1);
});

test('zařízení a délka', () => {
  assert.equal(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)'), 'mobil');
  assert.equal(deviceOf('Mozilla/5.0 (Macintosh)'), 'pocitac');
  assert.deepEqual([0, 20, 90, 3600, 5400].map(formatDuration), ['0 min', 'do 1 min', '2 min', '1 h 0 min', '1 h 30 min']);
});
