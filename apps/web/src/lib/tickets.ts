/**
 * The tickets of a leg (G4, ADR-291) and what the pocket keeps on the phone
 * (G5, ADR-292): the pure half, without a browser.
 *
 * A leg can carry several tickets, one per person (`person_id`), or one for
 * the whole group (null). Each viewer sees theirs first and marked; the
 * group's next; the others' after, by name.
 *
 * The pocket keeps the files on the device for a day without a signal: what
 * was opened once, and the viewer's own tickets of today and tomorrow, asked
 * for on open (`pocketWants`). It keeps yesterday's too (a night trip comes
 * back after midnight) and drops anything older, then the oldest saved until
 * it fits `POCKET_MAX_BYTES` (`pocketDrops`).
 */

import type { TravelTicket } from './travel-stage';
import type { TravelStop } from './travel-stop';

/** The same leg in two reads: its mode and its two hours. */
export function legKey(s: { mode: string; depart_at: string | null; arrive_at: string | null }): string {
  const ms = (iso: string | null) => (iso ? String(Date.parse(iso)) : '');
  return `${s.mode}|${ms(s.depart_at)}|${ms(s.arrive_at)}`;
}

/** A leg that usually carries a ticket: Hoy offers «+ Billete» only there (the metro and the taxi rarely have one). */
export function legTakesTicket(mode: string): boolean {
  return mode === 'plane' || mode === 'train' || mode === 'bus' || mode === 'ferry' || mode === 'other';
}

export type TicketKind = 'pdf' | 'image';

export function ticketKind(url: string): TicketKind {
  return url.endsWith('.pdf') ? 'pdf' : 'image';
}

export interface ShownTicket extends TravelTicket {
  /** The viewer's own. */
  mine: boolean;
  /** The whole group's (no person). */
  group: boolean;
  /** Whose, by name (null for the group's, or a name the viewer does not have). */
  name: string | null;
}

/** Yours first, the group's next, then the others by name. */
export function ticketsShown(
  tickets: readonly TravelTicket[] | null | undefined,
  me: string | null,
  names: ReadonlyMap<string, string>,
  locale = 'es',
): ShownTicket[] {
  const rank = (t: ShownTicket) => (t.mine ? 0 : t.group ? 1 : 2);
  return (tickets ?? [])
    .map((t) => ({
      ...t,
      mine: me !== null && t.person_id === me,
      group: t.person_id === null,
      name: t.person_id ? (names.get(t.person_id) ?? null) : null,
    }))
    .sort((a, b) => rank(a) - rank(b) || (a.name ?? '').localeCompare(b.name ?? '', locale) || a.id.localeCompare(b.id));
}

/** The first name, for a chip: «Pau», not «Pau Serra». */
export function firstName(full: string | null): string | null {
  return full ? (full.trim().split(/\s+/)[0] ?? null) : null;
}

// ── The pocket ───────────────────────────────────────────────────────────

/** What the pocket may hold in all. A ticket in PDF weighs 100 kB to 1 MB. */
export const POCKET_MAX_BYTES = 40_000_000;

export interface PocketEntry {
  url: string;
  /** The day it is for (YYYY-MM-DD), or '' when opened outside a trip. */
  day: string;
  /** When it was saved (ms). */
  at: number;
  bytes: number;
}

