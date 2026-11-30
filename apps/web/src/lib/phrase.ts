/**
 * LA FRASE DE LA PIEZA (ADR-310, enmienda la regla 19 del sistema de diseño):
 * el titular de la tarjeta de Hoy y de la cabeza de su ficha dice qué es y
 * dónde, de un tirón: «Viaje a **Palma**», «Función en el **Théâtre
 * Garonne**», «Ensayo en **La Nau**». El tipo va en fino y el sitio con peso
 * (`Phrase.svelte`); el proyecto lo dice el monograma, fuera del titular.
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
  /** El sitio o el nombre propio, con peso; null cuando no se sabe. */
  place: string | null;
  /** El nombre entero de la sala cuando el titular dice el corto (ADR-311): baja a la línea de debajo. */
  full?: string;
}

/** El traductor de quien pinta, con su voz ya puesta (una función de teatro, un concierto). */
export type Say = (key: string) => string;

/** La frase en una línea, para quien no ve y para los tests. */
export function phraseText(p: Phrase): string {
  return p.place ? `${p.kind} ${p.place}` : p.kind;
}

const cap = (s: string) => (s ? s[0]!.toLocaleUpperCase() + s.slice(1) : s);
const clean = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

/**
 * EL NOMBRE CORTO DE LA SALA (ADR-311): el titular cabe en una línea a 390 px.
 * Medido con la fuente de la pieza, caben unos veinte caracteres junto a la
 * hora («Función en Toulouse»). Si la frase entera pasa de ahí, la sala se
 * nombra sin su tipo genérico («Théâtre Garonne» → «Garonne», «Sala
 * Beckett» → «Beckett»), solo si lo que queda se reconoce: no es un adjetivo
 * genérico («Teatro Real», «Teatre Municipal» se quedan) ni la ciudad. Una
 * sala que es solo su tipo y un genérico («Teatre Municipal») se nombra por
 * su ciudad. Un nombre propio sin tipo delante («Nau Ivanow») no se toca,
 * aunque no quepa. Nunca «…»: el nombre entero baja a la línea de debajo (`full`).
 */
export const PHRASE_FIT = 20;
const VENUE_TYPE =
  /^(?:th[ée][âa]tre|theatre|theater|teatre|teatro|sala|salle|auditori|auditorio|auditorium|espai|espacio|espace|centre cultural|centro cultural)\s+(?:(?:de l|d)['’]\s*|(?:de la|de las|de los|del|dels|des|du|de)\s+)?/i;
const GENERIC = new Set(
  'municipal municipale principal nacional national nazionale real reial royal comunal regional provincial metropolitano metropolità central nuevo nou nouveau gran grande petit petita pequeño pequeña la el les los las le l'.split(' '),
);
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

/** La sala sin su tipo genérico, o null si lo que queda no se reconoce. */
export function shortVenue(name: string, city?: string | null): string | null {
  const m = VENUE_TYPE.exec(name);
  if (!m) return null;
  const rest = name.slice(m[0].length).trim();
  const first = fold(rest.split(/[\s'’-]+/)[0] ?? '');
  if (rest.replace(/[^\p{L}\p{N}]/gu, '').length < 3 || GENERIC.has(first)) return null;
  if (city && fold(rest) === fold(city)) return null;
  return rest;
}

/** La frase con su sala, que cabe en una línea (ADR-311). */
function venuePhrase(kind: string, venue: string, city: string | null): Phrase {
  const fits = (place: string) => kind.length + 1 + place.length <= PHRASE_FIT;
  if (fits(venue)) return { kind, place: venue };
  const short = shortVenue(venue, city);
  if (short && fits(short)) return { kind, place: short, full: venue };
  if (short) return { kind, place: short, full: venue };
  // «Teatre Municipal», «Auditori de Girona»: la ciudad es lo que la nombra.
  if (VENUE_TYPE.test(venue) && city && fits(city)) return { kind, place: city, full: venue };
  return { kind, place: venue };
}

/** Los tipos que tienen frase propia; los demás hablan como «otro». */
const OWN = new Set(['rehearsal', 'residency', 'day_off', 'travel_day', 'press', 'show']);

/**
 * Una fecha que no es función: su tipo con su preposición y su sitio. Un
 * viaje se nombra por su destino («Viaje a Palma», ADR-257); la prensa por el
 * medio («Prensa con Radio Garonne»); lo que no tiene tipo propio, por lo que
 * escribió quien lo creó («Sesión de fotos en el almacén»).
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
  const venue = clean(d.venue_name);
  const place = venue ?? clean(d.city);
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
  if (venue) return venuePhrase(say(`phrase.${kind}`), venue, clean(d.city));
  return place ? { kind: say(`phrase.${kind}`), place } : { kind: word(), place: null };
}

/** Una función: «Función en {sala}» (sin sala, su ciudad; con una sala larga, su nombre corto, ADR-311). */
export function showPhrase(p: Pick<PerformanceEvent, 'venue_name' | 'city'> & { venue?: { name?: string | null } | null }, say: Say): Phrase {
  const venue = clean(p.venue_name) ?? clean(p.venue?.name);
  const city = clean(p.city);
  if (venue) return venuePhrase(say('phrase.show'), venue, city);
  return city ? { kind: say('phrase.show'), place: city } : { kind: cap(say('planner.kind_show')), place: null };
}
