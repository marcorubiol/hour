/**
 * Lo importado llega a la difusión (C3, ADR-263): al acabar de importar, «¿Las
 * añades a la difusión de <espectáculo>?». Sí abre una conversación por sala
 * en ese espectáculo, en «Por escribir» (ADR-258). Puro: con quién se abre
 * cada una, a partir de lo que nació o se completó en la importación.
 */

export interface ImportedOrganization {
  id: string;
}

export interface ImportedPerson {
  person_id: string;
  organization_id: string | null;
}

export interface DifusionTarget {
  organization_id: string | null;
  /** Su contacto principal: la primera persona importada de esa casa. */
  person_id: string | null;
}

/** Una conversación por organización (ADR-102), con su contacto; una persona sin casa, la suya. */
export function difusionTargets(orgs: readonly ImportedOrganization[], persons: readonly ImportedPerson[]): DifusionTarget[] {
  const byOrg = new Map<string, DifusionTarget>();
  for (const o of orgs) byOrg.set(o.id, { organization_id: o.id, person_id: null });
  const out: DifusionTarget[] = [];
  for (const p of persons) {
    if (!p.organization_id) {
      out.push({ organization_id: null, person_id: p.person_id });
      continue;
    }
    const t = byOrg.get(p.organization_id);
    if (!t) byOrg.set(p.organization_id, { organization_id: p.organization_id, person_id: p.person_id });
    else if (!t.person_id) t.person_id = p.person_id;
  }
  return [...byOrg.values(), ...out];
}

export interface DifusionResult {
  /** Conversaciones abiertas ahora. */
  opened: number;
  /** Ya tenían una en ese espectáculo. */
  existing: number;
  failed: number;
}

/** Altas por petición: cada una es una subpetición del Worker, y su plan tiene un tope. */
export const DIFUSION_BATCH = 200;

/** Una tanda de las salas a abrir, y desde dónde sigue la siguiente (null: era la última). */
export function difusionBatch<T>(targets: readonly T[], offset: number, size = DIFUSION_BATCH): { batch: T[]; next: number | null } {
  const batch = targets.slice(offset, offset + size);
  return { batch, next: offset + size < targets.length ? offset + size : null };
}

/** Suma una tanda al total. */
export function addDifusion(a: DifusionResult, b: DifusionResult): DifusionResult {
  return { opened: a.opened + b.opened, existing: a.existing + b.existing, failed: a.failed + b.failed };
}
