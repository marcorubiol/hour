import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;
const SB_URL = process.env.PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

/**
 * E2E: «Import chat» (128, ADR-189), the WhatsApp «Export chat» brought into
 * Zerø Tour.
 *
 * THE SUITE OWNS ITS ROW (see conversation-write.spec.ts): a fixture person
 * in the `playwright` workspace, project zzz-e2e-collab, created and
 * soft-deleted here. The conversation comes back from the dead with what it
 * had, and the API cannot delete what an import writes (phase 1), so with the
 * service key the spec purges, before and after, the fixture's WhatsApp
 * events and the chats named after the fixture (their messages and placements
 * go with them): nothing piles up in `playwright`. Every screen check also
 * filters by this run's mark.
 *
 * 1. `?importar` (the iPhone shortcut) opens the sheet; a .txt in the
 *    iPhone format is read on the device; the other author is matched to
 *    the person by name; «You in this chat» picks the importer; the only
 *    candidate conversation takes the burst; «Import» waits out «Undo» and
 *    writes WhatsApp events with the text, inbound and outbound.
 * 2. The same file again: nothing new, nothing to import.
 * 3. «Undo» writes nothing.
 */

const NAME = 'ZZZ E2E WhatsApp';
const PERSON_EMAIL = 'zzz-e2e-whatsapp@zerotour.test';
const ME = 'ZZZ Me';

type Live = { id: string; person: { email: string | null } | null };
type Ev = { source: string; direction: string | null; body: string | null; via: string | null; sender?: string | null; occurred_at?: string; recorded_at?: string };

async function fixtureProjectId(page: Page): Promise<string> {
  return await page.evaluate(async (): Promise<string> => {
    type Ws = { id: string; slug: string };
    type Pr = { id: string; slug: string; workspace_id: string };
    const ws = ((await fetch('/api/workspaces').then((r) => r.json())) as { items: Ws[] }).items.find((w) => w.slug === 'playwright');
    if (!ws) throw new Error('no fixture workspace');
    const pr = ((await fetch('/api/projects?status=active').then((r) => r.json())) as { items: Pr[] }).items.find(
      (p) => p.workspace_id === ws.id && p.slug === 'zzz-e2e-collab',
    );
    if (!pr) throw new Error('no fixture project');
    return pr.id;
  });
}

async function liveConversations(page: Page): Promise<Live[]> {
  return await page.evaluate(
    async ({ name, email }) => {
      const res = await fetch(`/api/conversations?q=${encodeURIComponent(name)}`);
      return ((await res.json()) as { items: Live[] }).items.filter((i) => i.person?.email === email);
    },
    { name: NAME, email: PERSON_EMAIL },
  );
}

async function clean(page: Page) {
  const live = await liveConversations(page);
  await page.evaluate(async (ids) => {
    for (const id of ids) await fetch(`/api/conversations/${id}`, { method: 'DELETE' });
  }, live.map((c) => c.id));
}

async function serviceDelete(path: string): Promise<void> {
  const res = await fetch(new URL(`/rest/v1/${path}`, SB_URL), {
    method: 'DELETE',
    headers: { apikey: SERVICE_KEY!, Authorization: `Bearer ${SERVICE_KEY}` },
  });
  if (!res.ok) throw new Error(`DELETE ${path} ${res.status}: ${await res.text()}`);
}

/**
 * What imports of this fixture left: its WhatsApp events, then its chats
 * (named after the file, «WhatsApp Chat with NAME»), whose members, messages
 * and placements go with them (ON DELETE CASCADE).
 */
async function purge(page: Page, conversationId: string) {
  const ws = await page.evaluate(async () => {
    type Ws = { id: string; slug: string };
    return ((await fetch('/api/workspaces').then((r) => r.json())) as { items: Ws[] }).items.find((w) => w.slug === 'playwright')?.id;
  });
  if (!ws) throw new Error('no fixture workspace');
  await serviceDelete(`conversation_event?conversation_id=eq.${conversationId}&source=eq.whatsapp`);
  await serviceDelete(`channel_chat?workspace_id=eq.${ws}&title=eq.${encodeURIComponent(NAME)}`);
}

async function events(page: Page, id: string): Promise<Ev[]> {
  return await page.evaluate(async (id) => {
    const res = await fetch(`/api/conversations/${id}/events`);
    return ((await res.json()) as { items: Ev[] }).items;
  }, id);
}

/** An iPhone export of today, a few minutes ago, with this run's mark in every text and file name. */
function exportText(mark: string): string {
  const now = new Date();
  const at = (minAgo: number) => {
    const d = new Date(now.getTime() - minAgo * 60_000);
    const p = (n: number) => String(n).padStart(2, '0');
    return `[${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(2)}, ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}]`;
  };
  return [
    `${at(30)} ${NAME}: E2E ${mark}: do you have dates in May?`,
    `${at(25)} ${ME}: E2E ${mark}: yes, 12 to 16 May.`,
    // An attached file named with the mark: the attachment line can be found by it.
    `${at(24)} ${NAME}: ‎<attached: 00000012-Rider-${mark}.pdf>`,
  ].join('\n');
}

/**
 * `text` se genera UNA vez por prueba (`exportText`): las horas salen de
 * «ahora», y regenerarlo para la segunda importación movía los minutos, con
 * huellas nuevas y «Import (3)» otra vez (rojo del 2026-11-08).
 */
