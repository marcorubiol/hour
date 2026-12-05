/**
 * THE DESK AS A DASHBOARD (ADR-117, ADR-121) — four bands, each loading on
 * its own: lo siguiente, te espera, ha cambiado, la temporada.
 *
 * Everything here runs in the `playwright` workspace (`?scope=s:playwright`)
 * and owns what it writes: one ZZZ task, soft-deleted at the end.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL ?? '';
const PASSWORD = process.env.PW_TEST_PASSWORD ?? '';
const RUN_TAG = Date.now().toString(36);
const TASK_TODAY = `ZZZ E2E Desk Today ${RUN_TAG}`;
const TASK_LOOSE = `ZZZ E2E Desk Loose ${RUN_TAG}`;
const DESK = '/app/today?scope=s:playwright';
const SB_URL = process.env.PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const PROPOSAL_ADD = `ZZZ E2E Desk Proposal Add ${RUN_TAG}`;
const PROPOSAL_DROP = `ZZZ E2E Desk Proposal Drop ${RUN_TAG}`;

async function playwrightWsId(page: Page): Promise<string> {
  const id = await page.evaluate(async () => {
    const ws = await fetch('/api/workspaces');
    return ((await ws.json()) as { items: { id: string; slug: string }[] }).items.find((w) => w.slug === 'playwright')?.id ?? null;
  });
  expect(id, 'playwright workspace reachable').not.toBeNull();
  return id!;
}

async function sweep(page: Page, wsId: string) {
  await page.evaluate(async ({ wsId }) => {
    const res = await fetch(`/api/tasks?workspace_ids=${wsId}&status=any&limit=200`);
    const items = ((await res.json()) as { items: { id: string; title: string }[] }).items;
    for (const t of items.filter((t) => t.title.startsWith('ZZZ E2E Desk'))) {
      await fetch(`/api/tasks/${t.id}`, { method: 'DELETE' });
    }
  }, { wsId });
}

test.describe.configure({ mode: 'serial' });

test.describe('Desk — the dashboard (ADR-117)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  test('draws its bands, the doors say their lens, and no key leaks', async ({ page }) => {
    await page.goto(DESK);
    await waitForLoaded(page);
    const main = page.getByRole('main');
    // Three blocks in a fixed order (ADR-202 § 1): the day (its piece, full
    // or hollow, always there), what comes and what waits.
    // The lens title (h1) also says «Today» (ADR-203 § 1): the day is its h2.
    await expect(main.getByRole('heading', { level: 2, name: /^Today/ })).toBeAttached();
    await expect(page.getByTestId('desk-next').or(page.getByTestId('desk-hollow')).first()).toBeVisible();
    await expect(main.getByRole('heading', { name: /^Coming up/ })).toBeVisible();
    // «La temporada» stays open under the Today pass on desktop (never collapsed).
    await expect(main.getByRole('heading', { name: /^The season/ })).toBeVisible();
    // «Waiting for you» carries Hoy's «+» (ADR-203 § 1): drawn with something
    // in it or for its «+»; with nothing it says so itself.
    await expect(main.getByRole('heading', { name: /^Waiting for you/ })).toBeVisible();
    const changed = page.getByTestId('desk-changed');
    if ((await changed.count()) > 0) await expect(changed).not.toContainText(/Nothing new/);
    await expect(page.getByTestId('door-planner')).toHaveAttribute('href', '/app/planner');
    await expect(page.getByTestId('door-conversations')).toHaveAttribute('href', '/app/conversations?view=envios');

    // Cuentas exists only with read:money (ADR-117): the door follows the gate.
    const readMoney = await page.evaluate(async () => {
      const r = await fetch('/api/money/access');
      return r.ok ? ((await r.json()) as { read_money: boolean }).read_money : false;
    });
    await expect(page.getByTestId('door-books')).toHaveCount(readMoney ? 1 : 0);
    if (readMoney) await expect(page.getByTestId('door-books')).not.toContainText('·', { timeout: 15_000 });

    // The agenda is the Planner's now: no day banner, no agenda rows.
    await expect(main.locator('.run--agenda')).toHaveCount(0);
    // The composer waits behind its button.
    await expect(page.getByRole('textbox', { name: /new task/i })).toHaveCount(0);
    // A key that does not exist renders itself: none may reach the screen.
    expect(await main.innerText()).not.toMatch(/\b(desk|pulse|overview|lens)\.[a-z_]+/);
  });

  test('a task due today is in «Waiting for you»; «See all» swaps in the list by days', async ({ page }) => {
    test.setTimeout(90_000);
    // From 22h to 8h «Waiting for you» folds to its pills as in calm (H5): at noon, its rows.
    const noon = new Date();
    noon.setHours(12, 0, 0, 0);
    await page.clock.setFixedTime(noon);
    await page.goto(DESK);
    const wsId = await playwrightWsId(page);
    await sweep(page, wsId);

    const today = await page.evaluate(() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    });
    // Plus an undated one: «See all» is offered only when the full list has
    // more than the short one (ADR-127 § 5), and «anytime» stays out of it.
    const status = await page.evaluate(
      async ({ wsId, title, loose, today }) => {
        const post = (body: object) =>
          fetch('/api/tasks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        const a = await post({ title, workspace_id: wsId, due_at: today });
        const b = await post({ title: loose, workspace_id: wsId });
        return [a.status, b.status];
      },
      { wsId, title: TASK_TODAY, loose: TASK_LOOSE, today },
    );
    expect(status).toEqual([201, 201]);

    await page.goto(DESK);
    await waitForLoaded(page);
    const waits = page.locator('section.waits');
    // The tasks pill counts it (ADR-202 § 7); the short list draws three rows
    // at most, so the task may wait under the pill. Tasks have no list of
    // their own: their pill opens the whole list here, by days.
    // No fold outside calm, a gig day included (ADR-238).
    await expect(waits.locator('.list').first()).toBeVisible({ timeout: 10_000 });
    // «See all by day» swaps in the full list by days (including undated tasks).
    const door = waits.getByRole('button', { name: /See all by day/ });

    // One list at a time: the full list replaces the short one, never both.
    await door.click();
    await expect(waits.getByRole('button', { name: `Done: ${TASK_TODAY}` })).toHaveCount(1);
    await expect(waits.locator('.bucket--today')).toBeVisible();
    await expect(waits.getByRole('button', { name: `Done: ${TASK_LOOSE}` })).toHaveCount(1);
    // The swap leaves the focus on the band's heading, not on <body>.
    await expect(waits.getByRole('heading', { name: /^Waiting for you/ })).toBeFocused();
    await waits.getByRole('button', { name: 'See less' }).click();
    await expect(waits.locator('.timeline')).toHaveCount(0);

    await sweep(page, wsId);
  });

  // ADR-131: «Add» makes an AI proposal a normal task, and it stays one after
  // a reload; «dismiss» removes it. Nothing writes origin='ai' through the API,
  // so the spec turns its own tasks into proposals with the service key.
  test('an AI proposal: «Add» keeps it as a task, «dismiss» removes it', async ({ page }) => {
    test.skip(!SB_URL || !SERVICE_KEY, 'Set PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY.');
    test.setTimeout(90_000);
    // At noon, like the test above: from 22h to 8h «Waiting for you» folds to
    // its pills (ADR-270) and draws no row to «Add» or «dismiss». Red at 22h42
    // on 29-11, green by day.
    const noon = new Date();
    noon.setHours(12, 0, 0, 0);
    await page.clock.setFixedTime(noon);
    await page.goto(DESK);
    const wsId = await playwrightWsId(page);
    await sweep(page, wsId);

    const today = await page.evaluate(() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    });
    const ids = await page.evaluate(
      async ({ wsId, titles, today }) => {
        const out: string[] = [];
        for (const title of titles) {
          const res = await fetch('/api/tasks', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ title, workspace_id: wsId, due_at: today }),
          });
          out.push(((await res.json()) as { task: { id: string } }).task.id);
        }
        return out;
      },
      { wsId, titles: [PROPOSAL_ADD, PROPOSAL_DROP], today },
    );
    const res = await fetch(new URL(`/rest/v1/task?id=in.(${ids.join(',')})`, SB_URL), {
      method: 'PATCH',
      headers: {
        apikey: SERVICE_KEY!,
        Authorization: `Bearer ${SERVICE_KEY}`,
        'content-type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ origin: 'ai', note: 'ZZZ E2E reason' }),
    });
    expect(res.status).toBe(204);

    await page.goto(DESK);
    await waitForLoaded(page);
    const waits = page.locator('section.waits');
    const addRow = waits.locator('li.row--ai', { hasText: PROPOSAL_ADD });
    const dropRow = waits.locator('li.row--ai', { hasText: PROPOSAL_DROP });
    await expect(addRow).toBeVisible({ timeout: 10_000 });
    await expect(dropRow).toBeVisible();

    await addRow.getByRole('button', { name: 'Add' }).click();
    await expect(waits.getByRole('button', { name: `Done: ${PROPOSAL_ADD}` })).toBeVisible();
    await dropRow.getByRole('button', { name: 'dismiss' }).click();
    await expect(dropRow).toHaveCount(0);
    await expect(waits.getByRole('button', { name: `Done: ${PROPOSAL_DROP}` })).toHaveCount(0);

    // Persisted: the accepted one is manual; the dismissed one is gone once
    // its «Undo» runs out, and neither is marked done.
    const read = () =>
      page.evaluate(async ({ wsId }) => {
        const r = await fetch(`/api/tasks?workspace_ids=${wsId}&status=any&limit=200`);
        return ((await r.json()) as { items: { title: string; origin: string; status: string }[] }).items;
      }, { wsId });
    await expect
      .poll(async () => (await read()).filter((t) => t.title === PROPOSAL_DROP).length, { timeout: 15_000 })
      .toBe(0);
    const accepted = (await read()).find((t) => t.title === PROPOSAL_ADD);
    expect(accepted).toMatchObject({ origin: 'manual', status: 'open' });

    await page.reload();
    await waitForLoaded(page);
    await expect(waits.getByRole('button', { name: `Done: ${PROPOSAL_ADD}` })).toBeVisible({ timeout: 10_000 });
    await expect(waits.locator('li.row--ai', { hasText: PROPOSAL_ADD })).toHaveCount(0);

    await sweep(page, wsId);
  });

  // ADR-310: one big action and two small; «Who goes» is the open ficha's
  // (no link on the card), and what is missing is one line at its foot.
  test('the card: one big action, two small, «Falta» in one line', async ({ page }) => {
    await page.goto(DESK);
    await waitForLoaded(page);
    const card = page.getByTestId('desk-next');
    test.skip((await card.count()) === 0, 'Nothing within two weeks to draw a card for.');
    await expect(card.locator('.cast-line')).toHaveCount(0);
    await expect(card.getByRole('link', { name: /^Who goes/ })).toHaveCount(0);
    expect(await card.getByTestId('desk-lead').count()).toBeLessThanOrEqual(1);
    const small = card.getByTestId('desk-acts');
    if (await small.count()) expect(await small.locator(':scope > a, :scope > button').count()).toBeLessThanOrEqual(2);
    await expect(card.getByTestId('desk-falta')).toHaveCount(0);
    await expect(card.getByTestId('desk-hour-gap')).toHaveCount(0);
  });

  // ADR-307 and ADR-309: the card is the day's ficha folded. A day of two or
  // more things opens the day's ficha in the sheet, with the same title; a
  // day of one opens that thing's ficha, which edits in its place. Under the
  // pointer nothing washes the card.
  test('the card opens the day, or its one thing, in the sheet', async ({ page }) => {
    await page.goto(DESK);
    await waitForLoaded(page);
    const card = page.getByTestId('desk-next');
    test.skip((await card.count()) === 0, 'Nothing today to draw the piece for.');
    const what = card.getByTestId('desk-next-what');
    const href = (await what.getAttribute('href')) ?? '';
    const ofDay = /peek=day%2F\d{4}-\d{2}-\d{2}/.test(href);
    if (!ofDay) expect(href).toMatch(/peek=date%2F|\/performance\//);
    const bg = await card.evaluate((el) => getComputedStyle(el).backgroundColor);
    await card.hover({ position: { x: 8, y: 8 } });
    expect(await card.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(bg);
    const title = (await what.innerText()).trim();
    await what.click();
    const peek = page.getByTestId('peek');
    await expect(peek).toBeVisible({ timeout: 15_000 });
    if (ofDay) {
      await expect(peek.getByTestId('day-ficha')).toBeVisible({ timeout: 15_000 });
      await expect(peek.getByTestId('ficha-title')).toHaveText(title);
      await expect(peek.getByTestId('peek-where')).toHaveText(/^Today · \S+ \d{1,2} \S+$/);
    } else {
      await expect(peek.getByTestId('day-ficha')).toHaveCount(0);
      await expect(peek.getByTestId('ficha-title')).toBeVisible({ timeout: 15_000 });
    }
    await page.keyboard.press('Escape');
    await expect(peek).toBeHidden();
  });

  // ADR-319 (the card v3): the sheet the card opens is the card grown. The
  // same line above (its countdown), the same three acts in the same order,
  // fixed at the sheet's foot; once the title has gone up, the bar says the
  // head in one line. One voice for time: no «Leave in…» pill under the head.
  test('the card in the sheet: the same line above and the same acts at its foot', async ({ page }) => {
    await page.goto(DESK);
    await waitForLoaded(page);
    const card = page.getByTestId('desk-next');
    test.skip((await card.count()) === 0, 'Nothing today to draw the piece for.');
    await expect(card.locator('.piece__leave')).toHaveCount(0);
    const eye = (await card.locator('.piece__rel').innerText()).trim();
    const words = async (root: Locator) =>
      (await root.locator('.piece__big-word').allInnerTexts()).map((x) => x.trim());
    const cardActs = await words(card);
    await card.getByTestId('desk-next-what').click();
    const peek = page.getByTestId('peek');
    await expect(peek).toBeVisible({ timeout: 15_000 });
    await expect(peek.getByTestId('ficha-title')).toBeVisible({ timeout: 15_000 });
    await expect(peek.getByTestId('ficha-eye')).toContainText(eye);
    if (cardActs.length > 0) {
      const foot = peek.getByTestId('peek-foot');
      await expect(foot).toBeVisible();
      expect(await words(foot)).toEqual(cardActs);
    }
    // Down the detail, the head stays in the bar in one line.
    await peek.locator('.peek__body').evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      el.dispatchEvent(new Event('scroll'));
    });
    const tall = await peek.locator('.peek__body').evaluate((el) => el.scrollHeight > el.clientHeight + 200);
    if (tall) await expect(peek.getByTestId('peek-compact')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(peek).toBeHidden();
  });

  // ADR-310 (amends ADR-207): the headline is the phrase, «Trip to Palma»,
  // the kind light and the place with weight; an option leans whole (word,
  // «?» and place in one italic); with several shows none weighs more.
  test('the piece: the phrase in the headline, an option leans whole, several shows weigh the same', async ({ page }) => {
    await page.goto(DESK);
    await waitForLoaded(page);
    const card = page.getByTestId('desk-next');
    test.skip((await card.count()) === 0, 'Nothing today to draw the piece for.');
    const what = card.getByTestId('desk-next-what');
    await expect(what.locator('.phrase')).toHaveCount(1);
    await expect(what.locator('.phrase__place')).toHaveCount(1);
    for (const g of await card.locator('.piece__rowwhat .guess').all()) await expect(g).toContainText('?');
    const leaning = what.locator('.phrase.guess');
    if (await leaning.count()) await expect(leaning).toContainText('?');
    if (/^\d+ (performances|shows|performances and shows)( at .+)?$/.test((await what.innerText()).trim())) {
      await expect(leaning).toHaveCount(0);
      await expect(card.locator('.piece__row--on')).toHaveCount(0);
    }
  });

  // ADR-133: «cobrado» reads payments recorded since the visit, by others only.
  test('the payments feed answers «recorded since, by others»', async ({ page }) => {
    await page.goto(DESK);
    const wsId = await playwrightWsId(page);
    const out = await page.evaluate(async ({ wsId }) => {
      const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
      const ok = await fetch(`/api/payments?workspace_ids=${wsId}&recorded_since=${encodeURIComponent(since)}&others=1`);
      const bad = await fetch(`/api/payments?workspace_ids=${wsId}&recorded_since=yesterday`);
      return { ok: ok.status, items: Array.isArray(((await ok.json()) as { items: unknown }).items), bad: bad.status };
    }, { wsId });
    expect(out).toEqual({ ok: 200, items: true, bad: 400 });
  });

  test('«+» (New task) opens the composer in place', async ({ page }) => {
    await page.goto(DESK);
    await waitForLoaded(page);
    const add = page.getByRole('main').getByRole('button', { name: /^(New task|Add)$/ });
    await expect(add).toHaveAttribute('aria-expanded', 'false');
    await add.click();
    await expect(add).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('textbox', { name: /new task/i })).toBeFocused();
    // Escape folds it back, and the focus returns to its button.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('textbox', { name: /new task/i })).toHaveCount(0);
    await expect(add).toBeFocused();
  });

  // ADR-223, «tocas una cosa, se abre su pase; tocas una fecha, se abre el día»:
  // a phone tile is a date and opens the Day, with one thing or several
  // (ADR-248); on a desktop the number opens the Day and each row its pase.
  test('the tiles open their pase or their day; the pills, their lists (ADR-223, ADR-202 § 8)', async ({ page }) => {
    await page.goto(DESK);
    await waitForLoaded(page);
    const tiles = page.getByTestId('desk-tile');
    if ((await tiles.count()) > 0) {
      const door = tiles.first().locator('a[href]').first();
      const href = (await tiles.first().getAttribute('href')) ?? (await door.getAttribute('href'));
      expect(href).toMatch(
        /^\/app\/(?:[\w-]+\/performance\/[\w-]+|planner\?view=day&d=\d{4}-\d{2}-\d{2}|today\?peek=date\/[0-9a-f-]{36})$/,
      );
      expect(await tiles.count()).toBeLessThanOrEqual(10);
      await expect(page.getByTestId('desk-tile-planner')).toHaveAttribute('href', '/app/planner');
    }
    // Hoy no longer waits for «nos toca» (ADR-315): its replies land after the
    // page has loaded, in the place kept for them.
    await expect(page.locator('section.waits[data-replies="pending"]')).toHaveCount(0, { timeout: 15_000 });
    const pills = page.getByTestId('desk-pills');
    if ((await pills.count()) === 0) return;
    // Pills filter «Te espera» in place and offer the lens link while active.
    const calls = pills.locator('[data-kind="calls"], [data-kind="replies"]');
    if ((await calls.count()) > 0) {
      await calls.first().click();
      await expect(calls.first()).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('desk-pill-lens')).toHaveAttribute('href', '/app/conversations?turno=nuestro');
      await calls.first().click();
      await expect(calls.first()).toHaveAttribute('aria-pressed', 'false');
    }
    const money = pills.locator('[data-kind="money"]');
    if ((await money.count()) > 0) {
      await money.click();
      await expect(money).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('desk-pill-lens')).toHaveAttribute('href', '/app/books');
      await money.click();
      await expect(money).toHaveAttribute('aria-pressed', 'false');
    }
    // Three rows at most a normal day, five a day with nothing (ADR-202 § 7).
    expect(await page.locator('[data-testid="desk-waiting-rows"] > li').count()).toBeLessThanOrEqual(5);
  });

  // ADR-227: one amber a screen. At most one tile carries it, with the line
  // under the strip that names it and opens its pase; the rest is grey and
  // opens the Agenda. No per-tile «falta» any more.
  test('at night the work of «Coming up» keeps quiet (ADR-270)', async ({ page }) => {
    await page.clock.setFixedTime(new Date(`${new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' })}T22:30:00Z`));
    await page.goto(DESK);
    await waitForLoaded(page);
    await expect(page.getByTestId('desk-coming-urgent')).toHaveCount(0);
    await expect(page.getByTestId('desk-coming-open')).toHaveCount(0);
  });

  test('«Coming up» has one amber at most, and the rest is one grey line (ADR-227)', async ({ page }) => {
    // In the day: from 22h to 8h the amber keeps quiet (ADR-270) and this would prove nothing.
    await page.clock.setFixedTime(new Date(`${new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' })}T10:00:00Z`));
    await page.goto(DESK);
    await waitForLoaded(page);
    await expect(page.getByTestId('desk-tile-missing')).toHaveCount(await page.getByTestId('desk-coming-urgent').count());
    expect(await page.getByTestId('desk-tile-missing').count()).toBeLessThanOrEqual(1);
    const urgent = page.getByTestId('desk-coming-urgent');
    if ((await urgent.count()) > 0) {
      await expect(urgent.locator('a')).toHaveAttribute('href', /^\/app\/(?:[\w-]+\/performance\/[\w-]+|today\?peek=)/);
    }
    const rest = page.getByTestId('desk-coming-open');
    if ((await rest.count()) > 0) {
      await expect(rest).toContainText(/still to do/);
      await expect(rest.locator('a')).toHaveAttribute('href', '/app/planner?view=agenda');
    }
  });

  test('the visit is written on the way out, so «since» has a start next time', async ({ page }) => {
    await page.goto(DESK);
    await waitForLoaded(page);
    await page.evaluate(() => localStorage.removeItem('zerotour.desk.last-visit'));
    await page.goto('/app/planner');
    await page.waitForURL(/\/app\/planner/);
    const stored = await page.evaluate(() => localStorage.getItem('zerotour.desk.last-visit'));
    expect(stored && Number.isFinite(Date.parse(stored))).toBe(true);
  });

  test('phone: one column in DOM order (focus goes where the eye goes), no sideways scroll', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(DESK);
    await waitForLoaded(page);
    // boundingBox() waits for the element: a band that is not drawn must answer at once.
    const top = async (sel: string) => {
      const el = page.locator(sel).first();
      return (await el.count()) ? ((await el.boundingBox())?.y ?? -1) : -1;
    };
    // Three blocks in a fixed order (ADR-202 § 1): the day, what comes, what
    // waits. «What changed» and «The season» leave the phone.
    const order = (await Promise.all(['section.day', 'section.coming', 'section.waits'].map(top))).filter((y) => y >= 0);
    expect(order[0]).toBeGreaterThan(0);
    await expect(page.locator('section.changed')).toHaveCount(0);
    await expect(page.locator('section.season')).toHaveCount(0);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // «Coming up» on a phone: a strip of ten days at most that slides, the
    // Planner door its last card and a small «Planner →» in the head (ADR-298).
    const tiles = page.getByTestId('desk-tile');
    expect(await tiles.count()).toBeLessThanOrEqual(10);
    if ((await tiles.count()) > 0) {
      await expect(page.getByTestId('desk-tile-planner')).toHaveAttribute('href', '/app/planner');
      await expect(page.getByTestId('desk-coming-head-planner')).toBeVisible();
      const strip = await page.getByTestId('desk-coming').evaluate((el) => [getComputedStyle(el).overflowX, getComputedStyle(el).scrollSnapType]);
      expect(strip).toEqual(['auto', 'x mandatory']);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
