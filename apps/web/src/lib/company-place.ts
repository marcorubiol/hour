/**
 * THE COMPANY'S PLACES (G2, ADR-276): favourite, recommended or «evitar»,
 * with a note, who said it, and tied to a venue, a city or a route. They
 * come back on their own in Hoy and in the performance's record when you
 * return there (`placesFor`).
 *
 * Saving is one touch (Neon on G2: with ADHD nobody fills in forms): the
 * heart on a place of «Comer», or the «¿Os gustó?» after eating
 * (`askLiked`), which makes a `visited` row a favourite or an «evitar»;
 * the note is optional.
 *
 * Google's terms: of a Google place only its `place_id` and your note are
 * kept; its name and address are asked fresh when shown (`display`).
 * Without the key a place is saved by the name and address you type.
 *
 * Pure: the rules and the shapes. No words, no clock.
 */

import * as v from 'valibot';
import { normPlace } from './places';
import { mapsHref, type MapsApp } from './ahora';
import { placeMapsUri } from './eat';

export const PLACE_KINDS = ['favorite', 'recommended', 'avoid', 'visited'] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

export interface CompanyPlace {
  id: string;
  workspace_id: string;
  kind: PlaceKind;
  google_place_id: string | null;
  /** Who the place is from (`google`, `geoapify`…), null for one you wrote (ADR-294). */
  place_provider: string | null;
  /** Its id there; for Google, the same as `google_place_id`. */
  place_ref: string | null;
  name: string | null;
  address: string | null;
  note: string | null;
  said_by: string | null;
  venue_id: string | null;
  city: string | null;
  country: string | null;
  route_from: string | null;
  route_to: string | null;
  date_id: string | null;
  stage_id: string | null;
  visit_at: string | null;
  created_by: string | null;
  created_at: string;
  /** Who said it, by name: the space's dossier (`workspace_person`), added on read. */
  said?: { full_name: string | null } | null;
  /** Google's fresh name, address and link, when the key is there (never stored). */
  display?: { name: string | null; address: string | null; maps_uri: string | null } | null;
}

/** A Google place id: letters, digits, `_` and `-` (never a path: `..` is refused). */
export const GOOGLE_ID = /^[A-Za-z0-9_-]+$/;

/** A provider's id for a place («51a3…», «node/123»): never a path. */
export const PLACE_REF = /^[A-Za-z0-9_:/.-]+$/;
export const PLACE_PROVIDER = /^[a-z][a-z0-9_-]{0,31}$/;

export const COMPANY_PLACE_SELECT =
  'id,workspace_id,kind,google_place_id,place_provider,place_ref,name,address,note,said_by,venue_id,city,country,route_from,route_to,date_id,stage_id,visit_at,created_by,created_at';

const text = (max: number) => v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(max)));
const uuid = v.nullable(v.pipe(v.string(), v.uuid()));

const fields = {
  kind: v.picklist(PLACE_KINDS),
  google_place_id: v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(300), v.regex(GOOGLE_ID, 'a Google place id'))),
  place_provider: v.nullable(v.pipe(v.string(), v.trim(), v.toLowerCase(), v.regex(PLACE_PROVIDER, 'a provider'))),
  place_ref: v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(300), v.regex(PLACE_REF, 'a place id'), v.check((r) => !r.includes('..'), 'a place id'))),
  name: text(200),
  address: text(300),
  note: text(1000),
  said_by: uuid,
  venue_id: uuid,
  city: text(120),
  country: v.nullable(v.pipe(v.string(), v.regex(/^[A-Za-z]{2}$/), v.toUpperCase())),
  route_from: text(120),
  route_to: text(120),
  date_id: uuid,
  stage_id: uuid,
  visit_at: v.nullable(v.pipe(v.string(), v.isoTimestamp())),
};

