/**
 * AYUDA CONTEXTUAL, ENFOQUE A: la tarjeta de bienvenida sale una vez, el «?»
 * la vuelve a abrir, «Enséñame» recorre sus pasos con la frase junto a cada
 * bloque, el «?» trae lo que decía la «i» de cada cabecera (ADR-145 § 2) y
 * la «i» que queda abre y cierra y trae sus líneas.
 *
 * Runs in the `playwright` workspace (`?scope=s:playwright`), never muk-cia.
 * What it writes is the fixture login's own `help_seen` row: it empties it at
 * the start and leaves every card and note seen at the end, as the auth setup
 * left it. Red against an origin without 20261020150000_help_seen.
 */
import { expect, test, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';
import { HELP_SEEN } from './help-seen';

const EMAIL = process.env.PW_TEST_EMAIL ?? '';
const PASSWORD = process.env.PW_TEST_PASSWORD ?? '';
const DESK = '/app/today?scope=s:playwright';
const PLANNER = '/app/planner?scope=s:playwright';
const CONVERSATIONS = '/app/conversations?scope=s:playwright';

async function resetHelp(page: Page) {
  const status = await page.evaluate(async () => (await fetch('/api/me/help', { method: 'DELETE' })).status);
  expect(status, 'help_seen exists on this origin').toBe(200);
}

async function seeAll(page: Page) {
  await page.evaluate(async (keys) => {
    for (const key of keys) {
      await fetch('/api/me/help', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key }),
      });
    }
  }, HELP_SEEN);
}

/** The account menu on screen: your face at the end of the search field (the bar's beside the rail, the island's on a phone). */
const accountMenu = (page: Page) => page.getByRole('button', { name: /^Open account menu/ }).locator('visible=true');
/** The section's «?» is a row of the account menu since ADR-203 § 1. */
async function askHelp(page: Page) {
  await accountMenu(page).click();
  await page.getByRole('menuitem', { name: 'About this section' }).click();
}

const card = (page: Page, section: string) =>
  page.locator(`[data-testid="first-visit-card"][data-section="${section}"]`);

test.describe.configure({ mode: 'serial' });

test.describe('Contextual help (approach A)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  test.afterAll(async ({ browser }) => {
    const page = await browser.newPage();
    await page.goto(DESK);
    await seeAll(page);
    await page.close();
  });

  test('the welcome card shows once', async ({ page }) => {
    await page.goto(DESK);
    await resetHelp(page);
    await page.reload();
    await waitForLoaded(page);

    const desk = card(page, 'desk');
    // A sole personal space waits for what was seen and the start read before it paints (ADR-200).
    await expect(desk).toBeVisible({ timeout: 20_000 });
    await expect(desk.getByRole('heading', { name: 'Today' })).toBeVisible();
    await desk.getByRole('button', { name: 'Got it' }).click();
    await expect(desk).toHaveCount(0);

    await page.reload();
    await waitForLoaded(page);
    // Settled: the dashboard is drawn and the card did not come back. Hoy's
    // title is heard, not seen (ADR-203 § 1): its piece is what paints.
    await expect(page.getByTestId('desk-next').or(page.getByTestId('desk-hollow')).first()).toBeVisible();
    await expect(desk).toHaveCount(0);
  });

  test('the account menu’s «?» brings it back, and «Got it» closes it again', async ({ page }) => {
    await page.goto(DESK);
    await waitForLoaded(page);
    const desk = card(page, 'desk');
    await expect(desk).toHaveCount(0);

    await askHelp(page);
    await expect(desk).toBeVisible();
    await expect(desk.getByRole('heading', { name: 'Today' })).toBeFocused();

    await desk.getByRole('button', { name: 'Got it' }).click();
    await expect(desk).toHaveCount(0);
    // Back to the menu that brings it back.
    await expect(accountMenu(page)).toBeFocused();
  });

  test('«Show me» walks the Planner’s steps and then the card is seen', async ({ page }) => {
    await page.goto(PLANNER);
    await waitForLoaded(page);
    const planner = card(page, 'planner');
    await expect(planner).toBeVisible();

    await planner.getByRole('button', { name: 'Show me' }).click();
    const tour = page.getByRole('dialog');
    await expect(tour).toContainText(/^1\/\d/);
    await expect(page.locator('[data-help-focus]').first()).toBeVisible();
    for (let i = 0; i < 3; i++) {
      const next = tour.getByRole('button', { name: /^(Next|Done)$/ });
      if ((await next.count()) === 0) break;
      await next.click();
    }
    await expect(tour).toHaveCount(0);
    await expect(page.locator('[data-help-focus]')).toHaveCount(0);

    await page.reload();
    await waitForLoaded(page);
    await expect(planner).toHaveCount(0);
  });

  test('«Show me» in Venues sets each step’s words beside its block', async ({ page }) => {
    await page.goto(CONVERSATIONS);
    await waitForLoaded(page);
    const venues = card(page, 'conversations');
    await expect(venues).toBeVisible();

    await venues.getByRole('button', { name: 'Show me' }).click();
    const spot = page.getByRole('dialog');
    await expect(spot).toContainText(/^1\/\d/);
    const block = page.locator('[data-help-focus]').first();
    await expect(block).toBeVisible();
    // Let the smooth scroll settle, then the words sit right under (or over) the block.
    await expect
      .poll(async () => {
        const [b, w] = await Promise.all([block.boundingBox(), spot.boundingBox()]);
        if (!b || !w) return false;
        return w.y >= b.y + b.height - 1 || w.y + w.height <= b.y + 1;
      })
      .toBe(true);

    await page.keyboard.press('Escape');
    await expect(spot).toHaveCount(0);
    await expect(page.locator('[data-help-focus]')).toHaveCount(0);
    await expect(venues).toHaveCount(0);
  });

  test('what each relation means lives in the «?», not beside the filter (ADR-156 § 8)', async ({ page }) => {
    await page.goto(CONVERSATIONS);
    await waitForLoaded(page);
    await expect(page.getByRole('button', { name: 'What is Relation' })).toHaveCount(0);
    await askHelp(page);
    const terms = card(page, 'conversations').getByTestId('help-terms');
    await expect(terms).toContainText('Not this time:');
    await expect(terms).toContainText('Not contacted:');
    await expect(terms).toContainText('the higher one wins');
  });

  test('the «?» gathers what each block is, open, and the heads keep no «i»', async ({ page }) => {
    await page.goto(DESK);
    await waitForLoaded(page);
    // The four lenses carry no «i» in their heads (ADR-145 § 2).
    await expect(page.getByRole('main').locator('.block-head .hint')).toHaveCount(0);

    // By keyboard: the account menu, then its row.
    await accountMenu(page).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: 'About this section' }).focus();
    await page.keyboard.press('Enter');
    const desk = card(page, 'desk');
    const terms = desk.getByTestId('help-terms');
    await expect(terms).toHaveAttribute('open', '');
    await expect(terms).toContainText('Waiting for you');
    await expect(terms).toContainText('to decide');
    await expect(terms).toContainText('What you see');

    await desk.getByRole('button', { name: 'Got it' }).click();
    await expect(desk).toHaveCount(0);
  });
});