async function openSheet(page: Page, text: string) {
  await page.goto('/app/conversations?importar');
  await waitForLoaded(page);
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByTestId('wa-import-drop')).toBeVisible({ timeout: 20_000 });
  await dialog.getByTestId('wa-import-file').setInputFiles({
    name: `WhatsApp Chat with ${NAME}.txt`,
    mimeType: 'text/plain',
    buffer: Buffer.from(text, 'utf8'),
  });
  await expect(dialog.getByTestId('wa-import-summary')).toBeVisible();
  // The context round trip (who is who, what is known) on a cold origin.
  await expect(dialog.getByText('Who is who')).toBeVisible({ timeout: 20_000 });
  await dialog.getByLabel('You in this chat').selectOption({ label: ME });
  return dialog;
}

test.describe('import a WhatsApp chat', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');
  test.skip(!SB_URL || !SERVICE_KEY, 'What an import writes is purged with the service key (.env).');

  test('imports into the only candidate, says it is imported, and a second import adds nothing', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/app/conversations');
    await waitForLoaded(page);
    await clean(page);
    const projectId = await fixtureProjectId(page);
    const created = await page.evaluate(
      async ({ projectId, name, email }) => {
        const res = await fetch('/api/conversations', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ project_id: projectId, person: { full_name: name, email } }),
        });
        return ((await res.json()) as { conversation: { id: string } }).conversation.id;
      },
      { projectId, name: NAME, email: PERSON_EMAIL },
    );
    await purge(page, created);
    const mark = Date.now().toString(36);
    const text = exportText(mark);

    try {
      const dialog = await openSheet(page, text);
      await expect(dialog.getByLabel(`«${NAME}» is`)).toHaveValue(/.+/);
      const sites = dialog.getByTestId('wa-import-sites');
      await expect(sites).toContainText('messages: 3');
      await dialog.getByRole('button', { name: 'Import (3)' }).click();
      await expect(dialog).not.toBeVisible();
      await expect(page.locator('.toast', { hasText: 'Messages imported: 3.' })).toBeVisible();

      // It writes once «Undo» runs out. The fixture conversation comes back
      // from the dead WITH the events of earlier runs (create resurrects it),
      // so only this run counts: the two texts carry its mark, and the photo
      // was written in the same call (same `recorded_at`). Counting every
      // WhatsApp event passed at once on the 3 of the run before, read their
      // August date and closed the page before this import wrote (2026-11-08).
      const mine = async () => {
        const all = (await events(page, created)).filter((e) => e.source === 'whatsapp');
        const stamp = all.find((e) => e.body?.includes(mark))?.recorded_at;
        return stamp ? all.filter((e) => e.recorded_at === stamp) : [];
      };
      await expect.poll(async () => (await mine()).length, { timeout: 20_000 }).toBe(3);
      const evs = await mine();
      expect(evs.find((e) => e.body?.includes(`${mark}: do you have dates in May?`))).toMatchObject({ direction: 'inbound', via: 'whatsapp', sender: NAME });
      expect(evs.find((e) => e.body?.includes(`${mark}: yes, 12 to 16 May.`))).toMatchObject({ direction: 'outbound' });
      // Día/mes de un iPhone leído en un navegador en inglés: hoy, no el mes y el día cambiados.
      const when = evs[0]?.occurred_at ?? '';
      expect(Math.abs(Date.parse(when) - Date.now())).toBeLessThan(2 * 3_600_000);

      await page.goto(`/app/playwright/conversation/${created}`);
      await expect(page.getByTestId('thread-logged').filter({ hasText: `${mark}: do you have dates in May?` })).toContainText('imported');
      await expect(page.getByTestId('thread-attachments').filter({ hasText: `Rider-${mark}.pdf` })).toContainText('Document');

      // The same file again: everything is already there.
      const again = await openSheet(page, text);
      await expect(again.getByTestId('wa-import-known')).toContainText('Already in Zerø Tour: 3');
      await expect(again.getByText('Nothing new')).toBeVisible();
      await expect(again.getByRole('button', { name: 'Import (0)' })).toBeDisabled();
    } finally {
      await clean(page);
      await purge(page, created);
    }
  });

  test('Undo writes nothing', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/app/conversations');
    await waitForLoaded(page);
    await clean(page);
    const projectId = await fixtureProjectId(page);
    const created = await page.evaluate(
      async ({ projectId, name, email }) => {
        const res = await fetch('/api/conversations', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ project_id: projectId, person: { full_name: name, email } }),
        });
        return ((await res.json()) as { conversation: { id: string } }).conversation.id;
      },
      { projectId, name: NAME, email: PERSON_EMAIL },
    );
    await purge(page, created);
    const mark = `undo-${Date.now().toString(36)}`;

    try {
      const dialog = await openSheet(page, exportText(mark));
      await dialog.getByRole('button', { name: 'Import (3)' }).click();
      const toast = page.locator('.toast', { hasText: 'Messages imported: 3.' });
      await toast.getByRole('button', { name: 'Undo' }).click();
      await page.waitForTimeout(8_000);
      const evs = (await events(page, created)).filter((e) => e.body?.includes(mark));
      expect(evs).toHaveLength(0);
    } finally {
      await clean(page);
      await purge(page, created);
    }
  });
});
