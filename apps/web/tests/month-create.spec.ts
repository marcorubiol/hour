import { expect, test, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL ?? '';
const PASSWORD = process.env.PW_TEST_PASSWORD ?? '';

/**
 * CREAR DESDE LA CELDA DEL MES (ADR-139, después; ADR-299). La celda ya no
 * lleva «+»: un clic en ella abre el día, y el «+» del día abierto, el «+» del
 * marco (con el día abierto como su día), el doble clic en su hueco y `N` con
 * el foco en el día abren el alta rápida con ESE día puesto; lo creado se
 * deshace desde el aviso, y «Deshacer» lo borra de verdad (la API ya no lo
 * devuelve).
 *
 * Todo en el workspace `playwright`, sobre el proyecto de fixtures, en junio
 * de 2031, que no choca con nada. Autolimpiante (ADR-052): si «Deshacer»
 * falla, `afterAll` borra lo que lleve la marca.
 */

const SCOPE = 's:playwright';
/** zzz-e2e-collab — el proyecto estable del fixture (mismo que date-edit). */
const FIXTURE_PROJECT_ID = '019f21d2-7482-77e6-9ad9-27d881cff305';
const MONTH = '2031-06';
const DAY = '2031-06-11';
/** A day filled past the cell's cap of three, for the «+N más» door. */
const FULL_DAY = '2031-06-18';
const MARK = 'E2E Month cell';

type Perf = { id: string; venue_name: string | null; performed_at: string };

async function madeOn(page: Page, venue: string): Promise<Perf[]> {
  return page.evaluate(
    async ({ v, day }) => {
      const r = await fetch(`/api/performances?status=any&from=${day}&to=${day}&limit=200`);
      const j = (await r.json()) as { items?: Perf[] };
      return (j.items ?? []).filter((p) => p.venue_name === v);
    },
    { v: venue, day: DAY },
  );
}

async function openMonth(page: Page) {
  await page.goto(`/app/planner?view=month&ym=${MONTH}&scope=${SCOPE}`);
  await waitForLoaded(page);
}

/** The quick add is open, on that day: the one date control says it. */
async function expectDialogOn(page: Page, iso: string) {
  const dlg = page.locator('dialog[open]');
  await expect(dlg).toBeVisible();
  await dlg.locator('[data-chip="when"]').click();
  await expect(dlg.locator('.qa__panel input[type="date"]').first()).toHaveValue(iso);
  return dlg;
}

test.describe('Month — create on the cell’s day (ADR-139, después)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');
  test.describe.configure({ mode: 'serial' });

  test.afterAll(async ({ browser }) => {
    const page = await browser.newPage();
    await page.goto('/app/today');
    const left = await page.evaluate(
      async ({ mark, day, last }) => {
        const r = await fetch(`/api/performances?status=any&from=${day}&to=${last}&limit=200`);
        const j = (await r.json()) as { items?: { id: string; venue_name: string | null }[] };
        return (j.items ?? []).filter((p) => p.venue_name?.startsWith(mark)).map((p) => p.id);
      },
      { mark: MARK, day: DAY, last: FULL_DAY },
    );
    for (const id of left) {
      await page.evaluate((i) => fetch(`/api/performances/${i}`, { method: 'DELETE' }), id);
    }
    await page.close();
  });

  test('the cell has no «+»: a click opens the day and the frame’s «+» adds on it; «Undo» takes it back', async ({ page }) => {
    test.setTimeout(90_000);
    const venue = `${MARK} ${Date.now()}`;
    await openMonth(page);

    const cell = page.locator(`.cal__day[data-day="${DAY}"]`);
    await cell.hover();
    await expect(page.locator('.cal__new')).toHaveCount(0);
    // Anywhere in the cell, not only the number (ADR-299).
    const box = (await cell.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height - 4);
    const open = page.locator(`[data-testid="day-open"][data-day="${DAY}"]`);
    await expect(open).toBeVisible();
    // The open day has no «+» of its own (ADR-342 § 4): the frame's adds on it.
    await expect(open.getByRole('button', { name: /^Add/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByRole('dialog', { name: 'Add' }).getByRole('option').first().click();

    const dlg = await expectDialogOn(page, DAY);
    // The frame's «+» opens on a date (ADR-299); the old day's «+» opened on a show.
    await dlg.locator('[data-chip="type"]').click();
    await dlg.getByRole('radio', { name: 'Performance', exact: true }).check();
    await dlg.locator('.qa__title').fill(venue);
    await dlg.locator('[data-chip="owner"]').click();
    await dlg.locator('.qa__panel select').first().selectOption(FIXTURE_PROJECT_ID);
    await dlg.getByRole('button', { name: /^add$/i }).click();
    await expect(dlg).toBeHidden({ timeout: 20_000 });

    // Made on the cell's day, and drawn there: a ficha on the lane over that
    // day's column (ADR-332 § 3), not a slip inside the cell.
    await expect.poll(async () => (await madeOn(page, venue)).length, { timeout: 15_000 }).toBe(1);
    const drawn = page.locator(`[data-testid="month-stop"]:has(.cal__stop-day[data-day="${DAY}"])`, { hasText: venue });
    await expect(drawn).toBeVisible({ timeout: 15_000 });

    // «Undo» on the notice deletes it for real.
    await page.getByRole('button', { name: /^undo$/i }).click();
    await expect.poll(async () => (await madeOn(page, venue)).length, { timeout: 15_000 }).toBe(0);
    await expect(drawn).toHaveCount(0, { timeout: 15_000 });
  });

  test('the frame’s «+» adds on the open day (ADR-299)', async ({ page }) => {
    await openMonth(page);
    await page.locator(`.cal__num[data-day="${DAY}"]`).click({ position: { x: 60, y: 6 } });
    await expect(page.locator(`[data-testid="day-open"][data-day="${DAY}"]`)).toBeVisible();
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const add = page.getByRole('dialog', { name: 'Add' });
    await expect(add).toBeVisible();
    // «Here» in the Planner opens with a date.
    await add.getByRole('option').first().click();
    await expectDialogOn(page, DAY);
    await page.keyboard.press('Escape');
  });

  test('a double click on the free space opens it on that day; a single click opens the day, not the add', async ({ page }) => {
    await openMonth(page);
    const cell = page.locator(`.cal__day[data-day="${DAY}"]`);
    // The cell's own box, away from anything it holds: its lower edge.
    const box = (await cell.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height - 4);
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(page.locator(`[data-testid="day-open"][data-day="${DAY}"]`)).toBeVisible();
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height - 4);
    await expectDialogOn(page, DAY);
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
  });

  test('the keyboard: `N` on a focused day opens it there, not on the month’s first', async ({ page }) => {
    await openMonth(page);
    await page.locator(`.cal__num[data-day="${DAY}"] button.cal__day-num`).focus();
    await page.keyboard.press('n');
    await expectDialogOn(page, DAY);
    await page.keyboard.press('Escape');
  });

  test('a full day is one ficha per city; its column opens that Day, not the quick add', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/app/today');
    const stamp = Date.now();
    await page.evaluate(
      async ({ project, day, base }) => {
        for (let i = 1; i <= 5; i++) {
          const r = await fetch('/api/performances', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ project_id: project, performed_at: day, venue_name: `${base} ${i}` }),
          });
          if (!r.ok) throw new Error(`create performance ${r.status}`);
        }
      },
      { project: FIXTURE_PROJECT_ID, day: FULL_DAY, base: `${MARK} full ${stamp}` },
    );
    await openMonth(page);
    // No «+N más» any more (ADR-332 § 3): five shows on one day with no city
    // are one ficha on the lane, and the column under it is the day's door.
    const stops = page.locator(`[data-testid="month-stop"][data-first="${FULL_DAY}"]`);
    await expect(stops.first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-testid="month-more"]')).toHaveCount(0);
    await page.locator(`.cal__day[data-day="${FULL_DAY}"]`).click({ position: { x: 8, y: 4 } });
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    // The day opens in place under its week (ADR-251), not a Day screen.
    await expect(page.locator(`[data-testid="day-open"][data-day="${FULL_DAY}"]`)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`view=month.*d=${FULL_DAY}|d=${FULL_DAY}.*view=month`));
  });
});
