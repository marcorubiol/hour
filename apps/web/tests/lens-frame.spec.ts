import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * E2E: THE SECTIONS LIVE IN THE FRAME (ADR-140), READ ONLY. Every POST,
 * PATCH, PUT and DELETE to `/api/` is refused before it leaves the browser.
 *
 *   - the switcher is ONE box in the top bar, against its right edge (the
 *     20-10 amendment): the same right edge, y and height on the four
 *     lenses, on every view of the Planner, on a record and on Settings. It
 *     cannot move under the cursor because no page draws it;
 *   - you (the account menu) close the search field at every width
 *     (tarea 227): beside the rail at the end of the bar's field, its menu
 *     down and clear of the «+»; on a phone at the end of the island's
 *     capsule (ADR-306): the bar keeps only the clock and calm;
 *   - off a lens it marks the lens you came from, and says so to a reader,
 *     without claiming to be the page;
 *   - on a phone (390) it is a bar at the foot of the screen with the
 *     thumb's island on it (ADR-305), and the end of the page scrolls clear
 *     of both.
 *
 * Fixture: the `playwright` space (never `muk-cia`). A record that is not
 * there skips its own check, not the file.
 */

async function readOnly(page: Page) {
  await page.route('**/api/**', (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return route.continue();
    return route.abort();
  });
}

const SCOPE = '?scope=s:playwright';

function sections(page: Page) {
  return page.getByRole('navigation', { name: 'Sections', exact: true });
}

/** The switcher's box once the page has settled and the type has loaded. */
async function boxOf(page: Page, path: string) {
  await page.goto(path);
  // Settings is not a lens or a record and declares no `aria-busy`, so
  // `waitForLoaded` would wait for a signal it never gives (red on its first
  // run against production, 2026-10-20). There the page has settled when its
  // section heading is drawn.
  if (path.includes('/settings')) {
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
  } else {
    await waitForLoaded(page);
  }
  await page.evaluate(() => document.fonts.ready);
  const box = await sections(page).boundingBox();
  expect(box, `the sections are drawn on ${path}`).not.toBeNull();
  return box!;
}

/** A performance of the fixture space, by its page; null when there is none. */
async function aRecord(page: Page): Promise<string | null> {
  return page.evaluate(async () => {
    const r = await fetch('/api/performances?status=any&from=2000-01-01&to=2100-12-31&limit=50');
    const j = (await r.json()) as { items?: { slug: string | null; project?: { workspace_id?: string } | null }[] };
    const ws = (await (await fetch('/api/workspaces')).json()) as { items: { id: string; slug: string }[] };
    const space = ws.items.find((w) => w.slug === 'playwright');
    const row = (j.items ?? []).find((p) => p.slug && p.project?.workspace_id === space?.id);
    return row ? `/app/playwright/performance/${row.slug}` : null;
  });
}

