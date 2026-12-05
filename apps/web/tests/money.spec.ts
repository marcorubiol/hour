import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;
const LIMITED_EMAIL = process.env.PW_LIMITED_EMAIL;
const LIMITED_PASSWORD = process.env.PW_LIMITED_PASSWORD;

/**
 * E2E: Cuentas (`/app/books`) as a dashboard (ADR-117, ADR-119).
 *
 * THE SPEC OWNS ITS ROWS. It works in the `playwright` space, project
 * `zzz-e2e-collab`, on two deals it finds by name or creates once and then
 * reuses on every run (there is no way to delete a bolo, so a fresh one per
 * run would pile up):
 *   - «ZZZ e2e radar»: confirmed, fee 1000, and for the length of the test one
 *     function in the past that the test itself creates and deletes. With it,
 *     the deal is «por facturar» and must surface in «Pide atención» with ONE
 *     action, and the «Por facturar» filter must list it.
 *   - «ZZZ e2e fee»: the fee write path round-trips (set, persists across a
 *     reload, clear). It ends with no fee, as it began.
 * The limited fixture user does not read money: the lens is not in the
 * switcher and the page says so instead of «no deals». It only reads; it
 * never changes that user's access (the RLS suite does, see `_context.md`).
 */

const PROJECT_SLUG = 'zzz-e2e-collab';
const RADAR = 'ZZZ e2e radar';
const FEE = 'ZZZ e2e fee';

type Bolo = { id: string; venue_name: string | null; status: string; fee_amount: number | null };

