/**
 * POST /api/files/ws/<espacio>/<uso> (cuerpo: el fichero, JPEG, PNG o PDF, sin
 * multipart) → { url }: guarda un fichero privado del espacio en R2 (ADR-272,
 * `$lib/server/files.ts`). Usos: `receipt` (el ticket de un gasto), `ticket`
 * (el billete de un tramo). No lo cuelga de nada: lo hace el alta o la
 * edición de la fila con la `url` devuelta.
 *
 * Solo un miembro del espacio sube, comprobado con su sesión antes de
 * escribir en R2.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';
import { FILE_USES, putPrivateFile, readFileUpload } from '$lib/server/files';

const ParamsSchema = v.object({ workspace: v.pipe(v.string(), v.uuid()), use: v.picklist(FILE_USES) });

export const POST: RequestHandler = async ({ request, params, platform, locals }) => {
  const bucket = platform?.env?.MEDIA;
  if (!platform?.env || !bucket) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return jsonNoStore({ error: 'missing_authorization' }, 401);
  const p = v.safeParse(ParamsSchema, params);
  if (!p.success) return jsonNoStore({ error: 'not_found' }, 404);
  try {
    const { data } = await pgGet<{ id: string }>(platform.env as unknown as SupabaseEnv, 'workspace', jwt, {
      search: { id: `eq.${p.output.workspace}`, select: 'id' },
    });
    if (!data[0]) return jsonNoStore({ error: 'not_found' }, 404);
    const bytes = await readFileUpload(request, p.output.use);
    if (bytes === 'too_large') return jsonNoStore({ error: 'too_large' }, 413);
    if (bytes === 'unsupported') return jsonNoStore({ error: 'unsupported' }, 415);
    return jsonNoStore({ url: await putPrivateFile(bucket, p.output.workspace, p.output.use, bytes) }, 201);
  } catch (err) {
    return pgErrorResponse(err, { route: 'POST /api/files/ws/[workspace]/[use]', requestId: locals.requestId });
  }
};
