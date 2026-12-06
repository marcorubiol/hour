import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';
import { dateDoor, openDayWith } from './agenda-open';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * E2E — the sheet (ADR-300, over ADR-139 p1 A), READ ONLY: every POST, PATCH,
 * PUT and DELETE to `/api/` is refused before it leaves the browser, so this
 * file can run against production and change nothing. It pins the frame, not
 * a record:
 *
 *   - a link from a lens opens the record in the sheet (a centred dialog on a
 *     desktop), and the lens stays (same path, its own query intact);
 *   - the address says what is open, so a reload (a shared link) opens it;
 *   - Esc closes it and Back after that opens it again;
 *   - «Open in full» lands on the page (a desktop);
 *   - a date, which has no page, opens in the sheet too;
 *   - another record opened from inside replaces the first, with one way back
 *     by name, and closing goes back to the lens in one gesture;
 *   - on a phone the sheet rises from below to almost the top (one height,
 *     ADR-302: a strip of the lens stays in sight), and a performance opens
 *     there too (no longer its page);
 *   - no «+» of its own in its head (ADR-312): adding is the frame's «+»,
 *     once the sheet is closed.
 *
 * Conversations is the exception since ADR-176: at ≥ 75rem a row opens its
 * conversation in the pane beside the list (`?abierta=`), narrower its page;
 * never the vistazo. The frame is pinned here with a performance from the
 * Planner, and the lens's own two panes beside it.
 *
 * Fixture: the `playwright` space (never `muk-cia`). What exists there varies,
 * so a missing row skips rather than fails.
 */

async function readOnly(page: Page) {
  await page.route('**/api/**', (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return route.continue();
    return route.abort();
  });
}

