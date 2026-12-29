import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { createHash } from 'crypto';
import { allReferences, referenceMetaDescription } from '../src/lib/references';
import calculatorData from '../src/data/calculator.json';

/**
 * Regresní testy k auditu webu (2026-07).
 * Hlídají body, které se snadno rozbijí zpět: jednotky cen, duplicitní obsah
 * ze staré verze webu, JSON-LD v serverovém HTML a og:url na podstránkách.
 */

const PAGES = [
  '/',
  '/sluzby/sanace-vlhkeho-zdiva',
  '/sluzby/diamantove-lano',
  '/sluzby/retezova-pila',
  '/sluzby/chemicka-injektaz',
  '/cookies',
  '/ochrana-udaju',
  '/doporuc-a-ziskej-odmenu',
  '/reference',
  '/reference/zleby',
];

test('Audit: hero nabízí zavolání a rozměrově stabilní fotku realizace', async ({ page }) => {
  await page.goto('/');
  const hero = page.locator('main > section').first();
  const phone = hero.getByRole('link', { name: 'Zavolat', exact: true });
  await expect(phone).toHaveAttribute('href', 'tel:+420737017012');

  for (const cta of [phone, hero.getByRole('link', { name: 'Orientační kalkulace' })]) {
    const box = await cta.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }

  const image = hero.locator('img[src*="/images/references/"]');
  await expect(image).toHaveCount(1);
  await expect(image).toHaveAttribute('alt', /\S+/);
  await expect(image).toHaveAttribute('width', /^[1-9]\d*$/);
  await expect(image).toHaveAttribute('height', /^[1-9]\d*$/);
  await expect(image).toHaveAttribute('sizes', /\S+/);
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
});

test.describe('Audit: og:url na podstránkách', () => {
  for (const path of PAGES) {
    test(`${path} má vlastní og:url i canonical`, async ({ page }) => {
      await page.goto(path);
      const expected = `https://izodiamant.cz${path === '/' ? '' : path}`;

      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', expected);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', expected);
    });
  }
});

