/**
 * The writes behind «Añadir al plan», one home each (ADR-139 p3): a
 * performance (or a run of them), a date (or a series), an unavailability.
 * The quick add and the line module's performance form call the same ones, so
 * the hold-notice follow-up, the feeds a write refreshes and what «Deshacer»
 * deletes are written once.
 *
 * Only the existing endpoints: POST /api/performances(/series), /api/dates
 * (/series), /api/availability. No migration behind any of this.
 */

import { fetchJSON, mutateJSON } from './api';
import { invalidateDateFeeds } from './date';
import type { PerformanceCreate, PerformanceSeriesCreate } from './performance';
import { bornHoldNotice, isHoldStatus, isValidHoldNotice } from './performance';

type Client = {
  invalidateQueries: (filters: { queryKey: readonly unknown[] }) => Promise<void>;
};

export type CreatedPerformance = { id: string; slug: string | null; workspace_id: string };

/**
 * ¿Escribe en el plan? (`edit:performance`, la regla de funciones y fechas).
 * Sin proyecto, en ALGUNO: la puerta de «Nueva función / fecha» en ⌘K. Con
 * proyecto, en ése: la de «+ función» en la ficha del bolo. Solo un «no»
 * explícito esconde: mientras no responde, o si falla, se ofrece (la
 * escritura sigue gateada por la RPC).
 */
export function planAccessQueryOptions(projectId?: string) {
  return {
    queryKey: projectId ? (['plan-access', projectId] as const) : (['plan-access'] as const),
    enabled: projectId === undefined || Boolean(projectId),
    retry: false,
    staleTime: 5 * 60_000,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<{ edit: boolean }>(
        projectId ? `/api/performances/access?project_id=${encodeURIComponent(projectId)}` : '/api/performances/access',
        signal,
      ),
  };
}

/** Every feed that draws a performance. */
export const PERF_FEEDS = [
  'planner-performances',
  'planner-season-performances',
  // The Agenda's window and the decisions' (confirming an option from its line, 218).
  'planner-agenda-performances',
  'calendar-performances',
  'line-performances',
  'line-money-fees',
  'money-bolos',
  'today-performances',
  'pulse-performances',
  // The number of the performance (tarea 212): confirming an option moves it.
  'performance-ordinal',
  'tour-past-performances',
  'season-record-performances',
  // Hoy's weather (216): «al aire libre» or the running order changed.
  'hoy-weather',
] as const;

export async function invalidatePerformanceFeeds(client: Client): Promise<void> {
  await Promise.all(PERF_FEEDS.map((k) => client.invalidateQueries({ queryKey: [k] })));
}

/**
 * The notice to send after create, or undefined: only a hold carries one, and
 * an empty field means «the standard default», which NULL already says,
 * unless the standard's day is already behind (`bornHoldNotice`, from the
 * first day of a run: the later days' deadlines fall later still).
 */
export function holdNoticeToSend(
  status: string | undefined,
  notice: number | null,
  firstDay?: string | null,
  today?: string | null,
): number | undefined {
  if (!status || !isHoldStatus(status)) return undefined;
  if (notice != null) return isValidHoldNotice(notice) ? notice : undefined;
  return firstDay && today ? bornHoldNotice(firstDay, today) : undefined;
}

/**
 * One performance, or a run (two or more days: ONE atomic write, ADR-084 §1).
 * The create RPC does not know `hold_notice_days`, so a typed notice rides a
 * follow-up PATCH; its failure does not undo the gig (`noticeFailed`).
 */
export async function createPerformances(
  input: PerformanceCreate | PerformanceSeriesCreate,
  notice: number | null,
  today?: string,
): Promise<{ rows: CreatedPerformance[]; noticeFailed: boolean; startFailed: boolean }> {
  let rows: CreatedPerformance[];
  // P4, review 4: an hour asked for and not kept is said, not swallowed.
  let startFailed = false;
  if (Array.isArray(input.performed_at)) {
    const body = await mutateJSON<{ performances: CreatedPerformance[]; start_missing?: string[] }>('POST', '/api/performances/series', input);
    rows = body?.performances ?? [];
    startFailed = (body?.start_missing?.length ?? 0) > 0;
  } else {
    const body = await mutateJSON<{ performance: CreatedPerformance & { start_at?: string | null } }>('POST', '/api/performances', input);
    rows = body?.performance ? [body.performance] : [];
    startFailed = Boolean('start_at' in input && input.start_at && body?.performance && !body.performance.start_at);
  }
  if (rows.length === 0) throw new Error('Malformed response');
  const firstDay = Array.isArray(input.performed_at) ? [...input.performed_at].sort()[0] : input.performed_at;
  const send = holdNoticeToSend(input.status, notice, firstDay, today);
  let noticeFailed = false;
  if (send !== undefined) {
    try {
      await Promise.all(rows.map((r) => mutateJSON('PATCH', `/api/performances/${r.id}`, { hold_notice_days: send })));
    } catch {
      noticeFailed = true;
    }
  }
  return { rows, noticeFailed, startFailed };
}

export async function undoPerformances(ids: readonly string[], client: Client): Promise<void> {
  await Promise.all(ids.map((id) => mutateJSON('DELETE', `/api/performances/${id}`)));
  await invalidatePerformanceFeeds(client);
}

/** One date row, or a series (ADR-084 §1). Returns the ids «Deshacer» deletes. */
export async function createDates(input: { series: boolean; body: Record<string, unknown> }): Promise<string[]> {
  if (input.series) {
    const body = await mutateJSON<{ dates: { id: string }[] }>('POST', '/api/dates/series', input.body);
    return (body?.dates ?? []).map((r) => r.id);
  }
  const body = await mutateJSON<{ date: { id: string } }>('POST', '/api/dates', input.body);
  if (!body?.date) throw new Error('Malformed response');
  return [body.date.id];
}

export async function undoDates(ids: readonly string[], client: Client): Promise<void> {
  await Promise.all(ids.map((id) => mutateJSON('DELETE', `/api/dates/${id}`)));
  invalidateDateFeeds(client);
}

export type AvailabilityInput = {
  workspace_id: string;
  person_id: string | null;
  starts_on: string;
  ends_on: string;
  certainty: 'unavailable' | 'tentative';
  note: string | null;
};

export async function createAvailability(input: AvailabilityInput): Promise<string | null> {
  const body = await mutateJSON<{ block?: { id?: string } }>('POST', '/api/availability', input);
  return body?.block?.id ?? null;
}

export async function undoAvailability(id: string, client: Client): Promise<void> {
  await mutateJSON('DELETE', `/api/availability/${id}`);
  await Promise.all([
    client.invalidateQueries({ queryKey: ['planner-availability'] }),
    client.invalidateQueries({ queryKey: ['planner-agenda-availability'] }),
    client.invalidateQueries({ queryKey: ['planner-season-availability'] }),
  ]);
}
