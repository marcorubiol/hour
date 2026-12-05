/**
 * «SALES A LAS 9H10 PARA LLEGAR A LAS 11H40» (G3, ADR-277).
 *
 * The morning's question, answered on the day's card: when to leave so a
 * road leg arrives at the hour written on it. With Google's key, the trip
 * time is Routes API's with traffic (`TRAFFIC_AWARE`) for that day and hour;
 * without it, the leg's own written duration, said «sin tráfico».
 *
 * The ARRIVAL is the fixed point (the load-in does not move); the departure
 * is what is computed. Google does not take an arrival time for a car
 * (`arrivalTime` is TRANSIT only), so `iterateDeparture` asks departure
 * times backwards: leave at arrival minus the written duration, correct with
 * the duration Google gives, ask again; two or three calls settle it.
 *
 * Pure: no clock (`now` is a parameter), no network (`ask` is), no words.
 */

import type { TravelStageRow } from './travel-stage';

type Leg = Pick<TravelStageRow, 'mode' | 'depart_at' | 'arrive_at'>;

/** The modes whose departure is yours to pick: a car or a taxi you call.
    A bus, a train or a plane leaves at its own hour, whatever the traffic. */
export const ROAD_MODES: readonly string[] = ['car', 'taxi'];

export const isRoad = (mode: string) => ROAD_MODES.includes(mode);

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);

/** «165s» (Google's Duration) → 165; anything else → null. */
export function parseDuration(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const m = /^(\d+(?:\.\d+)?)s$/.exec(raw.trim());
  return m ? Math.round(Number(m[1])) : null;
}

/** The leg's written trip time, in seconds, or null without both hours. */
export function writtenSeconds(leg: Leg): number | null {
  const a = ms(leg.depart_at);
  const b = ms(leg.arrive_at);
  return Number.isFinite(a) && Number.isFinite(b) && b > a ? Math.round((b - a) / 1000) : null;
}

/** Down to the five minutes: «9h07» is said «9h05», never later than needed. */
export function floorFive(t: number): number {
  return Math.floor(t / 300_000) * 300_000;
}

export interface Leave {
  /** When to leave (ISO). */
  leave_at: string;
  /** The hour it must arrive (ISO), the leg's. */
  arrive_at: string;
  /** Trip time used, seconds. */
  seconds: number;
  /** True: Google's time with traffic. False: the written duration. */
  traffic: boolean;
  /** When Google answered (ISO), null without traffic. */
  computed_at: string | null;
}

/**
 * Without the key (or without quota): the leg as written. A road leg with
 * both hours leaves at its written departure; null when it lacks one.
 */
export function leaveWritten(leg: Leg): Leave | null {
  if (!isRoad(leg.mode) || !leg.depart_at || !leg.arrive_at) return null;
  const seconds = writtenSeconds(leg);
  if (seconds === null) return null;
  return { leave_at: new Date(ms(leg.depart_at)).toISOString(), arrive_at: new Date(ms(leg.arrive_at)).toISOString(), seconds, traffic: false, computed_at: null };
}

/**
 * THE BACKWARD SEARCH. `ask(departMs)` is one Routes call: the trip time in
 * seconds with traffic leaving then. Google refuses a departure in the past
 * for traffic, so a guess before `now` is asked at `now` (a minute ahead).
 * Stops when two answers agree within three minutes, or after `max` calls.
 * A `trusted` guess is Google's own earlier answer: when the first call
 * agrees with it, that call is enough (a refresh costs one call).
 */
export async function iterateDeparture(
  arriveMs: number,
  nowMs: number,
  guessSec: number,
  ask: (departMs: number) => Promise<number | null>,
  max = 3,
  trusted = false,
): Promise<{ departMs: number; seconds: number; calls: number } | null> {
  const soonest = nowMs + 60_000;
  let seconds = guessSec;
  let last: number | null = trusted ? guessSec : null;
  let asked = false;
  let calls = 0;
  while (calls < max) {
    const depart = Math.max(arriveMs - seconds * 1000, soonest);
    const got = await ask(depart);
    calls += 1;
    if (got === null) break;
    asked = true;
    const settled = last !== null && Math.abs(got - last) <= 180;
    last = got;
    seconds = got;
    // Already leaving now: a later guess cannot be asked, this is the answer.
    if (settled || depart === soonest) break;
  }
  if (!asked || last === null) return null;
  return { departMs: arriveMs - last * 1000, seconds: last, calls };
}