test.describe('the sheet (ADR-300)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  test('a performance opens over the lens, by address, and closes back to it', async ({ page }) => {
    test.setTimeout(60_000);
    await readOnly(page);
    await page.goto('/app/planner?view=agenda&scope=s:playwright');
    await waitForLoaded(page);
    // The Agenda's records are in the open day (ADR-332 § 4): a row opens it.
    const link = (await openDayWith(page, 'a[href*="/performance/"]')) ?? page.locator('main a[href*="/performance/"]').first();
    if ((await link.count()) === 0) test.skip(true, 'no performance ahead in the fixture space');
    await link.click();

    const peek = page.getByTestId('peek');
    await expect(peek).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('dialog', { name: /performance/i })).toBeVisible();
    await expect(peek.locator('h1')).toBeVisible({ timeout: 15_000 });
    // The lens is still there, under it, with its own query.
    await expect(page).toHaveURL(/\/app\/planner\?.*scope=s(%3A|:)playwright.*peek=performance/);

    // A reload is a shared link: it opens the same thing.
    await page.reload();
    await expect(page.getByTestId('peek')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('peek').locator('h1')).toBeVisible({ timeout: 15_000 });

    // Esc closes, and the address forgets it.
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('peek')).toBeHidden();
    await expect(page).not.toHaveURL(/peek=/);
    await expect(page).toHaveURL(/\/app\/planner/);
  });

  test('Back after closing opens it again, stays in the sheet (no «Open in full»), and right paper column scrolls', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 740 });
    await readOnly(page);
    await page.goto('/app/planner?view=agenda&scope=s:playwright');
    await waitForLoaded(page);
    // The Agenda's records are in the open day (ADR-332 § 4): a row opens it.
    const link = (await openDayWith(page, 'a[href*="/performance/"]')) ?? page.locator('main a[href*="/performance/"]').first();
    if ((await link.count()) === 0) test.skip(true, 'no performance ahead in the fixture space');
    await link.click();
    const peek = page.getByTestId('peek');
    await expect(peek).toBeVisible({ timeout: 15_000 });
    await expect(peek.locator('.ficha__paper')).toBeVisible({ timeout: 15_000 });
    await expect(peek.getByTestId('peek-full')).toHaveCount(0);

    // Desktop 2-column split: wheel over the right paper column scrolls it independently.
    const paper = peek.locator('.ficha__paper');
    const metrics = await paper.evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }));
    if (metrics.sh > metrics.ch + 20) {
      const box = (await paper.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, 500);
      await expect.poll(() => paper.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    }

    await page.keyboard.press('Escape');
    await expect(peek).toBeHidden();
    await page.goForward();
    await expect(peek).toBeVisible({ timeout: 15_000 });
    await expect(peek.getByTestId('peek-full')).toHaveCount(0);
  });

  test('Conversations at desktop width: the row opens beside the list, by address, never the vistazo', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await readOnly(page);
    await page.goto('/app/conversations?etiqueta=sales&scope=s:playwright');
    await waitForLoaded(page);
    const link = page.locator('main [data-testid="conversation-row"]').first().locator('a.chat__title');
    if ((await link.count()) === 0) test.skip(true, 'no conversation in the fixture space');
    await link.click();

    const pane = page.getByTestId('conversation-pane');
    await expect(pane.locator('h1')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('peek')).toBeHidden();
    // The lens keeps its query; the address says which one is open.
    await expect(page).toHaveURL(/\/app\/conversations\?.*scope=s(%3A|:)playwright.*abierta=playwright(%2F|\/)/);
    await expect(link).toHaveAttribute('aria-current', 'true');

    // A reload is a shared link: the same one opens beside the list.
    await page.reload();
    await expect(page.getByTestId('conversation-pane').locator('h1')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('peek')).toBeHidden();

    // The keyboard (ADR-176): «Close» empties the pane; Enter on a row opens it
    // with the focus inside; Esc closes it and gives the focus back to the row.
    await page.getByTestId('conversation-pane').getByRole('button', { name: 'Close' }).click();
    await expect(page).not.toHaveURL(/abierta=/);
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/abierta=/);
    await expect(page.getByTestId('conversation-pane')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page).not.toHaveURL(/abierta=/);
    await expect(link).toBeFocused();
  });

  test('Conversations narrower than 75rem: the row opens the conversation page', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1024, height: 800 });
    await readOnly(page);
    await page.goto('/app/conversations?etiqueta=sales&scope=s:playwright');
    await waitForLoaded(page);
    await expect(page.getByTestId('conversation-pane')).toHaveCount(0);
    const link = page.locator('main [data-testid="conversation-row"]').first().locator('a.chat__title');
    if ((await link.count()) === 0) test.skip(true, 'no conversation in the fixture space');
    await expect(link).toHaveAttribute('data-peek', 'off');
    await link.click();
    await page.waitForURL(/\/app\/[^/]+\/conversation\/[^/?#]+$/);
    await expect(page.getByTestId('peek')).toBeHidden();
    await waitForLoaded(page);
    await expect(page.locator('main h1')).toBeVisible();
  });

  test('a date has no page, and opens in the sheet from the Planner', async ({ page }) => {
    test.setTimeout(60_000);
    await readOnly(page);
    await page.goto('/app/planner?view=agenda&scope=s:playwright');
    await waitForLoaded(page);
    // A date has no page of its own: a trip's line opens its sheet; another date, its box in the open day.
    const slip = (await dateDoor(page)) ?? page.locator('main button.slip').first();
    if ((await slip.count()) === 0) test.skip(true, 'no date ahead in the fixture space');
    await slip.click();

    const peek = page.getByTestId('peek');
    await expect(peek).toBeVisible({ timeout: 15_000 });
    await expect(peek.getByTestId('date-record')).toBeVisible();
    // The pase edits in place: the pencil on the date, no «Edit» in the head (ADR-233).
    await expect(peek.getByRole('button', { name: 'Change the date' }).first()).toBeVisible({ timeout: 15_000 });
    // No page, so no «Open in full».
    await expect(peek.getByTestId('peek-full')).toHaveCount(0);
    await expect(page).toHaveURL(/peek=date%2F[0-9a-f-]{36}/);

    // A centred dialog on a desktop, with the head that says where you are.
    const sheet = page.getByTestId('peek-sheet');
    const box = await sheet.boundingBox();
    expect(box!.x).toBeGreaterThan(0);
    // It says the day of what was touched: «Planner · Tue 1 Dec».
    await expect(peek.getByTestId('peek-where')).toHaveText(/^Planner · \S+ \d{1,2} \S+$/);
    // What was touched grew into the sheet: it is lifted while the sheet is open.
    await expect(page.locator('[data-peek-lifted]')).toHaveCount(1);
    // The focus is on the record's title, not lost on the page.
    await expect(peek.locator('h1').first()).toBeFocused({ timeout: 15_000 });

    // A click on the veil closes it, like Esc, and the sheet goes back to it.
    // Once the sheet has settled: while the opening morph runs (`html[data-morph]`),
    // the view transition holds the pointer and a click lands on nothing.
    await expect(page.locator('html[data-morph]')).toHaveCount(0);
    await page.mouse.click(5, 300);
    await expect(peek).toBeHidden();
    await expect(page).toHaveURL(/view=agenda/);
    await expect(page.locator('[data-peek-lifted]')).toHaveCount(0);
  });

  test('another record from inside replaces the first: one way back by name, one gesture to the lens', async ({ page }) => {
    test.setTimeout(60_000);
    await readOnly(page);
    await page.goto('/app/planner?view=agenda&scope=s:playwright');
    await waitForLoaded(page);
    const slip = (await dateDoor(page)) ?? page.locator('main button.slip').first();
    if ((await slip.count()) === 0) test.skip(true, 'no date ahead in the fixture space');
    await slip.click();
    const peek = page.getByTestId('peek');
    await expect(peek.getByTestId('date-record')).toBeVisible({ timeout: 15_000 });
    // A date of a performance links to it («see the performance»).
    const inner = peek.locator('a[href*="/performance/"]').first();
    if ((await inner.count()) === 0) test.skip(true, 'no date linked to a performance in the fixture space');
    await inner.click();
    await expect(page).toHaveURL(/peek=performance/);
    await expect(peek.getByTestId('peek-back')).toBeVisible();
    await expect(peek.getByTestId('peek-back')).toHaveText(/^‹ /);

    // The system's Back steps one: to the date, with no way back on top.
    await page.goBack();
    await expect(page).toHaveURL(/peek=date/);
    await expect(peek.getByTestId('peek-back')).toHaveCount(0);

    // Forward again, and × goes all the way back to the lens.
    await page.goForward();
    await expect(peek.getByTestId('peek-back')).toBeVisible();
    await peek.getByTestId('peek-close').click();
    await expect(peek).toBeHidden();
    await expect(page).not.toHaveURL(/peek=/);
    await expect(page).toHaveURL(/view=agenda/);
  });
});

