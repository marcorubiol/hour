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
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';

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
