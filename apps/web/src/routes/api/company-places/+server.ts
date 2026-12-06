/**
 * /api/company-places — the company's places (G2, ADR-276).
 *
 * GET ?workspace_ids=uuid,…&lang=es&venues=…&cities=…&routes=… → `{ items,
 * maps }`: the places of HERE (`contextFrom`: a venue, a city, a route) of
 * the spaces the reader is a member of (RLS), and the reader's own visits
 * still to be asked about. A Google place carries its fresh name, address
 * and link in `display` when the key is there (Place Details, cached 30 min
 * in the Worker, never stored; the client keeps it for the session only), so
 * a read costs Google only the few places it shows. A place from
 * OpenStreetMap (ADR-294) carries its own name and address (ODbL lets Zerø Tour
 * keep them). `maps` says whether a search provider is configured, so
 * «Comer» knows what to offer.
 *
 * GET ?ids=uuid,…&lang=es → `{ items, maps }`: exactly those places (RLS),
 * with the same fresh names, whatever the context: the places the running
 * order's meals point at (ADR-308, «Cena 21h · Le Bibent»).
 *
 * POST `CompanyPlaceCreateSchema` → `{ place }`. A direct RLS insert
 * (`is_workspace_editor`: not a viewer); who said it defaults to the writer's
 * person (trigger). Saving the same provider's place twice keeps one row
 * (`company_place_ref_once`): the kind and note are updated instead. Of a
 * Google place only the id is kept (the trigger drops a name sent with it).
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgGet, pgInsert, pgPatch, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, jsonNoStore, UUID_RE } from '$lib/server/http';
import { jwtSubject } from '$lib/server/auth';
import { cached, quotaTaker, workerCache } from '$lib/server/maps/call';
import { GOOGLE_TTL, googleKey, placeDetails } from '$lib/server/maps/google';
import { mapsConfigured } from '$lib/server/maps';
import { QuotaSpent } from '$lib/server/maps/types';
import { COMPANY_PLACE_SELECT, CompanyPlaceCreateSchema, contextFrom, placesToSend, type CompanyPlace } from '$lib/company-place';

const LANGS = new Set(['es', 'ca', 'en', 'fr']);
/** Fresh names for at most this many Google places per read. */
const DETAILS_MAX = 12;

export const GET: RequestHandler = async ({ request, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  const list = (key: string) => [...new Set((url.searchParams.get(key) ?? '').split(',').map((s) => s.trim()).filter((s) => UUID_RE.test(s)))];
  const spaces = list('workspace_ids');
  const ids = list('ids').slice(0, 50);
  if (spaces.length === 0 && ids.length === 0) return json({ error: 'invalid_query' }, 400);
  const lang = LANGS.has(url.searchParams.get('lang') ?? '') ? (url.searchParams.get('lang') as string) : 'es';

  try {
    const search = new URLSearchParams({ select: COMPANY_PLACE_SELECT, order: 'created_at.asc', limit: '1000' });
    if (ids.length > 0) search.set('id', `in.(${ids.join(',')})`);
    else search.set('workspace_id', `in.(${spaces.join(',')})`);
    const me = jwtSubject(jwt);
    const { data: everything } = await pgGet<CompanyPlace>(env, 'company_place', jwt, { search });
    const data = ids.length > 0 ? everything : placesToSend(everything, contextFrom((k) => url.searchParams.get(k)), me, Date.now());
    const wsOf = [...new Set(data.map((p) => p.workspace_id))];
    // Who said it, by the name the space knows them by (`person` itself is not readable).
    const who = [...new Set(data.map((p) => p.said_by).filter((id): id is string => Boolean(id)))];
    if (who.length > 0) {
      const { data: people } = await pgGet<{ person_id: string; workspace_id: string; full_name: string }>(env, 'workspace_person', jwt, {
        search: new URLSearchParams({ select: 'person_id,workspace_id,full_name', person_id: `in.(${who.join(',')})`, workspace_id: `in.(${wsOf.join(',')})` }),
      });
      const names = new Map(people.map((p) => [`${p.workspace_id}:${p.person_id}`, p.full_name]));
      for (const p of data) if (p.said_by) p.said = { full_name: names.get(`${p.workspace_id}:${p.said_by}`) ?? null };
    }
    const key = googleKey(platform.env);
    if (key) {
      const google = data.filter((p) => p.google_place_id).slice(0, DETAILS_MAX);
      const cache = workerCache(platform);
      await Promise.all(
        google.map(async (p) => {
          try {
            const call = { fetch, cache, take: quotaTaker(platform.env, me, p.workspace_id) };
            // A ticket only on a miss: the same place read again within 30 min costs nothing.
            p.display = await cached(cache, ['details', p.google_place_id, lang], GOOGLE_TTL, () => placeDetails(call, key, p.google_place_id!, lang));
          } catch (err) {
            if (!(err instanceof QuotaSpent)) console.warn('[company-places] details:', err);
          }
        }),
      );
    }
    return jsonNoStore({ items: data, maps: mapsConfigured(platform.env) });
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/company-places', requestId: locals.requestId }, { passUpstream: [401, 403] });
  }
};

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
  const parsed = v.safeParse(CompanyPlaceCreateSchema, raw);
  if (!parsed.success) return json({ error: 'invalid_body', hint: parsed.issues[0]?.message }, 400);
  const body = parsed.output;
  // One spelling per place: a Google id is also the neutral reference.
  if (body.google_place_id) {
    body.place_provider = 'google';
    body.place_ref = body.google_place_id;
  }
  if (body.place_provider === 'google') {
    body.google_place_id = body.place_ref;
    body.name = null;
    body.address = null;
  }
  const select = new URLSearchParams({ select: COMPANY_PLACE_SELECT });

  try {
    // One row per provider's place and space (but a `visited` question is its own).
    if (body.place_ref && body.kind !== 'visited') {
      const { data: had } = await pgGet<CompanyPlace>(env, 'company_place', jwt, {
        search: new URLSearchParams({
          select: 'id',
          workspace_id: `eq.${body.workspace_id}`,
          place_provider: `eq.${body.place_provider}`,
          place_ref: `eq.${body.place_ref}`,
          kind: 'neq.visited',
          limit: '1',
        }),
      });
      if (had[0]) {
        const patch: Record<string, unknown> = { kind: body.kind };
        if (body.note !== undefined) patch.note = body.note;
        const s = new URLSearchParams(select);
        s.set('id', `eq.${had[0].id}`);
        const { data } = await pgPatch<CompanyPlace>(env, 'company_place', jwt, patch, { search: s });
        if (data[0]) return json({ place: data[0] });
      }
    }
    const { data } = await pgInsert<CompanyPlace>(env, 'company_place', jwt, body, { search: select });
    if (!data[0]) return json({ error: 'forbidden' }, 403);
    return json({ place: data[0] }, 201);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/company-places', requestId: locals.requestId },
      { passUpstream: [401, 403], codes: { '42501': { status: 403, error: 'forbidden' }, '23514': { status: 400, error: 'invalid_body' }, '23505': { status: 409, error: 'duplicate' } } },
    );
  }
};
