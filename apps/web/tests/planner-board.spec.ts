import { test, expect, type Browser, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';
import { AGENDA_PROJECT, clearAgenda, plantAgenda, type PlantedAgenda } from './agenda-fixture';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * EL TABLERO SON RUTAS EN PARALELO (ADR-336, tarea 228): the Ruta (the Agenda
 * folded) with a line per show or per person, on the same rows at the same
 * height, the same drawing on a phone and on a desk. The Board is back on the
 * phone as the third view (enmienda ADR-231 § 3). One show on screen opens by
 * person. A person is one line; faces only in the heads (rule 7). The clash is
 * seen with «Quién falta» off. A line's tramo opens in place the Agenda's own
 * piece. By person, who does exactly the same shares a line (ADR-338): a
 * group's head is a number, no face, and its menu lets one out, or all.
 *
 * Plants the Agenda's fortnight (`agenda-fixture.ts`) so there is always a
 * tramo. Runs against `vite dev` and the suites' Supabase.
 */

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };

async function board(page: Page, extra = '&scope=s:playwright', whoOut: 'on' | 'off' = 'off') {
  await page.addInitScript((v) => localStorage.setItem('zerotour:planner:who-out', v), whoOut);
  await page.goto(`/app/planner?view=board${extra}`);
  await waitForLoaded(page);
  await expect(page.getByTestId('board-heads')).toBeVisible();
}
async function phonePage(browser: Browser) {
  const ctx = await browser.newContext(PHONE);
  return { ctx, page: await ctx.newPage() };
}

