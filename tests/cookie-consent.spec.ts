import { test, expect } from '@playwright/test';

const day = 24 * 60 * 60 * 1000;

test.beforeEach(async ({ page }) => {
  await page.route(/googletagmanager\.com|google-analytics\.com/, (route) => route.abort());
});

test('odmítnutí a povolení jsou v liště rovnocenné', async ({ page }) => {
  await page.goto('/cookies');
  const style = (name: string) =>
    page.getByRole('button', { name, exact: true }).evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.backgroundColor, s.color, s.fontSize, s.fontWeight, s.padding];
    });
  expect(await style('Odmítnout')).toEqual(await style('Povolit vše'));
});

test('souhlas jde odvolat v patičce a měřicí cookies zmizí', async ({ page }) => {
  await page.goto('/cookies');
  await page.getByRole('button', { name: 'Povolit vše' }).click();
  await page.evaluate(() => {
    document.cookie = '_ga=GA1.1.1.1; Path=/';
    document.cookie = '_gcl_aw=GCL.1.abc; Path=/';
    sessionStorage.setItem('izd-attribution', '{"utm_source":"test"}');
  });
  await page.getByRole('button', { name: 'Nastavení cookies' }).click();
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Odmítnout', exact: true }).click()]);
  expect(
    await page.evaluate(() => [localStorage.getItem('cookie-consent'), document.cookie, sessionStorage.getItem('izd-attribution')]),
  ).toEqual(['false', '', null]);
});

for (const [age, asked] of [[183, false], [185, true]] as const) {
  test(`po ${age} dnech od odmítnutí se web ${asked ? 'zeptá znovu' : 'neptá'}`, async ({ page }) => {
    await page.addInitScript((time) => {
      localStorage.setItem('cookie-consent', 'false');
      localStorage.setItem('cookie-consent-time', String(time));
    }, Date.now() - age * day);
    await page.goto('/cookies');
    await page.waitForLoadState('load');
    await page.waitForTimeout(1500);
    await expect(page.getByRole('button', { name: 'Odmítnout', exact: true })).toHaveCount(asked ? 1 : 0);
  });
}
