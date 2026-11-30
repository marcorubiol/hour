/**
 * Lo que dice la cabeza del día (ADR-202 § 4, ADR-207, ADR-234, ADR-256): el
 * titular y su hora, la línea de debajo y cuánto falta. Una sola fuente para
 * la tarjeta de Hoy (la ficha plegada) y la ficha del día en la hoja (la
 * abierta), así las dos dicen el mismo título por construcción (ADR-307).
 *
 * Vivía dentro de `DeskDay`; aquí se escribe en palabras y no dibuja nada.
 */
import { dualTime, hourMark } from '$lib/datetime';
import { LOCALE_TAG, t, tradeFor, type Locale, type Voice } from '$lib/i18n';
import { holdDeadlineLabel } from '$lib/performance';
import { statusWord } from '$lib/planner';
import { momentWordKey, perfWorkspaceId, type DateEvent, type PerformanceEvent, type ProjectLite, type SlipContext, type SlipKind } from '$lib/month-events';
import { legRoute } from '$lib/travel-stage';
import { countdownParts, minutesTo } from '$lib/ahora';
import { manyDay, piecePerformance, showsDay, yourStop } from '$lib/hoy';
import { pulseSlip } from '$lib/pulse-feeds.svelte';
import type { AgendaPoint, DayAgenda } from '$lib/day-agenda';

export interface DayWordsCtx {
  locale: Locale;
  viewerTz: string;
  slipCtx: SlipContext;
  /** The agenda's day (or today, without one). */
  day: string;
}

/** The words of a day's points, shared by the card's head and its rows. */
export function dayWords(ctx: DayWordsCtx) {
  const { locale, viewerTz, slipCtx, day } = ctx;
  const kindLabel = (kind: SlipKind, voice?: Voice) => t(`planner.kind_${kind}`, locale, undefined, voice);
  const cap = (s: string) => (s ? s[0].toLocaleUpperCase() + s.slice(1) : s);
  /** «7h30», never «07h30»: one register in the whole piece (S4, review M7). */
  const hour = (iso: string, tz: string | null) => hourMark(dualTime(iso, tz, viewerTz).primary).replace(/^0(\d)/, '$1');
  const nbsp = (s: string) => s.replace(/ /g, ' ');
  /** «1 h 20 min», one figure that never breaks. */
  function duration(minutes: number): string {
    const { h, m } = countdownParts(minutes);
    return nbsp(h === 0 ? t('desk.dur_min', locale, { m }) : m === 0 ? t('desk.dur_h', locale, { h }) : t('desk.dur_hm', locale, { h, m }));
  }
  function inWords(minutes: number): string {
    const { h, m } = countdownParts(minutes);
    return nbsp(h === 0 ? t('ahora.in_min', locale, { m }) : m === 0 ? t('ahora.in_h', locale, { h }) : t('ahora.in_hm', locale, { h, m }));
  }
  /** What a point IS, in the house words: the moment, the mode, the kind. */
  function word(p: AgendaPoint): string {
    const w = p.what;
    if (w.of === 'stage') return t(`planner.mode_${w.mode}`, locale);
    if (w.of === 'date') return w.label || kindLabel((['show', 'rehearsal', 'residency', 'travel_day', 'press', 'day_off'].includes(w.kind) ? w.kind : 'other') as SlipKind);
    if (w.label) return w.label;
    return w.key ? t(momentWordKey(w.key), locale, undefined, tradeFor(perfWorkspaceId(p.ref.row))) : '';
  }
  /** Where a point is, small: the venue and city, a stage's route, a date's place.
   *  `city: false` leaves the city out (the day's rows in one city, `rowsSayCity`). */
  function placeParts(p: AgendaPoint, city = true): string[] {
    const w = p.what;
    const some = (xs: (string | null | undefined)[]) => xs.filter((x): x is string => Boolean(x));
    if (w.of === 'stage') {
      // The places, not the cities (S3, `TripLeg`): «Poblenou → Sants».
      return some([legRoute(w.stage), w.stage.arrive_at ? t((w.stage as { arrive_estimated?: boolean }).arrive_estimated ? 'departure.arrives_about' : 'ahora.arrives', locale, { time: hour(w.stage.arrive_at, w.stage.arrive_tz ?? p.tz) }) : null]);
    }
    const sl = pulseSlip(p.ref, day, slipCtx);
    const title = p.ref.of === 'date' ? (p.ref.row as DateEvent).title : null;
    // A trip is named by its ends and its title goes after (ADR-257).
    // A date with no title, place nor end is named by its kind («viaje»):
    // after its word that is the word again («Viaje · viaje»), so it goes.
    const same = (a: string | null | undefined, b: string) => Boolean(a) && a!.toLocaleLowerCase() === b.toLocaleLowerCase();
    // A rehearsal named by its title still says where it is («Pasada técnica
    // · Nau Ivanow»), as a show says its venue.
    const venue = p.ref.of === 'date' ? (p.ref.row as DateEvent).venue_name : null;
    return some([
      same(sl.name, word(p)) ? null : sl.name,
      title && !same(title, word(p)) && title !== sl.name ? title : null,
      venue && venue !== sl.name && venue !== title ? venue : null,
      city && sl.city && sl.city !== sl.name ? sl.city : null,
    ]);
  }
  const place = (p: AgendaPoint, city = true) => placeParts(p, city).join(' · ');
  /* A hold says what it is in the house word («1.ª opción · vence lun»). */
  function holdLabel(p: AgendaPoint, today: string): string | null {
    const sl = pulseSlip(p.ref, day, slipCtx);
    if (sl.cert !== 'hold' || !sl.hold) return null;
    const rank = statusWord(sl.hold.rank ? `hold_${sl.hold.rank}` : 'hold', locale);
    return sl.hold.expires ? `${rank} · ${holdDeadlineLabel(sl.hold.expires, today, locale, LOCALE_TAG[locale], true)}` : rank;
  }
  return { kindLabel, cap, hour, duration, inWords, word, placeParts, place, holdLabel };
}

