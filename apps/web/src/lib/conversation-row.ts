/**
 * Lo que pinta una fila de la lista de Conversaciones (plan `build/plans/
 * 2026-10-22-conversations-list.md` § 3): el turno con su palabra, el bolo
 * más cercano y la última línea. Las reglas son las del panel y Desk
 * (`shownTurn`, ADR-118 § 7); aquí solo se dicen.
 *
 * Sin red: `now` y el idioma se inyectan.
 */

import { mailoutOutcome, shownTurn, type RowMailout, type TurnRow } from './conversation-overview';
import { eventKindLabel, relativeContactDate, type ConversationEventKind } from './conversation';
import type { ConversationBolo } from './conversation-relation';
import { dayMonth, localDayISO } from './datetime';
import { t, type Locale } from './i18n';
import { performanceStatusLabel } from './performance';

/** Desde estos días, lo que te toca va en el tono de aviso (el «tarde» del bloque Te toca). */
export const LATE_DAYS = 7;

export interface RowTurn {
  /** TE TOCA, SEGUIMIENTO o LES TOCA (la columna mono la pone en mayúsculas). */
  word: string;
  /** Desde cuándo, o el día del seguimiento. */
  since: string;
  tone: 'ours' | 'late' | 'theirs';
  /** Por qué: una respuesta pendiente (la que «Ya está» cierra), un seguimiento, o les toca. */
  reason: 'reply' | 'follow_up' | 'theirs';
}

/** El turno de una fila: una respuesta pendiente, un seguimiento vencido o su turno. */
export function rowTurn(
  row: TurnRow & { next_action_at: string | null },
  now: Date,
  locale: Locale,
): RowTurn | null {
  const turn = shownTurn(row, now);
  if (!turn) return null;
  if (turn.reason === 'theirs') {
    return { word: t('overview.turn_theirs_cap', locale), since: relativeContactDate(turn.since, locale, now.getTime()), tone: 'theirs', reason: 'theirs' };
  }
  return {
    word: t(turn.reason === 'reply' ? 'overview.turn_ours_cap' : 'overview.follow_up_cap', locale),
    since: turn.reason === 'reply' ? relativeContactDate(turn.since, locale, now.getTime()) : dayMonth(turn.since, locale),
    tone: turn.days >= LATE_DAYS ? 'late' : 'ours',
    reason: turn.reason,
  };
}

const DEAD = new Set(['cancelled']);

/**
 * El bolo que la fila nombra: el vivo más cercano desde hoy; si todos son de
 * antes, el último; los que no tienen fecha, al final. «+N» son los otros
 * vivos. Sin dinero (ADR-138 § 3).
 */
export function nearestBolo(
  bolos: readonly ConversationBolo[],
  now: Date,
): { bolo: ConversationBolo; more: number } | null {
  const live = bolos.filter((b) => !DEAD.has(b.status));
  if (live.length === 0) return null;
  const today = localDayISO(now);
  const day = (b: ConversationBolo) => b.first_performed_at?.slice(0, 10) ?? null;
  const ahead = live.filter((b) => day(b) !== null && day(b)! >= today).sort((a, b) => day(a)!.localeCompare(day(b)!));
  const past = live.filter((b) => day(b) !== null && day(b)! < today).sort((a, b) => day(b)!.localeCompare(day(a)!));
  const undated = live.filter((b) => day(b) === null);
  const bolo = ahead[0] ?? past[0] ?? undated[0];
  return { bolo, more: live.length - 1 };
}

/** «1.ª opción · 14 mar +1»: la palabra del Planner (ADR-128) y su primer día. */
export function boloLabel(n: { bolo: ConversationBolo; more: number }, locale: Locale): string {
  const when = n.bolo.first_performed_at ? dayMonth(n.bolo.first_performed_at, locale) : t('conversations.bolo_undated', locale);
  return `${performanceStatusLabel(n.bolo.status, locale)} · ${when}${n.more > 0 ? ` +${n.more}` : ''}`;
}

/** «Envío 22 sept · sin respuesta». */
export function mailoutLabel(m: RowMailout, lastIn: string | null, locale: Locale): string {
  const outcome = mailoutOutcome(m, lastIn);
  const when = m.at ? dayMonth(m.at, locale) : '';
  return t(`conversations.row_mailout_${outcome}`, locale, { when }).trim();
}

/** Lo último dicho, como lo lee la fila: quién, cómo y el trozo de lo que dijo. */
export interface SaidEvent {
  direction: 'inbound' | 'outbound';
  kind?: string | null;
  subject?: string | null;
  /** El trozo del cuerpo (`private.said_snippet`, ADR-262). */
  snippet?: string | null;
}

/**
 * Lo que se dijo (ADR-262, C2): quién («Tú», o su contacto) y el trozo del
 * cuerpo; sin cuerpo, el asunto. Una llamada o una reunión lo dicen delante
 * («Llamada · tornar a trucar dimarts»). Sin nadie a quien nombrar (de fuera,
 * sin contacto distinto de la casa), la clase va delante.
 */
export function saidLine(ev: SaidEvent, person: string | null, locale: Locale): { lead: string | null; last: string | null } {
  const said = ev.snippet || ev.subject || null;
  const how = ev.kind && ev.kind !== 'email' && ev.kind !== 'message' ? eventKindLabel(ev.kind as ConversationEventKind, locale) : null;
  const who = ev.direction === 'outbound' ? t('threads.you', locale) : person;
  if (!who) return { lead: how, last: said };
  return { lead: who, last: how ? (said ? `${how} · ${said}` : how) : said };
}

/**
 * La última línea: lo último dicho (`saidLine`); sin historial, el último
 * envío que recibió.
 */
export function rowLast(
  row: {
    last: SaidEvent | null;
    last_in: { occurred_at: string } | null;
    last_mailout?: RowMailout | null;
  },
  locale: Locale,
  person: string | null = null,
): { lead: string | null; last: string | null } {
  if (row.last) return saidLine(row.last, person, locale);
  if (row.last_mailout) return { lead: null, last: mailoutLabel(row.last_mailout, row.last_in?.occurred_at ?? null, locale) };
  return { lead: null, last: null };
}
