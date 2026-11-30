/**
 * The company's places as the screens read them (G2, ADR-276): one cache key
 * for Hoy, «Comer» and the performance's record. Kept for the session only
 * (`persist: false`): a Google place carries its fresh name from Google,
 * which Google's terms do not let Hour keep on the device.
 */

import { fetchJSON } from './api';
import { contextParams, type CompanyPlace, type PlaceContext } from './company-place';

export interface CompanyPlacesAnswer {
  items: CompanyPlace[];
  /** Google Maps is configured on the server: «Comer» searches inside Hour. */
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
