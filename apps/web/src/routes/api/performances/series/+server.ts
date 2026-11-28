/**
 * POST /api/performances/series — una función que dura varios días (ADR-084 §1).
 *
 * N filas de `performance`, un `series_id`, UNA sentencia. La atomicidad es
 * toda la razón de que esta ruta exista en vez de que el cliente haga un bucle
 * de POST /api/performances: una tanda a medio crear es indistinguible, más
 * tarde, de una tanda que alguien dejó incompleta a propósito. Calcado de
 * `/api/dates/series`, que lleva meses haciendo esto para las fechas.
 *
 * Monta sobre `create_performance_series` — SECURITY DEFINER, gateada en
 * `has_permission(project, 'edit:performance')`, que vuelve a exigir cada regla
 * pre-comprobada aquí (paridad AI=UI, ADR-078 §7: ningún camino de escritura se
 * salta el contrato).
 */
import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { PerformanceSeriesCreateSchema } from '$lib/performance';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { projectTimezone, startOffDays, writeShowStart } from '$lib/server/show-start';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';

export const POST: RequestHandler = async ({ request, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_body' }, 400);
  }
  const parsed = v.safeParse(PerformanceSeriesCreateSchema, raw);
  if (!parsed.success) {
    return json(
      {
        error: 'invalid_body',
        issues: parsed.issues.map((i) => ({
          path: i.path?.map((p) => p.key).join('.'),
          message: i.message,
        })),
      },
      400,
    );
  }
  const input = parsed.output;

  // Un día repetido no es una tanda, es un error de quien llama. Se
  // pre-comprueba para dar un 400 que dice QUÉ pasa; la RPC lo vuelve a
  // exigir, así que saltarse esta ruta no gana nada.
  if (new Set(input.performed_at).size !== input.performed_at.length) {
    return json({ error: 'invalid_body', hint: 'a series cannot repeat a day.' }, 400);
  }

  try {
    // Review 4: each day's hour must fall on that day, in the space's clock.
    if (input.start_at) {
      const tz = await projectTimezone(env, jwt, input.project_id);
      if (tz && startOffDays(input.start_at, input.performed_at, tz).length > 0) {
        return json({ error: 'invalid_body', hint: 'each start_at must fall on its day, in the space clock.' }, 400);
      }
    }
    const { data } = await pgPostRpc<Record<string, unknown>>(
      env,
      'create_performance_series',
      jwt,
      {
        p_project_id: input.project_id,
        p_performed_at: input.performed_at,
        p_venue_name: input.venue_name ?? null,
        p_city: input.city ?? null,
        p_country: input.country ? input.country.toUpperCase() : null,
        p_status: input.status ?? 'proposed',
        p_conversation_id: input.conversation_id ?? null,
        p_line_id: input.line_id ?? null,
      p_bolo_id: input.bolo_id ?? null,
      },
    );
    if (data.length === 0) return json({ error: 'create_failed' }, 502);
    // P4: each day keeps the hour typed for it (best effort, as one).
    const starts = input.start_at;
    const startMissing: string[] = [];
    if (starts) {
      await Promise.all(
        (data as Array<{ id: string; performed_at: string }>).map(async (r) => {
          const day = String(r.performed_at).slice(0, 10);
          const at = starts[day];
          if (at && !(await writeShowStart(env, jwt, r.id, at))) startMissing.push(day);
        }),
      );
    }
    // The days whose hour could not be kept: the screen says so (review 4).
    return json({ performances: data, start_missing: startMissing.sort() }, 201);
  } catch (err) {
    // RAISEs de la RPC: 22023 entrada inválida (pocos/muchos días, día
    // repetido, línea ∉ proyecto) → 400; 42501 junta «proyecto desconocido» y
    // «sin permiso» → 403, para no ser un oráculo de existencia.
    return pgErrorResponse(
      err,
      { route: 'POST /api/performances/series', requestId: locals.requestId },
      {
        codes: {
          '22023': { status: 400, error: 'invalid_input' },
          '42501': { status: 403, error: 'forbidden' },
        },
      },
    );
  }
};