export const CompanyPlaceCreateSchema = v.pipe(
  v.object({
    workspace_id: v.pipe(v.string(), v.uuid()),
    kind: fields.kind,
    google_place_id: v.optional(fields.google_place_id),
    place_provider: v.optional(fields.place_provider),
    place_ref: v.optional(fields.place_ref),
    name: v.optional(fields.name),
    address: v.optional(fields.address),
    note: v.optional(fields.note),
    said_by: v.optional(fields.said_by),
    venue_id: v.optional(fields.venue_id),
    city: v.optional(fields.city),
    country: v.optional(fields.country),
    route_from: v.optional(fields.route_from),
    route_to: v.optional(fields.route_to),
    date_id: v.optional(fields.date_id),
    stage_id: v.optional(fields.stage_id),
    visit_at: v.optional(fields.visit_at),
  }),
  v.check((p) => Boolean(p.google_place_id || p.place_ref || p.name?.trim()), 'a place needs a provider id or a name'),
  v.check((p) => !p.place_provider === !p.place_ref, 'a place id needs its provider'),
  v.check((p) => !p.route_from === !p.route_to, 'a route has both ends'),
);

export const CompanyPlacePatchSchema = v.pipe(
  v.partial(v.object({ kind: fields.kind, note: fields.note, name: fields.name, address: fields.address, said_by: fields.said_by })),
  v.check((s) => Object.keys(s).length > 0, 'nothing to change'),
);

/** Where you are: the venue, the cities of the day, the road legs. */
export interface PlaceContext {
  venueIds?: readonly (string | null | undefined)[];
  cities?: readonly (string | null | undefined)[];
  routes?: ReadonlyArray<{ from: string | null | undefined; to: string | null | undefined }>;
}

const same = (a: string | null | undefined, b: string | null | undefined) => Boolean(a && b && normPlace(a) === normPlace(b));

/** Does a place belong where you are? Its venue, its city, or its route either way. */
export function placeMatches(p: Pick<CompanyPlace, 'venue_id' | 'city' | 'route_from' | 'route_to'>, ctx: PlaceContext): boolean {
  if (p.venue_id && (ctx.venueIds ?? []).includes(p.venue_id)) return true;
  if (p.city && (ctx.cities ?? []).some((c) => same(c, p.city))) return true;
  if (p.route_from && p.route_to)
    return (ctx.routes ?? []).some((r) => (same(r.from, p.route_from) && same(r.to, p.route_to)) || (same(r.from, p.route_to) && same(r.to, p.route_from)));
  return false;
}

const RANK: Record<PlaceKind, number> = { favorite: 0, recommended: 1, avoid: 2, visited: 3 };

/**
 * THE PLACES OF HERE, as Hoy and the record show them: favourites first,
 * then recommended, then «evitar» (said, so nobody goes back). A `visited`
 * row is a question, not knowledge: it is not listed.
 */
export function placesFor<P extends CompanyPlace>(all: readonly P[], ctx: PlaceContext): P[] {
  return all.filter((p) => p.kind !== 'visited' && placeMatches(p, ctx)).sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.created_at.localeCompare(b.created_at));
}

/** A place's name to show: Google's fresh one, else yours. */
export function placeName(p: Pick<CompanyPlace, 'name' | 'display'> & { google_place_id?: string | null }, seen?: ReadonlyMap<string, string>): string | null {
  return p.display?.name || p.name || (p.google_place_id ? (seen?.get(p.google_place_id) ?? null) : null);
}

/** The words a stop is written with, in the four languages (`eat.stop_label`). */
const STOP_WORDS = ['Parada', 'Stop', 'Arrêt'];

/** The stops written on a leg's notes («Parada: Casa Pepe»), for its line in Hoy. */
export function stopsOf(notes: string | null | undefined): string[] {
  return (notes ?? '')
    .split('\n')
    .map((l) => l.trim())
    .flatMap((l) => {
      const m = /^([^:]+):\s*(.+)$/.exec(l);
      return m && STOP_WORDS.includes(m[1].trim()) ? [m[2].trim()] : [];
    });
}

