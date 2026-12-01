/**
 * Disponibilidad compartible (tarea 200, Marco 01-12): un enlace personal y
 * revocable que enseña solo qué días está ocupada la persona y cuáles
 * libres, y la ciudad si ella lo quiere («ocupado · Sevilla»). Nunca qué
 * hace: eso lo garantiza `get_public_availability` en SQL; aquí solo se
 * dibuja lo que llega.
 *
 * Puro: la rejilla del mes, la palabra de cada día, los tramos libres y la
 * navegación entre meses de la ventana. Sin i18n ni Intl dentro: las
 * palabras y el formato de fecha entran como argumentos.
 */

import * as v from 'valibot';

export interface BusyDay {
  /** `YYYY-MM-DD`. */
  date: string;
  status: 'busy';
  /** Solo cuando el dueño comparte la ciudad; si no, null desde SQL. */
  city: string | null;
}

/** La respuesta de `get_public_availability` (y de su endpoint público). */
export interface PublicAvailability {
  owner_name: string | null;
  show_city: boolean;
  from: string;
  to: string;
  days: BusyDay[];
}

/** El enlace tal como lo ve su dueño en Ajustes. */
export interface AvailabilityShare {
  id: string;
  token: string;
  show_city: boolean;
  expires_at: string;
  created_at: string;
  /** La URL pública completa (`/public/availability/<token>`). */
  url: string;
}

export const AvailabilityShareCreateSchema = v.object({
  show_city: v.optional(v.boolean(), false),
});

export const AvailabilityShareToggleSchema = v.object({
  show_city: v.boolean(),
});

