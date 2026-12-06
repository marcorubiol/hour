import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * E2E: line detail as a stack of modules (ADR-056): create a line through
 * the template picker (⌘K action), assert its kind's module stack renders in
 * its fixed order with no way to add, remove or move one (ADR-166), capture
 * a contact from the line's Conversations module (line_id auto-assigned),
 * register+remove a material.
 *
 * The fixture LINE is STABLE and reused across runs — lines have no
 * delete path (no DELETE policy; ADR-048 forbids soft-delete by PATCH),
 * so the first run creates it through the picker (that IS the coverage)
 * and later runs assert against it. Everything else self-cleans.
 *
 * Scoping (ADR-052 discipline): every API read/sweep is bound to the
 * playwright workspace fixtures + zzz prefixes. The real muk-cia data —
 * including difusion-2026-27 — is never touched.
 */

const LINE_NAME = 'ZZZ E2E Modules';
const CONTACT_NAME = 'ZZZ E2E Line Contact';
const CONTACT_EMAIL = 'zzz-e2e-line-contact@zerotour.test';

/**
 * The session arrives from the shared storageState (tests/auth.setup.ts), so
 * there is no sign-in here — but findFixtureLine() fetches relative URLs from
 * inside the page, and about:blank has no origin to resolve them against.
 * Land on a real page first.
 */
async function openApp(page: Page) {
  // ADR-067: the Desk is space-less. Any real page will do — this only has
  // to give the context an origin.
  await page.goto('/app/today');
}

type LineRow = { id: string; slug: string | null; name: string };

/** The stable fixture line, if a previous run already created it. */
async function findFixtureLine(page: Page): Promise<LineRow | null> {
  return page.evaluate(async ({ name }) => {
    const ws = await fetch('/api/workspaces');
    const wsId = ((await ws.json()) as { items: { id: string; slug: string }[] }).items.find(
      (w) => w.slug === 'playwright',
    )?.id;
    if (!wsId) return null;
    const res = await fetch(`/api/lines?workspace_ids=${wsId}&status=any`);
    const items = ((await res.json()) as { items: LineRow[] }).items;
    return items.find((l) => l.name === name) ?? null;
  }, { name: LINE_NAME }) as Promise<LineRow | null>;
}

test.describe.configure({ mode: 'serial' });

