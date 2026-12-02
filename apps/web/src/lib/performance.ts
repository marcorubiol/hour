/**
 * Performance domain helpers — status → tone/label vocabulary and the
 * write contracts (ADR-043), in one place (same rationale as
 * $lib/conversation.ts).
 *
 * Tone mapping follows the show lifecycle reading documented on
 * StateBadge: proposed → neutral · holds → info · confirmed → success ·
 * invoiced → warning · paid/done → faint · cancelled → danger.
 */

import * as v from 'valibot';
import { addDaysIso } from './planner';
import { Constants, type Enums } from './db-types';
import { localeDayMonth, localeWeekdayShort, realIsoDate, realIsoInstant } from './datetime';
import { t, type Locale } from './i18n';
import { KV_KEY_MAX, KV_LINES_MAX, KV_VALUE_MAX } from './kv-lines';

export type PerformanceStatus = Enums<'performance_status'>;

export const PERFORMANCE_STATUSES = Constants.public.Enums.performance_status;

/**
 * Los estados con los que nace una función: los de después (done, invoiced,
 * paid, cancelled) se alcanzan desde la ficha. Cada uno tiene su palabra en
 * `perf.status_<estado>` (ca/es/en; lo fija `performance.test.ts`).
 */
export const PERFORMANCE_CREATE_STATUSES = [
  'proposed',
  'hold',
  'hold_1',
  'hold_2',
  'hold_3',
  'confirmed',
] as const;

/**
 * Lo que ofrece el menú de estado de la ficha (Marco, 2026-10-20): todo el
 * enum menos «facturado» y «cobrado», que son del bolo (ADR-087: el dinero
 * vive en el bolo). El enum de base de datos no cambia: una función que ya
 * los tenga los sigue leyendo con su palabra (`performanceStatusLabel`), y el
 * menú no los ofrece.
 */
export const PERFORMANCE_MENU_STATUSES = PERFORMANCE_STATUSES.filter(
  (s): s is Exclude<PerformanceStatus, 'invoiced' | 'paid'> => s !== 'invoiced' && s !== 'paid',
);

/** The tones of the one status badge (`StateBadge`, base.css `.badge--*`). */
export type StatusTone = 'neutral' | 'primary' | 'info' | 'success' | 'warning' | 'danger' | 'faint';

/* A status is a word in ink (S1, ADR-284): the usual is not a colour. An
   option says itself in its word (and the Planner's cursive «?», rule 18),
   what is over goes faint; nothing here is urgent, nothing is a clash. */
const TONES: Record<PerformanceStatus, StatusTone> = {
  proposed: 'neutral',
  hold: 'neutral',
  hold_1: 'neutral',
  hold_2: 'neutral',
  hold_3: 'neutral',
  confirmed: 'neutral',
  invoiced: 'neutral',
  done: 'faint',
  paid: 'faint',
  cancelled: 'faint',
};

export function performanceStatusTone(status: string): StatusTone {
  return TONES[status as PerformanceStatus] ?? 'neutral';
}

/**
 * The certainty grammar, and there are FOUR states (ADR-095 §0, from the
 * Planner v3 design; extends ADR-072 §5 / ADR-078). Geometry states the
 * certainty — a theme may repaint the material, never re-shape it:
 *
 *   confirmed → it IS real      · clean ground, full ink, no mark at all
 *   hold      → asked for       · grain + the word `option` + the hold chip
 *   proposed  → somebody's idea · grain + `option?`
 *   released  → WAS real        · struck through, faintest ink, `let go`
 *
 * `released` is the one that was missing, and its absence was not neutral:
 * `cancelled` was folded into `proposed`, so a date the company had confirmed
 * and then lost read as a date somebody had merely suggested. Those are
 * opposite facts. Released is kept as MEMORY — it is drawn, not dropped,
 * because a gig you let go of is the thing you most need to see when you look
 * back at the month.
 *
 * Unknown statuses read as `proposed` — never a false commitment.
 */
export type StatusFamily = 'confirmed' | 'hold' | 'proposed' | 'released';

const FAMILIES: Record<PerformanceStatus, StatusFamily> = {
  proposed: 'proposed',
  hold: 'hold',
  hold_1: 'hold',
  hold_2: 'hold',
  hold_3: 'hold',
  confirmed: 'confirmed',
  invoiced: 'confirmed',
  done: 'confirmed',
  paid: 'confirmed',
  cancelled: 'released',
};

export function performanceStatusFamily(status: string): StatusFamily {
  return FAMILIES[status as PerformanceStatus] ?? 'proposed';
}

/** hold / hold_1..3 — the statuses where a decision is still pending. */
export function isHoldStatus(status: string): boolean {
  return performanceStatusFamily(status) === 'hold';
}

