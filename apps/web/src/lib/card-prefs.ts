/**
 * QUÉ ENSEÑA LA TARJETA PLEGADA (tarea 183; Marco, 29-11, validación § 19):
 * un estándar por compañía («el hotel nunca») y, encima, un ajuste por bolo.
 * Cada clave es un bloque real de la tarjeta de Hoy (`DeskDay`):
 *
 *   hotel   el hotel: «Cómo llegar · hotel», su nota, sus filas de «mañana»
 *   notes   las notas del momento («Entrar por C/ Bailén»)
 *   travel  billetes y paradas de los tramos, paradas del día, «También hoy»
 *   venue   la sala (contacto) y la carga y descarga
 *   crew    quién va, sin contestar, en la lista
 *
 * Lo de serie es la tarjeta de siempre (ADR-307: qué, ahora y dónde): hotel y
 * notas a la vista; billetes, sala y equipo en la ficha abierta. Las claves
 * conocidas las repite `private.card_display_prefs_clean` en la base.
 */

export const CARD_DISPLAY_FIELDS = ['hotel', 'notes', 'travel', 'venue', 'crew'] as const;
export type CardDisplayField = (typeof CARD_DISPLAY_FIELDS)[number];
export type CardDisplayPrefs = Partial<Record<CardDisplayField, boolean>>;
export type ResolvedCardPrefs = Record<CardDisplayField, boolean>;

export const CARD_DISPLAY_DEFAULTS: Readonly<ResolvedCardPrefs> = {
  hotel: true,
  notes: true,
  travel: false,
  venue: false,
  crew: false,
};

/** De serie, luego el estándar de la compañía, luego el ajuste del bolo. */
export function resolveCardPrefs(workspacePrefs?: CardDisplayPrefs | null, boloPrefs?: CardDisplayPrefs | null): ResolvedCardPrefs {
  return { ...CARD_DISPLAY_DEFAULTS, ...sanitizeCardPrefs(workspacePrefs), ...sanitizeCardPrefs(boloPrefs) };
}

/** Solo claves conocidas con valor booleano; vacío es null (lo que guarda la base). */
export function sanitizeCardPrefs(raw: unknown): CardDisplayPrefs | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: CardDisplayPrefs = {};
  for (const k of CARD_DISPLAY_FIELDS) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v === 'boolean') out[k] = v;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Lo que cambia frente a una base: lo que se guarda (el resto hereda). */
export function prefsDiff(base: ResolvedCardPrefs, chosen: ResolvedCardPrefs): CardDisplayPrefs | null {
  const out: CardDisplayPrefs = {};
  for (const k of CARD_DISPLAY_FIELDS) if (chosen[k] !== base[k]) out[k] = chosen[k];
  return Object.keys(out).length > 0 ? out : null;
}

/** Lo que devuelve `GET /api/card-prefs`. */
export interface CardPrefsResponse {
  workspaceId: string | null;
  workspacePrefs: CardDisplayPrefs | null;
  boloPrefs: CardDisplayPrefs | null;
  /** Solo para quien puede editar el ajuste del bolo. */
  boloId: string | null;
  canEditWorkspace: boolean;
  canEditBolo: boolean;
  effective: ResolvedCardPrefs;
}

export const cardPrefsKey = (workspaceId: string, performanceId: string | null) => ['card-prefs', workspaceId, performanceId ?? ''] as const;
