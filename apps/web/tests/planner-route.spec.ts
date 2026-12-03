import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';
import { clearAgenda, plantAgenda, type PlantedAgenda } from './agenda-fixture';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * LA RUTA, THE AGENDA FOLDED (ADR-332 § 5, tarea 220): «Plegar» / «Abrir»
 * beside the drawing's word, remembered per device; folded, a vertical line,
 * a day per row at one height (the time is distance), the tour the sunk
 * ground behind its days. A finger touches the tramo, not the row, and it
 * opens in place the open Agenda's own ficha or tray; touched again it folds.
 * The clash is seen with «Quién falta» off; a month fits a phone's screen.
 *
 * Plants the Agenda's fortnight (`agenda-fixture.ts`) so there is always a
 * tramo to open. Runs against `vite dev` and the suites' Supabase.
 */

const FOLD_KEY = 'hour:planner:agenda-folded';

/** `folded` null leaves the remembered fold alone (a reload must read it back). */
async function route(page: Page, folded: 'on' | null = 'on') {
  await page.addInitScript(
    ([key, value]) => {
      if (value) localStorage.setItem(key, value);
      localStorage.setItem('hour:planner:who-out', 'off');
    },
    [FOLD_KEY, folded] as const,
  );
  await page.goto('/h/planner?view=agenda&scope=s:playwright');
  await waitForLoaded(page);
}