test.describe('Audit: recenze jen z živého workeru (bez fallbacku)', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/*', async (route) => {
      if (route.request().resourceType() === 'fetch' &&
          new URL(route.request().url()).origin !== new URL(page.url()).origin) {
        await route.abort();
      } else {
        await route.continue();
      }
    });
  });

  test('/reference/zleby nezobrazí žádnou (záložní) recenzi bez workeru', async ({ page }) => {
    await page.goto('/reference/zleby');
    // Počkáme na vyrenderovaný nadpis reference – jistota, že klientský JS
    // (ProjectReview) proběhl a měl šanci recenzi případně zobrazit.
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // toHaveCount auto-retryuje; networkidle v CI nikdy nenastane (flaky).
    await expect(page.getByText(/Recenze z (Mapy\.com|Google)/)).toHaveCount(0);
    await expect(page.getByText('Zákazník IZODIAMANT')).toHaveCount(0);
  });

  test('sekce hodnocení na homepage se bez workeru nevykreslí', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#reviews')).toHaveCount(0, { timeout: 15000 });
  });
});

test.describe('Audit: živé souhrny hodnocení', () => {
  const apiUrl = process.env.NEXT_PUBLIC_REVIEWS_API_URL;
  test.skip(!apiUrl || apiUrl.includes('vas-ucet') || apiUrl.includes('vás-účet'), 'Vyžaduje build s URL recenzního API.');

  test('souhrn rozlišuje počty jednotlivých zdrojů', async ({ page }) => {
    await page.route(apiUrl!, (route) => route.fulfill({ json: {
      rating: 5, count: 32, reviews: [],
      sources: {
        firmy: { rating: 5, count: 26, error: null },
        google: { rating: 5, count: 6, error: null },
      },
    } }));
    await page.goto('/');
    await expect(page.getByText('26 hodnocení na Mapy.com', { exact: true })).toBeVisible();
    await expect(page.getByText('6 hodnocení na Google', { exact: true })).toBeVisible();
    await expect(page.getByText('12 hodnocení na Mapy.com', { exact: true })).toHaveCount(0);
  });

  test('při výpadku API se neukazuje zastaralý počet ani nula', async ({ page }) => {
    await page.route(apiUrl!, (route) => route.fulfill({ status: 503, json: {} }));
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(/\d+ hodnocení na (Mapy\.com|Google)/)).toHaveCount(0);
    await expect(page.getByText('(0 hodnocení)', { exact: true })).toHaveCount(0);
  });
});

test.describe('Audit: titulky značky', () => {
  test('každá stránka má „| IZODIAMANT" právě jednou (žádný zdvojený suffix)', async ({ request }) => {
    for (const path of PAGES) {
      const html = await (await request.get(path)).text();
      const title = html.match(/<title>(.*?)<\/title>/s)?.[1] ?? '';
      const count = (title.match(/IZODIAMANT/g) || []).length;
      expect(count, `${path} má chybný počet značky v titulku: "${title}"`).toBe(1);
    }
  });

  test('homepage má v titulku značku (kořenový segment – šablona se neaplikuje)', async ({ request }) => {
    const html = await (await request.get('/')).text();
    const title = html.match(/<title>(.*?)<\/title>/s)?.[1] ?? '';
    expect(title).toContain('| IZODIAMANT');
  });
});

test.describe('Audit: JSON-LD musí být v serverovém HTML', () => {
  // Přes next/script se JSON-LD vloží až po hydrataci – crawleři bez JS ho neuvidí.
  // Proto testujeme surové HTML z requestu, ne vyrenderovaný DOM.
  test('homepage obsahuje LocalBusiness (bez self-serving aggregateRating)', async ({ request }) => {
    const html = await (await request.get('/')).text();
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
      .map((m) => JSON.parse(m[1]));

    const business = blocks.find((b) => b['@type'] === 'LocalBusiness');
    expect(business, 'LocalBusiness JSON-LD chybí v serverovém HTML').toBeTruthy();
    expect(business.address.streetAddress).toBe('Mokrá Lhota 26');
    expect(business.telephone).toBe('+420737017012');
    expect(business.identifier).toBe('74650726');
    // Google zakazuje self-serving hodnocení na vlastní LocalBusiness – nesmí se vrátit.
    expect(business.aggregateRating, 'self-serving aggregateRating na LocalBusiness (zakázáno Googlem)').toBeUndefined();
  });

  test('nikde není self-serving Review/AggregateRating markup', async ({ request }) => {
    for (const path of ['/', '/sluzby/retezova-pila', '/reference/zleby']) {
      const html = await (await request.get(path)).text();
      const blocks = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
        .map((m) => JSON.parse(m[1]));
      const hasReview = blocks.some((b) => b['@type'] === 'Review');
      const hasAgg = blocks.some((b) => JSON.stringify(b).includes('AggregateRating'));
      expect(hasReview, `${path} má Review JSON-LD (self-serving, zakázáno)`).toBe(false);
      expect(hasAgg, `${path} má AggregateRating JSON-LD (self-serving, zakázáno)`).toBe(false);
    }
  });

  test('homepage obsahuje FAQPage', async ({ request }) => {
    const html = await (await request.get('/')).text();
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
      .map((m) => JSON.parse(m[1]));

    const faq = blocks.find((b) => b['@type'] === 'FAQPage');
    expect(faq, 'FAQPage JSON-LD chybí v serverovém HTML').toBeTruthy();
    expect(faq.mainEntity.length).toBeGreaterThanOrEqual(5);
  });

  for (const path of ['/sluzby/diamantove-lano', '/sluzby/retezova-pila', '/sluzby/chemicka-injektaz']) {
    test(`${path} obsahuje Service JSON-LD`, async ({ request }) => {
      const html = await (await request.get(path)).text();
      const blocks = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
        .map((m) => JSON.parse(m[1]));

      const service = blocks.find((b) => b['@type'] === 'Service');
      expect(service, 'Service JSON-LD chybí v serverovém HTML').toBeTruthy();
      expect(service.offers.priceSpecification.description).toContain('m²');
    });
  }
});

test('Audit: stránka sanace nabízí všechny tři metody s cenou z ceníku', async ({ request }) => {
  const html = await (await request.get('/sluzby/sanace-vlhkeho-zdiva')).text();
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
    .map((m) => JSON.parse(m[1]));
  const service = blocks.find((b) => b['@type'] === 'Service');
  expect(service, 'Service JSON-LD chybí v serverovém HTML').toBeTruthy();

  const rates = calculatorData.flatMap((m) => m.availableServices);
  for (const id of ['diamantove-lano', 'retezova-pila', 'chemicka-injektaz']) {
    const min = Math.min(...rates.filter((s) => s.id === id).map((s) => s.minPrice));
    const offer = service.offers.find((o: { url: string }) => o.url.endsWith(`/sluzby/${id}`));
    expect(offer?.priceSpecification.minPrice, id).toBe(min);
    expect(html).toContain(`href="/sluzby/${id}"`);
  }
});

test.describe('Audit: jednotky cen jsou všude m²', () => {
  test('nikde se neobjeví cena za bm', async ({ request }) => {
    for (const path of PAGES) {
      const html = await (await request.get(path)).text();
      // Rozsah realizace v referencích (např. "52 bm podřezání") je v pořádku –
      // popisuje délku podřezaného úseku. Zakázaná je jen cena za bm.
      expect(html, `${path} uvádí cenu za bm`).not.toMatch(/Kč\s*\/?\s*bm/);
    }
  });

  // Texty „od … Kč/m²“ jsou pevné; kalkulačka a JSON-LD berou minimum z
  // calculator.json. Musí sedět se stránkou služby, FAQ i llms.txt. (Ceník v adminu
  // se na veřejný web zatím nepropisuje.)
  test('„od … Kč/m²“ odpovídá minimu v calculator.json', async ({ request }) => {
    const services = calculatorData.flatMap((m) => m.availableServices);
    const ranges = Object.fromEntries(
      ['diamantove-lano', 'retezova-pila', 'chemicka-injektaz'].map((id) => [id, { min: Math.min(...services.filter((s) => s.id === id).map((s) => s.minPrice)) }]),
    );
    const faq = readFileSync(join(__dirname, '../src/data/faq.json'), 'utf8');
    const llms = readFileSync(join(__dirname, '../public/llms.txt'), 'utf8');
    for (const id of ['diamantove-lano', 'retezova-pila', 'chemicka-injektaz'] as const) {
      const min = ranges[id].min.toLocaleString('cs-CZ').replace(/\s/g, '[\\s\u00a0]');
      const re = new RegExp(`od ${min} Kč\\s*/\\s*m²`);
      const html = await (await request.get(`/sluzby/${id}`)).text();
      expect(html, `/sluzby/${id} neuvádí „od ${ranges[id].min} Kč/m²“`).toMatch(re);
      expect(llms, `llms.txt neuvádí „od ${ranges[id].min} Kč/m²“`).toMatch(re);
      expect(faq, `faq.json neuvádí „od ${ranges[id].min} Kč/m²“`).toMatch(re);
    }
  });

  test('ceníkové stránky uvádějí Kč / m²', async ({ request }) => {
    for (const path of ['/sluzby/diamantove-lano', '/sluzby/retezova-pila', '/sluzby/chemicka-injektaz']) {
      const html = await (await request.get(path)).text();
      expect(html, `${path} neuvádí cenu za m²`).toMatch(/Kč\s*\/\s*m²/);
    }
  });
});

test.describe('Audit: staré URL se přesměrovávají (duplicitní obsah)', () => {
  const OLD_URLS: [string, string][] = [
    ['/sluzby/sanace-pilou-s-diamantovym-lanem', '/sluzby/diamantove-lano'],
    ['/sluzby/sluzby-podrezani-retezovou-pilou', '/sluzby/retezova-pila'],
    ['/kontakt', '/'],
    ['/sluzby', '/'],
    ['/services', '/'],
    ['/clanky/vyuziti-sklepa', '/'],
    ['/reference/ref-1', '/reference'],
    ['/category/reference', '/reference'],
    // Strana 1 archivu má jedinou kanonickou URL (/reference).
    ['/reference/strana/1', '/reference'],
    ['/mesta', '/'],
    ['/mesta/pardubice', '/'],
  ];

  for (const [oldUrl, expectedPath] of OLD_URLS) {
    test(`${oldUrl} → ${expectedPath}`, async ({ request }) => {
      const res = await request.get(oldUrl, { maxRedirects: 0 });
      expect([301, 308], `${oldUrl} nevrací trvalé přesměrování`).toContain(res.status());

      const location = res.headers()['location'];
      expect(location).toBeTruthy();
      // Cíl může být hash odkaz na homepage (/#sluzby) i konkrétní stránka.
      expect(location.split('#')[0] || '/').toBe(expectedPath);
    });
  }

  test('skutečné stránky služeb zůstávají dostupné (žádný catch-all)', async ({ request }) => {
    for (const path of ['/sluzby/diamantove-lano', '/sluzby/retezova-pila', '/sluzby/chemicka-injektaz']) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), `${path} je omylem přesměrována`).toBe(200);
    }
  });
});

/**
 * Guard k hlášení Google Search Console „Stránka s přesměrováním".
 * Sám o sobě je ten stav informativní (staré URL správně 301/308 mizí ve
 * prospěch cílů), problém by ale nastal, kdyby do indexu poslaná URL (= je
 * v sitemapě) sama přesměrovávala nebo vracela 404. Pak by ji Google
 * nezaindexoval. Tenhle test hlídá, že každá URL ze sitemapy vrací 200
 * a že cíl každého legacy přesměrování je také dostupný (žádný řetězec do 404).
 */
test.describe('Audit: indexovatelné URL nikdy nepřesměrovávají', () => {
  test('každá URL v sitemap.xml vrací 200 (není redirect ani 404)', async ({ request }) => {
    const xml = await (await request.get('/sitemap.xml')).text();
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) =>
      m[1].replace('https://izodiamant.cz', '') || '/',
    );
    expect(locs.length, 'sitemap je prázdná').toBeGreaterThan(5);

    for (const path of locs) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), `${path} je v sitemapě, ale nevrací 200 (${res.status()})`).toBe(200);
    }
  });

  test('cíle legacy přesměrování jsou dostupné (žádný řetězec do 404)', async ({ request }) => {
    for (const target of ['/', '/reference', '/sluzby/diamantove-lano', '/sluzby/retezova-pila']) {
      const res = await request.get(target, { maxRedirects: 0 });
      expect(res.status(), `cíl ${target} není dostupný`).toBe(200);
    }
  });
});

test.describe('Audit: llms.txt', () => {
  test('public/llms.txt je shodný s konstantou pro middleware', () => {
    const root = join(__dirname, '..');
    const staticFile = readFileSync(join(root, 'public/llms.txt'), 'utf-8');
    const tsSource = readFileSync(join(root, 'src/lib/llms.ts'), 'utf-8');

    const match = tsSource.match(/export const LLMS_MD = `([\s\S]*)`;\s*$/);
    expect(match, 'LLMS_MD konstanta nenalezena').toBeTruthy();
    const fromTs = match![1].replace(/\\`/g, '`').replace(/\\\$\{/g, '${').replace(/\\\\/g, '\\');

    expect(fromTs, 'public/llms.txt a src/lib/llms.ts se rozešly').toBe(staticFile);
  });

  test('llms.txt je dostupný a uvádí ceny za m²', async ({ request }) => {
    const res = await request.get('/llms.txt');
    expect(res.ok()).toBeTruthy();
    const text = await res.text();
    expect(text).toContain('Kč/m²');
    expect(text).not.toContain('100% ochranu');
  });
});

