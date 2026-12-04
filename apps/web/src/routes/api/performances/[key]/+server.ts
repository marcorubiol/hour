/**
 * GET /api/performances/:key
 *
 * Single performance with the full detail bundle: venue, line, project,
 * conversation (+person), crew, cast overrides, related dates, assets, and
 * the project's canonical cast (ADR-034).
 *
 * `:key` is a uuid, or a slug combined with `?ws=<workspace-slug>` (slugs
 * are unique per workspace, ADR-024).
 *
 * RLS authorizes (`has_permission(project_id, 'edit:performance')` on the base
 * table); zero rows map to 404 without confirming existence.
 *
 * Auth: Bearer JWT required.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { PerformancePatchSchema } from '$lib/performance';
import { fetchPerformanceBundle, isUuid, SHARING_COLS, SUN_COLS } from '$lib/server/performance-bundle';
import { roadsheetTeam } from '$lib/roadsheet-late';
import { PostgrestError, pgGet, pgPatch, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { rezoneScheduleInDoc } from '$lib/server/collab-schedule';
import { decodeJwtPayload } from '$lib/server/auth';
import {
  SCHEDULE_SLOT_EMBED,
  TIMESLOT_FIELDS,
  withSchedule,
  type ScheduleSlotRow,
} from '$lib/schedule-slot';
import { json } from '$lib/server/http';

/** The two clocks a running order can be typed in: its venue's, else home. */
const CLOCK_EMBED = 'venue_id,venue:venue_id(timezone)';
const SCHEDULE_HINT =
  'The running order is written through its collab doc (/api/collab/performance/<id>), not this PATCH.';

export const GET: RequestHandler = async ({ request, params, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) {
    return json(
      { error: 'missing_authorization', hint: 'Send Authorization: Bearer <supabase_jwt>.' },
      401,
    );
  }

  const key = params.key;
  const ws = url.searchParams.get('ws');
  if (!isUuid(key) && !ws) {
    return json(
      { error: 'invalid_key', hint: 'Pass a uuid, or a slug with ?ws=<workspace-slug>.' },
      400,
    );
  }

  try {
    const bundle = await fetchPerformanceBundle(env, jwt, key, ws);
    if (!bundle) return json({ error: 'not_found' }, 404);
    return json(bundle);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'GET /api/performances/[key]', requestId: locals.requestId },
      { passUpstream: [401, 403] },
    );
  }
};

/**
 * PATCH /api/performances/:key — update the operational fields of a gig
 * (ADR-043): status, performed_at, denormalized venue trio,
 * conversation/line links. Whitelisted by PerformancePatchSchema; no money,
 * no notes (collab doc owns notes, ADR-042) and NO TIMESLOTS: the running
 * order is the collab doc's too (ADR-090 P2, Marco 2026-10-10), so a body
 * that names one of the five is refused with 400 `schedule_is_live` instead
 * of being silently dropped. The response still derives the five fields
 * from the rows. RLS enforces has_permission(project_id, 'edit:performance')
 * on UPDATE.
 *
 * ADR-226: also `shared_note` (the note every shared link carries; `notes`
 * stays internal) and `venue_contact_person_id` (who the venue calls; 400
 * `not_in_team` unless that person is in the performance's team).
 *
 * PostgREST mutations can't filter through embedded joins, so slug keys
 * resolve to an id first.
 */
