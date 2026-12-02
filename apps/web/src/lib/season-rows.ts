/**
 * Temporada en renglones (162, Marco 16-11): pure data builder for the
 * Planner's Season zoom. Twelve months starting at `startMonth` (September by
 * default, configurable per workspace); each month is a 31-day strip with one
 * row per company (its stage, ADR-324: a company has no hue), day numbers across the top (weekends
 * marked, today marked), and a word count («16 confirmadas · 6 opciones»).
 */

import { dateStatusFamily } from './date';
import {
  perfDayKey,
  perfWorkspaceId,
  type DateEvent,
  type PerformanceEvent,
} from './month-events';
import { performanceStatusFamily } from './performance';
import { addDaysIso, dayKeyInTz } from './planner';
import { DEFAULT_SEASON_START_MONTH, normalizeStartMonth, seasonAt } from './season-year';
import { spaceName } from './utils/identity';

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

export type SeasonCellKind = 'confirmed' | 'option' | 'other';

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
  /** Indexed by day-of-month (1..31). */
  cells: ReadonlyMap<number, SeasonCell>;
}

export interface SeasonDayColumn {
  day: number;
  iso: string;
  isWeekend: boolean;
  isToday: boolean;
  /** On a phone (390px), numbers show every 5 days (1, 5, 10, 15, 20, 25, 30) plus today. */
  showOnPhone: boolean;
}

export interface SeasonMonthBlock {
  year: number;
  month: number;
  ym: string;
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

function showPhoneNumber(day: number, isToday: boolean): boolean {
  return isToday || day === 1 || day % 5 === 0;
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
}

/**
 * Build the 12-month × 31-day × company-row grid for the given season.
 * Cancelled performances and dates are excluded. In calm mode, options and
 * tentative dates are hidden from the rows (though total `options` is still
 * returned so the header can state how many wait outside calm).
 */
export function buildSeasonRows(input: BuildSeasonRowsInput): SeasonRowsModel {
  const startMonth = normalizeStartMonth(input.startMonth ?? DEFAULT_SEASON_START_MONTH);
  const season = seasonAt(input.year, startMonth);
  const calm = Boolean(input.calm);

  const companies: SeasonCompany[] = input.workspaces.map((w) => ({
    id: w.id,
    name: spaceName(w.name),
    mark: w.mark_url ?? null,
  }));
  const companyIds = new Set(companies.map((c) => c.id));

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

  for (const p of input.performances) {
    const family = performanceStatusFamily(p.status);
    if (family === 'released') continue;
    const iso = perfDayKey(p);
    if (!iso || iso < season.start || iso > season.end) continue;
    const wsId = perfWorkspaceId(p);
    if (!wsId || !companyIds.has(wsId)) continue;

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
    if (calm && family !== 'confirmed') continue;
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

    const label = d.title || d.destination_city || d.origin_city || d.project?.name || null;
    let cur = start;
    // Cap span safety at 62 days per single date row.
    for (let i = 0; i < 62 && cur <= end; i += 1) {
      addCell(cellsByCompany, wsId, cur, 'other', label);
      cur = addDaysIso(cur, 1);
    }
  }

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
        showOnPhone: showPhoneNumber(day, isToday),
      });
    }

    const rows: SeasonCompanyRow[] = companies.map((company) => {
      const all = cellsByCompany.get(company.id);
      const monthCells = new Map<number, SeasonCell>();
      if (all) {
        for (let day = 1; day <= daysCount; day += 1) {
          const hit = all.get(`${ym}-${pad2(day)}`);
          if (hit) monthCells.set(day, hit);
        }
      }
      return { company, cells: monthCells };
    });

    const mc = monthCounts.get(ym);
    months.push({
      year,
      month,
      ym,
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
    months,
    companies,
    confirmed: totalConfirmed,
    options: totalOptions,
  };
}
