/**
 * Lo que dice la cabeza del día (ADR-202 § 4, ADR-207, ADR-234, ADR-256,
 * ADR-310): la frase y la hora del evento, la línea de debajo y cuánto falta. Una sola fuente para
 * la tarjeta de Hoy (la ficha plegada) y la ficha del día en la hoja (la
 * abierta), así las dos dicen el mismo título por construcción (ADR-307).
 *
 * Vivía dentro de `DeskDay`; aquí se escribe en palabras y no dibuja nada.
 */
import { dualTime, hourMark, wallClockToInstant } from '$lib/datetime';
import { LOCALE_TAG, t, tradeFor, type Locale, type Voice } from '$lib/i18n';
import { holdDeadlineLabel } from '$lib/performance';
import { statusWord } from '$lib/planner';
import { momentWordKey, perfWorkspaceId, type DateEvent, type PerformanceEvent, type ProjectLite, type SlipContext, type SlipKind } from '$lib/month-events';
import { legRoute } from '$lib/travel-stage';
import { countdownParts, minutesTo } from '$lib/ahora';
import { manyDay, nextWhen, NIGHT_THEN, piecePerformance, showsDay, yourStop, type NightTurn, type ZoneShift } from '$lib/hoy';
import { datePhrase, phraseText, showPhrase, type Phrase } from '$lib/phrase';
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
  /** The hour on the viewer's clock when the place's is another; '' when they agree. */
  const homeHour = (iso: string, tz: string | null) => {
    const d = dualTime(iso, tz, viewerTz).secondary;
    return d ? hourMark(d).replace(/^0(\d)/, '$1') : '';
  };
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
    const kind = w.key ? t(momentWordKey(w.key), locale, undefined, tradeFor(perfWorkspaceId(p.ref.row))) : '';
    if (w.label) {
      if ((w.key === 'lunch' || w.key === 'dinner') && kind && !w.label.toLocaleLowerCase().includes(kind.toLocaleLowerCase())) {
        return `${kind} · ${w.label}`;
      }
      return w.label;
    }
    return kind;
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
  return { kindLabel, cap, hour, homeHour, duration, inWords, word, placeParts, place, holdLabel };
}

export interface DayHead {
  /** The line above, from now: «Ahora», «En 1 h 20 min», «Cena en 55 min», «Hoy», «Libre hasta las 17h», «Tu hora». */
  eye: string;
  /** «Ahora»: said with a step of weight too, never by colour alone. */
  eyeNow: boolean;
  /** Whose: the monogram on that line (the phrase does not say it, ADR-310). */
  eyeProject: ProjectLite | null | undefined;
  /** THE PHRASE (ADR-310): «Viaje a Palma», «Función en Théâtre Garonne». */
  phrase: Phrase;
  /** The phrase in one line, the same on the card and in the ficha. */
  what: string;
  /** The event's hour, at the phrase's size (amended rule 6); '' without one. */
  at: string;
  /** The same hour on the clock of the one who looks, when the place's is another (Marco, 03-12); '' when equal. */
  atHome?: string;
  /** Multiple show hours (ADR-207 + Marco/Opus 30-11): each hour with its past state,
      so the separator `·` and finished shows render in faint ink. */
  atParts?: { text: string; past: boolean }[];
  /** A trip still without its hour: the hour's place is a gap to fill (`HourGap`). */
  gap: boolean;
  /** What else and where, under it (what the phrase does not say). */
  sub: string;
  /** On the line's right: how long until the event, or what is left. */
  rest: string;
  /** An option leans (design-system rule 18). */
  leans: boolean;
  /** «Tu hora»: the list names you (ADR-234). */
  yours: boolean;
}

/**
 * The head of a day (ADR-310, amends ADR-207 and the rules 6 and 19): the
 * phrase of what it is and where, and the event's hour at its size; the
 * project goes in the monogram. Doing something, the big hour is still the
 * event's, and «hasta 19h» goes in the stop you are in. With two or more
 * shows the day and not one of them (ADR-207); your first stop when the list
 * names you (ADR-234).
 */