test.describe('line detail: the kind\'s modules', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  test('template picker creates the line (first run) and the stack renders', async ({ page }) => {
    test.setTimeout(120_000);
    await openApp(page);

    let line = await findFixtureLine(page);

    if (!line) {
      // Create through the picker: ⌘K → New line… → Booking template.
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
      await page.getByRole('option', { name: /New line…/ }).click();
      const dialog = page.locator('dialog[open]');
      await expect(dialog).toBeVisible();
      await dialog.getByRole('radio', { name: /Booking/ }).click();
      await dialog.getByLabel('Show').selectOption({ label: 'ZZZ e2e collab' });
      await dialog.getByLabel('Name').fill(LINE_NAME);
      await dialog.getByRole('button', { name: /create/i }).click();
      await page.waitForURL(/\/line\//, { timeout: 15_000 });
    } else {
      await page.goto(`/app/playwright/project/zzz-e2e-collab/line/${line.slug ?? line.id}`);
      await waitForLoaded(page);
    }

    // The campaign kind's stack, in its fixed order (ADR-166).
    await expect(page.getByRole('heading', { name: LINE_NAME })).toBeVisible({ timeout: 15_000 });
    const order = ['conversations', 'planner', 'tasks', 'materials', 'notes'];
    for (const key of order) await expect(page.locator(`#mod-${key}`)).toBeVisible();
    await expect(page.locator('.line-detail__module')).toHaveCount(order.length);
    expect(await page.locator('.line-detail__module').evaluateAll((els) => els.map((e) => e.id))).toEqual(
      order.map((k) => `mod-${k}`),
    );
    // Nothing composes the stack any more.
    await expect(page.getByRole('button', { name: /add module/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /module actions/i })).toHaveCount(0);

    line = await findFixtureLine(page);
    expect(line, 'fixture line resolvable through /api/lines').not.toBeNull();
  });

  test('line-context contact capture auto-assigns line_id, then self-cleans', async ({ page }) => {
    test.setTimeout(120_000);
    await openApp(page);
    const line = await findFixtureLine(page);
    expect(line).not.toBeNull();
    await page.goto(`/app/playwright/project/zzz-e2e-collab/line/${line!.slug ?? line!.id}`);

    // Crash recovery: soft-delete a leftover fixture conversation.
    await page.evaluate(async ({ email, lineId }) => {
      const list = await fetch(`/api/conversations?line_id=${lineId}`);
      const items = (
        (await list.json()) as { items: { id: string; person: { email: string | null } | null }[] }
      ).items.filter((i) => i.person?.email === email);
      for (const i of items) {
        await fetch(`/api/conversations/${i.id}`, { method: 'DELETE' });
      }
    }, { email: CONTACT_EMAIL, lineId: line!.id });

    // Capture from the module (tarea 135): the shell's one «Add conversation»,
    // opened with this project and this line already checked.
    await page.locator('#mod-conversations').getByRole('button', { name: '+ conversation' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog.getByLabel('ZZZ e2e collab')).toBeChecked();
    await dialog.getByLabel('Full name').fill(CONTACT_NAME);
    await dialog.getByLabel('Email').fill(CONTACT_EMAIL);
    // A next step long past: the line's «Falta» names it (ADR-139 § 2). It
    // lives folded under «More».
    await dialog.getByRole('button', { name: /^More/ }).click();
    await dialog.getByLabel('Next step', { exact: true }).fill('2020-01-06');
    await dialog.getByRole('button', { name: 'Add conversation' }).click();
    await expect(dialog).not.toBeVisible({ timeout: 10_000 });

    await expect(page.locator('#mod-conversations')).toContainText(CONTACT_NAME, { timeout: 10_000 });
    const missing = page.getByTestId('record-missing');
    await expect(missing).toContainText('Next step overdue', { timeout: 10_000 });
    await expect(missing.getByRole('link', { name: 'open' }).first()).toHaveAttribute('href', /\/app\/playwright\/conversation\//);

    // Verify the line assignment through the API, then self-clean.
    const check = await page.evaluate(async ({ email, lineId }) => {
      const list = await fetch(`/api/conversations?line_id=${lineId}`);
      const items = (
        (await list.json()) as {
          items: { id: string; line_id: string | null; person: { email: string | null } | null }[];
        }
      ).items;
      const mine = items.find((i) => i.person?.email === email);
      if (!mine) return { found: false as const };
      const del = await fetch(`/api/conversations/${mine.id}`, { method: 'DELETE' });
      return { found: true as const, lineId: mine.line_id, delStatus: del.status };
    }, { email: CONTACT_EMAIL, lineId: line!.id });

    expect(check.found).toBe(true);
    if (check.found) {
      expect(check.lineId).toBe(line!.id);
      expect(check.delStatus).toBe(204);
    }
  });

  test('materials register + remove', async ({ page }) => {
    test.setTimeout(120_000);
    await openApp(page);
    const line = await findFixtureLine(page);
    expect(line).not.toBeNull();

    await page.goto(`/app/playwright/project/zzz-e2e-collab/line/${line!.slug ?? line!.id}`);

    // Materials: register a link, see the row, remove it.
    await page
      .locator('#mod-materials')
      .getByRole('button', { name: '+ material' })
      .click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByLabel(/kind/i).selectOption({ label: 'Dossier' });
    await dialog.getByLabel(/url|link/i).fill('https://example.test/zzz-e2e-dossier.pdf');
    await dialog.getByRole('button', { name: /^(log|register|create|add)\b/i }).click();
    await expect(dialog).not.toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#mod-materials')).toContainText('Dossier', { timeout: 10_000 });

    // Remove it (self-clean) via the row menu.
    await page.locator('#mod-materials tbody tr').first().getByRole('button').last().click();
    await page.getByRole('menuitem', { name: /remove/i }).click();
    await expect(page.locator('#mod-materials tbody tr')).toHaveCount(0, { timeout: 10_000 });
  });
});