/** The day before `day` (YYYY-MM-DD), in plain calendar arithmetic. */
function dayBefore(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Two days, in ms: what a file opened outside a trip lives. */
const LOOSE_MS = 2 * 24 * 3_600_000;

/** The day after `day` (YYYY-MM-DD). */
function dayAfter(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** The path of an address (`/api/files/…`), whole or relative. */
const pathOf = (url: string) => (url.startsWith('/') ? url : new URL(url).pathname);

/**
 * What to drop: a file for a day before yesterday; a file without a day saved
 * more than two days ago; then the oldest saved until the rest fits.
 *
 * `visible`: the tickets the viewer can see now (the pulse's trips). A file
 * up to tomorrow that is no longer among them goes: a ticket taken off, or
 * one that was never theirs (hung for the wrong person and corrected), does
 * not stay on the phone until it ages out. Further days are not in the pulse
 * whole, so they wait for their day.
 */
export function pocketDrops(
  entries: readonly PocketEntry[],
  today: string,
  now: number,
  maxBytes = POCKET_MAX_BYTES,
  visible: ReadonlySet<string> | null = null,
): string[] {
  const floor = dayBefore(today);
  const tomorrow = dayAfter(today);
  const drop = new Set<string>();
  for (const e of entries) {
    if (e.day ? e.day < floor : now - e.at > LOOSE_MS) drop.add(e.url);
    else if (visible && (e.day === '' || e.day <= tomorrow) && !visible.has(pathOf(e.url))) drop.add(e.url);
  }
  let total = entries.filter((e) => !drop.has(e.url)).reduce((n, e) => n + e.bytes, 0);
  const oldest = entries.filter((e) => !drop.has(e.url)).sort((a, b) => a.at - b.at);
  for (const e of oldest) {
    if (total <= maxBytes) break;
    drop.add(e.url);
    total -= e.bytes;
  }
  return [...drop];
}

/** A trip as the pulse's dates feed carries it: its day, its legs, who goes. */
export interface PocketTrip {
  day: string;
  goingIds: readonly string[];
  stages: readonly { tickets?: readonly TravelTicket[] | null }[];
}

/**
 * The tickets to keep before they are asked for: the viewer's own and the
 * group's, on the trips of `days` the viewer goes on. Someone else's ticket
 * is kept only once opened (production sees them all, and does not need
 * every passenger's PDF in its pocket).
 */
export function pocketWants(trips: readonly PocketTrip[], me: string | null, days: readonly string[]): { url: string; day: string }[] {
  if (!me) return [];
  const out = new Map<string, string>();
  for (const trip of trips) {
    if (!days.includes(trip.day)) continue;
    const goes = trip.goingIds.includes(me);
    for (const st of trip.stages) {
      for (const t of st.tickets ?? []) {
        if (t.person_id === me || (t.person_id === null && goes)) out.set(t.file_url, trip.day);
      }
    }
  }
  return [...out].map(([url, day]) => ({ url, day }));
}

/** Every ticket the viewer can see on these trips (paths): what `pocketDrops` keeps. */
export function visibleTickets(trips: readonly Pick<PocketTrip, 'stages'>[]): Set<string> {
  const out = new Set<string>();
  for (const trip of trips) for (const st of trip.stages) for (const t of st.tickets ?? []) out.add(t.file_url);
  return out;
}

/**
 * The tickets of a trip's legs as a sheet draws them (no ids): each leg takes
 * the id and tickets of the one leg with its mode and hours. A key that two
 * legs share hangs nothing on either: better no ticket than one on the wrong
 * leg (M3 of the review).
 */
export function hangTickets<L extends { mode: string; depart_at: string | null; arrive_at: string | null }>(
  legs: readonly L[],
  rows: readonly { id: string; mode: string; depart_at: string | null; arrive_at: string | null; tickets: TravelTicket[]; stops?: TravelStop[] }[],
): (L & { id?: string; tickets?: TravelTicket[]; stops?: TravelStop[] })[] {
  const count = new Map<string, number>();
  const byKey = new Map<string, (typeof rows)[number]>();
  for (const r of rows) {
    const k = legKey(r);
    count.set(k, (count.get(k) ?? 0) + 1);
    byKey.set(k, r);
  }
  const legCount = new Map<string, number>();
  for (const l of legs) legCount.set(legKey(l), (legCount.get(legKey(l)) ?? 0) + 1);
  return legs.map((l) => {
    const k = legKey(l);
    const hit = byKey.get(k);
    return hit && count.get(k) === 1 && legCount.get(k) === 1 ? { ...l, id: hit.id, tickets: hit.tickets, ...(hit.stops ? { stops: hit.stops } : {}) } : l;
  });
}
