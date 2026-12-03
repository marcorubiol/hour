import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * THE PLANNER'S LAWS, AS ASSERTIONS — the port of the design prototype's
 * `calAudit()` (ADR-095, and the completeness critic's find).
 *
 * The design document says of itself that it is NOT the specification: eight of
 * its own laws turned out to be false on screen. Its answer was ~50 assertions
 * that walk the RENDERED DOM, and that suite is the most portable thing the
 * prototype has — it is what stops a UI pass from re-breaking what it just
 * fixed.
 *
 * WHY PLAYWRIGHT AND NOT VITEST. These laws are about GEOMETRY: whether an
 * hour wrapped, whether a name was clipped, whether two things print in the
 * same place, whether a control is on screen in a view that does not own it.
 * None of that is decidable from a component's props — it needs a browser that
 * has laid the page out. The laws that ARE decidable from data live in unit
 * tests already (`day-strip.test.ts`, `month-events.test.ts`, `planner.test.ts`).
 *
 * Every one of these caught a real defect on 2026-07-31, by eye, before it was
 * written down here. That is the point: what the eye caught once, this catches
 * every time.
 *
 * Runs against a deployed origin (`PW_BASE_URL`), never `vite preview`.
 */

const SPACE = 's:playwright';
/** The fixture project of the `playwright` space (the one date-edit and note-margin write into). */
const DIARY_PROJECT_ID = '019f21d2-7482-77e6-9ad9-27d881cff305';

async function planner(page: Page, view: string, extra = '') {
  await page.goto(`/h/planner?view=${view}&scope=${SPACE}${extra}`);
  // The lens holds aria-busy until every feed of this view has answered.
  await waitForLoaded(page);
  // THESE LAWS ARE GEOMETRY, AND GEOMETRY NEEDS THE PAGE'S OWN TYPE. A wrap,
  // a clipped name or a tile height measured in a fallback face is a fact
  // about the wrong font. This used to be a flat 1.2 s sleep: a guess about
  // how long fonts and layout take, paid on every load whether it was enough
  // or not. The two things it stood for are both observable: the fonts the
  // page uses have arrived, and one frame has been laid out after them.
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

test.describe('planner laws (ADR-095)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  test('AN HOUR IS NEVER BROKEN IN TWO', async ({ page }) => {
    // A range is one word: `white-space: normal` on the line makes the en-dash
    // inside `10h–10h30` a break opportunity, and it printed as `10h–` / `10h30`.
    await planner(page, 'month');
    const broken = await page.evaluate(() => {
      const bad: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>('.slip__t, .ag-row__hh, .ag-line__hh, .ds__hr')) {
        const cs = getComputedStyle(el);
        const line = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
        // More than one line box means the hour wrapped.
        if (el.getBoundingClientRect().height > line * 1.6) bad.push(el.textContent ?? '');
      }
      return bad;
    });
    expect(broken, 'these hours wrapped onto a second line').toEqual([]);
  });

  test('NO VIEW TRUNCATES A NAME', async ({ page }) => {
    // «Teatre Nacional de Cataluny…» is a name you cannot look up. A row may
    // grow; the month clamps to three lines, which is a different thing from
    // cutting one line short.
    await planner(page, 'agenda');
    const clipped = await page.evaluate(() => {
      const bad: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>('.ag-stop__city, .ag-stop__venue, .ag-line__strong, .ds__n')) {
        const cs = getComputedStyle(el);
        if (cs.textOverflow === 'ellipsis' && cs.whiteSpace === 'nowrap') {
          bad.push(el.textContent?.slice(0, 30) ?? '');
        }
      }
      return bad;
    });
    expect(clipped, 'these names are set to be cut with an ellipsis').toEqual([]);
  });

  test('THE HEAD RUNS ON THREE SCALES, IN ORDER', async ({ page }) => {
    // window (the answer) · view (the drawing) · meta (the machine). Getting
    // the ORDER wrong is what put a 9.5px mono line between the two serif
    // scales and cut the head in half; getting the SIZES wrong is what made
    // the biggest body on the page a control and the smallest the answer.
    await planner(page, 'month');
    const head = await page.evaluate(() => {
      // The first one DRAWN: a line with nothing to say stays in the DOM
      // and is not drawn (ADR-167 § 2), so the first in the DOM may be empty.
      const drawn = (s: string) =>
        [...document.querySelectorAll(s)].find((el) => el.getClientRects().length > 0) ?? null;
      const top = (s: string) => {
        const el = drawn(s);
        return el ? Math.round(el.getBoundingClientRect().top) : -1;
      };
      const px = (s: string) => {
        const el = drawn(s);
        return el ? Math.round(parseFloat(getComputedStyle(el).fontSize)) : -1;
      };
      return {
        title: top('.lenshead__title'),
        views: top('.cal__views'),
        meta: top('.pstat__line'),
        titlePx: px('.lenshead__title'),
        viewPx: px('.cal__view--on'),
        viewOffPx: px('.cal__view:not(.cal__view--on)'),
        metaPx: px('.pstat__line'),
        litRule: (() => {
          const on = drawn('.cal__view--on');
          return on ? parseFloat(getComputedStyle(on).borderBottomWidth) : -1;
        })(),
      };
    });
    // ANSWER → REPORT → CONTROLS. The window states the date, the machine
    // reports on THAT window, and the controls that change it close the band.
    // With the meta underneath, the line summarising July sat below the
    // buttons that leave July.
    expect(head.title).toBeLessThan(head.meta);
    expect(head.meta).toBeLessThan(head.views);
    expect(head.titlePx).toBeGreaterThan(head.viewPx);
    expect(head.viewPx).toBeGreaterThan(head.metaPx);
    // …and the lit word keeps a STEP over its sisters (Marco, 16-11), in ink
    // and underlined as the drawing of 16-11 has it.
    expect(head.viewOffPx, 'the view axis lost its step').toBeLessThan(head.viewPx);
    expect(head.litRule, 'the lit word lost its rule').toBeGreaterThan(0);
  });

  test('THE VIEW WORDS KEEP THE DESIGN’S ORDER', async ({ page }) => {
    // It never changes with the state, and it is the order the keys 1 2 3
    // follow — so a reader who learns one has learned the other.
    await planner(page, 'month');
    const words = await page.locator('.cal__view').allInnerTexts();
    // Three drawings of the same rows (ADR-209: the coming weeks are the
    // Month now). The Day is not a word of it (ADR-155): it opens from a day.
    expect(words.map((w) => w.trim().toLowerCase())).toEqual(['agenda', 'month', 'board']);
  });

  test('A DATE OPENS IN PLACE (ADR-251): no Day screen on a wide screen either', async ({ page }) => {
    await planner(page, 'month');
    await expect(page.locator('.cal__lens')).toHaveCount(0);
    // A day of the month opens under its week, in its card…
    const num = page.locator('button.cal__day-num').nth(10);
    await num.click();
    await expect(page.getByTestId('day-open').first()).toBeVisible();
    await expect(page).toHaveURL(/view=month/);
    await expect(page.locator('.cal__lens')).toHaveCount(0);
    // …and an address that asks for the Day opens a drawing with that day open.
    await planner(page, 'day');
    await expect(page).toHaveURL(/view=(agenda|month)/);
    await expect(page.getByTestId('day-open').first()).toBeVisible();
    await expect(page.locator('.cal__lens')).toHaveCount(0);
  });

  test('THE HEAD AS DRAWN: «Hoy» at the end of the title row, ‹ › only where scrolling cannot move you', async ({
    page,
  }) => {
    // ADR-209 head (16-11): the Agenda and the Month are scrolled, so no
    // arrows; the Board pans with its dial. The Day had them by its title,
    // and there is no Day screen any more (ADR-251): its address opens a
    // scrolled drawing with the day open in place, so no arrows there either.
    await planner(page, 'agenda');
    await expect(page.locator('.cal__arw')).toHaveCount(0);
    await expect(page.locator('.lenshead__tools .cal__now:not(.cal__whoout)')).toHaveCount(1);
    await planner(page, 'board');
    await expect(page.locator('.cal__dial .cal__arw')).toHaveCount(2);
    await expect(page.locator('.lenshead__aside .cal__arw')).toHaveCount(0);
    await planner(page, 'day');
    await expect(page.getByTestId('day-open').first()).toBeVisible();
    await expect(page.locator('.cal__arw')).toHaveCount(0);
    await planner(page, 'month');
    await expect(page.locator('.cal__arw')).toHaveCount(0);
    await expect(page.locator('.lenshead__tools .cal__now:not(.cal__whoout)')).toHaveCount(1);

    const geom = await page.evaluate(() => {
      const r = (s: string) => document.querySelector(s)?.getBoundingClientRect() ?? null;
      const title = r('.lenshead__title');
      const now = r('.cal__now:not(.cal__whoout)');
      const add = r('.cal__add');
      const keb = r('.cal__kebab');
      // Focus follows the eye: the title row first, then the view words.
      const focusable = [...document.querySelectorAll<HTMLElement>('.cal button')].filter(
        (b) => b.offsetParent !== null && b.tabIndex >= 0,
      );
      const idx = (sel: string) => focusable.findIndex((b) => b.matches(sel));
      return {
        titleRight: title?.right ?? -1,
        nowLeft: now?.left ?? -1,
        nowH: Math.round(now?.height ?? -1),
        addH: Math.round(add?.height ?? -1),
        kebH: Math.round(keb?.height ?? -1),
        titleH: Math.round(title?.height ?? -1),
        nowFocus: idx('.cal__now:not(.cal__whoout)'),
        viewFocus: idx('.cal__view'),
      };
    });
    expect(geom.titleRight).toBeLessThan(geom.nowLeft);
    expect(geom.nowFocus).toBeGreaterThanOrEqual(0);
    expect(geom.nowFocus, '«Hoy» comes before the view words in tab order').toBeLessThan(geom.viewFocus);
    // ONE HEIGHT for the small controls, and none of them towers over the title.
    expect(geom.addH).toBe(28);
    expect(geom.kebH).toBe(28);
    expect(geom.nowH).toBeLessThanOrEqual(28);
    expect(geom.nowH, 'a control outgrew the title it sits by').toBeLessThanOrEqual(geom.titleH + 6);
  });

  test('THE VIEW WORDS START AT THE SAME PLACE IN ALL FOUR VIEWS, and the title does not jump', async ({
    page,
  }) => {
    // ADR-136: nothing is reserved before the words for a drawing that has no
    // window. The row starts at the toolbar's own edge, and the title keeps
    // its height.
    const seen: { view: string; gap: number; titleTop: number; rowH: number }[] = [];
    for (const v of ['day', 'agenda', 'month', 'board'] as const) {
      await planner(page, v);
      seen.push({
        view: v,
        ...(await page.evaluate(() => {
          const bar = document.querySelector('.cal__toolbar')!.getBoundingClientRect();
          const word = document.querySelector('.cal__view')!.getBoundingClientRect();
          const title = document.querySelector('.lenshead__title')!.getBoundingClientRect();
          const row = document.querySelector('.lenshead__titlerow')!.getBoundingClientRect();
          return {
            gap: Math.round(word.left - bar.left),
            titleTop: Math.round(title.top),
            rowH: Math.round(row.height),
          };
        })),
      });
    }
    for (const s of seen) expect(s.gap, `${s.view}: the view words do not open the row`).toBe(0);
    expect(new Set(seen.map((s) => s.titleTop)).size, JSON.stringify(seen)).toBe(1);
    expect(new Set(seen.map((s) => s.rowH)).size, JSON.stringify(seen)).toBe(1);
  });

  test('THE DATE IS SAID ONCE', async ({ page }) => {
    // The page title IS the date. It used to be repeated in the toolbar,
    // BETWEEN the two arrows, so a control you press repeatedly had a
    // variable-width label in the middle of it.
    await planner(page, 'month');
    const title = (await page.locator('h1, .lenshead__title').first().innerText()).trim();
    const month = title.split(/\s+/)[0];
    const repeats = await page.evaluate((m) => {
      // The head is the title and the bar; the grid below names its own
      // months (the 1st's cell), and that is not the date said twice.
      const head = document.querySelectorAll('.lenshead, .cal__toolbar');
      if (!head.length) return 0;
      let n = 0;
      const all = new Set([...head].flatMap((h) => [...h.querySelectorAll<HTMLElement>('button, span, h1, h2')]));
      for (const el of all) {
        if (el.children.length === 0 && (el.textContent ?? '').trim().startsWith(m)) n++;
      }
      return n;
    }, month);
    expect(repeats, `"${month}" is printed more than once in the head`).toBeLessThanOrEqual(1);
  });

  test('A DIAL EXISTS ONLY IN THE VIEW THAT OWNS IT', async ({ page }) => {
    // A URL carrying `lanes=person` over the Month is a URL that lies.
    await planner(page, 'month');
    await expect(page.locator('.cal__dial')).toHaveCount(0);
    expect(page.url()).not.toContain('lanes=');

    await planner(page, 'board');
    await expect(page.locator('.cal__dial')).toHaveCount(1);
    await expect(page).toHaveURL(/lanes=/);
  });

  test('THE PLANNER HAS NO FILTER — narrowing is scope, and only scope', async ({ page }) => {
    await planner(page, 'month');
    await expect(page.locator('.cal__filter, .cal__filter-btn')).toHaveCount(0);
    // …and the legend is not a per-project filter any more either.
    await expect(page.locator('.cal__legend-item')).toHaveCount(0);
  });

  test('THE CELL CAPS AT THREE, AND THE REST IS A DOOR', async ({ page }) => {
    // Without the cap the row height is set by the fullest day, so a quiet week
    // could never look short — which is half of what a month is for.
    await planner(page, 'month');
    const over = await page.evaluate(() => {
      const bad: number[] = [];
      document.querySelectorAll('.cal__day').forEach((cell, i) => {
        if (cell.querySelectorAll(':scope > .slip, :scope > .cal__event').length > 3) bad.push(i);
      });
      return bad;
    });
    expect(over, 'these cells drew more than three slips').toEqual([]);
  });

  test('EVERY VIEW WORD IS WIRED', async ({ page }) => {
    // An inert control on screen is a promise the drawing cannot keep.
    await planner(page, 'month');
    const inert = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLButtonElement>('.cal__view')].filter((b) => b.disabled).length,
    );
    expect(inert).toBe(0);
    // Three words, three drawings (ADR-209); the Day opens from a day
    // (ADR-155).
    await expect(page.locator('.cal__view')).toHaveCount(3);
  });

  /* ONE TEST PER VIEW. The five used to share one test: ten full loads of the
     Planner in one 30 s budget. Against production a load settles in 2–3 s
     (measured 2026-10-24: 27.5 s for the ten, alone), so the law went red
     whenever the network was a little slower, at whichever load the budget
     ran out on. Each view is its own claim and gets its own budget. */
  for (const view of ['month', 'agenda', 'board']) {
    test(`THE VIEWS SURVIVE A RELOAD — the state is in the URL (${view})`, async ({ page }) => {
      await planner(page, view);
      await page.reload();
      // Asked once the reloaded lens has mounted and settled: anything that
      // would rewrite the URL on the way in has run by then.
      await waitForLoaded(page);
      expect(page.url(), `${view} did not survive the reload`).toContain(`view=${view}`);
    });
  }

  // The Day is not a view any more (ADR-251): its address opens a drawing
  // with the day open, and what survives the reload is that drawing AND the
  // day. A day that is not today: today is the Month's own first pick and is
  // not written (syncUrl).
  test('THE VIEWS SURVIVE A RELOAD — the state is in the URL (a day asked for)', async ({ page }) => {
    const day = '2031-01-15';
    await planner(page, 'day', `&d=${day}`);
    await expect(page).toHaveURL(/view=(agenda|month)/);
    await expect(page).toHaveURL(new RegExp(`d=${day}`));
    await page.reload();
    await waitForLoaded(page);
    expect(page.url(), 'the drawing did not survive the reload').toMatch(/view=(agenda|month)/);
    expect(page.url(), 'the open day did not survive the reload').toContain(`d=${day}`);
    await expect(page.locator(`[data-testid="day-open"][data-day="${day}"]`)).toBeVisible();
  });

  test('A LEGACY LINK STILL OPENS — carrils/espai are translated, once', async ({ page }) => {
    // A link somebody sent last month is not a bug.
    await page.goto(`/h/planner?view=carrils&group=persona&scope=${SPACE}`);
    await waitForLoaded(page);
    await expect(page).toHaveURL(/view=board/);
    expect(page.url()).toContain('lanes=person');
    expect(page.url(), 'the old vocabulary was written back').not.toContain('group=');
  });
});

