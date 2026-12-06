/**
 * CALM AS FOCUS (ADR-139 § 5). Calm is another composition of each lens, not
 * a grey: it hides, it never dims. What it hides is said in one line that
 * opens it; no control looks disabled. The switch is a mark, the clock without
 * figures in a circle, filled when it is on (ADR-208). `$lib/calm` is the table of what each lens keeps
 * (unit-tested there); these are the laws you can only see in a browser.
 *
 * Read-only: the spec writes nothing but the browser's own `zerotour_calm`.
 */
import { expect, test, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL ?? '';
const PASSWORD = process.env.PW_TEST_PASSWORD ?? '';
const SCOPE = 's:playwright';

async function open(page: Page, path: string, calm: boolean) {
  await page.addInitScript((c) => localStorage.setItem('zerotour_calm', c ? '1' : '0'), calm);
  await page.goto(`${path}${path.includes('?') ? '&' : '?'}scope=${SCOPE}`);
  await waitForLoaded(page);
}

test.describe('Calm — a composition, not a grey (ADR-139 § 5)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  test('Today in calm: the day and what comes, centred; what waits is one line (S8, ADR-283)', async ({ page }) => {
    await open(page, '/app/today', true);
    const main = page.getByRole('main');
    await expect(page.getByTestId('desk-next').or(page.getByTestId('desk-hollow')).first()).toBeVisible();
    await expect(main.getByRole('heading', { name: /^Coming up/ })).toBeVisible();
    await expect(main.getByRole('heading', { name: /^Waiting for you/ })).toHaveCount(0);
    await expect(main.getByText(/wait outside calm/)).toBeVisible();
    await expect(page.getByTestId('desk-waiting-rows')).toHaveCount(0);
    await expect(main.getByRole('button', { name: /^See all by day/ })).toHaveCount(0);
    // The right column is folded, not greyed: it is not on the page at all.
    await expect(main.getByRole('heading', { name: /^The season/ })).toHaveCount(0);
    await expect(page.getByTestId('desk-changed')).toHaveCount(0);
  });

  test('what is open in «Coming up» is not drawn in calm (ADR-227)', async ({ page }) => {
    // In the day: at night it is quiet anyway (ADR-270), and the skip below would hide that.
    await page.clock.setFixedTime(new Date(`${new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' })}T10:00:00Z`));
    await open(page, '/app/today', false);
    const lines = page.getByTestId('desk-coming-open').or(page.getByTestId('desk-coming-urgent'));
    test.skip((await lines.count()) === 0, 'nothing open in the next two weeks');
    await open(page, '/app/today', true);
    await expect(page.getByTestId('desk-tile').first()).toBeVisible();
    await expect(page.getByTestId('desk-tile-missing')).toHaveCount(0);
    await expect(page.getByTestId('desk-coming-open')).toHaveCount(0);
    await expect(page.getByTestId('desk-coming-urgent')).toHaveCount(0);
  });

  test('the piece says the day; the lens title is heard, not seen (ADR-203 § 1)', async ({ page }) => {
    for (const calm of [false, true]) {
      await open(page, '/app/today', calm);
      const piece = page.getByTestId('desk-next').or(page.getByTestId('desk-hollow')).first();
      await expect(piece).toBeVisible();
      await expect(piece).not.toContainText(/overdue|waiting for you/i);
      await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toHaveClass(/visually-hidden/);
    }
  });

  test('calm never dims a control, and its mark fills when it is on (ADR-202 § 11)', async ({ page }) => {
    const look = () =>
      page.evaluate(() => {
        const add = document.querySelector('.cal__add')!;
        const sw = [...document.querySelectorAll<HTMLElement>('.calmmark')].find((e) => e.offsetParent !== null)!;
        const ink = getComputedStyle(document.querySelector('.shell__content')!).color;
        return {
          addBg: getComputedStyle(add).backgroundColor,
          addColor: getComputedStyle(add).color,
          ink,
          switchBg: getComputedStyle(sw).backgroundColor,
        };
      });
    // The month draws after the page settles: wait for the act being measured.
    await open(page, '/app/planner?view=agenda', false);
    await expect(page.locator('.cal__add')).toBeVisible();
    const off = await look();
    await open(page, '/app/planner?view=agenda', true);
    await expect(page.locator('.cal__add')).toBeVisible();
    const on = await look();
    expect(on.addBg, '«＋ Date» changed its ground in calm').toBe(off.addBg);
    expect(on.addColor).toBe(off.addColor);
    expect(on.ink, 'calm greyed the content').toBe(off.ink);
    expect(off.switchBg, 'off, the mark is an outline').toBe('rgba(0, 0, 0, 0)');
    expect(on.switchBg, 'on, the circle is filled').not.toBe('rgba(0, 0, 0, 0)');
  });

  test('the Planner in calm is the Agenda, and says what calm hides in one sentence, with the way back', async ({ page }) => {
    await open(page, '/app/planner?view=month', true);
    // S8 (ADR-283): the Month gives way to the Agenda; the drawings' words wait outside.
    await expect(page.locator('.ag')).toBeVisible();
    await expect(page.getByRole('group', { name: /view/i }).getByRole('button')).toHaveCount(0);
    const meta = page.locator('.cal__meta--window, .pstat__line');
    await expect(meta).not.toContainText('calm · confirmed only');
    // The Agenda is a window that grows: «Confirmed only; the options wait outside calm».
    await expect(meta).toContainText(/confirmed/i);
    // The «·» between stats sits on the button's wrapper: not in its name.
    await meta.getByRole('button', { name: /^see all/ }).click();
    await expect(page.getByRole('button', { name: 'Calm', exact: true }).locator('visible=true')).toHaveAttribute('aria-pressed', 'false');
  });

  test('Conversations in calm: «Te toca» and «Add conversation»; the list waits outside', async ({ page }) => {
    await open(page, '/app/conversations', true);
    const main = page.getByRole('main');
    await expect(page.locator('#lista')).toHaveCount(0);
    await expect(main.getByRole('button', { name: /^Add:/ })).toBeEnabled();
    await expect(main.getByText(/wait outside calm/)).toBeVisible();
  });

  test('Books in calm: owed and to invoice, what needs a hand; the rest waits outside', async ({ page }) => {
    await open(page, '/app/books', true);
    if ((await page.getByTestId('money-no-access').count()) > 0) test.skip(true, 'no read:money for the fixture');
    await expect(page.locator('#mny-ledger')).toHaveCount(0);
    await expect(page.locator('.card[data-card="owed"]')).toBeVisible();
    await expect(page.locator('.card[data-card="result"]')).toHaveCount(0);
    await expect(page.getByRole('main').getByText(/wait outside calm/)).toBeVisible();
  });

  test('switching calm is heard, not only seen', async ({ page }) => {
    await open(page, '/app/today', false);
    // El de calma, no el del alta rápida (⌘K), que también vive en la página.
    const announce = page.locator('[aria-live="polite"].visually-hidden').filter({ hasText: /^Calm (on|off)/ });
    await page.locator('body').press('c');
    await expect(announce).toHaveText(/^Calm on/);
    await page.locator('body').press('c');
    await expect(announce).toHaveText(/^Calm off/);
  });
});
