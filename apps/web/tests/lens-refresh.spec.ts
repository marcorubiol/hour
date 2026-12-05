import { test, expect, type Browser, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * REFRESHING IS TOUCHING THE LENS YOU ARE ON (ADR-340 § 2 and § 3, tarea
 * 233), in the bar of a phone and of a desk. The ladder (`$lib/lens-refresh`):
 * something open over its door (Envíos, a day open in place) closes; at its
 * door and scrolled, it goes up; at its door and at the top, it asks again
 * for what is on screen without reloading, marks the lens touched (whole,
 * covered by nothing: Neon B2) and says it. The first touch after opening
 * the app works like any other (Neon B1). The Planner's chosen drawing is its
 * door: touching the lens never changes it. Arriving at a lens never
 * refreshes it (the second tap of a double tap), and a pull at the top
 * refreshes nothing any more.
 */

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const LENSES = ['/app/today', '/app/planner', '/app/conversations', '/app/books'] as const;

const lensLink = (page: Page, href: string) => page.locator(`[data-testid="lens-nav"] a[href="${href}"]`);
const touch = async (page: Page, href: string, phone: boolean) => (phone ? lensLink(page, href).tap() : lensLink(page, href).click());
const said = (page: Page) => page.getByTestId('refresh-said');
const mark = (page: Page) => page.locator('[data-testid="lens-nav"] [data-refreshing]');

/** The mark is on screen and nothing covers it: the point at its middle is the lens itself. */
async function markSeen(page: Page) {
  await expect(mark(page), 'no mark while refreshing').toHaveCount(1);
  const seen = await mark(page).evaluate((a) => {
    const r = a.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return r.top >= 0 && r.bottom <= innerHeight && !!hit && a.contains(hit);
  });
  expect(seen, 'the mark is off screen or covered').toBe(true);
}

/** Counts the API calls made while `act` runs and a moment after. */
async function apiCalls(page: Page, act: () => Promise<void>, settle = 800): Promise<string[]> {
  const urls: string[] = [];
  const on = (r: { url(): string }) => {
    if (r.url().includes('/api/')) urls.push(new URL(r.url()).pathname + new URL(r.url()).search);
  };
  page.on('request', on);
  await act();
  await page.waitForTimeout(settle);
  page.off('request', on);
  return urls;
}

/**
 * The open's own background work is over: after the paint the frame warms
 * the other lenses (their code, then their first reads), opens the presence
 * socket (a token) and fills Hoy's pocket, each a moment later. Those are not
 * the touch's; counting the touch's calls starts once nothing has been on the
 * wire for a while.
 */
async function quiet(page: Page, still = 3_000, cap = 20_000) {
  let open = 0;
  let last = Date.now();
  const start = () => {
    open++;
    last = Date.now();
  };
  const end = () => {
    open = Math.max(0, open - 1);
    last = Date.now();
  };
  page.on('request', start);
  page.on('requestfinished', end);
  page.on('requestfailed', end);
  const t0 = Date.now();
  while (Date.now() - t0 < cap && (open > 0 || Date.now() - last < still)) await page.waitForTimeout(200);
  page.off('request', start);
  page.off('requestfinished', end);
  page.off('requestfailed', end);
}

async function arrive(page: Page, href: string, phone: boolean) {
  const other = href === '/app/today' ? '/app/planner' : '/app/today';
  await page.goto(`${other}?scope=s:playwright`);
  await waitForLoaded(page);
  await touch(page, href, phone);
  await page.waitForURL((u) => u.pathname === href);
  await waitForLoaded(page);
}

async function ladder(page: Page, href: string, phone: boolean) {
  await arrive(page, href, phone);
  // A reload would lose this; a refresh keeps it.
  await page.evaluate(() => ((window as unknown as { __kept: boolean }).__kept = true));
  const link = lensLink(page, href);
  await expect(link).toHaveAttribute('aria-current', 'page');
  // The active lens says what touching it does.
  const hint = await link.getAttribute('aria-describedby');
  expect(hint, 'the lens on screen does not say what touching it does').toBeTruthy();
  await expect(page.locator(`#${hint}`)).not.toHaveText('');

  // SCROLLED: the touch goes up and asks for nothing.
  await quiet(page);
  const url = page.url();
  await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'instant' }));
  // What going down brings (the list or the paper growing below) is the scroll's, not the touch's.
  await quiet(page, 1_500);
  if ((await page.evaluate(() => window.scrollY)) > 4) {
    const calls = await apiCalls(page, () => touch(page, href, phone));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(4);
    expect(calls, 'going up asked the server').toEqual([]);
    await expect(mark(page)).toHaveCount(0);
  }

  await refreshes(page, href, phone, url);
}

