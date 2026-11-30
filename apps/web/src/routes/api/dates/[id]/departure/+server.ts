/**
 * /api/dates/:id/departure: «¿A qué hora salís?» and «Salimos ahora»
 * (repaso 29-11, ADR-297).
 *
 * GET[?route=1&origins=1] → `{ rights, hours, arrive_by, trip_sec, origins }`:
 *   - `rights` `{ edit, go, tz, day, today, undo }` (`trip_departure_rights`):
 *     who edits the trip plans its hour; who goes on it says it left.
 *   - `hours`: the three chips (`proposedHours`): the last full hour that
 *     reaches the destination's first call on time (the leg's written
 *     arrival, else the trip's show's first moment that day) with the
 *     road's time, and the two before; else around the company's usual hour.
 *   - `origins`: where the trip may start, located (the leg's origin, the
 *     hotel left that day, the trip's origin city), only the day of the trip
 *     to who may say it left: the device compares its position with them and
 *     sends nothing back but the hour the person confirms.
 * POST `{ at, real? }` → `trip_departure`, with the arrival estimated by the
 *   route provider (TomTom with traffic; ADR-294) for a road leg, else the
 *   leg's written duration → `{ trip, eta, traffic }`.
 * DELETE → `trip_departure_undo` (who did it, within ten minutes) → `{ trip }`.
 *
 * Auth: the session's JWT; RLS reads, the RPCs decide. 42501 → 403.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgGet, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, jsonNoStore, UUID_RE } from '$lib/server/http';
import { jwtSubject } from '$lib/server/auth';
import { quotaTaker, workerCache } from '$lib/server/maps/call';
import { mapsSetup } from '$lib/server/maps';
import { tripSecondsFor, whereIs } from '$lib/server/maps-flows';
import { readStage } from '$lib/server/maps-stage';
import { stagesOf } from '$lib/server/travel-stages';
import { AWAY_METRES, CITY_AWAY_METRES, firstLeg, proposedHours, usualHour, type Origin } from '$lib/departure';
import { isRoad, legEnd, writtenSeconds } from '$lib/leave';

const CODES = {
  '42501': { status: 403, error: 'forbidden' },
  '22023': { status: 400, error: 'invalid_body' },
};

type Rights = { edit: boolean; go: boolean; tz: string; day: string; today: string; undo: boolean };
type TripRow = {
  id: string;
  kind: string;
  project_id: string;
  workspace_id: string;
  performance_id: string | null;
  all_day: boolean;
  starts_at: string;
  ends_at: string | null;
  departed_at: string | null;
  origin_city: string | null;
  origin_country: string | null;
};

async function readTrip(env: SupabaseEnv, jwt: string, id: string): Promise<TripRow | null> {
  const search = new URLSearchParams({
    select: 'id,kind,project_id,workspace_id,performance_id,all_day,starts_at,ends_at,departed_at,origin_city,origin_country',
    id: `eq.${id}`,
    deleted_at: 'is.null',
    limit: '1',
  });
  const { data } = await pgGet<TripRow>(env, 'date', jwt, { search });
  return data[0] ?? null;
}

const setupFor = (platform: App.Platform, jwt: string, workspaceId: string) =>
  mapsSetup(platform.env, { fetch, cache: workerCache(platform), take: quotaTaker(platform.env, jwtSubject(jwt), workspaceId) });

export const GET: RequestHandler = async ({ request, params, platform, locals, url }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!UUID_RE.test(params.id)) return json({ error: 'invalid_id' }, 400);
  const lang = /^(es|ca|en|fr)$/.test(url.searchParams.get('lang') ?? '') ? url.searchParams.get('lang')! : 'es';

  try {
    const [{ data: r }, trip] = await Promise.all([pgPostRpc<Rights | null>(env, 'trip_departure_rights', jwt, { p_date_id: params.id }), readTrip(env, jwt, params.id)]);
    const rights = r[0];
    if (!rights || !trip || trip.kind !== 'travel_day') return json({ error: 'not_found' }, 404);
    const now = Date.now();
    const stages = await stagesOf(env, jwt, trip.id);
    const first = firstLeg(stages);
    const leg = first ? await readStage(env, jwt, first.id) : null;
    const setup = setupFor(platform, jwt, trip.workspace_id);

    // The company's usual hour: its last trips with one.
    const past = await pgGet<{ starts_at: string }>(env, 'date', jwt, {
      search: new URLSearchParams({
        select: 'starts_at',
        workspace_id: `eq.${trip.workspace_id}`,
        kind: 'eq.travel_day',
        all_day: 'eq.false',
        deleted_at: 'is.null',
        id: `neq.${trip.id}`,
        order: 'starts_at.desc',
        limit: '20',
      }),
    });
    const usual = usualHour(past.data.map((d) => d.starts_at), rights.tz);

    // The destination's first call: the leg's written arrival, else the show's first moment.
    let arriveBy: string | null = first?.arrive_at ?? null;
    if (!arriveBy && trip.performance_id) {
      const slot = await pgGet<{ at: string }>(env, 'schedule_slot', jwt, {
        search: new URLSearchParams({ select: 'at', performance_id: `eq.${trip.performance_id}`, order: 'at.asc', limit: '1' }),
      });
      const at = slot.data[0]?.at ?? null;
      // Only a call on the trip's day bounds the departure.
      if (at && new Intl.DateTimeFormat('en-CA', { timeZone: rights.tz }).format(new Date(at)) === rights.day) arriveBy = at;
    }
    // The road's time, asked only when a call bounds the hours and the screen
    // is Hoy or the vistazo (`route=1`; the Agenda lists many trips): a ticket of the month's quota.
    let tripSec: number | null = first ? writtenSeconds(first) : null;
    const asks = !first?.depart_at || trip.all_day;
    if (url.searchParams.get('route') === '1' && asks && arriveBy && !tripSec && leg && isRoad(leg.mode)) {
      tripSec = (await tripSecondsFor(setup, leg, Date.parse(arriveBy) - 3 * 3_600_000, now, lang))?.seconds ?? null;
    }
    const hours = proposedHours({ day: rights.day, tz: rights.tz, nowMs: now, usual, arriveByMs: arriveBy ? Date.parse(arriveBy) : null, tripSec });

    // Where it may start from, for the comparison on the device: only the
    // day of the trip, not yet gone, to who may say it left.
    const origins: Origin[] = [];
    if (url.searchParams.get('origins') === '1' && rights.go && rights.day === rights.today && !trip.departed_at) {
      const want: Array<{ address: string; radius: number; kind: Origin['kind'] }> = [];
      if (leg) {
        const precise = Boolean(leg.from_place?.trim() || leg.from_venue?.address);
        const address = legEnd(leg.from_place, leg.from_city, leg.from_country, leg.from_venue);
        if (address) want.push({ address, radius: precise ? AWAY_METRES : CITY_AWAY_METRES, kind: 'leg' });
      }
      const stays = await pgGet<{ address: string | null; city: string | null; country: string | null; lat: number | null; lng: number | null }>(env, 'stay', jwt, {
        search: new URLSearchParams({ select: 'address,city,country,lat,lng', project_id: `eq.${trip.project_id}`, check_out: `eq.${rights.day}`, limit: '2' }),
      });
      for (const s of stays.data) {
        // A hotel with its point needs no locating (and no ticket).
        if (s.lat != null && s.lng != null) origins.push({ point: { lat: s.lat, lng: s.lng }, radius: AWAY_METRES, kind: 'stay' });
        else if (s.address) want.push({ address: [s.address, s.city, s.country].filter(Boolean).join(', '), radius: AWAY_METRES, kind: 'stay' });
      }
      if (!leg && trip.origin_city) want.push({ address: [trip.origin_city, trip.origin_country].filter(Boolean).join(', '), radius: CITY_AWAY_METRES, kind: 'city' });
      for (const w of setup ? want.slice(0, 3) : []) {
        const point = await whereIs(setup, w.address, lang);
        if (point) origins.push({ point, radius: w.radius, kind: w.kind });
      }
    }

    return jsonNoStore({ rights, hours, arrive_by: arriveBy, trip_sec: tripSec, origins });
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/dates/[id]/departure', requestId: locals.requestId }, { codes: CODES, passUpstream: [401] });
  }
};

const PostSchema = v.object({
  at: v.pipe(v.string(), v.isoTimestamp()),
  real: v.optional(v.boolean(), false),
  lang: v.optional(v.picklist(['es', 'ca', 'en', 'fr']), 'es'),
});

export const POST: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!UUID_RE.test(params.id)) return json({ error: 'invalid_id' }, 400);
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  const parsed = v.safeParse(PostSchema, raw);
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);
  const { at, real, lang } = parsed.output;
  const atMs = Date.parse(at);

  try {
    const [trip, { data: r }] = await Promise.all([readTrip(env, jwt, params.id), pgPostRpc<Rights | null>(env, 'trip_departure_rights', jwt, { p_date_id: params.id })]);
    if (!trip) return json({ error: 'not_found' }, 404);
    // Who may not write spends no ticket of the month's routes.
    const rights = r[0];
    if (!rights || !(rights.edit || (real && rights.go))) return json({ error: 'forbidden' }, 403);
    const first = firstLeg(await stagesOf(env, jwt, trip.id));
    const leg = first ? await readStage(env, jwt, first.id) : null;
    // «Llegáis hacia las 12h40»: the road's time for a car or a taxi, with
    // traffic when the provider has it; else the leg's written duration.
    let eta: string | null = null;
    let traffic = false;
    if (leg && isRoad(leg.mode)) {
      const got = await tripSecondsFor(setupFor(platform, jwt, trip.workspace_id), leg, atMs, Date.now(), lang);
      if (got) {
        eta = new Date(atMs + got.seconds * 1000).toISOString();
        traffic = got.traffic;
      }
    }
    if (!eta && first) {
      const written = writtenSeconds(first);
      if (written) eta = new Date(atMs + written * 1000).toISOString();
    }
    const { data } = await pgPostRpc<Record<string, unknown>>(env, 'trip_departure', jwt, { p_date_id: trip.id, p_at: at, p_eta: eta, p_real: real });
    return jsonNoStore({ trip: data[0] ?? null, eta, traffic });
  } catch (err) {
    return pgErrorResponse(err, { route: 'POST /api/dates/[id]/departure', requestId: locals.requestId }, { codes: CODES, passUpstream: [401] });
  }
};

export const DELETE: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  if (!UUID_RE.test(params.id)) return json({ error: 'invalid_id' }, 400);
  try {
    const { data } = await pgPostRpc<Record<string, unknown>>(env, 'trip_departure_undo', jwt, { p_date_id: params.id });
    return jsonNoStore({ trip: data[0] ?? null });
  } catch (err) {
    return pgErrorResponse(err, { route: 'DELETE /api/dates/[id]/departure', requestId: locals.requestId }, { codes: CODES, passUpstream: [401] });
  }
};
