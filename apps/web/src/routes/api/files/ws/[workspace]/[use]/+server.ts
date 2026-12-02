/**
 * POST /api/files/ws/<espacio>/<uso> (cuerpo: el fichero, JPEG, PNG o PDF, sin
 * multipart) → { url }: guarda un fichero privado del espacio en R2 (ADR-272,
 * `$lib/server/files.ts`). Usos: `receipt` (el ticket de un gasto), `ticket`
 * (el billete de un tramo). No lo cuelga de nada: lo hace el alta o la
 * edición de la fila con la `url` devuelta.
 *
 * Un ticket de gasto, solo quien edita dinero en el espacio (owner, admin o
 * `edit:money` en algún proyecto suyo: `can_edit_workspace_money`): quien
 * apunta gastos es quien sube tickets. Un billete, `?stage=<tramo>` y quien
 * puede colgarlo de ese tramo (`can_add_travel_ticket`: quien edita el viaje o
 * va en él, ADR-291), y el tramo tiene que ser del espacio de la carpeta. Comprobado con su sesión antes de escribir en R2. El
 * objeto guarda quién lo subió, para que pueda verlo antes de colgarlo.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';
import { jwtSubject } from '$lib/server/auth';
import { FILE_USES, putPrivateFile, readFileUpload } from '$lib/server/files';

const ParamsSchema = v.object({ workspace: v.pipe(v.string(), v.uuid()), use: v.picklist(FILE_USES) });

export const POST: RequestHandler = async ({ request, params, url, platform, locals }) => {
  const bucket = platform?.env?.MEDIA;
  if (!platform?.env || !bucket) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  const sub = jwt ? jwtSubject(jwt) : null;
  if (!jwt || !sub) return jsonNoStore({ error: 'missing_authorization' }, 401);
  const p = v.safeParse(ParamsSchema, params);
  // A face is hung by `/api/persons/<id>/face`, which asks for the dossier first.
  if (!p.success || p.output.use === 'face') return jsonNoStore({ error: 'not_found' }, 404);
  try {
    const env = platform.env as unknown as SupabaseEnv;
    if (p.output.use === 'ticket') {
      const stage = url.searchParams.get('stage') ?? '';
      if (!v.is(v.pipe(v.string(), v.uuid()), stage)) return jsonNoStore({ error: 'not_found' }, 404);
      // The leg must be of the folder's space (B1 of the review): not another's.
      const { data } = await pgPostRpc<boolean>(env, 'can_add_travel_ticket', jwt, {
        p_stage_id: stage,
        p_workspace_id: p.output.workspace,
      });
      if (data[0] !== true) return jsonNoStore({ error: 'not_found' }, 404);
    } else if (p.output.use === 'asset') {
      const { data } = await pgPostRpc<boolean>(env, 'can_edit_workspace_performance', jwt, {
        p_workspace_id: p.output.workspace,
      });
      if (data[0] !== true) return jsonNoStore({ error: 'not_found' }, 404);
    } else {
      const { data } = await pgPostRpc<boolean>(env, 'can_add_workspace_expense', jwt, {
        p_workspace_id: p.output.workspace,
      });
      if (data[0] !== true) return jsonNoStore({ error: 'not_found' }, 404);
    }
    const bytes = await readFileUpload(request, p.output.use);
    if (bytes === 'too_large') return jsonNoStore({ error: 'too_large' }, 413);
    if (bytes === 'unsupported') return jsonNoStore({ error: 'unsupported' }, 415);
    return jsonNoStore({ url: await putPrivateFile(bucket, p.output.workspace, p.output.use, bytes, sub) }, 201);
  } catch (err) {
    return pgErrorResponse(err, { route: 'POST /api/files/ws/[workspace]/[use]', requestId: locals.requestId });
  }
};
