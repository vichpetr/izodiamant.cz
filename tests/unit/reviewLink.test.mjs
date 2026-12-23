import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';

function load(path, modules = {}, globals = {}) {
  const source = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const context = { exports: {}, require: (m) => modules[m], crypto, btoa, Uint8Array, Date, Response, ...globals };
  vm.runInNewContext(source, context);
  return context.exports;
}

const undoModule = load('src/lib/quotes/undo.ts');
const links = load('src/lib/quotes/reviewLink.ts', { './undo': undoModule });
const pipeline = load('src/lib/quotes/pipeline.ts');
const jobs = load('src/lib/quotes/jobs.ts', { './pipeline': pipeline });
const reviews = load('src/lib/quotes/reviews.ts', {
  './pipeline': pipeline, './reviewLink': links, './jobs': jobs, './model': { QUOTE_AUTHOR: { name: 'Václav Ropek', company: 'IZODIAMANT' } },
});
const NOW = new Date('2026-12-07T12:00:00.000Z');

function freshDb(schema = readFileSync('db/schema.sql', 'utf8')) {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(schema);
  const db = {
    prepare(sql) {
      const stmt = raw.prepare(sql);
      return {
        bind(...values) {
          return {
            first: async () => stmt.get(...values) ?? null,
            all: async () => ({ results: stmt.all(...values) }),
            run: async () => {
              const result = stmt.run(...values);
              return { meta: { last_row_id: Number(result.lastInsertRowid), changes: result.changes } };
            },
          };
        },
      };
    },
    async batch(statements) {
      raw.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        raw.exec('COMMIT');
        return results;
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return { raw, db };
}

function job(raw, status = 'nevyzadano') {
  return Number(raw.prepare('INSERT INTO jobs (review_status, created_at, updated_at) VALUES (?, ?, ?)').run(status, NOW.toISOString(), NOW.toISOString()).lastInsertRowid);
}

test('token používá 256 kryptograficky náhodných bitů v base64url', () => {
  let bytesRequested = 0;
  const deterministic = load('src/lib/quotes/reviewLink.ts', { './undo': undoModule }, {
    crypto: { getRandomValues(bytes) { bytesRequested = bytes.length; return bytes.fill(255); } },
  });
  assert.equal(deterministic.createReviewToken(), Buffer.alloc(32, 255).toString('base64url'));
  assert.equal(bytesRequested, 32);
  const tokens = Array.from({ length: 100 }, () => links.createReviewToken());
  assert.equal(new Set(tokens).size, tokens.length);
  for (const token of tokens) assert.equal(links.isReviewToken(token), true);
  for (const invalid of ['', 'a'.repeat(42), 'a'.repeat(44), '../abc', '+'.repeat(43)]) assert.equal(links.isReviewToken(invalid), false);
});

test('token vzniká líně, je stálý i při souběhu a nepřenáší se mezi zakázkami', async () => {
  const { raw, db } = freshDb();
  const first = job(raw);
  const second = job(raw);
  assert.equal(raw.prepare('SELECT token FROM review_links WHERE job_id = ?').get(first), undefined);
  const tokens = await Promise.all([links.ensureReviewToken(db, first), links.ensureReviewToken(db, first)]);
  assert.equal(tokens[0], tokens[1]);
  assert.equal(await links.ensureReviewToken(db, first), tokens[0]);
  assert.equal(raw.prepare('SELECT token FROM review_links WHERE job_id = ?').get(second), undefined);
  const other = await links.ensureReviewToken(db, second);
  assert.notEqual(other, tokens[0]);
  assert.equal((await links.reviewJob(db, tokens[0])).id, first);
  assert.equal((await links.reviewJob(db, other)).id, second);
  await assert.rejects(links.ensureReviewToken(db, 999), /nenalezena/);
  assert.throws(() => raw.prepare('UPDATE review_links SET token = ? WHERE job_id = ?').run(tokens[0], second), /UNIQUE/);
  assert.throws(() => raw.prepare('INSERT INTO review_links (token, job_id, created_at) VALUES (?, ?, ?)').run(links.createReviewToken(), first, NOW.toISOString()), /UNIQUE/);
  assert.throws(() => raw.prepare('INSERT INTO review_links (token, job_id, created_at) VALUES (?, ?, ?)').run(links.createReviewToken(), 999, NOW.toISOString()), /FOREIGN KEY/);
  assert.ok(Number.isFinite(Date.parse(raw.prepare('SELECT created_at FROM review_links WHERE job_id = ?').get(first).created_at)));
  raw.prepare('DELETE FROM jobs WHERE id = ?').run(first);
  assert.equal(await links.reviewJob(db, tokens[0]), null);
  assert.equal(raw.prepare('SELECT token FROM review_links WHERE job_id = ?').get(first), undefined);
});

test('opakované kliky všech platforem se zapíší; stav se mění jen z nevyzadano a vyzadano', async () => {
  const { raw, db } = freshDb();
  for (const status of ['nevyzadano', 'vyzadano', 'kliknuto', 'napsano', 'odmitl', 'reklamace', null]) {
    const id = job(raw, status);
    const token = await links.ensureReviewToken(db, id);
    for (const platform of ['google', 'google', 'firmy', 'facebook']) {
      assert.equal(await links.recordReviewClick(db, token, platform, NOW), true);
    }
    const expected = ['nevyzadano', 'vyzadano'].includes(status) ? 'kliknuto' : status;
    assert.equal(raw.prepare('SELECT review_status FROM jobs WHERE id = ?').get(id).review_status, expected);
    const events = raw.prepare('SELECT type, payload, actor, created_at FROM job_events WHERE job_id = ? ORDER BY id').all(id);
    assert.deepEqual(events.map((e) => JSON.parse(e.payload).platform), ['google', 'google', 'firmy', 'facebook']);
    for (const event of events) {
      assert.equal(event.type, 'review_click');
      assert.equal(event.actor, null);
      assert.equal(event.created_at, NOW.toISOString());
    }
  }
});

test('neplatné tokeny a platformy nic nezapisují', async () => {
  const { raw, db } = freshDb();
  const id = job(raw);
  const token = await links.ensureReviewToken(db, id);
  for (const platform of ['https://evil.example', '__proto__', 'constructor', 'mapy', '']) {
    assert.equal(await links.recordReviewClick(db, token, platform), false);
  }
  for (const invalid of ['neplatny', 'A'.repeat(43), "' OR 1=1 --"]) {
    assert.equal(await links.reviewJob(db, invalid), null);
    assert.equal(await links.recordReviewClick(db, invalid, 'google'), false);
  }
  assert.equal(raw.prepare('SELECT count(*) AS n FROM job_events').get().n, 0);
  assert.equal(raw.prepare('SELECT review_status FROM jobs WHERE id = ?').get(id).review_status, 'nevyzadano');
});

test('zápis události a změna stavu se při chybě vrátí společně', async () => {
  const { raw, db } = freshDb();
  const id = job(raw);
  const token = await links.ensureReviewToken(db, id);
  raw.exec("CREATE TRIGGER fail_status BEFORE UPDATE OF review_status ON jobs BEGIN SELECT RAISE(ABORT, 'test failure'); END");
  await assert.rejects(links.recordReviewClick(db, token, 'google'), /test failure/);
  assert.equal(raw.prepare('SELECT count(*) AS n FROM job_events').get().n, 0);
  assert.equal(raw.prepare('SELECT review_status FROM jobs WHERE id = ?').get(id).review_status, 'nevyzadano');
});

test('e-mail s tokenem používá stránku zakázky; bez tokenu zachovává přímé odkazy a text', () => {
  const token = links.createReviewToken();
  for (const attempt of [1, 2]) {
    const original = reviews.reviewEmail(null, attempt);
    const linked = reviews.reviewEmail(null, attempt, undefined, token);
    assert.equal(linked.subject, original.subject);
    assert.equal(linked.text.split(links.reviewLink(token)).length - 1, 1);
    assert.equal((linked.html.match(new RegExp(`href="${links.reviewLink(token)}"`, 'g')) ?? []).length, 1);
    assert.match(linked.html, />Ohodnotit naši práci<\/a>/);
    assert.ok(linked.text.includes(`Ohodnotit naši práci: ${links.reviewLink(token)}`));
    for (const url of Object.values(reviews.REVIEW_URLS)) {
      assert.ok(original.html.includes(`href="${url.replaceAll('&', '&amp;')}"`));
      assert.ok(original.text.includes(url));
      assert.ok(!linked.html.includes(url.replaceAll('&', '&amp;')));
      assert.ok(!linked.text.includes(url));
    }
  }
});

test('odkaz vede na produkci, nebo na zadaný web (preview)', () => {
  const token = links.createReviewToken();
  assert.equal(links.reviewLink(token), `https://izodiamant.cz/hodnoceni/${token}`);
  const preview = 'https://crm-preview-vse-izodiamant.petr-c3c.workers.dev';
  const mail = reviews.reviewEmail(null, 1, undefined, token, preview);
  assert.ok(mail.text.includes(`${preview}/hodnoceni/${token}`));
  assert.ok(!mail.html.includes('https://izodiamant.cz/hodnoceni/'));
});

test('odeslání prosby vytvoří token před odesláním a uloží stejný odkaz i do historie', async () => {
  const { raw, db } = freshDb();
  const customer = Number(raw.prepare("INSERT INTO customers (name, email, source, created_at) VALUES ('Anna', 'anna@example.cz', 'manual', ?)").run(NOW.toISOString()).lastInsertRowid);
  const id = job(raw);
  raw.prepare("UPDATE jobs SET customer_id = ?, stage = 'hotovo', realized_at = '2026-12-06' WHERE id = ?").run(customer, id);
  let sent;
  await reviews.sendReviewRequest(db, id, async (mail) => {
    sent = mail;
    const token = raw.prepare('SELECT token FROM review_links WHERE job_id = ?').get(id).token;
    assert.ok(token);
    assert.ok(mail.html.includes(links.reviewLink(token)));
    return { messageId: '<test@example.cz>' };
  }, 'admin@example.cz', undefined, { now: NOW });
  const saved = raw.prepare('SELECT body_text FROM messages WHERE job_id = ?').get(id).body_text;
  const token = raw.prepare('SELECT token FROM review_links WHERE job_id = ?').get(id).token;
  assert.ok(sent);
  assert.ok(saved.includes(links.reviewLink(token)));
});

for (const failure of ['chybějící tabulka', 'chyba zápisu']) {
  test(`prosba odejde s přímými odkazy a zapíše se do historie, když token selže: ${failure}`, async () => {
    const { raw, db } = freshDb();
    const customer = Number(raw.prepare("INSERT INTO customers (name, email, source, created_at) VALUES ('Anna', 'anna@example.cz', 'manual', ?)").run(NOW.toISOString()).lastInsertRowid);
    const id = job(raw);
    raw.prepare("UPDATE jobs SET customer_id = ?, stage = 'hotovo', realized_at = '2026-12-06' WHERE id = ?").run(customer, id);
    if (failure === 'chybějící tabulka') raw.exec('DROP TABLE review_links');
    else raw.exec("CREATE TRIGGER fail_review_link BEFORE INSERT ON review_links BEGIN SELECT RAISE(ABORT, 'test failure'); END");
    let sent;
    await reviews.sendReviewRequest(db, id, async (mail) => {
      sent = mail;
      return { messageId: '<fallback@example.cz>' };
    }, 'admin@example.cz', undefined, { now: NOW });
    assert.equal(sent.to, 'anna@example.cz');
    const saved = raw.prepare('SELECT body_text, message_id FROM messages WHERE job_id = ?').get(id);
    for (const url of Object.values(reviews.REVIEW_URLS)) {
      assert.ok(sent.html.includes(`href="${url.replaceAll('&', '&amp;')}"`));
      assert.ok(saved.body_text.includes(url));
    }
    assert.ok(!sent.html.includes('/hodnoceni/'));
    assert.ok(!saved.body_text.includes('/hodnoceni/'));
    assert.equal(saved.message_id, '<fallback@example.cz>');
    assert.equal(raw.prepare('SELECT review_status FROM jobs WHERE id = ?').get(id).review_status, 'vyzadano');
    assert.equal(raw.prepare('SELECT count(*) AS n FROM email_log').get().n, 0, 'audit patří transportu');
  });
}

test('redirect má pevný cíl a 302, nelze ho změnit query parametrem', async () => {
  const { raw, db } = freshDb();
  const id = job(raw);
  const token = await links.ensureReviewToken(db, id);
  const route = load('src/app/hodnoceni/[token]/[platforma]/route.ts', {
    '@/lib/db': { getDB: () => db }, '@/lib/quotes/reviewLink': links, '@/lib/quotes/reviews': reviews,
  });
  for (const platforma of ['google', 'firmy', 'facebook', 'constructor']) {
    const response = await route.GET(new Request('https://izodiamant.cz/?url=https://evil.example'), { params: Promise.resolve({ token, platforma }) });
    if (platforma === 'constructor') {
      assert.equal(response.status, 404);
      assert.equal(response.headers.get('Location'), null);
    } else {
      assert.equal(response.status, 302);
      assert.equal(response.headers.get('Location'), reviews.REVIEW_URLS[platforma]);
      assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
      assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
    }
  }
  assert.equal(raw.prepare('SELECT count(*) AS n FROM job_events').get().n, 3);
});

test('platná stránka má noindex, všechny platformy bez podmínek a neprozrazuje údaje zakázky', async () => {
  const { raw, db } = freshDb();
  const id = job(raw, 'reklamace');
  raw.prepare("UPDATE jobs SET title = 'Soukromá stavba', site_address = 'Soukromá adresa' WHERE id = ?").run(id);
  const token = await links.ensureReviewToken(db, id);
  const page = load('src/app/hodnoceni/[token]/page.tsx', {
    'react/jsx-runtime': jsxRuntime,
    'next/navigation': { notFound: () => { throw new Error('404'); } },
    '@/lib/db': { getDB: () => db }, '@/lib/quotes/reviewLink': links, '@/lib/quotes/reviews': reviews,
    '@/lib/seo': load('src/lib/seo.ts'),
  });
  const props = { params: Promise.resolve({ token }) };
  const meta = await page.generateMetadata(props);
  assert.equal(meta.robots.index, false);
  assert.equal(meta.robots.follow, false);
  assert.equal(meta.referrer, 'no-referrer');
  assert.equal(meta.alternates.canonical, links.reviewLink(token));
  const html = renderToStaticMarkup(await page.default(props));
  for (const platform of ['google', 'firmy', 'facebook']) assert.ok(html.includes(`href="/hodnoceni/${token}/${platform}"`));
  for (const logo of ['google.png', 'mapy.png', 'facebook.png']) assert.ok(html.includes(`src="/images/email/${logo}"`));
  for (const question of ['Co jsme pro vás dělali?', 'Jak probíhala spolupráce?', 'Doporučili byste nás?']) assert.ok(html.includes(question));
  assert.doesNotMatch(html, /Soukromá|spokojeni|sleva|<form|<script/);
  await assert.rejects(page.default({ params: Promise.resolve({ token: 'A'.repeat(43) }) }), /404/);
});

test('schéma přidá review_links k existujícím zakázkám bez ALTER a backfillu a lze ho aplikovat opakovaně', async () => {
  const schema = readFileSync('db/schema.sql', 'utf8');
  const { raw, db } = freshDb();
  raw.exec('DROP TABLE review_links');
  const id = job(raw, 'napsano');
  const before = raw.prepare('SELECT * FROM jobs WHERE id = ?').get(id);
  const columns = raw.prepare('PRAGMA table_info(jobs)').all();
  raw.exec(schema);
  raw.exec(schema);
  assert.deepEqual(raw.prepare('SELECT * FROM jobs WHERE id = ?').get(id), before);
  assert.deepEqual(raw.prepare('PRAGMA table_info(jobs)').all(), columns);
  assert.ok(!columns.some((column) => column.name === 'review_token'));
  assert.equal(raw.prepare('SELECT count(*) AS n FROM review_links').get().n, 0);
  const token = await links.ensureReviewToken(db, id);
  raw.exec(schema);
  assert.equal(await links.ensureReviewToken(db, id), token);
});


test('karta hodnocení vytvoří odkaz automaticky i pro starší zakázku a při dalším zobrazení jej zachová', async () => {
  const { raw, db } = freshDb();
  const id = job(raw);
  raw.prepare("UPDATE jobs SET stage = 'hotovo' WHERE id = ?").run(id);
  const origin = 'https://preview.example.cz';
  const card = load('src/app/sprava/nabidky/ReviewLinkCard.tsx', {
    'react/jsx-runtime': jsxRuntime, '@/lib/db': { getDB: () => db },
    '@/lib/quotes/reviewLink': links, '../siteOrigin': { siteOrigin: async () => origin },
    './ui': { cardCls: '', headingCls: '' },
  });
  const html = renderToStaticMarkup(await card.default({ jobId: id }));
  const token = raw.prepare('SELECT token FROM review_links WHERE job_id = ?').get(id).token;
  assert.ok(html.includes(`href="${links.reviewLink(token, origin)}"`));
  assert.ok(html.includes('Stejný odkaz je v děkovném e-mailu.'));
  assert.doesNotMatch(html, /<button|<form|Vytvořit odkaz/);
  assert.match(html, /focus-visible/);
  assert.equal(renderToStaticMarkup(await card.default({ jobId: id })), html);
  assert.equal(raw.prepare('SELECT count(*) AS n FROM review_links').get().n, 1);
  raw.close();
});
