import { test, expect } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

test.describe('smoke', () => {
  test.skip(
    !EMAIL || !PASSWORD,
    'Set PW_TEST_EMAIL and PW_TEST_PASSWORD (test user with a workspace membership in zerotour-dev).',
  );

  /**
   * Happy path across the shell (ADR-065 nav). No top-nav buttons: the logo
   * is Home = Desk; Calendar and Money are reached from ⌘K. Covers the
   * integration points that move data end to end:
   *   - bare /app forwards to the Desk, the one front door (ADR-137)
   *   - the shell renders (brand); ⌘K jumps to a real line AND a view
   *   - project detail loads the conversation count through /api/conversations
   *   - Calendar month grid, Conversations table, Money totals all deep-link
   *
   * Sign-in is not exercised here: the session arrives from the shared
   * storageState (tests/auth.setup.ts) and the login flow itself is covered
   * by auth-session.spec.ts.
   *
   * Test user (playwright@zerotour.test) belongs to its own playwright workspace
   * only (§ 31, 2026-10); the conversations it reads are the synthetic set in
   * project `zzz-difusion`.
   */
  test('shell → ⌘K → project → views', async ({ page }) => {
    // SEVEN NAVIGATIONS AGAINST PRODUCTION IN ONE TEST. The default 30 s was
    // a budget measured on a fast day, not a law: on 2026-09-26, with the
    // suite running at half its August speed, it ran out with Conversations
    // still loading, while the five specs that load that lens passed. Alone
    // it took 15 s. What this test asserts is that every door opens, not how
    // fast; `slow()` triples the budget and keeps that honest.
    test.slow();
    // ADR-137: ONE FRONT DOOR. `/app` was the Hall, a page before the Desk; it
    // forwards to the Desk now, with the lens bar on screen from the start.
    await page.goto('/app');
    await page.waitForURL(/\/app\/today\/?$/);
    await waitForLoaded(page);
    await expect(page.getByRole('navigation', { name: /sections/i })).toBeVisible();
    // THE WAY HOME IS THE CLOCK (2026-07-31), and home is the Desk. Located by
    // the door itself (`a[href="/app/today"]` wrapping the clock) rather than by
    // its label, which is translated.
    await expect(page.locator('a[href="/app/today"] time:visible')).toBeVisible();

    // ⌘K is the SEARCH (ADR-178; the scope pill opens the same palette as a
    // filter), not a lens switcher: it lists spaces / projects / lines from
    // /api/workspaces + /api/projects + /api/lines (RLS).
    await page.keyboard.press('Meta+k');
    const palette = page.getByRole('dialog', { name: 'Search' });
    await expect(palette).toBeVisible();
    await expect(palette.getByRole('option').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(palette).not.toBeVisible();

    // ADR-067: lens routes are SPACE-LESS — scope rides in pins / ?scope=,
    // never in the path.
    await page.goto('/app/books');
    await waitForLoaded(page);
    // Books opens on its collection radar (ADR-117): the ledger is always there.
    await expect(page.locator('#mny-ledger')).toBeVisible();

    await page.goto('/app/today');
    await waitForLoaded(page);
    // Today's title is heard, not seen (ADR-203 § 1): no title row is drawn,
    // the piece of the day is what the page shows.
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeAttached();
    await expect(page.getByTestId('desk-next').or(page.getByTestId('desk-hollow')).first()).toBeVisible();

    // Project detail proves the read path: session survived, RLS let the
    // conversations through, the rows render. Entities stay space-scoped.
    await page.goto('/app/playwright/project/zzz-difusion/');
    await waitForLoaded(page);
    // The block's head speaks in the pass's voice since #69 (BlockHead
    // `display`): no figure beside the title, so the rows are the proof.
    await expect(page.locator('#rel-stub-title')).toBeVisible();
    // The lens's chat row (ADR-141 § 1, mesa punto 6), one per conversation.
    expect(await page.getByTestId('project-conversations').getByTestId('project-conversation').count()).toBeGreaterThan(0);

    // Calendar month grid (the bare /app/planner opens on it since ADR-209).
    await page.goto('/app/planner?view=month');
    await waitForLoaded(page);
    await expect(page.locator('.cal__grid')).toBeVisible();
    expect(await page.locator('.cal__weekday').count()).toBe(7);

    // Conversations.
    await page.goto('/app/conversations?etiqueta=sales');
    await waitForLoaded(page);
    // The count rides in the stage's tab since ADR-261 («Talking · N»), not a status bar.
    await expect(page.locator('.conversations__chip[aria-current="page"] .conversations__chip-n')).toHaveText(/^\d+$/);
    // The stage on screen is the list (ADR-261).
    await expect(page.locator('[data-testid="conversation-row"]').first()).toBeVisible({ timeout: 30_000 });
  });
});
