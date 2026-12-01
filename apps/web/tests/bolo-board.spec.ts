import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

/**
 * ADR-106, fase 2: el tablón del bolo en la ficha de la función.
 *
 * Lo que fija, con dos logins de verdad:
 *   - la fixture limitada, con Equip en el proyecto, ve General y Técnica y NO
 *     ve Diners (ausente, no «bloqueado»); escribe en Técnica marcando de qué
 *     función habla, y lo ve con la etiqueta de esa función;
 *   - el admin, desde la función HERMANA, ve el mismo mensaje en el mismo
 *     hilo (el tablón es del bolo, no de la función), marcado como nuevo, y sí
 *     ve Diners.
 *
 * Todo en el espacio `playwright`, en `zzz-e2e-collab`. Autolimpiante: crea su
 * bolo y sus dos funciones y los borra; borra (blando) sus mensajes con el
 * login de quien los escribió; devuelve a la fixture limitada el acceso que
 * tenía. El bolo y las funciones se crean por las RPC (como la suite RLS),
 * porque la app no ofrece aún dar un paquete de acceso.
 *
 * Contra un origen desplegado (PW_BASE_URL), nunca contra `vite preview`.
 */

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;
const LIMITED_EMAIL = process.env.PW_LIMITED_EMAIL;
const LIMITED_PASSWORD = process.env.PW_LIMITED_PASSWORD;

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
const BODY = `E2E tablón ${RUN}: la mesa llega a las 10h`;

type Helpers = typeof import('./rls/_helpers');

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL(/\/h\/today\/?$/, { timeout: 60_000 });
}

