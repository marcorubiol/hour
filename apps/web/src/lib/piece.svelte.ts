/**
 * LA PIEZA, EN LOS DOS TAMAÑOS (ADR-319, la tarjeta v3). La tarjeta de Hoy y
 * la hoja que abre son la misma pieza: la misma etiqueta de arriba (con su
 * cuenta atrás), la misma parada marcada y las mismas tres acciones. Lo
 * calcula una sola vez la tarjeta (`DeskDay`, que sigue montada debajo de la
 * hoja) y lo deja aquí; la ficha que es esa tarjeta lo lee en vez de decir
 * otra cosa. Las acciones son el mismo snippet dibujado dos veces: al pie de
 * la tarjeta y fijas al pie de la hoja.
 *
 * Una ficha es la tarjeta cuando abre su día (`day`) o, con una sola cosa en
 * el día (ADR-309), cuando es esa cosa (`thing`, el id de su fila). Fuera de
 * Hoy no hay tarjeta y cada ficha dice lo suyo.
 */
import type { Snippet } from 'svelte';
import type { VenueChat } from '$lib/chat-tabs';

export interface PieceShared {
  /** El día de la tarjeta (AAAA-MM-DD). */
  day: string;
  /** La cosa que abre la tarjeta cuando el día tiene una sola (su id), si no null. */
  thing: string | null;
  /** La etiqueta de arriba: «Cena en 55 min», «Salid en 20 min», «Hoy». */
  eye: string;
  /** «Ahora»: con un paso de peso. */
  eyeNow: boolean;
  /** La prisa de la pantalla: ámbar y un paso de peso, nunca solo color. */
  urgent: boolean;
  /** La hora de la parada que la tarjeta marca (la escaleta de la hoja marca la misma). */
  next: string | null;
  /** Las tres acciones de la tarjeta: la grande y las dos pequeñas. */
  acts: Snippet | null;
}

export const piece = $state<{ current: PieceShared | null }>({ current: null });

/**
 * Lo que la ficha abierta de una función que es hoy deja al chat del equipo
 * de la función `id`: en el móvil, las caras y «Equipo de este bolo» para su
 * «Info» (ADR-344 § 8), y la conversación con la sala para su pestaña
 * (ADR-345 § 2). Las acciones de la hoja son las de la tarjeta, así que el
 * chat que abre su botón es el de la tarjeta: lo lee de aquí.
 */
export const pieceInfo = $state<{ current: { id: string; info?: Snippet; venue?: VenueChat | null } | null }>({
  current: null,
});

/** El «Info» que la ficha deja para el chat de la función `id`, si es esa. */
export function pieceInfoFor(id: string | null | undefined): Snippet | undefined {
  return id && pieceInfo.current?.id === id ? pieceInfo.current.info : undefined;
}

/** La conversación con la sala que la ficha deja para el chat de la función `id`, si es esa. */
export function pieceVenueFor(id: string | null | undefined): VenueChat | null {
  return (id && pieceInfo.current?.id === id ? pieceInfo.current.venue : null) ?? null;
}

/** Lo que la tarjeta comparte con la ficha de `day` (la del día) o de la cosa `thing`; null si esa ficha no es la tarjeta. */
export function pieceOf(shared: PieceShared | null, of: { day: string } | { thing: string }): PieceShared | null {
  if (!shared) return null;
  if ('day' in of) return shared.day === of.day ? shared : null;
  return shared.thing !== null && shared.thing === of.thing ? shared : null;
}

/** La tarjeta de ahora para una ficha (reactivo: léelo dentro de un `$derived`). */
export function pieceFor(of: { day: string } | { thing: string }): PieceShared | null {
  return pieceOf(piece.current, of);
}
