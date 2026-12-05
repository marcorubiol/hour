/**
 * La fila de chat de Conversaciones (ADR-176): lo que se lee de un vistazo,
 * como en una app de mensajería. Puro: sin red y con `now` inyectable.
 */

import { hourMark, localDayISO, localeDayMonthNear, localeWeekdayLong, localeWeekdayShort, timeInTz, formatDay } from './datetime';
import { LOCALE_TAG, t, type Locale } from './i18n';
import type { ConversationItem } from './conversation';
import { daysSince, notNowInForce, relationLabel, type Relation, type RelationInput } from './conversation-relation';
import type { TurnBolo, TurnEvent, TurnRow } from './conversation-overview';
import { rowTurn, saidLine, type RowTurn } from './conversation-row';
import { zoneDay } from './zone-format';

function dayInZone(iso: string, tz: string): string {
  return zoneDay(new Date(iso), tz);
}

const DAY_MS = 86_400_000;

/**
 * Cuándo, en la columna de la hora: hoy, la hora; ayer, «ayer»; esta semana,
 * el día de la semana; antes, el día y el mes (con el año si no es de los
 * doce meses de alrededor).
 */
export function chatWhen(iso: string, locale: Locale, tz: string, now: Date = new Date()): string {
  const day = dayInZone(iso, tz);
  const today = dayInZone(now.toISOString(), tz);
  if (day === today) return hourMark(timeInTz(iso, tz));
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / DAY_MS);
  if (days === 1) return t('chat.yesterday', locale);
  const tag = LOCALE_TAG[locale];
  if (days > 1 && days < 7) return localeWeekdayShort(day, tag);
  return localeDayMonthNear(day, today, tag);
}

/**
 * Con quién es la fila (ADR-177 § 2 y § 3): la forma de su monograma y las
 * palabras de al lado del nombre. Una organización que es una sola persona y
 * se llama como ella (`solo`, de `conversation_feed`, la única regla) se
 * enseña como persona: redonda y «por libre», sin «organización». Si no, cuadrada, con su tipo; sin tipo (o «otra»), sólo la
 * ciudad, nunca «otro». La ciudad ya llega elegida (la de la organización y,
 * si no tiene, la de la persona). La forma nunca va sola: siempre con la
 * palabra.
 */
export interface ChatWho {
  shape: 'person' | 'organization';
  /** «sala», «Girona»: van tras el nombre, separadas por «·». */
  words: string[];
  /** Su tipo (`organization.kind`), que elige el dibujo del cuadrado (ADR-324). */
  kind?: string | null;
  /** De casa (alguien del equipo): el avatar lleva el anillo (ADR-324). */
  home?: boolean;
}

export function chatWho(
  c: { kind?: string | null; solo?: boolean | null; city?: string | null },
  locale: Locale,
): ChatWho {
  const city = c.city?.trim() || null;
  // `kind = 'solo'` (115) es «por libre» dicho por alguien: el feed ya lo da en `solo`, el resto de lecturas no.
  if (c.solo || c.kind === 'solo') return { shape: 'person', words: [t('chat.solo', locale), ...(city ? [city] : [])] };
  const kind = c.kind && c.kind !== 'other' ? t(`organization.kind_${c.kind}`, locale).toLocaleLowerCase(LOCALE_TAG[locale]) : null;
  return { shape: 'organization', words: [kind, city].filter((w): w is string => Boolean(w)), kind: c.kind ?? null };
}

/**
 * Lo que una conversación dice en su fila, esté donde esté (ADR-177; mesa,
 * punto 6: «la fila de los demás sitios como la del chat»): Conversaciones,
 * «Te espera» de Hoy, la ficha de la sala y la del proyecto leen la misma
 * regla. `last` es el último correo, mensaje o llamada con dirección y no
 * automático (el del turno): lo que Zerø Tour apunta solo («Planificador: función
 * confirmada») nunca es lo último que se dijo.
 */
export interface ChatSource {
  /** Su contacto, si no es el título: quien dijo lo último cuando vino de fuera. */
  person: string | null;
  last: TurnEvent | null;
  relation?: Relation | null;
  /** Un seguimiento vencido: la fila dice su nota. */
  due?: 'reply' | 'follow_up' | null;
  next_action_note?: string | null;
}

/** Quién dijo lo último y qué: tú, su contacto, o qué fue (una llamada, una reunión). */
export function chatLast(c: ChatSource, locale: Locale): { lead: string | null; last: string | null } {
  if (c.due === 'follow_up') return { lead: t('chat.follow_up', locale), last: c.next_action_note ?? null };
  const ev = c.last;
  // Nada dicho aún: sin contactar lo dice; una contactada por sello dice su relación.
  if (!ev) return { lead: null, last: c.relation && c.relation !== 'never' ? relationLabel(c.relation, locale) : t('chat.never', locale) };
  return saidLine(ev, c.person, locale);
}

/**
 * Un siguiente paso por venir (H6, 28-11): la fila lo dice antes de que venza,
 * «vuelve mar 1 dic». Vencido lo dice el turno; en «no esta vez», nada.
 */
export function chatNextStep(
  row: Pick<RelationInput, 'not_now_at' | 'not_now_until' | 'last_in'> & { next_action_at: string | null },
  now: Date,
  locale: Locale,
): string | null {
  const day = row.next_action_at?.slice(0, 10);
  if (!day || daysSince(day, now) >= 0 || notNowInForce(row, now)) return null;
  const tag = LOCALE_TAG[locale];
  return t('chat.next_step', locale, { day: `${formatDay(day, { locale: tag, today: localDayISO(now) })}` });
}