/** At the top: it refreshes, marks the lens, says it, and keeps the page and its address. */
async function refreshes(page: Page, href: string, phone: boolean, url: string) {
  await page.evaluate(() => ((window as unknown as { __kept: boolean }).__kept = true));
  const asked = page.waitForRequest((r) => r.url().includes('/api/'));
  await touch(page, href, phone);
  await markSeen(page);
  await asked;
  await expect(mark(page)).toHaveCount(0, { timeout: 3_000 });
  await expect(said(page)).toHaveText(/Up to date|Actualizado|Could not refresh|No se ha podido/);
  expect(page.url(), 'refreshing moved the address').toBe(url);
  expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept), 'refreshing reloaded the page').toBe(true);
}

async function phonePage(browser: Browser) {
  const ctx = await browser.newContext(PHONE);
  return { ctx, page: await ctx.newPage() };
}

test.describe('touching the lens on screen refreshes it (ADR-340 § 2)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  for (const href of LENSES) {
    test(`${href} on a desk: up, then refresh`, async ({ page }) => {
      test.setTimeout(60_000);
      await ladder(page, href, false);
    });
    test(`${href} on a phone: up, then refresh`, async ({ browser }) => {
      test.setTimeout(60_000);
      const { ctx, page } = await phonePage(browser);
      try {
        await ladder(page, href, true);
      } finally {
        await ctx.close();
      }
    });
    // Neon B1: the bar mounts after the first navigation; the first touch once was dead.
    for (const phone of [false, true]) {
      test(`${href} opened cold on a ${phone ? 'phone' : 'desk'}: the first touch refreshes`, async ({ browser }) => {
        test.setTimeout(60_000);
        const ctx = await browser.newContext(phone ? PHONE : { viewport: { width: 1440, height: 900 } });
        const page = await ctx.newPage();
        try {
          await page.goto(`${href}?scope=s:playwright`);
          await waitForLoaded(page);
          await page.reload();
          await waitForLoaded(page);
          await page.waitForTimeout(1_000);
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
          await refreshes(page, href, phone, page.url());
        } finally {
          await ctx.close();
        }
      });
    }
  }

  test('the Planner’s chosen drawing is its door: the touch refreshes it and never changes it; a day open in it closes first', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/app/planner?view=agenda&scope=s:playwright');
    await waitForLoaded(page);
    await page.waitForTimeout(1_000);
    await refreshes(page, '/app/planner', false, page.url());
    expect(new URL(page.url()).searchParams.get('view')).toBe('agenda');
    // A day open in place (by its address, as Hoy opens it): the touch folds it, and only that.
    const iso = new Date(Date.now() + 2 * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
    await page.goto(`/app/planner?view=agenda&d=${iso}&scope=s:playwright`);
    await waitForLoaded(page);
    const open = page.locator('main').locator(`[data-testid="day-open"][data-day="${iso}"]`);
    await expect(open).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1_000);
    await lensLink(page, '/app/planner').click();
    await expect(open).toHaveCount(0);
    await expect(mark(page)).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has('d')).toBe(false);
    expect(new URL(page.url()).searchParams.get('view')).toBe('agenda');
  });

  test('arriving at a lens never refreshes it: the second tap of a double tap does nothing', async ({ browser }) => {
    const { ctx, page } = await phonePage(browser);
    try {
      await page.goto('/app/today?scope=s:playwright');
      await waitForLoaded(page);
      await touch(page, '/app/conversations', true);
      await touch(page, '/app/conversations', true);
      await page.waitForTimeout(300);
      await expect(mark(page)).toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe('/app/conversations');
    } finally {
      await ctx.close();
    }
  });

  test('something open over its door closes first (Envíos → Conversaciones), the scope kept', async ({ page }) => {
    await page.goto('/app/conversations?view=envios&scope=s:playwright');
    await waitForLoaded(page);
    await page.waitForTimeout(1_000);
    await lensLink(page, '/app/conversations').click();
    await page.waitForURL((u) => u.pathname === '/app/conversations' && !u.searchParams.has('view'));
    expect(new URL(page.url()).searchParams.get('scope')).toBe('s:playwright');
    await expect(mark(page)).toHaveCount(0);
  });

  test('a pull at the top refreshes nothing (ADR-340 § 3)', async ({ browser }) => {
    const { ctx, page } = await phonePage(browser);
    try {
      await page.goto('/app/conversations?scope=s:playwright');
      await waitForLoaded(page);
      await quiet(page);
      await page.evaluate(() => {
        window.scrollTo({ top: 0, behavior: 'instant' });
        (window as unknown as { __kept: boolean }).__kept = true;
      });
      const cdp = await ctx.newCDPSession(page);
      const calls = await apiCalls(page, async () => {
        await cdp.send('Input.synthesizeScrollGesture', { x: 195, y: 300, yDistance: 300, gestureSourceType: 'touch', speed: 800 });
      });
      await expect(mark(page)).toHaveCount(0);
      expect(calls, 'a pull asked the server again').toEqual([]);
      expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept), 'a pull reloaded the page').toBe(true);
    } finally {
      await ctx.close();
    }
  });
});