test.describe('Audit: robots.txt a AI crawleři', () => {
  // Pozn.: testuje se repo verze (lokální server). Na produkci Cloudflare navíc
  // injektuje vlastní „Managed content“ blok – ten se spravuje v CF dashboardu.
  test('Content-Signal povoluje ai-input (jinak se web nedostane do AI odpovědí)', async ({ request }) => {
    const txt = await (await request.get('/robots.txt')).text();
    const signal = txt.match(/^Content-Signal:\s*(.+)$/m)?.[1] ?? '';
    expect(signal, 'Content-Signal chybí v robots.txt').toBeTruthy();
    // ai-input=no by popřelo celou agent-discovery vrstvu (llms.txt, agent-card, auth.md).
    expect(signal, 'ai-input=no blokuje použití obsahu v AI odpovědích').toContain('ai-input=yes');
    expect(signal).toContain('search=yes');
  });

  test('robots.txt odkazuje na sitemapu a nezakazuje obsah', async ({ request }) => {
    const txt = await (await request.get('/robots.txt')).text();
    expect(txt).toContain('Sitemap: https://izodiamant.cz/sitemap.xml');
    const disallows = [...txt.matchAll(/^Disallow:\s*(.+)$/gm)].map((m) => m[1].trim());
    // Odkazy na hodnocení a odhlášení patří konkrétním lidem a nesmějí do indexu.
    const allowed = new Set(['/cdn-cgi/', '/sprava', '/hodnoceni/', '/odhlasit/', '']);
    const contentBlocked = disallows.filter((d) => !allowed.has(d));
    expect(contentBlocked, `robots.txt blokuje obsah: ${contentBlocked.join(', ')}`).toEqual([]);
  });
});

