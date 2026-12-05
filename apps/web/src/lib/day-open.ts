/**
 * EL DÍA ABIERTO EN HORAS (ADR-342): lo que sale al tocar un día en el Mes, la
 * Agenda abierta, la Ruta y el Tablero. Una ficha de papel de ese día: lo del
 * día en orden de hora, de la carga a la función, en una columna de horas; el
 * choque una vez, en la fila que pisa; las puertas (la hoja de ruta, la gira)
 * en filas propias; las ausencias según la vista.
 *
 * Los puntos del día son los de Hoy (`agendaPoints`): cada momento de la
 * escaleta, cada tramo de un viaje, cada fecha a su hora. Aquí se escogen y se
 * dicen en palabras; `DayOpen.svelte` los dibuja.
 *
 * - De una función sale su llamada (el primer momento antes de su hora: la
 *   carga), tenue y sin sala, y su hora con la frase «Función en La
 *   Grainerie». El resto de la escaleta está en su hoja de ruta, a un toque;
 *   lo de después (desmontaje, fin) no sale: el día llega hasta la función.
 * - Lo que no tiene hora va al final, con su palabra en la columna de horas.
 * - El choque (el del Mes: alguien fuera o en dos sitios en una función firme)
 *   va una vez, en la primera fila de lo que pisa; la ausencia que choca no se
 *   repite como línea.
 * - Ausencias: el cierre de la compañía siempre (el rayado del Mes también se
 *   ve siempre); las de cada persona, solo si la vista las enseña.
 */
import { agendaPoints, type AgendaPoint } from '$lib/day-agenda';
import { dayWords, type DayWordsCtx } from '$lib/day-head';
import { t, tradeFor } from '$lib/i18n';
import { datePhrase, type Phrase } from '$lib/phrase';
import { performanceStatusFamily } from '$lib/performance';
import { dateStatusFamily } from '$lib/date';
import { coversDay } from '$lib/away';
import { stagePlace } from '$lib/travel-stage';
import {
  performanceSlip,
  perfWorkspaceId,
  type ClashVM,
  type DateEvent,
  type PerformanceEvent,
  type ProjectLite,
} from '$lib/month-events';
import type { PlanTour } from '$lib/tour-strip';

/** Lo que dice el choque bajo la fila que pisa: «falta Pau Serra · quién va ›». */
export interface DayOpenClash {
  key: string;
  text: string;
  /** A quién deja fuera (las caras de «Quién falta»); vacío en un cierre. */
  personIds: string[];
  /** Dónde se arregla: quién va a cada función que nombra. */
  fixes: Array<{ href: string; label: string }>;
}

export interface DayOpenRow {
  key: string;
  /** La fila de qué: la función, la fecha o el viaje. */
  refId: string;
  /** «20h30», en el registro de la casa; null sin hora. */
  at: string | null;
  /** Sin hora, la palabra que va en su sitio («todo el día», «sin hora»); null en un día libre. */
  atWord: string | null;
  /** Un momento antes de la función («Carga»): tenue, sin sala ni marca. */
  step: boolean;
  phrase: Phrase;
  /** Lo que la frase no dice: la ciudad en un día de dos, la opción y su plazo, el trayecto. */
  sub: string | null;
  /** Una opción se inclina (regla 18). */
  leans: boolean;
  project: ProjectLite | null;
  /** Una fecha o un viaje abre su ficha; una función se abre por su hoja de ruta. */
  href: string | null;
  clash: DayOpenClash | null;
}

/** Una fila de 44 px con «›»: la hoja de ruta de cada función, la gira. */
export interface DayOpenDoor {
  key: string;
  label: string;
  sub: string | null;
  href: string;
}

/** Una ausencia como la escribe la página: el nombre con su verbo y hasta cuándo, sin su nota. */
export interface DayAbsenceIn {
  key: string;
  from: string;
  to: string;
  /** «Pau Serra · no disponible», «Cerrado». */
  who: string;
  rest: string;
  tentative: boolean;
  company: boolean;
  personId: string | null;
  /** Se abre para editarla (una de un calendario sincronizado no). */
  blackoutId: string | null;
  subject: string | null;
}

