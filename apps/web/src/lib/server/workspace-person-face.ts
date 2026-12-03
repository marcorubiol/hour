/**
 * La puerta y la escritura de la cara de un contacto (ADR-327), compartidas
 * por la subida a mano (`/api/persons/<id>/face`) y las caras sugeridas
 * (`…/face/suggest`, ADR-330).
 */

import type { RequestEvent } from '@sveltejs/kit';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { jwtSubject } from '$lib/server/auth';
import { pgGet, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { jsonNoStore } from '$lib/server/http';
import { deletePrivateFile } from '$lib/server/files';

type Ctx = Pick<RequestEvent, 'request' | 'params' | 'url' | 'platform'>;
const Uuid = v.pipe(v.string(), v.uuid());
export const FACE_ERRORS = { codes: { '42501': { status: 404, error: 'not_found' } } };

export interface FaceGate {
  env: SupabaseEnv;
  jwt: string;
  sub: string;
  bucket: R2Bucket;
  ws: string;
  person: string;
}

export function faceGuard({ request, params, url, platform }: Ctx): FaceGate | Response {
  const bucket = platform?.env?.MEDIA;
  if (!platform?.env || !bucket) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  const sub = jwt ? jwtSubject(jwt) : null;
  if (!jwt || !sub) return jsonNoStore({ error: 'missing_authorization' }, 401);
  const ws = url.searchParams.get('workspace_id') ?? '';
  const key = (params as { key?: string }).key ?? '';
  if (!v.is(Uuid, key) || !v.is(Uuid, ws)) return jsonNoStore({ error: 'not_found' }, 404);
  return { env: platform.env as unknown as SupabaseEnv, jwt, sub, bucket, ws: ws.toLowerCase(), person: key.toLowerCase() };
}

/** The face the dossier carries now (RLS: none for whoever cannot read it). */
export async function currentFace(g: FaceGate): Promise<string | null> {
  const { data } = await pgGet<{ face_url: string | null }>(g.env, 'workspace_person', g.jwt, {
    search: { workspace_id: `eq.${g.ws}`, person_id: `eq.${g.person}`, deleted_at: 'is.null', select: 'face_url' },
  });
  return data[0]?.face_url ?? null;
}

/** Through the gate: throws 42501 for whoever may not write this dossier. */
export async function writeFace(g: FaceGate, url: string | null): Promise<void> {
  await pgPostRpc(g.env, 'set_workspace_person_face', g.jwt, { p_workspace_id: g.ws, p_person_id: g.person, p_face_url: url });
}

/** The old file goes, unless another dossier of the space carries the same face. */
export async function dropOldFace(g: FaceGate, old: string | null, now: string | null) {
  if (!old || old === now) return;
  const { data } = await pgGet<{ person_id: string }>(g.env, 'workspace_person', g.jwt, {
    search: { workspace_id: `eq.${g.ws}`, face_url: `eq.${old}`, select: 'person_id', limit: '1' },
  });
  if (!data[0]) await deletePrivateFile(g.bucket, old);
}

