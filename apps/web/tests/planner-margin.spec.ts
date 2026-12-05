import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';
import { forgetConversationsRpc } from './forget';

/**
 * ADR-138 § 6, the Planner's margin (plan § 8.4, phase E3).
 *
 * Lo que fija:
 *   - la Agenda y el Día dicen en el margen del día abierto el próximo paso
 *     de una conversación y una tarea con fecha, y cada línea abre su sitio;
 *     la conversación no se dibuja en la rejilla ni en las líneas de la
 *     Agenda (ADR-332 § 4: el margen solo existe con algo abierto);
 *   - el Mes dice un número en ese día, que abre el Día; la Temporada, igual;
 *   - desde la conversación, «Ver en el Planner» abre la Agenda con el
 *     proyecto fijado.
 *
 * En el espacio `playwright`, en `zzz-e2e-collab`, con una conversación y una
 * tarea del propio spec (nunca `muk-cia`). Autolimpiante: las borra al acabar.
 *
 * Contra un origen desplegado (PW_BASE_URL) o `vite dev` con su Supabase;
 * nunca contra `vite preview`.
 */

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
const VENUE = `E2E Margen ${RUN}`;
const TASK = `ZZZ E2E Tarea margen ${RUN}`;

type Helpers = typeof import('./rls/_helpers');
const one = <T>(d: T | T[] | null): T => (Array.isArray(d) ? d[0] : d)!;