test.describe('Audit: nenabízíme vysoušení (konzistence napříč zdroji)', () => {
  // Majitel potvrdil: vysoušení/elektroosmózu firma NEDĚLÁ. FAQ i llms.txt to
  // uvádějí správně – agent-facing soubory to dřív tvrdily opačně („dewatering“).
  const AGENT_FILES = [
    '/.well-known/agent-card.json',
    '/.well-known/agent-skills/index.json',
    '/.well-known/agent-skills/get-services/SKILL.md',
    '/.well-known/ai-catalog.json',
  ];

  for (const path of AGENT_FILES) {
    test(`${path} nenabízí vysoušení`, async ({ request }) => {
      const body = (await (await request.get(path)).text()).toLowerCase();
      expect(body, `${path} nabízí dewatering/vysoušení, které firma neposkytuje`)
        .not.toMatch(/dewater|vysouš|vysuš/);
    });
  }

  test('digest v agent-skills/index.json odpovídá skutečnému SKILL.md', () => {
    // Vymyšlený digest = agent ověřující integritu skill odmítne. Hlídáme, aby
    // se hash nerozešel s obsahem při každé úpravě SKILL.md.
    const root = join(__dirname, '..');
    const index = JSON.parse(
      readFileSync(join(root, 'public/.well-known/agent-skills/index.json'), 'utf-8'),
    );
    const skill = readFileSync(
      join(root, 'public/.well-known/agent-skills/get-services/SKILL.md'),
    );
    const real = `sha256:${createHash('sha256').update(skill).digest('hex')}`;
    expect(index.skills[0].digest, 'digest se rozešel s obsahem SKILL.md').toBe(real);
  });

  test('agent-skills/index.json odpovídá Agent Skills Discovery 0.2.0', async ({ request }) => {
    const index = await (await request.get('/.well-known/agent-skills/index.json')).json();
    expect(index.$schema).toBe('https://schemas.agentskills.io/discovery/0.2.0/schema.json');
    for (const skill of index.skills) {
      expect(skill.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(skill.type).toBe('skill-md');
      expect(skill.description).toBeTruthy();
      const { origin, pathname } = new URL(skill.url);
      expect(origin).toBe('https://izodiamant.cz');
      const file = await request.get(pathname);
      expect(file.ok(), `${skill.url} neexistuje`).toBeTruthy();
      const real = createHash('sha256').update(await file.body()).digest('hex');
      expect(skill.digest).toBe(`sha256:${real}`);
    }
  });

  test('ai-catalog.json je platný ARD katalog a odkazuje na existující soubory', async ({ request }) => {
    const res = await request.get('/.well-known/ai-catalog.json');
    expect(res.headers()['content-type']).toContain('application/ai-catalog+json');
    expect(res.headers()['access-control-allow-origin']).toBe('*');
    const catalog = await res.json();
    expect(catalog.specVersion).toBe('0.9');
    expect(catalog.entries.length).toBeGreaterThan(0);
    const ids = catalog.entries.map((e: { identifier: string }) => e.identifier);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of catalog.entries) {
      expect(entry.identifier).toMatch(/^urn:air:izodiamant\.cz:[a-z0-9/-]+(:[a-z0-9-]+)?$/);
      expect(entry.displayName).toBeTruthy();
      expect(entry.type).toMatch(/^(application\/agent-skills\+md|text\/markdown)$/);
      expect(entry).not.toHaveProperty('data');
      expect(Array.isArray(entry.representativeQueries)).toBe(true);
      expect(entry.representativeQueries.length).toBeGreaterThanOrEqual(2);
      expect(entry.representativeQueries.length).toBeLessThanOrEqual(5);
      const { origin, pathname } = new URL(entry.url);
      expect(origin).toBe('https://izodiamant.cz');
      const file = await request.get(pathname);
      expect(file.ok(), `${entry.url} neexistuje`).toBeTruthy();
      expect(file.headers()['content-type']).toContain('text/markdown');
    }
    const home = await request.get('/');
    expect(home.headers()['link']).toContain('</.well-known/ai-catalog.json>; rel="ai-catalog"');
  });
});

