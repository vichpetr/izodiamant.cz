import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import test from 'node:test';
import { request } from '@playwright/test';

const run = promisify(execFile);
const nextCli = 'node_modules/next/dist/bin/next';
const fixture = { sources: { firmy: { rating: 4.7, count: 17 }, google: { rating: 4.3, count: 3 } }, reviews: [] };

async function startNext(env) {
  const child = spawn(process.execPath, [nextCli, 'start', '-p', '0'], { env });
  let output = '';
  const ready = new Promise((resolve, reject) => {
    child.stdout.on('data', (data) => {
      output += data;
      if (output.includes('Ready in')) {
        resolve(`http://localhost:${output.match(/Local:\s+http:\/\/localhost:(\d+)/)[1]}`);
      }
    });
    child.stderr.on('data', (data) => { output += data; });
    child.once('error', reject);
    child.once('exit', (code) => reject(new Error(`next start: ${code}\n${output}`)));
  });
  try {
    return { child, url: await ready };
  } catch (error) {
    child.kill();
    throw error;
  }
}

test('Playwright: build vloží souhrn do HTML a výpadek workeru nepoškodí homepage', { timeout: 600_000 }, async () => {
  let offline = false;
  const worker = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.statusCode = !offline && req.url === '/available' ? 200 : 503;
    res.end(JSON.stringify(fixture));
  });
  worker.listen(0, '127.0.0.1');
  await once(worker, 'listening');

  try {
    for (const state of ['available', 'unavailable']) {
      offline = false;
      const env = {
        ...process.env,
        NEXT_PUBLIC_REVIEWS_API_URL: `http://127.0.0.1:${worker.address().port}/${state}`,
        NEXT_PUBLIC_FIRMY_PROFILE_URL: 'https://www.firmy.cz/detail/13505805-izodiamant-nove-hrady-mokra-lhota.html',
      };
      await run(process.execPath, [nextCli, 'build', '--webpack'], { env, maxBuffer: 10 * 1024 * 1024 });
      await run(process.execPath, ['scripts/csp-hashes.mjs'], { env });
      const manifest = JSON.parse(await readFile('.next/prerender-manifest.json', 'utf8'));
      assert.ok(manifest.routes['/'], 'Homepage musí zůstat staticky předrenderovaná');

      offline = true;
      const { child, url } = await startNext(env);
      const api = await request.newContext({ baseURL: url });
      try {
        const response = await api.get('/');
        assert.equal(response.status(), 200);
        const body = await response.text();
        assert.doesNotMatch(body, /aggregateRating/);
        const html = body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
        assert.match(html, /<h1\b/);
        for (const title of ['4.7 z 5 – 17 hodnocení na Mapy.com', '4.3 z 5 – 3 hodnocení na Google']) {
          assert.equal(html.includes(`title="${title}"`), state === 'available');
        }
        assert.equal(html.includes('(20 hodnocení)'), state === 'available');
        assert.equal(/17(?:<!-- -->)? hodnocení na Mapy.com/.test(html), state === 'available');
        assert.equal(/3(?:<!-- -->)? hodnocení na Google/.test(html), state === 'available');
      } finally {
        await api.dispose();
        const exited = once(child, 'exit');
        child.kill();
        await exited;
      }
    }
  } finally {
    worker.closeAllConnections();
    await new Promise((resolve) => worker.close(resolve));
  }
});