/**
 * «¿OS GUSTÓ X?»: the places you picked to eat (`visited`, yours) once the
 * meal is over, an hour after `visit_at`, for two days. The newest first.
 */
export function askLiked<P extends Pick<CompanyPlace, 'kind' | 'visit_at' | 'created_by'>>(all: readonly P[], me: string | null, nowMs: number): P[] {
  return all
    .filter((p) => {
      if (p.kind !== 'visited' || !p.visit_at || (me && p.created_by && p.created_by !== me)) return false;
      const at = Date.parse(p.visit_at);
      return nowMs >= at + 3_600_000 && nowMs < at + 2 * 86_400_000;
    })
    .sort((a, b) => Date.parse(b.visit_at!) - Date.parse(a.visit_at!));
}

/** A kept place's key across providers («google:ChIJ…», «geoapify:51…»), or null for one you wrote. */
export function keptKey(p: Pick<CompanyPlace, 'google_place_id'> & Partial<Pick<CompanyPlace, 'place_provider' | 'place_ref'>>): string | null {
  if (p.place_provider && p.place_ref) return `${p.place_provider}:${p.place_ref}`;
  return p.google_place_id ? `google:${p.google_place_id}` : null;
}

/** The keys of a kind, for «Comer» (first, or never offered). */
export function keptKeys(all: readonly (Pick<CompanyPlace, 'kind' | 'google_place_id'> & Partial<Pick<CompanyPlace, 'place_provider' | 'place_ref'>>)[], kinds: readonly PlaceKind[]): Set<string> {
  return new Set(all.filter((p) => kinds.includes(p.kind)).map(keptKey).filter((k): k is string => Boolean(k)));
}


/** Where a kept place opens: Google's link, else Google Maps by its id, else a search for your name and address. */
export function placeHref(p: Pick<CompanyPlace, 'google_place_id' | 'name' | 'address' | 'city' | 'display'>, app: MapsApp): string | null {
  if (p.display?.maps_uri) return p.display.maps_uri;
  if (p.google_place_id) return placeMapsUri(p.google_place_id, placeName(p));
  return mapsHref([p.name, p.address ?? p.city], app);
}

/**
 * WHERE YOU ARE, IN A URL: the read asks only for the places of here (and
 * your pending «¿Os gustó?»), so the Worker asks Google the fresh names of
 * those few, not of every place the company keeps. `|` separates values (a
 * city may carry a comma); `>` the ends of a route.
 */
export function contextParams(ctx: PlaceContext): Record<string, string> {
  const clean = (xs: readonly (string | null | undefined)[] | undefined) => [...new Set((xs ?? []).map((x) => x?.trim()).filter((x): x is string => Boolean(x) && !/[|>]/.test(x!)))].sort();
  const routes = [...new Set((ctx.routes ?? []).filter((r) => r.from && r.to && !/[|>]/.test(`${r.from}${r.to}`)).map((r) => `${r.from!.trim()}>${r.to!.trim()}`))].sort();
  return { venues: clean(ctx.venueIds).join('|'), cities: clean(ctx.cities).join('|'), routes: routes.join('|') };
}

export function contextFrom(get: (key: string) => string | null): PlaceContext {
  const list = (k: string) => (get(k) ?? '').split('|').map((s) => s.trim()).filter(Boolean).slice(0, 20);
  return {
    venueIds: list('venues'),
    cities: list('cities'),
    routes: list('routes').flatMap((r) => {
      const [from, to] = r.split('>');
      return from && to ? [{ from, to }] : [];
    }),
  };
}

/** The rows a read answers: the places of here, and my visits still to be asked about. */
export function placesToSend<P extends CompanyPlace>(all: readonly P[], ctx: PlaceContext, me: string | null, nowMs: number): P[] {
  return all.filter((p) =>
    p.kind === 'visited'
      ? Boolean(me && p.created_by === me && p.visit_at && nowMs - Date.parse(p.visit_at) < 3 * 86_400_000)
      : placeMatches(p, ctx),
  );
}
