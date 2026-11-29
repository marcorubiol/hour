import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

/**
 * Scope ⇄ URL sync (ADR-067) — regression suite.
 *
 * Born from a real bug (2026-07-17): SvelteKit's replaceState (shallow
 * routing) updates the ADDRESS BAR but not the reactive `page.url`, so the
 * sync effects comparing against page.url went permanently stale after
 * their own writes — clearing pins found ''===null and never cleaned the
 * bar. The effects now read `location.href` for truth and keep page.url
 * only as the navigation trigger. These three flows pin that behavior:
 * inbound scoped link → clear; a saved scope applied from the palette →
 * clear (the originally failing sequence); and a scoped link to the front
 * door (/h).
 *
 * Fixture-owned data only: the seeded saved scope mixes the `playwright`
 * space token with its own project — never a real user's project ids.
 */

// The e2e fixture workspace + its one stable project (zzz-e2e-collab).
const FIXTURE_SPACE_TOKEN = 's:playwright';
const FIXTURE_PROJECT_TOKEN = 'p:019f21d2-7482-77e6-9ad9-27d881cff305';

// What you see is the selector at the top of the frame (S10, ADR-281):
// «<company> · All ▾», named «What you see: … Change»; on a phone the chip in
// the thumb's island, which carries you too, «What you see and your account:
// … Change» (ADR-305). Scoped, it carries
// `data-scoped`. The field beside it only searches; the saved scopes and the
// recents are the palette's first rows with nothing typed (ADR-203 § 6).
const picker = (page: Page) => page.getByRole('button', { name: /^What you see(?: and your account)?: / });
const scopedPill = (page: Page) => page.locator('.pick[data-scoped]');
const everythingPill = (page: Page) => page.locator('.pick:not([data-scoped])');
const searchField = (page: Page) => page.locator('.field__open');
const searchDialog = (page: Page) => page.getByRole('dialog', { name: 'Search', exact: true });
/** Back to everything: the selector's «All». */
async function clearScope(page: Page) {
  await picker(page).click();
  // Exactly «All»: on a phone the account's «All settings» sits above it in the same menu (ADR-305 § 3).
  await page.getByRole('menuitem', { name: 'All', exact: true }).click();
}

test('Everything clears ?scope= from the URL after opening a scoped link', async ({ page }) => {
  await page.goto(`/h/today?scope=${FIXTURE_SPACE_TOKEN}`);
  await waitForLoaded(page);

  // The scope pill names the scope once the caches resolve and the token applies.
  await expect(scopedPill(page)).toBeVisible();
  expect(page.url()).toContain('scope=');

  await clearScope(page);
  await expect(everythingPill(page)).toBeVisible({ timeout: 5000 });
  await expect(scopedPill(page)).toHaveCount(0);

  expect(page.url()).not.toContain('scope=');
});

test('a recent scope applied from the palette, then the selector’s All, cleans the URL (replaceState staleness)', async ({ page }) => {
  // Seed a recent multi-token scope owned by the fixture (space + project); saved
  // scopes are no longer listed (review m2).
  await page.addInitScript(
    ([space, project]) => {
      localStorage.setItem(
        'hour_scopes',
        JSON.stringify({
          saved: [],
          recent: [{ name: 'E2E scope', tokens: [space, project] }],
        }),
      );
      localStorage.removeItem('hour_pins');
    },
    [FIXTURE_SPACE_TOKEN, FIXTURE_PROJECT_TOKEN],
  );

  // 1. Enter by the front door: /h is the Desk (ADR-137).
  await page.goto('/h');
  await page.waitForURL(/\/h\/today/, { timeout: 10000 });
  await waitForLoaded(page);

  // 2. The field opens the palette: its first rows are the recent scopes.
  await expect(everythingPill(page)).toBeVisible();
  await searchField(page).click();
  const palette = searchDialog(page);
  await expect(palette.locator('.cmdk__group').first()).toHaveText('Recent');
  const row = palette.getByRole('option', { name: /E2E scope/ });
  await expect(row).toBeVisible();

  // 3. Apply the saved scope from its row → the selector says it, URL gains ?scope=.
  await row.click();
  await expect(palette).toBeHidden();
  await expect(scopedPill(page)).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveURL(/scope=/, { timeout: 5000 });

  // 4. Everything again → the URL must clean (the bug left it scoped).
  await clearScope(page);
  await expect(everythingPill(page)).toBeVisible({ timeout: 5000 });
  await expect(scopedPill(page)).toHaveCount(0);

  expect(page.url()).not.toContain('scope=');
});

