import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * The session arrives from the shared storageState (tests/auth.setup.ts), so
 * there is no sign-in here — but the tests below drive the API from inside
 * the page with relative URLs, and about:blank has no origin to resolve them
 * against. Land on a real page first.
 */
async function openApp(page: Page) {
  // ADR-067: the Planner lens is space-less (scope rides in pins/?scope=).
  await page.goto('/app/planner');
}

/**
 * E2E — performance write path (ADR-043): create a gig from the Planner,
 * then edit status + schedule on the detail page.
 *
 * Everything happens in the test user's own `playwright` workspace
 * (project zzz-e2e-collab, created by collab.spec's fixture bootstrap) —
 * invisible to every other workspace. Created gigs use a unique date per
 * run, so slugs never collide.
 *
 * Self-cleaning (ADR-052): the final test deletes the run's gigs — one
 * through the UI confirm dialog (exercising the delete path), the rest
 * via the API. No more e2e-venue-* accumulation, no manual MCP purge.
 */

/** Unique day per run inside 2032 — keeps fixture slugs collision-free. */
function runDay(): string {
  const dayOfYear = Math.floor((Date.now() / 86_400_000) % 365) + 1;
  const d = new Date(Date.UTC(2032, 0, 1));
  d.setUTCDate(dayOfYear);
  const iso = d.toISOString().slice(0, 10);
  return iso;
}

