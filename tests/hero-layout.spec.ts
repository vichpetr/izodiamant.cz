import { test, expect, type Page } from '@playwright/test';

type ShiftState = { total: number; lastShift: number };

declare global {
  interface Window {
    heroShifts: ShiftState;
  }
}

async function observeLayoutShifts(page: Page) {
  await page.addInitScript(() => {
    const state: ShiftState = { total: 0, lastShift: performance.now() };
    window.heroShifts = state;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
        if (!shift.hadRecentInput) {
          state.total += shift.value;
          state.lastShift = performance.now();
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
}

async function waitForLayout(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const image = document.querySelector<HTMLImageElement>('main > section img[src*="/images/references/"]');
    if (image) await image.decode();
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  await expect.poll(() => page.evaluate(() => performance.now() - window.heroShifts.lastShift)).toBeGreaterThan(1000);
}

test('mobilní homepage má CLS pod 0,1 po načtení hero', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium' || page.viewportSize()!.width > 500, 'Mobilní Chromium');
  await observeLayoutShifts(page);
  await page.goto('/');
  await waitForLayout(page);
  const cls = await page.evaluate(() => window.heroShifts.total);
  await test.info().attach('CLS', { body: JSON.stringify({ cls }), contentType: 'application/json' });
  expect(cls).toBeLessThan(0.1);
});

const apiUrl = process.env.NEXT_PUBLIC_REVIEWS_API_URL;
const liveApi = apiUrl && /^https?:\/\//i.test(apiUrl) && !/v[aá]s-[uú]čet|vas-ucet/.test(apiUrl);

for (const state of ['oba zdroje', 'jeden zdroj', 'výpadek'] as const) {
  test(`hero nemění rozměry po opožděném hodnocení: ${state}`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium' || !liveApi, 'Vyžaduje build s platnou NEXT_PUBLIC_REVIEWS_API_URL (lze použít mock URL).');
    if (page.viewportSize()!.width >= 1280) await page.setViewportSize({ width: 1440, height: 1000 });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let requested = false;
    await page.route(apiUrl!, async (route) => {
      requested = true;
      await gate;
      await route.fulfill({
        status: state === 'výpadek' ? 503 : 200,
        json: {
          sources: {
            firmy: { rating: 4.9, count: 26 },
            google: state === 'oba zdroje' ? { rating: 5, count: 6 } : null,
          },
          reviews: [],
        },
      });
    });
    await observeLayoutShifts(page);
    try {
      await page.goto('/');
      await expect.poll(() => requested).toBe(true);
      await waitForLayout(page);
      const hero = page.locator('main > section').first();
      const bounds = () => hero.evaluate((section) => ({
        height: section.getBoundingClientRect().height,
        headingTop: section.querySelector('h1')!.getBoundingClientRect().top,
      }));
      const before = await bounds();
      const response = page.waitForResponse(apiUrl!);
      release();
      await response;
      if (state !== 'výpadek') {
        await expect(hero.getByText(state === 'oba zdroje' ? '(32 hodnocení)' : '(26 hodnocení)', { exact: true })).toBeVisible();
      }
      await waitForLayout(page);
      const after = await bounds();
      expect(Math.abs(after.height - before.height)).toBeLessThan(0.5);
      expect(Math.abs(after.headingTop - before.headingTop)).toBeLessThan(0.5);
      const cls = await page.evaluate(() => window.heroShifts.total);
      await test.info().attach('CLS a rozměry hero', {
        body: JSON.stringify({ cls, before, after }), contentType: 'application/json',
      });
      expect(cls).toBeLessThan(0.1);
    } finally {
      release();
    }
  });
}
