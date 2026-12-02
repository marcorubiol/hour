/**
 * GET /api/files/u/<usuario>/face/<sha>.jpg → la cara de alguien con cuenta
 * (ADR-327, `user_profile.avatar_url`). A quien lee ese perfil: tú y quien
 * comparte espacio contigo (RLS de `user_profile`). Un día en la caché del
 * navegador: su nombre es su contenido.
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { USER_FACE_RE } from '$lib/server/files';

const notFound = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });

export const GET: RequestHandler = async ({ request, params, platform }) => {
  const bucket = platform?.env?.MEDIA;
  const path = `u/${params.path ?? ''}`;
  if (!platform?.env || !bucket || !USER_FACE_RE.test(path)) return notFound();
  const jwt = extractAccessToken(request);
  if (!jwt) return new Response('Unauthorized', { status: 401, headers: { 'cache-control': 'no-store' } });
  try {
    const { data } = await pgGet<{ user_id: string }>(platform.env as unknown as SupabaseEnv, 'user_profile', jwt, {
      search: { avatar_url: `eq./api/files/${path}`, select: 'user_id', limit: '1' },
    });
    if (!data[0]) return notFound();
  } catch {
    return notFound();
  }
  const object = await bucket.get(`private/${path}`);
  if (!object) return notFound();
  return new Response(object.body, {
    headers: {
      'content-type': 'image/jpeg',
      'content-length': String(object.size),
      'cache-control': 'private, max-age=86400',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
    },
  });
};
