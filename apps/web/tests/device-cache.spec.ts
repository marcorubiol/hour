import { test, expect, type Page } from '@playwright/test';

/**
 * THE QUERY CACHE KEPT ON THE DEVICE (ADR-144).
 *
 * An open paints the last-known data from IndexedDB without waiting for the
 * network, logout leaves nothing behind, and a second user on the same
 * browser never sees the first one's data.
 *
 * The cache is off under an automated browser (every other spec reloads to
 * prove what the server kept); this spec opts in with the same key the app
 * reads (`E2E_OPT_IN_KEY` in `$lib/offline/query-cache`). Its own logins, in
 * a context without the shared session: logging out revokes the session.
 */

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;
const LIMITED_EMAIL = process.env.PW_LIMITED_EMAIL;
const LIMITED_PASSWORD = process.env.PW_LIMITED_PASSWORD;

test.use({ storageState: { cookies: [], origins: [] } });

type Record = { sub: string; queries: number; workspaces: string[] } | null;

/** The device record, as the app keeps it (`zerotour-offline` › `query_cache`). */
function readRecord(page: Page): Promise<Record> {
  return page.evaluate(
    () =>
      new Promise<Record>((resolve) => {
        const open = indexedDB.open('zerotour-offline');
        open.onerror = () => resolve(null);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('query_cache')) {
            db.close();
            resolve(null);
            return;
          }
          const get = db.transaction('query_cache').objectStore('query_cache').get('query-client');
          get.onsuccess = () => {
            const r = get.result as
              | { user: { sub: string }; state: { queries: { queryKey: unknown[]; state: { data: unknown } }[] } }
              | undefined;
            db.close();
            if (!r) return resolve(null);
            const ws = r.state.queries.find((q) => q.queryKey[0] === 'workspaces')?.state.data as
              | { items: { slug: string }[] }
              | undefined;
            resolve({
              sub: r.user.sub,
              queries: r.state.queries.length,
              workspaces: (ws?.items ?? []).map((w) => w.slug).sort(),
            });
          };
          get.onerror = () => resolve(null);
        };
      }),
  );
}

/** The record once it stops growing: the app writes it at most once a second. */
async function settledRecord(page: Page): Promise<NonNullable<Record>> {
  let last = -1;
  await expect
    .poll(
      async () => {
        const n = (await readRecord(page))?.queries ?? 0;
        const settled = n > 2 && n === last;
        last = n;
        return settled;
      },
      { intervals: [1_200], timeout: 20_000 },
    )
    .toBe(true);
  return (await readRecord(page))!;
}

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL(/\/app\/today\/?$/);
}

async function loaded(page: Page, timeout?: number) {
  const main = page.getByRole('main');
  await expect(main.locator('[aria-busy]').first()).toBeAttached({ timeout });
  await expect(main.locator('[aria-busy="true"]')).toHaveCount(0, { timeout });
}

test.describe('device cache', () => {
  test.skip(
    !EMAIL || !PASSWORD || !LIMITED_EMAIL || !LIMITED_PASSWORD,
    'Set PW_TEST_* and PW_LIMITED_*.',
  );

  test('paints before the probe, is wiped on logout, never crosses users', async ({ context, page }) => {
    await context.addInitScript(() => {
      try {
        localStorage.setItem('zerotour.e2e.device-cache', 'on');
      } catch {
        /* no storage: the spec fails below, loudly */
      }
    });

    await login(page, EMAIL!, PASSWORD!);
    await loaded(page, 0);
    // Written with up to a second of delay: wait until it stops growing, or the reopen asks the network.
    const first = await settledRecord(page);

    // Reopen with the session probe held back: the Desk paints from the device.
    const reopened = await context.newPage();
    let probeAnswered = false;
    await reopened.route('**/api/auth/session', async (route) => {
      await new Promise((r) => setTimeout(r, 6_000));
      await route.continue();
      probeAnswered = true;
    });
    await reopened.goto('/app/today');
    await loaded(reopened, 5_000);
    expect(probeAnswered, 'the content painted before the session probe answered').toBe(false);
    await reopened.close();

    // Logout: the record, the memory and the cached user go.
    await page.getByRole('button', { name: /^Open account menu/ }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL(/\/login\/?$/);
    expect(await readRecord(page)).toBeNull();
    // Without a cache and without a session, /app goes to the login.
    await page.goto('/app/today');
    await page.waitForURL(/\/login\/?$/);

    // A second user on the same browser: only their own data is kept.
    await login(page, LIMITED_EMAIL!, LIMITED_PASSWORD!);
    await loaded(page, 0);
    await expect.poll(() => readRecord(page).then((r) => r?.sub ?? null)).not.toBeNull();
    const second = (await readRecord(page))!;
    expect(second.sub).not.toBe(first.sub);
    const own = (await (await page.request.get('/api/workspaces')).json()) as { items: { slug: string }[] };
    expect(second.workspaces).toEqual(own.items.map((w) => w.slug).sort());

    await page.getByRole('button', { name: /^Open account menu/ }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL(/\/login\/?$/);
    expect(await readRecord(page)).toBeNull();
  });
});
