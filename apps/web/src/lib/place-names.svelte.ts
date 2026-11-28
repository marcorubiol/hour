/**
 * The names Google gave this session (G1/G2, review B3): a place hearted or
 * picked in «Comer» keeps its name in Hoy and in «¿Os gustó?» even when the
 * fresh read (Place Details) cannot answer (no key, no quota). In memory
 * only, for the session: Google's terms do not let Hour store it.
 */

export const seenNames = $state<{ map: Map<string, string> }>({ map: new Map() });

export function rememberNames(places: ReadonlyArray<{ google_place_id: string; name: string }>): void {
  let changed = false;
  const next = new Map(seenNames.map);
  for (const p of places) {
    if (p.name && next.get(p.google_place_id) !== p.name) {
      next.set(p.google_place_id, p.name);
      changed = true;
    }
  }
  if (changed) seenNames.map = next;
}