/**
 * El día de volver a escribir, a la derecha de la fila (ADR-261): «mañana»,
 * el día de la semana si es de los seis siguientes («mar»), si no el día y el
 * mes («4 dic»). Sólo lo que está por venir: vencido, la fila lleva el punto.
 * `long` lo dice entero para el lector de pantalla.
 */
export function chatNextDay(
  row: Pick<RelationInput, 'not_now_at' | 'not_now_until' | 'last_in'> & { next_action_at: string | null },
  now: Date,
  locale: Locale,
): { short: string; long: string; late: boolean } | null {
  const day = row.next_action_at?.slice(0, 10);
  if (!day || notNowInForce(row, now)) return null;
  const days = -daysSince(day, now);
  const tag = LOCALE_TAG[locale];
  const dm = localeDayMonthNear(day, localDayISO(now), tag);
  // Said in full for a reader: «martes 8 dic», not «martes mar 8 dic» (review m1).
  const long = `${localeWeekdayLong(day, tag)} ${formatDay(day, { locale: tag, today: localDayISO(now), weekday: false })}`;
  // Due or late (Neon M1): its own day stays on the right, not the last message's.
  if (days <= 0) {
    const when = days === 0 ? t('chat.today', locale) : days === -1 ? t('chat.yesterday', locale) : dm;
    return { short: when, long: t('chat.next_step_late', locale, { day: long }), late: true };
  }
  // Ahead, with an arrow: «→ mar» never reads like the day of a past message.
  const when = days === 1 ? t('chat.tomorrow', locale) : days < 7 ? localeWeekdayShort(day, tag) : dm;
  return { short: t('chat.next_short', locale, { day: when }), long: t('chat.next_step_long', locale, { day: long }), late: false };
}

/** Una palabra de la línea de contexto; `ink` la pone en tinta (lo que nos toca). */
export interface ChatContext {
  text: string;
  ink?: boolean;
}

/**
 * El turno en palabras (ADR-177 § 5): «Nos toca responder», «Volver a
 * escribir», «Esperando su respuesta». En tinta lo que nos toca.
 */
export function chatTurn(
  row: TurnRow & { next_action_at: string | null },
  now: Date,
  locale: Locale,
): (ChatContext & { reason: RowTurn['reason'] }) | null {
  const turn = rowTurn(row, now, locale);
  return turn ? { text: turn.word, ink: turn.tone === 'ours' || turn.tone === 'late', reason: turn.reason } : null;
}

/** Una conversación leída por PostgREST (`/api/conversations`, la ficha de la organización). */
export interface ChatItem {
  not_now_at: string | null;
  not_now_until: string | null;
  last_contacted_at: string | null;
  first_contacted_at: string | null;
  contacted_undated: boolean | null;
  reply_settled_at: string | null;
  next_action_at: string | null;
  next_action_note: string | null;
  relation?: Relation | null;
  /** El último correo, mensaje o llamada con dirección, no automático (`TURN_EMBEDS`). */
  last_turn?: TurnEvent[] | null;
  last_in?: { occurred_at: string }[] | null;
  organization?: { name: string; kind: string | null; city: string | null } | null;
  /** Su contacto principal. */
  person?: { full_name: string; city?: string | null } | null;
  /** Con quién, por la regla de la lente (`conversation_feed`). */
  place?: ConversationItem['place'];
  /** Sus bolos, si la lectura los trae: un trato hecho no da turno. */
  bolos?: TurnBolo[] | null;
}

export interface ChatLine extends ChatWho {
  lead: string | null;
  last: string | null;
  /** Null: no hay turno (ni respuesta, ni seguimiento, ni esperando la suya). */
  turn: ReturnType<typeof chatTurn>;
}

const sameName = (a: string | null | undefined, b: string | null | undefined) =>
  Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

/**
 * La fila de chat de una conversación leída fuera del feed. Con quién sale de
 * `place` cuando la lectura es la de la lente (`conversation_feed`, su regla
 * de «por libre»); sin él, de su organización (su ciudad, si no la de su
 * contacto) y «por libre» si su tipo lo dice o si su contacto se llama como
 * ella (lo que esa lectura sabe: no cuenta las demás personas de la casa).
 */
export function chatLine(item: ChatItem, now: Date, locale: Locale): ChatLine {
  const org = item.organization ?? null;
  const person = item.person?.full_name ?? null;
  const place = item.place ?? {
    kind: org?.kind ?? null,
    solo: org?.kind === 'solo' || sameName(org?.name, person),
    city: org?.city || item.person?.city || null,
  };
  const turn = chatTurn(
    {
      not_now_at: item.not_now_at ?? null,
      not_now_until: item.not_now_until ?? null,
      last: item.last_turn?.[0] ?? null,
      last_in: item.last_in?.[0] ?? null,
      last_contacted_at: item.last_contacted_at ?? null,
      first_contacted_at: item.first_contacted_at ?? null,
      contacted_undated: item.contacted_undated ?? false,
      reply_settled_at: item.reply_settled_at ?? null,
      next_action_at: item.next_action_at ?? null,
      bolos: item.bolos ?? undefined,
    },
    now,
    locale,
  );
  const { lead, last } = chatLast(
    {
      person: person && !sameName(person, org?.name) ? person : null,
      last: item.last_turn?.[0] ?? null,
      relation: item.relation,
      due: turn?.reason === 'follow_up' ? 'follow_up' : null,
      next_action_note: item.next_action_note,
    },
    locale,
  );
  return { ...chatWho(place, locale), lead, last, turn };
}