export function dayHead(agenda: DayAgenda, o: DayWordsCtx & { now: Date; me: string | null; today: string }): DayHead {
  const w = dayWords(o);
  const { locale, now, me, today } = o;
  const focus = agenda.focus !== null ? agenda.points[agenda.focus] : null;
  const none: DayHead = { eye: '', eyeNow: false, eyeProject: null, phrase: { kind: '', place: null }, what: '', at: '', gap: false, sub: '', rest: '', leans: false, yours: false };
  if (!focus) return none;
  // A trip still without its hour holds the card to ask it (ADR-297), but it
  // has not begun: it is «lo siguiente» until it leaves, never «ahora».
  const doing = agenda.headline === 'doing' && !focus.pending;
  const shows = showsDay(agenda);
  const many = manyDay(agenda, now);
  const row = focus.ref.row;
  const voice = tradeFor(perfWorkspaceId(row));
  const say = (k: string) => t(k, locale, undefined, voice);
  const same = (a: string | null | undefined, b: string | null | undefined) => Boolean(a && b) && a!.toLocaleLowerCase() === b!.toLocaleLowerCase();

  /* THE THING the focus belongs to, and its own hour: a show's start, a
     trip's first departure, a date's start. The focus may be one of its
     moments (the load-in) or one of its legs. */
  const ofThing = (p: AgendaPoint) => p.ref.of === focus.ref.of && p.ref.row.id === row.id;
  const thingPoints = agenda.points.filter(ofThing);
  const eventPoint =
    focus.ref.of === 'performance'
      ? (thingPoints.find((p) => p.own && !agenda.past[agenda.points.indexOf(p)]) ?? thingPoints.findLast((p) => p.own) ?? focus)
      : focus.ref.of === 'date' && (row as DateEvent).kind === 'travel_day'
        ? (thingPoints.find((p) => p.at) ?? focus)
        : focus;
  const eventAt = focus.pending ? null : eventPoint.at;
  const phrase: Phrase = focus.ref.of === 'performance' ? showPhrase(row as PerformanceEvent, say) : datePhrase(row as DateEvent, say);

  /* WHAT ELSE AND WHERE, under the phrase: never what it already says. */
  const sub = (() => {
    const date = focus.ref.of === 'date' ? (row as DateEvent) : null;
    if (date?.kind === 'travel_day') {
      // A trip: how it goes and when it gets there («Furgoneta, ferry y
      // furgoneta · llega 7h40»); one leg, its route.
      const legs = thingPoints.filter((p) => p.what.of === 'stage');
      const stages = legs.length ? legs.map((p) => (p.what.of === 'stage' ? p.what.stage : null)!).filter(Boolean) : (date.stages ?? []);
      const modes = stages.map((s) => w.cap(t(`planner.mode_${s.mode}`, locale)));
      const way = modes.length ? new Intl.ListFormat(LOCALE_TAG[locale], { type: 'conjunction' }).format(modes.map((m, i) => (i ? m.toLocaleLowerCase() : m))) : '';
      if (stages.length === 1) {
        const leg = legs[0] ?? null;
        const parts = leg ? w.placeParts(leg) : [legRoute(stages[0]!)].filter(Boolean);
        return [way, ...parts.filter((x) => !same(x, phrase.place))].filter(Boolean).join(' · ');
      }
      const last = stages.at(-1);
      const arrive = last?.arrive_at ? t('ahora.arrives', locale, { time: w.hour(last.arrive_at, last.arrive_tz ?? focus.tz) }) : null;
      return [way, arrive, w.holdLabel(focus, today)].filter(Boolean).join(' · ');
    }
    const sl = pulseSlip(focus.ref, agenda.day, o.slipCtx);
    const title = date?.title && !same(date.title, phrase.place) && !phrase.kind.startsWith(date.title) ? date.title : null;
    const end = date && !date.all_day && date.ends_at && !doing ? t('pass.until', locale, { time: w.hour(date.ends_at, focus.tz) }) : null;
    const city = sl.city && !same(sl.city, phrase.place) ? sl.city : null;
    // The headline says the city (Marco + Opus, 30-11); the full venue name
    // sits directly underneath without cropping or repeating.
    const perf = focus.ref.of === 'performance' ? (row as PerformanceEvent) : null;
    const rawVenue = perf ? (perf.venue_name || perf.venue?.name || null) : (date?.venue_name ?? null);
    const venue = rawVenue && !same(rawVenue, phrase.place) && !same(rawVenue, title) ? rawVenue : null;
    const allDay = date && date.all_day && !focus.pending ? w.cap(t('planner.all_day', locale)) : null;
    return [allDay, end ? w.cap(end) : null, title, venue, city, w.holdLabel(focus, today)].filter(Boolean).join(' · ');
  })();

  /* WHEN, FROM NOW: left column (`eye`) carries only the label/state («Ahora»,
     «Cena», «Hoy», or blank when the headline already names the event); right
     column (`rest`) ALWAYS carries the countdown or time remaining, aligned
     directly above the big hour (Marco + Opus, 30-11). */
  const free = agenda.current === null && agenda.next !== null && agenda.past.some(Boolean) ? agenda.points[agenda.next] : null;
  const onThing = focus === eventPoint || focus.ref.of === 'date';
  const wholeDay = focus.ref.of === 'date' && (row as DateEvent).kind !== 'travel_day' && !focus.at;
  const upcomingTimed = !(doing && !wholeDay) && !free?.at && Boolean(focus.at) && !focus.pending;
  const eye = (() => {
    // A whole day (a day off) is today, not «ahora»: there is no hour to be in.
    if (doing && !wholeDay) return t('ahora.title', locale);
    // «Libre hasta 18h» is a time expression: it lives on the right column.
    if (free?.at) return '';
    if (upcomingTimed) return onThing ? '' : w.cap(w.word(focus));
    return agenda.day === today ? w.cap(t('desk.next_today', locale)) : w.cap(nextWhen(agenda.day, today, locale));
  })();
  const rest = (() => {
    if (free?.at) return t('desk.free_until', locale, { time: w.hour(free.at, free.tz) });
    if (upcomingTimed && focus.at) return w.inWords(minutesTo(focus.at, now));
    if (!upcomingTimed && eventAt && eventAt !== focus.at && Date.parse(eventAt) > now.getTime()) return w.inWords(minutesTo(eventAt, now));
    if (doing && agenda.until) return t('desk.piece_left', locale, { dur: w.duration(minutesTo(agenda.until, now)) });
    return '';
  })();
  // A day off is the company's (P8, `dateSlip`): no show's monogram on it.
  const companys = focus.ref.of === 'date' && (row as DateEvent).kind === 'day_off';

  /* SEVERAL SHOWS (ADR-207): the phrase is the day, not one of them. */
  if (shows) {
    const voices = new Set(shows.shows.map((p) => tradeFor(perfWorkspaceId(p.ref.row))));
    const showsVoice: Voice = voices.size === 1 ? [...voices][0]! : 'mixed';
    const count = t('desk.shows_n', locale, { n: shows.shows.length }, showsVoice);
    const cities = [...new Set(shows.shows.map((p) => pulseSlip(p.ref, agenda.day, o.slipCtx).city).filter((c): c is string => Boolean(c)))];
    const one = cities.length === 1 ? cities[0]! : null;
    const showsPhrase: Phrase = one ? { kind: `${count} ${t('phrase.at', locale)}`, place: one } : { kind: count, place: null };
    // Show every show hour on the right (`12h · 21h`) with faint separator and
    // past shows dimmed once finished (Marco + Opus, 30-11).
    const timedShows = many ? shows.hours : shows.shows.filter((p) => p.at !== null);
    const atParts = timedShows.map((p) => {
      const idx = agenda.points.indexOf(p);
      return { text: w.hour(p.at!, p.tz), past: idx >= 0 && Boolean(agenda.past[idx]) && p !== shows.on };
    });
    const at = atParts.length ? atParts.map((p) => p.text).join(' · ') : t('planner.all_day', locale);
    const where = many
      ? [many.on > 0 ? t('desk.shows_on_n', locale, { n: many.on }) : null, cities.length > 1 ? t('desk.cities_n', locale, { n: cities.length }) : null].filter(Boolean).join(' · ')
      : cities.length > 1
        ? cities.join(' · ')
        : '';
    const left = (() => {
      if (shows.on) return agenda.until ? t('desk.shows_on_until', locale, { time: w.hour(agenda.until, shows.on.tz) }) : t('desk.shows_on', locale);
      const m = shows.ahead?.at ? minutesTo(shows.ahead.at, now) : 0;
      return m > 0 ? t(shows.begun ? 'desk.shows_next' : 'desk.shows_first', locale, { dur: w.duration(m) }, showsVoice) : '';
    })();
    return {
      ...none,
      // Say «Today» on the left only when there is no countdown on the right
      // (matching single-event cards: left = label if any, right = countdown).
      eye: shows.on ? t('ahora.title', locale) : left ? '' : w.cap(t('desk.next_today', locale)),
      eyeNow: Boolean(shows.on),
      eyeProject: shows.oneProject ? shows.shows[0]!.ref.row.project : null,
      phrase: showsPhrase,
      what: phraseText(showsPhrase),
      at,
      atParts: atParts.length > 1 ? atParts : undefined,
      sub: where,
      rest: left,
    };
  }

  /* «TU HORA» (ADR-234): the list of who goes names you. */
  const actionPoint = piecePerformance(agenda);
  const actionPerf = actionPoint ? (actionPoint.ref.row as PerformanceEvent) : null;
  const stop = actionPerf && actionPoint ? yourStop(actionPerf, me) : null;
  const onPerf = Boolean(actionPerf && focus.ref.of === 'performance' && row.id === actionPerf.id);
  const yours = stop && onPerf && !doing && Date.parse(stop.at) > now.getTime() ? stop : null;
  const yoursWord = (() => {
    if (!yours || !actionPerf) return '';
    if (yours.key === 'start' && !yours.label) return '';
    return w.cap(yours.label || (yours.key ? t(momentWordKey(yours.key), locale, undefined, tradeFor(perfWorkspaceId(actionPerf))) : ''));
  })();
  if (yours && actionPoint) {
    const yoursPhrase: Phrase = yoursWord ? (phrase.place ? { kind: `${yoursWord} ${t('phrase.at', locale)}`, place: phrase.place } : { kind: yoursWord, place: null }) : phrase;
    return {
      ...none,
      eye: t('desk.you_at_eye', locale),
      eyeProject: actionPerf?.project,
      phrase: yoursPhrase,
      what: phraseText(yoursPhrase),
      at: w.hour(yours.at, actionPoint.tz),
      atHome: w.homeHour(yours.at, actionPoint.tz),
      sub,
      rest: w.inWords(minutesTo(yours.at, now)),
      leans: Boolean(focus.ref.tentative),
      yours: true,
    };
  }

  return {
    eye,
    eyeNow: doing && !wholeDay,
    eyeProject: companys ? null : row.project,
    phrase,
    what: phraseText(phrase),
    at: eventAt ? w.hour(eventAt, eventPoint.tz) : '',
    atHome: eventAt ? w.homeHour(eventAt, eventPoint.tz) : '',
    gap: Boolean(focus.pending),
    sub,
    rest,
    leans: Boolean(focus.ref.tentative),
    yours: false,
  };
}