test('a scoped link to the front door keeps its scope on the Desk, and Everything cleans it', async ({ page }) => {
  await page.goto(`/h?scope=${FIXTURE_SPACE_TOKEN}`);
  // /h forwards with its query (ADR-137): the scope arrives on the Desk.
  await page.waitForURL(/\/h\/today\?scope=s:playwright/, { timeout: 10000 });
  await waitForLoaded(page);
  await expect(scopedPill(page)).toBeVisible();

  await clearScope(page);
  await expect(everythingPill(page)).toBeVisible({ timeout: 5000 });
  await expect(scopedPill(page)).toHaveCount(0);

  expect(page.url()).not.toContain('scope=');
});

test('Conversations is a scoped lens and keeps its canonical scoped URL', async ({ page }) => {
  await page.goto(`/h/conversations?scope=${FIXTURE_SPACE_TOKEN}`);
  await waitForLoaded(page);

  await expect(scopedPill(page)).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Conversations', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page).toHaveURL(/\/h\/conversations\?scope=s:playwright$/);
});

test('a scope change on a person opened from Conversations lands back on Conversations', async ({ page }) => {
  // Drop 11-10: off a lens route a scope click went to Desk, so leaving the
  // list for a person and changing the scope threw you out of Conversations.
  await page.goto(`/h/conversations?etiqueta=sales&scope=${FIXTURE_SPACE_TOKEN}`);
  await waitForLoaded(page);
  await expect(page.locator('[data-testid="conversation-row"]').first()).toBeVisible();

  // Since ADR-176 the lens's chat rows do not link the contact: the person is
  // reached through the organization's record (ADR-159), whose contacts
  // block does (ADR-177 § 4). The lens stays the last one visited, which is what this pins. The
  // first conversation of the space with a contact (a run cut short leaves
  // rows without a person).
  const org = await page.evaluate(async () => {
    const wsBody = (await fetch('/api/workspaces').then((r) => r.json())) as { items: Array<{ id: string; slug: string }> };
    const ws = wsBody.items.find((w) => w.slug === 'playwright');
    if (!ws) throw new Error('no fixture workspace');
    const list = (await fetch(`/api/conversations?etiqueta=sales&workspace_ids=${ws.id}&limit=100`).then((r) => r.json())) as {
      items: Array<{ person: { slug: string | null } | null; organization: { slug: string } | null }>;
    };
    return list.items.find((i) => i.person?.slug && i.organization?.slug)?.organization?.slug ?? null;
  });
  expect(org, 'a fixture conversation with a contact').toBeTruthy();
  await page.goto(`/h/playwright/organization/${encodeURIComponent(org!)}`);
  await waitForLoaded(page);
  // From a record's page the contact's link opens the person's page, not the vistazo.
  await page.getByTestId('organization-contacts').locator('a.organization__row-name').first().click();
  await page.waitForURL(/\/h\/[^/]+\/person\//);
  await waitForLoaded(page);

  // Off a lens the field is still there (ADR-202 § 12): the scope changes
  // from its search, «show only» on the space's row.
  await page.locator('.field__open').click();
  const search = searchDialog(page);
  await search.getByRole('textbox').fill('playwright');
  await search.getByRole('button', { name: /^Show only .*playwright/i }).first().click();
  await page.waitForURL(/\/h\/conversations/, { timeout: 10000 });
  await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Conversations', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

// 2026-10-20 (prod 4ffc6b6e): with a saved scope, a FULL load of a lens with no
// ?scope= in the address (new tab, reload, the installed app) drew nothing.
// The shell wrote the saved scope into the URL from its first effect run,
// inside SvelteKit's first mount, before the router had its root: replaceState
// threw «reading '$set'» and the app stayed blank. Every lens, both kinds of pin.
for (const [lens, token] of [
  ['today', FIXTURE_SPACE_TOKEN],
  ['conversations', FIXTURE_PROJECT_TOKEN],
  ['planner', FIXTURE_SPACE_TOKEN],
  ['books', FIXTURE_PROJECT_TOKEN],
] as const) {
  test(`a saved scope survives a full load of /h/${lens}: it paints, and the URL takes the scope`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((pin) => {
      // Only the first load: the next one must read what the app saved.
      if (sessionStorage.getItem('e2e-pins-seeded')) return;
      localStorage.setItem('hour_pins', JSON.stringify([pin]));
      sessionStorage.setItem('e2e-pins-seeded', '1');
    }, token);

    await page.goto(`/h/${lens}`);
    await waitForLoaded(page);
    await expect(scopedPill(page), 'the scope pill names the saved scope').toBeVisible();
    await expect(page).toHaveURL(/[?&]scope=/);

    // Again with a bare address, as a new tab or the installed app opens it.
    await page.goto(`/h/${lens}`);
    await waitForLoaded(page);
    await expect(scopedPill(page)).toBeVisible();
    await expect(page).toHaveURL(/[?&]scope=/);
    expect(errors, 'no page error on a full load with a saved scope').toEqual([]);
  });
}

// S10 (ADR-281): the selector opens a menu at every width (All, the shows,
// Personal, «Show only…»); Esc closes it and the focus comes back; All clears
// the scope and the URL.
for (const width of [1440, 390] as const) {
  test.describe(() => {
    // The phone is a touch screen: the 44 px floor is the coarse pointer's (tokens.css).
    const phone = width < 400;
    test.use({ viewport: { width, height: phone ? 844 : 900 }, hasTouch: phone, isMobile: phone });

    test(`the selector opens its menu and gives the focus back (${width})`, async ({ page }) => {
      await page.goto(`/h/planner?scope=${FIXTURE_SPACE_TOKEN},${FIXTURE_PROJECT_TOKEN}`);
      await waitForLoaded(page);

      const pick = picker(page);
      await expect(scopedPill(page)).toBeVisible();
      await expect(pick).toHaveAttribute('aria-expanded', 'false');
      // In the frame (the bar; on a phone the thumb's island), never in the lens's title row.
      await expect(page.locator(phone ? '.shell__isle .pick' : '.shell__top .pick')).toHaveCount(1);
      await expect(page.locator('.lenshead__titlerow .pick')).toHaveCount(0);
      // A finger's reach on a phone: the drawn chip is 32 px, the reach the
      // island's row (ADR-287, `.hit`; the guard measures it).
      if (phone) await expect(pick).toHaveClass(/\bhit\b/);

      await pick.click();
      await expect(pick).toHaveAttribute('aria-expanded', 'true');
      // On a phone the account lives in this menu too (ADR-305 § 3), and its
      // «All settings» also starts with «All»: the row is named exactly.
      await expect(page.getByRole('menuitem', { name: 'All', exact: true })).toBeVisible();
      if (phone) await expect(page.getByRole('menuitem', { name: 'All settings' })).toBeVisible();
      await expect(page.getByRole('menuitem', { name: /^Show only/ })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(pick).toHaveAttribute('aria-expanded', 'false');
      await expect(pick).toBeFocused();

      await clearScope(page);
      await expect(everythingPill(page)).toBeVisible();
      await expect(page).not.toHaveURL(/scope=/);
    });
  });
}

// ADR-220: the home lives at /h/today; the address it had sends you there, query kept.
test('/h/desk redirects to /h/today and keeps the scope', async ({ page }) => {
  await page.goto('/h/desk?scope=s:playwright');
  await page.waitForURL(/\/h\/today\?scope=s:playwright/, { timeout: 10000 });
});
