/**
 * Tu cara (ADR-325, tarea 203): `user_profile.avatar_url`, en tu carpeta
 * privada de R2 (`private/u/<tu id>/face/`).
 *
 * POST (cuerpo: un JPEG cuadrado, ya recortado y reducido por la pantalla) →
 *     la guarda y la pone como tu foto → { avatar_url }.
 * DELETE → quita la foto y borra el fichero (es solo tuyo) → { avatar_url: null }.
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { jwtSubject } from '$lib/server/auth';
import { pgGet, pgPatch, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';
import { putPrivateFile, readFileUpload } from '$lib/server/files';

type Ctx = Parameters<RequestHandler>[0];

function guard({ request, platform }: Ctx): { env: SupabaseEnv; jwt: string; sub: string; bucket: R2Bucket } | Response {
  const bucket = platform?.env?.MEDIA;
  if (!platform?.env || !bucket) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  const sub = jwt ? jwtSubject(jwt) : null;
  if (!jwt || !sub) return jsonNoStore({ error: 'missing_authorization' }, 401);
  return { env: platform.env as unknown as SupabaseEnv, jwt, sub, bucket };
}

/** Writes the column on your own row (filtered by you as well as by RLS); returns what it held before. */
async function setAvatar(g: { env: SupabaseEnv; jwt: string; sub: string }, url: string | null): Promise<string | null> {
  const search = new URLSearchParams({ user_id: `eq.${g.sub}`, select: 'avatar_url' });
  const before = await pgGet<{ avatar_url: string | null }>(g.env, 'user_profile', g.jwt, { search });
  await pgPatch(g.env, 'user_profile', g.jwt, { avatar_url: url }, { search });
  return before.data[0]?.avatar_url ?? null;
}

async function dropOld(bucket: R2Bucket, old: string | null, now: string | null) {
  if (!old || old === now || !old.startsWith('/api/files/u/')) return;
  await bucket.delete(`private/${old.slice('/api/files/'.length)}`).catch(() => {});
}

export const POST: RequestHandler = async (event) => {
  const g = guard(event);
  if (g instanceof Response) return g;
  try {
    const bytes = await readFileUpload(event.request, 'face');
    if (bytes === 'too_large') return jsonNoStore({ error: 'too_large' }, 413);
    if (bytes === 'unsupported') return jsonNoStore({ error: 'unsupported' }, 415);
    const url = await putPrivateFile(g.bucket, g.sub, 'face', bytes, g.sub, 'u');
    await dropOld(g.bucket, await setAvatar(g, url), url);
    return jsonNoStore({ avatar_url: url });
  } catch (err) {
    return pgErrorResponse(err, { route: 'POST /api/me/face', requestId: event.locals.requestId });
  }
};

export const DELETE: RequestHandler = async (event) => {
  const g = guard(event);
  if (g instanceof Response) return g;
  try {
    await dropOld(g.bucket, await setAvatar(g, null), null);
    return jsonNoStore({ avatar_url: null });
  } catch (err) {
    return pgErrorResponse(err, { route: 'DELETE /api/me/face', requestId: event.locals.requestId });
  }
};
