import { test, expect } from '@playwright/test';

test.describe('Čitelnost homepage', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
  });

  test('reference následují hned po technologiích a před kalkulačkou', async ({ page }) => {
    await expect(page.locator('#reference')).toHaveCount(1);
    await expect(page.locator('#calculator')).toHaveCount(1);
    await expect(page.locator('#technologie + #reference')).toHaveCount(1);
    await expect(page.locator('#reference ~ #calculator')).toHaveCount(1);
    await expect(page.locator('a[href="/#reference"]').first()).toBeAttached();
    await expect(page.locator('#problemy a[href="/#calculator"]')).toBeAttached();
  });

  test('běžný text má na mobilu nejméně 16 px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const about = page.getByRole('region', { name: 'Proč svěřit sanaci vašeho domu nám?' });
    await expect(about.locator('p')).not.toHaveCount(0);

    for (const section of [about, page.locator('#problemy'), page.locator('#technologie')]) {
      const sizes = await section.locator('p, li').evaluateAll(elements =>
        elements.map(element => ({
          text: element.textContent,
          size: parseFloat(getComputedStyle(element).fontSize),
        })),
      );
      expect(sizes.length).toBeGreaterThan(0);
      for (const { text, size } of sizes) {
        expect(size, text ?? '').toBeGreaterThanOrEqual(16);
      }
    }
  });

  test('sekce o firmě má úvod a seznamy s body', async ({ page }) => {
    const about = page.getByRole('region', { name: 'Proč svěřit sanaci vašeho domu nám?' });
    await expect(about.locator('p').first()).toContainText('Sanace a podřezávání zdiva');
    const lists = about.getByRole('list');
    await expect(lists).toHaveCount(2);
    await expect(lists.first().getByRole('listitem')).toHaveCount(6);
    await expect(lists.last().getByRole('listitem')).toHaveCount(4);
    await expect(lists.last().getByRole('heading', { level: 3 })).toHaveCount(4);
  });
});
