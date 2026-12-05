/**
 * The scope's door. What you see is said and changed by the selector at the
 * top of the frame (S10, ADR-281, `ScopePicker`; it replaced the tag inside
 * the field of ADR-202 § 12). What the scope does (the palette as a filter,
 * the names of its tokens, clear) lives in the /app layout, which owns the
 * pins' companions (the nav caches); the layout hands it down here, so
 * nothing reaches into the shell. Hoy's «N más hoy fuera de…» borrows
 * `clear` (ADR-202 § 14).
 */
import { getContext, setContext } from 'svelte';
import type { PinKind } from '$lib/stores/pins.svelte';

export interface ScopeDoor {
  /** The palette as a filter («Ver solo…», ADR-178), seeded with the pins:
      the selector's last row. The field and ⌘K open it as a search. */
  openPalette: () => void;
  /** Token → display, over the layout's nav caches (they feed its
      scopeAutoName too). */
  tokenLabel: (tok: string) => string;
  tokenAccent: (tok: string) => string;
  tokenKind: (tok: string) => PinKind;
  tokenLineKind: (tok: string) => string;
  /** Clear = abandoning the working combo too (it enters Recent). */
  clear: () => void;
}

const KEY = Symbol('scope-door');

export function provideScopeDoor(door: ScopeDoor): void {
  setContext(KEY, door);
}

/** Undefined off the /app shell (no palette, no door). */
export function scopeDoor(): ScopeDoor | undefined {
  return getContext<ScopeDoor | undefined>(KEY);
}

/**
 * A combination's name: the name of the first thing scoped, never a different
 * level («Txema Muñoz», «Gota», a line, a person), and «+N» for the rest
 * («Txema Muñoz +1»). Null when nothing is scoped.
 */
export function scopePillLabel(tokens: readonly string[], label: (tok: string) => string): string | null {
  if (tokens.length === 0) return null;
  const first = label(tokens[0]);
  return tokens.length > 1 ? `${first} +${tokens.length - 1}` : first;
}
