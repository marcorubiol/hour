/**
 * POST /api/contact-imports/:id/difusion (C3, ADR-263): lo importado llega a
 * la difusión de un espectáculo. Abre una conversación por organización
 * nacida o completada en esa importación (con su primer contacto), y una por
 * persona sin casa, por el alta de siempre (`create_conversation`, con sus
 * permisos: `edit:conversation` en el proyecto). Sin contactar todavía: nacen
 * en «Por escribir». Las que ya tenían una en ese espectáculo se cuentan y se
 * dejan.
 *
 * Body: `{ project_id, line_id? }`. Respuesta: `{ opened, existing, failed }`.
 * Auth: Bearer JWT; lo importado se lee con la RLS de quien llama.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgGet, pgPostRpc, PostgrestError, type SupabaseEnv } from '$lib/supabase';
import { json, UUID_RE } from '$lib/server/http';
import { pgErrorResponse } from '$lib/server/errors';
import { difusionTargets, type DifusionResult, type ImportedOrganization, type ImportedPerson } from '$lib/contact-import-difusion';

const BodySchema = v.object({
  project_id: v.pipe(v.string(), v.uuid()),
  line_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
});

/** Lo que se abre de una vez, como mucho: una hoja de salas, no un directorio. */
const MAX_TARGETS = 1000;
/** Altas a la vez. */
const PARALLEL = 4;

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
    return json({ error: 'invalid_body' }, 400);
  }
  const parsed = v.safeParse(BodySchema, raw);
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);
  const { project_id, line_id } = parsed.output;

  try {
    const [orgs, persons] = await Promise.all([
      pgGet<ImportedOrganization>(env, 'workspace_organization', jwt, {
        search: { select: 'id', import_id: `eq.${params.id}`, deleted_at: 'is.null', limit: String(MAX_TARGETS) },
      }),
      pgGet<ImportedPerson>(env, 'workspace_person', jwt, {
        search: { select: 'person_id,organization_id', import_id: `eq.${params.id}`, deleted_at: 'is.null', order: 'created_at.asc', limit: String(MAX_TARGETS) },
      }),
    ]);
    const targets = difusionTargets(orgs.data, persons.data).slice(0, MAX_TARGETS);
    const out: DifusionResult = { opened: 0, existing: 0, failed: 0 };
    for (let i = 0; i < targets.length; i += PARALLEL) {
      await Promise.all(
        targets.slice(i, i + PARALLEL).map(async (t) => {
          try {
            await pgPostRpc(env, 'create_conversation', jwt, {
              p_project_id: project_id,
              p_organization_id: t.organization_id,
              p_person_id: t.person_id,
              p_line_id: line_id ?? null,
            });
            out.opened += 1;
          } catch (err) {
            if (err instanceof PostgrestError && err.code === '23505') out.existing += 1;
            else if (err instanceof PostgrestError && err.code === '42501') throw err;
            else out.failed += 1;
          }
        }),
      );
    }
    return json(out);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/contact-imports/[id]/difusion', requestId: locals.requestId },
      { codes: { '42501': { status: 403, error: 'forbidden' } } },
    );
  }
};
