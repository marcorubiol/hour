/**
 * POST /api/maps/eat — «Comer» (G1, ADR-276): five places near the hotel,
 * near the venue, or along a road leg.
 *
 * Body: `{ workspace_id, near: 'here'|'hotel'|'venue'|'route', where?, stage_id?,
 * at?, veg?, lang?, point? }`. `point` (ADR-297): where the phone is, with the
 * person's leave; `here` searches around it, `route` from it to the leg's end
 * (the rest of the road). Checked to be numbers on the planet, rounded to
 * ~10 m, never kept nor used as a cache key. `where` is the hotel's or venue's address; `stage_id`
 * the leg (read through RLS); `at` when you eat (near; the route uses the
 * leg's departure); `tz` the places' zone, for «abierto a esa hora» across a
 * change of time.
 *
 * → `{ configured: false }` without a search provider (ADR-294: the sheet
 * opens the map app instead), or `{ configured: true, places, attribution,
 * degraded? }`: `attribution` is the credit the provider's terms ask for
 * («© OpenStreetMap contributors», «Google Maps»), drawn under the list.
 * Open at the hour of arrival and vegetarian are filtered here; a place
 * the company marked «evitar» never comes; its favourites go first.
 * The answer is not stored, only cached briefly per place and slot.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgGet, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, jsonNoStore } from '$lib/server/http';
import { jwtSubject } from '$lib/server/auth';
import { quotaTaker, workerCache } from '$lib/server/maps/call';
import { mapsSetup } from '$lib/server/maps';
import { eatFor } from '$lib/server/maps-flows';
import { readStage } from '$lib/server/maps-stage';
import { keptKeys, type CompanyPlace } from '$lib/company-place';
import { sanePoint } from '$lib/departure';

const BodySchema = v.object({
  workspace_id: v.pipe(v.string(), v.uuid()),
  near: v.picklist(['here', 'hotel', 'venue', 'route']),
  point: v.optional(v.nullable(v.object({ lat: v.pipe(v.number(), v.minValue(-90), v.maxValue(90)), lng: v.pipe(v.number(), v.minValue(-180), v.maxValue(180)) }))),
  where: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(400)))),
  stage_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
  at: v.optional(v.nullable(v.pipe(v.string(), v.isoTimestamp()))),
  veg: v.optional(v.boolean(), false),
  lang: v.optional(v.picklist(['es', 'ca', 'en', 'fr']), 'es'),
  tz: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(64), v.regex(/^[A-Za-z][A-Za-z0-9_+/-]*$/)))),
});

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
  const point = sanePoint(q.point);
  if (q.near === 'here' && !point) return json({ error: 'invalid_body' }, 400);

  try {
    const setup = mapsSetup(platform.env, { fetch, cache: workerCache(platform), take: quotaTaker(platform.env, jwtSubject(jwt), q.workspace_id) });
    if (!setup?.search) return jsonNoStore({ configured: false });
    const stage = q.near === 'route' && q.stage_id ? await readStage(env, jwt, q.stage_id) : null;
    if (q.near === 'route' && (!stage || stage.workspace_id !== q.workspace_id)) return json({ error: 'not_found' }, 404);
    // The company's own: «evitar» never offered, favourites first (RLS: members only).
    const { data: kept } = await pgGet<Pick<CompanyPlace, 'kind' | 'google_place_id' | 'place_provider' | 'place_ref'>>(env, 'company_place', jwt, {
      search: new URLSearchParams({ select: 'kind,google_place_id,place_provider,place_ref', workspace_id: `eq.${q.workspace_id}`, place_ref: 'not.is.null', limit: '1000' }),
    });
    const now = Date.now();
    const out = await eatFor(
      setup,
      {
        near: q.near,
        where: q.where,
        point,
        stage,
        atMs: q.at ? Date.parse(q.at) : now,
        tz: q.tz ?? null,
        veg: q.veg,
        lang: q.lang,
        avoid: keptKeys(kept, ['avoid']),
        favorite: keptKeys(kept, ['favorite', 'recommended']),
      },
      now,
    );
    return jsonNoStore({ configured: true, attribution: setup.search.attribution, ...out });
  } catch (err) {
    return pgErrorResponse(err, { route: 'POST /api/maps/eat', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }
};
