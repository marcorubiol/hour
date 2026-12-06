/**
 * A STOP PICKED IN «COMER» (ADR-293): a place of a provider (`place_provider`
 * + `place_ref`: 'google' + its place_id, 'osm' + 'node/123'…) or the name
 * and address a person wrote, who put it (`added_by`), an optional note and
 * an optional hour. It hangs from a leg (`travel_stage`),
 * else from the day's performance, else from the day of who put it, private.
 *
 *   Parada: Casa Pepe · 14h · la puso Anouk          [Mapa] [Quitar]
 *   Pedir mesa fuera
 *
 * Not tied to Google (Marco, 29-11): what is kept depends on the provider.
 * Of Google only the id (its terms): the name and address are asked when
 * shown (`/api/maps/place`, behind the server's provider interface) and never
 * kept; without the key, or before the answer, the name this session saw,
 * else «Sitio guardado». OpenStreetMap (ODbL, with attribution) and the
 * person's own words are kept with the stop: name, address and point.
 *
 * Pure: the shapes and the rules. No words, no clock.
 */

import { mapsHref, type MapsApp } from './ahora';
import { placeMapsUri } from './eat';

export interface TravelStop {
  id: string;
  place_provider: string | null;
  place_ref: string | null;
  name: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  note: string | null;
  at: string | null;
  added_by: string | null;
  created_by: string | null;
  /** Day stops only (no leg): the performance it hangs from, and its day. */
  performance_id?: string | null;
  day?: string | null;
}

/** What a read embeds of a stop (RLS leaves out the ones the viewer may not read). */
export const STOP_SELECT = 'id,place_provider,place_ref,name,address,lat,lng,note,at,added_by,created_by';

/** A day stop's read: the same, and where it hangs. */
export const DAY_STOP_SELECT = `${STOP_SELECT},performance_id,day`;

/** Where «Apuntar» left it: on the leg, on the day's performance, on your own day. */
export type StopWhere = 'leg' | 'day' | 'mine';

/** Providers whose words Zerø Tour may not keep: only the id, the words asked when shown. */
export const ID_ONLY_PROVIDERS: ReadonlySet<string> = new Set(['google']);

/** A provider and its id, as one key: «google:ChIJ…», «osm:node/123». */
export const placeKey = (provider: string, ref: string) => `${provider}:${ref}`;

/** Does showing this stop need its words asked (a Google place)? */
export function needsLookup(s: Pick<TravelStop, 'place_provider' | 'place_ref'>): boolean {
  return Boolean(s.place_provider && s.place_ref && ID_ONLY_PROVIDERS.has(s.place_provider));
}

/** A provider's fresh words for a place, when it answers (never stored). */
export interface PlaceDisplay {
  name: string | null;
  address: string | null;
  maps_uri: string | null;
}

/**
 * THE STOP'S NAME: the provider's fresh one, else the one kept (OSM's, the
 * person's), else the one this session saw in «Comer» (by Google id).
 * `null` means «Sitio guardado» (the caller's words).
 */
export function stopName(s: Pick<TravelStop, 'place_provider' | 'place_ref' | 'name'>, display?: PlaceDisplay | null, seen?: ReadonlyMap<string, string>): string | null {
  return display?.name || s.name?.trim() || (s.place_provider === 'google' && s.place_ref ? (seen?.get(s.place_ref) ?? null) : null);
}

/** «la puso Anouk»: the first name of who put it, from the space's names; not you. */
export function stopWho(s: Pick<TravelStop, 'added_by'>, names: ReadonlyMap<string, string>, me: string | null): string | null {
  if (!s.added_by || s.added_by === me) return null;
  return names.get(s.added_by)?.trim().split(/\s+/)[0] || null;
}

/**
 * MAY THE VIEWER TAKE IT OFF (or change its note)? Who put it (their login or
 * their person) or whoever edits the trip. The server decides again
 * (`remove_travel_stop`); this only hides a button that would fail.
 */
export function mayChangeStop(s: Pick<TravelStop, 'added_by' | 'created_by'>, who: { me: string | null; uid: string | null; edits: boolean }): boolean {
  return who.edits || Boolean(who.uid && s.created_by === who.uid) || Boolean(who.me && s.added_by === who.me);
}

/** A point in the map app this device prefers, with the place's name. */
export function pointHref(lat: number, lng: number, name: string | null, app: MapsApp): string {
  const ll = `${lat},${lng}`;
  if (app === 'google') return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ll)}`;
  if (app === 'waze') return `https://waze.com/ul?ll=${encodeURIComponent(ll)}&navigate=yes`;
  return `https://maps.apple.com/?ll=${encodeURIComponent(ll)}${name ? `&q=${encodeURIComponent(name)}` : ''}`;
}

/**
 * Where a stop opens: the provider's own link, else Google Maps by a Google
 * id, else its point (OSM), else a search for the words kept.
 */
export function stopHref(
  s: Pick<TravelStop, 'place_provider' | 'place_ref' | 'name' | 'address' | 'lat' | 'lng'>,
  display: PlaceDisplay | null | undefined,
  app: MapsApp,
  city?: string | null,
): string | null {
  if (display?.maps_uri) return display.maps_uri;
  if (s.place_provider === 'google' && s.place_ref) return placeMapsUri(s.place_ref, display?.name ?? s.name);
  if (s.lat !== null && s.lng !== null) return pointHref(s.lat, s.lng, s.name, app);
  return mapsHref([s.name, s.address ?? city ?? null], app);
}

/** The stops of a day as Hoy shows them: of this performance, and your own; by hour, then as put. */
export function dayStops<S extends TravelStop>(all: readonly S[], performanceIds: readonly (string | null | undefined)[]): S[] {
  const perfs = new Set(performanceIds.filter(Boolean));
  return all
    .filter((s) => !s.performance_id || perfs.has(s.performance_id))
    .sort((a, b) => (a.at ?? '9').localeCompare(b.at ?? '9'));
}

/**
 * IS THIS PLACE ALREADY A STOP TODAY? (Neon B3) «Comer» reads it from the
 * stops themselves, not from what the sheet remembers: a stop taken off can
 * be put again, and one put by someone else says so. A provider's place by
 * its id; your own words by name, ignoring case and spaces.
 */
export function stopFor<S extends Pick<TravelStop, 'place_provider' | 'place_ref' | 'name'>>(
  stops: readonly S[],
  place: { ref: { provider: string; id: string } | null; name: string },
): S | null {
  const norm = (x: string | null | undefined) => (x ?? '').trim().toLocaleLowerCase();
  return (
    stops.find((s) =>
      place.ref ? s.place_provider === place.ref.provider && s.place_ref === place.ref.id : !s.place_ref && norm(s.name) !== '' && norm(s.name) === norm(place.name),
    ) ?? null
  );
}