test.describe('the board (ADR-336)', () => {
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

  test('ON A PHONE THE BOARD IS THE THIRD VIEW, AND AN ADDRESS THAT ASKS FOR IT OPENS IT (enmienda ADR-231 § 3)', async ({ browser }) => {
    const { ctx, page } = await phonePage(browser);
    await board(page);
    await expect(page).toHaveURL(/view=board/);
    await expect(page.locator('.cal__view:visible')).toHaveCount(3);
    await expect(page.locator('.cal__view--on')).toHaveText(/^(Board|Tablero)$/);
    await expect(page.locator('.cal__dial')).toBeVisible();
    // The Ruta's own drawing: a day a row, the rows of the Ruta's height, nothing sideways.
    const m = await page.evaluate(() => ({
      rows: [...new Set([...document.querySelectorAll<HTMLElement>('[data-testid="route-row"]:not(.rt__row--today) .rt__bg')].map((e) => Math.round(e.getBoundingClientRect().height)))],
      sideways: document.documentElement.scrollWidth - innerWidth,
      grid: document.querySelectorAll('.board__wrap, .board__cell').length,
    }));
    expect(m.grid, 'the old sheet of lanes by weeks is still drawn').toBe(0);
    expect(m.rows, 'rows of more than one height').toHaveLength(1);
    expect(m.rows[0]).toBeGreaterThanOrEqual(18);
    expect(m.rows[0]).toBeLessThanOrEqual(21);
    expect(m.sideways, 'the board scrolls sideways at 390').toBeLessThanOrEqual(0);
    // Back from a reload it is still the Board (the phone no longer reads it as the Agenda).
    await page.reload();
    await waitForLoaded(page);
    await expect(page).toHaveURL(/view=board/);
    await ctx.close();
  });

  test('THE SAME DRAWING ON A DESK: THE LINES ON THE RUTA’S ROWS, A HEAD EACH', async ({ page }) => {
    await board(page);
    const heads = await page.getByTestId('board-head').count();
    expect(heads).toBeGreaterThan(0);
    // Every row carries one cell per line, in the heads' order.
    const cells = await page
      .locator('[data-testid="route-row"]')
      .evaluateAll((rows) => [...new Set(rows.map((r) => r.querySelectorAll('[data-testid="board-cell"]').length))]);
    expect(cells).toEqual([heads]);
    await expect(page.locator('.cal__arw'), 'the Board is scrolled like the Agenda: no arrows').toHaveCount(0);
  });

  test('ONE SHOW ON SCREEN OPENS BY PERSON, AND THE ADDRESS SAYS SO; A PERSON IS ONE LINE (ADR-336 § 3 and 4)', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('zerotour:calendar:group', 'scope'));
    await board(page, `&scope=p:${AGENDA_PROJECT}`);
    await expect(page).toHaveURL(/lanes=person/);
    await expect(page.locator('.cal__dial-v--on')).toHaveText(/^(Person|Persona)$/);
    const names = await page.getByTestId('board-head').evaluateAll((hs) => hs.map((h) => h.getAttribute('title')));
    expect(new Set(names).size, 'someone has two lines').toBe(names.length);
  });

  test('THE DIAL WRITES ITS AXIS, AND A RELOAD KEEPS IT', async ({ page }) => {
    await board(page, '&scope=s:playwright&lanes=scope');
    await page.locator('.cal__dial-v', { hasText: /^(Person|Persona)$/ }).click();
    await expect(page).toHaveURL(/lanes=person/);
    await page.reload();
    await waitForLoaded(page);
    await expect(page.locator('.cal__dial-v--on')).toHaveText(/^(Person|Persona)$/);
    await page.locator('.cal__dial-v', { hasText: /^(Show|Espectáculo)$/ }).click();
    await expect(page).toHaveURL(/lanes=scope/);
  });

  for (const lanes of ['scope', 'person'] as const) {
    test(`A LINE’S TRAMO OPENS IN PLACE THE AGENDA’S OWN PIECE, AND FOLDS AGAIN (${lanes})`, async ({ browser }) => {
      const { ctx, page } = await phonePage(browser);
      await board(page, `&scope=s:playwright&lanes=${lanes}`);
      const row = page.locator('[data-testid="route-row"]:has(.rt__seg--stop):has([data-testid="board-tramo"])').first();
      await expect(row).toHaveCount(1);
      const tramo = row.getByTestId('board-tramo').first();
      await expect(tramo).toHaveAttribute('aria-expanded', 'false');
      const box = (await tramo.boundingBox())!;
      await tramo.click();
      await expect(tramo).toHaveAttribute('aria-expanded', 'true');
      const piece = page.locator('.rt__piece').first();
      await expect(piece.locator('[data-testid="agenda-stop"], [data-testid="agenda-tour"]').first()).toBeVisible();
      expect((await piece.boundingBox())!.y, 'the piece did not open under its tramo').toBeGreaterThan(box.y);
      // What is open is marked once, the door touched (revisión 228, H4), and it is in view.
      await expect(page.locator('.rt__door--on')).toHaveCount(1);
      await expect(tramo).toHaveClass(/rt__door--on/);
      await expect(piece).toBeInViewport();
      await tramo.click();
      await expect(page.locator('.rt__piece')).toHaveCount(0);
      await ctx.close();
    });
  }

  test('THE CLASH IS SEEN WITH «QUIÉN FALTA» OFF: ITS SENTENCE ON THE ROW AND ITS RING ON A LINE (ADR-332 § 6)', async ({ page }) => {
    for (const lanes of ['scope', 'person']) {
      await board(page, `&scope=s:playwright&lanes=${lanes}`);
      await expect(page.getByTestId('route-away')).toHaveCount(0);
      const said = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[data-testid="route-clash"]')].map((el) => {
          const row = el.closest('[data-testid="route-row"]')!;
          const rings = [...row.querySelectorAll<HTMLElement>('[data-testid="board-cell"] .rt__seg--clash')].map((s) => getComputedStyle(s).outlineStyle);
          return { words: (el.textContent ?? '').trim(), rings };
        }),
      );
      for (const c of said) {
        expect(c.words, 'a clash with no sentence').not.toBe('');
        expect(c.rings.length, `${lanes}: a clash on no line`).toBeGreaterThan(0);
        for (const r of c.rings) expect(r, 'a clash in colour alone').not.toBe('none');
      }
    }
  });

  test('AT 390 THE PHRASE NEVER GOES UNDER ITS MINIMUM; «+N» CHANGES WHICH LINES ARE SEEN, NOT HOW MANY (revisión 228, H2)', async ({ browser }) => {
    const { ctx, page } = await phonePage(browser);
    await board(page, '&scope=s:playwright&lanes=person');
    const sayMin = () =>
      page.evaluate(() => Math.min(...[...document.querySelectorAll<HTMLElement>('[data-testid="route-row"]:not(.rt__row--today) .rt__say')].map((e) => e.getBoundingClientRect().width)));
    expect(await sayMin()).toBeGreaterThanOrEqual(149.5);
    const heads = () => page.getByTestId('board-head').evaluateAll((hs) => hs.map((h) => h.getAttribute('title')));
    const before = await heads();
    if (await page.getByTestId('board-more').count()) {
      await page.getByTestId('board-more').click();
      const after = await heads();
      expect(after.length).toBeLessThanOrEqual(before.length);
      expect(after.some((n) => before.includes(n)), 'the «+N» added lines instead of changing them').toBe(false);
      expect(await sayMin()).toBeGreaterThanOrEqual(149.5);
    }
    // The columns do not move while the reader scrolls into another month (H1).
    const still = await heads();
    await page.evaluate(() => window.scrollBy(0, 2000));
    await page.waitForTimeout(400);
    expect(await heads()).toEqual(still);
    await ctx.close();
  });

  test('FACES ONLY IN THE HEADS, NEVER IN A 19 PX ROW (rule 7), WITH «QUIÉN FALTA» ON', async ({ browser }) => {
    const { ctx, page } = await phonePage(browser);
    await board(page, '&scope=s:playwright&lanes=person', 'on');
    await expect(page.locator('[data-testid="route-row"] .avatar')).toHaveCount(0);
    // Each face 20 px or more, and two faces never overlap.
    const faces = await page.locator('[data-testid="board-heads"] .avatar').evaluateAll((fs) => fs.map((f) => f.getBoundingClientRect()).map((r) => ({ l: r.left, r: r.right, w: r.width })));
    for (const f of faces) expect(f.w).toBeGreaterThanOrEqual(20);
    for (let i = 1; i < faces.length; i++) expect(faces[i].l, 'two faces overlap').toBeGreaterThanOrEqual(faces[i - 1].r - 0.5);
    await ctx.close();
  });

  test('WHO DOES THE SAME SHARES A LINE: A NUMBER, NO FACE; ITS MENU SAYS WHO, LETS ONE OUT AND BRINGS THEM BACK (ADR-338)', async ({ browser }) => {
    const { ctx, page } = await phonePage(browser);
    await board(page, '&scope=s:playwright&lanes=person');
    const group = page.getByTestId('board-group').first();
    test.skip((await group.count()) === 0, 'Nobody does exactly the same in this window: no group to read.');
    // The head: the number of who it holds, never a face (a group is not a person).
    const head = page.getByTestId('board-head').filter({ has: group });
    await expect(head.locator('.avatar')).toHaveCount(0);
    const n = Number((await group.locator('.bgm__pill').textContent())?.trim());
    expect(n).toBeGreaterThanOrEqual(2);
    // Touched: who they are, a row a finger takes (44 px on a phone), the focus in it.
    await group.click();
    const menu = page.getByTestId('board-group-menu');
    await expect(menu).toBeVisible();
    await expect(menu.getByTestId('board-group-pull')).toHaveCount(n);
    for (const h of await menu.getByRole('menuitem').evaluateAll((rs) => rs.map((r) => r.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(43.5);
    await expect(menu.getByRole('menuitem').first()).toBeFocused();
    // Escape closes it and the focus is back on the head.
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(group).toBeFocused();
    // One out, the first of them, with the page scrolled down: a line of their own, the way back in view where the
    // reader is (under the stuck heads), nothing jumps to the top, and the focus stays on the group (the same group:
    // it keeps its key without its first) or, the group gone, on the head of who was taken out.
    const lines = await page.getByTestId('board-head').count();
    await page.evaluate(() => scrollTo({ top: 400, behavior: 'instant' }));
    await group.click();
    await menu.getByTestId('board-group-pull').first().click();
    await expect(page.getByTestId('board-back')).toBeInViewport();
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    if (n > 2) {
      await expect(page.getByTestId('board-group').first()).toBeFocused();
      await expect(page.getByTestId('board-group').first().locator('.bgm__pill')).toHaveText(String(n - 1));
    } else await expect(page.locator('[data-board-line^="person:"]:focus')).toHaveCount(1);
    // Back from the note: the group again, the focus on it, still no jump.
    await page.getByTestId('board-back').click();
    await expect(page.getByTestId('board-back')).toHaveCount(0);
    await expect(page.getByTestId('board-head')).toHaveCount(lines);
    await expect(page.getByTestId('board-group').first()).toBeFocused();
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    // The menu opens under the band of heads, never over a name of the second height.
    await page.getByTestId('board-group').first().click();
    const band = await page.getByTestId('board-heads').boundingBox();
    expect((await menu.boundingBox())!.y).toBeGreaterThanOrEqual(band!.y + band!.height - 0.5);
    await page.keyboard.press('Escape');
    // «Por separado»: every group undone, the way back said; a view, never stored (a reload groups again).
    await page.getByTestId('board-group').first().click();
    await page.getByTestId('board-group-apart').click();
    await expect(page.getByTestId('board-group')).toHaveCount(0);
    await expect(page.getByTestId('board-back')).toBeFocused();
    await page.reload();
    await waitForLoaded(page);
    await expect(page.getByTestId('board-group').first()).toBeVisible();
    await ctx.close();
  });
});