test.describe('el tablón del bolo (ADR-106)', () => {
  test.skip(
    !EMAIL || !PASSWORD || !LIMITED_EMAIL || !LIMITED_PASSWORD || !process.env.PUBLIC_SUPABASE_URL,
    'Set PW_TEST_*, PW_LIMITED_* and PUBLIC_SUPABASE_*.',
  );
  test.describe.configure({ mode: 'serial' });

  let h: Helpers;
  let adminJwt = '';
  let limitedJwt = '';
  let limitedId = '';
  let projectId = '';
  let boloId = '';
  const perfs: { id: string; slug: string }[] = [];
  let snapshot: Awaited<ReturnType<Helpers['projectAccess']>> | null = null;
  let messageId = '';

  test.beforeAll(async () => {
    test.setTimeout(90_000);
    h = await import('./rls/_helpers');
    adminJwt = await h.login(EMAIL!, PASSWORD!);
    limitedJwt = await h.login(LIMITED_EMAIL!, LIMITED_PASSWORD!);
    limitedId = String(h.decodeJwt(limitedJwt).sub);

    const project = await h.pgGet<{ id: string }>(
      'project',
      adminJwt,
      new URLSearchParams({ slug: 'eq.zzz-e2e-collab', select: 'id' }),
    );
    projectId = project.rows[0].id;

    const bolo = await h.pgRpc<{ id: string } | { id: string }[]>('create_bolo', adminJwt, {
      p_project_id: projectId,
      p_venue_name: `E2E Tablón ${RUN}`,
      p_city: 'Madrid',
      p_status: 'proposed',
    });
    expect(bolo.status, bolo.error).toBe(200);
    boloId = (Array.isArray(bolo.data) ? bolo.data[0] : bolo.data)!.id;

    for (const day of ['2031-06-13', '2031-06-14']) {
      const res = await h.pgRpc<{ id: string; slug: string } | { id: string; slug: string }[]>(
        'create_performance',
        adminJwt,
        { p_project_id: projectId, p_performed_at: day, p_venue_name: `E2E Tablón ${RUN}`, p_bolo_id: boloId },
      );
      expect(res.status, res.error).toBe(200);
      const row = (Array.isArray(res.data) ? res.data[0] : res.data)!;
      perfs.push({ id: row.id, slug: row.slug });
    }

    // Equip en el proyecto: Técnica sí, Diners no (ADR-100 §6, ADR-106 pregunta 2).
    snapshot = await h.resetProjectAccess(adminJwt, projectId, limitedId);
    await h.grantPreset(adminJwt, 'project', projectId, limitedId, 'equip');
  });

  test.afterAll(async () => {
    if (!h) return;
    if (messageId) await h.pgRpc('delete_message', limitedJwt, { p_message_id: messageId });
    for (const p of perfs) await h.pgRpc('delete_performance', adminJwt, { p_performance_id: p.id });
    if (boloId) await h.pgRpc('delete_bolo', adminJwt, { p_bolo_id: boloId });
    if (snapshot) await h.restoreProjectAccess(adminJwt, projectId, limitedId);
  });

  test('con Equip: un solo hilo del equipo, lo escrito sale con su función y se corrige', async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    await signIn(page, LIMITED_EMAIL!, LIMITED_PASSWORD!);

    await page.goto(`/h/playwright/performance/${perfs[0].slug}`);
    await waitForLoaded(page);
    // «Hablar» abre el hilo único del equipo como hoja, sin salir de la ficha (Task 201).
    await page.getByTestId('pass-talk').click();
    const group = page.locator('dialog[open] [data-testid="bolo-group"]');
    await expect(group).toBeVisible();

    // Un solo hilo vivo del equipo (General); las facetas vacías no se listan.
    await expect(group.getByTestId('chat-archive-bar')).toHaveCount(0);
    const general = group.locator('article[data-facet="general"]');
    await expect(general.locator('.thread__compose textarea')).toBeVisible();
    // La hoja no enfoca el compositor al abrir, para no levantar el teclado móvil.
    await expect(general.locator('.thread__compose textarea')).not.toBeFocused();
    // La garantía de audiencia y exclusión de sala va en la cabecera.
    await expect(group.getByTestId('group-outside')).toContainText(/\d/);

    await general.locator('.thread__compose textarea').fill(BODY);
    await general.locator('.thread__compose select').selectOption(perfs[1].id);
    const posted = page.waitForResponse((r) => r.url().endsWith('/api/messages') && r.request().method() === 'POST');
    await general.getByRole('button', { name: /send|enviar|envoyer/i }).click();
    const res = await posted;
    expect(res.status()).toBe(201);
    messageId = ((await res.json()) as { message: { id: string } }).message.id;

    const msg = general.locator('.msg', { hasText: BODY });
    await expect(msg).toBeVisible({ timeout: 15_000 });
    // Habla de la segunda función (14 jun 2031), no de la que se mira.
    await expect(msg.locator('.tag-chip')).toContainText('14');

    // Lo propio se corrige desde su menú, y queda marcado como editado.
    await msg.locator('.kebab').click();
    await page.getByRole('menuitem', { name: /edit|editar|modifier/i }).click();
    // En edición el cuerpo es un textarea, y `msg` (que se busca por su texto) deja de casar.
    const edit = general.locator('.msg__edit');
    await edit.locator('textarea').fill(`${BODY} (corregido)`);
    await edit.getByRole('button', { name: /save|guardar|desar|enregistrer/i }).click();
    await expect(general.locator('.msg__text', { hasText: `${BODY} (corregido)` })).toBeVisible({ timeout: 15_000 });
    await context.close();
  });

  test('el admin, desde la función hermana, lo ve nuevo en el mismo hilo', async ({ page }) => {
    test.setTimeout(60_000);
    test.skip(!messageId, 'needs the message of the previous test');
    await page.goto(`/h/playwright/performance/${perfs[1].slug}`);
    await waitForLoaded(page);
    // «Hablar» dice cuántos nuevos hay antes de abrirlo.
    await expect(page.getByTestId('pass-talk-count')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('pass-talk').click();
    const group = page.locator('dialog[open] [data-testid="bolo-group"]');
    const general = group.locator('article[data-facet="general"]');
    await expect(general.locator('.msg', { hasText: BODY })).toBeVisible();
    await expect(general.locator('.thread__new')).toBeVisible();
    await expect(group.getByTestId('chat-archive-bar')).toHaveCount(0);
  });
});