test.describe('the route (ADR-332 § 5)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  let made: PlantedAgenda | null = null;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await browser.newPage();
    await page.goto('/h/today');
    made = await plantAgenda(page);
    await page.close();
  });

  test.afterAll(async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await browser.newPage();
    await page.goto('/h/today');
    await clearAgenda(page, made);
    await page.close();
  });

  test('«PLEGAR» FOLDS THE AGENDA INTO THE ROUTE, «ABRIR» OPENS IT, AND THE FOLD IS REMEMBERED', async ({ page }) => {
    await route(page, null);
    const fold = page.getByTestId('agenda-fold');
    if (await page.getByTestId('agenda-route').count()) await fold.click();
    await expect(page.getByTestId('agenda-today')).toBeVisible();
    await expect(page.getByTestId('agenda-route')).toHaveCount(0);
    await fold.click();
    await expect(page.getByTestId('agenda-route')).toBeVisible();
    await expect(page.getByTestId('agenda-next')).toHaveCount(0);
    expect(await page.evaluate((k) => localStorage.getItem(k), FOLD_KEY)).toBe('on');
    // Every day a row, the empty ones too: consecutive days, no hole.
    const days = await page.locator('[data-testid="route-row"]').evaluateAll((rows) => rows.map((r) => (r as HTMLElement).dataset.row ?? ''));
    expect(days.length).toBeGreaterThanOrEqual(28);
    for (let i = 1; i < days.length; i++) {
      expect(Date.parse(days[i]) - Date.parse(days[i - 1]), `a day missing after ${days[i - 1]}`).toBe(86_400_000);
    }
    // Today is the one full piece.
    await expect(page.locator('[data-testid="route-row"].rt__row--today')).toHaveCount(1);
    await page.reload();
    await waitForLoaded(page);
    await expect(page.getByTestId('agenda-route')).toBeVisible();
    await page.getByTestId('agenda-fold').click();
    await expect(page.getByTestId('agenda-route')).toHaveCount(0);
    await expect(page.getByTestId('agenda-today')).toBeVisible();
  });

  test('A TRAMO OPENS IN PLACE THE AGENDA’S OWN PIECE, AND FOLDS AGAIN', async ({ page }) => {
    await route(page);
    // A stop's tramo (a trip's opens its sheet instead).
    const row = page.locator('[data-testid="route-row"]:has(.rt__seg--stop):has([data-testid="route-tramo"])').first();
    await expect(row).toHaveCount(1);
    const tramo = row.getByTestId('route-tramo');
    await expect(tramo).toHaveAttribute('aria-expanded', 'false');
    const box = await tramo.boundingBox();
    expect(box, 'the tramo has no box').not.toBeNull();
    await tramo.click();
    await expect(tramo).toHaveAttribute('aria-expanded', 'true');
    const piece = page.locator('.rt__piece').first();
    await expect(piece.locator('[data-testid="agenda-stop"], [data-testid="agenda-tour"]').first()).toBeVisible();
    // In place: under the tramo, never at the top of the list.
    const top = (await piece.boundingBox())!.y;
    expect(top).toBeGreaterThan(box!.y);
    await tramo.click();
    await expect(page.locator('.rt__piece')).toHaveCount(0);
  });

  test('THE TRAMO IS TOUCHED, NOT DRAWN FAT: 44 PX OF REACH ON A COARSE POINTER (rule 21)', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await route(page);
    const reach = await page.evaluate(() => {
      const b = document.querySelector<HTMLElement>('[data-testid="route-tramo"]');
      if (!b) return null;
      const r = b.getBoundingClientRect();
      const after = getComputedStyle(b, '::after');
      return { drawn: r.width, reach: r.width - 2 * parseFloat(after.left || '0') };
    });
    expect(reach, 'no tramo on the route').not.toBeNull();
    expect(reach!.drawn).toBeLessThan(44);
    expect(reach!.reach).toBeGreaterThanOrEqual(44);
    await ctx.close();
  });

  test('THE CLASH IS SEEN WITH «QUIÉN FALTA» OFF: ITS RING, ITS STYLE AND ITS SENTENCE (ADR-332 § 6)', async ({ page }) => {
    await route(page);
    await expect(page.getByTestId('route-away')).toHaveCount(0);
    const said = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-testid="route-clash"]')].map((el) => {
        const seg = el.closest('[data-testid="route-row"]')?.querySelector<HTMLElement>('[data-testid="route-seg"]');
        return { words: (el.textContent ?? '').trim(), ring: seg ? getComputedStyle(seg).outlineStyle : 'none' };
      }),
    );
    for (const c of said) {
      expect(c.words, 'a clash with no sentence').not.toBe('');
      expect(c.ring, 'a clash in colour alone, or not on its tramo').not.toBe('none');
    }
  });

  test('A MONTH FITS A PHONE: ROWS OF ABOUT 19 PX, NO SIDEWAYS SCROLL, 25 DAYS OR MORE ON 390 × 844', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await route(page);
    const m = await page.evaluate(async () => {
      const first = document.querySelector<HTMLElement>('[data-testid="route-row"]:not(.rt__row--today) .rt__bg');
      const n = document.querySelector<HTMLElement>('[data-testid="route-row"] .rt__n');
      const edge = Math.max(0, ...['.cal__toolbar', '.cal .lenshead'].map((s) => document.querySelector(s)?.getBoundingClientRect().bottom ?? 0));
      document.documentElement.style.scrollBehavior = 'auto';
      window.scrollBy(0, (n?.getBoundingClientRect().top ?? 0) - edge);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const pinned = Math.max(0, ...['.cal__toolbar', '.cal .lenshead'].map((s) => document.querySelector(s)?.getBoundingClientRect().bottom ?? 0));
      const isle = [...document.querySelectorAll<HTMLElement>('[class*="isle"]')].map((e) => e.getBoundingClientRect().top).filter((t) => t > innerHeight / 2);
      const floor = isle.length ? Math.min(...isle) : innerHeight;
      const shown = [...document.querySelectorAll<HTMLElement>('[data-testid="route-row"] .rt__n')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.top >= pinned - 1 && r.bottom <= floor;
      }).length;
      return { row: first?.getBoundingClientRect().height ?? 0, shown, sideways: document.documentElement.scrollWidth - innerWidth };
    });
    expect(m.row).toBeGreaterThanOrEqual(18);
    expect(m.row).toBeLessThanOrEqual(21);
    expect(m.sideways, 'the route scrolls sideways at 390').toBeLessThanOrEqual(0);
    expect(m.shown, 'less than most of a month on a phone').toBeGreaterThanOrEqual(25);
    await ctx.close();
  });
});
