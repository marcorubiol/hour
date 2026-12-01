/**
 * POST /api/mailout { project_id, conversation_ids } → { id, workspace_slug, left_out }:
 * «Escribir a N» desde Conversations (plan § 10). Nunca a una sala con un bolo
 * firme de esta temporada ni en «no esta vez» (C8, ADR-267, `mailoutPickOut`):
 * se quitan antes y `left_out` dice cuántas y por qué. Crea el borrador con el
 * primer dominio verificado del espacio (si hay) y le pone los destinatarios;
 * todo con el JWT de quien escribe (`edit:conversation` en el proyecto). Las
 * conversaciones de otro proyecto, borradas o privadas ajenas: 404.
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { pgGet, pgPostRpc } from '$lib/supabase';
import { parseIds, setScope } from '$lib/server/conversation-overview';
import { loadMailoutRows } from '$lib/server/mailout-list';
import { kindOfType, parseMailoutType } from '$lib/mailout-list';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';
import { MAILOUT_PG_CODES, readBody } from '$lib/server/mailout/route';
import { MailoutCreateSchema, type MailoutItem } from '$lib/mailout';
import type { MailoutEnv } from '$lib/server/mailout';
import { mailoutLeftOut } from '$lib/server/mailout-pick';
import { currentSeason, normalizeStartMonth } from '$lib/season-year';

export const POST: RequestHandler = async ({ request, platform, locals }) => {
  if (!platform?.env) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as MailoutEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return jsonNoStore({ error: 'missing_authorization' }, 401);
  const body = await readBody(request, MailoutCreateSchema);
  if (body instanceof Response) return body;
  try {
    const project = await pgGet<{ workspace_id: string; workspace: { slug: string; season_start_month: number | null } | null }>(env, 'project', jwt, {
      search: { select: 'workspace_id,workspace:workspace_id(slug,season_start_month)', id: `eq.${body.project_id}` },
    });
    const p = project.data[0];
    if (!p?.workspace) return jsonNoStore({ error: 'not_found' }, 404);
    // Who is left out (ADR-267): a firm bolo of this season, or «no esta vez».
    const now = new Date();
    const seasonStart = currentSeason(now, normalizeStartMonth(p.workspace.season_start_month)).start;
    const { out, counts: leftOut } = await mailoutLeftOut(env, jwt, body.conversation_ids, now, seasonStart);
    const conversationIds = body.conversation_ids.filter((id) => !out.has(id));
    if (conversationIds.length === 0) return jsonNoStore({ error: 'nobody_left', left_out: leftOut }, 409);
    const domains = await pgGet<{ id: string }>(env, 'mail_domain', jwt, {
      // El de la difusión: el del público (ADR-173 § 5) no sirve a un envío.
      search: {
        select: 'id',
        workspace_id: `eq.${p.workspace_id}`,
        purpose: 'eq.outreach',
        verified_at: 'not.is.null',
        order: 'created_at.asc',
        limit: '1',
      },
    });
    const created = await pgPostRpc<MailoutItem>(env, 'create_mailout', jwt, {
      p_project_id: body.project_id,
      p_line_id: body.line_id ?? null,
      p_mail_domain_id: domains.data[0]?.id ?? null,
    });
    const m = created.data[0];
    if (!m) return jsonNoStore({ error: 'not_found' }, 404);
    await pgPostRpc(env, 'set_mailout_recipients', jwt, { p_id: m.id, p_conversation_ids: conversationIds });
    return jsonNoStore({ id: m.id, workspace_slug: p.workspace.slug, left_out: leftOut }, 201);
  } catch (err) {
    return pgErrorResponse(err, { route: 'POST /api/mailout', requestId: locals.requestId }, { codes: MAILOUT_PG_CODES });
  }
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /api/mailout?project_ids=&workspace_ids= → { items }: los envíos que
 * salieron en el alcance (los 10 últimos), para el filtro Envío de la lista
 * (plan de la lista § 5). Lo que lee quien llama (`mailout_select`): un envío
 * cuyos destinatarios son todos privadas ajenas no sale.
 *
 * Con `list=1` (la vista Envíos, ADR-176): los dos tipos, borradores
 * incluidos, `tipo=todos|difusion|invitaciones`, `offset` (páginas de 20) y
 * `audience_workspace_ids` (las invitaciones de esos espacios aunque el
 * alcance sea un proyecto), con destinatarios y cifras → { items, total }.
 */
export const GET: RequestHandler = async ({ request, url, platform, locals }) => {
  if (!platform?.env) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as MailoutEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return jsonNoStore({ error: 'missing_authorization' }, 401);
  const ids = (key: string) =>
    (url.searchParams.get(key) ?? '')
      .split(',')
      .map((x) => x.trim())
      .filter((x) => UUID.test(x));
  if (url.searchParams.get('list') === '1') {
    const offset = Math.min(Math.max(Math.trunc(Number(url.searchParams.get('offset')) || 0), 0), 10_000);
    try {
      const body = await loadMailoutRows(
        env,
        jwt,
        { projectIds: parseIds(url.searchParams.get('project_ids')), workspaceIds: parseIds(url.searchParams.get('workspace_ids')) },
        {
          kind: kindOfType(parseMailoutType(url.searchParams.get('tipo'))),
          offset,
          audienceWorkspaceIds: parseIds(url.searchParams.get('audience_workspace_ids')),
        },
      );
      return jsonNoStore(body);
    } catch (err) {
      return pgErrorResponse(err, { route: 'GET /api/mailout?list=1', requestId: locals.requestId });
    }
  }
  const search = new URLSearchParams({
    select: 'id,project_id,subject,queued_at',
    status: 'in.(queued,sending,paused,done)',
    // El filtro Envío es de la difusión: una invitación no filtra conversaciones así.
    kind: 'eq.outreach',
    order: 'queued_at.desc.nullslast',
    limit: '10',
  });
  setScope(search, ids('project_ids'), ids('workspace_ids'));
  try {
    const { data } = await pgGet<MailoutOption>(env, 'mailout', jwt, { search });
    return jsonNoStore({ items: data });
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/mailout', requestId: locals.requestId });
  }
};

/** Un envío del filtro (`MailoutOption` en la pantalla). */
interface MailoutOption {
  id: string;
  project_id: string;
  subject: string | null;
  queued_at: string | null;
}
