/**
 * THE STAGES OF A TRIP, as an editor sees them (ADR-089 P2, ADR-097).
 *
 * A travel day is `origin → destination` on the `date` row; the stages
 * (`travel_stage`) are the fine logistics in between: train, then car, then
 * walk. They are optional, and a trip without them is a whole answer.
 *
 * Pure functions only. The screen (`TravelStages.svelte`) and the endpoints
 * (`/api/dates/[id]/stages`) are the two callers. Hours are typed and read
 * with the running order's clock (`$lib/running-order`): one way to write
 * `20h30` in the whole day view.
 */

import * as v from 'valibot';
import { Constants, type Enums, type Tables } from './db-types';
import { realIsoInstant } from './datetime';
import { STOP_SELECT, type TravelStop } from './travel-stop';

export type TransportMode = Enums<'transport_mode'>;

/** The nine modes, in the enum's order (ADR-089: basics, last mile, sea). */
export const TRANSPORT_MODES: readonly TransportMode[] = Constants.public.Enums.transport_mode;

/**
 * A ticket hung from a leg (G4, ADR-291): the PDF or photo, whose it is
 * (`person_id`, null for the whole group) and who put it there. Only the
 * ones the viewer may read come (RLS of `travel_ticket`).
 */
export interface TravelTicket {
  id: string;
  person_id: string | null;
  file_url: string;
  created_by: string | null;
}

/** What the screen reads of a stage. The scope columns stay server-side. */
export type TravelStageRow = Pick<
  Tables<'travel_stage'>,
  | 'id'
  | 'position'
  | 'mode'
  | 'from_city'
  | 'from_country'
  | 'from_place'
  | 'to_city'
  | 'to_country'
  | 'to_place'
  | 'depart_at'
  | 'arrive_at'
  | 'depart_tz'
  | 'arrive_tz'
  | 'from_venue_id'
  | 'to_venue_id'
  | 'reference'
  | 'notes'
> & {
  /** Team person driving this leg (nullable). */
  driver_person_id?: string | null;
  /** Free-text driver name (nullable). */
  driver_name?: string | null;
  /** Its tickets (ADR-291), when the read embeds them (`STAGE_SELECT` does). */
  tickets?: TravelTicket[];
  /** Its stops (ADR-293), when the read embeds them (`STAGE_SELECT` does). */
  stops?: TravelStop[];
};

/** The tickets of a stage, embedded (ADR-291): RLS leaves the ones the viewer may not read out. */
export const TICKET_SELECT = 'id,person_id,file_url,created_by';

export const STAGE_SELECT =
  `id,position,mode,from_city,from_country,from_place,to_city,to_country,to_place,depart_at,arrive_at,depart_tz,arrive_tz,from_venue_id,to_venue_id,driver_person_id,driver_name,reference,notes,tickets:travel_ticket(${TICKET_SELECT}),stops:travel_stop(${STOP_SELECT})`;

const text = (max: number) => v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(max)));

const country = v.nullable(v.pipe(v.string(), v.regex(/^[A-Za-z]{2}$/, 'ISO 3166 alpha-2')));

/** The shape of an IANA name. Whether the zone EXISTS is the RPC's call
    (`travel_stage_zone`, against `pg_timezone_names`). */
const zone = v.nullable(
  v.pipe(v.string(), v.trim(), v.maxLength(64), v.regex(/^[A-Za-z][A-Za-z0-9_+/-]*$/, 'an IANA zone')),
);

/**
 * One stage as the editor sends it, WHOLE: `update_travel_stage` replaces
 * the row, so what is not sent is emptied (ADR-097). Countries are not
 * edited here yet; the RPC leaves them null.
 */
export const StageInputSchema = v.pipe(
  v.object({
    mode: v.picklist(TRANSPORT_MODES),
    from_city: text(120),
    /** ISO-2, from the place picked (`$lib/places`). */
    from_country: v.optional(country, null),
    from_place: text(200),
    to_city: text(120),
    to_country: v.optional(country, null),
    to_place: text(200),
    depart_at: v.nullable(realIsoInstant),
    arrive_at: v.nullable(realIsoInstant),
    /** Null = the space's clock (20261010160000). */
    depart_tz: v.optional(zone, null),
    arrive_tz: v.optional(zone, null),
    /** A venue of the trip's space (the RPC refuses any other). */
    from_venue_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid())), null),
    to_venue_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid())), null),
    driver_person_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid())), null),
    driver_name: v.optional(text(120), null),
    reference: text(120),
    notes: v.nullable(v.pipe(v.string(), v.maxLength(5000))),
  }),
  v.check(
    (s) =>
      !s.depart_at || !s.arrive_at || new Date(s.arrive_at).getTime() >= new Date(s.depart_at).getTime(),
    'a stage cannot arrive before it departs',
  ),
);

