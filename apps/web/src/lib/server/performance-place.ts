/**
 * Where a performance happens (217, ADR-328; 216, ADR-333): the venue's
 * point in the directory, else its address (or the city) located by the
 * maps provider (ADR-294), with a ticket of the space's geocoding quota and
 * the Worker's cache. The sun view and the weather read it the same way.
 */
import { quotaTaker, workerCache } from '$lib/server/maps/call';
import { mapsSetup } from '$lib/server/maps';
import { locateFirst } from '$lib/server/maps-flows';
import { jwtSubject } from '$lib/server/auth';

export type PlaceRow = {
  workspace_id: string;
  city: string | null;
  country: string | null;
  venue: {
    address: string | null;
    city: string | null;
    country: string | null;
    directory: { latitude: number | null; longitude: number | null } | null;
  } | null;
};

/** The columns `placeOf` reads, for a performance select. */
export const PLACE_SELECT = 'workspace_id,city,country,venue:venue_id(address,city,country,directory:directory_id(latitude,longitude))';

export type SunPlace = { point: { lat: number; lng: number } | null; from: 'directory' | 'address' | 'city' | null };

/**
 * The venue's point in the directory, else its address, else its city,
 * through `locateFirst` (a miss kept half an hour when the provider's terms
 * allow it; a spent quota or an error never kept, review 6).
 */
export async function placeOf(row: PlaceRow, o: { platform: App.Platform; jwt: string; lang: string }): Promise<SunPlace> {
  const dir = row.venue?.directory;
  if (dir?.latitude != null && dir.longitude != null) return { point: { lat: dir.latitude, lng: dir.longitude }, from: 'directory' };
  const city = row.venue?.city ?? row.city;
  const country = row.venue?.country ?? row.country;
  const street = row.venue?.address?.trim() || null;
  const address = street ? [street, city, country].filter(Boolean).join(', ') : null;
  const town = city ? [city, country].filter(Boolean).join(', ') : null;
  if (!address && !town) return { point: null, from: null };
  const setup = mapsSetup(o.platform.env, { fetch, cache: workerCache(o.platform), take: quotaTaker(o.platform.env, jwtSubject(o.jwt), row.workspace_id) });
  const got = await locateFirst(setup, [address, town], o.lang);
  return got ? { point: got.point, from: got.i === 0 ? 'address' : 'city' } : { point: null, from: null };
}
