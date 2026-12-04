import { expect, type Locator, type Page } from '@playwright/test';

/**
 * THE AGENDA IN THREE DISTANCES (ADR-332 § 4) draws no record links of its
 * own: a row or a line opens its day in place, and the open day's boxes are
 * the links (a performance's page, a date's sheet). A trip's thread or line
 * opens its sheet straight away. Specs that reach a record from the Agenda
 * go through these two doors.
 */

/** Opens the first day the Agenda draws that is not a trip; its open card, or null when there is none. */
export async function openFirstDay(page: Page): Promise<Locator | null> {
  const main = page.locator('main');
  const door = main
    .locator('[data-testid="agenda-row"]:not([data-kind="travel_day"]) .ag-row__door')
    .or(main.getByTestId('agenda-line').filter({ hasNot: page.locator('.ag-line__strong', { hasText: '→' }) }))
    .first();
  if ((await door.count()) === 0) return null;
  await door.click();
  const open = main.getByTestId('day-open').first();
  await expect(open).toBeVisible({ timeout: 15_000 });
  return open;
}

/** The first trip the Agenda draws (its thread, its row or its line): it opens the trip's sheet. */
export function tripDoor(page: Page): Locator {
  const main = page.locator('main');
  return main
    .locator('[data-testid="agenda-leg"] button, [data-testid="agenda-row"][data-kind="travel_day"] .ag-row__door')
    .or(main.getByTestId('agenda-line').filter({ has: page.locator('.ag-line__strong', { hasText: '→' }) }))
    .first();
}

/**
 * Opens, of the first few days the Agenda draws, the first whose open card
 * holds `inside` (a performance's link, a date's sheet), and returns that
 * element; null when none of them does.
 */
export async function openDayWith(page: Page, inside: string, tries = 6): Promise<Locator | null> {
  const main = page.locator('main');
  const doors = main.locator('[data-testid="agenda-row"]:not([data-kind="travel_day"]) .ag-row__door, [data-testid="agenda-line"]');
  const n = Math.min(await doors.count(), tries);
  for (let i = 0; i < n; i++) {
    const door = doors.nth(i);
    // A row has no strong word: asking its text would wait out the test.
    const strong = door.locator('.ag-line__strong');
    if ((await strong.count()) > 0 && /→/.test((await strong.textContent()) ?? '')) continue;
    await door.click();
    const open = main.getByTestId('day-open').first();
    await expect(open).toBeVisible({ timeout: 15_000 });
    const hit = open.locator(inside).first();
    if ((await hit.count()) > 0) return hit;
    await open.getByTestId('day-open-close').click();
    await expect(main.getByTestId('day-open')).toHaveCount(0);
  }
  return null;
}

/** A date's door from the Agenda: a trip opens its sheet at once; else a date's box in its open day. */
export async function dateDoor(page: Page): Promise<Locator | null> {
  const trip = tripDoor(page);
  if ((await trip.count()) > 0) return trip;
  return openDayWith(page, 'a[href*="peek=date"]');
}