export type StageInput = v.InferOutput<typeof StageInputSchema>;

/** The RPC's named arguments for a stage (create and update share them). */
export function stageRpcArgs(s: StageInput): Record<string, unknown> {
  return {
    p_mode: s.mode,
    p_from_city: s.from_city || null,
    p_from_country: s.from_country || null,
    p_from_place: s.from_place || null,
    p_to_city: s.to_city || null,
    p_to_country: s.to_country || null,
    p_to_place: s.to_place || null,
    p_depart_at: s.depart_at,
    p_arrive_at: s.arrive_at,
    p_depart_tz: s.depart_tz || null,
    p_arrive_tz: s.arrive_tz || null,
    p_from_venue_id: s.from_venue_id || null,
    p_to_venue_id: s.to_venue_id || null,
    p_driver_person_id: s.driver_person_id || null,
    p_driver_name: s.driver_name || null,
    p_reference: s.reference || null,
    p_notes: s.notes?.trim() || null,
  };
}

// ── Zones (20261010160000) ─────────────────────────────────────────────

/** `Europe/London` → `London`, `America/New_York` → `New York`. */
export function zoneLabel(tz: string): string {
  return (tz.split('/').pop() ?? tz).replace(/_/g, ' ');
}

/** What to store: the space's own zone is NULL (it is what NULL means). */
export function storedZone(tz: string | null | undefined, spaceTz: string): string | null {
  const z = tz?.trim();
  return z && z !== spaceTz ? z : null;
}

/**
 * The zones a line must say, or null: only the ends whose clock is not the
 * space's. `→ London` (lands elsewhere), `Lisbon →`, `Lisbon → London`.
 */
export function zoneNote(
  s: Pick<TravelStageRow, 'depart_tz' | 'arrive_tz'>,
  spaceTz: string,
): string | null {
  const a = storedZone(s.depart_tz, spaceTz);
  const b = storedZone(s.arrive_tz, spaceTz);
  if (!a && !b) return null;
  if (a && b) return a === b ? zoneLabel(a) : `${zoneLabel(a)} → ${zoneLabel(b)}`;
  return a ? `${zoneLabel(a)} →` : `→ ${zoneLabel(b as string)}`;
}

/** A stage's end, as one word: the place if somebody named it, else the city. */
export function stagePlace(city: string | null, place: string | null): string | null {
  return place || city || null;
}

/**
 * A stage as a list reads it: the main line is the cities (`Barcelona →
 * Zaragoza`) and the stations go on the faint line; but when both ends are
 * the SAME city the cities say nothing (`Barcelona → Barcelona`), so the
 * places are the main line (`Poblenou (L4) → Estació de Sants`) and the faint
 * line has no stations left to say. Null route when no end is named.
 */
export function stageLine(
  s: Pick<TravelStageRow, 'from_city' | 'from_place' | 'to_city' | 'to_place'>,
): { route: string | null; places: string | null } {
  const sameCity = Boolean(s.from_city && s.to_city && s.from_city.trim().toLowerCase() === s.to_city.trim().toLowerCase());
  const local = sameCity && Boolean(s.from_place || s.to_place);
  const a = local ? s.from_place || s.from_city : s.from_city || s.from_place;
  const b = local ? s.to_place || s.to_city : s.to_city || s.to_place;
  const fp = !local && s.from_city ? s.from_place : null;
  const tp = !local && s.to_city ? s.to_place : null;
  return {
    route: a || b ? `${a || '…'} → ${b || '…'}` : null,
    // One station alone keeps its side of the arrow: `→ Teatre Romà`.
    places: fp || tp ? [fp, tp].map((x) => x ?? '').join(' → ').trim() : null,
  };
}

/**
 * A LEG AS ONE LINE (S3, `TripLeg`): the places, not the cities. «Poblenou →
 * Sants» says where to stand; «Barcelona → Barcelona» says nothing. Each end
 * is its place if somebody named it, else its city. One end alone keeps its
 * side of the arrow (`→ Sants`). Null when no end is named.
 */
export function legRoute(
  s: Pick<TravelStageRow, 'from_city' | 'from_place' | 'to_city' | 'to_place'>,
): string | null {
  const a = stagePlace(s.from_city, s.from_place);
  const b = stagePlace(s.to_city, s.to_place);
  if (!a && !b) return null;
  return `${a ?? ''} → ${b ?? ''}`.trim();
}

/**
 * THE NAME OF A TRIP AS A GROUP (P3): what it is to the people in it, «Furgo»
 * or «Tren». Its title when somebody gave one (the company's own word for
 * the van), else the mode of its first leg, else null (the host says
 * «viaje»). The route is not the group's name: two trips the same day share
 * it.
 */
