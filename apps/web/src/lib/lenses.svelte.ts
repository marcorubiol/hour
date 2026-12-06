/**
 * Which lenses a workspace uses (ADR-132). Each space switches Planner, the
 * selling lens (Difusión or Contratación, by trade) and Cuentas on or off; Desk
 * is no lens and is always there. A lens off is an entry that is gone (the
 * switcher, ⌘K, the Desk doors, the links that lead to it), never data: the
 * rows, their RLS and the detail pages stay as they are.
 *
 * The workspace stores the lenses it does NOT use (`workspace.lenses_off`), so
 * a lens added tomorrow is born on everywhere.
 *
 * Like the trade (ADR-129 § 4), the lenses on screen are shell state: the
 * layout sets them from the workspaces the screen shows. A lens is on when it
 * is on in at least one of them: a scope that mixes a space that invoices with
 * one that does not still has Cuentas. Until the workspaces answer, every lens
 * is on (only an explicit «off» hides, as with access).
 */

import type { Lens } from '$lib/stores/lens.svelte';

export const TOGGLE_LENSES = ['planner', 'conversations', 'books'] as const;
export type ToggleLens = (typeof TOGGLE_LENSES)[number];

export function isToggleLens(value: unknown): value is ToggleLens {
  return typeof value === 'string' && (TOGGLE_LENSES as readonly string[]).includes(value);
}

/** The lenses on for a set of workspaces: on in any one of them. */
export function lensesOnFor(workspaces: ReadonlyArray<{ lenses_off?: readonly string[] | null }>): Set<ToggleLens> {
  if (workspaces.length === 0) return new Set(TOGGLE_LENSES);
  return new Set(TOGGLE_LENSES.filter((l) => workspaces.some((w) => !(w.lenses_off ?? []).includes(l))));
}

let on = $state<ReadonlySet<ToggleLens>>(new Set(TOGGLE_LENSES));

export function setLensesOn(next: ReadonlySet<ToggleLens>): void {
  // Same set, same object: nothing downstream reruns for an identical answer.
  if (next.size === on.size && [...next].every((l) => on.has(l))) return;
  on = next;
}

/** Is this lens on for the screen? Desk always is. */
export function lensOn(lens: Lens): boolean {
  return lens === 'desk' || on.has(lens);
}

/** A lens's address: its own name, except the home, which lives at /app/today (ADR-220). */
export function lensHref(lens: Lens): string {
  return `/app/${lens === 'desk' ? 'today' : lens}`;
}

/**
 * The lens a path shows, if it is one. ADR-067: lens routes are space-less,
 * the space segment appears only on entity URLs. One reading for the shell
 * (scope bar, scope in the URL) and the switcher (what it marks), so the two
 * never disagree on «am I in a section».
 */
export function routedLensOf(pathname: string): Lens | null {
  // The home's address is /app/today (ADR-220); its lens keeps the name `desk`.
  const m = pathname.match(/^\/app\/(today|planner|conversations|books)\/?$/);
  if (!m) return null;
  return m[1] === 'today' ? 'desk' : (m[1] as Lens);
}