export const PATCH: RequestHandler = async ({ request, params, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const key = params.key;
  const ws = url.searchParams.get('ws');
  if (!isUuid(key) && !ws) {
    return json(
      { error: 'invalid_key', hint: 'Pass a uuid, or a slug with ?ws=<workspace-slug>.' },
      400,
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'invalid_body' }, 400);
  }
  if (
    typeof raw === 'object' &&
    raw !== null &&
    TIMESLOT_FIELDS.some((field) => Object.hasOwn(raw as object, field))
  ) {
    return json({ error: 'schedule_is_live', hint: SCHEDULE_HINT }, 400);
  }
  const parsed = v.safeParse(PerformancePatchSchema, raw);
  if (!parsed.success) {
    return json(
      {
        error: 'invalid_body',
        issues: parsed.issues.map((i) => ({
          path: i.path?.map((pp) => pp.key).join('.'),
          message: i.message,
        })),
      },
      400,
    );
  }
  const patch = { ...parsed.output };
  if (patch.country) patch.country = patch.country.toUpperCase();
  if (Object.keys(patch).length === 0) {
    return json({ error: 'empty_patch' }, 400);
  }

  try {
    // Resolve id + project_id in one lookup (uuid keys included — the
    // project is needed to guard relinks below).
    const lookup = new URLSearchParams();
    if (isUuid(key)) {
      lookup.set('select', `id,project_id,workspace_id,performed_at,${CLOCK_EMBED},workspace:workspace_id(timezone)`);
      lookup.set('id', `eq.${key}`);
    } else {
      lookup.set(
        'select',
        `id,project_id,workspace_id,performed_at,${CLOCK_EMBED},workspace:workspace_id!inner(slug,timezone)`,
      );
      lookup.set('slug', `eq.${key}`);
      lookup.set('workspace.slug', `eq.${ws}`);
    }
    lookup.set('deleted_at', 'is.null');
    lookup.set('limit', '1');
    const found = await pgGet<{
      id: string;
      project_id: string;
      workspace_id: string;
      performed_at: string;
      venue_id: string | null;
      venue: { timezone: string | null } | null;
      workspace: { timezone: string | null } | null;
    }>(
      env,
      'performance',
      jwt,
      { search: lookup },
    );
    if (found.data.length === 0) return json({ error: 'not_found' }, 404);
    const id = found.data[0].id;
    const projectId = found.data[0].project_id;
    const workspaceId = found.data[0].workspace_id;
    const dayBefore = found.data[0].performed_at.slice(0, 10);
    const dayAfter = typeof patch.performed_at === 'string' ? patch.performed_at.slice(0, 10) : dayBefore;
    const homeTz = found.data[0].workspace?.timezone ?? null;
    /** The running order's clock before this PATCH: the venue's, else home. */
    const clockBefore = found.data[0].venue?.timezone ?? homeTz;
    let clockAfter = clockBefore;

    // Relink guard — the create RPC enforces that conversation/line belong
    // to the performance's project; updates must hold the same invariant
    // (the FKs are unscoped, RLS only checks the performance's project).
    for (const [field, table] of [
      ['conversation_id', 'conversation'],
      ['line_id', 'line'],
    ] as const) {
      const value = patch[field];
      if (!value) continue;
      const check = new URLSearchParams();
      check.set('select', 'id');
      check.set('id', `eq.${value}`);
      check.set('project_id', `eq.${projectId}`);
      check.set('deleted_at', 'is.null');
      check.set('limit', '1');
      const row = await pgGet<{ id: string }>(env, table, jwt, { search: check });
      if (row.data.length === 0) {
        return json(
          { error: 'cross_project_link', hint: `${field} must belong to the performance's project.` },
          400,
        );
      }
    }

    // Venue is workspace-scoped (not project-scoped) — same relink guard
    // one level up (ADR-049).
    if (patch.venue_id) {
      const check = new URLSearchParams();
      check.set('select', 'id,timezone');
      check.set('id', `eq.${patch.venue_id}`);
      check.set('workspace_id', `eq.${workspaceId}`);
      check.set('deleted_at', 'is.null');
      check.set('limit', '1');
      const row = await pgGet<{ id: string; timezone: string | null }>(env, 'venue', jwt, {
        search: check,
      });
      if (row.data.length === 0) {
        return json(
          { error: 'cross_workspace_link', hint: "venue_id must belong to the performance's workspace." },
          400,
        );
      }
      clockAfter = row.data[0].timezone ?? homeTz;
    } else if ('venue_id' in patch) {
      clockAfter = homeTz; // unlinked: back to the home space's clock
    }
    // Relinked to a venue in another zone OR rescheduled to another day:
    // the running order keeps its wall clock on the new day/zone (`reinterpretSlots`).
    const dayMoved = dayBefore !== dayAfter;
    const zoneMoved = clockBefore !== null && clockAfter !== null && clockBefore !== clockAfter;
    const rezone =
      zoneMoved || dayMoved
        ? {
            from: clockBefore ?? clockAfter ?? 'UTC',
            to: clockAfter ?? clockBefore ?? 'UTC',
            days: dayMoved ? { from: dayBefore, to: dayAfter } : undefined,
          }
        : null;

    // ADR-226: the venue's contact must be someone of this performance's team
    // (the same rule the shares endpoint lists, and the one the base applies
    // when it serves the sheet). The FK alone would accept any person.
    if (patch.venue_contact_person_id) {
      const bundle = await fetchPerformanceBundle(env, jwt, id, null);
      const team = bundle
        ? roadsheetTeam(bundle.performance.crew_assignment, bundle.cast_members, bundle.performance.cast_override, bundle.going_people)
        : [];
      if (!team.some((m) => m.person_id === patch.venue_contact_person_id)) {
        return json(
          { error: 'not_in_team', hint: "venue_contact_person_id must be someone of the performance's team." },
          400,
        );
      }
    }

    const search = new URLSearchParams();
    search.set('id', `eq.${id}`);
    search.set('deleted_at', 'is.null');
    // 2: all the newer columns; 1: without the sun's (217); 0: without the sharing ones either (ADR-226).
    const setSelect = (cols: 0 | 1 | 2) =>
      search.set(
        'select',
        [
          'id,workspace_id,project_id,line_id,conversation_id,slug,performed_at,status',
          'venue_id,venue_name,city,country',
          SCHEDULE_SLOT_EMBED,
          'logistics,hospitality,technical,notes,custom_fields',
          'created_by,created_at,updated_at,deleted_at,previous_slugs,hold_notice_days',
          ...(cols >= 1 ? [SHARING_COLS] : []),
          ...(cols >= 2 ? [SUN_COLS] : []),
        ].join(','),
      );
    type PatchedRow = Record<string, unknown> & { schedule_slot: ScheduleSlotRow[] };
    let cols: 0 | 1 | 2 = 2;
    let data: PatchedRow[] = [];
    // 42703: a database without 20261203100000 (217) or 20261119150000
    // (ADR-226) cannot return their columns; the failed request wrote
    // nothing, so the same patch goes again without them in the answer. A
    // patch that names them is a real failure there: the feature does not
    // exist yet.
    const touchesSun = 'outdoor' in patch || 'audience_facing' in patch;
    const touchesSharing = 'shared_note' in patch || 'venue_contact_person_id' in patch;
    for (;;) {
      setSelect(cols);
      try {
        ({ data } = await pgPatch<PatchedRow>(env, 'performance', jwt, patch, { search }));
        break;
      } catch (err) {
        const missing = err instanceof PostgrestError && err.code === '42703';
        if (!missing || cols === 0 || touchesSun || (cols === 1 && touchesSharing)) throw err;
        cols = cols === 2 ? 1 : 0;
      }
    }
    const withSharing = cols >= 1;
    if (data.length === 0) return json({ error: 'not_found' }, 404);

    // Relinked to a venue in another zone: the running order keeps its wall
    // clock and gets new instants. AFTER the row (the venue is what the
    // person asked for; the hours follow it), and THROUGH the collab doc,
    // which manda on the running order (ADR-090 P2): a write around it would
    // be undone by its next save. If the doc cannot be reached the venue
    // change stands and the screen says the hours did not move.
    let rezoned: { moved: boolean; failed: boolean } = { moved: false, failed: false };
    if (rezone) {
      const userId = decodeJwtPayload(jwt)?.sub;
      try {
        if (typeof userId !== 'string' || !platform.env.ROADSHEET_COLLAB) {
          throw new Error('collab binding or session subject unavailable');
        }
        const r = await rezoneScheduleInDoc(
          platform.env.ROADSHEET_COLLAB,
          'performance',
          id,
          userId,
          rezone.from,
          rezone.to,
          rezone.days,
        );
        rezoned = { moved: r.applied > 0, failed: false };
        if (r.applied > 0 && r.materialized) {
          // Read the row again so its five fields already say the new hours.
          const fresh = await pgGet<PatchedRow>(
            env,
            'performance',
            jwt,
            { search },
          );
          if (fresh.data.length > 0) data[0] = fresh.data[0];
        }
      } catch (error) {
        console.error(
          JSON.stringify({
            level: 'error',
            kind: 'schedule_rezone_failed',
            request_id: locals.requestId ?? null,
            performance_id: id,
            message: error instanceof Error ? error.message : String(error),
          }),
        );
        rezoned = { moved: false, failed: true };
      }
    }

    return json({
      performance: withSchedule(
        {
          ...data[0],
          ...(withSharing ? {} : { shared_note: null, venue_contact_person_id: null }),
          ...(cols >= 2 ? {} : { outdoor: null, audience_facing: null }),
        },
      ),
      // The screen says the hours were moved to the new venue's clock, or
      // that they could not be.
      ...(rezoned.moved && rezone ? { schedule_rezoned: rezone } : {}),
      ...(rezoned.failed && rezone ? { schedule_rezone_failed: rezone } : {}),
    });
  } catch (err) {
    // 23514 = CHECK violation (country format) → the caller sent an
    // impossible combination, not a gateway fault.
    return pgErrorResponse(
      err,
      { route: 'PATCH /api/performances/[key]', requestId: locals.requestId },
      {
        codes: {
          '23514': { status: 400, error: 'constraint_violation' },
          '42501': { status: 404, error: 'not_found' },
        },
        passUpstream: [401, 403],
      },
    );
  }
};