export function tripGroupName(
  trip: { title?: string | null; stages?: ReadonlyArray<Pick<TravelStageRow, 'mode' | 'depart_at'>> | null },
  modeWord: (m: TransportMode) => string,
): string | null {
  const title = trip.title?.trim();
  // A title that only says the route («Barcelona → Zaragoza») is not a name.
  if (title && !title.includes('→')) return title;
  const mode = primaryTripMode(trip.stages ?? []);
  if (!mode) return null;
  const w = modeWord(mode);
  return w ? w.charAt(0).toLocaleUpperCase() + w.slice(1) : null;
}

/** Long distance first, the last mile last (review B3). */
const MODE_REACH: Record<TransportMode, number> = {
  plane: 0,
  ferry: 1,
  train: 2,
  bus: 3,
  car: 4,
  other: 5,
  taxi: 6,
  metro: 7,
  walk: 8,
};

/**
 * HOW A TRIP GOES, IN ONE WORD (review B3): the mode that carries it, not
 * the first leg. A train to Zaragoza starts with the metro to Sants and ends
 * with a taxi, and it is a train: the farthest-reaching mode wins (plane,
 * ferry, train, bus, car, then the last mile). Legs with or without an hour
 * count. Null without legs. The one reading for the Agenda, Hoy and the
 * trip groups.
 */
export function primaryTripMode(stages: ReadonlyArray<Pick<TravelStageRow, 'mode'>>): TransportMode | null {
  let best: TransportMode | null = null;
  for (const s of stages) if (best === null || MODE_REACH[s.mode] < MODE_REACH[best]) best = s.mode;
  return best;
}

/** «Furgo · Bernat», «Tren · Anouk, Pau, Júlia, Laia»: the group's head. First names only. */
export function tripGroupHead(name: string, people: readonly string[]): string {
  const firsts = people.map((p) => p.trim().split(/\s+/)[0]).filter(Boolean);
  return firsts.length > 0 ? `${name} · ${firsts.join(', ')}` : name;
}

/**
 * THE TRIP TAKES ITS HOURS FROM ITS LEGS (P6): it starts when the first leg
 * leaves and ends when the last one arrives (or leaves, when no arrival is
 * written). Null when no leg has an hour: then the trip keeps what it had.
 */
export function tripSpan(
  stages: ReadonlyArray<Pick<TravelStageRow, 'depart_at' | 'arrive_at'>>,
): { starts_at: string; ends_at: string | null } | null {
  const ms = (iso: string | null) => (iso && Number.isFinite(Date.parse(iso)) ? Date.parse(iso) : null);
  const departs = stages.map((s) => ms(s.depart_at)).filter((x): x is number => x !== null);
  if (departs.length === 0) return null;
  const start = Math.min(...departs);
  const ends = stages.flatMap((s) => [ms(s.arrive_at), ms(s.depart_at)]).filter((x): x is number => x !== null);
  const end = Math.max(...ends);
  return { starts_at: new Date(start).toISOString(), ends_at: end > start ? new Date(end).toISOString() : null };
}

/**
 * WHAT THE TRIP ROW BECOMES AFTER ITS LEGS CHANGE (P6, review 2 and 9), or
 * null to leave it:
 * - a trip over several days (its end on a later day than its start) is
 *   left alone: a leg is one part of it, not its span;
 * - a one-day trip takes its hours from its legs and stops being «all day»;
 * - a one-day trip whose last timed leg just went (`before` had hours, the
 *   legs now have none) goes back to «all day» on its day.
 * Days are read in the trip's clock (`tz`); an «all day» row keeps its day.
 */
export function tripSpanPatch(
  cur: { starts_at: string; ends_at: string | null; all_day: boolean },
  stages: ReadonlyArray<Pick<TravelStageRow, 'depart_at' | 'arrive_at'>>,
  before: ReadonlyArray<Pick<TravelStageRow, 'depart_at' | 'arrive_at'>> | null,
  dayOf: (iso: string) => string,
): { starts_at: string; ends_at: string | null; all_day: boolean } | null {
  const day = (iso: string) => (cur.all_day ? iso.slice(0, 10) : dayOf(iso));
  const ms = (iso: string | null) => (iso ? Date.parse(iso) : null);
  const prevSpan = before ? tripSpan(before) : null;
  const fromPrevStages =
    !cur.all_day &&
    prevSpan !== null &&
    ms(cur.starts_at) === ms(prevSpan.starts_at) &&
    ms(cur.ends_at) === ms(prevSpan.ends_at);
  if (cur.ends_at && day(cur.ends_at) > day(cur.starts_at) && !fromPrevStages) return null;
  const span = tripSpan(stages);
  if (span) {
    if (!cur.all_day && ms(cur.starts_at) === ms(span.starts_at) && ms(cur.ends_at) === ms(span.ends_at)) return null;
    return { starts_at: span.starts_at, ends_at: span.ends_at, all_day: false };
  }
  if (!cur.all_day && prevSpan) {
    return { starts_at: `${day(cur.starts_at)}T00:00:00.000Z`, ends_at: null, all_day: true };
  }
  return null;
}

