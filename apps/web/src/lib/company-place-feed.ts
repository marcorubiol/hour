/**
 * The company's places as the screens read them (G2, ADR-276): one cache key
 * for Hoy, «Comer» and the performance's record. Kept for the session only
 * (`persist: false`): a Google place carries its fresh name from Google,
 * which Google's terms do not let Zerø Tour keep on the device.
 */

import { fetchJSON } from './api';
import { contextParams, type CompanyPlace, type PlaceContext } from './company-place';

export interface CompanyPlacesAnswer {
  items: CompanyPlace[];
  /** Google Maps is configured on the server: «Comer» searches inside Zerø Tour. */
  maps: boolean;
}

/** The places of here (`ctx`) of those spaces, and my pending visits: the
    Worker asks Google only for the names of these few. */
export function companyPlacesQuery(workspaceIds: readonly string[], lang: string, ctx: PlaceContext, enabled = true) {
  const ids = [...new Set(workspaceIds)].sort();
  const where = new URLSearchParams({ workspace_ids: ids.join(','), lang, ...contextParams(ctx) });
  return {
    queryKey: ['company-places', where.toString()] as const,
    enabled: enabled && ids.length > 0,
    staleTime: 30 * 60_000,
    meta: { persist: false },
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<CompanyPlacesAnswer>(`/api/company-places?${where}`, signal),
  };
}

/**
 * Exactly these places, whatever the context: the ones the running order's
 * meals point at (ADR-308, «Cena 21h · Le Bibent»). Same rule as above:
 * session only, a Google name is not kept on the device.
 */
export function placesByIdQuery(ids: readonly string[], lang: string) {
  const sorted = [...new Set(ids)].sort();
  const where = new URLSearchParams({ ids: sorted.join(','), lang });
  return {
    queryKey: ['company-places', where.toString()] as const,
    enabled: sorted.length > 0,
    staleTime: 30 * 60_000,
    meta: { persist: false },
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<CompanyPlacesAnswer>(`/api/company-places?${where}`, signal),
  };
}

/**
 * Something to read the places for: a venue, a city or a road of today. Hoy
 * asked with none (a day at home, 30-11) and only its own visits came back.
 */
export function hasPlaceContext(ctx: PlaceContext): boolean {
  return Object.values(contextParams(ctx)).some(Boolean);
}

/* «¿OS GUSTÓ?» WITHOUT A PLACE OF TODAY (30-11): the only other thing the read
   brings is my visits, asked about an hour after and for two days. This
   device remembers its last one («Comer», `noteVisit`), and Hoy asks with no
   context only while that question can be asked. A visit chosen on another
   device is asked there, or here on a day with a place. */
const VISIT_KEY = 'zerotour.places.visit';
const VISIT_ASKED_MS = 2 * 86_400_000;

export function noteVisit(at: string): void {
  try {
    localStorage.setItem(VISIT_KEY, at);
  } catch {
    // Without storage the question comes on a day with a place.
  }
}

export function visitToAsk(nowMs: number): boolean {
  try {
    const at = Date.parse(localStorage.getItem(VISIT_KEY) ?? '');
    return Number.isFinite(at) && nowMs < at + VISIT_ASKED_MS;
  } catch {
    return false;
  }
}
