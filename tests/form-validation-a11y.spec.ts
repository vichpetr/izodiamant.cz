import { test, expect, type Page } from '@playwright/test';

async function conversionEvents(page: Page) {
  return page.evaluate(() => (window.dataLayer ?? [])
    .map((entry) => Array.from(entry as ArrayLike<unknown>))
    .filter((entry) => entry[0] === 'event'));
}

const scenarios = [
  { title: 'Kontaktní formulář', prefix: 'contact', inquiry: false, fields: [
    { name: 'name', error: 'Jméno je povinné', value: 'Jan Novák' },
    { name: 'phone', error: 'Telefon je povinný', value: '777888999' },
    { name: 'message', error: 'Popis projektu je povinný', value: 'Prosím o nabídku sanace zdiva.' },
  ] },
  { title: 'Kalkulačka ceny sanace', prefix: 'calc', inquiry: false, fields: [
    { name: 'name', error: 'Jméno je povinné', value: 'Jan Novák' },
    { name: 'phone', error: 'Telefon je povinný', value: '777888999' },
  ] },
  { title: 'Kalkulačka zednických prací', prefix: 'calc', inquiry: true, fields: [
    { name: 'name', error: 'Jméno je povinné', value: 'Jan Novák' },
    { name: 'phone', error: 'Telefon je povinný', value: '777888999' },
  ] },
];

for (const scenario of scenarios) {
  test(`${scenario.title}: oznámí chyby, zaměří první pole a po opravě chyby odstraní`, async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('cookie-consent', 'true');
    });
    let apiRequests = 0;
    await page.route('**/api/send', (route) => {
      apiRequests += 1;
      return route.fulfill({ status: 200, json: { ok: true } });
    });

    await page.goto('/');
    if (scenario.prefix === 'calc') {
      if (scenario.inquiry) {
        await page.locator('#calculator').getByRole('button', { name: /Zednické a obkladačské práce/i }).click();
      }
      await page.getByRole('button', { name: /Pokračovat k odeslání/i }).click();
    }

    const form = page.locator(`#${scenario.prefix === 'calc' ? 'calculator' : 'contact'} form`);
    const submit = form.getByRole('button', { name: /^Odeslat/i });
    const name = form.locator(`#${scenario.prefix}-name`);
    await expect(form).toHaveAttribute('novalidate', '');
    for (const field of scenario.fields) {
      const input = form.locator(`#${scenario.prefix}-${field.name}`);
      await expect(input).toHaveAttribute('aria-required', 'true');
      await expect(input).not.toHaveAttribute('aria-invalid', 'true');
      await expect(input).not.toHaveAttribute('aria-describedby');
    }

    await submit.focus();
    await page.keyboard.press('Enter');
    await expect(name).toBeFocused();
    await expect(form.getByRole('alert')).toHaveCount(scenario.fields.length);
    await expect(form.locator('[aria-live]')).toHaveCount(0);
    const errorIds: string[] = [];
    for (const field of scenario.fields) {
      const input = form.locator(`#${scenario.prefix}-${field.name}`);
      await expect(input).toHaveAttribute('aria-invalid', 'true');
      const errorId = await input.getAttribute('aria-describedby');
      expect(errorId).toBeTruthy();
      errorIds.push(errorId!);
      const error = page.locator(`[id="${errorId}"]`);
      await expect(error).toBeVisible();
      await expect(error).toHaveText(field.error);
      await expect(error).toHaveAttribute('role', 'alert');
      await expect(input).toHaveAccessibleDescription(field.error);
    }
    expect(new Set(errorIds).size).toBe(errorIds.length);
    expect(apiRequests).toBe(0);
    expect(await conversionEvents(page)).toEqual([]);

    await submit.focus();
    await page.keyboard.press('Enter');
    await expect(name).toBeFocused();
    for (const [index, field] of scenario.fields.entries()) {
      const input = form.locator(`#${scenario.prefix}-${field.name}`);
      const errorId = await input.getAttribute('aria-describedby');
      expect(errorId).toBe(errorIds[index]);
      await input.fill(field.value);
      await expect(input).toBeFocused();
      await expect(input).not.toHaveAttribute('aria-invalid', 'true');
      await expect(input).not.toHaveAttribute('aria-describedby');
      await expect(page.locator(`[id="${errorId}"]`)).toHaveCount(0);

      const next = scenario.fields[index + 1];
      if (next) {
        await submit.focus();
        await page.keyboard.press('Enter');
        await expect(form.locator(`#${scenario.prefix}-${next.name}`)).toBeFocused();
      }
    }

    await expect(form.getByRole('alert')).toHaveCount(0);
    await expect(form.locator('[aria-invalid="true"]')).toHaveCount(0);
    expect(apiRequests).toBe(0);
    expect(await conversionEvents(page)).toEqual([]);
  });
}
