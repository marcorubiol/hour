/**
 * «BUSCAR HOTEL» (task 198): what a hotel search answers, in Zerø Tour's words,
 * whoever answered it. Pure: the three providers' shapes in, at most five
 * candidates out, so `api/maps/hotel` only fetches and the tests need no
 * network.
 *
 *   Google Places (New) `places:searchText`, the fields asked:
 *     displayName.text, formattedAddress, internationalPhoneNumber,
 *     addressComponents[{ longText, shortText, types }]
 *   Geoapify `/v1/geocode/autocomplete|search?format=json`:
 *     results[{ name, street, housenumber, address_line1, address_line2,
 *     formatted, city|town|village, country_code, datasource.raw.phone }]
 *   Nominatim `/search?format=jsonv2&addressdetails=1&extratags=1`:
 *     [{ name, display_name, category, type, address{…}, extratags{phone} }]
 *
 * `address` is the street line when the answer has one (the city goes in
 * its own field), `country` the ISO 3166-1 alpha-2 code in capitals (what
 * `POST /api/stays` takes), `phone` the first number as written, its «+»
 * kept.
 */

export interface HotelCandidate {
  name: string;
  address: string | null;
  city: string | null;
  country: string | null;
  phone: string | null;
  source: 'google' | 'geoapify' | 'osm';
}

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A trimmed string with its inner runs of spaces folded, or null. */
function text(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/\s+/g, ' ').trim();
  return s || null;
}

/** «ES» from «es» or «ES»; anything else, null. */
function iso2(v: unknown): string | null {
  const s = text(v);
  return s && /^[A-Za-z]{2}$/.test(s) ? s.toUpperCase() : null;
}

/** The first number of a tag that may hold several («+34 954 … ; +34 600 …»), the «+» kept. */
export function cleanPhone(v: unknown): string | null {
  const first = text(typeof v === 'string' ? v.split(/[;,]/)[0] : v);
  if (!first) return null;
  // A number has digits; «+» only in front.
  if (!/\d/.test(first)) return null;
  const plus = first.startsWith('+');
  const body = first.replace(/[^\d\s().\-/]/g, '').replace(/\s+/g, ' ').trim();
  return body ? `${plus ? '+' : ''}${body}` : null;
}

/** «Calle Mayor 3» from a street and a number, either of which may be missing. */
function street(road: unknown, number: unknown): string | null {
  const r = text(road);
  const n = text(number);
  return r ? (n ? `${r} ${n}` : r) : null;
}

/* ---------- Google Places (New) ---------- */

function googleComponent(components: unknown, ...types: string[]): { long: string | null; short: string | null } | null {
  if (!Array.isArray(components)) return null;
  for (const type of types) {
    const c = components.find((x) => isRec(x) && Array.isArray(x.types) && x.types.includes(type));
    if (isRec(c)) return { long: text(c.longText), short: text(c.shortText) };
  }
  return null;
}

export function parseGoogleHotelResults(data: unknown): HotelCandidate[] {
  const places = isRec(data) && Array.isArray(data.places) ? data.places : [];
  const out: HotelCandidate[] = [];
  for (const p of places) {
    if (!isRec(p)) continue;
    const name = text(isRec(p.displayName) ? p.displayName.text : null);
    if (!name) continue;
    const comps = p.addressComponents;
    const road = googleComponent(comps, 'route')?.long;
    const number = googleComponent(comps, 'street_number')?.long;
    out.push({
      name,
      address: street(road, number) ?? text(p.formattedAddress),
      city: googleComponent(comps, 'locality', 'postal_town', 'administrative_area_level_3', 'administrative_area_level_2')?.long ?? null,
      country: iso2(googleComponent(comps, 'country')?.short),
      phone: cleanPhone(p.internationalPhoneNumber),
      source: 'google',
    });
  }
  return out;
}

/* ---------- Geoapify ---------- */

/** Geoapify's lodging categories (`accommodation.*`) or OpenStreetMap's `tourism=hotel|…`. */
const LODGING = /^(hotel|hostel|guest_house|motel|apartment|chalet|alpine_hut|apartments|accommodation)$/;

