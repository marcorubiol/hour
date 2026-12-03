/**
 * Temporada como año (162, 221; ADR-332 § 7): pure data builder for the
 * Planner's Season zoom. Twelve months starting at `startMonth` (September by
 * default, configurable per workspace); each month is a 31-day strip with one
 * row per company with a date in the season (its stage, ADR-324: a company has no hue; 226), optional tour
 * trays (continuous across month boundaries), company-closed days and clashes,
 * past months/days dimmed, and desktop month counts («8 confirmadas · 2 opciones»).
 */

import { dateStatusFamily } from './date';
import {
  expandDateSpans,
  firmClash,
  perfDayKey,
  perfWorkspaceId,
  plannerConflicts,
  type DateEvent,
  type PerformanceEvent,
} from './month-events';
import { performanceStatusFamily } from './performance';
import { addDaysIso, dayKeyInTz, type BlackoutInput } from './planner';
import { planTours, tourMarks, type TourLine } from './tour-strip';
import type { AvailabilityItem } from './availability';
import { DEFAULT_SEASON_START_MONTH, normalizeStartMonth, seasonAt } from './season-year';
import { spaceName } from './utils/identity';

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

export type SeasonCellKind = 'confirmed' | 'option' | 'other';

/** ISO calendar days (`YYYY-MM-DD`) indexed by company (`workspace.id`). */
export type SeasonDaysByCompany = ReadonlyMap<string, ReadonlySet<string>>;

/** Rounded-end flags for a day inside a company's continuous tour tray. */
export interface SeasonTourCell {
  /** True when the previous calendar day is not in this company's tour days. */
  start: boolean;
  /** True when the next calendar day is not in this company's tour days. */
  end: boolean;
}

export interface SeasonCell {
  iso: string;
  day: number;
  kind: SeasonCellKind;
  confirmed: number;
  options: number;
  other: number;
  /** Short titles for tooltip / aria-label. */
  labels: string[];
}

export interface SeasonCompany {
  id: string;
  name: string;
  /** Its symbol, when it has one (ADR-327): the stage draws it instead of the letters. */
  mark?: string | null;
}

export interface SeasonCompanyRow {
  company: SeasonCompany;
  /** Event cells indexed by day-of-month (1..31). */
  cells: ReadonlyMap<number, SeasonCell>;
  /** Tour-tray membership indexed by day-of-month (1..31), continuous across months. */
  tour: ReadonlyMap<number, SeasonTourCell>;
  /** Company-closed days of this month (1..31). */
  closed: ReadonlySet<number>;
  /** Days with a clash in this month (1..31). */
  clashes: ReadonlySet<number>;
}

export interface SeasonDayColumn {
  day: number;
  iso: string;
  isWeekend: boolean;
  isToday: boolean;
  /** Strictly before `todayIso`. */
  isPast: boolean;
}

export interface SeasonMonthBlock {
  year: number;
  month: number;
  ym: string;
  /** Strictly before today's `YYYY-MM`. */
  isPast: boolean;
  /** Matches today's `YYYY-MM`. */
  isCurrent: boolean;
  daysCount: number;
  days: SeasonDayColumn[];
  rows: SeasonCompanyRow[];
  confirmed: number;
  options: number;
}

