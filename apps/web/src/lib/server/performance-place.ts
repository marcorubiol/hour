/**
 * Where a performance happens (217, ADR-328; 216, ADR-330): the venue's
 * point in the directory, else its address (or the city) located by the
 * maps provider (ADR-294), with a ticket of the space's geocoding quota and
 * the Worker's cache. The sun view and the weather read it the same way.
 */
import { cached, quotaTaker, workerCache } from '$lib/server/maps/call';
import { mapsSetup } from '$lib/server/maps';
import { whereIs } from '$lib/server/maps-flows';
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

/** Seconds a lookup's answer is kept, a miss included (a found point stays a week in `whereIs`'s own cache). */
const MISS_TTL = 30 * 60;

export async function placeOf(row: PlaceRow, o: { platform: App.Platform; jwt: string; lang: string }): Promise<SunPlace> {
  const dir = row.venue?.directory;
  if (dir?.latitude != null && dir.longitude != null) return { point: { lat: dir.latitude, lng: dir.longitude }, from: 'directory' };
  const city = row.venue?.city ?? row.city;
  const country = row.venue?.country ?? row.country;
  const street = row.venue?.address?.trim() || null;
  const address = street ? [street, city, country].filter(Boolean).join(', ') : null;
  const town = city ? [city, country].filter(Boolean).join(', ') : null;
  if (!address && !town) return { point: null, from: null };
  const cache = workerCache(o.platform);
  const setup = mapsSetup(o.platform.env, { fetch, cache, take: quotaTaker(o.platform.env, jwtSubject(o.jwt), row.workspace_id) });
  if (!setup) return { point: null, from: null };
  // The whole answer, a miss too, for half an hour: a place the provider does not find costs one ticket, not one per open.
  return cached<SunPlace>(cache, ['sun-place', address, town, o.lang], MISS_TTL, async () => {
    if (address) {
      const point = await whereIs(setup, address, o.lang);
      if (point) return { point, from: 'address' };
    }
    if (town) {
      const point = await whereIs(setup, town, o.lang);
      if (point) return { point, from: 'city' };
    }
    return { point: null, from: null };
  });
}
