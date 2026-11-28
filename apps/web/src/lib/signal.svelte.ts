/**
 * ONE AMBER PER SCREEN (S1, ADR-284). Amber says «missing and in a hurry»
 * (overdue included), and it only works if it is rare: the eye jumps to it.
 * Each block that would paint amber CLAIMS it with how urgent its thing is
 * (`rank`: days until it is due, negative when overdue, a notice happening now
 * lower still). The most urgent claim on screen keeps the amber; every other
 * block says its word in ink. A block that unmounts takes its claim with it.
 *
 * Pure picking (`pickUrgent`, tested) and a tiny reactive registry; the
 * component asks `holds` and colours only its own top item.
 */
import { SvelteMap } from 'svelte/reactivity';

export interface UrgentClaim {
  /** Days until due: negative is overdue; lower is more urgent. */
  rank: number;
  /** Arrival order: on a tie, the block drawn first keeps it. */
  seq: number;
}

/** The id of the claim that keeps the amber, or null with none. */
export function pickUrgent(claims: ReadonlyMap<string, UrgentClaim>): string | null {
  let best: string | null = null;
  let bc: UrgentClaim | null = null;
  for (const [id, c] of claims) {
    if (!bc || c.rank < bc.rank || (c.rank === bc.rank && c.seq < bc.seq)) {
      best = id;
      bc = c;
    }
  }
  return best;
}

/** Rank of a notice that is happening now (a late technician): before anything dated. */
export const RANK_NOW = -1_000_000;

const claims = new SvelteMap<string, UrgentClaim>();
let seq = 0;

/**
 * Claim the screen's amber while mounted. `rank` returns null when the block
 * has nothing urgent. Call during component init.
 */
export function urgentClaim(rank: () => number | null): { readonly holds: boolean } {
  const id = `u${++seq}`;
  const order = seq;
  $effect(() => {
    const r = rank();
    if (r === null) {
      claims.delete(id);
      return;
    }
    claims.set(id, { rank: r, seq: order });
    return () => claims.delete(id);
  });
  return {
    get holds() {
      return pickUrgent(claims) === id;
    },
  };
}