/** Find the spec's deal by name, or create it; leave it confirmed with `fee`. */
async function ownBolo(page: Page, venue: string, fee: number | null): Promise<{ projectId: string; boloId: string }> {
  return page.evaluate(
    async ({ slug, venue, fee }) => {
      const projects = (await (await fetch('/api/projects?status=active')).json()) as {
        items: { id: string; slug: string }[];
      };
      const projectId = projects.items.find((p) => p.slug === slug)?.id;
      if (!projectId) throw new Error(`no project ${slug}`);
      const list = (await (await fetch(`/api/money/bolos?project_ids=${projectId}&limit=500`)).json()) as {
        items: Bolo[];
      };
      let bolo = list.items.find((b) => b.venue_name === venue);
      if (!bolo) {
        const res = await fetch('/api/money/bolos', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ project_id: projectId, venue_name: venue, fee_amount: fee, fee_currency: 'EUR' }),
        });
        if (!res.ok) throw new Error(`create bolo ${res.status}`);
        bolo = ((await res.json()) as { bolo: Bolo }).bolo;
      }
      const patch = await fetch(`/api/money/bolos/${bolo.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'confirmed', fee_amount: fee, fee_currency: 'EUR' }),
      });
      if (!patch.ok) throw new Error(`patch bolo ${patch.status}`);
      return { projectId, boloId: bolo.id };
    },
    { slug: PROJECT_SLUG, venue, fee },
  );
}

/** The spec's project id. */
async function projectIdOf(page: Page): Promise<string> {
  return page.evaluate(async (slug) => {
    const projects = (await (await fetch('/api/projects?status=active')).json()) as { items: { id: string; slug: string }[] };
    const id = projects.items.find((p) => p.slug === slug)?.id;
    if (!id) throw new Error(`no project ${slug}`);
    return id;
  }, PROJECT_SLUG);
}

test.describe('Cuentas', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  test('a function done without invoice asks to be invoiced; the filter is the figure', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/app/books');
    await waitForLoaded(page);
    const { projectId, boloId } = await ownBolo(page, RADAR, 1000);

    // A function in the past, hung from the deal: now it is «por facturar».
    const perfId = await page.evaluate(
      async ({ projectId, boloId, venue }) => {
        const res = await fetch('/api/performances', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            project_id: projectId,
            performed_at: '2025-01-10',
            venue_name: venue,
            status: 'done',
            bolo_id: boloId,
          }),
        });
        if (!res.ok) throw new Error(`create performance ${res.status}`);
        return ((await res.json()) as { performance: { id: string } }).performance.id;
      },
      { projectId, boloId, venue: RADAR },
    );

    try {
      await page.reload();
      await waitForLoaded(page);

      // The four questions are there (K1), and «To invoice» names the deal
      // with the one action that fits it.
      await expect(page.locator('.card[data-card="owed"]')).toBeVisible();
      await expect(page.locator('.card[data-card="result"]')).toBeVisible();
      const card = page.locator('.card[data-card="to_invoice"]');
      const row = card.locator('.card__row', { hasText: RADAR });
      await expect(row).toHaveAttribute('data-why', 'done');
      await expect(row.getByRole('button', { name: 'Make invoice' })).toBeVisible();

      // The «to invoice» filter of the book lists exactly that.
      await page.locator('.ledger__filters button', { hasText: 'To invoice' }).click();
      const chip = page.locator('.ledger__filters button', { hasText: 'To invoice' });
      await expect(chip).toHaveAttribute('aria-pressed', 'true');
      const ledgerRow = page.locator(`#bolo-${boloId}`);
      await expect(ledgerRow).toBeVisible();

      // The row opens the bolo's one sheet, its vistazo (K7), and says so in the URL.
      await ledgerRow.getByRole('button', { name: RADAR }).click();
      await expect(page.getByTestId('bolo-record')).toBeVisible({ timeout: 15_000 });
      await expect(page).toHaveURL(new RegExp(`peek=bolo%2F${projectId}%2F${boloId}`));
    } finally {
      await page.evaluate(async (id) => {
        await fetch(`/api/performances/${id}`, { method: 'DELETE' });
      }, perfId);
    }
  });

  test('the company tax details missing: ONE notice for every space, and «Not now» sets it aside', async ({ page }) => {
    test.setTimeout(90_000);
    // Writes nothing real: every space reads as without tax details, and what
    // the person has seen is answered and recorded here, not in the base.
    await page.route('**/api/workspaces/*/fiscal', (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ json: { fiscal: null, source: null, can_edit: true, can_edit_clients: true, hidden: false } })
        : route.continue(),
    );
    const marked: string[] = [];
    await page.route('**/api/me/help', async (route) => {
      const req = route.request();
      if (req.method() === 'POST') marked.push((req.postDataJSON() as { key: string }).key);
      await route.fulfill({ json: { seen: {} } });
    });
    await page.goto('/app/books');
    await waitForLoaded(page);
    await ownBolo(page, RADAR, 1000);
    await page.reload();
    await waitForLoaded(page);

    const notice = page.getByTestId('books-fiscal-notice');
    await expect(notice).toHaveCount(1, { timeout: 15_000 });
    await expect(notice.getByRole('button', { name: 'Complete now' })).toBeVisible();
    await notice.getByRole('button', { name: 'Not now' }).click();
    await expect(notice).toHaveCount(0);
    expect(marked.length).toBeGreaterThan(0);
    for (const key of marked) expect(key).toMatch(/^event:fiscal_[0-9a-f]{32}$/);
  });

  test('the bolo is its history: what happened above the line of today, what is coming below', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/app/books');
    await waitForLoaded(page);
    const { projectId, boloId } = await ownBolo(page, RADAR, 1000);

    // A function in the past and one ahead, both hung from the deal.
    const perfIds = await page.evaluate(
      async ({ projectId, boloId, venue }) => {
        const ahead = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
        const ids: string[] = [];
        for (const [day, status] of [['2025-01-10', 'done'], [ahead, 'confirmed']] as const) {
          const res = await fetch('/api/performances', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ project_id: projectId, performed_at: day, venue_name: venue, status, bolo_id: boloId }),
          });
          if (!res.ok) throw new Error(`create performance ${res.status}`);
          ids.push(((await res.json()) as { performance: { id: string } }).performance.id);
        }
        return ids;
      },
      { projectId, boloId, venue: RADAR },
    );

    try {
      await page.goto(`/app/today?peek=bolo/${projectId}/${boloId}`);
      await waitForLoaded(page);
      const history = page.getByTestId('bolo-history');
      await expect(history).toBeVisible({ timeout: 15_000 });
      const today = history.getByTestId('bolo-today');
      await expect(today).toContainText('today');

      // The order is the story: the past function, then today, then the
      // contract still to send and the function ahead.
      const kinds = await history
        .locator('li')
        .evaluateAll((lis) => lis.map((li) => li.getAttribute('data-event') ?? (li.getAttribute('data-testid') === 'bolo-today' ? 'today' : '')));
      const at = (k: string) => kinds.indexOf(k);
      expect(at('function')).toBeGreaterThanOrEqual(0);
      expect(at('function')).toBeLessThan(at('today'));
      expect(kinds.lastIndexOf('function')).toBeGreaterThan(at('today'));
      expect(at('contract_unsent')).toBeGreaterThan(at('today'));

      // No bubbles, no «send»: recording a payment says it stays in Zerø Tour,
      // and goes to Cuentas with its dialog open.
      const write = page.getByTestId('bolo-record-payment');
      await expect(page.getByTestId('bolo-record-payment-note')).toContainText('nobody is told');
      await write.getByRole('link', { name: 'Paid' }).click();
      await expect(page).toHaveURL(/\/app\/books/);
      await expect(page.locator('dialog[open]').getByLabel('Amount')).toBeVisible({ timeout: 15_000 });
      await expect(page).not.toHaveURL(/act=/);
      await page.locator('dialog[open]').getByRole('button', { name: 'Cancel' }).click();
    } finally {
      await page.evaluate(async (ids) => {
        for (const id of ids) await fetch(`/api/performances/${id}`, { method: 'DELETE' });
      }, perfIds);
    }
  });

  test('other income (K4): logged against the show, counted in «What is left», undone', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/app/books');
    await waitForLoaded(page);
    // Pinned to the spec's project: the dialog hangs the income there by default.
    await page.goto(`/app/books?scope=p:${await projectIdOf(page)}`);
    await waitForLoaded(page);
    const card = page.locator('.card[data-card="result"]');
    await expect(card).toBeVisible();
    const before = await card.locator('.card__num').innerText();

    await card.getByRole('button', { name: '+ income' }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByLabel('Amount (EUR)').fill('1234');
    await dialog.getByLabel('From').fill('ZZZ e2e grant');
    await dialog.getByRole('button', { name: 'Log' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(card.locator('.card__num')).not.toHaveText(before);
    await page.locator('[role=tab]', { hasText: 'Other income' }).click();
    await expect(page.getByTestId('books-income')).toContainText('ZZZ e2e grant');

    // «Undo» deletes it: the figure is back and the row is gone.
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(card.locator('.card__num')).toHaveText(before);
    await expect(page.getByText('ZZZ e2e grant')).toHaveCount(0);
  });

  test('«Remove» an other income (review B6): it leaves at once, «Undo» brings it back, and it goes for good', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/app/books');
    await waitForLoaded(page);
    await page.goto(`/app/books?scope=p:${await projectIdOf(page)}`);
    await waitForLoaded(page);
    const card = page.locator('.card[data-card="result"]');
    await card.getByRole('button', { name: '+ income' }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByLabel('Amount (EUR)').fill('321');
    await dialog.getByLabel('From').fill('ZZZ e2e remove');
    await dialog.getByRole('button', { name: 'Log' }).click();
    await expect(dialog).toHaveCount(0);
    await page.locator('[role=tab]', { hasText: 'Other income' }).click();
    const row = page.getByTestId('books-income').locator('li', { hasText: 'ZZZ e2e remove' });
    await expect(row).toBeVisible();

    await row.getByRole('button', { name: 'Remove' }).click();
    await expect(row).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).last().click();
    await expect(row).toBeVisible();

    // Removed and the page left: the DELETE goes (flush on leave), it does not come back.
    await row.getByRole('button', { name: 'Remove' }).click();
    await page.reload();
    await waitForLoaded(page);
    await page.locator('[role=tab]', { hasText: 'Other income' }).click();
    await expect(page.getByText('ZZZ e2e remove')).toHaveCount(0);
  });

  test('«Paid» gives back what one person advanced (K5), and «Undo» owes it again', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/app/books');
    await waitForLoaded(page);
    const { boloId } = await ownBolo(page, RADAR, 1000);
    const projectId = await projectIdOf(page);
    // The spec's own person and advance: a large amount, so it is the card's first row.
    const expenseId = await page.evaluate(
      async ({ projectId, boloId }) => {
        const projects = (await (await fetch('/api/projects?status=active')).json()) as { items: { id: string; workspace_id: string }[] };
        const workspaceId = projects.items.find((p) => p.id === projectId)!.workspace_id;
        const pr = await fetch('/api/persons', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ workspace_id: workspaceId, full_name: 'ZZZ e2e advance', email: 'zzz-e2e-advance@zerotour.test' }),
        });
        if (!pr.ok) throw new Error(`create person ${pr.status}`);
        const personId = ((await pr.json()) as { person: { person_id: string } }).person.person_id;
        const ex = await fetch('/api/expenses', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ bolo_id: boloId, description: 'ZZZ e2e ticket', amount: 99999, paid_by_person_id: personId }),
        });
        if (!ex.ok) throw new Error(`create expense ${ex.status}`);
        return ((await ex.json()) as { expense: { id: string } }).expense.id;
      },
      { projectId, boloId },
    );
    try {
      await page.reload();
      await waitForLoaded(page);
      const card = page.locator('.card[data-card="debts"]');
      const row = card.locator('.card__row', { hasText: 'ZZZ e2e advance' });
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: 'Paid' }).click();
      await expect(row).toHaveCount(0);
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect(card.locator('.card__row', { hasText: 'ZZZ e2e advance' })).toBeVisible();
    } finally {
      await page.evaluate(async (id) => {
        await fetch(`/api/expenses/${id}`, { method: 'DELETE' });
      }, expenseId);
    }
  });

  test('a «Falta» verb from the bolo vistazo lands with its dialog open (`act=`)', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/app/books');
    await waitForLoaded(page);
    // Confirmed with no fee: «Pide atención» says «no fee», and its verb is the fee dialog.
    const { boloId } = await ownBolo(page, FEE, null);

    await page.goto(`/app/books?act=no_fee#bolo-${boloId}`);
    await waitForLoaded(page);
    const dialog = page.locator('dialog[open]');
    await expect(dialog.getByLabel('Amount')).toBeVisible();
    // Once: the parameter leaves the URL, so a reload does not reopen it.
    await expect(page).not.toHaveURL(/act=/);
    await expect(page).toHaveURL(new RegExp(`#bolo-${boloId}$`));
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  });

  test('fee set → persists across a reload → clear', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/app/books');
    await waitForLoaded(page);
    const { boloId } = await ownBolo(page, FEE, null);
    await page.reload();
    await waitForLoaded(page);

    const fee = page.locator(`#bolo-${boloId} .book__fee`);
    await expect(fee).toHaveText('no fee');

    await fee.click();
    let dialog = page.locator('dialog[open]');
    await dialog.getByLabel('Amount').fill('1234.56');
    await dialog.getByRole('button', { name: 'Save' }).click();
    // Money says its currency (one format, ADR-288: «€1,234.56» in English).
    await expect(fee).toHaveText('€1,234.56', { timeout: 10_000 });

    await page.reload();
    await waitForLoaded(page);
    await expect(fee).toHaveText('€1,234.56', { timeout: 10_000 });

    await fee.click();
    dialog = page.locator('dialog[open]');
    await dialog.getByLabel('Amount').fill('');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(fee).toHaveText('no fee', { timeout: 10_000 });
  });
});