/**
 * A point said inside a sentence: «tren a Bilbao», «carga en Sala Apolo»,
 * «Quedada en el vestíbulo». Somebody's own words (a title, a label) stay as
 * written; a word of the house is lowercase. `place: false` leaves the place
 * out (a sentence before already said it). The night's line and the day said
 * aloud (`$lib/day-voice`) speak with it.
 */
export function pointWhat(p: AgendaPoint, w: ReturnType<typeof dayWords>, locale: Locale, place = true): string {
  if (p.what.of === 'stage') {
    const to = p.what.stage.to_place || p.what.stage.to_city;
    return [t(`planner.mode_${p.what.mode}`, locale), to ? `${t('planner.slip_to', locale)} ${to}` : null].filter(Boolean).join(' ');
  }
  const date = p.ref.of === 'date' ? (p.ref.row as DateEvent) : null;
  // A moment named by hand («Comida en Casa Pepe») already says where: the
  // venue is not added to it.
  const label = p.what.of === 'moment' ? p.what.label?.trim() : null;
  if (label) return label;
  const own = date?.title?.trim();
  const word = own || w.word(p).toLocaleLowerCase();
  const where = place ? (date ? date.venue_name : w.placeParts(p, false)[0]) : null;
  return where && !word.toLocaleLowerCase().includes(where.toLocaleLowerCase()) ? `${word} ${t('phrase.at', locale)} ${where}` : word;
}