export interface SeasonRowsModel {
  year: number;
  label: string;
  start: string;
  end: string;
  todayIso: string;
  months: SeasonMonthBlock[];
  companies: SeasonCompany[];
  confirmed: number;
  options: number;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

function isWeekendIso(iso: string): boolean {
  const dow = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return dow === 0 || dow === 6;
}

function addCell(
  bucket: Map<string, Map<string, SeasonCell>>,
  companyId: string,
  iso: string,
  kind: SeasonCellKind,
  label: string | null,
) {
  let byDay = bucket.get(companyId);
  if (!byDay) {
    byDay = new Map();
    bucket.set(companyId, byDay);
  }
  const day = Number(iso.slice(8, 10));
  const cur = byDay.get(iso);
  if (!cur) {
    byDay.set(iso, {
      iso,
      day,
      kind,
      confirmed: kind === 'confirmed' ? 1 : 0,
      options: kind === 'option' ? 1 : 0,
      other: kind === 'other' ? 1 : 0,
      labels: label ? [label] : [],
    });
    return;
  }
  if (kind === 'confirmed') cur.confirmed += 1;
  else if (kind === 'option') cur.options += 1;
  else cur.other += 1;

  // Priority: confirmed > option > other.
  if (kind === 'confirmed' || (kind === 'option' && cur.kind === 'other')) {
    cur.kind = kind;
  }
  if (label && cur.labels.length < 4 && !cur.labels.includes(label)) {
    cur.labels.push(label);
  }
}

export interface BuildSeasonRowsInput {
  year: number;
  startMonth?: number;
  todayIso: string;
  viewerTz: string;
  calm?: boolean;
  workspaces: ReadonlyArray<{
    id: string;
    slug: string;
    name: string;
    accent?: string | null;
    mark_url?: string | null;
  }>;
  performances: ReadonlyArray<PerformanceEvent>;
  dates: ReadonlyArray<DateEvent>;
  /** Optional tour days (`YYYY-MM-DD`) per company id for the sunk tour tray. */
  tourDaysByCompany?: SeasonDaysByCompany;
  /** Optional company-closed days (`YYYY-MM-DD`) per company id for diagonal hatching. */
  closedDaysByCompany?: SeasonDaysByCompany;
  /** Optional clash days (`YYYY-MM-DD`) per company id for clash markings. */
  clashDaysByCompany?: SeasonDaysByCompany;
}

/**
 * Build the 12-month × 31-day × company-row grid for the given season.
 * Cancelled performances and dates are excluded. In calm mode, options and
 * tentative dates are hidden from the rows (though total `options` is still
 * returned so the header can state how many wait outside calm). Optional tour,
 * company-closed and clash day sets draw per company when provided.
 */
export function buildSeasonRows(input: BuildSeasonRowsInput): SeasonRowsModel {
  const startMonth = normalizeStartMonth(input.startMonth ?? DEFAULT_SEASON_START_MONTH);
  const season = seasonAt(input.year, startMonth);
  const calm = Boolean(input.calm);
  const todayYm = input.todayIso.slice(0, 7);

  const companyIds = new Set(input.workspaces.map((w) => w.id));

  // Company -> iso -> cell
  const cellsByCompany = new Map<string, Map<string, SeasonCell>>();
  const monthCounts = new Map<string, { confirmed: number; options: number }>();
  const bumpMonth = (ym: string, key: 'confirmed' | 'options') => {
    const cur = monthCounts.get(ym) ?? { confirmed: 0, options: 0 };
    cur[key] += 1;
    monthCounts.set(ym, cur);
  };

  let totalConfirmed = 0;
  let totalOptions = 0;
  /** Companies with a date in the season, calm or not: calm hides an option's mark, never its company's row. */
  const dated = new Set<string>();

  for (const p of input.performances) {
    const family = performanceStatusFamily(p.status);
    if (family === 'released') continue;
    const iso = perfDayKey(p);
    if (!iso || iso < season.start || iso > season.end) continue;
    const wsId = perfWorkspaceId(p);
    if (!wsId || !companyIds.has(wsId)) continue;

    dated.add(wsId);
    const ym = iso.slice(0, 7);
    if (family === 'confirmed') {
      totalConfirmed += 1;
      bumpMonth(ym, 'confirmed');
    } else if (family === 'hold') {
      totalOptions += 1;
      bumpMonth(ym, 'options');
      if (calm) continue;
    }

    const label = p.city || p.venue?.name || p.venue_name || p.project?.name || null;
    addCell(cellsByCompany, wsId, iso, family === 'confirmed' ? 'confirmed' : 'option', label);
  }

  for (const d of input.dates) {
    const family = dateStatusFamily(d.status);
    if (family === 'released') continue;
    const wsId = d.project?.workspace_id;
    if (!wsId || !companyIds.has(wsId)) continue;

    const firstIso = d.all_day ? d.starts_at.slice(0, 10) : dayKeyInTz(d.starts_at, input.viewerTz);
    const lastIso = d.ends_at
      ? d.all_day
        ? d.ends_at.slice(0, 10)
        : dayKeyInTz(d.ends_at, input.viewerTz)
      : firstIso;
    const start = firstIso < season.start ? season.start : firstIso;
    const end = lastIso > season.end ? season.end : lastIso;
    if (end < start) continue;
    dated.add(wsId);
    if (calm && family !== 'confirmed') continue;

    const label = d.title || d.destination_city || d.origin_city || d.project?.name || null;
    let cur = start;
    // Cap span safety at 62 days per single date row.
    for (let i = 0; i < 62 && cur <= end; i += 1) {
      addCell(cellsByCompany, wsId, cur, 'other', label);
      cur = addDaysIso(cur, 1);
    }
  }

  // A company with no date in the twelve months draws no row (226): with «Todo», an empty
  // personal space doubled the height and the year no longer fit a phone. Its tour, closed
  // or clash days alone are not a date: closed with nothing to close is no news.
  const companies: SeasonCompany[] = input.workspaces
    .filter((w) => dated.has(w.id))
    .map((w) => ({ id: w.id, name: spaceName(w.name), mark: w.mark_url ?? null }));

  const months: SeasonMonthBlock[] = [];
  for (let offset = 0; offset < 12; offset += 1) {
    const rawMonth = startMonth + offset;
    const year = rawMonth > 12 ? input.year + 1 : input.year;
    const month = rawMonth > 12 ? rawMonth - 12 : rawMonth;
    const ym = `${year}-${pad2(month)}`;
    const daysCount = daysInMonth(year, month);

    const days: SeasonDayColumn[] = [];
    for (let day = 1; day <= daysCount; day += 1) {
      const iso = `${ym}-${pad2(day)}`;
      const isToday = iso === input.todayIso;
      days.push({
        day,
        iso,
        isWeekend: isWeekendIso(iso),
        isToday,
        isPast: iso < input.todayIso,
      });
    }

    const rows: SeasonCompanyRow[] = companies.map((company) => {
      const all = cellsByCompany.get(company.id);
      const tourSet = input.tourDaysByCompany?.get(company.id);
      const closedSet = input.closedDaysByCompany?.get(company.id);
      const clashSet = input.clashDaysByCompany?.get(company.id);

      const monthCells = new Map<number, SeasonCell>();
      const monthTour = new Map<number, SeasonTourCell>();
      const monthClosed = new Set<number>();
      const monthClashes = new Set<number>();

      for (let day = 1; day <= daysCount; day += 1) {
        const iso = `${ym}-${pad2(day)}`;
        const hit = all?.get(iso);
        if (hit) monthCells.set(day, hit);
        if (tourSet?.has(iso)) {
          monthTour.set(day, {
            start: !tourSet.has(addDaysIso(iso, -1)),
            end: !tourSet.has(addDaysIso(iso, 1)),
          });
        }
        if (closedSet?.has(iso)) monthClosed.add(day);
        if (clashSet?.has(iso)) monthClashes.add(day);
      }

      return {
        company,
        cells: monthCells,
        tour: monthTour,
        closed: monthClosed,
        clashes: monthClashes,
      };
    });

    const mc = monthCounts.get(ym);
    months.push({
      year,
      month,
      ym,
      isPast: ym < todayYm,
      isCurrent: ym === todayYm,
      daysCount,
      days,
      rows,
      confirmed: mc?.confirmed ?? 0,
      options: mc?.options ?? 0,
    });
  }

  return {
    year: season.year,
    label: season.label,
    start: season.start,
    end: season.end,
    todayIso: input.todayIso,
    months,
    companies,
    confirmed: totalConfirmed,
    options: totalOptions,
  };
}

const addDay = (m: Map<string, Set<string>>, ws: string, iso: string) =>
  (m.get(ws) ?? m.set(ws, new Set()).get(ws)!).add(iso);

/**
 * The days of each company's tours, first to last (ADR-332 § 1): the Season's
 * tray. Which tour is which is `planTours`, the Agenda's rule; a tour belongs
 * to the company of its project. Released shows and cancelled dates make none.
 */
export function seasonTourDays(input: {
  performances: ReadonlyArray<PerformanceEvent>;
  dates: ReadonlyArray<DateEvent>;
  viewerTz: string;
  tourLines: readonly TourLine[];
}): Map<string, Set<string>> {
  const performances = input.performances.filter((p) => performanceStatusFamily(p.status) !== 'released');
  const dates = input.dates.filter((d) => d.status !== 'cancelled');
  const companyOf = new Map<string, string>();
  for (const p of performances) {
    const ws = perfWorkspaceId(p);
    if (p.project?.id && ws) companyOf.set(p.project.id, ws);
  }
  for (const d of dates) if (d.project?.id && d.project.workspace_id) companyOf.set(d.project.id, d.project.workspace_id);
  const { marks, names } = tourMarks(
    { performances: [...performances], dates: [...dates], axis: null, viewerTz: input.viewerTz, me: null },
    { tourLines: input.tourLines, everyone: true },
  );
  const out = new Map<string, Set<string>>();
  for (const tour of planTours(marks, names).tours) {
    const ws = tour.projectId ? companyOf.get(tour.projectId) : undefined;
    if (!ws) continue;
    for (let iso = tour.first, n = 0; iso <= tour.last && n < 366; iso = addDaysIso(iso, 1), n++) addDay(out, ws, iso);
  }
  return out;
}

/**
 * The days each company is closed (the Month's «Cerrado»): a block with no
 * person. Only a firm one: the Season's hatch has no «?» to doubt with.
 */
export function seasonClosedDays(
  blocks: ReadonlyArray<Pick<AvailabilityItem, 'workspace_id' | 'person_id' | 'starts_on' | 'ends_on' | 'certainty'>>,
): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const b of blocks) {
    if (b.person_id !== null || b.certainty === 'tentative') continue;
    for (let iso = b.starts_on, n = 0; iso <= b.ends_on && n < 366; iso = addDaysIso(iso, 1), n++) addDay(out, b.workspace_id, iso);
  }
  return out;
}

