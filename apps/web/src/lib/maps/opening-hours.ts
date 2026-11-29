/**
 * OPENSTREETMAP OPENING HOURS (`opening_hours`, ADR-294) read into the
 * periods `openAt` already understands (Google's shape: day 0 = Sunday).
 *
 * The tag's full grammar is large (months, weeks, holidays, sunsets); what
 * restaurants carry is mostly the plain part: «Mo-Fr 13:00-16:00,20:00-23:30;
 * Sa 13:00-16:30; Su off», «24/7», a range across midnight («20:00-02:00»).
 * That part is read; a later rule replaces the days it names, as the tag
 * says. Holidays (`PH`, `SH`) are left out (Hour does not know the local
 * calendar). Anything else (a month, a date, a «sunset») makes the whole
 * value unknown: null, which the sheet says «sin horario» instead of
 * guessing wrong.
 *
 * Pure: no clock, no words.
 */

import type { OpeningPeriod } from '$lib/eat';

const DAY: Record<string, number> = { Su: 0, Mo: 1, Tu: 2, We: 3, Th: 4, Fr: 5, Sa: 6 };

type Span = [number, number]; // minutes from the day's 00:00; the end may pass 24:00

function days(sel: string): number[] | null {
  const out = new Set<number>();
  for (const part of sel.split(',')) {
    const p = part.trim();
    if (p === 'PH' || p === 'SH') continue;
    const m = /^(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?$/.exec(p);
    if (!m) return null;
    const a = DAY[m[1]];
    const b = m[2] ? DAY[m[2]] : a;
    // Mo=1 … Su=0: walk the week from a to b, wrapping («Th-Mo»).
    for (let d = a, n = 0; n < 7; d = (d + 1) % 7, n++) {
      out.add(d);
      if (d === b) break;
    }
  }
  return [...out];
}

function minutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  return h <= 48 && mm < 60 ? h * 60 + mm : null;
}

function spans(sel: string): Span[] | null {
  const out: Span[] = [];
  for (const part of sel.split(',')) {
    const p = part.trim();
    // «18:00+»: open from then, end unknown: until midnight is the safe reading.
    const plus = /^(\d{1,2}:\d{2})\+$/.exec(p);
    if (plus) {
      const a = minutes(plus[1]);
      if (a === null) return null;
      out.push([a, 24 * 60]);
      continue;
    }
    const m = /^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})\+?$/.exec(p);
    if (!m) return null;
    const a = minutes(m[1]);
    let b = minutes(m[2]);
    if (a === null || b === null) return null;
    if (b <= a) b += 24 * 60;
    out.push([a, b]);
  }
  return out;
}

/** «Mo-Fr 13:00-16:00; Su off» → periods; «24/7» → always open; null when not read. */
export function parseOpeningHours(raw: string | null | undefined): OpeningPeriod[] | null {
  const value = raw?.trim();
  if (!value) return null;
  if (value === '24/7') return [{ open: { day: 0, hour: 0, minute: 0 }, close: null }];
  const week: Array<Span[] | undefined> = Array.from({ length: 7 }, () => undefined);
  for (const ruleRaw of value.split(/;|\|\|/)) {
    let rule = ruleRaw.trim().replace(/\s+open$/i, '');
    if (!rule) continue;
    // A rule only for holidays: Hour does not know them.
    if (/^(PH|SH)(,(PH|SH))?(\s|$)/.test(rule)) continue;
    let sel: number[] = [0, 1, 2, 3, 4, 5, 6];
    const head = /^((?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)(?:[-,](?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH))*)(?:\s+|$)/.exec(rule);
    if (head) {
      const d = days(head[1]);
      if (d === null) return null;
      sel = d;
      rule = rule.slice(head[0].length).trim();
    }
    if (/^(off|closed)$/i.test(rule)) {
      for (const d of sel) week[d] = [];
      continue;
    }
    if (rule === '24/7' || rule === '00:00-24:00') {
      for (const d of sel) week[d] = [[0, 24 * 60]];
      continue;
    }
    const s = spans(rule);
    if (s === null) return null;
    for (const d of sel) week[d] = s;
  }
  if (week.every((d) => d === undefined)) return null;
  const out: OpeningPeriod[] = [];
  week.forEach((list, day) => {
    for (const [a, b] of list ?? []) {
      const endDay = (day + Math.floor(b / (24 * 60))) % 7;
      const end = b % (24 * 60);
      out.push({ open: { day, hour: Math.floor(a / 60), minute: a % 60 }, close: { day: endDay, hour: Math.floor(end / 60), minute: end % 60 } });
    }
  });
  // Days a value does not name are closed (the tag's reading). All «off»:
  // no periods, which `openAt` takes as unknown, the safe side.
  return out;
}
