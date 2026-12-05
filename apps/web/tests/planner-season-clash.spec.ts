import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';
import { AGENDA_PROJECT } from './agenda-fixture';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * THE SEASON SAYS THE CLASH (ADR-332 § 6 and § 7, tarea 223): the year shows
 * the firm clash the Month, the Agenda and the Ruta say with «Quién falta»
 * off, on its day and in its company's row, never colour alone.
 *
 * Plants the plainest firm clash: a confirmed show of the fixture project and
 * its company closed that same day (a block with no person, so no roster is
 * needed). Both carry `MARK` and go at the end; a crashed run's leftovers are
 * swept first. Runs against `vite dev` and the suites' Supabase.
 */

const MARK = 'ZZZ E2E Season clash';

function madridDay(offset = 0): string {
  return new Date(Date.now() + offset * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
}

/** A week ahead, unless that crosses into the next season (September): then today. */
function clashDay(): string {
  const today = madridDay();
  const ahead = madridDay(7);
  return today < `${today.slice(0, 4)}-09-01` && ahead >= `${today.slice(0, 4)}-09-01` ? today : ahead;
}

type Res = { status: number; json: Record<string, unknown> | null };
function api(page: Page, method: string, path: string, body?: unknown): Promise<Res> {
  return page.evaluate(
    async ({ method, path, body }) => {
      const r = await fetch(path, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await r.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        /* a 204 */
      }
      return { status: r.status, json };
    },
    { method, path, body },
  );
}

const idOf = (r: Res, key: string) =>
  ((r.json?.[key] as { id?: string } | undefined)?.id ?? (r.json?.id as string | undefined) ?? null);

async function sweep(page: Page, day: string): Promise<void> {
  const perfs = await api(page, 'GET', `/api/performances?project_id=${AGENDA_PROJECT}&status=any&from=${day}&to=${day}&limit=200`);
  for (const p of (perfs.json?.items as { id: string; venue_name: string | null }[] | undefined) ?? []) {
    if (p.venue_name === MARK) await api(page, 'DELETE', `/api/performances/${p.id}`);
  }
  const blocks = await api(page, 'GET', `/api/availability?from=${day}&to=${day}&limit=500`);
  for (const b of (blocks.json?.items as { id: string; note: string | null }[] | undefined) ?? []) {
    if (b.note === MARK) await api(page, 'DELETE', `/api/availability/${b.id}`);
  }
}

test.describe('the season says the clash (ADR-332 § 7)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  const day = clashDay();
  const made: { performance: string | null; block: string | null; workspace: string | null } = {
    performance: null,
    block: null,
    workspace: null,
  };

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await browser.newPage();
    await page.goto('/app/today');
    await sweep(page, day);
    const perf = await api(page, 'POST', '/api/performances', {
      project_id: AGENDA_PROJECT,
      performed_at: day,
      venue_name: MARK,
      city: 'Balma',
      country: 'ES',
      status: 'confirmed',
    });
    made.performance = idOf(perf, 'performance');
    expect(made.performance, `planting the show answered ${perf.status}`).toBeTruthy();
    const read = await api(page, 'GET', `/api/performances?project_id=${AGENDA_PROJECT}&status=any&from=${day}&to=${day}&limit=200`);
    made.workspace =
      ((read.json?.items as { id: string; workspace_id: string }[] | undefined) ?? []).find((p) => p.id === made.performance)
        ?.workspace_id ?? null;
    expect(made.workspace, 'the planted show has no company').toBeTruthy();
    const block = await api(page, 'POST', '/api/availability', {
      workspace_id: made.workspace,
      person_id: null,
      starts_on: day,
      ends_on: day,
      certainty: 'unavailable',
      note: MARK,
    });
    made.block = idOf(block, 'block');
    expect(made.block, `planting the closure answered ${block.status}`).toBeTruthy();
    await page.close();
  });

  test.afterAll(async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await browser.newPage();
    await page.goto('/app/today');
    if (made.performance) await api(page, 'DELETE', `/api/performances/${made.performance}`);
    if (made.block) await api(page, 'DELETE', `/api/availability/${made.block}`);
    await sweep(page, day);
    await page.close();
  });

  test('THE CLASH IS ON ITS DAY, IN ITS COMPANY, IN WORDS AND RING (rule 23)', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('zerotour:planner:who-out', 'off'));
    await page.goto('/app/planner?view=season&scope=s:playwright');
    await waitForLoaded(page);
    const cell = page.locator(`[data-testid="planner-season"] [data-company="${made.workspace}"][data-day="${day}"]`);
    await expect(cell).toHaveClass(/season__cell--clash/);
    await expect(cell).toHaveAttribute('aria-label', /choque|clash|xoc|conflit/i);
    const ring = await cell.locator('.season__mark').evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(ring, 'the clash in colour alone').not.toBe('none');
  });
});