/**
 * ADR-080 §2 — the standard hold-decision notice, in days before the gig.
 * `performance.hold_notice_days` NULL means "follow this default"; the
 * constant lives app-side on purpose (no DB default) so NULL keeps meaning
 * "standard" if the standard ever moves.
 */
export const HOLD_NOTICE_DEFAULT = 30;

/**
 * The decide-by day of a hold (ADR-080 §2): gig day − effective notice.
 * Derived, never stored — the queue re-reads the truth on every render.
 *
 * `startAtIso` is an ISO day or instant; its date part is the gig day
 * (string day-precision compare, same convention as $lib/planner).
 * `holdNoticeDays` NULL/undefined → HOLD_NOTICE_DEFAULT; `0` = no notice,
 * so there is no decide-by day at all → null (this hold never turns
 * urgent). Copy stays honest: "decidir abans de {decideBy(...)}".
 */
export function decideBy(
  startAtIso: string,
  holdNoticeDays: number | null | undefined,
): string | null {
  const notice = holdNoticeDays ?? HOLD_NOTICE_DEFAULT;
  if (notice === 0) return null;
  return addDaysIso(startAtIso.slice(0, 10), -notice);
}

/** Whole days from `from` to `to` (ISO days), negative when `to` is earlier. */
function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10)) -
      Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10))) /
      86_400_000,
  );
}

/**
 * The notice a hold is born with when nobody typed one (181, Neon M11). The
 * standard, unless its day has already gone: an option created 29 days out
 * read «plazo pasado» on its first render. Then halfway to the gig, so the
 * deadline is still ahead; a gig tomorrow is decided today. Never 0, which
 * means «no deadline». `undefined` = the standard holds (NULL stays NULL);
 * a gig today or past has no deadline to save.
 */
export function bornHoldNotice(gigDay: string, today: string): number | undefined {
  const left = daysBetween(today, gigDay.slice(0, 10));
  if (left <= 0 || left >= HOLD_NOTICE_DEFAULT) return undefined;
  return Math.max(1, Math.floor(left / 2));
}

/** How far a weekday still reads as «this one coming»: six days ahead. */
export const DEADLINE_WEEKDAY_DAYS = 6;

/**
 * A hold's deadline, said so it cannot be misread (Marco, 2026-10-18).
 *
 * «vence mié» was printed for a deadline three weeks out AND for one that had
 * passed eighteen days ago: a weekday is read as the coming one. So the
 * weekday only inside the next six days; further out, the date; today, «hoy»;
 * and a past deadline says what it asks for, not how long ago (Marco, 01-11:
 * «venció hace 18 días» counts a fault; «plazo pasado: confirma o libera»
 * says what to do).
 *
 * `compact` is the slip's state line (month and board cells): the verb goes,
 * and a past deadline is the two words that fit a 76px cell.
 */
export function holdDeadlineLabel(
  expires: string,
  today: string,
  locale: Locale,
  localeTag: string,
  compact = false,
): string {
  const n = daysBetween(today, expires);
  const date = () => localeDayMonth(expires, localeTag);
  if (n < 0) return t(compact ? 'planner.deadline_past_short' : 'planner.deadline_past', locale);
  if (n === 0) return t(compact ? 'planner.deadline_today_short' : 'planner.deadline_today', locale);
  const day = n <= DEADLINE_WEEKDAY_DAYS ? localeWeekdayShort(expires, localeTag) : date();
  return compact ? day : t('planner.dec_row_expires', locale, { day });
}

/**
 * A client-side `hold_notice_days` value the PATCH schema will accept —
 * THE validation rule for the field (create form and edit dialog both use
 * it; the schema below is the same rule server-side). null/undefined =
 * empty field = "standard default", always valid; otherwise an integer
 * 0..365. The native input's min/max/step are hints, not enforcement.
 */
export function isValidHoldNotice(value: number | null | undefined): boolean {
  return value == null || (Number.isInteger(value) && value >= 0 && value <= 365);
}

/**
 * UI label — holds keep their rank visible (hold 1 beats hold 3). With a
 * `locale`, the word comes from `perf.status_<estado>` (every enum value has
 * one); without it, the raw enum with spaces, for callers not yet passing a
 * locale.
 */
export function performanceStatusLabel(status: string, locale?: Locale): string {
  if (locale && (PERFORMANCE_STATUSES as readonly string[]).includes(status)) {
    return t(`perf.status_${status}`, locale);
  }
  return status.replace(/_/g, ' ');
}

/**
 * i18n key for the word on a month card's FOOT.
 *
 * Every card gets a foot on purpose: without one the confirmed card is a row
 * shorter than a hold, so the most important gig reads as the smallest thing
 * on the grid (Marco, 2026-07-19). Holds show their RANK — folding hold_1..3
 * into one family is right for the chip's SHAPE (ADR-072 §5) but loses the
 * very thing the operator decides between. Cancelled says nothing: those rows
 * are filtered out of the grid upstream.
 */
