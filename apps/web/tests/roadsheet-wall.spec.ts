import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * E2E — the dressing-room screen (214, review of 02-12, ADR-329).
 *
 * The screen's behaviour runs on a fixed sheet: the public endpoint is
 * answered by the test (`page.route`), the clock is fixed, so what is past,
 * under way and next is known. Only the first test needs a login and the
 * base: it makes the screen's own link from the pass's «Compartir» dialog,
 * opens it with no session and checks it has no sheet behind it. It revokes
 * what it makes.
 */

const TOKEN = 'a'.repeat(64);
const TZ = 'Europe/Madrid';

/** A show day in València (UTC+1): 16h30 soundcheck, 18h30 warm-up, 20h show to 21h05. */
function sheet(role: string, moments: Array<{ label: string; kind?: string | null; at: string; ends_at?: string | null }>) {
  return {
    role,
    sections: role === 'wall' ? ['schedule', 'venue'] : ['schedule', 'venue', 'cast', 'crew'],
    title: 'ZZZ Wall Teatre',
    performed_at: '2026-12-05',
    status: 'confirmed',
    project: { name: 'ZZZ Wall Show', slug: null },
    schedule: {
      load_in_at: null,
      soundcheck_at: null,
      start_at: null,
      loadout_at: null,
      wrap_at: null,
      moments: moments.map((m) => ({ kind: m.kind ?? null, label: m.label, at: m.at, ends_at: m.ends_at ?? null })),
    },
    venue: { name: 'ZZZ Wall Teatre', city: 'València', country: 'ES', address: null, capacity: null, timezone: TZ, contacts: null },
    travel: role === 'wall' ? null : [],
    stays: role === 'wall' ? null : [],
    venue_name: 'ZZZ Wall Teatre',
    city: 'València',
    country: 'ES',
    logistics: null,
    hospitality: null,
    technical: null,
    cast: role === 'wall' ? null : [],
    crew: role === 'wall' ? null : [],
    contacts: null,
    notes: null,
    shared_note: null,
    company_contact: null,
    assets: null,
    materials: null,
  };
}

const DAY = [
  { label: 'Carga', at: '2026-12-05T09:00:00Z' },
  { label: 'Prueba', at: '2026-12-05T15:30:00Z' },
  { label: 'Calentamiento', at: '2026-12-05T17:30:00Z' },
  { label: 'Función', kind: 'start', at: '2026-12-05T19:00:00Z', ends_at: '2026-12-05T20:05:00Z' },
];

async function answer(page: Page, body: unknown) {
  await page.route(`**/api/public/roadsheet/${TOKEN}`, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }),
  );
}