/**
 * HOW MANY DAYS LATER A LEG ARRIVES (review 5): the «+1» of «llega 7h +1»,
 * each end read in its own clock (its zone, else the trip's). 0 when it
 * lands the day it leaves, or when an hour is missing.
 */
export function arrivesDaysLater(
  s: Pick<TravelStageRow, 'depart_at' | 'arrive_at'> & { depart_tz?: string | null; arrive_tz?: string | null },
  tz: string,
): number {
  if (!s.depart_at || !s.arrive_at) return 0;
  const day = (iso: string, zone: string) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
  const a = Date.parse(`${day(s.depart_at, s.depart_tz || tz)}T00:00:00Z`);
  const b = Date.parse(`${day(s.arrive_at, s.arrive_tz || tz)}T00:00:00Z`);
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/** A stage's way, `from → to`, with whichever ends are named («» when none). */
export function stageRoute(
  s: Pick<TravelStageRow, 'from_city' | 'from_place' | 'to_city' | 'to_place'>,
): string {
  return [stagePlace(s.from_city, s.from_place), stagePlace(s.to_city, s.to_place)].filter(Boolean).join(' → ');
}

/**
 * WHERE A NEW STAGE LEAVES FROM: where the stage before it arrived, else
 * where the trip starts. Nobody types «Madrid» twice to change from the
 * train to the car; the chain fills it, and the person overwrites it only
 * when the trip jumps (a night in a hotel, a different station).
 *
 * «Before it» is where its departure will put it (`placeStage`'s law): a
 * stage typed at 9h30 on a list that starts at 10h leaves from the trip's
 * origin, not from wherever the 10h one arrives. Without an hour it goes at
 * the end, after the last stage.
 */
export function chainedFrom(
  stages: ReadonlyArray<
    Pick<TravelStageRow, 'to_city' | 'to_place'> & {
      depart_at?: string | null;
      arrive_tz?: string | null;
      to_country?: string | null;
      to_venue_id?: string | null;
    }
  >,
  tripOrigin: string | null,
  departAt: string | null = null,
): { city: string | null; place: string | null; country: string | null; tz: string | null; venueId: string | null } {
  let at = stages.length;
  if (departAt) {
    const t = new Date(departAt).getTime();
    const later = stages.findIndex((s) => s.depart_at != null && new Date(s.depart_at).getTime() > t);
    if (later >= 0) at = later;
  }
  const prev = stages[at - 1];
  // A stage leaves in the clock the one before it arrived in: the plane
  // landed in London, so the taxi leaves on London time.
  const tz = prev?.arrive_tz ?? null;
  if (prev && (prev.to_city || prev.to_place)) {
    return {
      city: prev.to_city,
      place: prev.to_place,
      country: prev.to_country ?? null,
      tz,
      venueId: prev.to_venue_id ?? null,
    };
  }
  return { city: tripOrigin, place: null, country: null, tz, venueId: null };
}

/**
 * Where a stage belongs, by its departure: the ids in their new order.
 *
 * Only `id` moves (the others keep the order somebody gave them), the same
 * law as the running order's `placeByTime`. A stage without an hour stays
 * where it is: an unknown departure is not «before everything». Equal hours
 * keep arrival order: the moved one goes after the ones already there.
 */
export function placeStage(
  stages: ReadonlyArray<Pick<TravelStageRow, 'id' | 'position' | 'depart_at'>>,
  id: string,
): string[] {
  const sorted = [...stages].sort((a, b) => a.position - b.position);
  const me = sorted.find((s) => s.id === id);
  const ids = sorted.map((s) => s.id);
  if (!me || !me.depart_at) return ids;
  const t = new Date(me.depart_at).getTime();
  const rest = sorted.filter((s) => s.id !== id);
  const at = rest.findIndex((s) => s.depart_at !== null && new Date(s.depart_at).getTime() > t);
  const out = rest.map((s) => s.id);
  if (at < 0) {
    // Nothing timed departs later: it goes after the last timed stage, and
    // if it already sits further down (behind untimed stages placed there by
    // hand), it stays put.
    let lastTimed = -1;
    rest.forEach((s, i) => {
      if (s.depart_at !== null) lastTimed = i;
    });
    out.splice(Math.max(lastTimed + 1, ids.indexOf(id)), 0, id);
    return out;
  }
  out.splice(at, 0, id);
  return out;
}

/** True when two id lists are the same order. */
export function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}
