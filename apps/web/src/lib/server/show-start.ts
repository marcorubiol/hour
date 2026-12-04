/**
 * THE SHOW'S HOUR, WRITTEN AT CREATION (P4, revisión 28-11).
 *
 * A performance's hour is its `start` moment in the running order
 * (ADR-090). The running order is written through its collab doc, and the
 * doc is seeded from the rows the first time anybody opens it: so a gig that
 * was JUST created, whose doc does not exist yet, can take its first moment
 * as a row (`create_schedule_slot`, the user's own permission) without a
 * second writer racing the doc.
 *
 * Best effort: the gig is already created. Returns the instant written, or
 * null when it could not be.
 */
import { pgGet, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { instantToWallClock } from '$lib/datetime';
import { addDaysIso, dayKeyInTz } from '$lib/planner';

export async function writeShowStart(
  env: SupabaseEnv,
  jwt: string,
  performanceId: string,
  at: string,
): Promise<string | null> {
  try {
    await pgPostRpc(env, 'create_schedule_slot', jwt, {
      p_target_table: 'performance',
      p_target_id: performanceId,
      p_at: at,
      p_label: null,
      p_kind: 'start',
      p_ends_at: null,
      p_notes: null,
    });
    return at;
  } catch (err) {
    console.warn('[performances] show start not written:', err);
    return null;
  }
}

/** The clock a new gig's hour is read in: its space's (it is born without a venue). */
export async function projectTimezone(env: SupabaseEnv, jwt: string, projectId: string): Promise<string | null> {
  const search = new URLSearchParams({ select: 'workspace:workspace_id(timezone)', id: `eq.${projectId}`, limit: '1' });
  const { data } = await pgGet<{ workspace: { timezone: string | null } | null }>(env, 'project', jwt, { search });
  return data[0]?.workspace?.timezone ?? null;
}

/**
 * The days whose hour does not fall on them in the space's clock (review 4):
 * «20h on the 27th» must be the 27th there. A day not in the gig's days is off
 * too. Empty is all good.
 */
export function startOffDays(starts: Readonly<Record<string, string>>, days: readonly string[], tz: string): string[] {
  return Object.entries(starts)
    .filter(([day, at]) => {
      if (!days.includes(day)) return true;
      const inZone = dayKeyInTz(at, tz);
      if (inZone === day) return false;
      // Post-midnight show (`00:00–05:59` on `day + 1`, matching `NIGHT_ENDS_AT = 6`) belongs to `day`.
      if (inZone === addDaysIso(day, 1)) {
        const wall = instantToWallClock(at, tz);
        const hour = wall ? Number(wall.slice(11, 13)) : NaN;
        if (hour >= 0 && hour < 6) return false;
      }
      return true;
    })
    .map(([day]) => day);
}