/* ══ THE SHEET · what the month is made of ═════════════════════════════════
   Four laws that were repo convention until the design was read against the
   drawing side by side (2026-07-31). Each one is a place where a component
   default quietly outranked the design's own rule. */
test.describe('the sheet', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  test('THE SHEET IS PAPER, NOT A WIDGET — no frame, no fill, no clipped corner', async ({
    page,
  }) => {
    // A bordered, rounded, `overflow: hidden` panel is the shape of a
    // component. A month is a ruled sheet: the rules of the grid are the only
    // lines on it. The fill also painted OVER the column ruling.
    await planner(page, 'month');
    const box = await page.evaluate(() => {
      const el = document.querySelector('.cal__grid');
      if (!el) return null;
      const cs = getComputedStyle(el);
      return {
        border: parseFloat(cs.borderTopWidth),
        radius: parseFloat(cs.borderTopLeftRadius),
        overflow: cs.overflowX,
      };
    });
    expect(box).not.toBeNull();
    expect(box!.border).toBe(0);
    expect(box!.radius).toBe(0);
    expect(box!.overflow, 'a clipped sheet cannot show a popover').not.toBe('hidden');
  });

  test('THE CLOCK IS THE PLANNER’S — `20h30`, never `20:30`, in every drawing', async ({
    page,
  }) => {
    // One clock across the four views. The agenda used to build its own hours
    // straight from `dualTime` and print the wire format beside a month that
    // printed the Planner's.
    for (const view of ['month', 'agenda']) {
      await planner(page, view);
      const colons = await page.evaluate(() =>
        [...document.querySelectorAll('.slip__t, .ag-row__hh, .ag-line__hh')]
          .map((el) => el.textContent?.trim() ?? '')
          .filter((s) => /\d:\d/.test(s)),
      );
      expect(colons, `${view} printed a wire clock`).toEqual([]);
    }
  });

  test('TODAY IS INK AND A WASH — never a filled pill', async ({ page }) => {
    // Colour is project identity and nothing else. A black disc on the one
    // date the reader did not have to look up outranked every gig on the
    // sheet.
    await planner(page, 'month');
    const num = page.locator('.cal__day--today .cal__day-num').first();
    if ((await num.count()) === 0) test.skip(true, 'today is not on this sheet');
    const paint = await num.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, radius: parseFloat(cs.borderTopLeftRadius) };
    });
    expect(paint.bg).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    expect(paint.radius).toBe(0);
  });

  test('ONE MARK, ONE MEANING — a day says THAT there is a call, never how bad', async ({
    page,
  }) => {
    // It used to fork into `!` and `?` by whether a clock was running, which
    // read as two kinds of problem where there is one seen at two moments.
    // WHEN it is due is the hold chip's job, in words, inside the slip.
    // Since ADR-209 the mark is a dot with no glyph at all: the same point
    // in every day, its colour the only grade.
    await planner(page, 'month');
    const glyphs = await page.evaluate(() => [
      ...new Set([...document.querySelectorAll('.cal__mark')].map((el) => el.textContent?.trim())),
    ]);
    expect(glyphs.filter((g) => g !== ''), 'a glyph is a second meaning').toEqual([]);
  });

  test('ONE MARK A DAY AT MOST (tarea 165)', async ({ page }) => {
    await planner(page, 'month');
    const most = await page.evaluate(() =>
      Math.max(0, ...[...document.querySelectorAll('.cal__num')].map((n) => n.querySelectorAll('.cal__mark').length)),
    );
    expect(most, 'six dots on one number said less than one').toBeLessThanOrEqual(1);
  });

  test('A RUN OF DAYS IS ONE BAR, named, on one line (tarea 165)', async ({ page }) => {
    // The month used to draw the group as a chip in the first day and leave
    // the others an orphan time box; then as a band with each day's hours.
    // Since the drawing of 16-11 whatever lasts is one line: the hours are
    // the Day's.
    await planner(page, 'month');
    const runs = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.cal__run')].map((el) => ({
        named: (el.querySelector('.cal__bar-n')?.textContent ?? '').length > 0,
        lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)),
      })),
    );
    for (const r of runs) {
      expect(r.named, 'a run that never says its name').toBe(true);
      expect(r.lines, 'a run is one line').toBeLessThanOrEqual(1);
    }
  });
});