test.describe('the sheet on a phone (ADR-300)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a date rises to almost the top; × and the system Back close it', async ({ page }) => {
    test.setTimeout(60_000);
    await readOnly(page);
    await page.goto('/app/planner?view=agenda&scope=s:playwright');
    await waitForLoaded(page);
    // On a phone a trip's line opens its sheet; another date, its box in the open day.
    const slip = (await dateDoor(page)) ?? page.locator('main button.slip').first();
    if ((await slip.count()) === 0) test.skip(true, 'no date ahead in the fixture space');
    await slip.click();
    const peek = page.getByTestId('peek');
    await expect(peek).toBeVisible({ timeout: 15_000 });
    // One height, almost the top: a strip of the lens is still there above it.
    const sheet = page.getByTestId('peek-sheet');
    await expect
      .poll(async () => (await sheet.boundingBox())?.y ?? 0, { timeout: 5_000 })
      .toBeLessThan(844 * 0.15);
    expect((await sheet.boundingBox())!.y).toBeGreaterThan(0);
    expect((await sheet.boundingBox())!.width).toBeGreaterThanOrEqual(389);
    // The × names where it goes back to, never the bare word «Close» (mobile-guard).
    await expect(peek.getByTestId('peek-close')).toHaveAccessibleName(/^Close and go back to /);
    await peek.getByTestId('peek-close').click();
    await expect(peek).toBeHidden();
    await expect(page).not.toHaveURL(/peek=/);

    await slip.click();
    await expect(peek).toBeVisible({ timeout: 15_000 });
    await page.goBack();
    await expect(peek).toBeHidden();
    await expect(page).toHaveURL(/view=agenda/);
  });

  test('a performance opens in the sheet too, not its page (ADR-300)', async ({ page }) => {
    test.setTimeout(60_000);
    await readOnly(page);
    await page.goto('/app/planner?view=agenda&scope=s:playwright');
    await waitForLoaded(page);
    // The Agenda's records are in the open day (ADR-332 § 4): a row opens it.
    const link = (await openDayWith(page, 'a[href*="/performance/"]')) ?? page.locator('main a[href*="/performance/"]').first();
    if ((await link.count()) === 0) test.skip(true, 'no performance ahead in the fixture space');
    await link.click();
    const peek = page.getByTestId('peek');
    await expect(peek).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/app\/planner\?.*peek=performance/);
    // The sheet is the record on a phone: no second door to its page.
    await expect(peek.getByTestId('peek-full')).toHaveCount(0);
  });

  test('an address with a performance in it opens the sheet, not the page', async ({ page }) => {
    test.setTimeout(60_000);
    await readOnly(page);
    await page.goto('/app/planner?view=agenda&scope=s:playwright');
    await waitForLoaded(page);
    const href = (await (await openDayWith(page, 'a[href*="/performance/"]'))?.getAttribute('href').catch(() => null)) ?? null;
    const m = href ? /\/app\/([^/]+)\/performance\/([^/?#]+)/.exec(href) : null;
    if (!m) test.skip(true, 'no performance ahead in the fixture space');
    await page.goto(`/app/today?scope=s:playwright&peek=performance/${m![1]}/${m![2]}`);
    await expect(page.getByTestId('peek')).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/app\/today\?/);
  });

  test('closed while it still loads: nothing left half-done, the focus back on what was touched', async ({ page }) => {
    // The audit of 29-11: closing a performance's sheet before its record
    // arrived threw «reading 'ws'» (the record read its props once more with
    // the sheet already closed) and left the focus on <body>.
    test.setTimeout(60_000);
    await readOnly(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/app/planner?view=agenda&scope=s:playwright');
    await waitForLoaded(page);
    // The Agenda's records are in the open day (ADR-332 § 4): a row opens it.
    const link = (await openDayWith(page, 'a[href*="/performance/"]')) ?? page.locator('main a[href*="/performance/"]').first();
    if ((await link.count()) === 0) test.skip(true, 'no performance ahead in the fixture space');
    // The record answers late, and answers while the sheet is closing.
    await page.route('**/api/performances/**', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      await new Promise((r) => setTimeout(r, 600));
      await route.continue();
    });
    for (const close of ['Escape', 'back'] as const) {
      await link.click();
      await expect(page.getByTestId('peek')).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(400);
      if (close === 'Escape') await page.keyboard.press('Escape');
      else await page.goBack();
      await expect(page.getByTestId('peek')).toBeHidden();
      await page.waitForTimeout(800);
      const focusBack = await link.evaluate(
        (a) => !!document.activeElement && document.activeElement !== document.body &&
          (document.activeElement === a || document.activeElement === a.closest('[data-peek-from]')),
      );
      expect(focusBack, `the focus goes back to what was touched (${close})`).toBe(true);
    }
    expect(errors).toEqual([]);
  });
});
