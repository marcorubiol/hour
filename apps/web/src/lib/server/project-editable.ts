/**
 * 229 (ADR-334): which shows the caller edits (`edit:project_meta`:
 * Coordinació or Direcció on it, or owner/admin of its space), in one call,
 * so a list of shows can say `can_edit` per row and a screen offers editing
 * only where it saves. If the call fails, nothing is editable (never
 * everything): the gates fail closed and the database still decides.
 */

import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';

export async function editableProjectIds(env: SupabaseEnv, jwt: string): Promise<Set<string>> {
  try {
    // `uuid[]` comes back as one JSON array, which `pgPostRpc` hands over as the rows.
    const { data } = await pgPostRpc<unknown>(env, 'accessible_project_ids', jwt, { p_perm: 'edit:project_meta' });
    return new Set(data.flat().filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set();
  }
}
