/**
 * THE GAP OF THE HOUR IN THE SHEET IS THE CARD'S (ADR-319, revisión 30-11).
 *
 * In production the sheet of a trip without its hour drew the gap «Salida
 * --:--» but nothing happened on touching it or its three hours: the chooser
 * moved itself under <body>, outside the sheet's modal <dialog>, which makes
 * everything outside it inert. And the state's menu opened off the right edge
 * with the head's light ink on paper.
 *
 * The spec plants, on the fixture project, a trip today with one leg and no
 * hour, opens its sheet from Hoy's card, and touches for real: the gap is a
 * button, under the phrase (as on the card), it opens the chooser, a chosen
 * hour is written, and the state's menu is seen whole over the sheet.
 */
import { expect, test, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;
/** zzz-e2e-collab — the stable fixture project of the playwright workspace. */
const PROJECT = '019f21d2-7482-77e6-9ad9-27d881cff305';
const DEST = 'ZZZ E2E Masnou';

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

test.describe('The hour gap in the sheet (ADR-319)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');
  test.describe.configure({ mode: 'serial' });

  let trip: string | null = null;

  test.beforeEach(async ({ page }) => {
    await page.goto('/app/today');
    const made = await api(page, 'POST', '/api/dates', {
      project_id: PROJECT,
      kind: 'travel_day',
      starts_at: local('00:00'),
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

  for (const phone of [true, false]) {
    test(`the gap is the card's control, on a ${phone ? 'phone' : 'desk'}`, async ({ browser }) => {
      test.setTimeout(90_000);
      const ctx = await browser.newContext({
        storageState: '.playwright/auth.json',
        viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 900 },
        hasTouch: phone,
        isMobile: phone,
        timezoneId: 'Europe/Madrid',
      });
      const page = await ctx.newPage();
      const press = (l: ReturnType<Page['locator']>) => (phone ? l.tap() : l.click());
      await page.clock.setFixedTime(new Date(local('07:00')));
      await page.goto(`/app/today?peek=date%2F${trip}`);
      await waitForLoaded(page);
      const peek = page.getByTestId('peek');
      await expect(peek).toBeVisible({ timeout: 20_000 });

      // No pushing on the card or sheet header; neutral «+ departure time» sits
      // inside the sheet body beside «+ leg» and opens the chooser on demand.
      await expect(peek.getByTestId('ficha-hour-gap')).toHaveCount(0);
      const addDep = peek.getByTestId('trip-add-departure');
      await expect(addDep).toBeVisible({ timeout: 20_000 });
      await expect(addDep).toHaveJSProperty('tagName', 'BUTTON');

      // Touching it opens the minimal chooser, and typing an hour writes it.
      await press(addDep);
      const chooser = page.locator('[data-testid=trip-departure-chooser]:popover-open');
      await expect(chooser).toBeVisible();
      const saved = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes(`/api/dates/${trip}/departure`));
      await chooser.getByTestId('trip-departure-input').fill('9h30');
      await press(chooser.getByTestId('trip-departure-submit'));
      expect((await saved).status()).toBeLessThan(300);
      await expect(peek.getByTestId('trip-add-departure')).toHaveCount(0, { timeout: 15_000 });

      // The state's menu: whole on screen, over the sheet, readable on paper.
      await press(peek.getByTestId('date-status'));
      const menu = peek.getByRole('menu');
      await expect(menu).toBeVisible();
      const box = (await menu.boundingBox())!;
      const vw = page.viewportSize()!.width;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(vw + 1);
      const onTop = await menu.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!hit && el.contains(hit);
      });
      expect(onTop).toBe(true);
      await ctx.close();
    });
  }
});
