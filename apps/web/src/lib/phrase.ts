/**
 * LA FRASE DE LA PIEZA (ADR-310, enmendado 30-11, sustituyendo ADR-311 § 1):
 * el titular de la tarjeta de Hoy y de la cabeza de su ficha dice qué haces y
 * en qué ciudad, de un tirón: «Viaje a **Toulouse**», «Función en **Toulouse**»,
 * «Ensayo en **Girona**». La sala entera vive en la sublínea (sin recortarla
 * nunca), y solo sube al titular cuando no hay ciudad. El tipo va en fino y el
 * sitio con peso (`Phrase.svelte`); el proyecto lo dice el monograma, fuera del
 * titular.
 *
 * Aquí se escribe en palabras y no se dibuja nada. Una sola fuente para la
 * tarjeta (`$lib/day-head`) y para cada ficha (`DateRecord`,
 * `PerformanceRecord`): las dos dicen la misma frase por construcción.
 */
import type { DateEvent, PerformanceEvent } from '$lib/month-events';
import { tripTo } from '$lib/departure';

export interface Phrase {
  /** El tipo con su preposición, en fino: «Viaje a», «Función en». Sin sitio, el tipo solo. */
  kind: string;
  /** La ciudad (o la sala si no hay ciudad), con peso; null cuando no se sabe. */
  place: string | null;
}

/** El traductor de quien pinta, con su voz ya puesta (una función de teatro, un concierto). */
export type Say = (key: string) => string;

/** La frase en una línea, para quien no ve y para los tests. */
export function phraseText(p: Phrase): string {
  return p.place ? `${p.kind} ${p.place}` : p.kind;
}

const cap = (s: string) => (s ? s[0]!.toLocaleUpperCase() + s.slice(1) : s);
const clean = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

/** Los tipos que tienen frase propia; los demás hablan como «otro». */
const OWN = new Set(['rehearsal', 'residency', 'day_off', 'travel_day', 'press', 'show']);

/**
 * Una fecha que no es función: su tipo con su preposición y su ciudad (o su
 * sala cuando no hay ciudad). Un viaje se nombra por su destino («Viaje a
 * Palma», ADR-257); la prensa por el medio («Prensa con Radio Garonne»); lo que
 * no tiene tipo propio, por lo que escribió quien lo creó.
 */
export function datePhrase(
  d: Pick<DateEvent, 'kind' | 'title' | 'venue_name' | 'city'> &
    Partial<Pick<DateEvent, 'label' | 'destination_city' | 'stages'>>,
  say: Say,
): Phrase {
  const kind = OWN.has(d.kind) ? d.kind : 'other';
  const word = () => cap(say(`planner.kind_${kind}`));
  if (kind === 'travel_day') {
    const to = clean(tripTo(d)) ?? clean(d.city);
    return to ? { kind: say('phrase.travel_day'), place: to } : { kind: word(), place: null };
  }
  const city = clean(d.city);
  const venue = clean(d.venue_name);
  const place = city ?? venue;
  if (kind === 'press') {
    const outlet = clean(d.title);
    if (outlet) return { kind: say('phrase.press_with'), place: outlet };
    return place ? { kind: say('phrase.press'), place } : { kind: word(), place: null };
  }
  if (kind === 'other') {
    const own = clean(d.title) ?? clean(d.label);
    if (own) return place && place !== own ? { kind: `${own} ${say('phrase.at')}`, place } : { kind: own, place: null };
    return place ? { kind: say('phrase.other'), place } : { kind: word(), place: null };
  }
  return place ? { kind: say(`phrase.${kind}`), place } : { kind: word(), place: null };
}

/** Una función: «Función en {ciudad}» (y sin ciudad, en su sala). La sala entera baja a la sublínea. */
export function showPhrase(p: Pick<PerformanceEvent, 'venue_name' | 'city'> & { venue?: { name?: string | null } | null }, say: Say): Phrase {
  const city = clean(p.city);
  const venue = clean(p.venue_name) ?? clean(p.venue?.name);
  const place = city ?? venue;
  return place ? { kind: say('phrase.show'), place } : { kind: cap(say('planner.kind_show')), place: null };
}
