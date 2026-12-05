import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * THE MARGIN — the private post-it, written from the Planner (ADR-093).
 *
 * The titular piece of ADR-093 had no E2E until 2026-08-27. The RLS suite
 * covered the table and `person.spec.ts` covered the note on a person's
 * dossier, so what nobody guarded was the thing the ADR is actually about:
 * writing a note ON A DAY from the diary, and the anchor it lands on.
 *
 * ── The law this pins (ADR-332 § 4 moved the writer into the open day) ──
 * The margin exists only with something open: the day opens in place, and
 * its foot (`DayFoot`) writes the note. It never asks a question:
 *   · ONE entry on the day → the note anchors to it.
 *   · SEVERAL, or NONE     → the note falls to the scope (`noteFallback`):
 *     a lone project or line, otherwise the pinned space, and only with
 *     nothing pinned at all «the company». The picker of ADR-093 left with
 *     the margin column (tarea 218): a note about one of two things is
 *     written on that thing's own record.
 * And the list says a day has notes without the margin: the open ficha's
 * foot, «N notas ›», opens the day (the coordinator, 03-12).
 *
 * A note anchored to a date must come back carrying that `date_id`, and one
 * that fell back must come back carrying NO calendar anchor at all — that is
 * the half a UI assertion cannot see, so it is read from the API.
 *
 * ── Safety ────────────────────────────────────────────────────────────
 * Everything happens in the `playwright` fixture workspace, scoped by URL
 * token, on rows this run created and titled with its own timestamp. The test
 * user was admin of `muk-cia` (REAL production data) until § 31: never widen these
 * filters. Notes are author-scoped by RLS, so the sweep can only reach its
 * own. Self-cleaning per ADR-052.
 *
 * Run it against a deployed origin (`PW_BASE_URL`), never `vite preview`.
 */

/** The e2e fixture workspace token (same one date-edit.spec.ts uses). */
const FIXTURE_SPACE_TOKEN = 's:playwright';
/** zzz-e2e-collab — the fixture's one stable project. */
const FIXTURE_PROJECT_ID = '019f21d2-7482-77e6-9ad9-27d881cff305';

/**
 * A DAY THIS RUN OWNS, and the diary is asked which one rather than told.
 *
 * The first branch of the law needs a day with EXACTLY ONE entry, and today is
 * not that day: the fixture space already carries whatever the last run left
 * and whatever else is on file, so a spec that assumed «today is empty» would
 * quietly test the picker branch and report the filled-anchor one as green.
 *
 * So the day is chosen by the only authority on it — the diary itself. A day
 * the agenda draws NO row for is a day with nothing on it; an empty stretch
 * collapses into a week band and the `[data-day]` never appears. Candidates
 * start at today+2 (clear of anything the day view or another spec is holding)
 * and stay inside the window the diary has already loaded forward.
 */
