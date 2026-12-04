import { test, expect, type Browser, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * REFRESHING IS TOUCHING THE LENS YOU ARE ON (ADR-340 § 2 and § 3, tarea
 * 233), in the bar of a phone and of a desk. The ladder (`$lib/lens-refresh`):
 * moved off its door (another view, a filter) it goes back there as it always
 * did; at its door and scrolled, it goes up; at its door and at the top, it
 * asks again for what is on screen without reloading, shows the mark and says
 * it. Arriving at a lens never refreshes it (the second tap of a double tap),
 * and a pull at the top refreshes nothing any more.
 */

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const LENSES = ['/h/today', '/h/planner', '/h/conversations', '/h/books'] as const;

const lensLink = (page: Page, href: string) => page.locator(`[data-testid="lens-nav"] a[href="${href}"]`);
const touch = async (page: Page, href: string, phone: boolean) => (phone ? lensLink(page, href).tap() : lensLink(page, href).click());
const said = (page: Page) => page.locator('.refresh + p[aria-live]');

/** Counts the API calls made while `act` runs and a moment after. */
async function apiCalls(page: Page, act: () => Promise<void>, settle = 800): Promise<number> {
  let n = 0;
  const on = (r: { url(): string }) => {
    if (r.url().includes('/api/')) n++;
  };
  page.on('request', on);
  await act();
  await page.waitForTimeout(settle);
  page.off('request', on);
  return n;
}

async function arrive(page: Page, href: string, phone: boolean) {
  const other = href === '/h/today' ? '/h/planner' : '/h/today';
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
  await page.waitForTimeout(1_000);
  const url = page.url();
  await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'instant' }));
  if ((await page.evaluate(() => window.scrollY)) > 4) {
    const calls = await apiCalls(page, () => touch(page, href, phone));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(4);
    expect(calls, 'going up asked the server').toBe(0);
    await expect(page.locator('.refresh--on')).toHaveCount(0);
  }

  // AT THE TOP: it refreshes, shows the mark, says it, and keeps the page.
  const asked = page.waitForRequest((r) => r.url().includes('/api/'));
  await touch(page, href, phone);
  await expect(page.locator('.refresh--on'), 'no mark while refreshing').toHaveCount(1);
  await asked;
  await expect(page.locator('.refresh--on')).toHaveCount(0, { timeout: 3_000 });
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
  }

  test('arriving at a lens never refreshes it: the second tap of a double tap does nothing', async ({ browser }) => {
    const { ctx, page } = await phonePage(browser);
    try {
      await page.goto('/h/today?scope=s:playwright');
      await waitForLoaded(page);
      await touch(page, '/h/conversations', true);
      await touch(page, '/h/conversations', true);
      await page.waitForTimeout(300);
      await expect(page.locator('.refresh--on')).toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe('/h/conversations');
    } finally {
      await ctx.close();
    }
  });

  test('moved off its door, the touch goes back there as it always did (Envíos → Conversaciones)', async ({ page }) => {
    await page.goto('/h/conversations?view=envios&scope=s:playwright');
    await waitForLoaded(page);
    await page.waitForTimeout(1_000);
    await lensLink(page, '/h/conversations').click();
    await page.waitForURL((u) => u.pathname === '/h/conversations' && !u.searchParams.has('view'));
    await expect(page.locator('.refresh--on')).toHaveCount(0);
  });

  test('a pull at the top refreshes nothing (ADR-340 § 3)', async ({ browser }) => {
    const { ctx, page } = await phonePage(browser);
    try {
      await page.goto('/h/conversations?scope=s:playwright');
      await waitForLoaded(page);
      await page.waitForTimeout(1_000);
      await page.evaluate(() => {
        window.scrollTo({ top: 0, behavior: 'instant' });
        (window as unknown as { __kept: boolean }).__kept = true;
      });
      const cdp = await ctx.newCDPSession(page);
      const calls = await apiCalls(page, async () => {
        await cdp.send('Input.synthesizeScrollGesture', { x: 195, y: 300, yDistance: 300, gestureSourceType: 'touch', speed: 800 });
      });
      await expect(page.locator('.refresh--on')).toHaveCount(0);
      expect(calls, 'a pull asked the server again').toBe(0);
      expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept), 'a pull reloaded the page').toBe(true);
    } finally {
      await ctx.close();
    }
  });
});