test.describe('the monogram', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  test('THE PLANNER’S MONOGRAM IS THE DENSE TREATMENT — small, one 5:3 tile, no ring', async ({
    page,
  }) => {
    // At 13px a 1px inset ring takes 15% of the tile and closes on the
    // letters until `MM` reads as a smudge. The tint alone carries the
    // identity at this size, which is the whole job. And the tile is one
    // measure (ADR-210): 5:3 whatever the letters, so every mini on the
    // screen is the same box.
    for (const view of ['month', 'agenda']) {
      await planner(page, view);
      const marks = await page.evaluate(() =>
        [...document.querySelectorAll('.mark--mini .mark__chip')].map((el) => {
          const cs = getComputedStyle(el);
          const box = el.getBoundingClientRect();
          return {
            h: box.height,
            w: box.width,
            radius: parseFloat(cs.borderTopLeftRadius),
            ring: cs.boxShadow,
          };
        }),
      );
      for (const m of marks) {
        expect(Math.round(m.h), `${view}: the tile grew`).toBeLessThanOrEqual(12);
        expect(
          Math.abs(m.w - Math.round((m.h * 5) / 3)),
          `${view}: the tile is not 5:3 (${m.w} × ${m.h})`,
        ).toBeLessThanOrEqual(1);
        expect(m.radius, `${view}: the corner is too round for this size`).toBeLessThanOrEqual(3);
        expect(m.ring, `${view}: the ring came back`).toBe('none');
      }
      if (marks.length > 1) {
        const ws = marks.map((m) => Math.round(m.w));
        expect(Math.max(...ws) - Math.min(...ws), `${view}: two minis of different widths`).toBeLessThanOrEqual(1);
      }
    }
  });
});