export function statusFootKey(status: string): string | null {
  switch (status) {
    case 'hold_1':
      return 'planner.hold_rank_1';
    case 'hold_2':
      return 'planner.hold_rank_2';
    case 'hold_3':
      return 'planner.hold_rank_3';
    case 'hold':
      return 'planner.hold_plain';
    case 'confirmed':
      // A FIRM SHOW SAYS NO WORD (ADR-095 §4): the clean box, the full ink and
      // the serif already say «confirmed» three times, so a fourth is noise —
      // and it was pointing at a legend key that no longer exists, because the
      // legend stopped being a per-project filter. The word survives where
      // outsiders read: the detail card and the road sheet.
      return null;
    case 'proposed':
      return 'planner.state_proposed';
    case 'invoiced':
      return 'planner.state_invoiced';
    case 'paid':
      return 'planner.state_paid';
    case 'done':
      return 'planner.state_done';
    default:
      return null;
  }
}

// Date-only contract — the one shared realIsoDate (see $lib/datetime).
const isoDateField = realIsoDate;

const countryField = v.pipe(v.string(), v.regex(/^[A-Za-z]{2}$/, 'ISO 3166 alpha-2'));

/** One of the three production jsonb columns, as `$lib/kv-lines` writes it. */
const kvColumn = v.pipe(
  // `v.record` lets an array through as an object of indices: a list is not lines.
  v.custom<Record<string, unknown>>(
    (x) => typeof x === 'object' && x !== null && !Array.isArray(x),
    'an object of lines',
  ),
  v.record(
    v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(KV_KEY_MAX)),
    v.union([
      v.pipe(v.string(), v.maxLength(KV_VALUE_MAX)),
      v.number(),
      v.boolean(),
      v.null(),
      v.array(v.unknown()),
      v.record(v.string(), v.unknown()),
    ]),
  ),
  v.check((o) => Object.keys(o).length <= KV_LINES_MAX, `at most ${KV_LINES_MAX} lines`),
);

/**
 * POST /api/performances body (ADR-043). Creation goes through the
 * `create_performance` RPC — claim-independent, permission-gated
 * server-side, slug auto-generated with collision suffixes.
 */
export const PerformanceCreateSchema = v.object({
  project_id: v.pipe(v.string(), v.uuid()),
  performed_at: isoDateField,
  venue_name: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(200)))),
  city: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(120)))),
  country: v.optional(v.nullable(countryField)),
  status: v.optional(v.picklist(PERFORMANCE_STATUSES)),
  conversation_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
  line_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
  /**
   * ADR-087 · § 37 — la función nace colgada de su trato, sin la ventana de
   * crear y después PATCH. Misma puerta que el PATCH (`edit:performance`); la
   * coherencia (bolo vivo y del mismo proyecto) la sujeta el trigger
   * `performance_guard_bolo`, que la RPC dispara al insertar: aquí no se
   * repite. Un bolo ajeno o inexistente sale 403, los dos igual.
   */
  bolo_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
  /**
   * P4 (revisión 28-11): «función 27 dic 20h» keeps its hour. The show's
   * moment (`schedule_slot` kind `start`) is written right after the row,
   * before any running-order doc exists, so the doc seeds from it.
   */
  start_at: v.optional(v.nullable(realIsoInstant)),
});

export type PerformanceCreate = v.InferOutput<typeof PerformanceCreateSchema>;

/**
 * POST /api/performances/series body (ADR-084 §1) — la tanda de varios días.
 *
 * Mismo cuerpo que crear una, con `performed_at` en plural. Deliberadamente NO
 * lleva un `from`/`to`: los días llegan **resueltos**, porque quien decide qué
 * días entran es `BlockDays` (una regla de tramo + días de la semana con
 * excepciones punzadas), y el servidor no debe re-derivar una lista que ya se
 * negoció en pantalla — sería una segunda opinión sobre el mismo cálculo.
 *
 * El tope de 92 lo repite la RPC; aquí está para dar un 400 honesto antes de
 * cruzar la red, no para ser la autoridad.
 */
export const PerformanceSeriesCreateSchema = v.object({
  project_id: v.pipe(v.string(), v.uuid()),
  performed_at: v.pipe(
    v.array(isoDateField),
    v.minLength(2, 'a series needs at least 2 days'),
    v.maxLength(92, 'a series is capped at 92 days'),
  ),
  venue_name: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(200)))),
  city: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(120)))),
  country: v.optional(v.nullable(countryField)),
  status: v.optional(v.picklist(PERFORMANCE_STATUSES)),
  conversation_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
  line_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
  /** ADR-087 · § 37 — todas las filas de la tanda cuelgan del mismo bolo. */
  bolo_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
  /** P4: each day's show hour, by day (`YYYY-MM-DD` → instant). */
  start_at: v.optional(v.nullable(v.record(isoDateField, realIsoInstant))),
});