function dayPlus(n: number): string {
  const d = new Date(Date.now() + n * 86_400_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate(),
  ).padStart(2, '0')}`;
}

/** The day opened by address: the Agenda opens it in place (ADR-249, ADR-332 § 4). */
async function gotoDay(page: Page, iso: string) {
  await page.goto(`/app/planner?view=agenda&d=${iso}&scope=${FIXTURE_SPACE_TOKEN}`);
  await waitForLoaded(page);
  await expect(page.locator('main').locator(`[data-testid="day-open"][data-day="${iso}"]`)).toBeVisible({ timeout: 15_000 });
}

/** The open day says it holds nothing (`day-open-empty`): that is the authority on an empty day. */
async function pickEmptyDay(page: Page): Promise<string> {
  for (let n = 2; n <= 10; n += 1) {
    const iso = dayPlus(n);
    await gotoDay(page, iso);
    if ((await page.locator('main').locator(`[data-testid="day-open"][data-day="${iso}"] [data-testid="day-open-empty"]`).count()) === 1) return iso;
  }
  throw new Error('no empty day in the next ten — the fixture space is unexpectedly full');
}

/** Every row this spec writes carries it — see the stale sweep. */
const MARKER = 'E2E Margin';

type Created = { id: string };

/**
 * WHAT A FAILED RUN LEFT BEHIND, cleared before this one starts.
 *
 * ADR-052 asks a spec to clean up after itself, and the last test does. But a
 * run that dies in the middle never reaches it, and while this file was being
 * written that happened four times — the residue was found by hand afterwards.
 * A self-cleaning spec that only cleans when it passes is not self-cleaning, so
 * the sweep runs at both ends. Scoped to the fixture project and to rows
 * carrying this file's marker; notes are author-scoped by RLS on top of that.
 */
async function sweepStale(page: Page): Promise<number> {
  return page.evaluate(
    async ({ proj, marker }) => {
      const from = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
      const to = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
      let gone = 0;
      const dates = (await (
        await fetch(`/api/dates?project_ids=${proj}&from=${from}&to=${to}&limit=300`)
      ).json()) as { items?: Array<{ id: string; title: string | null }> };
      for (const row of dates.items ?? []) {
        if (!(row.title ?? '').startsWith(marker)) continue;
        await fetch(`/api/dates/${row.id}`, { method: 'DELETE' });
        gone += 1;
      }
      const notes = (await (await fetch(`/api/notes?from=${from}&to=${to}`)).json()) as {
        items?: Array<{ id: string; body: string }>;
      };
      for (const row of notes.items ?? []) {
        if (!(row.body ?? '').startsWith(marker)) continue;
        await fetch(`/api/notes/${row.id}`, { method: 'DELETE' });
        gone += 1;
      }
      return gone;
    },
    { proj: FIXTURE_PROJECT_ID, marker: MARKER },
  );
}

async function createFixtureDate(
  page: Page,
  title: string,
  day: string,
): Promise<{ status: number; raw: string; date: Created | null }> {
  return page.evaluate(
    async ({ t, d, projectId }) => {
      const res = await fetch('/api/dates', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          project_id: projectId,
          kind: 'rehearsal',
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
      const raw = await res.text();
      let parsed: { date?: { id: string } } = {};
      try {
        parsed = JSON.parse(raw) as { date?: { id: string } };
      } catch {
        /* the raw text is the evidence */
      }
      return { status: res.status, raw: raw.slice(0, 300), date: parsed.date ?? null };
    },
    { t: title, d: day, projectId: FIXTURE_PROJECT_ID },
  );
}

type ApiNote = {
  id: string;
  body: string;
  on_day: string;
  workspace_id: string | null;
  project_id: string | null;
  line_id: string | null;
  performance_id: string | null;
  date_id: string | null;
};

/** MY notes on one day, straight from the feed — the truth after a write. */
async function readNotes(page: Page, day: string): Promise<ApiNote[]> {
  return page.evaluate(async (d) => {
    const res = await fetch(`/api/notes?from=${d}&to=${d}`);
    const data = (await res.json()) as { items?: ApiNote[] };
    return data.items ?? [];
  }, day);
}

test.describe('the margin — a private post-it on a day (ADR-093)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');
  // Serial: each test writes into the day the one before it set up, and the
  // last one sweeps. Also the suite's own rule — one workspace, one worker.
  test.describe.configure({ mode: 'serial' });

  const stamp = Date.now();
  /** Chosen in the first test, once the diary has told us which day is free. */
  let day = '';
  const titleA = `${MARKER} A ${stamp}`;
  const titleB = `${MARKER} B ${stamp}`;
  // One marker on every row this file writes, dates and notes alike, so the
  // stale sweep below can recognise its own leavings without guessing.
  const bodyOne = `${MARKER} one entry ${stamp}`;
  const bodyFallback = `${MARKER} no entry ${stamp}`;
  let dateA: Created | null = null;
  let dateB: Created | null = null;

  /** The open day in the Agenda — `main`, never the rail: since ADR-096 the pulse draws a Slip too. */
  const dayCell = (page: Page) => page.locator('main').locator(`[data-testid="day-open"][data-day="${day}"]`);
  const boxes = (page: Page) => dayCell(page).getByTestId('day-open-row');

  /**
   * The anchor rule reads the rows the Planner already drew for the day, so
   * the box is waited for: write too early and the note truthfully falls to
   * the scope, which would read as the other branch passing.
   */
  async function waitForEntry(page: Page, title: string) {
    await gotoDay(page, day);
    await expect(boxes(page).filter({ hasText: title }), `the day never drew «${title}»`).toBeVisible();
  }

  async function write(page: Page, body: string) {
    const input = dayCell(page).locator('.df__input');
    await expect(input).toBeVisible();
    await input.fill(body);
    // Enter saves, Shift+Enter is a newline. There is no submit button: the
    // margin is a hand writing, not a form.
    await input.press('Enter');
    await expect(dayCell(page).locator('.df__note-body', { hasText: body })).toBeVisible({ timeout: 15_000 });
  }

  test('ONE ENTRY ON THE DAY — the note anchors to it, and nothing is asked', async ({ page }) => {
    test.setTimeout(120_000);
    // Navigate FIRST: the fixture is created with the page's own session, and
    // a relative `fetch` needs an origin to be relative to.
    await page.goto(`/app/planner?view=agenda&scope=${FIXTURE_SPACE_TOKEN}`);
    const stale = await sweepStale(page);
    // Not a failure — a previous run died mid-way. Said out loud so it is visible.
    if (stale > 0) console.log(`[note-margin] cleared ${stale} row(s) a previous run left behind`);
    day = await pickEmptyDay(page);

    const madeA = await createFixtureDate(page, titleA, day);
    expect(madeA.date, `fixture date A was not created: ${madeA.status} ${madeA.raw}`).toBeTruthy();
    dateA = madeA.date;
    await waitForEntry(page, titleA);
    // The premise, asserted instead of assumed: this day holds exactly one entry.
    await expect(boxes(page), 'the day did not end up with one entry').toHaveCount(1);
    await expect(dayCell(page).locator('select'), 'the margin asked a question').toHaveCount(0);

    await write(page, bodyOne);

    // THE HALF THE SCREEN CANNOT SHOW: the note landed on that date, not merely on that day.
    const note = (await readNotes(page, day)).find((n) => n.body === bodyOne);
    expect(note, 'the note was not stored').toBeTruthy();
    expect(note!.date_id, 'the one entry was not the anchor saved').toBe(dateA!.id);
    expect(note!.performance_id).toBeNull();
  });

  test('SEVERAL ENTRIES — still no question: the note falls to the scope, not to the air', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto(`/app/planner?view=agenda&scope=${FIXTURE_SPACE_TOKEN}`);
    const madeB = await createFixtureDate(page, titleB, day);
    expect(madeB.date, `fixture date B was not created: ${madeB.status} ${madeB.raw}`).toBeTruthy();
    dateB = madeB.date;
    await waitForEntry(page, titleB);
    await expect(boxes(page)).toHaveCount(2);
    await expect(dayCell(page).locator('select'), 'the margin asked a question').toHaveCount(0);

    await write(page, bodyFallback);

    const note = (await readNotes(page, day)).find((n) => n.body === bodyFallback);
    expect(note, 'the note was not stored').toBeTruthy();
    expect(note!.date_id, 'the fallback still anchored to a calendar row').toBeNull();
    expect(note!.performance_id).toBeNull();
    // Scoped to the fixture SPACE, so the Planner's fallback resolves to that
    // workspace — a note is never homeless, which is what «the company» means.
    expect(note!.workspace_id ?? note!.project_id ?? note!.line_id, 'the fallback left the note with no home at all').toBeTruthy();
  });

  test('THE FICHA SAYS ITS NOTES — «N notas ›» at its foot, and it opens the day', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto(`/app/planner?view=agenda&scope=${FIXTURE_SPACE_TOKEN}`);
    await waitForLoaded(page);
    // Only an open ficha («Lo siguiente», a tour opened) has a foot; a folded line in «Después» does not.
    const foot = page.locator('main').locator(`[data-testid="agenda-stop"]:has([data-testid="agenda-row"][data-day="${day}"]) [data-testid="agenda-notes"]`);
    test.skip((await foot.count()) === 0, 'the fixture day is a folded line here, not an open ficha');
    await expect(foot).toHaveText(/^2 \S+ ›$/);
    await foot.click();
    await expect(dayCell(page)).toBeVisible();
    await expect(dayCell(page).locator('.df__note-body', { hasText: bodyOne })).toBeVisible();
  });

  test('the sweep leaves nothing behind (ADR-052)', async ({ page }) => {
    test.setTimeout(90_000);
    await gotoDay(page, day);
    // Deleted through the UI, because the × is part of the margin too.
    for (const body of [bodyOne, bodyFallback]) {
      const note = dayCell(page).locator('.df__note', { hasText: body });
      await expect(note, `«${body}» was not on the day`).toBeVisible();
      await note.locator('.df__note-x').click();
      await expect(note).toBeHidden({ timeout: 15_000 });
    }

    // The × hides at once; the DELETE waits for the notice and its «Deshacer»
    // ($lib/undo-remove, ADR-194 § 1). Wait for the base, not the screen.
    await expect
      .poll(async () => (await readNotes(page, day)).filter((n) => n.body.endsWith(String(stamp))).length, {
        message: 'a note from this run survived the sweep',
        timeout: 20_000,
      })
      .toBe(0);

    for (const d of [dateA, dateB]) {
      if (!d) continue;
      const status = await page.evaluate(async (id) => (await fetch(`/api/dates/${id}`, { method: 'DELETE' })).status, d.id);
      expect(status, 'the fixture date did not go').toBeLessThan(300);
    }
  });
});