export interface DayOpenVM {
  rows: DayOpenRow[];
  doors: DayOpenDoor[];
  aways: DayAbsenceIn[];
}

export interface DayOpenInput extends DayWordsCtx {
  performances: readonly PerformanceEvent[];
  dates: readonly DateEvent[];
  /** Los choques de ese día (`clashesByDay`). */
  clashes: readonly ClashVM[];
  absences: readonly DayAbsenceIn[];
  /** La vista enseña las de cada persona: la Agenda siempre (ADR-339); Mes y Tablero con «Quién falta». */
  showAbsences: boolean;
  /** La gira que lleva el día, cuando la vista no la tiene ya abierta alrededor. */
  tour: PlanTour | null;
  tourHref: string | null;
  /** «jue 17», el día corto de la Agenda. */
  shortDay: (iso: string) => string;
  /** La ficha de una fecha o un viaje (`?peek=date/…`). */
  dateHref: (id: string) => string | null;
}

/**
 * Los pasos que esperan al día (ADR-138 § 6) en su ficha: hasta tres, todos;
 * con más, los dos primeros (vienen por urgencia) y «N pasos más», que lleva al
 * día entero. La nota del día no se entierra bajo una lista (revisión 234, B1).
 */
export function dayStepsShown<T>(steps: readonly T[]): { shown: T[]; more: number } {
  return steps.length <= 3 ? { shown: [...steps], more: 0 } : { shown: steps.slice(0, 2), more: steps.length - 2 };
}

const cap = (s: string) => (s ? s[0]!.toLocaleUpperCase() + s.slice(1) : s);
const clean = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

/** El choque que se dice siempre (ADR-332 § 6, `firmClash`): alguien fuera o en dos sitios, en algo firme. */
function firm(c: ClashVM, confirmed: (id: string) => boolean): boolean {
  return (c.severity === 'people' || c.severity === 'blackout') && c.event_ids.some(confirmed);
}