/** Two days from today, in the local calendar (browser and runner share it). */
function stepDay(): string {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

test.describe('el margen del Planner (ADR-138 § 6)', () => {
  test.skip(!EMAIL || !PASSWORD || !process.env.PUBLIC_SUPABASE_URL, 'Set PW_TEST_* and PUBLIC_SUPABASE_*.');
  test.describe.configure({ mode: 'serial' });

  let h: Helpers;
  let jwt = '';
  let convId = '';
  let projectId = '';
  let taskId = '';
  const day = stepDay();

  test.beforeAll(async () => {
    test.setTimeout(60_000);
    h = await import('./rls/_helpers');
    jwt = await h.login(EMAIL!, PASSWORD!);
    const project = await h.pgGet<{ id: string; workspace_id: string }>(
      'project',
      jwt,
      new URLSearchParams({ slug: 'eq.zzz-e2e-collab', select: 'id,workspace_id' }),
    );
    projectId = project.rows[0].id;
    const conv = await h.pgRpc<{ id: string }>('create_conversation', jwt, {
      p_project_id: projectId,
      p_organization_name: VENUE,
      p_full_name: `${VENUE} contacto`,
      p_email: `e2e-margen-${RUN}@example.test`,
    });
    expect(conv.status, conv.error).toBe(200);
    convId = one(conv.data).id;
    const patch = await h.pgPatch(
      'conversation',
      jwt,
      { private_to: null, next_action_at: day, next_action_note: 'margen' },
      new URLSearchParams({ id: `eq.${convId}` }),
    );
    expect(patch.status).toBeLessThan(300);
    expect(patch.rows, "the next step was written").toHaveLength(1);
    // Tasks are written by RPC only (ADR-048): the direct INSERT is closed.
    const task = await h.pgRpc<{ id: string }>('create_task', jwt, {
      p_title: TASK,
      p_note: null,
      p_due_at: day,
      p_from_at: null,
      p_lead_days: null,
      p_workspace_id: null,
      p_project_id: projectId,
      p_line_id: null,
      p_performance_id: null,
      p_conversation_id: null,
    });
    expect(task.status, task.error).toBe(200);
    taskId = one(task.data).id;
  });

  test.afterAll(async () => {
    if (!h) return;
    if (convId) await forgetConversationsRpc(h, jwt, [convId]);
    if (taskId) await h.pgRpc('delete_task', jwt, { p_task_id: taskId });
  });

  async function open(page: Page, url: string) {
    await page.goto(url);
    await waitForLoaded(page);
  }

  /** The day the address names, open in place in the Agenda (ADR-249, ADR-332 § 4). */
  const openDay = (page: Page, iso: string) => page.locator(`[data-testid="day-open"][data-day="${iso}"]`);

  test('la Agenda dice el paso en el margen del día abierto, y la conversación no entra en la rejilla', async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, `/app/planner?view=agenda&d=${day}&scope=s:playwright`);
    const theDay = openDay(page, day);
    await expect(theDay).toBeVisible({ timeout: 15_000 });
    const steps = theDay.getByTestId('planner-steps');
    await expect(steps).toContainText(VENUE, { timeout: 15_000 });
    await expect(steps).toContainText(TASK);
    await expect(steps.getByRole('link', { name: new RegExp(VENUE) })).toHaveAttribute(
      'href',
      new RegExp(`/conversation/${convId}$`),
    );
    // The steps ride in the open day's foot; its boxes (the day's grid) do not draw the conversation.
    await expect(theDay.getByTestId('day-open-row').filter({ hasText: VENUE })).toHaveCount(0);
    // Folded, the margin goes with it (ADR-332 § 4): the list's rows and lines never carry the step.
    await theDay.getByTestId('day-open-close').click();
    await expect(openDay(page, day)).toHaveCount(0);
    await expect(page.locator('.ag [data-testid="planner-steps"]')).toHaveCount(0);
    await expect(
      page.locator('.ag').locator('[data-testid="agenda-row"], [data-testid="agenda-line"], [data-testid="agenda-tour-line"]').filter({ hasText: VENUE }),
    ).toHaveCount(0);
  });

  test('el Día lo dice en su pie, y la línea abre la conversación', async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, `/app/planner?view=day&d=${day}&scope=s:playwright`);
    // The Day opens in place, in its card (ADR-251): its foot says it.
    const steps = page.locator(`[data-testid="day-open"][data-day="${day}"]`).getByTestId('planner-steps');
    await expect(steps).toContainText(VENUE, { timeout: 15_000 });
    await steps.getByRole('link', { name: new RegExp(VENUE) }).click();
    // It opens in the vistazo over the drawing (ADR-139 p1), and the address says which.
    await expect(page.getByTestId('peek')).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(new RegExp(`peek=conversation%2F[^&]+%2F${convId}`));
  });

  test('el Mes ya no cuenta pasos: son de la Agenda y de Hoy (tarea 165)', async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, `/app/planner?view=month&ym=${day.slice(0, 7)}&scope=s:playwright`);
    await expect(page.locator(`.cal__day[data-day="${day}"]`)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('month-steps')).toHaveCount(0);
  });

  test('desde la conversación, «Ver en el Planner» abre la Agenda con el proyecto fijado', async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, `/app/playwright/conversation/${convId}`);
    // The link lives in the conversation's details (ADR-184): a column beside the thread on a
    // wide record, or opened over it with «Details» in the head.
    const details = page.getByTestId('conversation-who');
    await expect(details.or(page.getByTestId('record-details'))).toBeVisible({ timeout: 30_000 });
    if (await details.isVisible()) await details.click();
    const link = page.getByTestId('conversation-planner');
    await expect(link).toHaveAttribute('href', `/app/planner?view=agenda&scope=p:${projectId}`);
    await link.click();
    // A client navigation into a Planner not loaded yet in this page: the
    // address changes only when its code and load have arrived, which against
    // production has taken longer than the 5 s of an expect (2026-11-11). It
    // waits on the test's own budget, as `waitForLoaded` does.
    await page.waitForURL(/view=agenda/, { timeout: 0 });
    // The shell applies the pin and writes it back in its own form.
    await expect(page).toHaveURL(/scope=p:/);
    await waitForLoaded(page);
    // Without a bolo the book opens on today, and its first stretch is this
    // month: on the month's last two days the step lies past it.
    test.skip(day.slice(0, 7) !== new Date().toISOString().slice(0, 7), 'the step falls in next month');
    // The step is in the day's margin, which exists with the day open: the address opens it.
    await page.goto(`${page.url()}&d=${day}`);
    await waitForLoaded(page);
    await expect(openDay(page, day).getByTestId('planner-steps')).toContainText(VENUE, { timeout: 15_000 });
  });
});
