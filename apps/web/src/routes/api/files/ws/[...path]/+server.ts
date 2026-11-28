/**
 * GET /api/files/ws/<espacio>/<uso>/<sha>.<ext> → un fichero privado del
 * espacio (ADR-272): el ticket de un gasto, el billete de un tramo. Solo a un
 * miembro de ese espacio (su sesión lo comprueba en la base, por RLS), y sin
 * caché compartida.
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { privateFileKey } from '$lib/server/files';

const notFound = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });

export const GET: RequestHandler = async ({ request, params, platform }) => {
  const bucket = platform?.env?.MEDIA;
  const file = privateFileKey(`ws/${params.path ?? ''}`);
  if (!platform?.env || !bucket || !file) return notFound();
  const jwt = extractAccessToken(request);
  if (!jwt) return new Response('Unauthorized', { status: 401, headers: { 'cache-control': 'no-store' } });
  try {
    const { data } = await pgGet<{ id: string }>(platform.env as unknown as SupabaseEnv, 'workspace', jwt, {
      search: { id: `eq.${file.workspaceId}`, select: 'id' },
    });
    if (!data[0]) return notFound();
  } catch {
    return notFound();
  }
  const object = await bucket.get(file.key);
  if (!object) return notFound();
  return new Response(object.body, {
    headers: {
      'content-type': object.httpMetadata?.contentType ?? 'application/octet-stream',
      'content-length': String(object.size),
      // The name is the content's hash: the same URL never changes, but it is
      // private, so only this browser keeps it.
      'cache-control': 'private, max-age=86400, immutable',
      etag: object.httpEtag,
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; img-src 'self'; object-src 'self'; style-src 'unsafe-inline'",
    },
  });
};
