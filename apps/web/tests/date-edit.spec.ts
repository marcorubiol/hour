import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * GREEN against production since 2026-07-30 (runtime `0f8e12f`), on its
 * first real run. It was written on 2026-07-25 and carried a "NEVER RUN"
 * banner until then: the credential that supposedly returned "Invalid
 * credentials" was fine all along — what was broken was the TARGET, since
 * `.env.local` points a local build at a local Supabase where the fixture
 * users do not exist. Run it against a deployed origin (`PW_BASE_URL`),
 * never against `vite preview`, which has no `platform.env` and therefore
 * no Supabase at all.
 *
 * The old banner's warning earned itself, so it is kept as history: the
 * first run went red, and it was the SPEC that was wrong, not the app —
 * see `runDay()`. `money.spec.ts` had the same story on 2026-07-24
 * (unrun, and asserting the opposite of the product rule). Read the
 * failure before touching the app.
 *
 * ── What it pins ──────────────────────────────────────────────────────
 * The write path that existed but was unreachable until task 15: PATCH
 * and DELETE /api/dates/:id were built, whitelisted and gated, and no
 * component ever called them. Rehearsals, press days, residencies, days
 * off and travel days could be created and never opened again.
 *
 * The load-bearing assertion is the SILENT one: saving a date without
 * touching its time must leave `starts_at` byte-identical. The dialog
 * shows venue-local wall time (ADR-078 §11) and converts back on save; if
 * the prefill ever reads the stored instant raw, every save shifts the
 * hour by the workspace's UTC offset — invisible in the dialog, wrong on
 * the grid, and it would have to be discovered in production.
 *
 * ── Safety ────────────────────────────────────────────────────────────
 * Everything happens in the `playwright` fixture workspace, scoped by URL
 * token, on rows carrying a unique title this run created. The test user
 * was admin of `muk-cia` (REAL production data) until § 31: an unscoped list here
 * would return real rehearsals, and the sweep would delete them. Never
 * widen these filters. Self-cleaning per ADR-052.
 */

/** The e2e fixture workspace token (same one scope-url.spec.ts uses). */
const FIXTURE_SPACE_TOKEN = 's:playwright';
/** zzz-e2e-collab — the fixture's one stable project. */
const FIXTURE_PROJECT_ID = '019f21d2-7482-77e6-9ad9-27d881cff305';

/**
 * TODAY — the only day BOTH projections show without navigation, which is
 * what a test opening the same dialog from two of them needs.
 *
 * The day has to be one the two views land on by themselves, and their
 * windows are not the same shape: the month draws the whole current month (so
 * any day of it works), while the agenda is a diary that OPENS ON TODAY and
 * runs forward — `agendaFromIso = todayIso`, with earlier days behind a
 * "load earlier".
 *
 * (Since ADR-095 §9 the planner DOES take `?ym=YYYY-MM`, so the month half of
 * this could now be navigated instead of waited for. The agenda half still
 * cannot — a continuous book has no month to name — so `today` remains the
 * only intersection and this spec keeps its rule.)
 * The intersection is today onwards, and only today is guaranteed to be
 * inside the current month too (today+2 falls into next month at a month
 * end, which the month view would then need a click to reach).
 *
 * This is what the first run of this file caught: the 15th of the current
 * month passed the month test and failed the agenda one for 15 days out of
 * every 30 — visible in one drawing, behind the fold in the other. The app
 * is right (a diary starts where you are); the day was wrong.
 */
// Today in the browser's zone (playwright.config `timezoneId`), not in UTC: from
// 00:00 to 02:00 in Madrid the two are different days, and the diary opens on
// Madrid's (seen 2026-10-14 at 00:34).
function runDay(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
}

type CreatedDate = { id: string; starts_at: string };

async function createFixtureDate(
  page: Page,
  title: string,
  day: string,
): Promise<{ status: number; date: CreatedDate | null }> {
  return page.evaluate(
    async ({ t, d, projectId }) => {
      const res = await fetch('/api/dates', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          project_id: projectId,
          kind: 'rehearsal',
          // 09:00Z — a real instant, so the wall-clock roundtrip has an
          // offset to get wrong. Midnight would hide the whole bug class.
          starts_at: `${d}T09:00:00.000Z`,
          ends_at: null,
          all_day: false,
          title: t,
          venue_name: null,
          city: 'Testville',
          status: 'tentative',
          line_id: null,
          performance_id: null,
        }),
      });
      const body = (await res.json()) as { date?: CreatedDate };
      return { status: res.status, date: body.date ?? null };
    },
    { t: title, d: day, projectId: FIXTURE_PROJECT_ID },
  );
}

/**
 * THE DATE OPENS IN ITS VISTAZO (ADR-139 p1): pressing a date shows it, and
 * the pencil on its date (ADR-233: the head has no «Edit» now) opens the
 * dialog this file is about. The dialog is the
 * `.dialog` one: the vistazo is a <dialog> of its own, open under it.
 */
