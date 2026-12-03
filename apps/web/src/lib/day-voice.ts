/**
 * OÍR EL DÍA (tarea 215): the day in three sentences said aloud, with the
 * voice of a stage manager, not of an assistant. «Ahora, carga en Sala Apolo,
 * hasta las 17. Función a las 21. Pendiente: hoja de ruta sin compartir.»
 *
 *   1. What is on now, or what comes next, with its hour.
 *   2. The hour that matters: the performance's own, else what follows.
 *   3. One thing open or waiting: the trip without its hour, the option past
 *      its deadline, the first of what is still open of today's performance.
 *
 * Built on what the piece already knows (`dayWords`, the agenda, the night
 * turn, the hollow count): it never says what the piece does not. They are
 * not drawn (they would repeat the piece): they are heard, for whoever is
 * driving or has their hands full. Calm and the night keep quiet about what
 * is open (`quiet`), as the piece does; at night, with the show done, it says
 * tomorrow. Deterministic, without AI nor network.
 *
 * The hours are written for a voice, not for the eye: «a las 11:12», «à 11 h
 * 12», «at 11:12 am», never «11h12», which a voice spells out.
 */
import { dualTime, wallClockToInstant } from '$lib/datetime';
import { addDaysIso } from '$lib/planner';
import { t, tradeFor, type Locale } from '$lib/i18n';
import { perfWorkspaceId, type DateEvent, type PerformanceEvent } from '$lib/month-events';
import { minutesTo } from '$lib/ahora';
import { piecePerformance, showsDay, yourStop, type BeforeItem, type HollowCount, type NightTurn } from '$lib/hoy';
import { dayWords, pointWhat, type DayWordsCtx } from '$lib/day-head';
import { pulseSlip } from '$lib/pulse-feeds.svelte';
import { datePhrase, phraseText } from '$lib/phrase';
import type { PulseNext } from '$lib/pulse';
import type { AgendaPoint, DayAgenda } from '$lib/day-agenda';

/** «hoja de ruta sin compartir», a hand thing by its name: what «Antes» and «Pendiente» list. */
export function beforeWord(b: BeforeItem, locale: Locale): string {
  if (b.what === 'hand') return b.name ?? '';
  if (b.what === 'unanswered') return t('pieza.before_unanswered', locale, { n: b.n });
  if (b.what === 'roadsheet' && b.n > 1) return t('pieza.before_roadsheet_n', locale, { n: b.n });
  return t(`pieza.before_${b.what}`, locale);
}

/** A wall time for a voice: «9», «11:12» (es, ca); «9 h», «11 h 12» (fr); «9 am», «11:12 am» (en). */
export function spokenClock(hhmm: string, locale: Locale): { time: string; one: boolean } {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  const mm = String(m).padStart(2, '0');
  if (locale === 'en') {
    const h12 = h % 12 || 12;
    return { time: `${h12}${m ? `:${mm}` : ''} ${h < 12 ? 'am' : 'pm'}`, one: false };
  }
  if (locale === 'fr') return { time: m ? `${h} h ${mm}` : `${h} h`, one: false };
  return { time: m ? `${h}:${mm}` : String(h), one: h === 1 };
}

export interface DayVoiceInput extends DayWordsCtx {
  now: Date;
  today: string;
  me: string | null;
  /** Today in order (`dayAgenda`); null with nothing left of today. */
  agenda: DayAgenda | null;
  /** The show done at night (`nightTurn`), its day and the next: tomorrow is said. */
  night?: { turn: NightTurn; done: string; next: string; checkout?: string | null } | null;
  /** The hollow piece: today had something, the next thing and how far it is. */
  todayHad?: boolean;
  next?: PulseNext | null;
  count?: HollowCount | null;
  /** What the hollow piece counts to («Girona»), its own words (`countPlace`). */
  countPlace?: string;
  /** The hotel left today (`stay.leaving`): its check-out, a wall time `HH:MM`, in the zone of the day. */
  checkout?: string | null;
  /** An option of today past its deadline (`holdPast`). */
  holdPast?: boolean;
  /** What is still open of today's performance (`beforeOf`), most urgent first. */
  open?: readonly BeforeItem[];
  /** Calm or the night (`workQuiet`): nothing open is said. */
  quiet: boolean;
}

