/**
 * HOY'S AGENDA — one day in time order, with what is on now opened as the
 * card (ADR-150, option D of the Hoy review). The day is always today
 * (ADR-153): with nothing left of it, Hoy has no agenda and no card.
 *
 * The day is its points: every moment of a performance's running order, each
 * stage of a trip (the train at 9h12, not «viaje»), every other date at its
 * hour. The card is the point you are in or the next one, and it moves
 * through the day: in the morning the train, at noon the load-in, at night
 * the show. What has gone by dims; the performance's own hour stays marked
 * even when it is not the card, so the day's main event is never lost.
 *
 * NOW AND NEXT ARE THE PULSE'S (ADR-146). The same rows (`pulseRows`, the
 * person axis included), the same segments: a moment lasts until the end
 * somebody wrote («Dinar 15–16h»), else until the next moment of ITS row
 * (ADR-256), a stage until its arrival, a date until its end; the
 * last moment of a sheet runs soft to midnight, a wrap or a curfew closes it.
 * Inside two things at once, the innermost wins (a rehearsal during the
 * load-in is what you are doing). And the headline rule is Ahora's: within
 * an hour the countdown to the next thing beats what you are in.
 *
 * Pure and clock-free: `now` is a parameter; the caller words and draws.
 */
import { wallClockToInstant } from './datetime';
import { dayMoments, type DateEvent, type MomentKey, type PerformanceEvent } from './month-events';
import { addDaysIso, dayKeyInTz } from './planner';
import { pulseRef, pulseRows, timedStages, type PulseInputRows, type PulseRef, type PulseWord } from './pulse';
import type { TransportMode, TravelStageRow } from './travel-stage';
import { peopleOf } from './people';
import { legsWithEta, needsHour } from './departure';
import { cleanNote } from './schedule-slot';

/** What a point is, as vocabulary: the caller owns the words. */
export type AgendaWhat =
  | { of: 'moment'; key: MomentKey | null; label: string | null }
  | { of: 'stage'; mode: TransportMode; stage: TravelStageRow }
  | { of: 'date'; kind: string; label: string | null };

export interface AgendaPoint {
  /** Unique within the day. */
  key: string;
  ref: PulseRef;
  what: AgendaWhat;
  /** Its hour (an instant), null for an all-day row. */
  at: string | null;
  /** Explicit written end instant (`ends_at`), only when provided by the user. */
  endsAt?: string | null;
  /** The zone its hour is read in: venue first. */
  tz: string | null;
  /** Instants (ms) it occupies; `hard` = its end is a real moment. */
  from: number;
  to: number;
  hard: boolean;
  /** The day's main event: the first performance's own hour. */
  main: boolean;
  /** Its performance's own hour, one point per performance (ADR-207). */
  own: boolean;
  /** A trip still without its hour (ADR-297): «sin hora», never what you are
      doing nor what comes next, until somebody says when it leaves. */
  pending?: boolean;
  /** Its note (task 197): the slot's, the stage's or the date's, trimmed; absent when none. */
  notes?: string | null;
  /** ADR-308: agreed meal place, when it is a meal moment and has one. */
  placeId?: string | null;
  address?: string | null;
}

export interface DayAgenda {
  day: string;
  points: AgendaPoint[];
  /** The point you are in, the next one ahead, and the one the card opens. */
  current: number | null;
  next: number | null;
  focus: number | null;
  /** How the card says it: a countdown, what you are in, or the next hour. */
  headline: 'countdown' | 'doing' | 'at' | 'done';
  /** When `current` ends, when that is a real moment of today. */
  until: string | null;
  /** Each point: gone by (dimmed). */
  past: boolean[];
}

/** Within this, the countdown beats what you are in (Ahora's rule). */
export const AGENDA_IMMINENT_MIN = 60;

const TERMINAL: ReadonlySet<string> = new Set(['wrap', 'curfew']);

function startOf(day: string, tz: string): number {
  const at = wallClockToInstant(`${day}T00:00`, tz);
  return at ? Date.parse(at) : Date.parse(`${day}T00:00:00Z`);
}
const endOf = (day: string, tz: string) => startOf(addDaysIso(day, 1), tz);

