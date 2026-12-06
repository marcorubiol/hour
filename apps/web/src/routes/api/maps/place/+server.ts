/**
 * GET /api/maps/place?workspace_id=uuid&refs=google:ChIJ…,…&lang=es — the
 * fresh name, address and link of the places on screen whose words Zerø Tour may
 * not keep (ADR-293): today, Google's (only the `place_id` is kept, its
 * terms). Each provider answers its own (`$lib/server/place-providers`);
 * Google's through Place Details, cached 30 min in the Worker, a quota ticket
 * of that space only on a miss. Never stored, nor on the device. The
 * session is checked first: the space is read with the person's token
 * (PostgREST verifies it), and a space they are not in answers 404.
 *
 * → `{ items: { 'provider:ref': { name, address, maps_uri } } }`. A place
 * left out (no key, no quota, a storable provider) is shown with what was
 * kept, or «Sitio guardado».
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, jsonNoStore, UUID_RE } from '$lib/server/http';
import { jwtSubject } from '$lib/server/auth';
import { lookupPlaces, placeProviders } from '$lib/server/place-providers';

const LANGS = new Set(['es', 'ca', 'en', 'fr']);
/** At most this many places per ask. */
const MAX = 12;
const KEY = /^[a-z][a-z0-9_-]{0,31}:[A-Za-z0-9_:/.-]{1,300}$/;

export const GET: RequestHandler = async ({ request, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  const ws = url.searchParams.get('workspace_id') ?? '';
  const keys = [...new Set((url.searchParams.get('refs') ?? '').split(',').map((s) => s.trim()).filter((s) => KEY.test(s) && !s.includes('..')))].slice(0, MAX);
  if (!UUID_RE.test(ws) || keys.length === 0) return json({ error: 'invalid_query' }, 400);
  const lang = LANGS.has(url.searchParams.get('lang') ?? '') ? (url.searchParams.get('lang') as string) : 'es';
  // The session, checked by the base before a cent of quota (review 1): a
  // forged or foreign token, or a space the session is not in, reads nothing.
  try {
    const { data } = await pgGet<{ id: string }>(platform.env as unknown as SupabaseEnv, 'workspace', jwt, {
      search: new URLSearchParams({ select: 'id', id: `eq.${ws}`, limit: '1' }),
    });
    if (data.length === 0) return json({ error: 'not_found' }, 404);
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/maps/place', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }
  const providers = placeProviders({ platform, userId: jwtSubject(jwt), workspaceId: ws });
  return jsonNoStore({ items: await lookupPlaces(providers, keys, lang) });
};
