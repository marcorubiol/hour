<script lang="ts">
  /**
   * Añadir al plan: el alta rápida (ADR-139 p3 A).
   *
   * Un título grande sin caja y, debajo, las propiedades como fichas en una
   * fila: tipo, de quién (proyecto, o persona en una indisponibilidad),
   * cuándo, dónde, la certeza y «más». Cada ficha dice su valor y, pulsada,
   * abre debajo su bloque del esqueleto común Qué · Cuándo · Dónde · Más, el
   * mismo para los ocho tipos (`skeletonFor`): el tipo cambia líneas dentro de
   * un bloque, nunca el orden.
   *
   * DEDUCIR ANTES DE PREGUNTAR: el proyecto sale del ámbito fijado (o del
   * único, o del último usado), el día de la vista (`defaultCreateDay`, lo
   * pasa el Planner), el bolo único propone la sala y la ciudad de la función,
   * el viaje busca su función cercana para el destino y la dirección, y la
   * indisponibilidad propone a quien la marca. Lo deducido solo llena lo vacío.
   *
   * LA LÍNEA ENTIENDE TEXTO (ADR-139 § 3, `quick-line`): «ensayo jue 10-14
   * Mercat» rellena tipo, día, hora y lugar mientras se escribe; lo leído se
   * subraya suave en el título y se anuncia, sin mover el foco; lo que no se
   * reconoce es el título. Una ficha corregida a mano ya no la toca el texto
   * (`touched`), y borrar la palabra devuelve lo que había (`lineBase`).
   *
   * GUARDAR (p7): nada se escribe hasta «Añadir» (o ⌘↵, o Enter en el título).
   * Al crear, el diálogo se cierra y te quedas en el Planner, con un aviso que
   * deja deshacer (y abrir la ficha de una función). Cerrar no tira lo escrito:
   * el borrador vuelve al reabrir, con «Descartar borrador» a la vista.
   *
   * Hora escrita = hora local del espacio del proyecto (ADR-078 §11), y la
   * línea bajo la hora lo dice. Las escrituras son las de siempre
   * (`plan-create`): ninguna migración detrás.
   */
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { tick, untrack } from 'svelte';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { ApiError, fetchJSON } from '$lib/api';
  import Button from '../Button.svelte';
  import Dialog from '../Dialog.svelte';
  import Field from '../Field.svelte';
  import Input from '../Input.svelte';
  import Segmented from '../Segmented.svelte';
  import Select from '../Select.svelte';
  import BlockDays from '../BlockDays.svelte';
  import { addToast } from '../Toast.svelte';
  import { openPeek } from '$lib/peek.svelte';
  import { toastCreated } from '$lib/created';
  import { markFresh } from '$lib/fresh.svelte';
  import { dayKeyInTz } from '$lib/planner';
  import { dayMonthYear, dualTime, viewerTimeZone } from '$lib/datetime';
  import { BLOCK_MAX_DAYS } from '$lib/block';
  import { appLocale, appLocaleTag, t, voiceFor } from '$lib/i18n';
  import {
    activeProjectsQueryOptions,
    allLinesQueryOptions,
    meQueryOptions,
    teamQueryOptions,
    workspacesQueryOptions,
  } from '$lib/nav-queries';
  import { boloDefault, boloOptions, boloPrefill, booksHref, type BoloLite } from '$lib/bolo-pick';
  import { moneyAccessQueryOptions, projectBolosQueryOptions } from '$lib/bolo-queries';
  import { lensOn } from '$lib/lenses.svelte';
  import { usePins } from '$lib/stores/pins.svelte';
  import { HOLD_NOTICE_DEFAULT, bornHoldNotice } from '$lib/performance';
  import { TRAVEL_DIRECTIONS, invalidateDateFeeds, type TravelDirection } from '$lib/date';
  import { spaceName } from '$lib/utils/identity';
  import {
    createAvailability,
    createDates,
    createPerformances,
    invalidatePerformanceFeeds,
    undoAvailability,
    undoDates,
    undoPerformances,
    type CreatedPerformance,
  } from '$lib/plan-create';
  import {
    CERTAINTIES,
    QUICK_MORE,
    QUICK_PRIMARY,
    TYPE_LABEL_KEYS,
    afterCreate,
    availabilityBody,
    dateBody,
    deducePerson,
    deduceProject,
    isCompanyDay,
    clashNote,
    type ClashBlock,
    deduceTrip,
    deduceWorkspace,
    draftWritten,
    fillEmpty,
    freshDraft,
    performanceBody,
    planWhen,
    skeletonFor,
    switchType,
    whenLabel,
    type Draft,
    type NearPerformance,
    type QuickType,
    type When,
  } from '$lib/quick-add';
  import {
    NO_HAND,
    applyLine,
    lineSummary,
    parseLine,
    type KnownPlace,
    type LineBase,
    type LineHand,
    type LineParse,
  } from '$lib/quick-line';

  interface Props {
    open?: boolean;
    /** The day of the door (a cell's «+») or of the view (`defaultCreateDay`). */
    presetDate?: string | null;
    /** The pinned scope's project (and line), which always wins. */
    presetProjectId?: string | null;
    presetLineId?: string | null;
    /** The bolo it hangs from (a bolo's «+ función» or «Añadir ida/vuelta»):
        proposed over the one-open-bolo guess, and it brings its venue and city. */
    presetBoloId?: string | null;
    /** ADR-244: pre-filled trip direction and endpoints. */
    presetTravelDirection?: TravelDirection | null;
    presetOriginCity?: string | null;
    presetDestinationCity?: string | null;
    /** Open on this type (the toolbar's «unavailable» door). */
    presetType?: QuickType | null;
    /** Typed in ⌘K: it is the title, over a leftover draft's. */
    presetTitle?: string | null;
    /** The pinned scope's one space, for an unavailability. */
    presetWorkspaceId?: string | null;
    /** The availability and team feeds answer: an unavailability can be
        written. Without them the type stays, said, but cannot be picked. */
    canUnavailable?: boolean;
    /** «Abrir» on the notice after a performance: its page. */
    onOpenPerformance?: (perf: CreatedPerformance) => void;
  }

  let {
    open = $bindable(false),
    presetDate = null,
    presetProjectId = null,
    presetLineId = null,
    presetBoloId = null,
    presetTravelDirection = null,
    presetOriginCity = null,
    presetDestinationCity = null,
    presetType = null,
    presetTitle = null,
    presetWorkspaceId = null,
    canUnavailable = true,
    onOpenPerformance,
  }: Props = $props();

  const locale = appLocale();
  const tag = appLocaleTag();
  const viewerTz = viewerTimeZone();
  const queryClient = useQueryClient();
  const uid = $props.id();
  const LAST_PROJECT_KEY = 'zerotour.quick-add.project';

  const todayIso = () => dayKeyInTz(new Date().toISOString(), viewerTz);

  /** THE DRAFT: one object, kept across a close (ADR-139 p7, «aquí sí»). */
  let d = $state<Draft>(freshDraft(todayIso()));
  /** What the person set by hand, so a deduction (the text's included)
      never overwrites it. */
  const handFresh = () => ({ ...NO_HAND, person: false });
  let touched = $state(handFresh());
  /** What each chip held before the text wrote it (`applyLine`): deleting
      the word gives it back. Plain on purpose: the line's effect writes it. */
  let lineBase: LineBase = {};
  /** A deduction runs once per what it reads. */
  let seeded = $state({ bolo: '', trip: '', person: '' });

  type Panel = 'type' | 'owner' | 'when' | 'where' | 'more';
  let panel = $state<Panel | null>(null);
  /** The person tried to save: now the span's limit and the errors speak. */
  let checked = $state(false);
  let errors = $state<Partial<Record<'title' | 'project' | 'workspace' | 'day' | 'until' | 'end' | 'repeat', string>>>({});

  let sk = $derived(skeletonFor(d.type));
  /** Something was typed or picked here since the draft began: a guess
      (the trip's city, the bolo's venue) alone is not a draft. */
  let typed = $state(false);
  let written = $derived(typed && draftWritten(d));

  // ── Data ───────────────────────────────────────────────────────────────
  const workspacesQuery = createQuery(workspacesQueryOptions());
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  const linesQuery = createQuery(allLinesQueryOptions());
  const meQuery = createQuery(meQueryOptions());

  let workspaces = $derived($workspacesQuery.data?.items ?? []);
  let projects = $derived($projectsQuery.data?.items ?? []);
  let project = $derived(projects.find((p) => p.id === d.project) ?? null);
  /** The trade of the space this writes to (tarea 142): the project's, or
      the unavailability's; the screen's voice until one is chosen. */
  let voice = $derived(voiceFor(project?.workspace_id ?? d.workspace));
  const tr = (key: string, params?: Record<string, string | number>) => t(key, locale, params, voice);
  let projectOptions = $derived(projects.map((p) => ({ value: p.id, label: p.name })));
  let projectLines = $derived(($linesQuery.data?.items ?? []).filter((l) => l.project?.id === d.project));
  let lineOptions = $derived([
    { value: '', label: tr('create.line_none') },
    ...projectLines.map((l) => ({ value: l.id, label: l.name })),
  ]);
  let showLine = $derived(sk.more.line && !presetLineId && projectLines.length > 0);

  /** The clock an hour is typed in: the project's space (ADR-078 §11). */
  let entryTz = $derived(
    workspaces.find((w) => w.id === (project?.workspace_id ?? d.workspace))?.timezone || viewerTz,
  );
  /** Said only when the space's clock is not yours (ADR-154, `dualTime`'s test). */
  let timeHint = $derived(
    dualTime(new Date().toISOString(), entryTz, viewerTz).secondary !== null ? tr('create.time_hint_tz', { tz: entryTz }) : undefined,
  );

  // The team, for an unavailability: who can be marked (cast ∪ crew).
  const teamQuery = createQuery(
    ownedStore(() =>
      teamQueryOptions(
        workspaces.map((w) => w.id),
        { enabled: open && d.type === 'unavailable' },
      ),
    ),
  );
  let teamOfSpace = $derived(($teamQuery.data?.items ?? []).filter((m) => m.workspace_id === d.workspace));
  let workspaceOptions = $derived(workspaces.map((w) => ({ value: w.id, label: spaceName(w.name) })));
  let personOptions = $derived([
    { value: '', label: tr('blackout.person_company') },
    ...teamOfSpace.map((m) => ({ value: m.person_id, label: m.full_name })),
  ]);

  // The project's performances: a trip's destination, a date's link, and
  // the venues and cities the line recognises.
  const nearQuery = createQuery(
    ownedStore(() => {
      const id = d.project;
      return {
        queryKey: ['project-performances', id] as const,
        enabled: open && Boolean(id) && d.type !== 'unavailable',
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          fetchJSON<{ items: NearPerformance[] }>(`/api/performances?project_ids=${id}&status=any&limit=200`, signal),
      };
    }),
  );
  let nearPerfs = $derived($nearQuery.data?.items ?? []);
  let attachOptions = $derived([
    { value: '', label: tr('create.attach_none') },
    ...nearPerfs.map((p) => ({
      value: p.id,
      label: `${dayMonthYear(p.performed_at)} · ${p.venue_name ?? p.city ?? '—'}`,
    })),
  ]);
  let showAttach = $derived(sk.more.attach && nearPerfs.length > 0);

  // A performance or a trip hangs from its deal (ADR-087, ADR-242): the bolos of the project.
  const bolosQuery = createQuery(
    ownedStore(() => projectBolosQueryOptions(d.project, open && (d.type === 'performance' || d.type === 'travel_day'))),
  );
  let bolos = $derived<BoloLite[]>($bolosQuery.data?.items ?? []);
  let bolosOpts = $derived(boloOptions(bolos, locale, d.bolo || null, voice));
  let showBolo = $derived(sk.more.bolo && bolosOpts.length > 1);
  // A project without bolos: the feed alone cannot tell «none» from «not
  // yours», so only then is money access asked, and only who reads money
  // sees the field, off, saying so and where a bolo is made (Cuentas, in
  // another tab: the half-written add is not lost).
  const accessQuery = createQuery(
    ownedStore(() =>
      moneyAccessQueryOptions(
        d.project,
        open && (d.type === 'performance' || d.type === 'travel_day') && $bolosQuery.isSuccess && bolos.length === 0,
      ),
    ),
  );
  let showBoloEmpty = $derived(
    sk.more.bolo && !showBolo && $bolosQuery.isSuccess && $accessQuery.data?.read_money === true,
  );
  const pins = usePins();
  let booksHere = $derived({
    pins: pins.pins,
    workspaceSlug: workspaces.find((w) => w.id === project?.workspace_id)?.slug ?? null,
  });

  // «Otros»: its labels are the space's own usage (ADR-078 §8).
  const labelsQuery = createQuery(
    ownedStore(() => {
      const ws = project?.workspace_id ?? '';
      return {
        queryKey: ['date-labels', ws] as const,
        enabled: open && d.type === 'other' && Boolean(ws),
        queryFn: async ({ signal }: { signal: AbortSignal }) => {
          try {
            return await fetchJSON<{ labels: string[] }>(`/api/dates/labels?workspace_ids=${ws}`, signal);
          } catch (err) {
            if (err instanceof Error && err.message === 'Unauthorized') throw err;
            return { labels: [] as string[] };
          }
        },
      };
    }),
  );
  let labelSuggestions = $derived($labelsQuery.data?.labels ?? []);

  // ── Opening: a fresh draft, or the one that was left ────────────────────
  function lastProject(): string | null {
    try {
      return localStorage.getItem(LAST_PROJECT_KEY);
    } catch {
      return null;
    }
  }
  function rememberProject(id: string) {
    try {
      localStorage.setItem(LAST_PROJECT_KEY, id);
    } catch {
      /* a private window: the next add asks again */
    }
  }

  let wasOpen = false;
  $effect(() => {
    if (open && !wasOpen) {
      if (!(typed && draftWritten(d))) {
        d = freshDraft(presetDate ?? todayIso(), presetType ?? 'performance');
        touched = handFresh();
        lineBase = {};
        seeded = { bolo: '', trip: '', person: '' };
        typed = false;
      } else {
        if (presetType && presetType !== d.type) d = switchType(d, presetType);
        if (!touched.day && presetDate) d.when.day = presetDate;
      }
      // The pinned scope says whose this is, draft or not: a leftover project
      // must never put a date into another scope (review 2026-07-12).
      if (presetProjectId) {
        d.project = presetProjectId;
        d.line = presetLineId ?? '';
      }
      // A bolo's door says which deal: it is proposed again, over a draft's.
      if (presetBoloId) {
        d.bolo = presetType === 'travel_day' ? presetBoloId : '';
        seeded.bolo = '';
      }
      // ADR-244: «Añadir ida» / «Añadir vuelta» from a bolo or performance pass
      // seeds direction and the venue city (destination for outbound, origin for return).
      if (presetType === 'travel_day' && (presetTravelDirection || presetOriginCity !== null || presetDestinationCity !== null)) {
        if (presetTravelDirection) {
          d.direction = presetTravelDirection;
          touched.direction = true;
        }
        if (presetOriginCity !== null) {
          d.origin = presetOriginCity;
          touched.origin = true;
        }
        if (presetDestinationCity !== null) {
          d.city = presetDestinationCity;
          touched.city = true;
        }
        seeded.trip = `${d.project}|${d.when.day}`;
      }
      // What was typed to ask for this is written, not deduced: it wins, and
      // it is a draft from now on.
      if (presetTitle?.trim()) {
        d.said = presetTitle.trim();
        typed = true;
      }
      panel = null;
      checked = false;
      errors = {};
    }
    wasOpen = open;
  });

  /** A day off's spaces: those with a show to hang the row from (Neon B6). */
  let companySpaceOptions = $derived(
    workspaces.filter((w) => projects.some((p) => p.workspace_id === w.id)).map((w) => ({ value: w.id, label: spaceName(w.name) })),
  );
  let companySpace = $state('');
  $effect(() => {
    companySpace = project?.workspace_id ?? '';
  });
  function pickCompanySpace() {
    const first = projects.find((p) => p.workspace_id === companySpace);
    if (!first) return;
    d.project = first.id;
    companyProject = first.id;
  }
  /** The project a day off took by itself, not chosen by anybody (review 7). */
  let companyProject = $state('');
  // The project, once the list is there: deduce, never overwrite. A space in
  // scope with one active project is that one (neon A8).
  $effect(() => {
    if (!open || d.project || projects.length === 0) return;
    const here = projects.filter((p) => p.workspace_id === presetWorkspaceId);
    const ids = (here.length > 0 ? here : projects).map((p) => p.id);
    const deduced = deduceProject({ preset: presetProjectId, projectIds: ids, last: lastProject() });
    if (deduced) d.project = deduced;
    else if (isCompanyDay(d.type) && ids[0]) {
      d.project = ids[0];
      companyProject = ids[0];
    }
  });
  /* The project a day off took by itself is the day off's (review 7):
     leaving that type gives it back, so a function still asks for its show. */
  $effect(() => {
    if (!companyProject) return;
    if (d.project !== companyProject) companyProject = '';
    else if (!isCompanyDay(d.type)) {
      d.project = '';
      companyProject = '';
    }
  });

  // An unavailability: its space (the project's, the scope's, the only one)
  // and its person (whoever marks it, if on that team).
  $effect(() => {
    if (!open || d.type !== 'unavailable') return;
    const ws = deduceWorkspace({
      projectWorkspace: project?.workspace_id ?? null,
      preset: presetWorkspaceId,
      workspaceIds: workspaces.map((w) => w.id),
    });
    if (!d.workspace && ws) d.workspace = ws;
  });
  $effect(() => {
    if (!open || d.type !== 'unavailable' || touched.person || !$teamQuery.isSuccess) return;
    if (seeded.person === d.workspace) return;
    seeded.person = d.workspace;
    d.person = deducePerson($meQuery.data?.person_id ?? null, teamOfSpace, d.workspace);
  });

  // A performance: one open bolo is proposed, and brings its venue and city.
  // A trip: only takes an explicit presetBoloId (never guesses on create).
  $effect(() => {
    if (!open || (d.type !== 'performance' && d.type !== 'travel_day') || !d.project || !$bolosQuery.isSuccess) return;
    const key = `${d.type}|${d.project}|${presetBoloId ?? ''}`;
    if (seeded.bolo === key) return;
    seeded.bolo = key;
    if (d.type === 'performance') {
      d.bolo = presetBoloId && bolos.some((b) => b.id === presetBoloId) ? presetBoloId : boloDefault(bolos);
      if (d.bolo) pickBolo(d.bolo);
    } else if (presetBoloId && bolos.some((b) => b.id === presetBoloId)) {
      d.bolo = presetBoloId;
    }
  });

  function pickBolo(id: string) {
    // The venue goes into the line, where a performance's venue is written;
    // the line reads it back as the title.
    const filled = boloPrefill(
      bolos.find((b) => b.id === id),
      { venue: d.said, city: d.city },
    );
    d.said = filled.venue;
    d.city = filled.city;
  }

  // A trip goes to a performance or comes back from one: the nearest says
  // where to, and which way. Again whenever the day or the project moves.
  let tripGuess = $derived(d.type === 'travel_day' ? deduceTrip(d.when.day, nearPerfs) : null);
  /** What the last guess wrote into the trip's fields. */
  let tripFilled = { origin: '', city: '', performance: '' };
  $effect(() => {
    if (!open || d.type !== 'travel_day' || !$nearQuery.isSuccess) return;
    const key = `${d.project}|${d.when.day}`;
    if (seeded.trip === key) return;
    seeded.trip = key;
    // A GUESS IS NOT A CHOICE (Neon M6): what the last guess filled, and
    // nobody has changed since, gives way to the new day's guess (or goes,
    // with no guess); only what was typed stays.
    const keep = (k: 'origin' | 'city' | 'performance') => (d[k] === tripFilled[k] ? '' : d[k]);
    const filled = fillEmpty(
      { origin: keep('origin'), city: keep('city'), performance: keep('performance') },
      tripGuess ? { origin: tripGuess.origin, city: tripGuess.destination, performance: tripGuess.performance_id } : {},
    );
    tripFilled = {
      origin: filled.origin !== keep('origin') ? filled.origin : '',
      city: filled.city !== keep('city') ? filled.city : '',
      performance: filled.performance !== keep('performance') ? filled.performance : '',
    };
    d.origin = filled.origin;
    d.city = filled.city;
    d.performance = filled.performance;
    if (tripGuess && !touched.direction) d.direction = tripGuess.direction;
  });
  let tripHint = $derived.by(() => {
    if (!tripGuess || d.performance !== tripGuess.performance_id) return '';
    const p = nearPerfs.find((x) => x.id === tripGuess!.performance_id);
    if (!p?.city) return '';
    const key = tripGuess.direction === 'return' ? 'qa.trip_hint_return' : 'qa.trip_hint';
    return tr(key, { day: dayMonthYear(p.performed_at), city: p.city });
  });

  /** A date linked to a performance takes its city, if it has none. */
  function pickAttach(id: string) {
    const p = nearPerfs.find((x) => x.id === id);
    if (p?.city && !d.city.trim()) d.city = p.city;
  }

  // ── The line reads text (ADR-139 § 3, `quick-line`) ─────────────────────
  /** The venues and cities already loaded here: the project's performances
      and its bolos. Nothing is fetched for the line. */
  let knownPlaces = $derived.by<KnownPlace[]>(() => {
    const seen = new Set<string>();
    const out: KnownPlace[] = [];
    for (const p of [...nearPerfs, ...bolos]) {
      const key = `${p.venue_name ?? ''}|${p.city ?? ''}`;
      if ((!p.venue_name && !p.city) || seen.has(key)) continue;
      seen.add(key);
      out.push({ venue: p.venue_name, city: p.city });
    }
    return out;
  });

  /** The last reading, with the text it read (the marks are positions). */
  let reading = $state<{ text: string; p: LineParse } | null>(null);

  /** Only what changed: a whole new draft each keystroke would re-run
      everything that reads it. A new type is a new draft (`switchType`). */
  function patchDraft(next: Draft) {
    if (next.type !== d.type) {
      d = next;
      return;
    }
    const top = d as unknown as Record<string, unknown>;
    for (const [k, v] of Object.entries(next)) {
      if (k !== 'when' && top[k] !== v) top[k] = v;
    }
    const when = d.when as unknown as Record<string, unknown>;
    for (const k of ['day', 'until', 'until_on', 'timed', 'start', 'end'] as const satisfies readonly (keyof When)[]) {
      if (when[k] !== next.when[k]) when[k] = next.when[k];
    }
  }

  $effect(() => {
    if (!open) return;
    const said = d.said;
    const places = knownPlaces;
    const hand: LineHand = {
      type: touched.type,
      day: touched.day,
      time: touched.time,
      venue: touched.venue,
      city: touched.city,
      origin: touched.origin,
      direction: touched.direction,
    };
    const allowUnavailable = canUnavailable;
    untrack(() => {
      const read = (keepType: boolean) =>
        parseLine(said, {
          now: new Date(),
          tz: viewerTz,
          type: hand.type ? d.type : (lineBase.type ?? d.type),
          places,
          keep: { type: keepType, place: hand.venue || hand.city || hand.origin },
        });
      let p = read(hand.type);
      // A type that cannot be picked here is not read either: its words stay.
      if (p.type === 'unavailable' && !allowUnavailable) p = read(true);
      reading = { text: said, p };
      const r = applyLine($state.snapshot(d) as Draft, p, hand, lineBase);
      lineBase = r.base;
      patchDraft(r.draft);
    });
  });

  /** The title cut into plain and recognised pieces, for the marks. */
  let saidPieces = $derived.by(() => {
    const text = d.said;
    if (!reading || reading.text !== text) return [{ text, kind: null }];
    const out: Array<{ text: string; kind: string | null }> = [];
    let at = 0;
    for (const m of reading.p.marks) {
      if (m.from > at) out.push({ text: text.slice(at, m.from), kind: null });
      out.push({ text: text.slice(m.from, m.to), kind: m.kind });
      at = m.to;
    }
    if (at < text.length) out.push({ text: text.slice(at), kind: null });
    return out;
  });
  let saidEl: HTMLDivElement | undefined = $state();
  let titleEl: HTMLInputElement | undefined = $state();
  /** The marks scroll with the text when it is longer than the line. */
  function syncSaid() {
    if (saidEl && titleEl) saidEl.scrollLeft = titleEl.scrollLeft;
  }
  $effect(() => {
    void saidPieces;
    void tick().then(syncSaid);
  });

  // ── The chips ──────────────────────────────────────────────────────────
  let typeLabel = $derived(tr(TYPE_LABEL_KEYS[d.type]));
  let ownerLabel = $derived.by(() => {
    if (sk.owner === 'person') {
      const who = d.person ? teamOfSpace.find((m) => m.person_id === d.person)?.full_name : null;
      const name = who ?? tr('blackout.person_company');
      const ws = workspaces.length > 1 ? workspaces.find((w) => w.id === d.workspace) : null;
      return ws ? `${name} · ${spaceName(ws.name)}` : name;
    }
    // A day off is the company's (P8): the chip names the space, not a show.
    if (isCompanyDay(d.type) && project) {
      const ws = workspaces.find((w) => w.id === project.workspace_id);
      return ws ? spaceName(ws.name) : project.name;
    }
    return project?.name ?? '';
  });
  let whenText = $derived(whenLabel(d.type, d.when, tag, tr('block.days_unit')));
  let whereText = $derived.by(() => {
    if (sk.where === 'trip') {
      if (!d.origin.trim() && !d.city.trim()) return '';
      const dir = tr(`create.direction_${d.direction}`).toLowerCase();
      return `${d.origin.trim() || '…'} → ${d.city.trim() || '…'} · ${dir}`;
    }
    if (sk.where === 'venue') return d.city.trim();
    if (sk.where === 'place') return [d.venue.trim(), d.city.trim()].filter(Boolean).join(', ');
    return '';
  });
  let hasMore = $derived(
    showLine || showAttach || sk.more.label || (sk.more.rank && d.certainty === 'option'),
  );

  let typeOptions = $derived(
    [...QUICK_PRIMARY, ...QUICK_MORE].map((key) => ({
      value: key as QuickType,
      label: tr(TYPE_LABEL_KEYS[key]),
      disabled: key === 'unavailable' && !canUnavailable && d.type !== 'unavailable',
    })),
  );

  let panelEl: HTMLDivElement | undefined = $state();

  async function toggle(next: Panel) {
    panel = panel === next ? null : next;
    if (!panel) return;
    await tick();
    panelEl?.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea')?.focus();
  }

  function setType(next: QuickType) {
    touched.type = true;
    d = switchType(d, next);
    errors = {};
  }

  // ── Cuándo ─────────────────────────────────────────────────────────────
  function addHours() {
    touched.time = true;
    d.when.timed = true;
  }
  function addUntil() {
    touched.day = true;
    d.when.until_on = true;
  }
  function addRepeat() {
    touched.day = true;
    d.when.until_on = true;
    d.when.repeat = true;
  }

  // What the line understood, said once the typing settles: the chips'
  // own words, so the ear hears what the eye sees. The focus stays put.
  let understood = $derived.by(() => {
    const kinds = new Set(reading && reading.text === d.said ? reading.p.marks.map((m) => m.kind) : []);
    if (kinds.size === 0) return '';
    const what = lineSummary([
      kinds.has('type') ? typeLabel : null,
      kinds.has('when') || kinds.has('time') ? whenText : null,
      kinds.has('where') ? whereText : null,
    ]);
    return what ? tr('qa.understood', { what }) : '';
  });
  /* THE CLASH, SAID AT CREATION (P8, revisión 28-11): the day's absences in
     the chosen show's space, before adding to it. Not for an unavailability
     (it IS one). */
  let clashSpace = $derived.by(() => {
    if (d.type === 'unavailable') return '';
    if (project) return project.workspace_id;
    if (presetWorkspaceId) return presetWorkspaceId;
    // No show chosen yet: the space every show is in, when there is one.
    const spaces = [...new Set(projects.map((p) => p.workspace_id))];
    return spaces.length === 1 ? spaces[0] : '';
  });
  let clashDays = $derived.by(() => {
    const plan = planWhen(d.type, d.when, entryTz);
    return plan.shape === 'error' || plan.shape === 'range' ? [] : plan.days;
  });
  const clashQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['create-clash', clashSpace, clashDays[0] ?? '', clashDays.at(-1) ?? ''] as const,
      enabled: open && Boolean(clashSpace) && clashDays.length > 0,
      staleTime: 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: ClashBlock[] }>(
          `/api/availability?workspace_ids=${clashSpace}&from=${clashDays[0]}&to=${clashDays.at(-1)}`,
          signal,
        ),
    })),
  );
  let clash = $derived(
    clashSpace && clashDays.length > 0
      ? clashNote($clashQuery.data?.items ?? [], clashDays, {
          closed: tr('qa.clash_closed'),
          out: (names) => tr('qa.clash_out', { names }),
          maybe: (names) => tr('qa.clash_maybe', { names }),
        })
      : null,
  );
  let unusedNote = $derived(
    reading && reading.text === d.said && reading.p.unused.length
      ? tr('qa.unused_hours', { hours: reading.p.unused.join(', ') })
      : '',
  );
  let announced = $state('');
  $effect(() => {
    const say = [understood, unusedNote].filter(Boolean).join(' ');
    const id = setTimeout(() => (announced = say), 700);
    return () => clearTimeout(id);
  });
  // A word under a field goes as soon as its field changes.
  $effect(() => {
    void d.when.day;
    void d.when.until;
    void d.when.start;
    void d.when.end;
    void d.when.weekdays.length;
    void d.when.repeat;
    untrack(() => {
      errors.day = errors.until = errors.end = errors.repeat = undefined;
    });
  });
  $effect(() => {
    void d.said;
    void d.title;
    void d.type;
    untrack(() => {
      errors.title = undefined;
    });
  });
  $effect(() => {
    void d.project;
    void d.workspace;
    untrack(() => {
      errors.project = errors.workspace = undefined;
    });
  });

  // ── Saving ─────────────────────────────────────────────────────────────
  /** `made`: the cards this write draws, marked fresh in the Planner. */
  type Done = { what: string; day: string; undo: () => Promise<unknown>; perf?: CreatedPerformance; made: string[] };

  const save = createMutation({
    mutationFn: async (draft: Draft): Promise<Done> => {
      const plan = planWhen(draft.type, draft.when, entryTz);
      if (plan.shape === 'error') throw new Error(plan.error.key);
      const what = tr(TYPE_LABEL_KEYS[draft.type]);
      const first = plan.days[0] ?? draft.when.day;
      const last = plan.shape === 'range' ? plan.to : (plan.days[plan.days.length - 1] ?? first);
      const day = last > first ? `${dayMonthYear(first)} – ${dayMonthYear(last)}` : dayMonthYear(first);
      if (plan.shape === 'range') {
        const id = await createAvailability(availabilityBody(draft, plan));
        return { what, day, undo: async () => (id ? undoAvailability(id, queryClient) : undefined), made: [] };
      }
      if (draft.type === 'performance') {
        const { rows, noticeFailed, startFailed } = await createPerformances(performanceBody(draft, plan), draft.notice, todayIso());
        if (noticeFailed) addToast({ tone: 'warning', message: tr('perf.hold_notice_not_saved') });
        if (startFailed) addToast({ tone: 'warning', message: tr('perf.start_not_saved') });
        const made = rows.map((r) => r.id);
        return { what, day, undo: () => undoPerformances(made, queryClient), perf: rows[0], made };
      }
      const ids = await createDates(dateBody(draft, plan));
      return { what, day, undo: () => undoDates(ids, queryClient), made: ids };
    },
    onSuccess: (done, draft) => {
      if (draft.type === 'unavailable') {
        void queryClient.invalidateQueries({ queryKey: ['planner-availability'] });
        void queryClient.invalidateQueries({ queryKey: ['planner-agenda-availability'] });
        void queryClient.invalidateQueries({ queryKey: ['planner-season-availability'] });
        // The alta's clash line reads absences too (review 9).
        void queryClient.invalidateQueries({ queryKey: ['create-clash'] });
      }
      else if (draft.type === 'performance') void invalidatePerformanceFeeds(queryClient);
      else invalidateDateFeeds(queryClient);
      if (draft.project) rememberProject(draft.project);
      markFresh(done.made);
      toastCreated({
        locale,
        message: tr('create.added', { what: done.what, day: done.day }),
        undo: done.undo,
        open: done.perf && onOpenPerformance ? () => onOpenPerformance(done.perf!) : undefined,
      });
      // A NEW TRIP OPENS ITSELF, to put its legs (P8, revisión 28-11): a
      // trip without legs has no hour, and «Abrir» in a toast was missed.
      if (draft.type === 'travel_day' && done.made.length === 1) openPeek({ kind: 'date', id: done.made[0] });
      d = afterCreate(d);
      typed = false;
      touched = { ...handFresh(), day: true, person: touched.person };
      lineBase = {};
      seeded = { bolo: '', trip: '', person: seeded.person };
      open = false;
    },
    onError: (err) => {
      // Graceful absence: a body the server refuses is said; a feature that
      // is not there yet (a 502 before its migration) stays quiet.
      const shown = !(err instanceof ApiError) || err.status === 400 || err.status === 403;
      if (!shown) console.warn('[planner] create failed (feature absent?):', err);
      addToast({
        tone: 'danger',
        title: tr('create.not_created'),
        message: err instanceof Error ? err.message : tr('perf.unexpected'),
      });
    },
  });

  async function submit() {
    checked = true;
    errors = {};
    if (d.type === 'other' && !d.title.trim()) {
      errors.title = tr('create.other_title_required');
      panel = null;
      await tick();
      titleEl?.focus();
      return;
    }
    // A project the list does not know (a stale pick) is no project either (neon A8).
    if (sk.owner === 'project' && (!d.project || (projects.length > 0 && !project))) {
      errors.project = tr('create.pick_project');
      panel = 'owner';
    } else if (sk.owner === 'person' && !d.workspace) {
      errors.workspace = tr('blackout.pick_space');
      panel = 'owner';
    } else {
      const plan = planWhen(d.type, d.when, entryTz);
      if (plan.shape === 'error') {
        errors[plan.error.field] = tr(plan.error.key, { max: String(BLOCK_MAX_DAYS) });
        panel = 'when';
      } else {
        const draft = $state.snapshot(d) as Draft;
        if (isCompanyDay(draft.type)) draft.certainty = 'confirmed';
        $save.mutate(draft);
        return;
      }
    }
    await tick();
    const field = panelEl?.querySelector<HTMLElement>('[aria-invalid="true"], .field--error input, .field--error select');
    (field ?? document.getElementById(chipId(panel ?? 'owner')))?.focus();
  }

  function discard() {
    d = freshDraft(presetDate ?? d.when.day, presetType ?? 'performance');
    if (presetProjectId) {
      d.project = presetProjectId;
      d.line = presetLineId ?? '';
    }
    touched = handFresh();
    lineBase = {};
    seeded = { bolo: '', trip: '', person: '' };
    typed = false;
    panel = null;
    checked = false;
    errors = {};
  }

  let titlePlaceholder = $derived(
    sk.title === 'venue'
      ? tr('qa.title_venue')
      : sk.title === 'note'
        ? tr('qa.title_note')
        : tr('qa.title_title', { what: typeLabel }),
  );
  let certaintyOptions = $derived(
    CERTAINTIES.map((c) => ({ value: c, label: tr(c === 'option' ? 'qa.option' : 'qa.confirmed') })),
  );
  let rankOptions = $derived(
    (['', '1', '2', '3'] as const).map((r) => ({
      value: r,
      label: tr(r ? `perf.status_hold_${r}` : 'perf.status_hold'),
    })),
  );
  const chipId = (p: Panel) => `${uid}-chip-${p}`;
  const panelId = `${uid}-panel`;