/** 24 bytes en base64 URL-safe sin relleno: 32 caracteres. */
export const AVAILABILITY_TOKEN = /^[A-Za-z0-9_-]{32}$/;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Un `YYYY-MM-DD` que existe en el calendario, o null. */
export function isoDayOrNull(value: string | null | undefined): string | null {
  if (!value || !ISO_DAY.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value ? null : value;
}

export function publicAvailabilityPath(token: string): string {
  return `/public/availability/${encodeURIComponent(token)}`;
}

export function toAvailabilityShare(
  row: { id: string; token: string; show_city?: boolean | null; expires_at: string; created_at: string },
  origin: string,
): AvailabilityShare {
  return {
    id: row.id,
    token: row.token,
    show_city: row.show_city === true,
    expires_at: row.expires_at,
    created_at: row.created_at,
    url: `${origin}${publicAvailabilityPath(row.token)}`,
  };
}

// ── Días ──────────────────────────────────────────────────────────────────

export function addDays(iso: string, n: number): string {
  const t = Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + n * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Lunes = 0 … domingo = 6. */
function weekdayMondayFirst(iso: string): number {
  return (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
}

export function busyByDate(days: readonly BusyDay[]): Map<string, BusyDay> {
  const out = new Map<string, BusyDay>();
  for (const d of days) if (d.status === 'busy') out.set(d.date, d);
  return out;
}

// ── La palabra de un día ──────────────────────────────────────────────────

export type DayStatus = 'busy' | 'free' | 'out';

export interface StatusWords {
  busy: string;
  free: string;
  /** Fuera de la ventana compartida: no se sabe. */
  out: string;
}

/** «ocupado» · «ocupado · Sevilla» · «libre». */
export function statusLabel(status: DayStatus, city: string | null, words: StatusWords): string {
  if (status === 'busy') return city ? `${words.busy} · ${city}` : words.busy;
  return status === 'free' ? words.free : words.out;
}

// ── La rejilla del mes ────────────────────────────────────────────────────

export interface YearMonth {
  year: number;
  /** 1-12. */
  month: number;
}

export interface DayCell {
  date: string;
  day: number;
  inMonth: boolean;
  status: DayStatus;
  city: string | null;
  past: boolean;
}

export function ymOf(iso: string): YearMonth {
  return { year: +iso.slice(0, 4), month: +iso.slice(5, 7) };
}

function ymKey(ym: YearMonth): number {
  return ym.year * 12 + (ym.month - 1);
}

function firstOf(ym: YearMonth): string {
  return `${ym.year}-${String(ym.month).padStart(2, '0')}-01`;
}

/**
 * Semanas de lunes a domingo que cubren el mes. Un día fuera de la ventana
 * [`from`, `to`] es `out` (no se ha compartido, no se afirma libre); dentro,
 * `busy` si llega ocupado y `free` si no. `past` marca lo anterior a hoy.
 */
export function monthGrid(
  ym: YearMonth,
  availability: Pick<PublicAvailability, 'from' | 'to' | 'days'>,
  today: string,
): DayCell[][] {
  const busy = busyByDate(availability.days);
  const first = firstOf(ym);
  const start = addDays(first, -weekdayMondayFirst(first));
  const nextFirst = firstOf(shiftMonth(ym, 1));
  const lastDay = addDays(nextFirst, -1);
  const end = addDays(lastDay, 6 - weekdayMondayFirst(lastDay));
  const weeks: DayCell[][] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    if (weekdayMondayFirst(d) === 0) weeks.push([]);
    const hit = busy.get(d);
    const inWindow = d >= availability.from && d <= availability.to;
    weeks[weeks.length - 1]!.push({
      date: d,
      day: +d.slice(8, 10),
      inMonth: d.slice(0, 7) === first.slice(0, 7),
      status: !inWindow ? 'out' : hit ? 'busy' : 'free',
      city: hit?.city ?? null,
      past: d < today,
    });
  }
  return weeks;
}

// ── Navegación entre meses ────────────────────────────────────────────────

export function shiftMonth(ym: YearMonth, delta: number): YearMonth {
  const k = ymKey(ym) + delta;
  return { year: Math.floor(k / 12), month: (k % 12) + 1 };
}

/** Los meses que toca la ventana, del primero al último. */
export function monthsInRange(from: string, to: string): YearMonth[] {
  const out: YearMonth[] = [];
  const last = ymKey(ymOf(to));
  for (let k = ymKey(ymOf(from)); k <= last; k++) out.push({ year: Math.floor(k / 12), month: (k % 12) + 1 });
  return out;
}

/** Mover `delta` meses sin salir de la ventana. */
export function clampMonth(ym: YearMonth, delta: number, from: string, to: string): YearMonth {
  const lo = ymKey(ymOf(from));
  const hi = ymKey(ymOf(to));
  const k = Math.min(hi, Math.max(lo, ymKey(ym) + delta));
  return { year: Math.floor(k / 12), month: (k % 12) + 1 };
}

export function canShift(ym: YearMonth, delta: number, from: string, to: string): boolean {
  const k = ymKey(ym) + delta;
  return k >= ymKey(ymOf(from)) && k <= ymKey(ymOf(to));
}

/** El mes que abre la página: el de hoy si cae en la ventana, si no el primero. */
export function initialMonth(from: string, to: string, today: string): YearMonth {
  return today >= from && today <= to ? ymOf(today) : ymOf(from);
}

// ── Tramos libres ─────────────────────────────────────────────────────────

export interface Stretch {
  start: string;
  end: string;
  days: number;
}

/**
 * Los tramos libres de la ventana desde `today`, de al menos `minDays`, en
 * orden. El último puede tocar el borde de la ventana: más allá no se sabe.
 */
export function freeStretches(
  availability: Pick<PublicAvailability, 'from' | 'to' | 'days'>,
  today: string,
  minDays = 1,
): Stretch[] {
  const busy = busyByDate(availability.days);
  const start = today > availability.from ? today : availability.from;
  const out: Stretch[] = [];
  let open: string | null = null;
  for (let d = start; d <= availability.to; d = addDays(d, 1)) {
    if (!busy.has(d)) {
      open ??= d;
      continue;
    }
    if (open) out.push({ start: open, end: addDays(d, -1), days: daysBetween(open, d) });
    open = null;
  }
  if (open) out.push({ start: open, end: availability.to, days: daysBetween(open, availability.to) + 1 });
  return out.filter((s) => s.days >= minDays);
}

/** «12 dic» o «12 dic – 18 dic»; el formato de un día entra de fuera. */
export function formatRange(start: string, end: string, formatDay: (iso: string) => string): string {
  return start === end ? formatDay(start) : `${formatDay(start)} – ${formatDay(end)}`;
}