test.describe('Audit: agent-discovery auth.md', () => {
  test('/auth.md se servíruje s H1 „auth.md"', async ({ request }) => {
    const res = await request.get('/auth.md');
    expect(res.ok(), '/auth.md není dostupný').toBeTruthy();
    const body = await res.text();
    // Audit isitagentready vyžaduje H1 obsahující „auth.md".
    expect(body).toMatch(/^#\s*auth\.md/m);
  });

  test('/auth.md není přebit markdown-negociací (nevrací llms summary)', async ({ request }) => {
    // Middleware negociuje Accept: text/markdown na běžných stránkách a vrací LLMS_MD.
    // Reálný statický .md soubor se ale musí servírovat sám za sebe – jinak by
    // /auth.md ztratilo svůj heading a audit by spadl.
    const res = await request.get('/auth.md', { headers: { Accept: 'text/markdown' } });
    const body = await res.text();
    expect(body).toMatch(/^#\s*auth\.md/m);
    expect(body, '/auth.md vrací obsah llms.txt místo sebe').not.toContain('Sanace a podřezávání zdiva');
  });

  test('markdown-negociace stále funguje na běžných stránkách', async ({ request }) => {
    const res = await request.get('/sluzby/diamantove-lano', { headers: { Accept: 'text/markdown' } });
    expect(await res.text()).toContain('IZODIAMANT - Sanace a podřezávání zdiva');
  });

  test('oauth-protected-resource má povinná pole', async ({ request }) => {
    const res = await request.get('/.well-known/oauth-protected-resource');
    const json = await res.json();
    expect(json.resource).toBe('https://izodiamant.cz');
    expect(json).toHaveProperty('authorization_servers');
    expect(json).toHaveProperty('scopes_supported');
    expect(json.bearer_methods_supported).toContain('header');
  });
});

test.describe('Audit: nedoložitelná tvrzení', () => {
  const BANNED = [
    'vydrží navždy',
    'nikdy nevrátí',
    'neprostupnou bariéru',
    'nepřekonatelnou bariéru',
    'absolutní špičku',
  ];

  for (const path of PAGES) {
    test(`${path} neobsahuje přehnaná tvrzení`, async ({ page }) => {
      await page.goto(path);
      const body = (await page.locator('body').innerText()).toLowerCase();
      for (const phrase of BANNED) {
        expect(body, `${path} obsahuje "${phrase}"`).not.toContain(phrase.toLowerCase());
      }
    });
  }

  test('nikde neslibujeme dopravu ani prohlídku zdarma', async ({ page }) => {
    for (const path of PAGES) {
      await page.goto(path);
      const body = await page.locator('body').innerText();
      expect(body, `${path} slibuje službu zdarma`).not.toMatch(/(?:doprav|prohlíd|obhlíd)[^.!?]{0,120}zdarma/i);
    }
  });

  test('nikde neslibujeme prodlouženou záruku nad rámec zákona', async ({ page }) => {
    // Majitel potvrdil: poskytuje jen zákonnou záruku. Web dřív tvrdil
    // „prodloužená záruka nad rámec zákonné lhůty“ – nepravdivý slib.
    for (const path of PAGES) {
      await page.goto(path);
      const body = (await page.locator('body').innerText()).toLowerCase();
      expect(body, `${path} slibuje prodlouženou záruku`).not.toContain('prodloužen');
      expect(body, `${path} slibuje záruku nad rámec zákona`).not.toContain('nad rámec zákon');
    }
  });

  test('slogan se v těle stránky služby neopakuje', async ({ page }) => {
    await page.goto('/sluzby/diamantove-lano');
    const body = await page.locator('body').innerText();
    const occurrences = (body.match(/vracíme zdraví vaší stavbě/gi) || []).length;
    // Slogan patří do hlavičky/patičky, ne do technických kolonek a odstavců.
    expect(occurrences, 'slogan se v těle stránky opakuje').toBeLessThanOrEqual(1);
  });
});

/**
 * Bing Webmaster Tools: „Meta descriptions on many of your pages are too short."
 * Nálezem bylo 7 detailů referencí (~60–80 znaků). Popis se skládá v
 * referenceMetaDescription(); test hlídá délku i povinnou brand promise.
 */
test.describe('Audit: délka meta description u referencí', () => {
  test('každý detail reference má popis 110–160 znaků se sloganem', () => {
    for (const project of allReferences) {
      const description = referenceMetaDescription(project);
      expect(description.length, `${project.id}: „${description}"`).toBeGreaterThanOrEqual(110);
      expect(description.length, `${project.id}: „${description}"`).toBeLessThanOrEqual(160);
      expect(description, `${project.id} nemá brand promise`).toContain('Vracíme zdraví vaší stavbě.');
      // „Sanace zdiva: Sanace zdiva, Dalečín" – zdvojený prefix.
      expect(description, `${project.id} má zdvojený prefix`).not.toMatch(/Sanace zdiva: Sanace/i);
    }
  });

  test('detail reference servíruje složený popis v HTML', async ({ request }) => {
    const project = allReferences.find((r) => r.id === 'zleby')!;
    const html = await (await request.get('/reference/zleby')).text();
    const match = html.match(/<meta name="description" content="([^"]+)"/);
    expect(match, 'chybí meta description').not.toBeNull();
    const description = match![1].replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
    expect(description).toBe(referenceMetaDescription(project));
  });
});

/**
 * Re-audit 2026-09: PR #85 sjednotil dojezd zednických prací na 50 km v textech,
 * ale Service JSON-LD zůstal na geoRadius 60000 – člověk četl 50 km, Google 60 km.
 * Test váže strojově čitelný poloměr na všechna „X km od Nových Hradů" v HTML
 * i na llms.txt, takže příští změna dojezdu musí projít všemi povrchy.
 */
test.describe('Audit: dojezd zednických prací souhlasí napříč povrchy', () => {
  test('geoRadius v Service JSON-LD = km uváděné v textu a llms.txt', async ({ request }) => {
    const html = await (await request.get('/sluzby/zednicke-a-obkladacske-prace')).text();
    const service = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
      .map((m) => JSON.parse(m[1]))
      .find((b) => b['@type'] === 'Service');
    expect(service, 'Service JSON-LD chybí').toBeTruthy();
    const radiusKm = Number(service.areaServed.geoRadius) / 1000;

    const found: string[] = [];
    for (const path of ['/sluzby/zednicke-a-obkladacske-prace', '/kde-pusobime', '/']) {
      const pageHtml = await (await request.get(path)).text();
      for (const m of pageHtml.matchAll(/(\d+)\s*km od Nových Hradů/g)) found.push(`${path}: ${m[1]} km`);
    }
    const llms = readFileSync(join(process.cwd(), 'public/llms.txt'), 'utf-8');
    for (const m of llms.matchAll(/do cca (\d+)\s*km/g)) found.push(`llms.txt: ${m[1]} km`);

    expect(found.length, 'nenalezen žádný údaj o dojezdu v textu').toBeGreaterThanOrEqual(3);
    for (const entry of found) {
      expect(entry, `nesouhlasí s geoRadius (${radiusKm} km)`).toMatch(new RegExp(`: ${radiusKm} km$`));
    }
  });
});

/** Google popis nad ~160 znaků utne – slogan na konci by z výpisu vypadl. */
test.describe('Audit: délka meta description homepage', () => {
  test('homepage má popis ≤ 160 znaků se sloganem', async ({ request }) => {
    const html = await (await request.get('/')).text();
    const match = html.match(/<meta name="description" content="([^"]+)"/);
    expect(match, 'chybí meta description').not.toBeNull();
    const description = match![1].replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
    expect(description.length, `„${description}"`).toBeLessThanOrEqual(160);
    expect(description).toContain('Vracíme zdraví vaší stavbě.');
  });
});