</script>

<Dialog bind:open title={tr('create.title')} size="m" keepsDraft>
  <form
    class="qa"
    novalidate
    oninput={() => (typed = true)}
    onchange={() => (typed = true)}
    onsubmit={(e) => {
      e.preventDefault();
      void submit();
    }}
  >
    <!-- QUÉ: one line of free text that reads what it can (`quick-line`):
         «ensayo jue 10-14 Mercat» fills the chips below, and what it does not
         recognise is the title (`skeletonFor().title`). The marks are drawn
         by a twin under the input, letter for letter, never in it. -->
    <div class="qa__line">
      <div class="qa__said" aria-hidden="true" bind:this={saidEl}>
        {#each saidPieces as piece, i (i)}{#if piece.kind}<span
              class="qa__mark"
              class:qa__mark--unused={piece.kind === 'unused'}
              data-mark={piece.kind}>{piece.text}</span
            >{:else}{piece.text}{/if}{/each}
      </div>
      <input
        id="{uid}-title"
        class="qa__title"
        type="text"
        autocomplete="off"
        spellcheck="false"
        aria-label={tr('qa.what')}
        aria-invalid={Boolean(errors.title)}
        aria-describedby="{uid}-line-hint"
        placeholder={titlePlaceholder}
        bind:value={d.said}
        bind:this={titleEl}
        onscroll={syncSaid}
        onkeyup={syncSaid}
        onselect={syncSaid}
      />
    </div>
    {#if errors.title}
      <p class="qa__note qa__clash qa__clash--hard" role="alert" data-testid="qa-title-error">{errors.title}</p>
    {/if}
    <p id="{uid}-line-hint" class="visually-hidden">{tr('qa.line_hint')}</p>
    <p class="visually-hidden" aria-live="polite">{announced}</p>

    <div class="qa__chips">
      <button
        type="button"
        id={chipId('type')}
        data-chip="type"
        class="qa__chip"
        aria-expanded={panel === 'type'}
        aria-controls={panelId}
        onclick={() => toggle('type')}
      >
        <span class="qa__key">{tr('create.type_label')}</span>{typeLabel}
      </button>

      <button
        type="button"
        id={chipId('owner')}
        data-chip="owner"
        disabled={isCompanyDay(d.type) && companySpaceOptions.length <= 1}
        class="qa__chip"
        class:qa__chip--empty={!ownerLabel}
        class:qa__chip--error={Boolean(errors.project || errors.workspace)}
        aria-expanded={panel === 'owner'}
        aria-controls={panelId}
        onclick={() => toggle('owner')}
      >
        {#if sk.owner === 'person'}<span class="qa__key">{tr('qa.who')}</span>{/if}
        {ownerLabel || tr('qa.project_empty')}
      </button>

      <button
        type="button"
        id={chipId('when')}
        data-chip="when"
        class="qa__chip"
        class:qa__chip--error={Boolean(errors.day || errors.until || errors.end || errors.repeat)}
        aria-expanded={panel === 'when'}
        aria-controls={panelId}
        onclick={() => toggle('when')}
      >
        <span class="qa__key">{tr('qa.when')}</span>{whenText}
      </button>

      {#if sk.where !== 'none'}
        <button
          type="button"
          id={chipId('where')}
        data-chip="where"
          class="qa__chip"
          class:qa__chip--empty={!whereText}
          aria-expanded={panel === 'where'}
          aria-controls={panelId}
          onclick={() => toggle('where')}
        >
          {whereText || tr('qa.where_empty')}
        </button>
      {/if}

      {#if !isCompanyDay(d.type)}
        <Segmented ariaLabel={tr('qa.certainty')} options={certaintyOptions} bind:value={d.certainty} />
      {/if}

      {#if hasMore}
        <button
          type="button"
          id={chipId('more')}
        data-chip="more"
          class="qa__chip qa__chip--empty"
          aria-expanded={panel === 'more'}
          aria-controls={panelId}
          onclick={() => toggle('more')}
        >
          {tr('qa.more_chip')}
        </button>
      {/if}
    </div>

    {#if clash}
      <p class="qa__note qa__clash" class:qa__clash--hard={clash.hard} role="status" data-testid="qa-clash">{clash.text}</p>
    {/if}
    {#if unusedNote}
      <p class="qa__note">{unusedNote}</p>
    {/if}

    {#if panel}
      <div class="qa__panel" id={panelId} role="group" aria-labelledby={chipId(panel)} bind:this={panelEl}>
        {#if panel === 'type'}
          <Segmented
            label={tr('create.type_label')}
            options={typeOptions}
            value={d.type}
            onchange={setType}
            helper={!canUnavailable ? tr('qa.unavailable_absent') : undefined}
          />
        {:else if panel === 'owner'}
          {#if sk.owner === 'project' && isCompanyDay(d.type)}
            <!-- A day off is the company's (Neon B6): the space, never a show. -->
            <Select label={tr('blackout.space')} options={companySpaceOptions} bind:value={companySpace} onchange={pickCompanySpace} />
          {:else if sk.owner === 'project'}
            <Select
              label={tr('create.project')}
              placeholder={tr('create.project_placeholder')}
              options={projectOptions}
              bind:value={d.project}
              error={errors.project}
              onchange={() => {
                d.line = '';
                d.performance = '';
                d.bolo = '';
              }}
            />
          {:else}
            {#if workspaces.length > 1}
              <Select
                label={tr('blackout.space')}
                placeholder={tr('blackout.space_placeholder')}
                options={workspaceOptions}
                bind:value={d.workspace}
                error={errors.workspace}
                onchange={() => {
                  d.person = '';
                  touched.person = false;
                }}
              />
            {/if}
            <Select
              label={tr('blackout.person')}
              options={personOptions}
              bind:value={d.person}
              onchange={() => (touched.person = true)}
            />
          {/if}
        {:else if panel === 'when'}
          <Input
            label={sk.when.untilOpen || d.when.until_on ? tr('blackout.from') : tr('qa.day')}
            type="date"
            bind:value={d.when.day}
            error={errors.day}
            onchange={() => (touched.day = true)}
          />
          {#if sk.when.hours && d.when.timed}
            <Field id="{uid}-start" label={tr('qa.hours')} error={errors.end} helper={timeHint}>
              <input
                id="{uid}-start"
                type="time"
                aria-label={tr('qa.start')}
                bind:value={d.when.start}
                onchange={() => (touched.time = true)}
              />
              <span class="qa__dash" aria-hidden="true">–</span>
              <input
                id="{uid}-end"
                type="time"
                aria-label={tr('qa.end')}
                bind:value={d.when.end}
                onchange={() => (touched.time = true)}
              />
              {#snippet suffix()}
                <button
                  type="button"
                  class="btn--quiet btn--xs"
                  onclick={() => {
                    touched.time = true;
                    d.when.timed = false;
                  }}>{tr('qa.remove_hours')}</button
                >
              {/snippet}
            </Field>
          {/if}
          {#if d.when.until_on}
            <Input
              label={tr('qa.until')}
              type="date"
              bind:value={d.when.until}
              min={d.when.day}
              error={errors.until}
              onchange={() => (touched.day = true)}
            />
          {/if}
          {#if d.when.repeat && sk.when.repeat && d.when.until_on}
            <BlockDays
              from={d.when.day}
              to={d.when.until}
              bind:weekdays={d.when.weekdays}
              bind:exceptions={d.when.exceptions}
              locale={tag}
              {checked}
              labels={{
                weekdays: tr('qa.weekdays'),
                pickSpan: tr('block.pick_span'),
                daysUnit: tr('block.days_unit'),
                tooFew: tr('block.too_few'),
                tooMany: tr('block.too_many', { max: String(BLOCK_MAX_DAYS) }),
                removed: (n: number) => tr('block.removed', { n: String(n) }),
              }}
            />
            {#if errors.repeat}<p class="qa__error" role="alert">{errors.repeat}</p>{/if}
          {/if}
          <div class="qa__adds">
            {#if sk.when.hours && !d.when.timed}
              <button type="button" class="btn--quiet btn--xs" onclick={addHours}>{tr('qa.add_hour')}</button>
            {/if}
            {#if !d.when.until_on}
              <button type="button" class="btn--quiet btn--xs" onclick={addUntil}>{tr('qa.add_until')}</button>
            {:else if !sk.when.untilOpen}
              <button
                type="button"
                class="btn--quiet btn--xs"
                onclick={() => {
                  touched.day = true;
                  d.when.until_on = false;
                  d.when.until = '';
                  d.when.repeat = false;
                }}>{tr('qa.remove_until')}</button
              >
            {/if}
            {#if sk.when.repeat && !d.when.repeat}
              <button type="button" class="btn--quiet btn--xs" onclick={addRepeat}>{tr('qa.add_repeat')}</button>
            {:else if sk.when.repeat}
              <button
                type="button"
                class="btn--quiet btn--xs"
                onclick={() => {
                  d.when.repeat = false;
                  d.when.exceptions = [];
                }}>{tr('qa.remove_repeat')}</button
              >
            {/if}
          </div>
        {:else if panel === 'where'}
          {#if sk.where === 'trip'}
            <Input
              label={tr('create.trip_from')}
              bind:value={d.origin}
              autocomplete="off"
              oninput={() => (touched.origin = true)}
            />
            <Input
              label={tr('create.trip_to')}
              bind:value={d.city}
              autocomplete="off"
              helper={tripHint || undefined}
              oninput={() => (touched.city = true)}
            />
            <Segmented
              label={tr('create.direction')}
              options={TRAVEL_DIRECTIONS.map((dir) => ({ value: dir, label: tr(`create.direction_${dir}`) }))}
              bind:value={d.direction}
              onchange={() => (touched.direction = true)}
            />
            {#if showBolo}
              <Select
                label={tr('trip.bolo_label')}
                options={bolosOpts}
                bind:value={d.bolo}
              />
            {/if}
          {:else}
            {#if sk.where === 'place'}
              <Input label={tr('create.venue')} bind:value={d.venue} oninput={() => (touched.venue = true)} />
            {/if}
            {#snippet boloMessage()}
              {tr('perf.bolo_helper_short')}
              {#if lensOn('books') && d.project}
                <a href={booksHref(d.project, { newBolo: true, here: booksHere })} target="_blank" rel="noopener"
                  >{tr('perf.bolo_create_link')}</a
                >
              {/if}
            {/snippet}
            {#if showBolo}
              <Select
                label={tr('perf.bolo')}
                options={bolosOpts}
                bind:value={d.bolo}
                message={boloMessage}
                onchange={(e) => pickBolo((e.currentTarget as HTMLSelectElement).value)}
              />
            {:else if showBoloEmpty}
              <Select
                label={tr('perf.bolo')}
                options={[{ value: '', label: tr('perf.bolo_empty') }]}
                disabled
                message={boloMessage}
              />
            {/if}
            <Input label={tr('create.city')} bind:value={d.city} oninput={() => (touched.city = true)} />
          {/if}
        {:else if panel === 'more'}
          {#if sk.more.rank && d.certainty === 'option'}
            <Segmented label={tr('qa.rank')} options={rankOptions} bind:value={d.rank} />
            <Field
              id="{uid}-notice"
              label={tr('perf.hold_notice')}
              helper={d.notice === 0 ? tr('perf.hold_notice_none') : undefined}
            >
              <input
                id="{uid}-notice"
                type="number"
                min="0"
                max="365"
                step="1"
                inputmode="numeric"
                bind:value={d.notice}
                placeholder={String((d.when.day && bornHoldNotice(d.when.day, todayIso())) || HOLD_NOTICE_DEFAULT)}
              />
              {#snippet suffix()}{tr('perf.hold_notice_suffix')}{/snippet}
            </Field>
          {/if}
          {#if sk.more.label}
            <Input label={tr('create.label')} bind:value={d.label} list="{uid}-labels" autocomplete="off" />
            <datalist id="{uid}-labels">
              {#each labelSuggestions as suggestion (suggestion)}
                <option value={suggestion}></option>
              {/each}
            </datalist>
          {/if}
          {#if showAttach}
            <Select
              label={tr('create.attach')}
              options={attachOptions}
              bind:value={d.performance}
              onchange={(e) => pickAttach((e.currentTarget as HTMLSelectElement).value)}
            />
          {/if}
          {#if showLine}
            <Select label={tr('create.line')} options={lineOptions} bind:value={d.line} />
          {/if}
        {/if}
      </div>
    {/if}

    <!-- Enter in the title adds, like ⌘↵ anywhere. -->
    <button type="submit" hidden aria-hidden="true"></button>
  </form>

  {#snippet lead()}
    {#if written}
      <Button variant="quiet" tone="warn" onclick={discard}>{tr('qa.discard')}</Button>
    {/if}
  {/snippet}
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (open = false)}>{tr('qa.close')}</Button>
    <Button onclick={() => void submit()} loading={$save.isPending}>
      {tr('qa.add')}<kbd class="qa__kbd" aria-hidden="true">⌘↵</kbd>
    </Button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    .qa {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }

    /* QUÉ: the big line without a box. One hairline under it, the field's,
       that takes the focus colour while typing. Its twin (`.qa__said`)
       sits in the same cell, under it, with the same box and type, so a
       mark lands under its letters by construction. */
    .qa__line {
      display: grid;
    }
    .qa__line > * {
      grid-area: 1 / 1;
    }
    .qa__title,
    .qa__said {
      inline-size: 100%;
      min-inline-size: 0;
      padding-block: var(--space-xs);
      padding-inline: 0;
      border: 0;
      border-block-end: var(--field-line-width) solid transparent;
      border-radius: 0;
      font: inherit;
      font-size: var(--text-l);
      line-height: var(--text-line-height);
      letter-spacing: normal;
    }
    .qa__title {
      border-block-end-color: var(--field-line);
      background: transparent;
      color: var(--heading-color);
      outline: none;
    }
    /* The twin draws only the marks: its letters are see-through. */
    .qa__said {
      overflow: hidden;
      white-space: pre;
      color: transparent;
      pointer-events: none;
      user-select: none;
    }
    .qa__mark {
      background: var(--suggest-wash);
      border-radius: var(--radius-xs);
    }
    .qa__mark--unused {
      background: var(--bg-box);
    }
    .qa__note {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--text-faint);
    }
    /* A clash is red, the one thing red says (S1); a «quizá» is ink. */
    .qa__clash {
      color: var(--text-color);
    }
    .qa__clash--hard {
      color: var(--signal-clash);
    }
    .qa__title::placeholder {
      color: var(--text-faint);
    }
    .qa__title:focus,
    .qa__title:focus-visible {
      border-block-end-color: var(--field-line-focus);
      box-shadow: 0 var(--field-line-width) 0 var(--field-line-focus);
    }

    /* The properties as chips in one row: they wrap on a phone, they never
       scroll sideways. */
    .qa__chips {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs);
    }

    .qa__chip {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-2xs);
      min-block-size: var(--touch-target);
      padding-block: var(--space-2xs);
      padding-inline: var(--space-s);
      border: var(--border-size) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: transparent;
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
      white-space: nowrap;
      cursor: pointer;
      transition:
        border-color var(--transition),
        background var(--transition);
    }
    /* A day off's space, when there is only one: said, not asked. */
    .qa__chip:disabled {
      cursor: default;
      color: var(--text-color);
    }
    @media (hover: hover) and (pointer: fine) {
      .qa__chip:hover {
        border-color: var(--border-color-dark);
      }
    }
    .qa__chip[aria-expanded='true'] {
      background: var(--seg-on);
      border-color: var(--border-color-dark);
      box-shadow: var(--box-shadow-1);
    }
    .qa__chip:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
    /* Nothing said yet: the property's name, faint, on a dashed edge. */
    .qa__chip--empty {
      color: var(--text-faint);
      border-style: dashed;
      border-color: var(--border-color-dark);
    }
    .qa__chip--error {
      border-color: var(--signal-error);
      color: var(--signal-error-strong);
    }
    /* The certainty is a chip too: the Segmented's track as a pill, the
       chosen word raised, at the chips' height. */
    .qa__chips :global(.seg) {
      padding: 0;
      gap: 0;
      border-radius: var(--radius-circle);
    }
    .qa__chips :global(.seg__opt) {
      padding-block: var(--space-2xs);
      border-radius: var(--radius-circle);
    }

    /* The mono key the field rows use, small, before the value. */
    .qa__key {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-faint);
    }

    /* The block a chip opens: rows of the skeleton, under the chips. */
    .qa__panel {
      display: flex;
      flex-direction: column;
      gap: var(--field-gap);
      padding-block-start: var(--space-xs);
    }

    .qa__adds {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-s);
    }

    .qa__dash {
      color: var(--text-faint);
    }

    .qa__error {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--signal-error-strong);
    }

    .qa__kbd {
      margin-inline-start: var(--space-xs);
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      opacity: var(--disabled-opacity);
    }
    /* A phone has no ⌘. */
    @media (pointer: coarse) {
      .qa__kbd {
        display: none;
      }
    }
  }
</style>
