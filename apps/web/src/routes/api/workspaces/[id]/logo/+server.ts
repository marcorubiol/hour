/**
 * El logo de la compañía (ADR-172): la cabecera de la plantilla de los
 * correos de difusión. Vive en `workspace.logo_url` como ruta de Zerø Tour
 * (`/m/ws/<espacio>/logo/…`, R2).
 *
 * El símbolo de la compañía (ADR-327, `?use=mark`): lo que se pinta en tinta
 * sobre su tarima en lugar de sus letras. Vive en `workspace.mark_url`
 * (`/m/ws/<espacio>/mark/…`); solo PNG, por su transparencia.
 *
 * GET → { logo_url, mark_url, name, can_edit }
 * POST (cuerpo: la imagen, ya reducida por la pantalla) → la guarda en R2 y
 *     la pone como logo, o como símbolo con `?use=mark` → { logo_url } o
 *     { mark_url }. Solo owner/admin.
 * DELETE → la quita (el fichero se queda: su ruta es su contenido).
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { pgGet, pgPatch, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore, UUID_RE } from '$lib/server/http';
import { putPublicImage, readUpload, rejectImage } from '$lib/server/media';

type Ctx = Parameters<RequestHandler>[0];

async function guard(event: Ctx): Promise<{ env: SupabaseEnv; jwt: string; id: string } | Response> {
  const { request, params, platform } = event;
  if (!platform?.env) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return jsonNoStore({ error: 'missing_authorization' }, 401);
  if (!UUID_RE.test(params.id)) return jsonNoStore({ error: 'invalid_id' }, 400);
  return { env: platform.env as unknown as SupabaseEnv, jwt, id: params.id.toLowerCase() };
}

async function isAdmin(env: SupabaseEnv, jwt: string, id: string): Promise<boolean> {
  return (await pgPostRpc<boolean>(env, 'is_workspace_admin', jwt, { ws_id: id })).data[0] === true;
}

/** Which image: the mail's logo, or the company's symbol (`?use=mark`). */
function useOf(event: Ctx): 'logo' | 'mark' {
  return event.url.searchParams.get('use') === 'mark' ? 'mark' : 'logo';
}

/** The stored path, or `forbidden` when the policy let nothing through. */
async function setLogo(
  env: SupabaseEnv,
  jwt: string,
  id: string,
  url: string | null,
  use: 'logo' | 'mark' = 'logo',
): Promise<string | null | 'forbidden'> {
  if (use === 'mark') {
    // A column grant and `workspace_update` (owner/admin), no RPC: a refused write reads zero rows.
    const { data } = await pgPatch<{ mark_url: string | null }>(env, 'workspace', jwt, { mark_url: url }, {
      search: new URLSearchParams({ id: `eq.${id}`, select: 'mark_url' }),
    });
    return data[0] ? data[0].mark_url : 'forbidden';
  }
  const { data } = await pgPostRpc<{ logo_url: string | null }>(env, 'update_workspace', jwt, {
    p_workspace_id: id,
    p_patch: { logo_url: url },
  });
  return data[0]?.logo_url ?? null;
}

export const GET: RequestHandler = async (event) => {
  const g = await guard(event);
  if (g instanceof Response) return g;
  try {
    const [ws, admin] = await Promise.all([
      pgGet<{ logo_url: string | null; mark_url: string | null; name: string }>(g.env, 'workspace', g.jwt, {
        search: { select: 'logo_url,mark_url,name', id: `eq.${g.id}` },
      }),
      isAdmin(g.env, g.jwt, g.id),
    ]);
    const row = ws.data[0];
    if (!row) return jsonNoStore({ error: 'not_found' }, 404);
    return jsonNoStore({ logo_url: row.logo_url, mark_url: row.mark_url, name: row.name, can_edit: admin });
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/workspaces/[id]/logo', requestId: event.locals.requestId });
  }
};

export const POST: RequestHandler = async (event) => {
  const g = await guard(event);
  if (g instanceof Response) return g;
  const bucket = event.platform?.env?.MEDIA;
  if (!bucket) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  try {
    // Antes de escribir en R2: solo quien puede cambiar el logo sube uno.
    if (!(await isAdmin(g.env, g.jwt, g.id))) return jsonNoStore({ error: 'forbidden' }, 403);
    const use = useOf(event);
    const bytes = await readUpload(event.request, use);
    if (bytes === 'too_large') return jsonNoStore({ error: 'too_large' }, 413);
    const why = rejectImage(bytes, use);
    if (why) return jsonNoStore({ error: why }, why === 'too_large' ? 413 : 415);
    const stored = await setLogo(g.env, g.jwt, g.id, await putPublicImage(bucket, g.id, use, bytes), use);
    if (stored === 'forbidden') return jsonNoStore({ error: 'forbidden' }, 403);
    return jsonNoStore({ [`${use}_url`]: stored });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/workspaces/[id]/logo', requestId: event.locals.requestId },
      { codes: { '42501': { status: 403, error: 'forbidden' } } },
    );
  }
};

export const DELETE: RequestHandler = async (event) => {
  const g = await guard(event);
  if (g instanceof Response) return g;
  try {
    const use = useOf(event);
    if ((await setLogo(g.env, g.jwt, g.id, null, use)) === 'forbidden') return jsonNoStore({ error: 'forbidden' }, 403);
    return jsonNoStore({ [`${use}_url`]: null });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'DELETE /api/workspaces/[id]/logo', requestId: event.locals.requestId },
      { codes: { '42501': { status: 403, error: 'forbidden' } } },
    );
  }
};
