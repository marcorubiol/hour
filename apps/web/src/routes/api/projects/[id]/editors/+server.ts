/**
 * Quién edita un espectáculo (229, ADR-334).
 *
 *   GET  → `project_editors`: quién lo edita, si quien llama puede editarlo y
 *          si puede dar o quitar el derecho (404 si no ve el espectáculo).
 *   POST → `set_project_editor`: da Coordinació o Direcció a un miembro del
 *          espacio, o lo quita bajándolo a Equip. Sólo el admin o quien tiene
 *          Direcció en el espectáculo; el techo del delegante lo pone la RPC.
 *
 * Auth: Bearer JWT (o la cookie de sesión). Toda la puerta es la RPC.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { PostgrestError, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';
import type { ProjectEditors } from '$lib/project-editors';

const UUID = v.pipe(v.string(), v.uuid());
const SetBody = v.object({
  user_id: UUID,
  preset: v.picklist(['coordinacio', 'direccio', 'equip']),
});

function context(request: Request, platform: App.Platform | undefined, id: string | undefined) {
  if (!platform?.env) return { ok: false, response: jsonNoStore({ error: 'platform_unavailable' }, 500) } as const;
  const jwt = extractAccessToken(request);
  if (!jwt) return { ok: false, response: jsonNoStore({ error: 'missing_authorization' }, 401) } as const;
  const parsedId = v.safeParse(UUID, id ?? '');
  if (!parsedId.success) return { ok: false, response: jsonNoStore({ error: 'invalid_id' }, 400) } as const;
  return { ok: true, env: platform.env as unknown as SupabaseEnv, jwt, projectId: parsedId.output } as const;
}

function rpcError(err: unknown, route: string, requestId: string | undefined, notFound = false): Response {
  return pgErrorResponse(
    err,
    { route, requestId },
    {
      codes: {
        '22023': { status: 400, error: 'invalid_input' },
        '42501': notFound ? { status: 404, error: 'not_found' } : { status: 403, error: 'forbidden' },
      },
      passUpstream: [401],
    },
  );
}

export const GET: RequestHandler = async ({ request, params, platform, locals }) => {
  const ctx = context(request, platform, params.id);
  if (!ctx.ok) return ctx.response;
  try {
    const { data } = await pgPostRpc<ProjectEditors>(ctx.env, 'project_editors', ctx.jwt, { p_project_id: ctx.projectId });
    const editors = data[0];
    if (!editors) return jsonNoStore({ error: 'not_found' }, 404);
    return jsonNoStore(editors);
  } catch (err) {
    // A Worker deployed before its migration (PGRST202: no such function) still says, from the
    // permission every gate shares, whether the caller edits; the list waits for the migration
    // (`pending`: the block is not drawn).
    if (err instanceof PostgrestError && err.code === 'PGRST202') return fallback(ctx.env, ctx.jwt, ctx.projectId, locals.requestId);
    return rpcError(err, 'GET /api/projects/[id]/editors', locals.requestId, true);
  }
};

async function fallback(env: SupabaseEnv, jwt: string, projectId: string, requestId: string | undefined): Promise<Response> {
  try {
    const { data } = await pgPostRpc<boolean>(env, 'has_permission', jwt, { p_project_id: projectId, p_perm: 'edit:project_meta' });
    const answer: ProjectEditors = { project_id: projectId, can_edit: data[0] === true, can_grant: false, editors: [], candidates: [], pending: true };
    return jsonNoStore(answer);
  } catch (err) {
    return rpcError(err, 'GET /api/projects/[id]/editors', requestId, true);
  }
}

export const POST: RequestHandler = async ({ request, params, platform, locals }) => {
  const ctx = context(request, platform, params.id);
  if (!ctx.ok) return ctx.response;
  const parsed = v.safeParse(SetBody, await request.json().catch(() => null));
  if (!parsed.success) return jsonNoStore({ error: 'invalid_body', issues: parsed.issues }, 400);
  try {
    await pgPostRpc(ctx.env, 'set_project_editor', ctx.jwt, {
      p_project_id: ctx.projectId,
      p_user_id: parsed.output.user_id,
      p_preset: parsed.output.preset,
    });
    return new Response(null, { status: 204 });
  } catch (err) {
    return rpcError(err, 'POST /api/projects/[id]/editors', locals.requestId);
  }
};
