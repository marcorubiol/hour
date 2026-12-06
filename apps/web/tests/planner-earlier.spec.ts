import { test, expect, type Browser, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';
import { AGENDA_PROJECT, clearAgenda, plantAgenda, type PlantedAgenda } from './agenda-fixture';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * THE MONTHS BEFORE ARRIVE BY THEMSELVES (ADR-340 § 1, tarea 233). In the
 * Month, the Agenda (open and folded) and the Board, on a phone and on a
 * desk: no door and no overpull. Opening asks for nothing; going up near the
 * top asks, one gesture one load (Neon C1: one finger brought two months);
 * the row the reader looks at does not move on the frame the paper grows,
 * nor on a desk on the frames after, when the window's loading settles (Neon
 * C2: 53 px for a frame); a mouse held while the page goes up (the scroll
 * bar dragged) asks too (F1); where nothing is before, the head says so as a
 * fact (`data-past="none"`).
 *
 * Plants the Agenda's fortnight (so the page overflows) and two dates 40 and
 * 70 days back on the fixture project, so there is a past one or two months
 * away; all taken back after.
 */

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const VIEWS = [
  { name: 'agenda', query: 'view=agenda', fold: 'off', row: '[data-day]' },
  { name: 'route', query: 'view=agenda', fold: 'on', row: '[data-day]' },
  { name: 'board', query: 'view=board', fold: 'off', row: '[data-day]' },
  { name: 'month', query: 'view=month', fold: 'off', row: '.cal__grid .cal__wk' },
] as const;
type View = (typeof VIEWS)[number];

async function openView(page: Page, v: View) {
  await page.addInitScript((fold) => localStorage.setItem('zerotour:planner:agenda-folded', fold), v.fold);
  await page.goto(`/app/planner?${v.query}&scope=s:playwright`);
  await waitForLoaded(page);
}

/**
 * Going up: a wheel on a desk, a finger drawn down on a phone. The finger
 * then rests on the glass until the past is in (`slowPast`): a finger still
 * moving moves the row itself, 10 to 12 px a frame, and that is the reader's
 * scroll, not a jump; resting, whatever the row does on the frame the paper
 * grows is the growth's.
 */
async function goUp(page: Page, phone: boolean) {
  if (phone) {
    const cdp = await page.context().newCDPSession(page);
    const at = (y: number) => [{ x: 195, y }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(400) });
    for (let y = 412; y <= 640; y += 12) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(y) });
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(1_500);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.mouse.move(640, 450);
    await page.mouse.wheel(0, -400);
  }
}

/**
 * Pins the first row under the stuck head and records it every frame while
 * going up; returns how far it moved on the frame the paper grew (0 when it
 * did not grow) and the most it moved on any later frame whose height changed.
 */
