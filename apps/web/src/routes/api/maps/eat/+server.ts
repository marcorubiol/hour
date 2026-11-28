/**
 * POST /api/maps/eat — «Comer» (G1, ADR-276): five places near the hotel,
 * near the venue, or along a road leg.
 *
 * Body: `{ workspace_id, near: 'hotel'|'venue'|'route', where?, stage_id?,
 * at?, veg?, lang? }`. `where` is the hotel's or venue's address; `stage_id`
 * the leg (read through RLS); `at` when you eat (near; the route uses the
 * leg's departure); `tz` the places' zone, for «abierto a esa hora» across a
 * change of time.
 *
 * → `{ configured: false }` without `GOOGLE_MAPS_SERVER_KEY` (the sheet
 * opens the map app instead), or `{ configured: true, places, degraded? }`.
 * Open at the hour of arrival and vegetarian are filtered here; a place
 * the company marked «evitar» never comes; its favourites go first.
 * The answer is not stored, only cached briefly per place and slot.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, jsonNoStore, jwtSubject } from '$lib/server/http';
import { mapsKey, quotaTaker, workerCache } from '$lib/server/google-maps';
import { eatFor } from '$lib/server/maps-flows';
import { readStage } from '$lib/server/maps-stage';
import { googleIds, type CompanyPlace } from '$lib/company-place';

const BodySchema = v.object({
  workspace_id: v.pipe(v.string(), v.uuid()),
  near: v.picklist(['hotel', 'venue', 'route']),
  where: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(400)))),
  stage_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
  at: v.optional(v.nullable(v.pipe(v.string(), v.isoTimestamp()))),
  veg: v.optional(v.boolean(), false),
  lang: v.optional(v.picklist(['es', 'ca', 'en', 'fr']), 'es'),
  tz: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(64), v.regex(/^[A-Za-z][A-Za-z0-9_+/-]*$/)))),
});

/** The word Places searches, in the person's language. */
const WORD: Record<string, string> = { es: 'restaurante', ca: 'restaurant', en: 'restaurant', fr: 'restaurant' };

export const POST: RequestHandler = async ({ request, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  const parsed = v.safeParse(BodySchema, raw);
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);
  const q = parsed.output;

  const key = mapsKey(platform.env);
  if (!key) return jsonNoStore({ configured: false });

  try {
    const stage = q.near === 'route' && q.stage_id ? await readStage(env, jwt, q.stage_id) : null;
    if (q.near === 'route' && (!stage || stage.workspace_id !== q.workspace_id)) return json({ error: 'not_found' }, 404);
    // The company's own: «evitar» never offered, favourites first (RLS: members only).
    const { data: kept } = await pgGet<Pick<CompanyPlace, 'kind' | 'google_place_id'>>(env, 'company_place', jwt, {
      search: new URLSearchParams({ select: 'kind,google_place_id', workspace_id: `eq.${q.workspace_id}`, google_place_id: 'not.is.null', limit: '1000' }),
    });
    const deps = { key, fetch, cache: workerCache(platform), take: quotaTaker(platform.env, jwtSubject(jwt), q.workspace_id) };
    const now = Date.now();
    const out = await eatFor(
      deps,
      {
        near: q.near,
        where: q.where,
        stage,
        atMs: q.at ? Date.parse(q.at) : now,
        tz: q.tz ?? null,
        veg: q.veg,
        lang: q.lang,
        word: WORD[q.lang],
        avoid: googleIds(kept, ['avoid']),
        favorite: googleIds(kept, ['favorite', 'recommended']),
      },
      now,
    );
    return jsonNoStore({ configured: true, ...out });
  } catch (err) {
    return pgErrorResponse(err, { route: 'POST /api/maps/eat', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }
};
