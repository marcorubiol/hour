/**
 * GET /api/public/availability/:token — la disponibilidad compartida
 * (tarea 200). Sin sesión: el token (24 bytes aleatorios) ES el permiso,
 * revocable y con caducidad. `get_public_availability` corre como anon y ya
 * devuelve solo días ocupados y, si el dueño lo quiere, la ciudad; nunca
 * proyecto, sala, título, notas, dinero, espacio ni correo.
 *
 * `?from=YYYY-MM-DD&to=YYYY-MM-DD` opcionales; la RPC recorta la ventana
 * (desde el mes actual, 366 días como mucho). Un token que no existe, está
 * revocado o caducado es 404, sin distinguir cuál (no es un oráculo).
 *
 * `cache-control: private, no-store`: revocar muerde en la siguiente
 * petición. `referrer-policy: no-referrer`: la URL lleva el permiso.
 * Tope por IP en KV (sin binding, en local, no limita).
 */

import type { RequestHandler } from './$types';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { allowRequest, clientIp } from '$lib/server/rate-limit';
import { AVAILABILITY_TOKEN, isoDayOrNull, type PublicAvailability } from '$lib/availability-share';

const RULE = { limit: 60, windowSec: 300 };
const HEADERS = { 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer' };

function answer(body: unknown, status = 200): Response {
  return json(body, status, HEADERS);
}

export const GET: RequestHandler = async ({ params, platform, locals, request, url }) => {
  if (!platform?.env) return answer({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv & { RATE_LIMIT?: KVNamespace };

  // El contador se escribe fuera del camino crítico, como en /public/show.
  const waitUntil = platform.ctx?.waitUntil?.bind(platform.ctx);
  if (!(await allowRequest(env.RATE_LIMIT, `availability:${clientIp(request)}`, RULE, waitUntil))) {
    return answer({ error: 'rate_limited' }, 429);
  }
  if (!AVAILABILITY_TOKEN.test(params.token)) return answer({ error: 'not_found' }, 404);

  const rawFrom = url.searchParams.get('from');
  const rawTo = url.searchParams.get('to');
  const from = isoDayOrNull(rawFrom);
  const to = isoDayOrNull(rawTo);
  if ((rawFrom && !from) || (rawTo && !to)) return answer({ error: 'invalid_range' }, 400);

  try {
    const { data } = await pgPostRpc<PublicAvailability | null>(env, 'get_public_availability', null, {
      p_token: params.token,
      ...(from ? { p_from: from } : {}),
      ...(to ? { p_to: to } : {}),
    });
    const availability = data[0];
    if (!availability) return answer({ error: 'not_found' }, 404);
    return answer({ availability });
  } catch (err) {
    // Superficie anónima: el error queda opaco; el detalle, en el log.
    const res = pgErrorResponse(
      err,
      { route: 'GET /api/public/availability/[token]', requestId: locals.requestId },
      { passUpstream: [] },
    );
    for (const [k, val] of Object.entries(HEADERS)) res.headers.set(k, val);
    return res;
  }
};
