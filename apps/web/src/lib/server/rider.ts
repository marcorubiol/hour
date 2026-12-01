/**
 * Server side of the master rider (tarea 199): the columns a client reads, the
 * edit check and the body parse every rider route shares.
 */

import * as v from 'valibot';
import { pgGet, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { json } from '$lib/server/http';
import { privateFileFromUrl } from '$lib/server/files';
export type { PublicShow } from '$lib/rider-version';

export const RIDER_VERSION_COLS = 'id,version,title,summary,file_url,change_note,created_at';
export const RIDER_EVENT_COLS = 'id,kind,version_number,note,created_at';

/** The active public link of a show, as the team sees it (never the row's internals). */
export interface PublicShareOut {
  token: string;
  headline: string | null;
  public_notes: string | null;
  contact_email: string | null;
  created_at: string;
}

export function shareOut(row: (PublicShareOut & Record<string, unknown>) | null | undefined): PublicShareOut | null {
  if (!row?.token) return null;
  const { token, headline, public_notes, contact_email, created_at } = row;
  return { token, headline, public_notes, contact_email, created_at };
}

/** What carries a share token (a bearer capability): never in any cache. */
export const NO_STORE = { 'cache-control': 'private, no-store' };

/**
 * May the caller hang this file on the project's rider? A link or no file:
 * yes (the RPC validates its shape). A private file of the space: only if
 * the object exists and the caller uploaded it, or already reads it (this
 * show's rider, or a material they see). The RPC then refuses a file another
 * show holds (`publish_project_rider_version`), so a path seen once can
 * never be re-hung where other people, or the public sheet, would read it.
 */
export async function canUseRiderFile(
  env: SupabaseEnv,
  jwt: string,
  sub: string,
  bucket: R2Bucket | undefined,
  projectId: string,
  url: string | null | undefined,
): Promise<'ok' | 'missing' | 'forbidden'> {
  const file = privateFileFromUrl(url);
  if (!file) return 'ok';
  if (file.use !== 'asset' || !bucket) return 'forbidden';
  const head = await bucket.head(file.key);
  if (!head) return 'missing';
  if (head.customMetadata?.uploaded_by === sub) return 'ok';
  const [rider, asset] = await Promise.all([
    pgGet<{ id: string }>(env, 'project_rider_version', jwt, {
      search: { select: 'id', project_id: `eq.${projectId}`, file_url: `eq.${url}`, limit: '1' },
    }),
    pgGet<{ id: string }>(env, 'asset_version', jwt, {
      search: { select: 'id', url: `eq.${url}`, workspace_id: `eq.${file.workspaceId}`, deleted_at: 'is.null', limit: '1' },
    }),
  ]);
  return rider.data[0] || asset.data[0] ? 'ok' : 'forbidden';
}

/** May the caller write the rider of this project (`edit:performance`)? False on any doubt. */
export async function canEditProject(env: SupabaseEnv, jwt: string, projectId: string): Promise<boolean> {
  try {
    const { data } = await pgPostRpc<boolean>(env, 'has_permission', jwt, {
      p_project_id: projectId,
      p_perm: 'edit:performance',
    });
    return data[0] === true;
  } catch {
    return false;
  }
}

/** The JSON body against a schema: the parsed value, or the 400 to answer. */
export async function parseBody<S extends v.GenericSchema>(
  request: Request,
  schema: S,
): Promise<{ ok: true; value: v.InferOutput<S> } | { ok: false; response: Response }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return { ok: false, response: json({ error: 'invalid_body' }, 400) };
  }
  const parsed = v.safeParse(schema, raw);
  if (!parsed.success) {
    return {
      ok: false,
      response: json(
        {
          error: 'invalid_body',
          issues: parsed.issues.map((i) => ({ path: i.path?.map((p) => p.key).join('.'), message: i.message })),
        },
        400,
      ),
    };
  }
  return { ok: true, value: parsed.output };
}

export const RIDER_ERROR_CODES = {
  '22023': { status: 400, error: 'invalid_input' },
  '22P02': { status: 400, error: 'invalid_input' },
  '23514': { status: 400, error: 'invalid_input' },
  '42501': { status: 403, error: 'forbidden' },
  P0002: { status: 409, error: 'no_master_rider' },
} as const;

// ── The public show sheet (`/api/public/show/:token` and its `./file`) ──────

/** A share token: 24 random bytes in URL-safe base64 (32 chars); a little slack either way. */
export const SHOW_TOKEN = /^[A-Za-z0-9_-]{20,128}$/;
/** Per IP, shared by the sheet and its file: a reader never comes near it, a token walker does. */
export const PUBLIC_SHOW_RULE = { limit: 120, windowSec: 300 };
/** A revoked link dies on the next request, and the token never leaves in a Referer. */
export const PUBLIC_HEADERS = { 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer' };

/**
 * The private file path of the current rider behind an active token, for the
 * Worker to serve. `get_public_show_file` is service_role only: anon never
 * sees the path (it carries the space id and the R2 key). Null without the
 * service key, for a dead token or a rider that is not a private file.
 */
export async function publicShowFilePath(
  env: SupabaseEnv & { SUPABASE_SERVICE_ROLE_KEY?: string },
  token: string,
): Promise<string | null> {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  const res = await fetch(new URL('/rest/v1/rpc/get_public_show_file', env.PUBLIC_SUPABASE_URL).toString(), {
    method: 'POST',
    headers: {
      apikey: key,
      'content-type': 'application/json',
      accept: 'application/json',
      ...(key.startsWith('eyJ') ? { authorization: `Bearer ${key}` } : {}),
    },
    body: JSON.stringify({ p_token: token }),
  });
  if (!res.ok) throw new Error(`get_public_show_file: ${res.status}`);
  const path: unknown = await res.json();
  return typeof path === 'string' ? path : null;
}