/**
 * GSC 2026-09: /.well-known/oauth-protected-resource skončil v „Procházeno –
 * momentálně neindexováno". Soubory pro agenty do výsledků hledání nepatří.
 * _headers aplikuje až Cloudflare (statické assety workeru, ne `next start`), proto se testuje
 * přímo soubor.
 */
test.describe('Audit: public/_headers', () => {
  const headers = readFileSync(join(process.cwd(), 'public/_headers'), 'utf-8');

  test('/.well-known/* má noindex', () => {
    expect(headers).toMatch(/^\/\.well-known\/\*\n\s+X-Robots-Tag:\s*noindex/m);
  });

  test('ai-catalog.json má typ, CORS a odkaz z homepage', () => {
    expect(headers).toMatch(
      /^\/\.well-known\/ai-catalog\.json\n\s+Content-Type: application\/ai-catalog\+json\n\s+Access-Control-Allow-Origin: \*$/m,
    );
    expect(headers).toContain('</.well-known/ai-catalog.json>; rel="ai-catalog"');
  });

  test('žádné globální X-Robots-Tag: index (spojilo by se s noindex čárkou)', () => {
    expect(headers).not.toMatch(/^\/\*\n\s+X-Robots-Tag:\s*index/m);
  });
});

/**
 * SEO audit 2026-09/10: pět stránek mělo meta description nad 160 znaků (Google
 * popis utne) a jedna titulek na 70 znaků. Dřív to hlídal jen seznam PAGES a
 * detaily referencí, takže nová stránka proklouzla. Tohle jde přes celou sitemapu.
 */