function performancePoints(p: PerformanceEvent, ref: PulseRef, viewerTz: string): AgendaPoint[] {
  const zone = ref.tz || viewerTz;
  const day = p.performed_at.slice(0, 10);
  const moments = dayMoments(p)
    .filter((m) => Number.isFinite(Date.parse(m.at)))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  if (moments.length === 0) {
    // A gig with no hour on file is still the day's: one untimed line.
    return [
      { key: `p:${p.id}`, ref, what: { of: 'moment', key: 'start', label: null }, at: null, tz: ref.tz, from: startOf(day, zone), to: endOf(day, zone), hard: true, main: true, own: true },
    ];
  }
  const hasStart = moments.some((m) => m.key === 'start');
  const startAt = moments.find((m) => m.key === 'start')?.at ?? p.start_at ?? null;
  const mainAt = startAt && moments.some((m) => m.at === startAt) ? startAt : moments[0].at;
  const mainIdx = moments.findIndex((m) => m.at === mainAt);
  return moments.map((m, i) => {
    const next = moments[i + 1];
    const from = Date.parse(m.at);
    const terminal = !next && m.key != null && TERMINAL.has(m.key);
    // Its written end wins; between it and the next moment you are free.
    const ends = m.ends ? Date.parse(m.ends) : NaN;
    const written = Number.isFinite(ends) && ends > from;
    return {
      key: `p:${p.id}:${i}`,
      ref,
      what: { of: 'moment', key: m.key, label: m.label },
      at: m.at,
      ...(written ? { endsAt: m.ends } : {}),
      tz: ref.tz,
      from,
      to: written ? ends : terminal ? from : next ? Date.parse(next.at) : Math.max(endOf(dayKeyInTz(m.at, zone), zone), from),
      hard: written || Boolean(next) || terminal,
      main: i === mainIdx,
      own: hasStart ? m.key === 'start' : i === mainIdx,
      ...(m.notes ? { notes: m.notes } : {}),
      ...(m.place_id ? { placeId: m.place_id } : {}),
      ...(m.address ? { address: m.address } : {}),
    };
  });
}

/** The screen's minute clock lags a tap: a real departure counts as begun a minute early. */
const TAP_LAG_MS = 60_000;

function datePoints(d: DateEvent, ref: PulseRef, day: string, viewerTz: string): AgendaPoint[] {
  const zone = ref.tz || viewerTz;
  // The first leg set here has the trip's estimate for an arrival (ADR-297).
  const stages = timedStages({ stages: legsWithEta(d) });
  const gone = d.departed_at ? Date.parse(d.departed_at) - TAP_LAG_MS : NaN;
  if (stages.length > 0) {
    return stages
      .filter((s) => dayKeyInTz(s.depart_at!, s.depart_tz ?? zone) === day)
      .map((s, i) => {
        // «Salimos ahora»: under way from the tap, never «en 1 min».
        const from = Number.isFinite(gone) && s.depart_at === d.departed_at ? Math.min(Date.parse(s.depart_at!), gone) : Date.parse(s.depart_at!);
        const nextDepart = stages[stages.indexOf(s) + 1]?.depart_at;
        const arrive = s.arrive_at ? Date.parse(s.arrive_at) : NaN;
        const to = Number.isFinite(arrive) ? arrive : nextDepart ? Date.parse(nextDepart) : endOf(day, zone);
        const note = cleanNote(s.notes);
        return {
          key: `d:${d.id}:${i}`,
          ref,
          what: { of: 'stage', mode: s.mode, stage: s },
          at: s.depart_at!,
          tz: s.depart_tz ?? ref.tz,
          from,
          to: Math.max(to, from),
          hard: Number.isFinite(arrive) || Boolean(nextDepart),
          main: false,
          own: false,
          ...(note ? { notes: note } : {}),
        };
      });
  }
  const what: AgendaWhat = { of: 'date', kind: d.kind, label: d.label ?? null };
  const note = cleanNote(d.notes);
  const noted = note ? { notes: note } : {};
  if (d.all_day) {
    // A trip without its hour is not «todo el día»: it waits for one, and the
    // day's headline goes on to what has an hour (ADR-297).
    const pending = d.kind === 'travel_day' && needsHour(d, zone);
    return [{ key: `d:${d.id}`, ref, what, at: null, tz: ref.tz, from: startOf(day, zone), to: endOf(day, zone), hard: true, main: false, own: false, ...(pending ? { pending } : {}), ...noted }];
  }
  const from = Number.isFinite(gone) ? Math.min(Date.parse(d.starts_at), gone) : Date.parse(d.starts_at);
  const to = d.ends_at ? Date.parse(d.ends_at) : endOf(dayKeyInTz(d.starts_at, zone), zone);
  const writtenEnd = Boolean(d.ends_at && Number.isFinite(to) && to > from);
  return [{ key: `d:${d.id}`, ref, what, at: d.starts_at, ...(writtenEnd ? { endsAt: d.ends_at } : {}), tz: ref.tz, from, to: Math.max(to, from), hard: Boolean(d.ends_at), main: false, own: false, ...noted }];
}

