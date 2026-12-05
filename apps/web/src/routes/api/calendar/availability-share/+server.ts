import { appOrigin } from '$lib/app-origin';
/**
 * La disponibilidad compartible de quien llama (tarea 200).
 *
 * Solo por RPC (`user_availability_share` es deny-all incluso para
 * authenticated, como `user_calendar_feed`), y cada RPC actúa sobre
 * `public.current_user_id()`: nadie toca el enlace de otro.
 *
 *   GET    → `{ share: AvailabilityShare | null }`, con la URL pública entera
 *   POST   → revoca el anterior y emite uno nuevo de 1 año (`201`); `{ show_city? }`
 *   PATCH  → cambia `show_city` del activo; `{ show_city }`
 *   DELETE → revoca el activo
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';
import {
  AvailabilityShareCreateSchema,
  AvailabilityShareToggleSchema,
  toAvailabilityShare,
} from '$lib/availability-share';

type ShareRow = Parameters<typeof toAvailabilityShare>[0];

const SHARE_CODES = {
  '42501': { status: 401, error: 'unauthorized' },
  '22023': { status: 400, error: 'invalid_body' },
  P0002: { status: 404, error: 'not_found' },
};

const ROUTE = '/api/calendar/availability-share';

type Ready = { fail: Response } | { fail?: undefined; env: SupabaseEnv; jwt: string };

function ready(request: Request, platform: App.Platform | undefined): Ready {
  if (!platform?.env) return { fail: jsonNoStore({ error: 'platform_unavailable' }, 500) };
  const jwt = extractAccessToken(request);
  if (!jwt) return { fail: jsonNoStore({ error: 'missing_authorization' }, 401) };
  return { env: platform.env as unknown as SupabaseEnv, jwt };
}

async function readBody(request: Request, empty: unknown): Promise<unknown> {
  const text = await request.text();
  return text.trim() ? JSON.parse(text) : empty;
}

export const GET: RequestHandler = async ({ request, platform, locals, url }) => {
  const r = ready(request, platform);
  if (r.fail) return r.fail;
  try {
    const { data } = await pgPostRpc<ShareRow>(r.env, 'get_my_availability_share', r.jwt, {});
    const row = data.find(Boolean) ?? null;
    return jsonNoStore({ share: row ? toAvailabilityShare(row, appOrigin(platform?.env)) : null });
  } catch (err) {
    return pgErrorResponse(err, { route: `GET ${ROUTE}`, requestId: locals.requestId }, { codes: SHARE_CODES });
  }
};

export const POST: RequestHandler = async ({ request, platform, locals, url }) => {
  const r = ready(request, platform);
  if (r.fail) return r.fail;
  let raw: unknown;
  try {
    raw = await readBody(request, {});
  } catch {
    return jsonNoStore({ error: 'invalid_body' }, 400);
  }
  const parsed = v.safeParse(AvailabilityShareCreateSchema, raw);
  if (!parsed.success) return jsonNoStore({ error: 'invalid_body' }, 400);

  try {
    const { data } = await pgPostRpc<ShareRow>(r.env, 'create_my_availability_share', r.jwt, {
      p_show_city: parsed.output.show_city,
    });
    const row = data.find(Boolean);
    if (!row) return jsonNoStore({ error: 'create_failed' }, 502);
    return jsonNoStore({ share: toAvailabilityShare(row, appOrigin(platform?.env)) }, 201);
  } catch (err) {
    return pgErrorResponse(err, { route: `POST ${ROUTE}`, requestId: locals.requestId }, { codes: SHARE_CODES });
  }
};

export const PATCH: RequestHandler = async ({ request, platform, locals, url }) => {
  const r = ready(request, platform);
  if (r.fail) return r.fail;
  let raw: unknown;
  try {
    raw = await readBody(request, null);
  } catch {
    return jsonNoStore({ error: 'invalid_body' }, 400);
  }
  const parsed = v.safeParse(AvailabilityShareToggleSchema, raw);
  if (!parsed.success) return jsonNoStore({ error: 'invalid_body' }, 400);

  try {
    const { data } = await pgPostRpc<ShareRow>(r.env, 'update_my_availability_share', r.jwt, {
      p_show_city: parsed.output.show_city,
    });
    const row = data.find(Boolean);
    if (!row) return jsonNoStore({ error: 'not_found' }, 404);
    return jsonNoStore({ share: toAvailabilityShare(row, appOrigin(platform?.env)) });
  } catch (err) {
    return pgErrorResponse(err, { route: `PATCH ${ROUTE}`, requestId: locals.requestId }, { codes: SHARE_CODES });
  }
};

export const DELETE: RequestHandler = async ({ request, platform, locals }) => {
  const r = ready(request, platform);
  if (r.fail) return r.fail;
  try {
    await pgPostRpc(r.env, 'revoke_my_availability_share', r.jwt, {});
    return jsonNoStore({ revoked: true });
  } catch (err) {
    return pgErrorResponse(err, { route: `DELETE ${ROUTE}`, requestId: locals.requestId }, { codes: SHARE_CODES });
  }
};
