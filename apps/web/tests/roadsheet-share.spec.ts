import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * E2E — public road sheet links (ADR-047, D6): create a link from the
 * pass's «Compartir» dialog (ADR-222), open it logged-OUT in a fresh context,
 * verify the role-filtered document renders, revoke, verify the link dies.
 * The same dialog holds the role preview («Ver como», ADR-230); the old operator
 * page redirects to the pass with `?share=1`.
 * Self-cleaning: the share ends revoked (revocation is an assertion).
 */

test.describe('public road sheet link', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  test('create → anonymous open → revoke → dead', async ({ page, browser }) => {
    test.setTimeout(90_000);

    await page.goto('/app/playwright/performance/zzz-e2e-1');
    await waitForLoaded(page);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // Pre-clean via API: revoke strays from previously failed runs so the
    // count assertions below are deterministic.
    await page.evaluate(async () => {
      const base = '/api/performances/zzz-e2e-1/roadsheet/shares';
      const res = await fetch(`${base}?ws=playwright`);
      const { items } = (await res.json()) as { items: Array<{ id: string }> };
      for (const s of items) {
        await fetch(`${base}/${s.id}?ws=playwright`, { method: 'DELETE' });
      }
    });
    await page.reload();
    await waitForLoaded(page);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // «Compartir» opens the dialog with one row per role.
    await page.getByTestId('pass-share').click();
    const dialog = page.locator('dialog[open]');
    for (const r of ['venue', 'performer', 'tech_manager']) {
      await expect(dialog.getByTestId(`roadsheet-role-${r}`)).toBeVisible();
    }

    // «Ver como»: picking a role shows its preview in place of the links, and
    // «‹ Enlaces» comes back. The page never leaves the pass.
    await dialog.getByTestId('pass-share-role-venue').click();
    const preview = dialog.getByTestId('pass-share-preview');
    await expect(preview).toBeVisible();
    await expect(preview.getByTestId('pass-share-role-venue').getByRole('radio')).toBeChecked();
    await expect(dialog.getByTestId('roadsheet-role-venue')).toHaveCount(0);
    await expect(page).toHaveURL(/\/performance\/zzz-e2e-1(\?|$)/);
    await dialog.getByTestId('pass-share-links').click();
    await expect(dialog.getByTestId('pass-share-preview')).toHaveCount(0);
    await expect(dialog.getByTestId('roadsheet-role-venue')).toBeVisible();

    // Create a venue-role link; capture the token from the API response.
    const venueRow = dialog.getByTestId('roadsheet-role-venue');
    // ADR-226: the venue's row says whom the venue will call (the company by default).
    await expect(venueRow.getByTestId('roadsheet-venue-calls')).toBeVisible();
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/roadsheet/shares') && r.request().method() === 'POST',
      ),
      venueRow.getByRole('button', { name: 'Create link' }).click(),
    ]);
    expect(response.status()).toBe(201);
    const { share } = (await response.json()) as {
      share: { id: string; token: string; role: string };
    };
    expect(share.token).toMatch(/^[0-9a-f]{64}$/);
    await expect(venueRow.getByRole('button', { name: 'Copy link' })).toBeVisible({ timeout: 15_000 });

    // Open the public URL with NO session — the whole point of a public
    // link. storageState must be emptied explicitly: browser.newContext()
    // inherits the project's `use`, which now carries the suite's shared
    // session (tests/auth.setup.ts), and an authenticated "anonymous" open
    // would pass while proving nothing.
    const anonContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const anonPage = await anonContext.newPage();
    await anonPage.goto(`/public/roadsheet/${share.token}`);
    await expect(anonPage.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
    // Venue role: schedule yes, no notes section ever (public roles never
    // see free-text notes by matrix).
    await expect(anonPage.locator('[aria-label="Notes"]')).toHaveCount(0);

    // Revoke from the same dialog.
    await venueRow.getByRole('button', { name: 'Revoke' }).first().click();
    // A link someone else holds asks first (tarea 134): the confirm is the
    // topmost open dialog.
    await page.locator('dialog[open]').last().getByRole('button', { name: 'Revoke', exact: true }).click();
    await expect(venueRow.getByRole('button', { name: 'Create link' })).toBeVisible({
      timeout: 10_000,
    });

    // The link is dead on the next request.
    await anonPage.reload();
    await expect(anonPage.getByText('This link is no longer active')).toBeVisible({
      timeout: 15_000,
    });

    await anonContext.close();
  });

  test('the old road sheet page lands on the pass with «Compartir» open', async ({ page }) => {
    await page.goto('/app/playwright/performance/zzz-e2e-1/roadsheet');
    await waitForLoaded(page);
    await expect(page).toHaveURL(/\/app\/playwright\/performance\/zzz-e2e-1\?share=1/);
    await expect(page.locator('dialog[open]').getByTestId('roadsheet-role-venue')).toBeVisible({
      timeout: 15_000,
    });
  });
});