/**
 * Does a date touch the day? A trip with timed legs: when one of them leaves
 * that day. An all-day row: its stored calendar days (the month's rule,
 * `dateDayKey`), each day it spans. A timed row: its start, venue first.
 */
function dateOnDay(d: DateEvent, day: string, zone: string): boolean {
  const legs = timedStages(d);
  if (legs.length > 0) return legs.some((s) => dayKeyInTz(s.depart_at!, s.depart_tz ?? zone) === day);
  if (!d.all_day) return dayKeyInTz(d.starts_at, zone) === day;
  const first = d.starts_at.slice(0, 10);
  const last = (d.ends_at ?? d.starts_at).slice(0, 10);
  return first <= day && day <= (last < first ? first : last);
}

/** The rows of one day's agenda, each once, in the order the agenda lists them. */
export function agendaRows(points: readonly AgendaPoint[]): PulseRef[] {
  const seen = new Set<string>();
  const out: PulseRef[] = [];
  for (const p of points) {
    const key = `${p.ref.of}:${p.ref.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p.ref);
  }
  return out;
}

/**
 * A TRIP THAT IS NOT YOURS (ADR-256): you said «no puedo», or its «voy» list
 * names others and not you. It leaves your day; the card names it in one
 * quiet line («También hoy»). A trip nobody answered stays: it may be yours.
 */
export function notYourTrip(d: DateEvent, me: string | null | undefined): boolean {
  if (!me || (d.kind !== 'travel_day' && !d.stages?.length)) return false;
  const said = d.commitments ?? [];
  if (said.some((c) => c.person_id === me && c.state === 'not_going')) return true;
  const going = peopleOf({ commitments: said }).personIds;
  return going.length > 0 && !going.includes(me);
}

/** Today's trips that are not yours, for «También hoy». */
export function theirTrips(input: PulseInputRows, day: string): DateEvent[] {
  return pulseRows(input).flatMap((r) =>
    r.of === 'date' && notYourTrip(r.row, input.me) && dateOnDay(r.row, day, pulseRef(r).tz || input.viewerTz) ? [r.row] : [],
  );
}

/** Every point of one day, in time order (all-day rows first). */
export function agendaPoints(input: PulseInputRows, day: string): AgendaPoint[] {
  const out: AgendaPoint[] = [];
  for (const r of pulseRows(input)) {
    const ref = pulseRef(r);
    if (r.of === 'performance') {
      if (r.row.performed_at.slice(0, 10) === day) out.push(...performancePoints(r.row, ref, input.viewerTz));
    } else if (!notYourTrip(r.row, input.me) && dateOnDay(r.row, day, ref.tz || input.viewerTz)) {
      out.push(...datePoints(r.row, ref, day, input.viewerTz));
    }
  }
  // Only the first performance of the day is its main event.
  let mainSeen = false;
  const sorted = out.sort((a, b) => (a.at === null ? -1 : 0) - (b.at === null ? -1 : 0) || a.from - b.from);
  for (const p of sorted) {
    if (!p.main) continue;
    if (mainSeen) p.main = false;
    mainSeen = true;
  }
  return sorted;
}

/**
 * THE DAY THE AGENDA SHOWS: today (the viewer's day) while anything of it
 * is still on or ahead, else none (ADR-153): the card is for today. Another
 * day is never Hoy's agenda; what comes next is a row of «Después», and the
 * headline names it. At 23h with a train at 7h, no card; at midnight it is
 * today.
 */
export function agendaDay(input: PulseInputRows, now: Date): string | null {
  const today = dayKeyInTz(now.toISOString(), input.viewerTz);
  const t = now.getTime();
  return agendaPoints(input, today).some((p) => p.to > t) ? today : null;
}

export function dayAgenda(input: PulseInputRows, day: string, now: Date): DayAgenda {
  const points = agendaPoints(input, day);
  const t = now.getTime();

  // NOW: the innermost point you are in (the latest start), timed ones only:
  // an all-day row is where you are, not what you are doing, unless it is
  // all there is.
  let current: number | null = null;
  points.forEach((p, i) => {
    if (!p.pending && p.from <= t && t < p.to && (current === null || p.from >= points[current].from)) current = i;
  });
  // NEXT: the first point still ahead. Hoy only asks this of today
  // (`agendaDay`, ADR-153), where an all-day row has already begun and is
  // what you are in; on any other day an all-day row would count too.
  const nextIdx = points.findIndex((p) => !p.pending && p.from > t);
  const next = nextIdx >= 0 ? nextIdx : null;
  // A day with only a trip still without its hour: that trip is the card
  // (the question is asked there), with no hour of its own to count to.
  if (current === null && next === null) {
    const waiting = points.findIndex((p) => p.pending && p.to > t);
    if (waiting >= 0) current = waiting;
  }

  // The end of a sheet (wrap, curfew) closes what you are in; it never takes
  // the card from it («Función · hasta las 22h», not «Fin en 60 min»).
  const nextWhat = next !== null ? points[next].what : null;
  const closes = current !== null && nextWhat?.of === 'moment' && nextWhat.key != null && TERMINAL.has(nextWhat.key);
  // A countdown needs an hour: an all-day row has none.
  const imminent =
    next !== null && !closes && points[next].at !== null && Math.ceil((points[next].from - t) / 60_000) <= AGENDA_IMMINENT_MIN;
  const headline: DayAgenda['headline'] =
    imminent ? 'countdown' : current !== null ? 'doing' : next !== null ? 'at' : 'done';
  const focus = headline === 'doing' ? current : headline === 'done' ? null : next;

  let until: string | null = null;
  if (current !== null) {
    const c = points[current];
    // Its own end when it is a real moment («Carga · hasta las 17h», even with
    // a rehearsal at 14h30 in between: that is the next row, not its end);
    // a soft end runs until the next thing starts.
    // An all-day row is where you are: its midnight is no hour anybody wrote.
    const at = c.hard && c.at !== null ? c.to : next !== null ? points[next].from : NaN;
    if (Number.isFinite(at)) {
      const iso = new Date(at).toISOString();
      if (dayKeyInTz(iso, input.viewerTz) === dayKeyInTz(now.toISOString(), input.viewerTz)) until = iso;
    }
  }

  // Gone by: over, or a soft end overtaken by something that started after it.
  const past = points.map((p, i) => {
    if (i === current || p.pending) return false;
    if (p.to <= t) return true;
    if (p.from > t || p.hard) return false;
    return points.some((q) => q.from > p.from && q.from <= t);
  });

  return { day, points, current, next, focus, headline, until, past };
}

/** A point's word in the pulse's vocabulary: the rail translates it as the card does. */
export function agendaWord(w: AgendaWhat): PulseWord {
  if (w.of === 'stage') return { of: 'stage', key: w.mode };
  if (w.of === 'date') return { of: 'kind', key: w.kind, label: w.label };
  return w.label || !w.key ? { of: 'moment', label: w.label ?? '' } : { of: 'step', key: w.key };
}

export interface AgendaNow {
  /** What you are in. Null is the real answer «free», never «unknown». */
  doing: { word: PulseWord; ref: PulseRef } | null;
  /** When that ends, or, free, when the next thing of today starts. */
  until: { at: string; tz: string | null } | null;
  /** Inside a performance, its next moment («Prueba de sonido 17h»): what
      comes next is that, not the whole performance with hours gone by. */
  then: { word: PulseWord; at: string; tz: string | null; ref: PulseRef } | null;
  /** ONE «NOW» (ADR-319): which of the two the card marks, its focus. Within
      the hour the next stop beats what you are in, on the card and here. */
  marks: 'doing' | 'then' | null;
}

/**
 * NOW, ONCE (ADR-149, ADR-256): the rail asks today's agenda, so it and the
 * card cannot say two things about what you are doing. A free moment
 * («Dinar») is a moment; a written end is the end.
 */
export function agendaNow(input: PulseInputRows, now: Date): AgendaNow {
  const t = now.getTime();
  const a = dayAgenda(input, dayKeyInTz(now.toISOString(), input.viewerTz), now);
  const c = a.current !== null ? a.points[a.current] : null;
  const n = a.next !== null ? a.points[a.next] : null;
  const untilAt = c ? a.until : n?.at ? new Date(n.from).toISOString() : null;
  // NEXT inside the day (ADR-270, review of 28-11): the next moment of the
  // performance you are in, and also the next leg of your trip («tren
  // 10h20»), not tomorrow while a leg of today is still ahead.
  const inside = Boolean(
    n?.at && (n.what.of === 'stage' || (n.what.of === 'moment' && a.points.some((p) => p.ref.id === n.ref.id && p.ref.of === n.ref.of && p.from <= t))),
  );
  const then = inside && n?.at ? { word: agendaWord(n.what), at: n.at, tz: n.tz, ref: n.ref } : null;
  const marks = a.focus === null ? null : c && a.focus === a.current ? 'doing' : then && a.focus === a.next ? 'then' : null;
  return {
    doing: c ? { word: agendaWord(c.what), ref: c.ref } : null,
    until: untilAt ? { at: untilAt, tz: c?.tz ?? n?.tz ?? null } : null,
    then,
    marks,
  };
}

/**
 * THE LINE OF NOW (tarea 210): where in the day's rows a short mark of ink
 * on the rail says «now» (never across the words, review of 02-12). Inside the point you are in, in proportion to the time gone of
 * its `from`..`to` (`at`, 0 to 1, read as a share of its row); free between
 * two points, on the edge of the next one (`at` 0). A row's time ends where
 * the next row's begins. Before the day starts or once it is over, none:
 * the row marked as current already says it. It moves with the minute the
 * page already ticks, never by the second.
 */
export function nowMark(a: Pick<DayAgenda, 'points' | 'current' | 'next' | 'past'>, now: Date): { index: number; at: number } | null {
  const t = now.getTime();
  const cur = a.current !== null ? a.points[a.current] : null;
  // An all-day row in course (a day off, a residency) is where you are, not
  // what you are doing: the line waits on the edge of the next timed row.
  if (cur && !cur.at) return a.next !== null ? { index: a.next, at: 0 } : null;
  if (a.current !== null) {
    const p = a.points[a.current];
    // Its row ends where the next row begins: a load-in runs to the
    // soundcheck, but a rehearsal at noon is the row under it.
    if (!p?.at) return null;
    const following = a.points[a.current + 1];
    const end = following && following.from > p.from ? Math.min(p.to, following.from) : p.to;
    if (!(end > p.from)) return null;
    return { index: a.current, at: Math.min(1, Math.max(0, (t - p.from) / (end - p.from))) };
  }
  if (a.next !== null && a.past.slice(0, a.next).some(Boolean)) return { index: a.next, at: 0 };
  return null;
}
