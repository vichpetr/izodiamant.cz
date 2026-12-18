import { test, expect } from '@playwright/test';

test('neplatný token odhlášení vrací 404 a noindex', async ({ request }) => {
  for (const token of ['neplatny', 'amFuYUBleGFtcGxlLmN6.AAAAAAAAAAAAAAAAAAAAAA']) {
    const response = await request.get(`/odhlasit/${token}`);
    expect(response.status()).toBe(404);
    expect(response.headers()['x-robots-tag']).toBe('noindex, nofollow');
    expect(await response.text()).toMatch(/<meta name="robots" content="[^"]*noindex/);
  }
});

test('one-click odhlášení s neplatným tokenem nic neodhlásí', async ({ request }) => {
  const response = await request.post('/api/odhlasit/amFuYUBleGFtcGxlLmN6.AAAAAAAAAAAAAAAAAAAAAA', {
    form: { 'List-Unsubscribe': 'One-Click' },
  });
  expect(response.status()).toBe(404);
});

test('odhlášení je zakázané v robots a není v sitemapě', async ({ request }) => {
  expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /odhlasit/');
  expect(await (await request.get('/sitemap.xml')).text()).not.toContain('/odhlasit');
});
