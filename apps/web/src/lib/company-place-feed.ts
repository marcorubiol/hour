/**
 * The company's places as the screens read them (G2, ADR-276): one cache key
 * for Hoy, «Comer» and the performance's record. Kept for the session only
 * (`persist: false`): a Google place carries its fresh name from Google,
 * which Google's terms do not let Hour keep on the device.
 */

import { fetchJSON } from './api';
import type { CompanyPlace } from './company-place';

export interface CompanyPlacesAnswer {
  items: CompanyPlace[];
  /** Google Maps is configured on the server: «Comer» searches inside Hour. */
  maps: boolean;
}

export function companyPlacesQuery(workspaceIds: readonly string[], lang: string, enabled = true) {
  const ids = [...new Set(workspaceIds)].sort();
  return {
    queryKey: ['company-places', ids.join(','), lang] as const,
    enabled: enabled && ids.length > 0,
    staleTime: 30 * 60_000,
    meta: { persist: false },
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<CompanyPlacesAnswer>(`/api/company-places?workspace_ids=${ids.join(',')}&lang=${lang}`, signal),
  };
}
