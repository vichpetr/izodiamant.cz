import { test, expect } from '@playwright/test';

test.describe('SEO and Metadata', () => {
  test('robots.txt is valid and accessible', async ({ request }) => {
    const response = await request.get('/robots.txt');
    expect(response.ok()).toBeTruthy();
    
    const text = await response.text();
    
    // Standard directives should be present (case-insensitive check for User-agent)
    expect(text.toLowerCase()).toContain('user-agent: *');
    expect(text).toContain('Sitemap: https://izodiamant.cz/sitemap.xml');
    
    // Content-Signal should be present (Agent-Ready requirement).
    // Ověřuje se význam, ne přesný řetězec – pořadí direktiv se může měnit a
    // natvrdo zadaná hodnota se rozešla s robots.txt (rozbitá CI po změně signálu).
    // Konkrétní hodnoty hlídá „Audit: robots.txt a AI crawleři“ v audit.spec.ts.
    const signal = text.match(/^Content-Signal:\s*(.+)$/m)?.[1] ?? '';
    expect(signal, 'Content-Signal chybí v robots.txt').toBeTruthy();
    expect(signal).toContain('search=yes');
    
    // AI bots should NOT be blocked anymore (based on Agent-Ready request)
    expect(text).not.toContain('User-agent: GPTBot\nDisallow: /');
  });

  test('homepage has correct Seznam Webmaster Tool meta tag', async ({ page }) => {
    await page.goto('/');
    const metaTag = await page.locator('meta[name="seznam-wmt"]');
    await expect(metaTag).toHaveAttribute('content', 'jBGItML1UXuDGvnSeGbBsYQ6hdrkMfeI');
  });

  test('sitemap.xml is accessible', async ({ request }) => {
    const response = await request.get('/sitemap.xml');
    expect(response.ok()).toBeTruthy();
    const text = await response.text();
    expect(text).toContain('<urlset');
    expect(text).toContain('https://izodiamant.cz');
  });
});

const SERVICE_H1: Record<string, RegExp> = {
  '/sluzby/diamantove-lano': /diamantovým lanem/i,
  '/sluzby/retezova-pila': /řetězovou pilou/i,
  '/sluzby/chemicka-injektaz': /chemická\s+injektáž/i,
  '/sluzby/sanace-vlhkeho-zdiva': /sanace\s+vlhkého\s+zdiva/i,
};

// Články, které Google ukazuje na dotazy služeb místo služebních stránek.
const ARTICLE_SERVICE_LINKS: Record<string, string[]> = {
  '/clanky/podrezani-kamenneho-zdiva': ['/sluzby/diamantove-lano'],
  '/clanky/podrezani-betonu': ['/sluzby/diamantove-lano'],
  '/clanky/podrezani-nebo-injektaz': ['/sluzby/diamantove-lano', '/sluzby/retezova-pila', '/sluzby/chemicka-injektaz'],
  '/clanky/kolik-stoji-podrezani-zdiva': ['/sluzby/diamantove-lano', '/sluzby/retezova-pila', '/sluzby/chemicka-injektaz'],
  '/clanky/jak-probiha-podrezani-domu': ['/sluzby/diamantove-lano', '/sluzby/retezova-pila', '/sluzby/chemicka-injektaz'],
  '/clanky/cena-sanace-vlhkeho-zdiva': ['/sluzby/diamantove-lano', '/sluzby/retezova-pila', '/sluzby/chemicka-injektaz'],
};

test.describe('SEO: cílení služeb a prolinkování z článků', () => {
  for (const [path, method] of Object.entries(SERVICE_H1)) {
    test(`${path} má H1 s názvem metody`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('h1')).toHaveText(method);
    });
  }

  for (const [path, services] of Object.entries(ARTICLE_SERVICE_LINKS)) {
    test(`${path} odkazuje na služby z textu článku`, async ({ page }) => {
      await page.goto(path);
      for (const href of services) {
        const links = page.locator(`article a[href="${href}"]`);
        // Jeden odkaz dává vždy dlaždice „Naše metody“ na konci; druhý musí být v textu.
        expect(await links.count(), `${path} → ${href}`).toBeGreaterThanOrEqual(2);
        for (const text of await links.allInnerTexts()) {
          expect(text.trim(), `${path} → ${href} má obecnou kotvu`).not.toMatch(/^(zde|tady|více|klikněte)$/i);
        }
      }
    });
  }
});
