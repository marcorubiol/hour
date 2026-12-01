/**
 * THE NOTE OF THE MOMENT (task 197): what somebody wrote on a moment
 * («Entrar por C/ Bailén, puerta trasera» on the 9h load-in) said on Hoy's
 * card when it matters, ONE STEP AHEAD: on the road in the van you read the
 * load-in's note before you get there, not once you are at the wrong door.
 *
 * At most two lines, in this order of weight:
 *   1. the note of the moment you are in (or the one the card opens);
 *   2. the next moment's note, when you are on a leg of a trip, the next is
 *      within three hours, or it follows straight on from what you are in;
 *      a load-in, soundcheck or show with no note of its own borrows the
 *      venue's load access (`logistics.load_access`);
 *   3. tonight's hotel note, first in the evening or once the show is over;
 *   4. the day-wide note for whoever receives the sheet (`shared_note`).
 * The hotel fills a free line during the day too, after the day-wide note.
 *
 * Pure and clock-free: `now` is a parameter; the caller words and draws.
 */
import type { AgendaPoint, DayAgenda } from './day-agenda';
import { cleanNote } from './schedule-slot';
import { NIGHT_ENDS_HOUR, operativeDay, stayOn, type Stay } from './stay';

export interface ContextualNote {
  id: string;
  /** 'current' = active moment; 'ahead' = 1-step-ahead anticipation; 'stay' = hotel tonight; 'pinned' = day-wide important note */
  source: 'current' | 'ahead' | 'stay' | 'pinned';
  /** Point index in agenda when tied to an agenda point, else null */
  pointIndex: number | null;
  /** Optional label/hour hint metadata for UI wording */
  at: string | null;
  tz: string | null;
  stayName?: string | null;
  text: string;
}

export interface ContextualNotesInput {
  agenda: DayAgenda | null;
  stays: readonly Pick<Stay, 'id' | 'name' | 'check_in' | 'check_out' | 'notes'>[];
  now: Date;
  /** The venue's load access (`logisticsLines(...).load_access`). */
  loadAccess?: string | null;
  /** The performance's note for whoever receives the sheet. */
  sharedNote?: string | null;
  /** The day's clock (the viewer's zone): the evening and tonight's hotel. */
  tz?: string;
  max?: number;
}

/** Within this, the next moment is near enough to read its note now. */
export const AHEAD_WINDOW_MIN = 180;
/** From this hour of the day's clock, tonight's hotel goes before the day-wide note. */
export const EVENING_HOUR = 18;

/** The moments the venue's load access is about. */
const ACCESS_KEYS: ReadonlySet<string> = new Set(['load_in', 'soundcheck', 'start']);

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

function hourIn(now: Date, tz: string): number {
  const h = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(now);
  return Number(h);
}

const takesAccess = (p: AgendaPoint) => p.what.of === 'moment' && p.what.key != null && ACCESS_KEYS.has(p.what.key);

export function contextualNotes(input: ContextualNotesInput): ContextualNote[] {
  const { agenda, stays, now, max = 2 } = input;
  const tz = input.tz ?? 'UTC';
  const t = now.getTime();
  const out: ContextualNote[] = [];
  const seen = new Set<string>();
  const push = (n: ContextualNote) => {
    const key = norm(n.text);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(n);
  };
  const fromPoint = (source: 'current' | 'ahead', i: number, text: string): ContextualNote => {
    const p = agenda!.points[i];
    return { id: `${source}:${p.key}`, source, pointIndex: i, at: p.at, tz: p.tz, text };
  };

  const points = agenda?.points ?? [];
  // 1. The moment you are in, else the one the card opens.
  const anchor = agenda ? (agenda.current ?? agenda.focus) : null;
  const anchorPoint = anchor !== null ? points[anchor] : null;
  if (anchor !== null && anchorPoint) {
    if (anchorPoint.notes) push(fromPoint('current', anchor, anchorPoint.notes));
    else if (takesAccess(anchorPoint) && cleanNote(input.loadAccess)) push(fromPoint('current', anchor, cleanNote(input.loadAccess)!));
  }

  // 2. One step ahead: the next point after the anchor.
  let nextIdx = agenda ? (agenda.next ?? (agenda.focus !== null ? agenda.focus + 1 : null)) : null;
  if (nextIdx !== null && nextIdx === anchor) nextIdx = anchor + 1;
  const nextPoint = nextIdx !== null ? points[nextIdx] : undefined;
  if (nextIdx !== null && nextPoint && !nextPoint.pending && nextPoint.from > t) {
    const onTheRoad = anchorPoint?.what.of === 'stage' && agenda?.current === anchor;
    const near = nextPoint.at !== null && nextPoint.from - t <= AHEAD_WINDOW_MIN * 60_000;
    const straightOn = anchorPoint !== null && agenda?.current === anchor && anchorPoint.to >= nextPoint.from;
    if (onTheRoad || near || straightOn) {
      if (nextPoint.notes) push(fromPoint('ahead', nextIdx, nextPoint.notes));
      else if (takesAccess(nextPoint) && cleanNote(input.loadAccess)) push(fromPoint('ahead', nextIdx, cleanNote(input.loadAccess)!));
    }
  }

  // 3 and 4. Tonight's hotel and the day-wide note.
  const tonight = stayOn(stays as Stay[], operativeDay(now, tz)).tonight;
  const stayText = cleanNote(tonight?.notes);
  const stayNote: ContextualNote | null =
    tonight && stayText ? { id: `stay:${tonight.id}`, source: 'stay', pointIndex: null, at: null, tz: null, stayName: tonight.name, text: stayText } : null;
  const shared = cleanNote(input.sharedNote);
  const pinned: ContextualNote | null = shared ? { id: 'pinned', source: 'pinned', pointIndex: null, at: null, tz: null, text: shared } : null;

  const shows = points.filter((p) => p.what.of === 'moment');
  const showOver = shows.length === 0 ? agenda === null : !shows.some((p) => p.to > t);
  const h = hourIn(now, tz);
  const evening = h >= EVENING_HOUR || h < NIGHT_ENDS_HOUR || showOver;
  const tail = evening ? [stayNote, pinned] : [pinned, stayNote];
  for (const n of tail) if (n) push(n);

  return out.slice(0, Math.max(0, max));
}
