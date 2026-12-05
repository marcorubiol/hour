/**
 * The names Google gave this session (G1/G2, review B3): a place hearted or
 * picked in «Comer» keeps its name in Hoy and in «¿Os gustó?» even when the
 * fresh read (Place Details) cannot answer (no key, no quota). In memory
 * only, for the session: Google's terms do not let Zerø Tour store it.
 */

export const seenNames = $state<{ map: Map<string, string> }>({ map: new Map() });

export function rememberNames(places: ReadonlyArray<{ provider: string; ref: string; name: string }>): void {
  let changed = false;
  const next = new Map(seenNames.map);
  // Only Google's need it: another provider's name is kept with the place (ADR-294).
  for (const p of places) {
    if (p.provider === 'google' && p.name && next.get(p.ref) !== p.name) {
      next.set(p.ref, p.name);
      changed = true;
    }
  }
  if (changed) seenNames.map = next;
}