function geoapifyLodging(r: Rec): boolean {
  const cats = Array.isArray(r.categories) ? r.categories : typeof r.category === 'string' ? [r.category] : [];
  if (cats.some((c) => typeof c === 'string' && c.startsWith('accommodation'))) return true;
  const raw = isRec(r.datasource) && isRec(r.datasource.raw) ? r.datasource.raw : {};
  return typeof raw.tourism === 'string' && LODGING.test(raw.tourism);
}

export function parseGeoapifyHotelResults(
  data: unknown,
  opts: { lodgingOnly?: boolean; excludeFood?: boolean } = {},
): HotelCandidate[] {
  const results = isRec(data) && Array.isArray(data.results) ? data.results : [];
  const lodging: HotelCandidate[] = [];
  const rest: HotelCandidate[] = [];
  for (const r of results) {
    if (!isRec(r)) continue;
    const name = text(r.name) ?? text(r.address_line1);
    if (!name) continue;
    const raw = isRec(r.datasource) && isRec(r.datasource.raw) ? r.datasource.raw : {};
    const isLodging = geoapifyLodging(r);
    if (opts.lodgingOnly && !isLodging) continue;
    if (opts.excludeFood && !isLodging) {
      const cats = Array.isArray(r.categories) ? r.categories : typeof r.category === 'string' ? [r.category] : [];
      if (cats.some((c) => typeof c === 'string' && (c.startsWith('catering') || c.startsWith('commercial')))) continue;
    }
    // With a name, `address_line1` is the name and `address_line2` the rest.
    const line2 = text(r.name) ? text(r.address_line2) : null;
    const c: HotelCandidate = {
      name,
      address: street(r.street, r.housenumber) ?? line2 ?? text(r.formatted),
      city: text(r.city) ?? text(r.town) ?? text(r.village) ?? text(r.municipality),
      country: iso2(r.country_code),
      phone: cleanPhone(raw.phone ?? raw['contact:phone'] ?? r.phone),
      source: 'geoapify',
    };
    (isLodging ? lodging : rest).push(c);
  }
  return [...lodging, ...rest];
}

/* ---------- Nominatim (OpenStreetMap) ---------- */

export function parseNominatimHotelResults(data: unknown): HotelCandidate[] {
  const results = Array.isArray(data) ? data : [];
  const lodging: HotelCandidate[] = [];
  const rest: HotelCandidate[] = [];
  for (const r of results) {
    if (!isRec(r)) continue;
    const a = isRec(r.address) ? r.address : {};
    const tags = isRec(r.extratags) ? r.extratags : {};
    const name = text(r.name) ?? text(typeof r.display_name === 'string' ? r.display_name.split(',')[0] : null);
    if (!name) continue;
    const c: HotelCandidate = {
      name,
      address: street(a.road ?? a.pedestrian ?? a.street, a.house_number),
      city: text(a.city) ?? text(a.town) ?? text(a.village) ?? text(a.municipality),
      country: iso2(a.country_code),
      phone: cleanPhone(tags.phone ?? tags['contact:phone']),
      source: 'osm',
    };
    const isLodging = (r.category === 'tourism' || r.class === 'tourism') && typeof r.type === 'string' && LODGING.test(r.type);
    (isLodging ? lodging : rest).push(c);
  }
  return [...lodging, ...rest];
}

/* ---------- One list ---------- */

/** The same hotel spelled twice: case, accents and punctuation do not count. */
const fold = (s: string | null) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** At most `limit` candidates, one per name and city, the first kept; every field trimmed, empty ones null. */
export function dedupeHotels(items: readonly HotelCandidate[], limit = 5): HotelCandidate[] {
  const seen = new Set<string>();
  const out: HotelCandidate[] = [];
  for (const it of items) {
    if (out.length >= limit) break;
    const name = text(it?.name);
    if (!name) continue;
    const c: HotelCandidate = {
      name,
      address: text(it.address),
      city: text(it.city),
      country: iso2(it.country),
      phone: cleanPhone(it.phone),
      source: it.source,
    };
    const key = `${fold(c.name)}|${fold(c.city)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}
