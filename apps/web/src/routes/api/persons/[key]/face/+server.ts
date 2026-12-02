/**
 * La cara de una persona de fuera (ADR-325, tarea 204, primera parte): una
 * foto subida A MANO desde su ficha. Va al dossier del espacio
 * (`workspace_person.face_url`), nunca a la persona portable (`person`).
 *
 * POST /api/persons/<person_id>/face?workspace_id=<espacio> (cuerpo: un JPEG
 *     cuadrado, ya recortado y reducido por la pantalla) → { face_url }.
 * DELETE (la misma ruta) → { face_url: null }; el fichero se borra si ningún
 *     otro dossier del espacio lo lleva.
 *
 * La puerta es `set_workspace_person_face` (la del resto del dossier: quien
 * escribe personas en el espacio y lee esta). Se pregunta ANTES de escribir en
 * R2, dejando la cara que tenía: nadie llena la carpeta de un espacio ajeno.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { jwtSubject } from '$lib/server/auth';
import { pgGet, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';
import { deletePrivateFile, putPrivateFile, readFileUpload } from '$lib/server/files';

type Ctx = Parameters<RequestHandler>[0];
const Uuid = v.pipe(v.string(), v.uuid());
const ERRORS = { codes: { '42501': { status: 404, error: 'not_found' } } };

interface Gate {
  env: SupabaseEnv;
  jwt: string;
  sub: string;
  bucket: R2Bucket;
  ws: string;
  person: string;
}

function guard({ request, params, url, platform }: Ctx): Gate | Response {
  const bucket = platform?.env?.MEDIA;
  if (!platform?.env || !bucket) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  const sub = jwt ? jwtSubject(jwt) : null;
  if (!jwt || !sub) return jsonNoStore({ error: 'missing_authorization' }, 401);
  const ws = url.searchParams.get('workspace_id') ?? '';
  if (!v.is(Uuid, params.key) || !v.is(Uuid, ws)) return jsonNoStore({ error: 'not_found' }, 404);
  return { env: platform.env as unknown as SupabaseEnv, jwt, sub, bucket, ws: ws.toLowerCase(), person: params.key.toLowerCase() };
}

/** The face the dossier carries now (RLS: none for whoever cannot read it). */
async function current(g: Gate): Promise<string | null> {
  const { data } = await pgGet<{ face_url: string | null }>(g.env, 'workspace_person', g.jwt, {
    search: { workspace_id: `eq.${g.ws}`, person_id: `eq.${g.person}`, deleted_at: 'is.null', select: 'face_url' },
  });
  return data[0]?.face_url ?? null;
}

/** Through the gate: throws 42501 for whoever may not write this dossier. */
async function write(g: Gate, url: string | null): Promise<void> {
  await pgPostRpc(g.env, 'set_workspace_person_face', g.jwt, { p_workspace_id: g.ws, p_person_id: g.person, p_face_url: url });
}

/** The old file goes, unless another dossier of the space carries the same face. */
async function dropOld(g: Gate, old: string | null, now: string | null) {
  if (!old || old === now) return;
  const { data } = await pgGet<{ person_id: string }>(g.env, 'workspace_person', g.jwt, {
    search: { workspace_id: `eq.${g.ws}`, face_url: `eq.${old}`, select: 'person_id', limit: '1' },
  });
  if (!data[0]) await deletePrivateFile(g.bucket, old);
}

export const POST: RequestHandler = async (event) => {
  const g = guard(event);
  if (g instanceof Response) return g;
  try {
    // The gate first, writing the face it already has: refused here, nothing reaches R2.
    const old = await current(g);
    await write(g, old);
    const bytes = await readFileUpload(event.request, 'face');
    if (bytes === 'too_large') return jsonNoStore({ error: 'too_large' }, 413);
    if (bytes === 'unsupported') return jsonNoStore({ error: 'unsupported' }, 415);
    const url = await putPrivateFile(g.bucket, g.ws, 'face', bytes, g.sub);
    await write(g, url);
    await dropOld(g, old, url);
    return jsonNoStore({ face_url: url });
  } catch (err) {
    return pgErrorResponse(err, { route: 'POST /api/persons/[key]/face', requestId: event.locals.requestId }, ERRORS);
  }
};

export const DELETE: RequestHandler = async (event) => {
  const g = guard(event);
  if (g instanceof Response) return g;
  try {
    const old = await current(g);
    await write(g, null);
    await dropOld(g, old, null);
    return jsonNoStore({ face_url: null });
  } catch (err) {
    return pgErrorResponse(err, { route: 'DELETE /api/persons/[key]/face', requestId: event.locals.requestId }, ERRORS);
  }
};
