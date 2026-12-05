/**
 * LOS CHATS DE LA FICHA DE HOY, EN PESTAÑAS (ADR-345 § 2). El botón de chat
 * abre el del equipo del bolo; si hay conversación con la sala, una segunda
 * pestaña la abre en la misma pantalla. Sin ella no hay pestañas: la hoja es
 * la del equipo, como siempre.
 */

export type ChatTab = 'team' | 'venue';

/** La conversación con la sala que la hoja puede abrir en su pestaña. */
export interface VenueChat {
  /** El nombre de la sala (o de con quién es el trato): «Con <Sala>». */
  name: string;
  /** El slug de la conversación, o su id. */
  slug: string;
}

/** Las pestañas de la hoja: ninguna sin conversación con la sala. */
export function chatTabs(venue: VenueChat | null | undefined): ChatTab[] {
  return venue ? ['team', 'venue'] : [];
}

/**
 * A qué pestaña lleva una tecla en la fila de pestañas (patrón de pestañas de
 * ARIA): las flechas pasan a la de al lado y dan la vuelta, Inicio y Fin van
 * a la primera y a la última. Cualquier otra tecla, null: no es de la fila.
 */
export function tabForKey<T>(key: string, tabs: readonly T[], current: T): T | null {
  if (tabs.length === 0) return null;
  const at = Math.max(0, tabs.indexOf(current));
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return tabs[(at + 1) % tabs.length]!;
    case 'ArrowLeft':
    case 'ArrowUp':
      return tabs[(at - 1 + tabs.length) % tabs.length]!;
    case 'Home':
      return tabs[0]!;
    case 'End':
      return tabs[tabs.length - 1]!;
    default:
      return null;
  }
}