test.describe('the clash', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  test('THE MARK AND THE RULE NEVER DISAGREE ABOUT HOW BAD IT IS', async ({ page }) => {
    // One day printed a BLUE `!` on the number and a RED rule down the two
    // cards beneath it — two levels of alarm about one collision. The rule's
    // colour is now bound to the mark's own test (people/blackout → red,
    // everything else → the «decide» blue), so the two cannot drift apart.
    await planner(page, 'month');
    const days = await page.evaluate(() =>
      [...document.querySelectorAll('.cal__wkc')].flatMap((wk) =>
        [...wk.querySelectorAll('.cal__day')]
          .map((cell, i) => {
            const rules = [...cell.querySelectorAll('.slip[data-clash]')];
            if (rules.length === 0) return null;
            const num = wk.querySelectorAll('.cal__num')[i];
            const mark = num?.querySelector('.cal__mark');
            return {
              // A dot since ADR-209: its colour is its ground.
              markRed: mark ? getComputedStyle(mark).backgroundColor : null,
              ruleRed: rules.map((r) => getComputedStyle(r).borderLeftColor),
            };
          })
          .filter(Boolean),
      ),
    );
    // Every day that draws a rule also draws a mark: the rule is the pair, the
    // mark is the day, and a pair implies a day.
    for (const d of days) {
      expect(d!.markRed, 'a clash rule with no mark above it').not.toBeNull();
      // Same hue family on both. `!` and the rule are the same fact.
      // Third field, and NEVER the last one: `color-mix` emits an alpha
      // (`oklch(L C H / A)`), so a greedy «last number before the paren» reads
      // 0.65 as the hue and every mixed rule looks like a disagreement. The
      // law was wrong, not the drawing — checked against the real values.
      const HUE = /oklch\(\s*[\d.%]+\s+[\d.]+\s+([\d.]+)/;
      const markHue = HUE.exec(d!.markRed!)?.[1];
      for (const rule of d!.ruleRed) {
        const ruleHue = HUE.exec(rule)?.[1];
        if (markHue && ruleHue) {
          expect(Math.abs(Number(markHue) - Number(ruleHue)), 'mark and rule disagree').toBeLessThan(
            40,
          );
        }
      }
    }
  });
});

