/**
 * TAKING THINGS OFF IN THE SHEET (Marco, 30-11): «Tengo que poder borrar, con
 * confirmación, cosas que ahora no se pueden: la salida y las paradas».
 *
 * On the fixture project, a trip today: its planned departure is taken off
 * from the sheet (a one-touch confirmation in place, the gap comes back,
 * «Deshacer» brings the hour back); its real departure, once its own
 * «Deshacer» has gone, too; a stop on its leg asks before it goes and leaves
 * «Deshacer»; a stop of a trip without legs (on the day) can be taken off in
 * the sheet. Phone size, 390, with captures for the coordinator.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

/** zzz-e2e-collab — the stable fixture project of the playwright workspace. */
const PROJECT = '019f21d2-7482-77e6-9ad9-27d881cff305';
const DEST = 'ZZZ E2E Masnou';
const SHOTS = process.env.PW_SHOTS_DIR ?? null;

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

async function phone(browser: Browser) {
  const ctx = await browser.newContext({
    storageState: '.playwright/auth.json',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    timezoneId: 'Europe/Madrid',
  });
  return { ctx, page: await ctx.newPage() };
}

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

test.describe('Taking things off in the sheet (30-11)', () => {
  test.describe.configure({ mode: 'serial' });

  let trip: string | null = null;
  let leg: string | null = null;
  let workspace: string | null = null;

  async function plant(page: Page, legs: boolean) {
    await page.goto('/h/today');
    const made = await api(page, 'POST', '/api/dates', {
      project_id: PROJECT,
      kind: 'travel_day',
      starts_at: `${TODAY}T00:00:00Z`,
      all_day: true,
      origin_city: 'Barcelona',
      destination_city: DEST,
      city: DEST,
      status: 'confirmed',
    });
    trip = idOf(made);
    expect(trip, JSON.stringify(made.json)).toBeTruthy();
    workspace = ((made.json?.date as { workspace_id?: string } | undefined)?.workspace_id ?? (made.json?.workspace_id as string | undefined)) ?? null;
    if (!legs) return;
    const r = await api(page, 'POST', `/api/dates/${trip}/stages`, {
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
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    leg = (r.json?.stages as Array<{ id: string }> | undefined)?.[0]?.id ?? null;
  }

  /** Ten minutes after it was put: the server no longer offers its «Deshacer» (the line's), so «Quitar» is the way. */
  async function laterOn(page: Page) {
    await page.route(`**/api/dates/${trip}/departure?*`, async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      if (body?.rights) body.rights.undo = false;
      await route.fulfill({ response: res, json: body });
    });
  }

  async function openSheet(page: Page) {
    await page.goto(`/h/today?peek=date%2F${trip}`);
    await waitForLoaded(page);
    const peek = page.getByTestId('peek');
    await expect(peek).toBeVisible({ timeout: 20_000 });
    return peek;
  }

  test.afterEach(async ({ browser }) => {
    if (!trip) return;
    const { ctx, page } = await phone(browser);
    await page.goto('/h/today');
    await api(page, 'DELETE', `/api/dates/${trip}`);
    await ctx.close();
    trip = null;
    leg = null;
  });

  test('the planned departure: confirmed in place, back to the gap, undone', async ({ browser }) => {
    test.setTimeout(90_000);
    const { ctx, page } = await phone(browser);
    await page.clock.setFixedTime(new Date(local('07:00')));
    await plant(page, true);
    expect((await api(page, 'POST', `/api/dates/${trip}/departure`, { at: local('10:00') })).status).toBe(200);
    await laterOn(page);
    const peek = await openSheet(page);
    await expect(peek.getByTestId('ficha-hour-gap')).toHaveCount(0);

    const clear = peek.getByTestId('trip-departure-clear');
    await expect(clear).toBeVisible({ timeout: 20_000 });
    await shot(page, '1-salida-quitar');
    await clear.tap();
    // One touch more, in place: nothing is sent until «Quitar».
    const confirm = peek.getByTestId('trip-departure-confirm');
    await expect(confirm).toBeVisible();
    await shot(page, '2-salida-confirmar');
    await peek.getByTestId('trip-departure-clear-no').tap();
    await expect(confirm).toHaveCount(0);
    await clear.tap();
    const sent = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes(`/api/dates/${trip}/departure/clear`));
    await peek.getByTestId('trip-departure-clear-yes').tap();
    expect((await sent).status()).toBe(200);

    // The gap is back, a button with its whole name; «Deshacer» in the line.
    const gap = peek.getByTestId('ficha-hour-gap');
    await expect(gap).toBeVisible({ timeout: 15_000 });
    await expect(gap).toHaveJSProperty('tagName', 'BUTTON');
    await expect(gap).toHaveAccessibleName(/departure time|hora de salida|hora de sortida|heure de départ/i);
    await expect(gap).not.toContainText(/Set it|Ponla/);
    await expect(peek.getByTestId('trip-departure-cleared')).toBeVisible();
    await shot(page, '3-salida-quitada');
    const undone = page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes(`/api/dates/${trip}/departure`));
    await peek.getByTestId('trip-departure-cleared').getByTestId('trip-departure-undo').tap();
    expect((await undone).status()).toBe(200);
    await expect(peek.getByTestId('ficha-hour-gap')).toHaveCount(0, { timeout: 15_000 });
    await ctx.close();
  });

  test('the real departure, once its own «Deshacer» has gone', async ({ browser }) => {
    test.setTimeout(90_000);
    const { ctx, page } = await phone(browser);
    await plant(page, true);
    expect((await api(page, 'POST', `/api/dates/${trip}/departure`, { at: new Date().toISOString(), real: true })).status).toBe(200);
    await laterOn(page);
    const peek = await openSheet(page);
    const line = peek.getByTestId('trip-departure-line');
    await expect(line).toBeVisible({ timeout: 20_000 });
    const clear = line.getByTestId('trip-departure-clear');
    await expect(clear).toBeVisible({ timeout: 20_000 });
    await shot(page, '4-salida-real');
    await clear.tap();
    await expect(peek.getByTestId('trip-departure-confirm')).toBeVisible();
    await shot(page, '5-salida-real-confirmar');
    const sent = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes(`/api/dates/${trip}/departure/clear`));
    await peek.getByTestId('trip-departure-clear-yes').tap();
    expect((await sent).status()).toBe(200);
    await expect(peek.getByTestId('trip-departure-cleared')).toBeVisible({ timeout: 15_000 });
    await expect(peek.getByTestId('trip-departure-line')).toHaveCount(0);
    await shot(page, '6-salida-real-quitada');
    await ctx.close();
  });

  test('a stop on the leg: asked, then gone with «Deshacer»', async ({ browser }) => {
    test.setTimeout(90_000);
    const { ctx, page } = await phone(browser);
    await plant(page, true);
    const pick = await api(page, 'POST', '/api/company-places/pick', { workspace_id: workspace, name: 'ZZZ Casa Pepe', stage_id: leg, day: TODAY, visit_at: local('13:00') });
    expect(pick.status, JSON.stringify(pick.json)).toBe(201);
    expect(pick.json?.stop).toBe('leg');
    const peek = await openSheet(page);
    const stop = peek.getByTestId('trip-stop').filter({ hasText: 'ZZZ Casa Pepe' });
    await expect(stop).toBeVisible({ timeout: 20_000 });
    await stop.scrollIntoViewIfNeeded();
    await stop.getByTestId('stop-remove').tap();
    const confirm = peek.getByTestId('stop-confirm');
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText('ZZZ Casa Pepe');
    await shot(page, '7-parada-confirmar');
    const gone = page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes(`/api/travel-stops/${pick.json?.stop_id}`), { timeout: 20_000 });
    await confirm.getByTestId('stop-remove-yes').tap();
    await expect(peek.getByTestId('stop-gone')).toBeVisible();
    await shot(page, '8-parada-deshacer');
    expect((await gone).status()).toBeLessThan(300);
    await expect(peek.getByTestId('trip-stop').filter({ hasText: 'ZZZ Casa Pepe' })).toHaveCount(0, { timeout: 15_000 });
    await ctx.close();
  });

  test('a stop of a trip without legs is in the sheet, and goes', async ({ browser }) => {
    test.setTimeout(90_000);
    const { ctx, page } = await phone(browser);
    await plant(page, false);
    const pick = await api(page, 'POST', '/api/company-places/pick', { workspace_id: workspace, name: 'ZZZ Bar Ruta', day: TODAY, visit_at: local('13:00') });
    expect(pick.status, JSON.stringify(pick.json)).toBe(201);
    const peek = await openSheet(page);
    const stops = peek.getByTestId('sheet-day-stops');
    const stop = stops.getByTestId('trip-stop').filter({ hasText: 'ZZZ Bar Ruta' });
    await expect(stop).toBeVisible({ timeout: 20_000 });
    await stop.scrollIntoViewIfNeeded();
    await shot(page, '9-parada-del-dia');
    await stop.getByTestId('stop-remove').tap();
    const gone = page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes(`/api/travel-stops/${pick.json?.stop_id}`), { timeout: 20_000 });
    await stops.getByTestId('stop-remove-yes').tap();
    expect((await gone).status()).toBeLessThan(300);
    await expect(stops.getByTestId('trip-stop').filter({ hasText: 'ZZZ Bar Ruta' })).toHaveCount(0, { timeout: 15_000 });
    await ctx.close();
  });
});
