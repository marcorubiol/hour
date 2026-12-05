/**
 * WHO KNOWS A PLACE (ADR-293): the providers a stop's `place_provider` may
 * name, behind one interface, so a search lane can plug another (an
 * OpenStreetMap one, or a cheaper one) without touching the stops.
 *
 *   storable  may Zerø Tour keep the place's name, address and point with the
 *             stop? Google: no (only its id, its terms); OSM: yes (ODbL,
 *             with attribution).
 *   lookup    the fresh words of places whose words are not kept, asked when
 *             shown; absent for a storable provider (the stop has them).
 *             It answers only what it can: a place left out is shown with
 *             what was kept, or «Sitio guardado».
 *
 * To add a provider: a factory here (`PROVIDERS`), its id in the client's
 * `ID_ONLY_PROVIDERS` when it is not storable, and its search wherever the
 * search lives («Comer»).
 */

import type { PlaceDisplay } from '$lib/travel-stop';
import type { SupabaseEnv } from '$lib/supabase';
import { cached, quotaTaker, workerCache } from './maps/call';
import { GOOGLE_TTL, googleKey, placeDetails } from './maps/google';
import { QuotaSpent } from './maps/types';

export interface PlaceProvider {
  id: string;
  storable: boolean;
  lookup?: (refs: readonly string[], lang: string) => Promise<Record<string, PlaceDisplay>>;
}

/** What a provider may need: the Worker's env and cache, who asks, for which space. */
export interface ProviderCtx {
  platform: { env: unknown; caches?: unknown };
  userId: string | null;
  workspaceId: string;
  fetch?: typeof fetch;
}

/** Google Places: only the id is kept; Place Details answers, cached 30 min, a quota ticket on a miss. */
function google(ctx: ProviderCtx): PlaceProvider | null {
  const key = googleKey(ctx.platform.env);
  if (!key) return { id: 'google', storable: false };
  const cache = workerCache(ctx.platform);
  const call = { fetch: ctx.fetch ?? fetch, cache, take: quotaTaker(ctx.platform.env as SupabaseEnv, ctx.userId, ctx.workspaceId, ctx.fetch ?? fetch) };
  return {
    id: 'google',
    storable: false,
    async lookup(refs, lang) {
      const out: Record<string, PlaceDisplay> = {};
      await Promise.all(
        refs.map(async (id) => {
          try {
            const d = await cached(cache, ['details', id, lang], GOOGLE_TTL, () => placeDetails(call, key, id, lang));
            if (d) out[id] = d;
          } catch (err) {
            if (!(err instanceof QuotaSpent)) console.warn('[places] google details:', err);
          }
        }),
      );
      return out;
    },
  };
}

/** OpenStreetMap: what it says is kept with the stop (ODbL); nothing to ask when shown. */
function osm(): PlaceProvider {
  return { id: 'osm', storable: true };
}

/** Geoapify's own id, for a place it found without an OpenStreetMap id (ADR-294): its data may be kept too. */
function geoapify(): PlaceProvider {
  return { id: 'geoapify', storable: true };
}

const PROVIDERS: ReadonlyArray<(ctx: ProviderCtx) => PlaceProvider | null> = [google, osm, geoapify];

export function placeProviders(ctx: ProviderCtx): Map<string, PlaceProvider> {
  return new Map(PROVIDERS.map((f) => f(ctx)).filter((p): p is PlaceProvider => p !== null).map((p) => [p.id, p]));
}

/**
 * THE WORDS OF THE PLACES ON SCREEN: `refs` as «provider:ref» keys; each
 * provider with a `lookup` answers its own. → the same keys, those answered.
 */
export async function lookupPlaces(providers: ReadonlyMap<string, PlaceProvider>, keys: readonly string[], lang: string): Promise<Record<string, PlaceDisplay>> {
  const byProvider = new Map<string, string[]>();
  for (const k of keys) {
    const i = k.indexOf(':');
    if (i <= 0) continue;
    const [p, ref] = [k.slice(0, i), k.slice(i + 1)];
    if (!ref || !providers.get(p)?.lookup) continue;
    byProvider.set(p, [...(byProvider.get(p) ?? []), ref]);
  }
  const out: Record<string, PlaceDisplay> = {};
  await Promise.all(
    [...byProvider].map(async ([p, refs]) => {
      const got = await providers.get(p)!.lookup!(refs, lang);
      for (const [ref, d] of Object.entries(got)) out[`${p}:${ref}`] = d;
    }),
  );
  return out;
}