async function moveOnGrowth(page: Page, row: string, up: () => Promise<void>): Promise<{ growth: number; after: number }> {
  await page.evaluate((row) => {
    const bar = Math.max(0, ...['.cal .lenshead', '.cal__wkh'].map((s) => document.querySelector(s)?.getBoundingClientRect().bottom ?? 0));
    const el = [...document.querySelectorAll<HTMLElement>(row)].find((e) => e.getBoundingClientRect().bottom > bar + 2);
    const key = el?.dataset.day ?? el?.dataset.mon;
    const attr = el?.dataset.day ? 'data-day' : 'data-mon';
    const w = window as unknown as { __frames: [number | null, number][] };
    w.__frames = [];
    const t0 = performance.now();
    const f = () => {
      const pin = key ? document.querySelector(`${row}[${attr}="${key}"]`) : null;
      w.__frames.push([pin ? pin.getBoundingClientRect().top : null, document.documentElement.scrollHeight]);
      if (performance.now() - t0 < 2_500) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  }, row);
  await up();
  await page.waitForTimeout(2_600);
  const frames = await page.evaluate(() => (window as unknown as { __frames: [number | null, number][] }).__frames);
  let growth: number | null = null;
  let after = 0;
  for (let i = 1; i < frames.length; i++) {
    const [top, height] = frames[i]!;
    const [was, wasHeight] = frames[i - 1]!;
    if (height === wasHeight || top === null || was === null) continue;
    if (growth === null) growth = Math.abs(top - was);
    else after = Math.max(after, Math.abs(top - was));
  }
  return { growth: growth ?? 0, after };
}

const floorIso = () => addDays(new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' }), -7);

/** The past's reads come slower than a finger: on a local server they land inside the gesture. */
async function slowPast(page: Page) {
  await page.route(
    (u) => /\/api\/(performances|dates|availability)\?/.test(u.pathname + u.search) && (u.searchParams.get('from') ?? '9999') < floorIso(),
    async (route) => {
      await new Promise((r) => setTimeout(r, 700));
      await route.continue();
    },
  );
}

/**
 * A load of the past: the Month's and the window's own read of performances
 * (asked once per load) reaching before where the view opens, a week back
 * from today. The same read reaching forwards (the paper growing below, the
 * look ahead) is not the past.
 */
const isLoad = (u: string) => {
  const q = new URL(u).searchParams;
  return /\/api\/performances\?/.test(u) && q.get('rosters') === '1' && (q.get('from') ?? '9999') < floorIso();
};

async function run(page: Page, v: View, phone: boolean) {
  if (phone) await slowPast(page);
  await openView(page, v);
  const past = page.getByTestId(v.name === 'month' ? 'month-past' : 'agenda-past');
  const asked: string[] = [];
  page.on('request', (r) => {
    if (/\/api\/(performances|dates)\?/.test(r.url())) asked.push(r.url());
  });
  // OPENING ASKS FOR NOTHING: a moment at rest and the past is still only offered.
  await page.waitForTimeout(1_500);
  await expect(past).toHaveAttribute('data-past', 'more');
  const firstDay = () =>
    page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-day]')].map((e) => e.dataset.day ?? '').sort()[0] ?? '');
  const opened = await firstDay();
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
  expect(opened >= addDays(today, -7), 'the view opened already loaded backwards').toBe(true);
  // The look ahead may probe forwards on its own; nothing probes backwards.
  const backwards = asked.filter((u) => /limit=1/.test(u) && (new URL(u).searchParams.get('to') ?? '9999') < opened);
  expect(backwards, 'opening probed the past').toHaveLength(0);

  // GOING UP ASKS; THE ROW ON SCREEN DOES NOT MOVE; ONE GESTURE, ONE LOAD.
  let loads = 0;
  for (let i = 0; i < 6 && (await past.getAttribute('data-past')) !== 'none'; i++) {
    const before = await firstDay();
    const askedBefore = asked.filter(isLoad).length;
    const moved = await moveOnGrowth(page, v.row, () => goUp(page, phone));
    expect(asked.filter(isLoad).length - askedBefore, 'one gesture brought more than one load').toBeLessThanOrEqual(1);
    if ((await firstDay()) < before) {
      loads++;
      expect(moved.growth, `the row on screen jumped ${moved.growth}px when the past arrived`).toBeLessThan(2);
      // On a desk the wheel's own glide is ~4 px a frame; the jump was 53.
      if (!phone) expect(moved.after, `the row on screen jumped ${moved.after}px after the past arrived`).toBeLessThan(8);
    }
  }
  expect(loads, 'going up loaded nothing').toBeGreaterThan(0);
  expect(await firstDay() < opened, 'nothing before the opening came').toBe(true);
  // The end is said, as a fact, not offered as a door.
  await expect(past).toHaveAttribute('data-past', 'none');
  await expect(past).not.toHaveText('');
  await expect(page.locator('.ag__earlier, .cal__earlier, [data-testid="month-earlier"]')).toHaveCount(0);
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function phonePage(browser: Browser) {
  const ctx = await browser.newContext(PHONE);
  return { ctx, page: await ctx.newPage() };
}

test.describe('the months before arrive by themselves (ADR-340 § 1)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  let made: PlantedAgenda | null = null;
  const pastIds: string[] = [];

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await browser.newPage();
    await page.goto('/app/today');
    made = await plantAgenda(page);
    for (const back of [40, 70]) {
      const day = new Date(Date.now() - back * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
      const res = await page.request.post('/api/dates', {
        data: {
          project_id: AGENDA_PROJECT,
          kind: 'rehearsal',
          starts_at: `${day}T09:00:00.000Z`,
          ends_at: null,
          all_day: false,
          title: 'ZZZ E2E Earlier',
          venue_name: null,
          city: null,
          status: 'tentative',
          line_id: null,
          performance_id: null,
        },
      });
      expect(res.status(), 'the past could not be planted').toBe(201);
      pastIds.push(((await res.json()) as { date: { id: string } }).date.id);
    }
    await page.close();
  });

  test.afterAll(async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await browser.newPage();
    await page.goto('/app/today');
    for (const id of pastIds.splice(0)) await page.request.delete(`/api/dates/${id}`);
    await clearAgenda(page, made);
    await page.close();
  });

  test('a mouse held while the page goes up near the top (the scroll bar dragged) brings the past; the page moved with no hand on it does not (F1)', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openView(page, VIEWS[3]);
    const past = page.getByTestId('month-past');
    const loads: string[] = [];
    page.on('request', (r) => isLoad(r.url()) && loads.push(r.url()));
    await page.waitForTimeout(1_500);
    const up = async () => {
      await page.evaluate(() => window.scrollTo({ top: 500, behavior: 'instant' }));
      await page.waitForTimeout(500);
      for (let i = 0; i < 6; i++) {
        await page.evaluate(() => window.scrollBy({ top: -90, behavior: 'instant' }));
        await page.waitForTimeout(40);
      }
      await page.waitForTimeout(1_200);
    };
    const n0 = loads.length;
    await up();
    expect(loads.slice(n0), 'the page moved by itself asked for the past').toEqual([]);
    await page.mouse.move(1430, 450);
    await page.mouse.down();
    await up();
    await page.mouse.up();
    expect(loads.length - n0, 'the scroll bar dragged up did not bring the past').toBe(1);
    await expect(past).not.toHaveAttribute('data-past', 'loading');
  });

  for (const v of VIEWS) {
    test(`${v.name} on a desk: opening asks nothing, going up brings the past, the row stays, the end is said`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: 1440, height: 900 });
      await run(page, v, false);
    });

    test(`${v.name} on a phone: a finger drawn down near the top brings the past, the row stays`, async ({ browser }) => {
      test.setTimeout(90_000);
      const { ctx, page } = await phonePage(browser);
      try {
        await run(page, v, true);
      } finally {
        await ctx.close();
      }
    });
  }
});