/**
 * The days each company has a clash the Season says (ADR-332 § 7): the firm
 * one the Month, the Agenda and the Ruta say with «Quién falta» off (`firmClash`
 * over the same engine, `plannerConflicts`), on the confirmed show it lands on.
 * Someone in two places or out (a person who wrote it down, or the company
 * closed); an option, a maybe or a roster nobody entered is not one. Dates of
 * several days occupy all of them, as in the Month.
 */
export function seasonClashDays(input: {
  performances: ReadonlyArray<PerformanceEvent>;
  dates: ReadonlyArray<DateEvent>;
  blocks: ReadonlyArray<BlackoutInput>;
  viewerTz: string;
}): Map<string, Set<string>> {
  const { events, conflicts } = plannerConflicts(
    input.performances,
    expandDateSpans(input.dates, input.viewerTz),
    [...input.blocks],
    input.viewerTz,
  );
  const dayOf = new Map(events.map((e) => [e.id, e.day]));
  const byDay = new Map<string, typeof conflicts>();
  for (const c of conflicts) {
    const day = dayOf.get(c.event_ids[0]);
    if (day) (byDay.get(day) ?? byDay.set(day, []).get(day)!).push(c);
  }
  const confirmed = new Set(
    input.performances.filter((p) => performanceStatusFamily(p.status) === 'confirmed').map((p) => p.id),
  );
  const out = new Map<string, Set<string>>();
  for (const p of input.performances) {
    const ws = perfWorkspaceId(p);
    const day = perfDayKey(p);
    if (!ws || !confirmed.has(p.id) || !byDay.has(day)) continue;
    if (firmClash(byDay.get(day)!, new Set([p.id]), (id) => confirmed.has(id))) addDay(out, ws, day);
  }
  return out;
}