async function editFromPeek(page: Page) {
  const peek = page.getByTestId('peek');
  await expect(peek).toBeVisible();
  await expect(peek.getByTestId('date-record')).toBeVisible();
  await peek.getByRole('button', { name: 'Change the date' }).first().click();
  const dialog = page.locator('dialog.dialog[open]');
  await expect(dialog).toBeVisible();
  return dialog;
}

/** One date row by id, straight from the feed — the truth after a write. */
async function readDate(page: Page, id: string, day: string) {
  return page.evaluate(
    async ({ rowId, d, projectId }) => {
      const res = await fetch(`/api/dates?project_ids=${projectId}&from=${d}&to=${d}&limit=200`);
      const data = (await res.json()) as {
        items: Array<{
          id: string;
          title: string | null;
          status: string;
          kind: string;
          city: string | null;
          starts_at: string;
        }>;
      };
      return data.items.find((i) => i.id === rowId) ?? null;
    },
    { rowId: id, d: day, projectId: FIXTURE_PROJECT_ID },
  );
}

test.describe('date edit path (task 15)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');
  // Serial: test 2 opens the row test 1 created, test 3 deletes it.
  test.describe.configure({ mode: 'serial' });

  const title = `E2E Date ${Date.now()}`;
  const day = runDay();
  let created: CreatedDate | null = null;

  // Serial mode skips the sweep below once an earlier test fails, and the date
  // stayed today in the fixture space, redrawing the Agenda of the specs that
  // follow (seen 03-12). This one runs whatever happened.
  test.afterAll(async ({ browser }) => {
    if (!created) return;
    const page = await browser.newPage();
    await page.goto('/app/today');
    await page.evaluate((id) => fetch(`/api/dates/${id}`, { method: 'DELETE' }), created.id);
    await page.close();
  });

  test('the month opens the day, its box the dialog; an untouched save never moves the hour', async ({ page }) => {
    test.setTimeout(90_000);

    // Land on a real page first so the relative fetch resolves an origin.
    await page.goto(`/app/planner?view=month&scope=${FIXTURE_SPACE_TOKEN}`);
    await waitForLoaded(page);
    await expect(page.locator('.cal__grid')).toBeVisible();

    const made = await createFixtureDate(page, title, day);
    expect(made.status, 'fixture date created').toBe(201);
    created = made.date;
    expect(created?.id).toBeTruthy();
    const storedAt = created!.starts_at;

    await page.reload();
    await waitForLoaded(page);
    await expect(page.locator('.cal__grid')).toBeVisible();

    // THE MONTH IN A STRIP (ADR-332 § 3): the lane draws, the day opens under
    // its week (ADR-253), and the date opens from its box in the open day.
    await page.goto(`/app/planner?view=month&d=${day}&scope=${FIXTURE_SPACE_TOKEN}`);
    await waitForLoaded(page);
    // The title is said under the row's phrase, inside the row, not inside its door (ADR-342).
    const chip = page
      .locator(`[data-testid="day-open"][data-day="${day}"]`)
      .getByTestId('day-open-row')
      .filter({ hasText: title })
      .locator('a');
    await expect(chip).toBeVisible({ timeout: 15_000 });
    await chip.click();

    const dialog = await editFromPeek(page);
    await expect(dialog).toContainText('Edit date');

    // Save with the time untouched — the roundtrip guard. Change only the
    // title and the status, both of which are timezone-innocent.
    const edited = `${title} edited`;
    await dialog.getByLabel('Title').fill(edited);
    await dialog.getByLabel('Status').selectOption('confirmed');
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(dialog).toBeHidden({ timeout: 10_000 });

    const after = await readDate(page, created!.id, day);
    expect(after, 'row still there after the patch').toBeTruthy();
    expect(after!.title).toBe(edited);
    expect(after!.status).toBe('confirmed');
    // THE assertion: the hour survived a save that never touched it.
    expect(after!.starts_at).toBe(storedAt);

    // And the month shows the edit after a fresh load, not just the API: the
    // day still open under its week says the new title (ADR-332 § 3).
    await page.goto(`/app/planner?view=month&d=${day}&scope=${FIXTURE_SPACE_TOKEN}`);
    await waitForLoaded(page);
    await expect(
      page.locator(`[data-testid="day-open"][data-day="${day}"]`).getByTestId('day-open-row').filter({ hasText: edited }).locator('a'),
    ).toBeVisible({ timeout: 15_000 });
  });

  test('the agenda opens the same dialog — a kind change clears what the old kind carried', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    if (!created) test.skip(true, 'no fixture date from the first test');

    // THE AGENDA OPENS THE DAY IN PLACE (ADR-332 § 4, ADR-249): the address
    // names the day, and the date opens from its box in the open day.
    //
    // AND IT IS LOOKED FOR INSIDE `main`, because the diary is no longer the
    // only place that draws this object: since ADR-096 the rail's pulse draws
    // a slip too, and this spec's fixture date IS what is next for as long as
    // it exists (strict mode died of two on 2026-08-27).
    await page.goto(`/app/planner?view=agenda&d=${day}&scope=${FIXTURE_SPACE_TOKEN}`);
    await waitForLoaded(page);
    const diary = page.locator('main');
    const open = diary.locator(`[data-testid="day-open"][data-day="${day}"]`);
    await expect(open).toBeVisible({ timeout: 15_000 });
    const row = open.getByTestId('day-open-row').filter({ hasText: title }).locator('a');
    await expect(row).toBeVisible();
    await row.click();

    const dialog = await editFromPeek(page);

    // rehearsal → travel day: the direction segment appears, and the
    // endpoint must accept a direction it previously would have rejected.
    await dialog.getByRole('radio', { name: 'Travel', exact: true }).check();
    await dialog.getByRole('radio', { name: 'Return', exact: true }).check();
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(dialog).toBeHidden({ timeout: 10_000 });

    const after = await readDate(page, created!.id, day);
    expect(after!.kind).toBe('travel_day');
    // Esc closes the vistazo and gives the diary back.
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('peek')).toBeHidden();

    // Back to a rehearsal — the endpoint clears travel_direction on the
    // way out instead of tripping the DB CHECK (a 400 here means the
    // kind-scoped field rode along when it shouldn't have).
    // `main` again, and for a sharper reason than above: this one carries
    // `.first()`, so a pulse slip would not have failed — it would have been
    // CLICKED, and the pulse's slip is a link to the day, not the dialog.
    // A trip was a leg between two days (ADR-211); since the review of 28-11
    // (#81, ADR-257: one TripLeg everywhere) the agenda draws it as a row like
    // any date, named by its ends («to Testville») with the title beneath, and
    // its words open it. Found by the title, which is this run's alone.
    await row.click();
    const back = await editFromPeek(page);
    await back.getByRole('radio', { name: 'Rehearsal', exact: true }).check();
    await back.getByRole('button', { name: 'Save changes' }).click();
    await expect(back).toBeHidden({ timeout: 10_000 });

    expect((await readDate(page, created!.id, day))!.kind).toBe('rehearsal');
  });

  test('delete asks first, and the sweep leaves nothing behind (ADR-052)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.goto(`/app/planner?view=month&d=${day}&scope=${FIXTURE_SPACE_TOKEN}`);
    await waitForLoaded(page);
    await expect(page.locator('.cal__grid')).toBeVisible();

    if (created) {
      const chip = page
        .locator(`[data-testid="day-open"][data-day="${day}"]`)
        .getByTestId('day-open-row')
        .filter({ hasText: title })
        .locator('a');
      await expect(chip).toBeVisible();
      await chip.click();

      const dialog = await editFromPeek(page);
      const del = dialog.getByRole('button', { name: 'Delete', exact: true });
      await del.click();
      // It cannot be undone, so it asks first (tarea 134): the row is still there.
      // By its name: the vistazo underneath is an open dialog with the same text.
      const confirm = page.getByRole('dialog', { name: 'Delete this date?' });
      await expect(confirm).toBeVisible();
      expect(await readDate(page, created.id, day)).toBeTruthy();

      await confirm.getByRole('button', { name: 'Delete', exact: true }).click();
      // By name too: while the confirmation closes, two dialogs are open at once.
      await expect(confirm).toBeHidden({ timeout: 10_000 });
      await expect(page.getByRole('dialog', { name: 'Edit date' })).toBeHidden({ timeout: 10_000 });
      expect(await readDate(page, created.id, day)).toBeNull();
      // What it was looking at is gone: the vistazo goes with it.
      await expect(page.getByTestId('peek')).toBeHidden({ timeout: 10_000 });
    }

    // Sweep any leftover from a run that died mid-flight. Scoped to the
    // fixture project AND this suite's title prefix — never a real row.
    const sweep = await page.evaluate(
      async ({ d, projectId }) => {
        const listMine = async () => {
          const res = await fetch(
            `/api/dates?project_ids=${projectId}&from=${d}&to=${d}&limit=200`,
          );
          const data = (await res.json()) as {
            items: Array<{ id: string; title: string | null }>;
          };
          return data.items.filter((i) => i.title?.startsWith('E2E Date '));
        };
        const statuses: number[] = [];
        for (const item of await listMine()) {
          const res = await fetch(`/api/dates/${item.id}`, { method: 'DELETE' });
          statuses.push(res.status);
        }
        return { statuses, remaining: (await listMine()).length };
      },
      { d: day, projectId: FIXTURE_PROJECT_ID },
    );
    expect(sweep.statuses.every((s) => s === 204)).toBe(true);
    expect(sweep.remaining).toBe(0);
  });
});