export interface DayHead {
  /** The overline: «Lo siguiente», «Ahora», «Estás a las», «Libre hasta las 17h». */
  eye: string;
  /** Whose: the monogram on the overline. */
  eyeProject: ProjectLite | null | undefined;
  /** The headline, the same on the card and in the ficha. */
  what: string;
  /** Its hour, at its size (or until when, doing something). */
  at: string;
  /** What and where, under it. */
  sub: string;
  /** The countdown, or what is left. */
  rest: string;
  /** An option leans (design-system rule 18). */
  leans: boolean;
  /** «Tu hora»: the list names you (ADR-234). */
  yours: boolean;
}

/**
 * The head of a day: whose on the left and its hour on the right; doing
 * something, until when; with two or more shows, the day and not one of
 * them (ADR-207); your first stop when the list names you (ADR-234).
 */
export function dayHead(agenda: DayAgenda, o: DayWordsCtx & { now: Date; me: string | null; today: string }): DayHead {
  const w = dayWords(o);
  const { locale, now, me, today } = o;
  const focus = agenda.focus !== null ? agenda.points[agenda.focus] : null;
  if (!focus) return { eye: '', eyeProject: null, what: '', at: '', sub: '', rest: '', leans: false, yours: false };
  // A trip still without its hour holds the card to ask it (ADR-297), but it
  // has not begun: it is «lo siguiente» until it leaves, never «ahora».
  const doing = agenda.headline === 'doing' && !focus.pending;
  const shows = showsDay(agenda);
  const many = manyDay(agenda, now);

  const lead = (() => {
    const word = w.cap(w.word(focus)) + (focus.ref.tentative ? '?' : '');
    const parts = w.placeParts(focus);
    const name = focus.ref.row.project?.name;
    if (name) return { what: name, sub: [word, ...parts] };
    const sl = focus.ref.of === 'performance' ? pulseSlip(focus.ref, agenda.day, o.slipCtx) : null;
    const by = sl ? sl.name || sl.city || '' : '';
    return by ? { what: by, sub: [word, ...parts.filter((x) => x !== by)] } : { what: word, sub: parts };
  })();
  const at = doing && agenda.until ? `→ ${w.hour(agenda.until, focus.tz)}` : focus.at ? w.hour(focus.at, focus.tz) : t(focus.pending ? 'departure.no_hour' : 'planner.all_day', locale);
  const where = [...lead.sub, w.holdLabel(focus, today)].filter(Boolean).join(' · ');
  const left = doing
    ? agenda.until
      ? t('desk.piece_left', locale, { dur: w.duration(minutesTo(agenda.until, now)) })
      : ''
    : focus.at
      ? w.inWords(minutesTo(focus.at, now))
      : '';

  /* SEVERAL SHOWS (ADR-207): the headline is the day, not one of them. */
  const voices = new Set((shows?.shows ?? []).map((p) => tradeFor(perfWorkspaceId(p.ref.row))));
  const showsVoice: Voice = voices.size === 1 ? [...voices][0]! : 'mixed';
  const showsCount = (s: NonNullable<typeof shows>) => t('desk.shows_n', locale, { n: s.shows.length }, showsVoice);
  const showsWhat = shows ? (shows.oneProject && !many ? shows.shows[0]!.ref.row.project!.name : showsCount(shows)) : '';
  const showsAt = shows ? shows.hours.map((p) => w.hour(p.at!, p.tz)).join(shows.shows.length > 2 ? ' … ' : ' · ') || t('planner.all_day', locale) : '';
  const showsWhere = (() => {
    if (!shows) return '';
    const cities = new Set(shows.shows.map((p) => pulseSlip(p.ref, agenda.day, o.slipCtx).city).filter(Boolean));
    if (many) {
      return [many.on > 0 ? t('desk.shows_on_n', locale, { n: many.on }) : null, cities.size > 1 ? t('desk.cities_n', locale, { n: cities.size }) : [...cities][0]]
        .filter(Boolean)
        .join(' · ');
    }
    return [shows.oneProject ? showsCount(shows) : null, ...cities].filter(Boolean).join(' · ');
  })();
  const showsLeft = (() => {
    if (!shows) return '';
    if (shows.on) return agenda.until ? t('desk.shows_on_until', locale, { time: w.hour(agenda.until, shows.on.tz) }) : t('desk.shows_on', locale);
    const m = shows.ahead?.at ? minutesTo(shows.ahead.at, now) : 0;
    return m > 0 ? t(shows.begun ? 'desk.shows_next' : 'desk.shows_first', locale, { dur: w.duration(m) }, showsVoice) : '';
  })();
  /* BETWEEN TWO THINGS OF TODAY, you are free until the next (ADR-256). */
  const free = agenda.current === null && agenda.next !== null && agenda.past.some(Boolean) ? agenda.points[agenda.next] : null;
  const eye = shows
    ? shows.on
      ? t('ahora.title', locale)
      : w.cap(t('desk.next_today', locale))
    : free?.at
      ? t('desk.free_until', locale, { time: w.hour(free.at, free.tz) })
      : t(doing ? 'ahora.title' : 'desk.band_next', locale);
  // A day off is the company's (P8, `dateSlip`): no show's monogram on it.
  const companys = focus.ref.of === 'date' && (focus.ref.row as DateEvent).kind === 'day_off';
  const eyeProject = shows ? (shows.oneProject ? shows.shows[0]!.ref.row.project : null) : companys ? null : focus.ref.row.project;

  /* «TU HORA» (ADR-234): the list of who goes names you. */
  const actionPoint = piecePerformance(agenda);
  const actionPerf = actionPoint ? (actionPoint.ref.row as PerformanceEvent) : null;
  const stop = !shows && actionPerf && actionPoint ? yourStop(actionPerf, me) : null;
  const onPerf = Boolean(actionPerf && focus.ref.of === 'performance' && focus.ref.row.id === actionPerf.id);
  const yours = stop && onPerf && !doing && Date.parse(stop.at) > now.getTime() ? stop : null;
  const yoursWord = (() => {
    if (!yours || !actionPerf) return '';
    if (yours.key === 'start' && !yours.label) return '';
    const word = w.cap(yours.label || (yours.key ? t(momentWordKey(yours.key), locale, undefined, tradeFor(perfWorkspaceId(actionPerf))) : ''));
    return word && focus.ref.tentative ? `${word}?` : word;
  })();

  return {
    eye: yours ? t('desk.you_at_eye', locale) : eye,
    eyeProject: yours ? actionPerf?.project : eyeProject,
    what: yours ? yoursWord || lead.what : shows ? showsWhat : lead.what,
    at: yours && actionPoint ? w.hour(yours.at, actionPoint.tz) : shows ? showsAt : at,
    sub: yours && yoursWord && actionPoint ? [w.place(actionPoint), w.holdLabel(actionPoint, today)].filter(Boolean).join(' · ') : shows ? showsWhere : where,
    rest: yours ? w.inWords(minutesTo(yours.at, now)) : shows ? showsLeft : left,
    leans: !shows && Boolean(focus.ref.tentative),
    yours: Boolean(yours),
  };
}
