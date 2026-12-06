import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';
import { AGENDA_MARK, clearAgenda, plantAgenda, type PlantedAgenda } from './agenda-fixture';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * THE AGENDA IN THREE DISTANCES (ADR-332 § 4, tarea 218; it was ADR-211's
 * diary): today's full piece, «Lo siguiente» open, «Después» one line each,
 * in that order. A trip is the thread between fichas or its own line; one
 * into the city of a loose ficha, on its days, is a row of that ficha read as
 * the thread (225), never a piece behind it; free days are one line; the week is never a word; the month
 * stays said while you scroll; what a performance of the next two weeks
 * still needs is said beside it, amber once; a day opens in place and moves
 * nothing already on screen.
 * The `playwright` space is empty from today on, so the spec plants its own
 * fortnight (`agenda-fixture.ts`: performances, one trip) and takes it back
 * after; the skips stay only as a guard against a plant the API refused.
 *
 * Runs against a deployed origin (`PW_BASE_URL`), never `vite preview`.
 */

async function agenda(page: Page) {
  await page.goto('/app/planner?view=agenda&scope=s:playwright');
  await waitForLoaded(page);
}

test.describe('the agenda (ADR-211)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  let made: PlantedAgenda | null = null;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await browser.newPage();
    await page.goto('/app/today');
    made = await plantAgenda(page);
    await page.close();
  });

  test.afterAll(async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await browser.newPage();
    await page.goto('/app/today');
    await clearAgenda(page, made);
    await page.close();
  });

  test('THREE DISTANCES, IN A FIXED ORDER, AND «WEEK» IS SAID NOWHERE', async ({ page }) => {
    await agenda(page);
    const main = page.locator('main');
    expect(await main.innerText()).not.toMatch(/\b(week|semana|setmana|semaine)\b/i);
    // Today is the one full piece, then «Lo siguiente», then «Después»: never another order.
    const order = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.ag > [data-testid]')]
        .map((el) => el.dataset.testid)
        .filter((id) => id === 'agenda-today' || id === 'agenda-next' || id === 'agenda-after'),
    );
    expect(order[0], 'today is not the first piece').toBe('agenda-today');
    expect(order.filter((id) => id === 'agenda-today'), 'today drawn twice').toHaveLength(1);
    if (order.includes('agenda-next') && order.includes('agenda-after')) {
      expect(order.indexOf('agenda-next')).toBeLessThan(order.indexOf('agenda-after'));
    }
    // Every line of «Después» names something: never an empty line.
    const empty = await page.evaluate(
      () => [...document.querySelectorAll<HTMLElement>('[data-testid="agenda-line"], [data-testid="agenda-tour-line"]')].filter((l) => !l.querySelector('.ag-line__strong')?.textContent?.trim()).length,
    );
    expect(empty, 'lines with nothing in them').toBe(0);
  });

  test('A TRIP INTO ITS CITY\'S FICHA IS A ROW OF ITS DAY, READ AS THE THREAD (225): never a piece behind the ficha', async ({ page }) => {
    test.skip(!made?.dates.length, 'the trip was not planted');
    await agenda(page);
    // The planted fortnight is one Girona ficha with the trip Barcelona → Girona of tomorrow inside it.
    const stop = page.getByTestId('agenda-stop').filter({ has: page.getByTestId('agenda-trip') });
    await expect(stop).toHaveCount(1);
    const trip = stop.getByTestId('agenda-trip');
    await expect(trip).toHaveCount(1);
    const tomorrow = new Date(Date.parse(`${made!.today}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    await expect(trip).toHaveAttribute('data-day', tomorrow);
    expect(await trip.innerText()).toMatch(/→/);
    await expect(page.getByTestId('agenda-leg')).toHaveCount(0);
    await expect(page.getByTestId('agenda-line').filter({ hasText: '→' })).toHaveCount(0);
    await expect(page.getByTestId('agenda-row').filter({ hasText: `${AGENDA_MARK} trip` })).toHaveCount(0);
  });

  test('NOTHING CLAIMED BEFORE EVERY READ IS IN: no free nights while the dates are on their way, and a failure is said', async ({ page }) => {
    // The audit of 29-11: with `/api/dates` slow or failing, the agenda said
    // «19 noches libres» for ~7 s with the trip that fills them missing.
    test.setTimeout(60_000);
    let fail = true;
    await page.route('**/api/dates**', async (route) => {
      if (fail) return route.abort();
      return route.continue();
    });
    await page.goto('/app/planner?view=agenda&scope=s:playwright');
    // The loading is said in words: the line above the rows keeps its place
    // (and its `role="status"`) whether it is loading or not (ADR-340 § 1).
    const loadingSaid = page.locator('.ag [role="status"]').filter({ hasText: /loading…|cargando…|carregant…|chargement…/ });
    await expect(loadingSaid).toBeVisible({ timeout: 15_000 });
    for (let i = 0; i < 6; i++) {
      await expect(page.getByTestId('agenda-free')).toHaveCount(0);
      if (await page.locator('.cal__fail').isVisible()) break;
      await page.waitForTimeout(1_000);
    }
    // The retries run out: the failure is said, with the way back.
    await expect(page.locator('.cal__fail')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('agenda-free')).toHaveCount(0);
    fail = false;
    await page.locator('.cal__fail').getByRole('button').click();
    await expect(page.locator('.cal__fail')).toHaveCount(0, { timeout: 15_000 });
    await expect(loadingSaid).toHaveCount(0, { timeout: 15_000 });
  });

  test('WHAT IS OPEN IS GREY, AMBER ONLY WITH HURRY, AND ONLY IN THE NEXT TWO WEEKS', async ({ page }) => {
    await agenda(page);
    const words = page.getByTestId('agenda-missing');
    test.skip((await words.count()) === 0, 'nothing missing in the window');
    // The words ride an open ficha's row (`agenda-row`) or, the one amber, a line: its day is theirs.
    const days = await words.evaluateAll((els) =>
      els.map((el) => el.closest<HTMLElement>('[data-day]')?.dataset.day ?? el.closest<HTMLElement>('[data-first]')?.dataset.first ?? ''),
    );
    const today = new Date().toISOString().slice(0, 10);
    const last = new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10);
    for (const d of days) expect(d >= today && d <= last, `amber on ${d}`).toBe(true);
    const urgent = page.locator('[data-testid="agenda-missing"].missing-word--urgent');
    test.skip((await urgent.count()) === 0, 'nothing with hurry in the window');
    // One amber in the whole Agenda (ADR-236): the first thing that falls due.
    await expect(urgent).toHaveCount(1);
    const ink = await urgent.first().evaluate((el) => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--missing-ink)';
      el.appendChild(probe);
      const want = getComputedStyle(probe).color;
      probe.remove();
      return { got: getComputedStyle(el).color, want };
    });
    expect(ink.got).toBe(ink.want);
  });

  test('THE MONTH STAYS SAID: the title row sticks while the list scrolls', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 800 });
    await agenda(page);
    const head = page.locator('.lenshead');
    const before = (await head.boundingBox())?.y ?? -1;
    await page.mouse.wheel(0, 1500);
    await page.waitForTimeout(300);
    const after = (await head.boundingBox())?.y ?? -1;
    test.skip(await page.evaluate(() => window.scrollY < 100), 'the list is too short to scroll');
    expect(after, 'the title row left the screen').toBeGreaterThanOrEqual(0);
    expect(after).toBeLessThanOrEqual(before);
  });

  test('NO ＋ ON THE LIST ON A PHONE (390 px, ADR-236): «+ fecha» above is the one', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await agenda(page);
    await expect(page.locator('.ag').getByRole('button', { name: '+', exact: true })).toHaveCount(0);
  });

  test('THE «·» GOES DOWN WITH ITS AMBER WORD, never hangs at a line end (390 px)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await agenda(page);
    const words = page.getByTestId('agenda-missing');
    test.skip((await words.count()) === 0, 'nothing missing in the window');
    // Each separator and its word share one line box: a wrap moves both.
    const split = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.ag-row__miss')].filter((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        // The «·» box is taller than the word's, so tops differ on one line:
        // a wrap is a box that starts below where the first one ends.
        const [first, ...rest] = [...r.getClientRects()];
        return rest.some((b) => b.top >= first.bottom - 1);
      }).length,
    );
    expect(split, 'separators split from their word').toBe(0);
  });

  test('A DAY OPENS IN PLACE AND MOVES NOTHING (1440 px, revisión 218): the column keeps its width and its place', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await agenda(page);
    const row = page.getByTestId('agenda-row').first();
    test.skip((await row.count()) === 0, 'no open ficha in the window');
    const piece = page.getByTestId('agenda-today');
    const before = await piece.boundingBox();
    await row.locator('.ag-row__door').click();
    await expect(page.getByTestId('agenda-day')).toBeVisible();
    const after = await piece.boundingBox();
    expect(after?.x).toBe(before?.x);
    expect(after?.width, 'the column grew when a day opened').toBe(before?.width);
    // The margin is beside it: the open day reaches past the column's edge.
    const open = await page.getByTestId('agenda-day').boundingBox();
    expect((open?.x ?? 0) + (open?.width ?? 0)).toBeGreaterThan((before?.x ?? 0) + (before?.width ?? 0));
  });

  test('AN OPTION DECIDES FROM ITS LINE: «Decidir» opens confirm and release, without opening the day', async ({ page }) => {
    await agenda(page);
    const door = page.getByTestId('agenda-decide').first();
    test.skip((await door.count()) === 0, 'no option in the window');
    await door.getByRole('button').click();
    // `HoldDecide` draws only for who may write the performance.
    await expect(door.locator('.ag-decide__acts')).toHaveCount(1);
    await expect(door.getByRole('button').first()).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('agenda-day')).toHaveCount(0);
  });
});
