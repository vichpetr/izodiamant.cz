import { test, expect } from '@playwright/test';

test('neplatný i neznámý token vrací 404 a noindex', async ({ request }) => {
  for (const token of ['neplatny', 'A'.repeat(43)]) {
    const response = await request.get(`/hodnoceni/${token}`);
    expect(response.status()).toBe(404);
    expect(response.headers()['x-robots-tag']).toBe('noindex, nofollow');
    expect(await response.text()).toMatch(/<meta name="robots" content="[^"]*noindex/);
  }
});

test('markdown nemůže obejít ověření tokenu', async ({ request }) => {
  const response = await request.get('/hodnoceni/neplatny', { headers: { Accept: 'text/markdown' } });
  expect(response.status()).toBe(404);
});

test('neplatné prokliky nevrací přesměrování', async ({ request }) => {
  for (const platform of ['google', 'firmy', 'facebook', 'cizi-platforma']) {
    const response = await request.get(`/hodnoceni/${'A'.repeat(43)}/${platform}`, { maxRedirects: 0 });
    expect(response.status()).toBe(404);
    expect(response.headers().location).toBeUndefined();
  }
});

test('hodnocení je zakázané v robots a není v sitemapě ani llms.txt', async ({ request }) => {
  expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /hodnoceni/');
  expect(await (await request.get('/sitemap.xml')).text()).not.toContain('/hodnoceni');
  expect(await (await request.get('/llms.txt')).text()).not.toContain('/hodnoceni');
});
