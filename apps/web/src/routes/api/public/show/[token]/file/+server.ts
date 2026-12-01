/**
 * GET /api/public/show/:token/file — the current master rider's file when it
 * is a private file of the space (tarea 199). The token is the capability:
 * `get_public_show_file` (service_role only, so anon never learns the path)
 * says which file is current, and only that one is served.
 * `publish_project_rider_version` only accepts a file of the show's own space
 * that no other show holds, so the token can never reach another space's or
 * another show's object. A revoked link, an older version's file or a rider
 * that is a plain link: 404.
 */

import type { RequestHandler } from './$types';
import type { SupabaseEnv } from '$lib/supabase';
import { privateFileFromUrl } from '$lib/server/files';
import { allowRequest, clientIp } from '$lib/server/rate-limit';
import { PUBLIC_HEADERS, PUBLIC_SHOW_RULE, SHOW_TOKEN, publicShowFilePath } from '$lib/server/rider';

const notFound = () => new Response('Not found', { status: 404, headers: PUBLIC_HEADERS });

export const GET: RequestHandler = async ({ params, request, platform }) => {
  const bucket = platform?.env?.MEDIA;
  if (!platform?.env || !bucket || !SHOW_TOKEN.test(params.token)) return notFound();
  const waitUntil = platform.ctx?.waitUntil?.bind(platform.ctx);
  if (!(await allowRequest(platform.env.RATE_LIMIT, `pub-show:${clientIp(request)}`, PUBLIC_SHOW_RULE, waitUntil))) {
    return new Response('Too many requests', { status: 429, headers: PUBLIC_HEADERS });
  }
  const env = platform.env as unknown as SupabaseEnv & { SUPABASE_SERVICE_ROLE_KEY?: string };

  let fileUrl: string | null = null;
  try {
    fileUrl = await publicShowFilePath(env, params.token);
  } catch {
    return notFound();
  }
  const file = privateFileFromUrl(fileUrl);
  if (!file || file.use !== 'asset') return notFound();

  const object = await bucket.get(file.key);
  if (!object) return notFound();
  return new Response(object.body, {
    headers: {
      ...PUBLIC_HEADERS,
      'content-type': object.httpMetadata?.contentType ?? 'application/octet-stream',
      'content-length': String(object.size),
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; img-src 'self'; object-src 'self'; style-src 'unsafe-inline'",
    },
  });
};
