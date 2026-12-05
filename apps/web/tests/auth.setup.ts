import { test as setup, expect } from '@playwright/test';
import { STORAGE_STATE } from '../playwright.config';
import { HELP_SEEN } from './help-seen';
import { forgetPlannerView } from './planner-view';

/**
 * Sign in ONCE for the whole suite and hand the session to every spec.
 *
 * WHY: each spec used to run its own login(). At ~14 logins per run, all
 * from one IP, the suite ate its own rate limit — `/api/auth/login` admits
 * 10 per 5 min per IP (LOGIN_RULE, ADR-061) — and later specs got a 429
 * ("Too many attempts") that surfaced as an unexplained 90s navigation
 * timeout. The limit is correctly sized for humans; the suite was the
 * abuser. Diagnosed 2026-07-16 from venue-link.spec's saved page snapshot.
 *
 * Serialising the suite does NOT fix this: 14 sequential logins still
 * exceed 10 in the same 5-minute window. Sharing one session does — the
 * run now spends 1 login instead of 14, and is faster for it.
 *
 * The session is httpOnly cookies (zt_at + zt_rt); storageState
 * captures those fine. auth-session.spec.ts is deliberately excluded from
 * the shared state — it tests the login/refresh/logout flow itself and must
 * start signed out (see the `auth` project in playwright.config.ts).
 *
 * This setup doubles as the login smoke test: if sign-in breaks, every
 * dependent spec fails loudly here rather than 14 times over.
 */

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

setup('authenticate', async ({ page }) => {
  // A JUST-DEPLOYED WORKER IS COLD, and this gate is the door to all 50+
  // tests: the default 30s has failed twice in a row seconds after a
  // `wrangler deploy`, reporting `1 failed, 50 did not run` — which looks
  // exactly like a broken suite and is a slow first request. The setup is
  // not where speed is being asserted.
  setup.setTimeout(120_000);
  if (!EMAIL || !PASSWORD) {
    // No credentials: write an empty state so dependent projects can still
    // build a context. Their own test.skip(!EMAIL || !PASSWORD) guards do
    // the skipping — without this file, Playwright errors before reaching them.
    await page.context().storageState({ path: STORAGE_STATE });
    return;
  }

  await page.goto('/login');
  await page.locator('input[type=email]').fill(EMAIL);
  await page.locator('input[type=password]').fill(PASSWORD);
  await page.getByRole('button', { name: /sign in/i }).click();

  // ADR-137: sign-in lands on the Desk, the one front door.
  await page.waitForURL(/\/app\/today\/?$/);
  // THE WAY HOME IS THE CLOCK (2026-07-31), and home is the Desk. Located by
  // the door itself (`a[href="/app/today"]` wrapping the clock) rather than by
  // its label, which is translated.
  await expect(page.locator('a[href="/app/today"] time:visible')).toBeVisible();

  // THE WELCOME CARDS AND FIRST-TIME NOTES STAY OUT OF EVERY OTHER SPEC:
  // they add a heading or a line inside the blocks the specs read.
  // help.spec.ts resets them and owns them. A failure here (an origin
  // without help_seen) changes nothing.
  //
  // NOT IN THE PRODUCTION SMOKE (PW_PRODUCTION_SMOKE=1, playwright.config.ts):
  // there the setup only signs in; these two writes stay in zerotour-tests.
  if (process.env.PW_PRODUCTION_SMOKE === '1') {
    await page.context().storageState({ path: STORAGE_STATE });
    return;
  }
  await page.evaluate(async (keys) => {
    for (const key of keys) {
      await fetch('/api/me/help', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key }),
      }).catch(() => {});
    }
  }, HELP_SEEN);

  // THE PLANNER OPENS IN THE SEASON FOR EVERY SPEC (ADR-192): a drawing
  // picked in an earlier run is not this run's starting point.
  await forgetPlannerView(page.request);

  await page.context().storageState({ path: STORAGE_STATE });
});
