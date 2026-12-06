/**
 * TWO DETAILS OF THE SHEET (ADR-319, revisión 30-11).
 *
 * 1. Asked once: the sheet of a trip with nobody going asked it twice, in
 *    «Quién va» («+ Voy») and again in «Falta» («Nadie apuntado · apúntate»).
 *    In the sheet «Falta» leaves out what a section in view already offers;
 *    Hoy's folded card, with no «Quién va», still says it.
 * 2. A form near the foot comes into view: «+ Añadir hotel», «+ tramo» and
 *    «+ Voy» opened their forms half under the sheet's edge. Each, once
 *    open, is whole above the fixed acts of the foot.
 *
 * The spec plants, on the fixture project, a trip today with one leg, no
 * hour and nobody going, and opens its sheet from Hoy at 390.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;
/** zzz-e2e-collab — the stable fixture project of the playwright workspace. */
const PROJECT = '019f21d2-7482-77e6-9ad9-27d881cff305';
const DEST = 'ZZZ E2E Masnou';
const SHOTS = process.env.PW_SHOTS_DIR;

const TODAY = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
function local(hm: string): string {
  const guess = new Date(`${TODAY}T${hm}:00Z`);
  const shown = new Date(guess.toLocaleString('en-US', { timeZone: 'Europe/Madrid' }));
  const utc = new Date(guess.toLocaleString('en-US', { timeZone: 'UTC' }));
  return new Date(guess.getTime() - (shown.getTime() - utc.getTime())).toISOString();
}

type Res = { status: number; json: Record<string, unknown> | null };
function api(page: Page, method: string, path: string, body?: unknown): Promise<Res> {
  return page.evaluate(
    async ({ method, path, body }) => {
      const r = await fetch(path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      const text = await r.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        /* a 204 */
      }
      return { status: r.status, json };
    },
    { method, path, body },
  );
}
const idOf = (r: Res) => ((r.json?.date as { id?: string } | undefined)?.id ?? (r.json?.id as string | undefined)) ?? null;

test.describe('Two details of the sheet (ADR-319)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');
  test.describe.configure({ mode: 'serial' });

  let trip: string | null = null;

  test.beforeEach(async ({ page }) => {
    await page.goto('/app/today');
    const made = await api(page, 'POST', '/api/dates', {
      project_id: PROJECT,
      kind: 'travel_day',
      // Midday: an all-day date is kept by its UTC day, and midnight in Madrid is yesterday's.
      starts_at: local('12:00'),
      all_day: true,
      origin_city: 'Barcelona',
      destination_city: DEST,
      city: DEST,
      status: 'confirmed',
    });
    trip = idOf(made);
    expect(trip).toBeTruthy();
    const leg = await api(page, 'POST', `/api/dates/${trip}/stages`, {
      mode: 'car',
      from_city: 'Barcelona',
      from_place: null,
      to_city: DEST,
      to_place: null,
      depart_at: null,
      arrive_at: null,
      reference: null,
      notes: null,
    });
    expect(leg.status, JSON.stringify(leg.json)).toBe(201);
  });

  test.afterEach(async ({ page }) => {
    if (trip) await api(page, 'DELETE', `/api/dates/${trip}`);
    trip = null;
  });

  async function openSheet(page: Page): Promise<Locator> {
    await page.clock.setFixedTime(new Date(local('08:00')));
    await page.goto(`/app/today?peek=date%2F${trip}`);
    await waitForLoaded(page);
    const peek = page.getByTestId('peek');
    await expect(peek.getByTestId('trip-stay')).toBeVisible({ timeout: 20_000 });
    return peek;
  }

  async function phone(browser: import('@playwright/test').Browser) {
    const ctx = await browser.newContext({
      storageState: '.playwright/auth.json',
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      timezoneId: 'Europe/Madrid',
      reducedMotion: 'reduce',
    });
    return { ctx, page: await ctx.newPage() };
  }

  test('«Falta» does not ask again who goes, which «Quién va» asks', async ({ browser }) => {
    test.setTimeout(90_000);
    const { ctx, page } = await phone(browser);
    const peek = await openSheet(page);
    const who = peek.locator('#who-goes');
    await expect(who.getByRole('button', { name: '+ Going' })).toBeVisible();
    // The sheet's «Falta» (if it has any line left) does not say it again.
    await expect(peek.getByText('Nobody down to go')).toHaveCount(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/falta-sin-repetir-390.png` });
    await ctx.close();
  });

  for (const which of ['hotel', 'leg', 'going'] as const) {
    test(`the ${which} form opens in view, above the foot`, async ({ browser }) => {
      test.setTimeout(90_000);
      const { ctx, page } = await phone(browser);
      const peek = await openSheet(page);
      const opener =
        which === 'hotel'
          ? peek.getByTestId('stay-add')
          : which === 'leg'
            ? peek.getByTestId('trip-add-leg')
            : peek.locator('#who-goes').getByRole('button', { name: '+ Going' });
      const form =
        which === 'hotel'
          ? peek.getByTestId('stay-form')
          : which === 'leg'
            ? peek.locator('form.hours__form')
            : peek.locator('#who-goes .who__add');
      // The opener at the sheet's lower edge, as a thumb finds it.
      await opener.evaluate((el) => el.scrollIntoView({ block: 'end' }));
      await opener.tap();
      await expect(form).toBeVisible();
      // Whole above the fixed acts (or within the viewport when the form opens in its own top-layer dialog).
      const foot = peek.getByTestId('peek-foot');
      const inModal = which === 'hotel';
      const limit = !inModal && (await foot.count()) ? (await foot.boundingBox())!.y : page.viewportSize()!.height;
      await expect
        .poll(async () => {
          const b = (await form.boundingBox())!;
          return b.y + b.height <= limit + 1 && b.y >= 0;
        })
        .toBe(true);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${which}-abierto-390.png` });
      await ctx.close();
    });
  }
});