test.describe('Cuentas without read:money', () => {
  test.skip(!LIMITED_EMAIL || !LIMITED_PASSWORD, 'Set PW_LIMITED_EMAIL / PW_LIMITED_PASSWORD.');
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the lens is not offered, and the page says there is no access', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/login');
    await page.locator('input[type=email]').fill(LIMITED_EMAIL!);
    await page.locator('input[type=password]').fill(LIMITED_PASSWORD!);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL(/\/app\/today\/?$/, { timeout: 60_000 });

    await page.goto('/app/planner');
    await waitForLoaded(page);
    const tabs = page.locator('.lensswitch');
    await expect(tabs.getByRole('link', { name: 'Planner' })).toBeVisible();
    await expect(tabs.getByRole('link', { name: 'Books' })).toHaveCount(0);
    // ADR-124, ADR-134, ADR-137: without Converses in any project there is no Venues
    // view, but the lens stays for its Team view: no add, no import.
    await expect(tabs.getByRole('link', { name: 'Conversations' })).toBeVisible();
    await page.goto('/app/conversations');
    await waitForLoaded(page);
    // The list's chips (ADR-176): only Team, active; no All, and no «Filter» with nothing to filter.
    const chips = page.locator('.conversations__chips');
    await expect(chips.locator('[data-chip="equipo"]')).toHaveAttribute('aria-current', 'page');
    await expect(chips.locator('[data-chip="hablando"]')).toHaveCount(0);
    await expect(page.locator('.conversations__filter-open')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Add:/ })).toHaveCount(0);

    // The Desk follows the same flags: neither door is drawn (ADR-124, ADR-127 § 7).
    await page.goto('/app/today');
    await waitForLoaded(page);
    await expect(page.getByTestId('door-planner')).toBeVisible();
    await expect(page.getByTestId('door-conversations')).toHaveCount(0);
    await expect(page.getByTestId('door-books')).toHaveCount(0);

    await page.goto('/app/books');
    await waitForLoaded(page);
    await expect(page.getByTestId('money-no-access')).toBeVisible();
    await expect(page.locator('.fig')).toHaveCount(0);
  });
});