export function dayOpen(o: DayOpenInput): DayOpenVM {
  const { locale, day } = o;
  const w = dayWords(o);
  const perfById = new Map(o.performances.map((p) => [p.id, p]));
  const dateById = new Map(o.dates.map((d) => [d.id, d]));
  const points = agendaPoints({ performances: o.performances, dates: o.dates, viewerTz: o.viewerTz, axis: null, me: null }, day);

  /* De cada función, su llamada (el primer momento antes de su hora: cuándo
     hay que estar) y su hora. El resto de la escaleta vive en su hoja de ruta,
     a un toque; lo de después de la función, fuera. */
  const ownOf = new Map<string, AgendaPoint>();
  const callOf = new Map<string, AgendaPoint>();
  for (const p of points) if (p.ref.of === 'performance' && p.own && !ownOf.has(p.ref.id)) ownOf.set(p.ref.id, p);
  for (const p of points) {
    const own = ownOf.get(p.ref.id);
    if (p.ref.of !== 'performance' || p.own || !own?.at || !p.at || p.from >= own.from) continue;
    const seen = callOf.get(p.ref.id);
    if (!seen || p.from < seen.from) callOf.set(p.ref.id, p);
  }
  const kept = points.filter((p) => p.ref.of !== 'performance' || p.own || callOf.get(p.ref.id) === p);

  /* La ciudad solo se dice cuando el día tiene dos: con una, la dice la tira de arriba. */
  const cityOf = (p: AgendaPoint): string | null => {
    if (p.ref.of === 'performance') return clean((p.ref.row as PerformanceEvent).city);
    if (p.what.of === 'stage') return null;
    return clean((p.ref.row as DateEvent).city);
  };
  const cities = new Set(kept.filter((p) => !(p.ref.of === 'performance' && !p.own)).flatMap((p) => cityOf(p)?.toLocaleLowerCase() ?? []));
  const twoCities = cities.size > 1;

  const rows: DayOpenRow[] = kept.map((p) => {
    const at = p.at ? w.hour(p.at, p.tz) : null;
    const leans = Boolean(p.ref.tentative);
    if (p.ref.of === 'performance') {
      const perf = p.ref.row as PerformanceEvent;
      if (!p.own) {
        return { key: p.key, refId: perf.id, at, atWord: null, step: true, phrase: { kind: cap(w.word(p)), place: null }, sub: null, leans, project: null, href: null, clash: null };
      }
      const venue = clean(perf.venue?.name) ?? clean(perf.venue_name);
      const city = clean(perf.city);
      const say = (k: string) => t(k, locale, undefined, tradeFor(perfWorkspaceId(perf)));
      const place = venue ?? city;
      const customLabel = p.what.of === 'moment' ? clean(p.what.label) : null;
      return {
        key: p.key,
        refId: perf.id,
        at,
        atWord: at ? null : t('planner.no_hour', locale),
        step: false,
        phrase: place ? { kind: say('phrase.show'), place } : { kind: cap(customLabel ?? say('planner.kind_show')), place: null },
        sub: [place && customLabel ? cap(customLabel) : null, twoCities && venue && city ? city : null, w.holdLabel(p, o.day)].filter(Boolean).join(' · ') || null,
        leans,
        project: perf.project ?? null,
        href: null,
        clash: null,
      };
    }
    const d = p.ref.row as DateEvent;
    if (p.what.of === 'stage') {
      const s = p.what.stage;
      const to = clean(s.to_place) ?? clean(s.to_city);
      const mode = cap(t(`planner.mode_${p.what.mode}`, locale));
      return {
        key: p.key,
        refId: d.id,
        at,
        atWord: null,
        step: false,
        phrase: to ? { kind: `${mode} ${t('planner.slip_to', locale)}`, place: to } : { kind: mode, place: null },
        // Where from and when it gets there: where to is the phrase.
        sub:
          [
            stagePlace(s.from_city, s.from_place) ? t('planner.day_leg_from', locale, { place: stagePlace(s.from_city, s.from_place)! }) : null,
            s.arrive_at
              ? t((s as { arrive_estimated?: boolean }).arrive_estimated ? 'departure.arrives_about' : 'ahora.arrives', locale, { time: w.hour(s.arrive_at, s.arrive_tz ?? p.tz) })
              : null,
          ]
            .filter(Boolean)
            .join(' · ') || null,
        leans,
        project: d.project ?? null,
        href: o.dateHref(d.id),
        clash: null,
      };
    }
    const phrase = datePhrase(d, (k) => t(k, locale, undefined, tradeFor(d.project?.workspace_id ?? null)));
    const venue = clean(d.venue_name);
    // What somebody wrote is said: a rehearsal named «Pasada técnica» keeps its name under the phrase.
    const said = `${phrase.kind} ${phrase.place ?? ''}`.toLocaleLowerCase();
    const title = clean(d.title) ?? clean(d.label);
    return {
      key: p.key,
      refId: d.id,
      at,
      atWord: at || d.kind === 'day_off' ? null : t(p.pending ? 'planner.no_hour' : 'planner.all_day', locale),
      step: false,
      phrase,
      sub:
        [
          title && !said.includes(title.toLocaleLowerCase()) ? title : null,
          venue && !said.includes(venue.toLocaleLowerCase()) && !(title ?? '').toLocaleLowerCase().includes(venue.toLocaleLowerCase()) ? venue : null,
          twoCities && phrase.place !== clean(d.city) ? clean(d.city) : null,
        ]
          .filter(Boolean)
          .join(' · ') || null,
      leans,
      project: d.project ?? null,
      href: o.dateHref(d.id),
      clash: null,
    };
  });
  // Por hora; lo que no la tiene, al final (ADR-247: no dice nada de lo que hay encima).
  const fromOf = new Map(kept.map((p) => [p.key, p.from]));
  rows.sort((a, b) => Number(a.at === null) - Number(b.at === null) || fromOf.get(a.key)! - fromOf.get(b.key)!);

  /* EL CHOQUE, UNA VEZ: en la primera fila de lo que pisa (la función, no su carga). */
  const confirmed = (id: string) => {
    const p = perfById.get(id);
    if (p) return performanceStatusFamily(p.status) === 'confirmed';
    const d = dateById.get(id);
    return d ? dateStatusFamily(d.status) === 'confirmed' : false;
  };
  const said = new Set<string>();
  const clashed: ClashVM[] = [];
  for (const c of o.clashes) {
    if (!firm(c, confirmed)) continue;
    const row = rows.find((r) => !r.step && !r.clash && c.event_ids.includes(r.refId));
    if (!row) continue;
    const text = c.severity === 'people'
      ? t('planner.agenda_clash_two', locale, { who: c.who ?? '' })
      : c.company
        ? cap(t('planner.bar_closed', locale))
        : c.who
          ? t('planner.agenda_clash_out', locale, { who: c.who })
          : c.body;
    if (said.has(text)) continue;
    said.add(text);
    clashed.push(c);
    const perfs = c.event_ids.flatMap((id) => perfById.get(id) ?? []).filter((p) => p.slug && o.slipCtx.workspaceSlugById.get(perfWorkspaceId(p) ?? ''));
    row.clash = {
      key: `x:${row.key}`,
      text,
      personIds: c.company ? [] : (c.person_ids ?? []),
      fixes: perfs.map((p) => ({
        href: `/app/${o.slipCtx.workspaceSlugById.get(perfWorkspaceId(p) ?? '')}/performance/${p.slug}#who-goes`,
        label: perfs.length > 1 ? t('planner.clash_fix', locale, { name: performanceSlip(p, o.slipCtx).name }) : t('planner.day_who_goes', locale),
      })),
    };
  }

  /* LAS PUERTAS: la hoja de ruta de cada función (su pase, ADR-233) y la gira. */
  const doors: DayOpenDoor[] = [];
  const seenPerfs = new Set<string>();
  const perfRows = rows.filter((r) => {
    if (r.step || !perfById.has(r.refId) || seenPerfs.has(r.refId)) return false;
    seenPerfs.add(r.refId);
    return true;
  });
  for (const r of perfRows) {
    const perf = perfById.get(r.refId)!;
    const href = performanceSlip(perf, o.slipCtx).href;
    if (!href) continue;
    // What the day does not show of its running order, the road sheet says it keeps (revisión 234, B1).
    const more = points.filter((p) => p.ref.of === 'performance' && p.ref.id === perf.id && !kept.includes(p)).length;
    const sub = [perfRows.length > 1 ? r.phrase.place : null, more > 0 ? t(more === 1 ? 'planner.day_moments_more_one' : 'planner.day_moments_more_n', locale, { n: more }) : null];
    doors.push({ key: `rs:${perf.id}`, label: t('roadsheet.title', locale), sub: sub.filter(Boolean).join(' · ') || null, href });
  }
  if (o.tour && o.tourHref) {
    const label = o.tour.key.startsWith('line:') && o.tour.name ? o.tour.name : t('planner.day_tour_of', locale, { cities: o.tour.cities.join(', ') });
    doors.push({
      key: `tour:${o.tour.key}`,
      label,
      sub: o.tour.first === o.tour.last ? o.shortDay(o.tour.first) : t('planner.agenda_range', locale, { from: o.shortDay(o.tour.first), to: o.shortDay(o.tour.last) }),
      href: o.tourHref,
    });
  }

  /* LAS AUSENCIAS: el cierre siempre; las personas según la vista; la que choca no se repite. */
  const outPeople = new Set(clashed.flatMap((c) => (c.company ? [] : (c.person_ids ?? []))));
  const closedSaid = clashed.some((c) => c.company);
  const aways = o.absences.filter((a) => {
    if (!coversDay(day, a.from, a.to)) return false;
    if (a.company) return !closedSaid;
    if (!o.showAbsences) return false;
    return !(a.personId && outPeople.has(a.personId));
  });

  return { rows, doors, aways };
}