test.describe('performance write path', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');
  // Serial: the delete test consumes the gig the create test makes, and
  // the sweep must not race the create/ordering tests (fullyParallel is
  // on globally). Same idiom as collab.spec.ts.
  test.describe.configure({ mode: 'serial' });

  test('create from Planner → detail → status + schedule edits persist', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const day = runDay();
    const venue = `E2E Venue ${Date.now()}`;

    await page.goto('/app/planner?view=month'); // ADR-067: lens is space-less; month, the grid
    await waitForLoaded(page);
    await expect(page.locator('.cal__grid')).toBeVisible();

    // Create from the header button: the quick add (ADR-139 p3 A). The big
    // line is a performance's venue; each chip opens its block of the
    // skeleton. The toolbar's writer is `＋ date`, located by its class
    // because the label is one glyph and a translated word.
    await page.locator('button.cal__add').click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('What', { exact: true }), 'the caret starts in the title').toBeFocused();
    await dialog.getByLabel('What', { exact: true }).fill(venue);
    await dialog.locator('[data-chip="type"]').click();
    await dialog.getByRole('radio', { name: 'Performance', exact: true }).check();
    await dialog.locator('[data-chip="owner"]').click();
    await dialog.getByLabel('Show', { exact: true }).selectOption({ label: 'ZZZ e2e collab' });
    await dialog.locator('[data-chip="when"]').click();
    await dialog.getByLabel('Day', { exact: true }).fill(day);
    await dialog.locator('[data-chip="where"]').click();
    await dialog.getByLabel('City', { exact: true }).fill('Testville');
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();

    // Adding stays on the Planner (it used to jump to the page); the notice
    // offers the way there.
    await expect(dialog).toBeHidden({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/app\/planner/);
    await page.locator('.toast').getByRole('button', { name: 'Open', exact: true }).click();
    await page.waitForURL(/\/app\/playwright\/performance\/e2e-venue-/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(venue);

    // Status: proposed → confirmed via the status menu.
    await page.getByRole('button', { name: 'Change status' }).click();
    await page.getByRole('menuitem', { name: 'confirmed', exact: true }).click();
    await expect(page.getByRole('button', { name: /change status/i })).toContainText('confirmed', {
      timeout: 10_000,
    });

    // Schedule: load in + start through the running order on the page
    // (ADR-090 P3: the details dialog no longer carries the five slots;
    // there is one way to write an hour). The words are recognised in any
    // of the app's languages, so the spec does not depend on the locale.
    const order = page.locator('.hours');
    const add = order.locator('.hours__row--add');
    // The last stop of the line opens its form (and closes it once written).
    await add.getByTestId('ro-add-open').click();
    await add.getByLabel(/hour|hora/i).fill('11');
    await add.getByLabel(/moment/i).fill('load-in');
    await add.locator('button[type=submit]').click();
    await expect(order.locator('.hours__line')).toHaveCount(1, { timeout: 10_000 });
    await add.getByTestId('ro-add-open').click();
    await add.getByLabel(/hour|hora/i).fill('19h30');
    await add.getByLabel(/moment/i).fill('show');
    await add.locator('button[type=submit]').click();
    await expect(order.locator('.hours__line')).toHaveCount(2, { timeout: 10_000 });
    await expect(order).toContainText('19h30');
    // ADR-308: where we eat is one more moment, a meal with its place (here
    // a loose address; the field shows up once the word is a meal).
    await add.getByTestId('ro-add-open').click();
    await add.getByLabel(/hour|hora/i).fill('22h');
    await add.getByLabel(/moment/i).fill('dinner');
    await add.getByTestId('ro-add-place').fill('Zzz Plaça Major 1');
    await add.locator('button[type=submit]').click();
    await expect(order.locator('.hours__line')).toHaveCount(3, { timeout: 10_000 });
    await expect(order).toContainText('Zzz Plaça Major 1');
    // SINCE THE OFFLINE ORDER (P4, review of 28-11) a line is drawn before the
    // doc has synced: it waits on this device («saved when you're back») and
    // is written when the doc arrives. The reload below and the walk to the
    // Planner used to leave before it did, and the rows never came (red on
    // 29-11). So the round trip starts once nothing is waiting.
    await expect(page.getByTestId('ro-queued')).toHaveCount(0, { timeout: 20_000 });

    // Reload — everything survived the round-trip.
    await page.reload();
    await waitForLoaded(page);
    await expect(page.getByRole('button', { name: /change status/i })).toContainText('confirmed');
    await expect(page.locator('.hours')).toContainText('11h', { timeout: 10_000 });

    // The gig shows up on its calendar day.
    await page.goto('/app/planner?view=month'); // ADR-067: lens is space-less; month, the grid
    // Navigate to the right month (2032 — click next until the chip shows,
    // bounded). Cheaper: assert via API that the row exists with the data.
    const raw = await page.evaluate(
      async ({ d }) => {
        const res = await fetch(`/api/performances?status=any&from=${d}&to=${d}`);
        const data = (await res.json()) as {
          items: Array<{ venue_name: string | null; status: string; load_in_at: string | null }>;
        };
        return data.items;
      },
      { d: day },
    );
    const created = raw.find((i) => i.venue_name === venue);
    expect(created).toBeTruthy();
    expect(created!.status).toBe('confirmed');
    // ADR-090 P2: the order lives in the collab doc and the DO writes the
    // rows after its save debounce; by now it has, or does shortly.
    await expect
      .poll(
        () =>
          page.evaluate(
            async ({ d, v }) => {
              const res = await fetch(`/api/performances?status=any&from=${d}&to=${d}`);
              const data = (await res.json()) as {
                items: Array<{ venue_name: string | null; load_in_at: string | null }>;
              };
              return data.items.find((i) => i.venue_name === v)?.load_in_at ?? null;
            },
            { d: day, v: venue },
          ),
        { timeout: 30_000 },
      )
      .toBeTruthy();
  });

  test('a PATCH that names a timeslot is refused: the running order is the doc’s', async ({
    page,
  }) => {
    await openApp(page);
    const day = runDay();
    // ADR-090 P2 (Marco, 2026-10-10): the running order is written only
    // through its collab doc. The PATCH refuses the five fields outright
    // (400 `schedule_is_live`) instead of dropping them in silence.
    const result = await page.evaluate(
      async ({ d }) => {
        // Find the run's created performance (previous test) or any fixture gig.
        const list = await fetch(`/api/performances?status=any&from=${d}&to=${d}`);
        const items = ((await list.json()) as { items: Array<{ id: string }> }).items;
        if (items.length === 0) return { skipped: true, status: 0 };
        const res = await fetch(`/api/performances/${items[0].id}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            load_in_at: `${d}T20:00:00.000Z`,
            soundcheck_at: `${d}T10:00:00.000Z`,
          }),
        });
        return { skipped: false, status: res.status, body: await res.json() };
      },
      { d: day },
    );
    if (result.skipped) test.skip(true, 'no fixture gig for this run');
    expect(result.status).toBe(400);
    expect((result.body as { error?: string }).error).toBe('schedule_is_live');
  });

  test('delete performance: UI confirm removes the gig, API sweeps the rest (ADR-052)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openApp(page);
    const day = runDay();

    // CRITICAL: scope every list to the `playwright` fixture workspace AND
    // the fixture venue prefix. The test user was admin of `muk-cia` (real
    // production data) until § 31, and any real space it can reach — an unscoped date query would return, and the
    // sweep would hard-delete, any real gig that happens to share the run
    // day. Never let this test see a row it didn't create.
    const fixture = await page.evaluate(
      async ({ d }) => {
        const ws = await fetch('/api/workspaces');
        const workspaces = ((await ws.json()) as { items: Array<{ id: string; slug: string }> })
          .items;
        const wsId = workspaces.find((w) => w.slug === 'playwright')?.id ?? '';
        if (!wsId) return { wsId: '', items: [] as Array<{ id: string; slug: string | null; venue_name: string | null }> };
        const res = await fetch(
          `/api/performances?status=any&from=${d}&to=${d}&workspace_ids=${wsId}`,
        );
        const data = (await res.json()) as {
          items: Array<{ id: string; slug: string | null; venue_name: string | null }>;
        };
        // Only rows this suite created (E2E Venue prefix, ADR-043 create test).
        const mine = data.items.filter((i) => i.venue_name?.startsWith('E2E Venue'));
        return { wsId, items: mine };
      },
      { d: day },
    );
    if (!fixture.wsId) test.skip(true, 'playwright workspace not resolved');
    if (fixture.items.length === 0) test.skip(true, 'no fixture gig for this run');

    // Delete the first one through the UI: the foot's verb → confirm
    // dialog → lands on the planner.
    const first = fixture.items[0];
    await page.goto(`/app/playwright/performance/${first.slug ?? first.id}`);
    await waitForLoaded(page);
    // ADR-213: no «Edit details»; «Delete performance…» sits at the foot.
    await page.getByTestId('perf-foot').getByRole('button', { name: 'Delete performance…' }).click();
    const confirm = page
      .locator('dialog[open]')
      .filter({ hasText: 'There is no undo from the app.' });
    await confirm.getByRole('button', { name: 'Delete', exact: true }).click();
    // ADR-067: delete returns to the space-less Planner lens.
    await page.waitForURL(/\/app\/planner/, { timeout: 15_000 });

    // Sweep the remainder — still workspace + prefix scoped, never touching
    // any workspace but `playwright`.
    const sweep = await page.evaluate(
      async ({ d, wsId }) => {
        const listMine = async () => {
          const res = await fetch(
            `/api/performances?status=any&from=${d}&to=${d}&workspace_ids=${wsId}`,
          );
          const data = (await res.json()) as {
            items: Array<{ id: string; venue_name: string | null }>;
          };
          return data.items.filter((i) => i.venue_name?.startsWith('E2E Venue'));
        };
        const statuses: number[] = [];
        for (const item of await listMine()) {
          const del = await fetch(`/api/performances/${item.id}`, {
            method: 'DELETE',
          });
          statuses.push(del.status);
        }
        return { statuses, remaining: (await listMine()).length };
      },
      { d: day, wsId: fixture.wsId },
    );
    expect(sweep.statuses.every((s) => s === 204)).toBe(true);
    expect(sweep.remaining).toBe(0);
  });
});

test.describe('the quick add marks what it made (ADR-139 p7)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  test('the new card is drawn fresh and in view on the month; «Undo» takes it away', async ({ page }) => {
    test.setTimeout(60_000);
    const title = `E2E fresh ${Date.now()}`;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    await page.goto('/app/planner?view=month');
    await waitForLoaded(page);
    await page.locator('button.cal__add').click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByLabel('What', { exact: true }).fill(title);
    await dialog.locator('[data-chip="type"]').click();
    await dialog.getByRole('radio', { name: 'Rehearsal', exact: true }).check();
    await dialog.locator('[data-chip="owner"]').click();
    await dialog.getByLabel('Show', { exact: true }).selectOption({ label: 'ZZZ e2e collab' });
    await dialog.locator('[data-chip="when"]').click();
    await dialog.getByLabel('Day', { exact: true }).fill(today);
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(dialog).toBeHidden({ timeout: 10_000 });

    // Today is on the month: the card arrives with the mark, on screen.
    const fresh = page.locator('.slip[data-fresh]', { hasText: title }).first();
    await expect(fresh).toBeVisible({ timeout: 10_000 });
    await expect(fresh).toBeInViewport();

    // The spec owns its row: the notice's «Undo» deletes it (the notice lasts 6 s).
    await page.locator('.toast').getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.locator('.slip', { hasText: title })).toHaveCount(0, { timeout: 10_000 });
  });
});
