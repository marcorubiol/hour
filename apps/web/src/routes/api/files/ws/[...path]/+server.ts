/**
 * GET /api/files/ws/<espacio>/<uso>/<sha>.<ext> → un fichero privado del
 * espacio (ADR-272). Un ticket de gasto (`receipt`), solo a quien lee el gasto
 * que lo lleva (RLS de `expense`, `read:money`) o a quien lo subió (para verlo
 * antes de guardar el gasto). Un billete (`ticket`), a quien lee un tramo que
 * lo lleva (RLS de `travel_ticket`: producción, quien va en el viaje, su dueño,
 * ADR-291) o a quien lo subió. Una cara (`face`, ADR-325), a quien lee el
 * dossier que la lleva (RLS de `workspace_person`) o a quien la subió; esa sí
 * se guarda un día en la caché del navegador (su nombre es su contenido, y
 * una lista de caras no la pide entera en cada vista). Lo demás, nunca en la caché HTTP: lo que el móvil guarda
 * para sin red (el bolsillo, ADR-292) lo guarda la app a propósito y lo borra
 * al cerrar sesión.
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { jwtSubject } from '$lib/server/auth';
import { privateFileKey } from '$lib/server/files';

const notFound = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });

export const GET: RequestHandler = async ({ request, params, platform }) => {
  const bucket = platform?.env?.MEDIA;
  const path = `ws/${params.path ?? ''}`;
  const file = privateFileKey(path);
  if (!platform?.env || !bucket || !file) return notFound();
  const jwt = extractAccessToken(request);
  const sub = jwt ? jwtSubject(jwt) : null;
  if (!jwt || !sub) return new Response('Unauthorized', { status: 401, headers: { 'cache-control': 'no-store' } });
  const env = platform.env as unknown as SupabaseEnv;
  const use = path.split('/')[2];

  const object = await bucket.get(file.key);
  if (!object) return notFound();
  try {
    let allowed = false;
    if (use === 'receipt') {
      allowed = object.customMetadata?.uploaded_by === sub;
      if (!allowed) {
        const { data } = await pgGet<{ id: string }>(env, 'expense', jwt, {
          search: { receipt_url: `eq./api/files/${path}`, workspace_id: `eq.${file.workspaceId}`, select: 'id', limit: '1' },
        });
        allowed = Boolean(data[0]);
      }
    } else if (use === 'face') {
      allowed = object.customMetadata?.uploaded_by === sub;
      if (!allowed) {
        const { data } = await pgGet<{ person_id: string }>(env, 'workspace_person', jwt, {
          search: { face_url: `eq./api/files/${path}`, workspace_id: `eq.${file.workspaceId}`, select: 'person_id', limit: '1' },
        });
        allowed = Boolean(data[0]);
      }
    } else if (use === 'asset') {
      allowed = object.customMetadata?.uploaded_by === sub;
      if (!allowed) {
        const { data } = await pgGet<{ id: string }>(env, 'asset_version', jwt, {
          search: {
            url: `eq./api/files/${path}`,
            workspace_id: `eq.${file.workspaceId}`,
            deleted_at: 'is.null',
            select: 'id',
            limit: '1',
          },
        });
        allowed = Boolean(data[0]);
      }
      // A master rider's file (tarea 199): whoever reads the show's riders (RLS, `read:performance`).
      // Safe to grant on the row alone: `publish_project_rider_version` refuses a file another
      // show holds (as rider or material), and the Worker only lets its uploader or a reader hang it.
      if (!allowed) {
        const { data } = await pgGet<{ id: string }>(env, 'project_rider_version', jwt, {
          search: { file_url: `eq./api/files/${path}`, workspace_id: `eq.${file.workspaceId}`, select: 'id', limit: '1' },
        });
        allowed = Boolean(data[0]);
      }
    } else {
      allowed = object.customMetadata?.uploaded_by === sub;
      if (!allowed) {
        const { data } = await pgGet<{ id: string }>(env, 'travel_ticket', jwt, {
          search: { file_url: `eq./api/files/${path}`, workspace_id: `eq.${file.workspaceId}`, select: 'id', limit: '1' },
        });
        allowed = Boolean(data[0]);
      }
    }
    if (!allowed) {
      await object.body.cancel();
      return notFound();
    }
  } catch {
    await object.body.cancel();
    return notFound();
  }
  return new Response(object.body, {
    headers: {
      'content-type': object.httpMetadata?.contentType ?? 'application/octet-stream',
      'content-length': String(object.size),
      'cache-control': use === 'face' ? 'private, max-age=86400' : 'private, no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; img-src 'self'; object-src 'self'; style-src 'unsafe-inline'",
    },
  });
};