export type PerformanceSeriesCreate = v.InferOutput<typeof PerformanceSeriesCreateSchema>;

/** ADR-226: longest «nota para quien recibe la hoja» (the column's CHECK). */
export const SHARED_NOTE_MAX = 2000;

/**
 * PATCH /api/performances/:key body. Whitelist of the operational fields
 * (status lifecycle, day, denormalized venue trio, conversation/line
 * links). NO fee columns (edit:money trigger + Money lens own the money
 * path), NO notes (the collab doc owns it, ADR-042) and NO timeslots: the
 * running order is the collab doc's too (ADR-090 P2), and the endpoint
 * refuses a body that names one of the five before it gets here.
 */
export const PerformancePatchSchema = v.object({
  status: v.optional(v.picklist(PERFORMANCE_STATUSES)),
  performed_at: v.optional(isoDateField),
  // ADR-080 §2 — hold decision notice (NULL = default 30 · 0 = none · N =
  // days before). PATCH-only on purpose: the create RPC doesn't know the
  // column, so creation sends it via a follow-up PATCH (`plan-create`).
  hold_notice_days: v.optional(
    v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(365))),
  ),
  venue_name: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(200)))),
  city: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(120)))),
  country: v.optional(v.nullable(countryField)),
  venue_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
  conversation_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
  line_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
  /**
   * ADR-087 — la costura con el dinero: de qué trato cuelga esta función.
   *
   * También en create desde § 37 (`create_performance` acepta `p_bolo_id`):
   * aquí queda para cambiar o soltar el enlace de una función que ya existe.
   * El bolo suele existir antes que la fecha, porque el trato se cierra
   * hablando (Marco, 2026-08-28).
   *
   * `null` lo suelta. La coherencia NO se valida aquí: la sujeta el trigger
   * `performance_guard_bolo` (20260828100000), porque `authenticated` ya podía
   * escribir esta columna por PostgREST y una comprobación solo en la API
   * sería una puerta con la pared abierta al lado.
   *
   * OJO, tensión conocida: la puerta de escritura es `edit:performance` pero
   * la de lectura del bolo es `read:money`, así que quien coloca fechas sin
   * leer dinero puede ENLAZAR y no VER lo enlazado. Es coherente con la
   * frontera que ya existe (el feed no proyecta `bolo_id` a propósito), pero
   * es una decisión de producto abierta, no un descuido.
   */
  bolo_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
  /**
   * ADR-226 — la nota para quien recibe la hoja (todos los enlaces). Es
   * `performance.notes` la que sigue interna y fuera de este PATCH. Vacía = null.
   */
  shared_note: v.optional(
    v.nullable(
      v.pipe(
        v.string(),
        v.trim(),
        v.maxLength(SHARED_NOTE_MAX),
        v.transform((s) => (s === '' ? null : s)),
      ),
    ),
  ),
  /**
   * ADR-226 — la persona de esta función a quien llama la sala; null = el
   * contacto público del espacio. Que sea del equipo lo comprueba el endpoint
   * (la base lo vuelve a comprobar al servir la hoja).
   */
  venue_contact_person_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
  /**
   * 217 (ADR-328) — «al aire libre» for this performance: null follows its
   * show (`project.outdoor`), true or false is the exception. `isOutdoor`
   * in `$lib/outdoor` is the one rule that reads it.
   */
  outdoor: v.optional(v.nullable(v.boolean())),
  /** 217 — where the audience looks, compass degrees from north; null = undecided. */
  audience_facing: v.optional(v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(359)))),
  // `readiness` (ADR-084 § 3) is no longer written (ADR-164 § 2): the hotel
  // is a line of `logistics` (ADR-146 § 4) and the technical rider has its
  // own place. The column is gone (95, migration 20261110100000); a client
  // that still sends it is stripped like any unknown key.
  // Logística, acogida y técnica, escritas línea a línea en «Detalles»
  // (Marco, 2026-10-20; `$lib/kv-lines`). The shape stays open (ADR-023):
  // a flat object of words, plus whatever nested value is already there,
  // which travels back untouched. `authenticated` already UPDATEs these
  // three columns; the whitelist is what was missing.
  logistics: v.optional(kvColumn),
  hospitality: v.optional(kvColumn),
  technical: v.optional(kvColumn),
});

export type PerformancePatch = v.InferOutput<typeof PerformancePatchSchema>;