/** The day said in up to three sentences (fewer when there is less to say). */
export function dayVoice(i: DayVoiceInput): string[] {
  const { locale, now, viewerTz } = i;
  const w = dayWords(i);
  const nowMs = now.getTime();
  const clock = (iso: string, tz: string | null) => spokenClock(dualTime(iso, tz, viewerTz).primary, locale);
  const form = (key: 'at' | 'until' | 'the', c: { time: string; one: boolean }) => t(`oir.${key}${c.one ? '_1' : ''}`, locale, { time: c.time });
  const at = (iso: string, tz: string | null) => form('at', clock(iso, tz));
  const end = (s: string) => w.cap(s.trim()).replace(/[.:;,]?$/, '.');
  const said = (p: AgendaPoint, place = true) => pointWhat(p, w, locale, place);
  /** «Carga en Sala Apolo a las 9.» */
  const call = (p: AgendaPoint, place = true) => w.cap(t('oir.next', locale, { what: said(p, place), at: at(p.at!, p.tz) }));

  /** «Mañana, Girona, a las 20.»: the next thing, tomorrow, at your hour when the list names you. */
  function tomorrowLine(next: PulseNext): string {
    const place = (i.countPlace ?? '').replace(/\?$/, '');
    const stop = next.ref.of === 'performance' ? yourStop(next.ref.row as PerformanceEvent, i.me) : null;
    const hourAt = stop?.at ?? next.at;
    return hourAt ? t('oir.count_tomorrow_at', locale, { place, at: at(hourAt, next.ref.tz) }) : t('oir.count_tomorrow', locale, { place });
  }

  /* AT NIGHT, THE SHOW DONE: what is done, tomorrow's first stop and what follows. */
  if (i.night) {
    const { turn } = i.night;
    const nw = dayWords({ ...i, day: i.night.next });
    const voice = tradeFor(perfWorkspaceId(turn.shows[0]!.ref.row));
    const done = turn.shows.length > 1 ? t('pieza.night_done_n', locale, { n: turn.shows.length }, voice) : t('pieza.night_done', locale, undefined, voice);
    const first = turn.first;
    const lines = [end(done), t('oir.tomorrow', locale, { at: at(first.at!, first.tz), what: pointWhat(first, nw, locale) })];
    const later: { at: number; text: string }[] = turn.then.map((p) => ({ at: p.from, text: w.cap(t('oir.next', locale, { what: pointWhat(p, nw, locale), at: at(p.at!, p.tz) })) }));
    if (i.night.checkout) {
      const zone = turn.shows.at(-1)!.tz ?? viewerTz;
      const out = wallClockToInstant(`${i.night.next}T${i.night.checkout.slice(0, 5)}`, zone);
      if (out) later.push({ at: Date.parse(out), text: t('oir.checkout', locale, { at: form('at', spokenClock(i.night.checkout, locale)) }) });
    }
    const then = later.sort((a, b) => a.at - b.at)[0];
    return then ? [...lines, then.text] : lines;
  }

  const agenda = i.agenda;
  const focus = agenda && agenda.focus !== null ? agenda.points[agenda.focus] : null;

  /* NOTHING LEFT OF TODAY: the hollow piece's count, and what is open before it. */
  if (!agenda || !focus) {
    const first = t(i.todayHad ? 'oir.none_more' : 'oir.none', locale);
    if (!i.next || !i.count) return [first];
    const second = i.count.days > 1 ? t('oir.count_days', locale, { n: i.count.days, place: (i.countPlace ?? '').replace(/\?$/, '') }) : tomorrowLine(i.next);
    const b = !i.quiet ? i.count.before[0] : undefined;
    const third = b ? end(t('pieza.before', locale, { list: beforeWord(b, locale) })) : null;
    return [first, second, ...(third ? [third] : [])];
  }

  const lines: string[] = [];
  /** The point the first sentence speaks of (the second never repeats it). */
  let spoken: AgendaPoint | null = focus;
  const shows = showsDay(agenda);
  const actionPoint = piecePerformance(agenda);
  const ownPoint = actionPoint ? (agenda.points.find((p) => p.own && p.ref.id === actionPoint.ref.id) ?? actionPoint) : null;

  /* 1 · NOW, OR WHAT COMES. */
  const checkoutAt = i.checkout ? wallClockToInstant(`${agenda.day}T${i.checkout.slice(0, 5)}`, focus.tz ?? viewerTz) : null;
  const checkoutMs = checkoutAt ? Date.parse(checkoutAt) : NaN;
  const doing = agenda.headline === 'doing' && !focus.pending;
  if (shows && !shows.on) {
    // Several shows, none on (ADR-207): the day, then the first or the next.
    const voices = new Set(shows.shows.map((p) => tradeFor(perfWorkspaceId(p.ref.row))));
    const voice = voices.size === 1 ? [...voices][0]! : 'mixed';
    const cities = [...new Set(shows.shows.map((p) => pulseSlip(p.ref, agenda.day, i.slipCtx).city).filter(Boolean))];
    const count = t('desk.shows_n', locale, { n: shows.shows.length }, voice);
    lines.push(t('oir.today', locale, { what: cities.length === 1 ? `${count} ${t('phrase.at', locale)} ${cities[0]}` : count }));
    if (shows.ahead?.at) lines.push(t(shows.begun ? 'oir.shows_next' : 'oir.shows_first', locale, { at: at(shows.ahead.at, shows.ahead.tz) }, voice === 'mixed' ? undefined : voice));
    spoken = shows.ahead;
  } else if (focus.pending) {
    // A trip still without its hour (ADR-297): what it is; the third sentence asks.
    const phrase = phraseText(datePhrase(focus.ref.row as DateEvent, (k) => t(k, locale)));
    lines.push(t('oir.today', locale, { what: phrase.charAt(0).toLocaleLowerCase() + phrase.slice(1) }));
    spoken = null;
  } else if (Number.isFinite(checkoutMs) && checkoutMs > nowMs && (!focus.at || checkoutMs <= focus.from)) {
    // Leaving the hotel comes first: «Salís del hotel a las 9.»
    lines.push(t('oir.checkout', locale, { at: form('at', spokenClock(i.checkout!, locale)) }));
    spoken = null;
  } else if (doing && !focus.at) {
    lines.push(t('oir.today', locale, { what: said(focus) }));
  } else if (doing) {
    const what = said(focus);
    lines.push(agenda.until ? t('oir.now_until', locale, { what, until: form('until', clock(agenda.until, focus.tz)) }) : t('oir.now', locale, { what }));
  } else {
    // «Tu hora» (ADR-234): the list names you, your first stop ahead.
    const perf = actionPoint ? (actionPoint.ref.row as PerformanceEvent) : null;
    const stop = perf && focus.ref.of === 'performance' && focus.ref.id === perf.id ? yourStop(perf, i.me) : null;
    const yours = stop && Date.parse(stop.at) > nowMs ? agenda.points.find((p) => p.ref.id === perf!.id && p.at === stop.at) ?? null : null;
    if (yours) {
      lines.push(t('oir.yours', locale, { the: form('the', clock(yours.at!, yours.tz)), what: said(yours) }));
      spoken = yours;
    } else if (agenda.headline === 'countdown' && focus.at) {
      const m = Math.max(1, minutesTo(focus.at, now));
      lines.push(t(m === 1 ? 'oir.soon_1' : 'oir.soon', locale, { m, what: said(focus) }));
    } else if (focus.at) {
      lines.push(call(focus));
    }
  }

  /* 2 · THE HOUR THAT MATTERS: the performance's own, else what follows. */
  if (lines.length < 2) {
    const place = (p: AgendaPoint) => w.placeParts(p, false)[0];
    const samePlace = (p: AgendaPoint) => Boolean(spoken && place(p) && place(spoken) === place(p));
    const ahead = (p: AgendaPoint | null | undefined): p is AgendaPoint => Boolean(p && p.at && !p.pending && p.from > nowMs && p !== spoken);
    const from = spoken ? agenda.points.indexOf(spoken) : -1;
    const after = agenda.points.find((p, k) => k > from && ahead(p) && (!spoken || p.from >= spoken.from));
    const matter = ahead(ownPoint) ? ownPoint : after;
    if (matter) lines.push(call(matter, !samePlace(matter)));
    // Nothing else today: tomorrow, as the piece says it under the day (H5).
    else if (i.next && i.countPlace && i.next.day === addDaysIso(i.today, 1)) lines.push(tomorrowLine(i.next));
  }

  /* 3 · ONE THING OPEN OR WAITING (never in calm nor at night). */
  if (!i.quiet) {
    const b = i.open?.[0];
    if (focus.pending) lines.push(t('oir.no_hour', locale));
    else if (i.holdPast) lines.push(t('oir.hold_past', locale));
    else if (b) lines.push(t('oir.pending', locale, { what: beforeWord(b, locale) }));
  }
  return lines.filter(Boolean).slice(0, 3);
}

/** The words the voice reads: one string, its sentences in order. */
export const voiceText = (lines: readonly string[]) => lines.join(' ');

/** What the hollow piece counts to: a place, a trip's destination, else its kind; «?» on an option. */
export function countPlace(next: PulseNext, day: string, slipCtx: DayWordsCtx['slipCtx'], kindWord: (kind: string) => string): { text: string; held: boolean } {
  const sl = pulseSlip(next.ref, day, slipCtx);
  // An option leans (rule 18): its place and its «?».
  const held = sl.cert === 'hold' || sl.cert === 'proposed';
  // A trip is named by its ends («Barcelona → Lisboa», ADR-257): counting
  // to it, its destination.
  const trip = next.ref.of === 'date' && (next.ref.row as DateEvent).kind === 'travel_day' ? (next.ref.row as DateEvent) : null;
  const to = trip ? trip.destination_city || (trip.stages ?? []).at(-1)?.to_city || trip.city : null;
  return { text: `${to || (sl.lead ? sl.name : sl.city || sl.name) || kindWord(sl.kind)}${held ? '?' : ''}`, held };
}