test.describe('the dressing-room screen', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('from the sheet: clock, under way, next, past, and back', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-05T16:40:00Z')); // 17h40 in València
    await answer(page, { roadsheet: sheet('tech_manager', DAY), venue_timezone: TZ, holder: null, late: null, trade: 'stage' });
    await page.goto(`/public/roadsheet/${TOKEN}`);

    await page.getByTestId('roadsheet-wall-open').click();
    await expect(page).toHaveURL(/\?pared=1$/);
    const wall = page.getByTestId('roadsheet-wall');
    await expect(wall).toBeVisible();
    await expect(page.getByTestId('wall-clock')).toHaveText('17:40');
    await expect(page.getByTestId('wall-now')).toContainText('Prueba');
    await expect(page.getByTestId('wall-next')).toContainText('Calentamiento');
    await expect(page.getByTestId('wall-next')).toContainText('18h30');
    await expect(page.getByTestId('wall-countdown')).toContainText('50');
    // The load-in has gone by: the last past row stays as context, dimmed.
    await expect(wall.locator('.wall__row--past')).toHaveCount(1);
    await expect(wall.locator('.wall__row--past')).toContainText('Carga');
    // The show says when it ends.
    await expect(wall.getByTestId('wall-row').filter({ hasText: 'Función' })).toContainText('21h05');
    // Dark on the screen only; the page's own mode is untouched.
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-mode'))).not.toBe('dark');

    await page.getByTestId('wall-back').click();
    await expect(page).not.toHaveURL(/pared=1/);
    await expect(page.getByTestId('roadsheet-wall')).toHaveCount(0);
    await expect(page.getByTestId('roadsheet-wall-open')).toBeVisible();
    // Back on the sheet without a reload: its root and its bar are its own again (review v2 1).
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-surface'))).toBeNull();
    expect(await page.evaluate(() => document.querySelector('meta[name="theme-color"]')!.getAttribute('content'))).toBe('#f7f5ef');
  });

  test('opened as the screen, back to the sheet: light again', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-05T16:40:00Z'));
    await answer(page, { roadsheet: sheet('tech_manager', DAY), venue_timezone: TZ, holder: null, late: null });
    await page.goto(`/public/roadsheet/${TOKEN}?pared=1`);
    await expect(page.getByTestId('roadsheet-wall')).toBeVisible();
    await page.getByTestId('wall-back').click();
    await expect(page.getByTestId('roadsheet-wall-open')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-surface'))).toBeNull();
    expect(await page.evaluate(() => document.querySelector('meta[name="theme-color"]')!.getAttribute('content'))).toBe('#f7f5ef');
  });

  test('nothing under way: a «now» line between past and pending', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-05T16:40:00Z'));
    const day = [
      { label: 'Comida', at: '2026-12-05T13:00:00Z', ends_at: '2026-12-05T14:00:00Z' },
      { label: 'Calentamiento', at: '2026-12-05T17:30:00Z' },
    ];
    await answer(page, { roadsheet: sheet('tech_manager', day), venue_timezone: TZ, holder: null, late: null });
    await page.goto(`/public/roadsheet/${TOKEN}?pared=1`);
    await expect(page.getByTestId('wall-nowline')).toBeVisible();
    await expect(page.getByTestId('wall-now')).toHaveCount(0);
  });

  test('a sheet with no running order: no door, and the screen says so', async ({ page }) => {
    await answer(page, { roadsheet: sheet('tech_manager', []), venue_timezone: TZ, holder: null, late: null });
    await page.goto(`/public/roadsheet/${TOKEN}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('roadsheet-wall-open')).toHaveCount(0);
    await page.goto(`/public/roadsheet/${TOKEN}?pared=1`);
    await expect(page.getByTestId('wall-empty')).toBeVisible();
  });

  test('a personal link never offers or opens the screen', async ({ page }) => {
    await answer(page, {
      roadsheet: sheet('performer', DAY),
      venue_timezone: TZ,
      holder: { name: 'ZZZ Persona', role: null },
      late: null,
    });
    await page.goto(`/public/roadsheet/${TOKEN}?pared=1`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('roadsheet-wall')).toHaveCount(0);
    await expect(page.getByTestId('roadsheet-wall-open')).toHaveCount(0);
    // The address asked for the screen; the sheet it draws is light (review v2 1).
    await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-surface'))).toBeNull();
  });

  test('a personal link without a name has no door either (review v2 7)', async ({ page }) => {
    await answer(page, { roadsheet: sheet('performer', DAY), venue_timezone: TZ, holder: { name: '', role: null }, late: null });
    await page.goto(`/public/roadsheet/${TOKEN}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('roadsheet-wall-open')).toHaveCount(0);
  });

  test('the screen own link is the screen alone, dark from the first paint', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-05T16:40:00Z'));
    await answer(page, { roadsheet: sheet('wall', DAY), venue_timezone: TZ, holder: null, late: null });
    await page.goto(`/public/roadsheet/${TOKEN}?pared=1`);
    await expect(page.getByTestId('roadsheet-wall')).toBeVisible();
    await expect(page.getByTestId('wall-back')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-surface'))).toBe('wall');
    // Without the parameter it is still the screen: the link is the screen's.
    await page.goto(`/public/roadsheet/${TOKEN}`);
    await expect(page.getByTestId('roadsheet-wall')).toBeVisible();
    await expect(page.getByTestId('roadsheet-wall-open')).toHaveCount(0);
  });

  test('a link withdrawn while the screen shows says so', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-05T16:40:00Z') });
    let gone = false;
    await page.route(`**/api/public/roadsheet/${TOKEN}`, (route) =>
      gone
        ? route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not_found"}' })
        : route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ roadsheet: sheet('wall', DAY), venue_timezone: TZ, holder: null, late: null }),
          }),
    );
    await page.goto(`/public/roadsheet/${TOKEN}?pared=1`);
    await expect(page.getByTestId('roadsheet-wall')).toBeVisible();
    gone = true;
    await page.clock.runFor(2 * 60_000 + 1_000);
    await expect(page.getByTestId('roadsheet-wall')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.locator('.prs__gone')).toBeVisible();
  });
});

/** Revokes every wall link of `zzz-e2e-1`, through the app's own endpoint. */
async function revokeWallLinks(page: Page) {
  await page.evaluate(async () => {
    const base = '/api/performances/zzz-e2e-1/roadsheet/shares';
    const res = await fetch(`${base}?ws=playwright`);
    if (!res.ok) return;
    const { items } = (await res.json()) as { items: Array<{ id: string; role: string }> };
    for (const s of items.filter((x) => x.role === 'wall')) {
      await fetch(`${base}/${s.id}?ws=playwright`, { method: 'DELETE' });
    }
  });
}

test.describe('the screen own link from «Compartir»', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  test('create → anonymous open: the screen, no sheet behind it → revoke', async ({ page, browser }) => {
    test.setTimeout(90_000);
    await page.goto('/app/playwright/performance/zzz-e2e-1');
    await waitForLoaded(page);
    // Idempotent (review v2 10): a wall link a failed run left behind would
    // turn «Create link» into the link's own row. Revoke them first.
    await revokeWallLinks(page);
    await page.reload();
    await waitForLoaded(page);
    await page.getByTestId('pass-share').click();
    const row = page.locator('dialog[open]').getByTestId('roadsheet-role-wall');
    await expect(row).toBeVisible();

    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/roadsheet/shares') && r.request().method() === 'POST'),
      row.getByRole('button', { name: 'Create link' }).click(),
    ]);
    expect(response.status()).toBe(201);
    const { share } = (await response.json()) as { share: { id: string; token: string; role: string } };
    try {
      expect(share.role).toBe('wall');
      const anon = await browser.newContext({ storageState: { cookies: [], origins: [] } });
      try {
        const anonPage = await anon.newPage();
        await anonPage.goto(`/public/roadsheet/${share.token}?pared=1`);
        await expect(anonPage.getByTestId('roadsheet-wall')).toBeVisible({ timeout: 15_000 });
        await expect(anonPage.getByTestId('wall-back')).toHaveCount(0);
      } finally {
        await anon.close();
      }
    } finally {
      await revokeWallLinks(page);
    }
  });
});
