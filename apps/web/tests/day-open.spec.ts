import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * THE DAY OPENED IN HOURS (ADR-342): one ficha of the day under its week, the
 * same in the Month, the Agenda and the Board. It says the day as the paper
 * does, has no «+» of its own, closes with its arrow or Esc and gives the
 * focus back to its day; on a wide screen it is three days wide, under the day
 * touched and inside the grid; on a phone, the whole width.
 *
 * Reads only: any day of the fixture space will do, empty or full.
 */
const SPACE = 's:playwright';
/** Two days ahead, in Madrid: inside the month the Planner opens on, or the next. */
const DAY = new Date(Date.now() + 2 * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });

async function openOn(page: Page, view: 'month' | 'agenda' | 'board') {
  await page.goto(`/app/planner?view=${view}&d=${DAY}&scope=${SPACE}`);
  await waitForLoaded(page);
  const open = page.locator('main').locator(`[data-testid="day-open"][data-day="${DAY}"]`);
  await expect(open).toBeVisible({ timeout: 15_000 });
  return open;
}

test.describe('the open day (ADR-342)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  for (const view of ['month', 'agenda', 'board'] as const) {
    test(`${view}: the big number, no «+» of its own, the note at its foot`, async ({ page }) => {
      const open = await openOn(page, view);
      await expect(open.locator('header')).toContainText(String(Number(DAY.slice(8, 10))));
      await expect(open.getByRole('button', { name: /^(Add|Añadir)/ })).toHaveCount(0);
      await expect(open.locator('.df__input')).toBeVisible();
    });
  }

  test('the arrow closes it and the focus goes back to the day', async ({ page }) => {
    const open = await openOn(page, 'month');
    await open.getByTestId('day-open-close').click();
    await expect(open).toHaveCount(0);
    await expect(page.locator(`.cal__num[data-day="${DAY}"] .cal__day-num`)).toBeFocused();
    expect(new URL(page.url()).searchParams.has('d')).toBe(false);
  });

  test('Esc closes it too', async ({ page }) => {
    const open = await openOn(page, 'agenda');
    await page.keyboard.press('Escape');
    await expect(open).toHaveCount(0);
  });

  test('on a wide screen it is three days wide, under its day, never past the grid', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const open = await openOn(page, 'month');
    const card = (await open.boundingBox())!;
    const grid = (await page.locator('.cal__wkc').first().boundingBox())!;
    const day = (await page.locator(`.cal__num[data-day="${DAY}"]`).boundingBox())!;
    expect(card.width).toBeGreaterThan((grid.width * 3) / 7 - 24);
    expect(card.width).toBeLessThan((grid.width * 3) / 7 + 2);
    expect(card.x).toBeGreaterThanOrEqual(grid.x - 1);
    expect(card.x + card.width).toBeLessThanOrEqual(grid.x + grid.width + 1);
    // Under the day touched: its column is within the card's span.
    expect(day.x + day.width / 2).toBeGreaterThan(card.x);
    expect(day.x + day.width / 2).toBeLessThan(card.x + card.width);
  });
});