test.describe('the sections in the frame (ADR-140)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  test('one box, in the same place on every lens, view and record', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await readOnly(page);

    const first = await boxOf(page, `/app/today${SCOPE}`);
    await expect(sections(page).getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');

    const paths = [
      `/app/planner${SCOPE}`,
      `/app/planner${SCOPE}&view=day`,
      `/app/planner${SCOPE}&view=agenda`,
      `/app/planner${SCOPE}&view=month`,
      `/app/planner${SCOPE}&view=board`,
      `/app/conversations${SCOPE}`,
      `/app/books${SCOPE}`,
      '/app/playwright/settings',
    ];
    const record = await aRecord(page);
    if (record) paths.push(record);

    // Anchored right: the right edge lands on the page's gutter.
    const vw = await page.evaluate(() => document.documentElement.clientWidth);
    expect(first.x + first.width).toBeLessThan(vw);
    expect(first.x).toBeGreaterThan(vw / 2);

    for (const path of paths) {
      const box = await boxOf(page, path);
      expect.soft(box.x + box.width, `right edge on ${path}`).toBeCloseTo(first.x + first.width, 1);
      expect.soft(box.y, `y on ${path}`).toBeCloseTo(first.y, 1);
      expect.soft(box.height, `height on ${path}`).toBeCloseTo(first.height, 1);
    }
    if (!record) test.info().annotations.push({ type: 'skip', description: 'no performance in the fixture space' });
  });

  test('you live at the end of the search field, beside the rail and on a phone', async ({ page }) => {
    await readOnly(page);
    const account = () => page.getByRole('button', { name: /^Open account menu/ });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/app/today${SCOPE}`);
    await waitForLoaded(page);
    // One account on screen, at the end of the bar's field (tarea 227); none in the rail.
    await expect(account()).toHaveCount(1);
    await expect(page.locator('#shell-rail').getByRole('button', { name: /^Open account menu/ })).toHaveCount(0);
    const barField = page.locator('header .field');
    await expect(barField.getByRole('button', { name: /^Open account menu/ })).toBeVisible();
    const [deskFieldBox, deskMeBox, kbdBox, plusBox] = await Promise.all([
      barField.boundingBox(),
      account().boundingBox(),
      barField.locator('.field__kbd').boundingBox(),
      page.locator('header').getByRole('button', { name: 'Add', exact: true }).boundingBox(),
    ]);
    expect(deskMeBox!.x + deskMeBox!.width, 'you inside the field, at its end').toBeLessThan(deskFieldBox!.x + deskFieldBox!.width);
    expect(kbdBox!.x + kbdBox!.width, '⌘K before you').toBeLessThan(deskMeBox!.x);
    // The keyboard meets the field, then you.
    await page.locator('header .field__open').focus();
    await page.keyboard.press('Tab');
    await expect(account()).toBeFocused();
    await account().click();
    const deskSettings = page.getByRole('menuitem', { name: 'All settings' });
    await expect(deskSettings).toBeVisible();
    // Down from the field, against its end: never over the «+».
    const menuBox = (await page.getByRole('menu').boundingBox())!;
    expect(menuBox.y, 'opens down').toBeGreaterThan(deskMeBox!.y + deskMeBox!.height);
    expect(menuBox.x + menuBox.width, 'clear of the «+»').toBeLessThanOrEqual(plusBox!.x);
    await page.keyboard.press('Escape');
    // No island beside the rail: what you see, the field and the «+» are the bar's.
    await expect(page.locator('.shell__isle')).toHaveCount(0);
    await expect(page.locator('header .pick')).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await waitForLoaded(page);
    // The bar is the now alone (ADR-305): the clock and calm, nothing else.
    await expect(page.locator('header').getByRole('button', { name: /^Open account menu/ })).toHaveCount(0);
    await expect(page.locator('header .pick, header .field, header .shell__add')).toHaveCount(0);
    // The island: two pieces over the sections, the capsule and the «+»,
    // drawn at their sizes on one row. The capsule holds three things, each
    // at its end (ADR-306): what you see, the search, you.
    const isle = page.getByRole('group', { name: 'Search and add' });
    await expect(isle).toBeVisible();
    const chip = isle.getByRole('button', { name: /^What you see: / });
    const me = isle.getByRole('button', { name: /^Open account menu/ });
    const field = isle.locator('.field');
    const add = isle.getByRole('button', { name: 'Add', exact: true });
    await expect(me).toHaveCount(1);
    const [isleBox, chipBox, meBox, fieldBox, addBox, barBox] = await Promise.all([
      isle.boundingBox(),
      chip.boundingBox(),
      me.boundingBox(),
      field.boundingBox(),
      add.boundingBox(),
      sections(page).boundingBox(),
    ]);
    expect(isleBox!.y + isleBox!.height, 'on the sections').toBeCloseTo(barBox!.y, 0);
    expect(chipBox!.x, 'the chip inside the capsule').toBeGreaterThan(fieldBox!.x);
    expect(chipBox!.x + chipBox!.width).toBeLessThan(meBox!.x);
    expect(meBox!.x + meBox!.width, 'you inside the capsule, at its end').toBeLessThan(fieldBox!.x + fieldBox!.width);
    // The chip drawn close round its cells (ADR-313): no taller than your monogram's 28.
    expect(meBox!.height, 'your monogram, drawn no bigger than the chip').toBeLessThanOrEqual(chipBox!.height + 0.5);
    expect(addBox!.x, 'the «+» alone, after the capsule').toBeGreaterThan(fieldBox!.x + fieldBox!.width);
    expect(addBox!.height).toBeCloseTo(fieldBox!.height, 0);
    expect(chipBox!.height).toBeLessThan(fieldBox!.height);
    // The word is whole or gone, never cut (ADR-306); the lupa stays.
    await expect(isle.locator('.field__glass')).toBeVisible();
    // The chip's menu is what you see, and nothing of yours.
    await chip.click();
    await expect(page.getByRole('menuitemradio', { name: 'All', exact: true })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'All settings' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    // You open from your monogram, upward and against its edge.
    await me.click();
    const settings = page.getByRole('menuitem', { name: 'All settings' });
    await expect(settings).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    const settingsBox = (await settings.boundingBox())!;
    expect(settingsBox.y + settingsBox.height, 'the menu opens up').toBeLessThanOrEqual(meBox!.y);
    await expect(page.getByRole('menuitemradio', { name: 'All', exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    // No rail on a phone: the clock goes to Hoy and opens nothing (ADR-202 § 10).
    await expect(page.locator('#shell-rail')).toBeHidden();
    const clock = page.locator('.shell__now');
    await expect(clock).toHaveAccessibleName('Today');
    await expect(clock).toHaveAttribute('href', '/app/today');
    await expect(clock).not.toHaveAttribute('aria-expanded', /.*/);
  });

  test('on a phone, the field opens at the foot, the «+» turns into ×', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await readOnly(page);
    await page.goto(`/app/today${SCOPE}`);
    await waitForLoaded(page);
    const isle = page.getByRole('group', { name: 'Search and add' });
    await isle.locator('.field__open').click();
    const palette = page.getByRole('dialog', { name: 'Search' });
    await expect(palette).toBeVisible();
    const input = palette.getByRole('textbox');
    await expect(input).toBeFocused();
    const close = palette.getByRole('button', { name: 'Close Search' });
    const [inputBox, closeBox, paletteBox] = await Promise.all([input.boundingBox(), close.boundingBox(), palette.boundingBox()]);
    expect(closeBox!.x, 'the × where the «+» was').toBeGreaterThan(inputBox!.x + inputBox!.width);
    expect(inputBox!.y, 'the field is the panel\'s last row').toBeGreaterThan(paletteBox!.y + paletteBox!.height / 2);
    await close.click();
    await expect(palette).toBeHidden();

    // «Añadir» brings no keyboard until the field is touched.
    await isle.getByRole('button', { name: 'Add', exact: true }).click();
    const add = page.getByRole('dialog', { name: 'Add' });
    await expect(add).toBeVisible();
    await expect(add.getByRole('textbox')).not.toBeFocused();
    await expect(add.getByRole('button', { name: 'Close Add' })).toBeVisible();
  });

  test('off a lens, no lens is marked, and the way back is one click', async ({ page }) => {
    // ADR-167 § 4 (enmienda ADR-140): the stroke on the lens you came from
    // read as «you are here» on a page that is not that lens. Off a lens the
    // switcher marks none and describes none.
    await readOnly(page);
    await page.goto(`/app/planner${SCOPE}`);
    await waitForLoaded(page);
    const planner = sections(page).getByRole('link', { name: 'Planner', exact: true });
    await expect(planner).toHaveAttribute('aria-current', 'page');

    await page.goto('/app/playwright/settings');
    await expect(sections(page).locator('[aria-current]')).toHaveCount(0);
    await expect(sections(page).locator('[aria-describedby]')).toHaveCount(0);

    await planner.click();
    await expect(page).toHaveURL(/\/app\/planner/);
    await expect(planner).toHaveAttribute('aria-current', 'page');
  });

  test('on a phone, a bar at the foot that hides nothing', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await readOnly(page);
    await page.goto(`/app/conversations${SCOPE}`);
    await waitForLoaded(page);

    const bar = sections(page);
    await expect(bar).toBeVisible();
    const box = (await bar.boundingBox())!;
    const vh = page.viewportSize()!.height;
    expect(box.y + box.height, 'the bar sits on the foot of the screen').toBeCloseTo(vh, 0);
    expect(box.width).toBeCloseTo(390, 0);
    await expect(bar.getByRole('link', { name: 'Today' })).toBeVisible();
    await expect(bar.getByRole('link', { name: 'Conversations' })).toHaveAttribute('aria-current', 'page');

    // At the end of the page, the last thing on it is above the bar.
    for (let i = 0; i < 6; i++) {
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(250);
    }
    const lastBottom = await page.evaluate(() => {
      const content = document.querySelector('#main .shell__content')!;
      const drawn = [...content.querySelectorAll('*')].filter(
        (e) => !e.closest('dialog') && (e as HTMLElement).offsetHeight > 0 && getComputedStyle(e).position !== 'fixed',
      );
      return Math.max(...drawn.map((e) => e.getBoundingClientRect().bottom));
    });
    const top = (await page.getByRole('group', { name: 'Search and add' }).boundingBox())!.y;
    expect(lastBottom, 'the last line of the page clears the island and the bar').toBeLessThanOrEqual(top);
  });
});