test.describe('Audit: délka titulků a popisů na všech stránkách', () => {
  test('každá URL ze sitemapy má titulek ≤ 60 a popis 110–160 znaků', async ({ request }) => {
    const xml = await (await request.get('/sitemap.xml')).text();
    const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
      (m) => m[1].replace('https://izodiamant.cz', '') || '/',
    );
    expect(paths.length, 'sitemap je prázdná').toBeGreaterThan(5);

    const decode = (s: string) =>
      s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');

    for (const path of paths) {
      const html = await (await request.get(path)).text();
      const title = decode(html.match(/<title>(.*?)<\/title>/s)?.[1] ?? '');
      const description = decode(html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '');

      expect(title.length, `${path}: titulek „${title}" je dlouhý`).toBeLessThanOrEqual(60);
      expect(description.length, `${path}: popis „${description}" je dlouhý`).toBeLessThanOrEqual(160);
      expect(description.length, `${path}: popis „${description}" je krátký`).toBeGreaterThanOrEqual(110);
    }
  });
});

/**
 * Články na sebe navzájem neodkazovaly – 2–3 odkazy na článek proti 45 na
 * stránku služby. Sekci „Další z rádce“ vykresluje ArticleLayout všem článkům.
 */
test.describe('Audit: články odkazují na další články', () => {
  for (const slug of ['podrezani-nebo-injektaz', 'podrezani-betonu', 'kolik-stoji-podrezani-zdiva']) {
    test(`/clanky/${slug} má sekci s dalšími články`, async ({ request }) => {
      const html = await (await request.get(`/clanky/${slug}`)).text();
      expect(html, 'chybí sekce Další z rádce').toContain('Další z rádce');

      const links = new Set(
        [...html.matchAll(/href="\/clanky\/([a-z0-9-]+)"/g)].map((m) => m[1]).filter((s) => s !== slug),
      );
      expect(links.size, `${slug} neodkazuje na jiné články`).toBeGreaterThanOrEqual(3);
    });
  }
});

/**
 * Měření 16. 10. 2026: /_next/static/* chodilo s „max-age=0, must-revalidate", takže
 * vracející se návštěvník znovu ověřoval každý JS i CSS. Názvy těch souborů obsahují
 * hash obsahu, takže je lze cachovat natrvalo. Hlídáno na souboru – _headers aplikuje
 * až Cloudflare, ne `next start`.
 */
test.describe('Audit: cache statických assetů', () => {
  test('/_next/static/* má immutable cache', () => {
    const headers = readFileSync(join(process.cwd(), 'public/_headers'), 'utf-8');
    expect(headers).toMatch(/^\/_next\/static\/\*\n\s+Cache-Control:[^\n]*immutable/m);
  });
});