/**
 * DELETE /api/performances/:key — soft-delete a gig created by mistake
 * (ADR-052). Goes through the `delete_performance` RPC: ADR-048 rule —
 * with the universal `deleted_at IS NULL` SELECT pattern no soft-delete
 * can ride a client PATCH; always RPC. Gated on
 * has_permission(project, 'edit:performance').
 *
 * A gig that fell through is NOT deleted — that's status `cancelled`.
 * Live, non-cancelled invoices block deletion (409).
 */
export const DELETE: RequestHandler = async ({ request, params, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;

  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const key = params.key;
  const ws = url.searchParams.get('ws');
  if (!isUuid(key) && !ws) {
    return json(
      { error: 'invalid_key', hint: 'Pass a uuid, or a slug with ?ws=<workspace-slug>.' },
      400,
    );
  }

  try {
    // Slug keys resolve to an id first (RPC takes a uuid).
    let id = key;
    if (!isUuid(key)) {
      const lookup = new URLSearchParams();
      lookup.set('select', 'id,workspace:workspace_id!inner(slug)');
      lookup.set('slug', `eq.${key}`);
      lookup.set('workspace.slug', `eq.${ws}`);
      lookup.set('deleted_at', 'is.null');
      lookup.set('limit', '1');
      const found = await pgGet<{ id: string }>(env, 'performance', jwt, { search: lookup });
      if (found.data.length === 0) return json({ error: 'not_found' }, 404);
      id = found.data[0].id;
    }

    await pgPostRpc(env, 'delete_performance', jwt, { p_performance_id: id });
    return new Response(null, { status: 204 });
  } catch (err) {
    // RPC RAISEs: 42501 collapses not-found and no-permission → 404
    // (existence is never confirmed); 23503 → live invoices block.
    return pgErrorResponse(
      err,
      { route: 'DELETE /api/performances/[key]', requestId: locals.requestId },
      {
        codes: {
          '42501': { status: 404, error: 'not_found' },
          '23503': {
            status: 409,
            error: 'performance_has_invoices',
            hint: 'Discard or cancel its invoices first — or set the gig to cancelled instead.',
          },
        },
      },
    );
  }
};
