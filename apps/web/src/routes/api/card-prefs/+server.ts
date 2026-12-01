/**
 * What the folded Hoy card shows (task 183, `$lib/card-prefs`).
 *
 *   GET   ?workspaceId=…[&performanceId=…] → `CardPrefsResponse`
 *         (`get_card_display_prefs`). The bolo override is read through the
 *         performance: `bolo` needs read:money and `performance.bolo_id` is not
 *         granted on purpose, so the client never holds a bolo id it may not see.
 *   PATCH { scope: 'workspace', workspaceId, prefs } → `set_workspace_card_display_prefs`
 *         { scope: 'bolo', boloId, prefs }           → `set_bolo_card_display_prefs`
 *         `prefs: null` resets (the app default, or the company standard).
 *
 * Auth: the session's JWT; the RPCs decide. 42501 → 403.
 */
import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { json, jsonNoStore, UUID_RE } from '$lib/server/http';
import { resolveCardPrefs, sanitizeCardPrefs, type CardPrefsResponse } from '$lib/card-prefs';

const CODES = { '42501': { status: 403, error: 'forbidden_or_not_found' } };

const Prefs = v.nullable(v.record(v.string(), v.boolean()));
const Body = v.variant('scope', [
  v.object({ scope: v.literal('workspace'), workspaceId: v.pipe(v.string(), v.uuid()), prefs: Prefs }),
  v.object({ scope: v.literal('bolo'), boloId: v.pipe(v.string(), v.uuid()), prefs: Prefs }),
]);

interface Row {
  workspace_id: string | null;
  workspace: unknown;
  bolo: unknown;
  bolo_id: string | null;
  can_edit_workspace: boolean;
  can_edit_bolo: boolean;
}

export const GET: RequestHandler = async ({ request, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  const workspaceId = url.searchParams.get('workspaceId');
  const performanceId = url.searchParams.get('performanceId') || null;
  if (!workspaceId || !UUID_RE.test(workspaceId) || (performanceId && !UUID_RE.test(performanceId))) {
    return json({ error: 'invalid_params' }, 400);
  }
  try {
    const { data } = await pgPostRpc<Row>(env, 'get_card_display_prefs', jwt, { p_workspace_id: workspaceId, p_performance_id: performanceId });
    const row = data[0];
    const workspacePrefs = sanitizeCardPrefs(row?.workspace);
    const boloPrefs = sanitizeCardPrefs(row?.bolo);
    const body: CardPrefsResponse = {
      workspaceId: row?.workspace_id ?? workspaceId,
      workspacePrefs,
      boloPrefs,
      boloId: row?.bolo_id ?? null,
      canEditWorkspace: Boolean(row?.can_edit_workspace),
      canEditBolo: Boolean(row?.can_edit_bolo),
      effective: resolveCardPrefs(workspacePrefs, boloPrefs),
    };
    return jsonNoStore(body);
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/card-prefs', requestId: locals.requestId }, { codes: CODES, passUpstream: [401] });
  }
};

export const PATCH: RequestHandler = async ({ request, platform, locals }) => {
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
  const parsed = v.safeParse(Body, raw);
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);
  const b = parsed.output;
  const prefs = sanitizeCardPrefs(b.prefs);
  try {
    const { data } =
      b.scope === 'workspace'
        ? await pgPostRpc<unknown>(env, 'set_workspace_card_display_prefs', jwt, { p_workspace_id: b.workspaceId, p_prefs: prefs })
        : await pgPostRpc<unknown>(env, 'set_bolo_card_display_prefs', jwt, { p_bolo_id: b.boloId, p_prefs: prefs });
    return jsonNoStore({ prefs: sanitizeCardPrefs(data[0]) });
  } catch (err) {
    return pgErrorResponse(err, { route: 'PATCH /api/card-prefs', requestId: locals.requestId }, { codes: CODES, passUpstream: [401] });
  }
};