/**
 * How long the Worker keeps a computed time (seconds): never more than the
 * 30 minutes allowed for anything of Google's; within three hours of
 * leaving, a quarter of an hour, which is what «sal en 15 min» needs.
 */
export function leaveTtl(departMs: number, nowMs: number): number {
  return departMs - nowMs > 3 * 3_600_000 ? 30 * 60 : 15 * 60;
}

/**
 * How often the screen asks again (ms): every two hours while the leg is
 * far, every quarter of an hour in the three hours before. With Google's
 * last answer as the guess, each refresh is one call: a day with two road
 * legs stays well inside the space's 200 routes.
 */
export function leaveRefresh(departMs: number, nowMs: number): number {
  return departMs - nowMs > 3 * 3_600_000 ? 2 * 3_600_000 : 15 * 60_000;
}

/** A cache bucket for the leg: the same leg asked in the same window shares one answer. */
export function leaveBucket(departMs: number, nowMs: number): number {
  return Math.floor(nowMs / (leaveTtl(departMs, nowMs) * 1000));
}

export type LeaveAlert = { kind: 'now' } | { kind: 'soon'; minutes: number } | null;

/**
 * THE ACTIVE NOTICE (Neon on G3): an hour said days before does not warn;
 * on the day the card says «sal en 15 min» in the half hour before, «sal
 * ya» for twenty minutes from the hour (Zerø Tour cannot know you left: longer
 * would nag whoever is already driving). Nothing once arrived.
 */
export function leaveAlert(leaveMs: number, arriveMs: number, nowMs: number): LeaveAlert {
  if (!Number.isFinite(leaveMs) || !Number.isFinite(arriveMs) || nowMs >= arriveMs) return null;
  const left = Math.ceil((leaveMs - nowMs) / 60_000);
  if (left <= 0) return left > -20 ? { kind: 'now' } : null;
  if (left <= 30) return { kind: 'soon', minutes: left };
  return null;
}

/**
 * A taxi inside one city (the station to the venue) is taken when the train
 * arrives: neither «sal ya» nor «comer en ruta» say anything of it (review M7).
 */
export function urbanTaxi(l: { mode: string; from_city: string | null; to_city: string | null }): boolean {
  const a = l.from_city?.trim().toLocaleLowerCase();
  const b = l.to_city?.trim().toLocaleLowerCase();
  return l.mode === 'taxi' && (!a || !b || a === b);
}

/**
 * The leg the card answers for: the next road leg of the day with both
 * ends and an arrival hour, not yet arrived.
 */
export function nextRoadLeg<L extends Leg & { from_city: string | null; from_place: string | null; to_city: string | null; to_place: string | null }>(
  legs: readonly L[],
  nowMs: number,
): L | null {
  return (
    legs
      .filter((l) => isRoad(l.mode) && !urbanTaxi(l) && l.arrive_at && ms(l.arrive_at) > nowMs && (l.from_place || l.from_city) && (l.to_place || l.to_city))
      .sort((a, b) => ms(a.arrive_at) - ms(b.arrive_at))[0] ?? null
  );
}

/** A leg's end as an address Google can route: «Nau de la cia, Poblenou, Barcelona, ES». */
export function legEnd(place: string | null, city: string | null, country: string | null, venue?: { address?: string | null; city?: string | null } | null): string | null {
  if (venue?.address) return [venue.address, venue.city ?? city, country].filter(Boolean).join(', ');
  const parts = [place, city && city !== place ? city : null, country].filter((p): p is string => Boolean(p && p.trim()));
  return parts.length > 0 ? parts.join(', ') : null;
}
