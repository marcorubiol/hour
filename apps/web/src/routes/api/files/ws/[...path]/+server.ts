/**
 * GET /api/files/ws/<espacio>/<uso>/<sha>.<ext> → un fichero privado del
 * espacio (ADR-272). Un ticket de gasto (`receipt`), solo a quien lee el gasto
 * que lo lleva (RLS de `expense`, `read:money`) o a quien lo subió (para verlo
 * antes de guardar el gasto). Un billete (`ticket`), a un miembro del espacio.
 * Nunca en caché: en un dispositivo compartido no queda tras cerrar sesión.
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { jwtSubject } from '$lib/server/http';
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
    } else {
      const { data } = await pgGet<{ id: string }>(env, 'workspace', jwt, {
        search: { id: `eq.${file.workspaceId}`, select: 'id' },
      });
      allowed = Boolean(data[0]);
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
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; img-src 'self'; object-src 'self'; style-src 'unsafe-inline'",
    },
  });
};