/**
 * DE NOCHE, MAÑANA EN GRANDE (tarea 209): the words of `nightTurn`. Above, in
 * the past and in one line, what is done («Función hecha · Zaragoza»); big,
 * tomorrow's first stop («Mañana, 9h en el vestíbulo»); under it, what
 * follows («Check-out 11h · Tren 11h12 a Bilbao»), two things at most. No
 * summary of the day nor figures.
 */
export interface NightHead {
  eye: string;
  /** Whose the first stop is: its monogram on the line above. */
  project: ProjectLite | null | undefined;
  lead: string;
  sub: string;
}

export function nightHead(
  turn: NightTurn,
  o: Omit<DayWordsCtx, 'day'> & {
    today: string;
    tomorrow: string;
    /** Tonight's hotel when it is left tomorrow: its check-out (`HH:MM`),
        a wall time where the show was (the hotel has no zone of its own). */
    checkout?: string | null;
  },
): NightHead {
  const { locale, viewerTz } = o;
  const w = dayWords({ ...o, day: o.tomorrow });
  const voice = tradeFor(perfWorkspaceId(turn.shows[0]!.ref.row));
  const cities = [...new Set(turn.shows.map((p) => pulseSlip(p.ref, o.today, o.slipCtx)).map((sl) => sl.city || sl.name).filter(Boolean))];
  const where = cities.length === 1 ? cities[0]! : '';
  const done = turn.shows.length > 1 ? t('pieza.night_done_n', locale, { n: turn.shows.length }, voice) : t('pieza.night_done', locale, undefined, voice);
  const eye = [done, where].filter(Boolean).join(' · ');

  const what = (p: AgendaPoint) => pointWhat(p, w, locale);
  const first = turn.first;
  const lead = t('pieza.night_first', locale, { time: w.hour(first.at!, first.tz), what: what(first) });

  const later: { at: number; text: string }[] = turn.then.map((p) => ({
    at: p.from,
    text:
      p.what.of === 'stage'
        ? `${w.cap(t(`planner.mode_${p.what.mode}`, locale))} ${w.hour(p.at!, p.tz)}${p.what.stage.to_city || p.what.stage.to_place ? ` ${t('planner.slip_to', locale)} ${p.what.stage.to_place || p.what.stage.to_city}` : ''}`
        : `${w.cap(w.word(p))} ${w.hour(p.at!, p.tz)}`,
  }));
  // The check-out is said even when it comes before the first stop (it is
  // still tomorrow's), in its time order.
  if (o.checkout) {
    const zone = turn.shows[turn.shows.length - 1]!.tz ?? viewerTz;
    const at = wallClockToInstant(`${o.tomorrow}T${o.checkout.slice(0, 5)}`, zone);
    if (at) later.push({ at: Date.parse(at), text: t('pieza.checkout', locale, { time: hourMark(o.checkout) }) });
  }
  const sub = later
    .sort((a, b) => a.at - b.at)
    .slice(0, NIGHT_THEN)
    .map((x) => x.text)
    .join(' · ');
  return { eye, project: first.ref.row.project, lead, sub };
}

