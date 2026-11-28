/**
 * /api/company-places — the company's places (G2, ADR-276).
 *
 * GET ?workspace_ids=uuid,…&lang=es → `{ items, maps }`: every place of
 * those spaces the reader is a member of (RLS). A Google place carries its
 * fresh name, address and link in `display` when the key is there (Place
 * Details, never stored; the client keeps it for the session only). `maps`
 * says whether Google is configured, so «Comer» knows what to offer.
 *
 * POST `CompanyPlaceCreateSchema` → `{ place }`. A direct RLS insert
 * (`is_workspace_internal_member`); who said it defaults to the writer's
 * person (trigger). Saving the same Google place twice keeps one row
 * (`company_place_google_once`): the kind and note are updated instead.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgGet, pgInsert, pgPatch, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, jsonNoStore, UUID_RE } from '$lib/server/http';
import { mapsKey, placeDetails, quotaTaker, QuotaSpent } from '$lib/server/google-maps';
import { COMPANY_PLACE_SELECT, CompanyPlaceCreateSchema, type CompanyPlace } from '$lib/company-place';

const LANGS = new Set(['es', 'ca', 'en', 'fr']);
/** Fresh names for at most this many Google places per read. */
const DETAILS_MAX = 30;

export const GET: RequestHandler = async ({ request, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  const spaces = [...new Set((url.searchParams.get('workspace_ids') ?? '').split(',').map((s) => s.trim()).filter((s) => UUID_RE.test(s)))];
  if (spaces.length === 0) return json({ error: 'invalid_query' }, 400);
  const lang = LANGS.has(url.searchParams.get('lang') ?? '') ? (url.searchParams.get('lang') as string) : 'es';

  try {
    const search = new URLSearchParams({ select: COMPANY_PLACE_SELECT, workspace_id: `in.(${spaces.join(',')})`, order: 'created_at.asc', limit: '1000' });
    const { data } = await pgGet<CompanyPlace>(env, 'company_place', jwt, { search });
    // Who said it, by the name the space knows them by (`person` itself is not readable).
    const who = [...new Set(data.map((p) => p.said_by).filter((id): id is string => Boolean(id)))];
    if (who.length > 0) {
      const { data: people } = await pgGet<{ person_id: string; workspace_id: string; full_name: string }>(env, 'workspace_person', jwt, {
        search: new URLSearchParams({ select: 'person_id,workspace_id,full_name', person_id: `in.(${who.join(',')})`, workspace_id: `in.(${spaces.join(',')})` }),
      });
      const names = new Map(people.map((p) => [`${p.workspace_id}:${p.person_id}`, p.full_name]));
      for (const p of data) if (p.said_by) p.said = { full_name: names.get(`${p.workspace_id}:${p.said_by}`) ?? null };
    }
    const key = mapsKey(platform.env);
    if (key) {
      const google = data.filter((p) => p.google_place_id).slice(0, DETAILS_MAX);
      await Promise.all(
        google.map(async (p) => {
          try {
            const deps = { key, fetch, take: quotaTaker(env, jwt, p.workspace_id) };
            p.display = await placeDetails(deps, p.google_place_id!, lang);
          } catch (err) {
            if (!(err instanceof QuotaSpent)) console.warn('[company-places] details:', err);
          }
        }),
      );
    }
    return jsonNoStore({ items: data, maps: Boolean(key) });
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
  const select = new URLSearchParams({ select: COMPANY_PLACE_SELECT });

  try {
    // One row per Google place and space (but a `visited` question is its own).
    if (body.google_place_id && body.kind !== 'visited') {
      const { data: had } = await pgGet<CompanyPlace>(env, 'company_place', jwt, {
        search: new URLSearchParams({ select: 'id', workspace_id: `eq.${body.workspace_id}`, google_place_id: `eq.${body.google_place_id}`, kind: 'neq.visited', limit: '1' }),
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
