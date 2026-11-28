/**
 * PATCH /api/expenses/:id — edit an expense's fields. Direct PostgREST
 * PATCH: expense_update RLS gates on edit:money and is NOT claim-bound,
 * and the row stays SELECT-visible after a field edit (ADR-048 only
 * bites soft-deletes). Whitelisted by ExpensePatchSchema.
 *
 * DELETE /api/expenses/:id — soft-delete via the `delete_expense` RPC
 * (ADR-048 rule: expense has no DELETE policy and a deleted_at PATCH
 * would 42501 by construction).
 *
 * Auth: Bearer JWT required.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { ExpensePatchSchema, type ExpenseItem } from '$lib/expense';
import { pgGet, pgPatch, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { deletePrivateFile } from '$lib/server/files';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';

const IdSchema = v.pipe(v.string(), v.uuid());

export const PATCH: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const idParsed = v.safeParse(IdSchema, params.id);
  if (!idParsed.success) return json({ error: 'invalid_id' }, 400);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_body' }, 400);
  }

  const parsed = v.safeParse(ExpensePatchSchema, raw);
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
  const patch = parsed.output;
  if (Object.keys(patch).length === 0) {
    return json({ error: 'empty_patch' }, 400);
  }

  const search = new URLSearchParams();
  search.set('id', `eq.${idParsed.output}`);
  search.set('deleted_at', 'is.null');

  try {
    const { data } = await pgPatch<ExpenseItem>(env, 'expense', jwt, patch, { search });
    if (data.length === 0) return json({ error: 'not_found' }, 404);
    return json({ expense: data[0] });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'PATCH /api/expenses/[id]', requestId: locals.requestId },
      {
        codes: { '23514': { status: 400, error: 'constraint_violation' } },
        passUpstream: [401, 403],
      },
    );
  }
};

export const DELETE: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const idParsed = v.safeParse(IdSchema, params.id);
  if (!idParsed.success) return json({ error: 'invalid_id' }, 400);

  try {
    // K6 (ADR-272): the ticket goes with its expense. Read before the delete
    // (after it, RLS no longer shows the row); the object goes only when no
    // other live expense of the space carries the same photo (a content hash).
    const { data: rows } = await pgGet<{ receipt_url: string | null; workspace_id: string }>(env, 'expense', jwt, {
      search: { id: `eq.${idParsed.output}`, select: 'receipt_url,workspace_id' },
    });
    await pgPostRpc(env, 'delete_expense', jwt, { p_expense_id: idParsed.output });
    const receipt = rows[0]?.receipt_url;
    if (receipt?.startsWith('/api/files/')) {
      const { data: others } = await pgGet<{ id: string }>(env, 'expense', jwt, {
        search: { receipt_url: `eq.${receipt}`, workspace_id: `eq.${rows[0]!.workspace_id}`, select: 'id', limit: '1' },
      });
      if (others.length === 0) await deletePrivateFile(platform.env.MEDIA, receipt);
    }
    return new Response(null, { status: 204 });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'DELETE /api/expenses/[id]', requestId: locals.requestId },
      { codes: { '42501': { status: 404, error: 'not_found' } } },
    );
  }
};