/**
 * The sentence of `zoneShift` (tarea 211): «En Lisboa es una hora menos. La
 * función, a las 21h de Lisboa, las 22h de Barcelona.» Always the place's
 * hour first and the one you come from beside it (Marco, 03-12: «siempre la
 * hora de allí, y las dos»); with no performance ahead, whose hours they are.
 */
export function zoneWords(shift: ZoneShift, o: DayWordsCtx): string {
  const { locale } = o;
  const w = dayWords(o);
  const abs = Math.abs(shift.minutes);
  const cityOf = (tz: string) => tz.split('/').pop()!.replace(/_/g, ' ');
  const city = shift.city || cityOf(shift.tz);
  const from = shift.fromCity || cityOf(shift.fromTz);
  const more = shift.minutes > 0;
  const zone =
    abs === 60
      ? t(more ? 'pieza.zone_more_one' : 'pieza.zone_less_one', locale, { city })
      : t(more ? 'pieza.zone_more' : 'pieza.zone_less', locale, { city, d: abs % 60 === 0 ? t('pieza.zone_hours', locale, { n: abs / 60 }) : w.duration(abs) });
  const show = shift.show;
  const voice = show ? tradeFor(perfWorkspaceId(show.ref.row)) : undefined;
  const then = show?.at
    ? t('pieza.zone_show', locale, { time: w.hour(show.at, shift.tz), city, home: w.hour(show.at, shift.fromTz), from }, voice)
    : t('pieza.zone_here', locale, { city });
  return `${zone} ${then}`;
}