test.describe('the diary', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  /**
   * A PULL IS ONLY HEARD ON A DIARY AT REST.
   *
   * The diary has two loaders and ONE latch: the look-ahead (which runs on
   * its own as soon as the book opens and its tail is in reach) and the
   * past's door. While the look-ahead holds the latch, a pull at the top is
   * dropped without a word: the door says «loading…» for a beat and goes
   * back to «earlier months». The old flat sleeps (1.2 s after the load,
   * then 0.4 s of release quiet) happened to outlast the look-ahead on a
   * fast day, and lost the race on a slow one. Seen here with every API
   * call delayed 800 ms: one red in three, door idle, nothing loaded.
   *
   * So the gesture waits for the look-ahead's answer, which the page prints:
   * the book's last line becomes «nothing more planned». That is a fact
   * about THIS workspace (its future is empty, or ends within reach of the
   * tail); a diary whose plan runs on past the reach never prints it, and
   * this would then fail loudly by name instead of guessing.
   *
   * THE TAIL MAY BE OUT OF REACH. The look-ahead runs on its own only while
   * its sentinel is within 800 px of the window, and that is a fact about
   * how much the space holds, not about the law: on 29-11 the RLS suite had
   * left 24 rows behind in `playwright` (its bolos went, their performances
   * stayed), the diary grew past the reach and this waited forever for a
   * look-ahead nobody asked for. So the tail is brought into reach, as a
   * reader scrolling down would, and once it has answered the diary goes back
   * to the top, instantly (`html` scrolls smooth), and is left at rest.
   */
  async function lookAheadAnswered(page: Page) {
    const end = page.locator('.ag > .ag__end:last-child');
    await expect(async () => {
      if ((await end.count()) > 0) return;
      await page.evaluate(() =>
        document.querySelector('.ag__sentinel')?.scrollIntoView({ block: 'end', behavior: 'instant' }),
      );
      await expect(end).toBeAttached({ timeout: 2_000 });
    }, 'the look-ahead never answered').toPass({ timeout: 0 });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  }

  test('IT OPENS AT TODAY AND GROWS ONE MONTH PER GESTURE — never runs away', async ({ page }) => {
    // A flick of the wheel used to fetch 822 days: `html` carries
    // `scroll-behavior: smooth`, so the anchoring correction ANIMATED, never
    // landed before the next prepend measured, and the reader stayed pinned
    // at the top with the sentinel permanently in view.
    //
    // THE PAST IS THE SPEC'S OWN. The law needs something behind today to
    // pull, and it used to borrow whatever the space happened to hold: on
    // 2026-10-20 `playwright` had nothing before 2031, the pull answered
    // «nothing further back» (honestly) and this went red as a lie about the
    // app. So it plants one date 20 days back (always within the two months
    // the gesture may fetch) and takes it away after.
    // The agenda draws only days with something (ADR-211): the diary is as
    // tall as the plan, and the space may hold nothing from today on. With
    // no row at rest the page does not overflow, scrollY is 0 by geometry
    // and the browser does not anchor at the top. So it plants its own rows
    // on both sides: six in the week ahead (they make the page taller than
    // the window) and six 20 to 25 days back (the past the pull can fetch).
    await plantDiary(page, [-6, -5, -4, -3, -2, -1, 20, 21, 22, 23, 24, 25]);
    await growsOneMonth(page);
  });

  /** One rehearsal per offset (days BEHIND today; negative is ahead), taken away by the `afterEach` below. */
  async function plantDiary(page: Page, backs: number[]) {
    for (const back of backs) {
      const past = new Date(Date.now() - back * 86_400_000).toLocaleDateString('en-CA', {
        timeZone: 'Europe/Madrid',
      });
      const made = await page.request.post('/api/dates', {
        data: {
          project_id: DIARY_PROJECT_ID,
          kind: 'rehearsal',
          starts_at: `${past}T09:00:00.000Z`,
          ends_at: null,
          all_day: false,
          title: 'E2E Diary past',
          venue_name: null,
          city: null,
          status: 'tentative',
          line_id: null,
          performance_id: null,
        },
      });
      expect(made.status(), 'the past could not be planted').toBe(201);
      plantedPastIds.push(((await made.json()) as { date: { id: string } }).date.id);
    }
  }

  // THE PLANTED PAST IS TAKEN AWAY IN ITS OWN SLOT. It used to go in a
  // `finally` inside the test, which shares the test's timeout: a red that
  // ran the clock out (the look-ahead waits with `timeout: 0`) killed the
  // DELETE too, and every such red left one «E2E Diary past» behind (five on
  // 2026-11-01). Playwright gives `afterEach` a fresh timeout after a timeout.
  const plantedPastIds: string[] = [];
  test.afterEach(async ({ page }) => {
    for (const id of plantedPastIds.splice(0)) await page.request.delete(`/api/dates/${id}`);
  });

  async function growsOneMonth(page: Page) {
    // Anchoring only exists when the diary is taller than the window. The
    // fixture space has a near-empty today, and since ADR-145 drew fewer
    // blocks above the diary the page stopped overflowing a 720 px window:
    // nothing to scroll, nothing to anchor, `scrollY` 0 by geometry, not by
    // the app. A shorter window (540: the sticky head is ~310 px, so today still shows) keeps the law about the app.
    await page.setViewportSize({ width: 1280, height: 540 });
    await planner(page, 'agenda');
    const days = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('[data-day]')]
          .map((e) => (e as HTMLElement).dataset.day ?? '')
          .sort(),
      );
    const start = await days();
    // Opens on today, not on two years of history.
    expect(start.length, 'the diary opened with a runaway span').toBeLessThan(200);

    // THE GESTURE IS ANSWERED WHEN THE DOOR CLOSES, NOT WHEN A CLOCK RUNS
    // OUT. This slept 1.8 s and then counted, and the pull it measures is
    // network: the quiet that counts as the hand coming off, a probe for
    // where history begins, the primed rows, and only then the anchored
    // prepend. That is three round trips that do not raise `aria-busy` on
    // purpose (the window moves only once its rows are in hand), so on a
    // slow afternoon in production the count was taken before the answer
    // came: «scrolling up loaded nothing», red in 6.4 s, green alone.
    // Reproduced by delaying each API call 800 ms: red twice out of two.
    //
    // The answer is visible. `.ag__earlier` is the past's door; once the
    // pull has been served the page knows nothing lies further back, and
    // the door is not drawn at all. Its leaving is also AFTER the anchoring
    // correction, so the scroll position read below is the settled one.
    const door = page.locator('.ag__earlier');
    await expect(door, 'the diary has no door to the past').toHaveCount(1);
    await lookAheadAnswered(page);
    await page.mouse.move(640, 300); // inside the 540 px window
    await page.mouse.wheel(0, -600);
    await expect(door, 'the pull was never answered').toHaveCount(0, { timeout: 0 });

    // Counted against the first day the diary opened with, not against the
    // total: the tail grows on its own (the look ahead) and is not this
    // gesture's doing.
    // An empty opening (nothing from today on) has no first day: everything is earlier.
    const first = start[0] ?? '9999-12-31';
    const earlier = (await days()).filter((d) => d < first).length;
    expect(earlier, 'scrolling up loaded nothing').toBeGreaterThan(0);
    expect(earlier, 'one gesture fetched more than two months').toBeLessThan(70);
    // …and the reader was pinned to their row rather than thrown backwards.
    const y = await page.evaluate(() => Math.round(window.scrollY));
    expect(y, 'the prepend was not anchored').toBeGreaterThan(0);
  }

  test('`NOW` LANDS ON TODAY', async ({ page }) => {
    // A long smooth journey across a diary that is loading while it runs can
    // be cut short by one anchoring correction — measured 5.760px short.
    //
    // TODAY IS THE SPEC'S OWN, like the past above. `playwright` holds
    // nothing from today on, the agenda draws only days with something, and
    // with no row today this skipped on every deploy. So it plants today,
    // the week ahead (the page must overflow for a journey to exist) and a
    // past 20 to 25 days back for the pull to bring in, all removed by the
    // `afterEach`.
    await plantDiary(page, [0, -1, -2, -3, -4, -5, -6, 20, 21, 22, 23, 24, 25]);
    await planner(page, 'agenda');
    // History first, then `Now`: the journey only exists once the past has
    // been loaded. Waited on as the door closing (see the law above), not on
    // a 1.5 s sleep that a slow pull outlasts.
    const door = page.locator('.ag__earlier');
    await expect(door, 'the diary has no door to the past').toHaveCount(1);
    await lookAheadAnswered(page);
    await page.mouse.move(800, 500);
    await page.mouse.wheel(0, -600);
    await expect(door, 'the pull was never answered').toHaveCount(0, { timeout: 0 });
    await page.click('.cal__now:not(.cal__whoout)');
    const measure = () =>
      page.evaluate(() => {
        const el = document.querySelector('[data-day].is-today, [data-day]');
        // The browser's local day (its zone is Madrid), not UTC's.
        const today = new Date().toLocaleDateString('en-CA');
        const t = document.querySelector(`[data-day="${today}"]`);
        return t ? Math.round(t.getBoundingClientRect().top) : el ? 9999 : null;
      });
    if ((await measure()) === null) test.skip(true, 'today is not in this diary');
    // POLLED, NOT SLEPT ON. A fixed wait measures a smooth journey wherever it
    // happens to be when the clock runs out: against a deployed origin the
    // diary is still fetching while the scroll runs. The law is «it lands»,
    // not «it lands within 2.5 seconds».
    //
    // AND IT LANDS UNDER THE CHROME, NOT UNDER THE HEADER. This file had never
    // run green — the auth setup broke on 2026-07-31 and the E2E needs a
    // deployed origin — so `< 8` was a guess, and it asked for today to sit 8
    // pixels from the VIEWPORT top with 90px of sticky shell and toolbar over
    // it.
    //
    // `< fold / 2` WAS THE NEXT GUESS, and it lasted sixteen days. It was
    // written the day this first ran green, when today happened to land at
    // 277 — «the upper third» — and that number was read back as if it were
    // the law. It is not. How far down today lands depends on how much diary
    // chrome sits above it: the month heading, and the week band's own header
    // when today is the FIRST day of its band. On 2026-08-27 it was, today
    // landed at 413, and this went red at 800 tall without the app having
    // changed a line since the deploy.
    //
    // So it now asserts the law the paragraph above already stated, and only
    // that: today is ON SCREEN and CLEAR OF THE STICKY CHROME. Neither half
    // carries a number of its own — twice now a measurement taken on one day's
    // data has been written down as if it were a law.
    const fold = page.viewportSize()?.height ?? 800;
    await expect
      .poll(async () => (await measure()) ?? 9999, {
        timeout: 15_000,
        message: '`Now` did not land on today',
      })
      .toBeLessThan(fold);
    const top = (await measure())!;
    expect(top, 'today was scrolled past').toBeGreaterThanOrEqual(0);
    // …AND IT IS NOT SITTING UNDER THE SHELL. Hit-tested, not compared against
    // a chrome height: the first attempt at that measured every sticky box on
    // the page and caught the rail, which is 720 tall, so it demanded today
    // land below the fold it was meant to keep it above. The point just inside
    // today's own top edge must belong to today; if the furniture pinned over
    // the page owns it, today is buried.
    const occluded = await page.evaluate(() => {
      const key = new Date().toLocaleDateString('en-CA');
      const el = document.querySelector(`[data-day="${key}"]`);
      if (!el) return true;
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(
        Math.round(r.left + Math.min(40, r.width / 2)),
        Math.round(r.top + 4),
      );
      return !hit || !(el === hit || el.contains(hit));
    });
    expect(occluded, 'today landed under the sticky chrome').toBe(false);
  });
});
