<script lang="ts">
  /**
   * Dev-only workbench (`/dev/cards`) — renders every Hoy card state, the
   * open sheet (`Peek` + `Ficha`), the minimal departure time chooser, and
   * «Lo que viene» using Hour's REAL components and tokens.
   */
  import { dev, browser } from '$app/environment';
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import { QueryClient, QueryClientProvider } from '@tanstack/svelte-query';
  import { provideCreation } from '$lib/stores/creation.svelte';
  import { appLocale, chooseLocale, t, type Locale } from '$lib/i18n';
  import { dayAgenda } from '$lib/day-agenda';
  import { upcoming } from '$lib/pulse';
  import { comingTiles } from '$lib/hoy';
  import { datePhrase, phraseText, showPhrase } from '$lib/phrase';
  import { recommendedDeparture } from '$lib/departure';
  import { dualTime, hourMark } from '$lib/datetime';
  import DepartureChooser from '$lib/components/DepartureChooser.svelte';
  import DeskDay from '$lib/components/desk/DeskDay.svelte';
  import DeskComing from '$lib/components/desk/DeskComing.svelte';
  import Ficha from '$lib/components/record/Ficha.svelte';
  import FichaTimeline, { type FichaTimelineRow } from '$lib/components/record/FichaTimeline.svelte';
  import FichaPapers, { type FichaMaterial } from '$lib/components/record/FichaPapers.svelte';
  import FichaExpenses from '$lib/components/record/FichaExpenses.svelte';
  import FichaNote from '$lib/components/record/FichaNote.svelte';
  import MoreGlyph from '$lib/components/MoreGlyph.svelte';
  import type { ExpenseItem } from '$lib/expense';
  import Peek from '$lib/components/peek/Peek.svelte';
  import {
    DEV_EVENING,
    DEV_MORNING,
    DEV_NIGHT,
    DEV_NOW,
    DEV_PROJECT_A,
    DEV_TODAY,
    DEV_TZ,
    DEV_WS,
    dayOffToday,
    gigToday,
    holdToday,
    hotelTonight,
    makeSlipCtx,
    packedTourGig,
    rehearsalToday,
    secondGigToday,
    tripWithHour,
    tripWithoutHour,
    upcomingDates,
    upcomingPerfs,
  } from '$lib/dev/cards-fixtures';

  onMount(() => {
    if (!dev) goto('/', { replaceState: true });
  });

  // Provide the shell creation context so DeskDay mounts outside `/h`.
  provideCreation();

  // Sandboxed QueryClient: pre-seeded with realistic responses and no live fetches.
  const devQc = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: Infinity,
        retry: false,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        queryFn: () => new Promise(() => {}),
      },
    },
  });

  // Dev-only fetch stub for `/dev/cards` so DeskDay's background queries never
  // hit real APIs or trigger a 401 redirect to /login while previewing cards.
  const roadsheetPayload = {
    roadsheet: {
      venue: {
        name: 'Théâtre Garonne',
        city: 'Toulouse',
        address: '1 Av. du Château d’Eau',
        contacts: [{ name: 'Julien Morel', role: 'Régie', phone: '+33 5 62 48 56 56' }],
      },
      logistics: { load_access: 'Rue de la Digue · quai B' },
      schedule: { moments: gigToday().schedule },
    },
  };
  const devBoardPayload = {
    me: 'me-dev',
    workspace_slug: DEV_WS.slug,
    bolo: { id: 'dev-bolo-garonne', label: 'Toulouse · Théâtre Garonne', workspace_id: DEV_WS.id },
    performances: [
      { id: 'dev-perf-garonne', slug: 'garonne-30-nov', performed_at: DEV_TODAY, start_at: `${DEV_TODAY}T20:00:00Z`, venue_name: 'Théâtre Garonne', city: 'Toulouse' },
    ],
    threads: [
      {
        thread_id: 'dev-th-general',
        facet_id: null,
        facet_key: null,
        label: null,
        labels: {},
        message_count: 3,
        unread_count: 2,
        last_message_at: `${DEV_TODAY}T14:40:00Z`,
      },
      {
        thread_id: 'dev-th-tech',
        facet_id: 'dev-f-tech',
        facet_key: 'technical',
        label: 'Técnica',
        labels: { es: 'Técnica', en: 'Technical', ca: 'Tècnica', fr: 'Technique' },
        message_count: 1,
        unread_count: 1,
        last_message_at: `${DEV_TODAY}T14:15:00Z`,
      },
    ],
    messages: [
      {
        id: 'm1',
        thread_id: 'dev-th-general',
        author_id: 'u-anouk',
        performance_id: null,
        body: 'Las llaves del hotel están ya en recepción a nombre de la compañía.',
        created_at: `${DEV_TODAY}T14:10:00Z`,
        edited_at: null,
      },
      {
        id: 'm2',
        thread_id: 'dev-th-general',
        author_id: 'u-pau',
        performance_id: null,
        body: 'Llegamos en 10 min al muelle B, Julien ya tiene el portón abierto.',
        created_at: `${DEV_TODAY}T14:32:00Z`,
        edited_at: null,
      },
      {
        id: 'm3',
        thread_id: 'dev-th-general',
        author_id: 'u-julia',
        performance_id: null,
        body: 'Confirmada la mesa en Le Bibent a las 19h45 para los 5.',
        created_at: `${DEV_TODAY}T14:40:00Z`,
        edited_at: null,
      },
      {
        id: 'm4',
        thread_id: 'dev-th-tech',
        author_id: 'u-pau',
        performance_id: null,
        body: 'Traemos el adaptador DMX de 5 pines en el rack 2.',
        created_at: `${DEV_TODAY}T14:15:00Z`,
        edited_at: null,
      },
    ],
    authors: {
      'me-dev': 'Marco',
      'u-anouk': 'Anouk',
      'u-pau': 'Pau',
      'u-julia': 'Júlia',
    },
    reads: {
      'dev-th-general': `${DEV_TODAY}T14:12:00Z`,
    },
    truncated: false,
  };
  if (dev && browser) {
    const origFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url;
      if (url.startsWith('/api/')) {
        const ok = (body: unknown) =>
          new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
        if (url.includes('/roadsheet')) return ok(roadsheetPayload);
        if (url.includes('/boards/')) return ok(devBoardPayload);
        if (url.includes('/threads/')) return ok({ ok: true });
        if (url.includes('/maps/leave'))
          return ok({ leave: { leave_at: `${DEV_TODAY}T08:00:00Z`, arrive_at: `${DEV_TODAY}T11:40:00Z`, seconds: 13_200, traffic: true } });
        if (url.includes('/departure')) {
          if (init?.method === 'POST') return ok({ trip: { posted: false }, eta: null });
          if (init?.method === 'DELETE') return ok({ ok: true });
          return ok({
            rights: { edit: true, go: true, tz: DEV_TZ, day: DEV_TODAY, today: DEV_TODAY, undo: false },
            hours: [`${DEV_TODAY}T07:00:00Z`, `${DEV_TODAY}T08:00:00Z`, `${DEV_TODAY}T09:00:00Z`],
            arrive_by: url.includes('toulouse') ? `${DEV_TODAY}T11:40:00Z` : null,
            trip_sec: url.includes('toulouse') ? 13_200 : null,
            origins: [],
          });
        }
        if (url.includes('/late')) return ok({ allowed: false, latest: null });
        if (url.includes('/team')) return ok({ items: [] });
        if (url.includes('/travel-stops')) return ok({ items: [] });
        if (url.includes('/company-places')) return ok({ items: [] });
        return ok({ items: [] });
      }
      return origFetch(input, init);
    };
    onMount(() => () => {
      window.fetch = origFetch;
    });
  }

  devQc.setQueryData(['ahora-roadsheet', 'dev-perf-garonne', 'full'], roadsheetPayload);
  devQc.setQueryData(['ahora-roadsheet', 'dev-perf-garonne', 'crew'], roadsheetPayload);
  devQc.setQueryData(['bolo-board', 'dev-perf-garonne'], devBoardPayload);
  devQc.setQueryData(['bolo-board', 'dev-perf-matinee'], devBoardPayload);
  devQc.setQueryData(['bolo-board', 'dev-perf-hold'], devBoardPayload);
  devQc.setQueryData(['maps-leave', 'dev-stage-1', `${DEV_TODAY}T08:00:00Z`, `${DEV_TODAY}T11:40:00Z`], {
    leave: { leave_at: `${DEV_TODAY}T08:00:00Z`, arrive_at: `${DEV_TODAY}T11:40:00Z`, seconds: 13_200, traffic: true },
  });
  for (const loc of ['es', 'en', 'ca', 'fr'] as const) {
    devQc.setQueryData(['trip-departure', 'dev-trip-el-masnou', 'piece', loc], {
      rights: { edit: true, go: true, tz: DEV_TZ, day: DEV_TODAY, today: DEV_TODAY, undo: false },
      hours: [`${DEV_TODAY}T07:00:00Z`, `${DEV_TODAY}T08:00:00Z`, `${DEV_TODAY}T09:00:00Z`],
      arrive_by: null,
      trip_sec: null,
      origins: [],
    });
    devQc.setQueryData(['trip-departure', 'dev-trip-toulouse', 'piece', loc], {
      rights: { edit: true, go: true, tz: DEV_TZ, day: DEV_TODAY, today: DEV_TODAY, undo: false },
      hours: [`${DEV_TODAY}T07:00:00Z`, `${DEV_TODAY}T08:00:00Z`, `${DEV_TODAY}T09:00:00Z`],
      arrive_by: `${DEV_TODAY}T11:40:00Z`,
      trip_sec: 13_200,
      origins: [],
    });
  }

  let locale = appLocale();
  let widthMode = $state<'phone' | 'desk'>('phone');
  let dark = $state(false);
  let sheetKind = $state<'trip' | 'gig' | null>(null);
  let sheetHour = $state<string | null>(null);
  let gigStatus = $state<'confirmed' | 'option'>('confirmed');
  let gigTime = $state('21h');
  let editingGigTime = $state(false);
  let editingGigPlace = $state(false);
  let gigDateLabel = $state('sáb 30 nov');
  let gigVenue = $state('Théâtre Garonne');
  let gigAddress = $state('1 Av. du Château d’Eau');
  let gigTimelineOpen = $state<string | null>('m-load');
  let gigAddMomentOpen = $state(false);
  let newMomentTime = $state('');
  let newMomentTitle = $state('');
  let extraMoments = $state<Array<{ id: string; time: string; main: string }>>([]);
  let gigDriver = $state('Bernat');
  let gigRooms = $state('2 dobles + 1 individual');
  let gigPaidBy = $state('La sala');
  let gigLunchPlace = $state('Le Bibent · 5 personas');
  let gigSoundNote = $state('Julien · Régie · consola QL5 lista a las 17h');
  let gigLoadNote = $state('Muelle B · entrar por Rue de la Digue · Julien abre a las 12h');
  let gigSharedNote = $state('Recordar adaptador DMX 5 pines en rack 2. Aparcamiento reservado en patio norte.');
  let gigPrivateNote = $state('Confirmar con Bernat si recogemos el flightcase pequeño en Girona a la vuelta.');
  let gigCrew = $state(['Bernat', 'Anouk', 'Pau', 'Júlia', 'Laia']);
  let addingCrew = $state(false);
  let newCrewName = $state('');
  let gigRoadsheetShared = $state(true);
  let demoPicked = $state<string | null>(null);
  let chooserEl = $state<HTMLElement | undefined>();
  let sheetChooserComp = $state<ReturnType<typeof DepartureChooser> | undefined>();

  let gigPhrase = $derived(showPhrase({ city: 'Toulouse', venue_name: gigVenue, venue: { name: gigVenue } }, (k) => t(k, locale)));
  let gigTimelineRows = $derived<FichaTimelineRow[]>([
    {
      id: 'm-van',
      kind: 'stage',
      time: '9h',
      main: 'Furgoneta',
      sub: `Barcelona → Toulouse · Conduce ${gigDriver}`,
      tail: 'llega 12h40',
      past: true,
    },
    {
      id: 'm-load',
      kind: 'moment',
      time: '13h',
      main: 'Carga y montaje',
      sub: `${gigVenue} · Muelle B`,
      active: true,
    },
    {
      id: 'm-lunch',
      kind: 'meal',
      time: '14h30',
      main: 'Comida',
      sub: gigLunchPlace,
    },
    {
      id: 'm-free',
      kind: 'free',
      time: '16h',
      main: 'Libre',
      interactive: false,
    },
    {
      id: 'm-sound',
      kind: 'moment',
      time: '17h30',
      main: 'Prueba de sonido y luces',
      sub: 'Julien · Régie',
    },
    ...extraMoments.map((m) => ({
      id: m.id,
      kind: 'moment' as const,
      time: m.time,
      main: m.main,
    })),
    {
      id: 'm-show',
      kind: 'moment',
      time: gigTime,
      main: 'Función',
      sub: gigVenue,
      tail: 'hasta 22h30',
    },
    {
      id: 'm-hotel',
      kind: 'hotel',
      time: 'Noche',
      main: 'Hôtel des Arts',
      sub: `${gigRooms} · ${gigPaidBy}`,
      tail: 'noche 1 de 2',
    },
  ]);

  let demoMaterials = $state<FichaMaterial[]>([
    {
      id: 'mat-1',
      kind: 'tech_sheet',
      direction: 'outbound',
      url: 'https://drive.google.com/file/d/ficha-tecnica-garonne-v3.pdf',
      notes: 'Versión adaptada al Théâtre Garonne (enviada 18 nov)',
      uploaded_at: '2026-11-18T10:00:00Z',
      scope: 'performance',
    },
    {
      id: 'mat-2',
      kind: 'stage_plot',
      direction: 'inbound',
      url: 'https://theatregaronne.com/docs/plan-feux-salle-1.pdf',
      notes: 'Plano de varas y dotación del teatro',
      uploaded_at: '2026-11-15T09:00:00Z',
      scope: 'performance',
    },
    {
      id: 'mat-3',
      kind: 'rider',
      direction: 'outbound',
      url: 'https://drive.google.com/file/d/rider-general-2026.pdf',
      notes: 'Rider general del espectáculo',
      uploaded_at: '2026-10-02T12:00:00Z',
      scope: 'line',
    },
  ]);

  let demoExpenses = $state<ExpenseItem[]>([
    {
      id: 'exp-1',
      workspace_id: DEV_WS.id,
      bolo_id: 'dev-bolo-garonne',
      line_id: null,
      project_id: null,
      category: 'fuel',
      description: 'Gasoil furgoneta AP-7',
      amount: 78.4,
      currency: 'EUR',
      incurred_on: DEV_TODAY,
      reimbursed: false,
      notes: null,
      counterparty: 'Repsol La Jonquera',
      created_at: `${DEV_TODAY}T09:15:00Z`,
      paid_by_person_id: 'p-bernat',
      paid_by_name: 'Bernat',
      reimbursed_on: null,
      receipt_url: 'https://example.com/ticket-gasoil.pdf',
    },
    {
      id: 'exp-2',
      workspace_id: DEV_WS.id,
      bolo_id: 'dev-bolo-garonne',
      line_id: null,
      project_id: null,
      category: 'tolls',
      description: 'Peaje Narbonne → Toulouse',
      amount: 24.6,
      currency: 'EUR',
      incurred_on: DEV_TODAY,
      reimbursed: false,
      notes: null,
      counterparty: 'Vinci Autoroutes',
      created_at: `${DEV_TODAY}T11:20:00Z`,
      paid_by_person_id: null,
      paid_by_name: null,
      reimbursed_on: null,
      receipt_url: null,
    },
  ]);

  function initialsOf(name: string): string {
    return name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('');
  }

  function addDemoMoment(e: Event) {
    e.preventDefault();
    if (!newMomentTitle.trim()) return;
    extraMoments = [
      ...extraMoments,
      { id: `m-extra-${Date.now()}`, time: newMomentTime.trim() || '19h', main: newMomentTitle.trim() },
    ];
    newMomentTime = '';
    newMomentTitle = '';
    gigAddMomentOpen = false;
  }

  function addDemoCrew(e: Event) {
    e.preventDefault();
    const n = newCrewName.trim();
    if (!n) return;
    if (!gigCrew.includes(n)) gigCrew = [...gigCrew, n];
    newCrewName = '';
    addingCrew = false;
  }

  function setTheme(nextDark: boolean) {
    dark = nextDark;
    document.documentElement.dataset.mode = nextDark ? 'dark' : 'light';
  }

  onMount(() => {
    dark = document.documentElement.dataset.mode === 'dark';
  });

  let slipCtx = $derived(makeSlipCtx(locale));

  const tripNoHour = tripWithoutHour();
  const tripTimed = tripWithHour();
  const gig = gigToday();
  const packedGig = packedTourGig();
  const gig2 = secondGigToday();
  const rehearsal = rehearsalToday();
  const hold = holdToday();
  const off = dayOffToday();
  const stay = hotelTonight();

  let tourClock = $state<'morning' | 'afternoon' | 'evening' | 'night'>('morning');
  let tourNow = $derived(
    tourClock === 'morning' ? DEV_MORNING : tourClock === 'afternoon' ? DEV_NOW : tourClock === 'evening' ? DEV_EVENING : DEV_NIGHT,
  );

  const agTripEmpty = dayAgenda({ performances: [], dates: [tripNoHour], viewerTz: DEV_TZ }, DEV_TODAY, DEV_NOW);
  const agTripUrgent = dayAgenda({ performances: [], dates: [tripTimed], viewerTz: DEV_TZ }, DEV_TODAY, DEV_MORNING);
  const agGig = dayAgenda({ performances: [gig], dates: [], viewerTz: DEV_TZ }, DEV_TODAY, DEV_NOW);
  let agTourDay = $derived(dayAgenda({ performances: [packedGig], dates: [tripTimed], viewerTz: DEV_TZ }, DEV_TODAY, tourNow));
  const agTwoGigs = dayAgenda({ performances: [gig2, gig], dates: [], viewerTz: DEV_TZ }, DEV_TODAY, DEV_MORNING);
  const agRehearsal = dayAgenda({ performances: [], dates: [rehearsal], viewerTz: DEV_TZ }, DEV_TODAY, DEV_NOW);
  const agHold = dayAgenda({ performances: [hold], dates: [], viewerTz: DEV_TZ }, DEV_TODAY, DEV_NOW);
  const agDayOff = dayAgenda({ performances: [], dates: [off], viewerTz: DEV_TZ }, DEV_TODAY, DEV_NOW);

  let coming = $derived(
    comingTiles(
      upcoming({ performances: upcomingPerfs(), dates: upcomingDates(), viewerTz: DEV_TZ }, DEV_NOW, 20),
      DEV_TODAY,
      10,
    ),
  );

  let tripPhrase = $derived(datePhrase(tripNoHour, (k) => t(k, locale)));
  let tripTitle = $derived(phraseText(tripPhrase));

  // Example real recommendation: 4h30 drive to arrive by 19h → 13h45 with stop margin
  const demoArriveIso = `${DEV_TODAY}T18:00:00Z`; // 19h Madrid
  const demoRec = recommendedDeparture({
    day: DEV_TODAY,
    tz: DEV_TZ,
    nowMs: DEV_MORNING.getTime(),
    arriveByMs: Date.parse(demoArriveIso),
    tripSec: 4.5 * 3600,
  });
  const fmtHour = (iso: string) => hourMark(dualTime(iso, DEV_TZ, DEV_TZ).primary).replace(/^0(\d)/, '$1');

  function pickDemoHour(iso: string) {
    const formatted = fmtHour(iso);
    demoPicked = formatted;
    sheetHour = formatted;
  }

  function pickSheetHour(iso: string) {
    sheetHour = fmtHour(iso);
    chooserEl?.hidePopover?.();
  }

  function onSheetChooserToggle(e: ToggleEvent) {
    if (e.newState !== 'open') {
      sheetChooserComp?.reset();
    }
  }
</script>

<svelte:head>
  <title>Tarjetas — hour</title>
</svelte:head>

{#if dev}
  <QueryClientProvider client={devQc}>
    <div class="wb" class:wb--desk={widthMode === 'desk'}>
      <header class="wb__bar">
        <span class="wb__brand">Tarjetas</span>
        <div class="wb__controls">
          <div class="wb__group" role="group" aria-label="Ancho">
            <button type="button" class="wb__btn" aria-pressed={widthMode === 'phone'} onclick={() => (widthMode = 'phone')}>Móvil 390</button>
            <button type="button" class="wb__btn" aria-pressed={widthMode === 'desk'} onclick={() => (widthMode = 'desk')}>Escritorio</button>
          </div>
          <div class="wb__group" role="group" aria-label="Tema">
            <button type="button" class="wb__btn" aria-pressed={!dark} onclick={() => setTheme(false)}>Claro</button>
            <button type="button" class="wb__btn" aria-pressed={dark} onclick={() => setTheme(true)}>Oscuro</button>
          </div>
          <div class="wb__group" role="group" aria-label="Idioma">
            {#each (['es', 'en', 'ca', 'fr'] as Locale[]) as l (l)}
              <button type="button" class="wb__btn" aria-pressed={locale === l} onclick={() => chooseLocale(l)}>{l.toUpperCase()}</button>
            {/each}
          </div>
        </div>
      </header>

      <main class="wb__stage">
        <section class="wb__case">
          <div class="wb__meta">
            <span class="wb__label">1 · Viaje sin hora (sin empujar)</span>
            <button type="button" class="wb__open" onclick={() => (sheetKind = 'trip')}>Abrir hoja ›</button>
          </div>
          <DeskDay
            agenda={agTripEmpty}
            settled
            errored={false}
            onretry={() => {}}
            today={DEV_TODAY}
            viewerTz={DEV_TZ}
            now={DEV_NOW}
            {slipCtx}
            workspaces={[DEV_WS]}
            me="me-dev"
            {locale}
          />
        </section>

        <section class="wb__case">
          <div class="wb__meta">
            <span class="wb__label">2 · Selector de hora de salida (sin inventar horas · recomendación en 1 toque)</span>
            {#if demoPicked}
              <button type="button" class="wb__open" onclick={() => (demoPicked = null)}>Elegida {demoPicked} · limpiar</button>
            {/if}
          </div>
          <div class="wb__choosers">
            <DepartureChooser
              day={DEV_TODAY}
              zone={DEV_TZ}
              viewerTz={DEV_TZ}
              {locale}
              onpick={pickDemoHour}
            />

            {#if demoRec}
              <DepartureChooser
                day={DEV_TODAY}
                zone={DEV_TZ}
                viewerTz={DEV_TZ}
                {locale}
                rec={demoRec}
                arriveBy={demoArriveIso}
                onpick={pickDemoHour}
              />
            {/if}
          </div>
        </section>

        <section class="wb__case">
          <span class="wb__label">3 · Viaje con hora y aviso real («En 20 min»)</span>
          <DeskDay
            agenda={agTripUrgent}
            settled
            errored={false}
            onretry={() => {}}
            today={DEV_TODAY}
            viewerTz={DEV_TZ}
            now={DEV_MORNING}
            {slipCtx}
            workspaces={[DEV_WS]}
            me="me-dev"
            {locale}
          />
        </section>

        <section class="wb__case">
          <div class="wb__meta">
            <span class="wb__label">4 · Día de función (antes del teatro + chat fijo)</span>
            <button type="button" class="wb__open" data-testid="wb-open-gig-ficha" onclick={() => (sheetKind = 'gig')}>Abrir ficha v4 ›</button>
          </div>
          <DeskDay
            agenda={agGig}
            settled
            errored={false}
            onretry={() => {}}
            today={DEV_TODAY}
            viewerTz={DEV_TZ}
            now={DEV_NOW}
            {slipCtx}
            workspaces={[DEV_WS]}
            me="me-dev"
            stays={[stay]}
            {locale}
          />
        </section>

        <section class="wb__case">
          <div class="wb__meta">
            <span class="wb__label">5 · Día de gira muy cargado (10 hitos + 23h30 → 2h + 3 nuevos en chat)</span>
            <div class="wb__group" role="group" aria-label="Hora del día 5">
              <button type="button" class="wb__btn" aria-pressed={tourClock === 'morning'} onclick={() => (tourClock = 'morning')}>8h40</button>
              <button type="button" class="wb__btn" aria-pressed={tourClock === 'afternoon'} onclick={() => (tourClock = 'afternoon')}>16h</button>
              <button type="button" class="wb__btn" aria-pressed={tourClock === 'evening'} onclick={() => (tourClock = 'evening')}>18h</button>
              <button type="button" class="wb__btn" aria-pressed={tourClock === 'night'} onclick={() => (tourClock = 'night')}>23h</button>
            </div>
          </div>
          <DeskDay
            agenda={agTourDay}
            settled
            errored={false}
            onretry={() => {}}
            today={DEV_TODAY}
            viewerTz={DEV_TZ}
            now={tourNow}
            {slipCtx}
            workspaces={[DEV_WS]}
            me="me-dev"
            stays={[stay]}
            boardNew={3}
            {locale}
          />
        </section>

        <section class="wb__case">
          <span class="wb__label">6 · Varias funciones hoy</span>
          <DeskDay
            agenda={agTwoGigs}
            settled
            errored={false}
            onretry={() => {}}
            today={DEV_TODAY}
            viewerTz={DEV_TZ}
            now={DEV_MORNING}
            {slipCtx}
            workspaces={[DEV_WS]}
            me="me-dev"
            {locale}
          />
        </section>

        <section class="wb__case">
          <span class="wb__label">7 · Ensayo</span>
          <DeskDay
            agenda={agRehearsal}
            settled
            errored={false}
            onretry={() => {}}
            today={DEV_TODAY}
            viewerTz={DEV_TZ}
            now={DEV_NOW}
            {slipCtx}
            workspaces={[DEV_WS]}
            me="me-dev"
            {locale}
          />
        </section>

        <section class="wb__case">
          <span class="wb__label">8 · Opción (inclinada + «?»)</span>
          <DeskDay
            agenda={agHold}
            settled
            errored={false}
            onretry={() => {}}
            today={DEV_TODAY}
            viewerTz={DEV_TZ}
            now={DEV_NOW}
            {slipCtx}
            workspaces={[DEV_WS]}
            me="me-dev"
            {locale}
          />
        </section>

        <section class="wb__case">
          <span class="wb__label">9 · Día libre</span>
          <DeskDay
            agenda={agDayOff}
            settled
            errored={false}
            onretry={() => {}}
            today={DEV_TODAY}
            viewerTz={DEV_TZ}
            now={DEV_NOW}
            {slipCtx}
            workspaces={[DEV_WS]}
            me="me-dev"
            stays={[stay]}
            {locale}
          />
        </section>

        <section class="wb__case">
          <span class="wb__label">10 · Hoy vacío (pieza hueca)</span>
          <DeskDay
            agenda={null}
            settled
            errored={false}
            onretry={() => {}}
            today={DEV_TODAY}
            viewerTz={DEV_TZ}
            now={DEV_NOW}
            {slipCtx}
            workspaces={[DEV_WS]}
            me="me-dev"
            {locale}
          />
        </section>

        <section class="wb__case">
          <span class="wb__label">11 · Lo que viene (fichas)</span>
          <DeskComing
            tiles={coming}
            settled
            errored={false}
            {slipCtx}
            today={DEV_TODAY}
            viewerTz={DEV_TZ}
            me="me-dev"
            {locale}
          />
        </section>
      </main>

      <!-- Real Peek sheet: Trip to El Masnou OR Full Open Ficha v4 (Función en Toulouse) -->
      {#snippet gigTimeEdit()}
        <input
          class="pass__in wb__time-in"
          aria-label={t('ficha.edit_time', locale)}
          bind:value={gigTime}
          onblur={() => (editingGigTime = false)}
          onkeydown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') editingGigTime = false; }}
        />
      {/snippet}
      {#snippet tripClearNow()}
        <p class="wb__sheet-clear">
          <button type="button" class="wb__quiet-act" onclick={() => (sheetHour = null)}>{t('departure.clear', locale)}</button>
        </p>
      {/snippet}
      <Peek
        open={sheetKind !== null}
        label={t(sheetKind === 'gig' ? 'pass.label' : 'pass.label_date', locale)}
        where={sheetKind === 'gig' ? `${t('pass.when_today', locale)} · Toulouse` : `${t('pass.when_today', locale)} · ${tripTitle}`}
        closeLabel={t('peek.close', locale)}
        phone={widthMode === 'phone'}
        onclose={() => (sheetKind = null)}
      >
        {#if sheetKind === 'gig'}
          <Ficha
            {locale}
            project={{ slug: DEV_PROJECT_A.slug, name: DEV_PROJECT_A.name, accent: DEV_PROJECT_A.accent ?? null, initials: DEV_PROJECT_A.initials ?? null }}
            eye="HOY · EN 55 MIN"
            eyeUrgent
            title={phraseText(gigPhrase)}
            phrase={gigPhrase}
            at={gigTime}
            atDoor={{ label: t('ficha.edit_time', locale), onclick: () => (editingGigTime = !editingGigTime) }}
            timeEdit={editingGigTime ? gigTimeEdit : undefined}
            leans={gigStatus === 'option'}
            label={t('pass.label', locale)}
          >
            {#snippet more()}
              <button type="button" class="peek__x" aria-label={t('ficha.more_actions', locale)} onclick={() => {}}>
                <MoreGlyph />
              </button>
            {/snippet}
            {#snippet tag()}
              <button
                type="button"
                class="pass__tag"
                onclick={() => (gigStatus = gigStatus === 'confirmed' ? 'option' : 'confirmed')}
              >{gigStatus === 'confirmed' ? 'Confirmada' : 'Opción'}<span class="status-caret" aria-hidden="true">▾</span></button>
            {/snippet}
            {#snippet subline()}
              <button type="button" class="ficha__door" onclick={() => (editingGigPlace = !editingGigPlace)}>
                {gigDateLabel} · {gigVenue} · {gigAddress}
              </button>
              {#if editingGigPlace}
                <div class="ficha__place-edit">
                  <label class="wb__drawer-field"><span>Fecha</span><input class="pass__in" bind:value={gigDateLabel} /></label>
                  <label class="wb__drawer-field"><span>Sala</span><input class="pass__in" bind:value={gigVenue} /></label>
                  <label class="wb__drawer-field"><span>Dirección</span><input class="pass__in" bind:value={gigAddress} /></label>
                  <div><button type="button" class="pass__btn" onclick={() => (editingGigPlace = false)}>{t('pass.done', locale)}</button></div>
                </div>
              {/if}
            {/snippet}
            {#snippet timeline()}
              <FichaTimeline
                rows={gigTimelineRows}
                bind:openId={gigTimelineOpen}
                onadd={() => (gigAddMomentOpen = !gigAddMomentOpen)}
                addOpen={gigAddMomentOpen}
                {locale}
              >
                {#snippet drawer(row)}
                  {#if row.id === 'm-van'}
                    <div class="wb__drawer-fields">
                      <label class="wb__drawer-field"><span>Quién conduce</span><input class="pass__in" bind:value={gigDriver} /></label>
                      <span class="wb__drawer-note">Furgo 9 plazas · 4h30 · salida 9h Barcelona</span>
                    </div>
                  {:else if row.id === 'm-load'}
                    <div class="wb__drawer-fields">
                      <label class="wb__drawer-field"><span>Nota de carga</span><textarea rows="2" class="pass__in wb__drawer-area" bind:value={gigLoadNote}></textarea></label>
                    </div>
                  {:else if row.id === 'm-lunch'}
                    <div class="wb__drawer-fields">
                      <label class="wb__drawer-field"><span>Sitio y reserva</span><input class="pass__in" bind:value={gigLunchPlace} /></label>
                    </div>
                  {:else if row.id === 'm-sound'}
                    <div class="wb__drawer-fields">
                      <label class="wb__drawer-field"><span>Nota técnica</span><input class="pass__in" bind:value={gigSoundNote} /></label>
                    </div>
                  {:else if row.id === 'm-show'}
                    <div class="wb__drawer-fields">
                      <label class="wb__drawer-field"><span>Hora de función</span><input class="pass__in" bind:value={gigTime} /></label>
                    </div>
                  {:else if row.id === 'm-hotel'}
                    <div class="wb__drawer-fields">
                      <label class="wb__drawer-field"><span>Habitaciones</span><input class="pass__in" bind:value={gigRooms} /></label>
                      <label class="wb__drawer-field"><span>Quién paga</span><input class="pass__in" bind:value={gigPaidBy} /></label>
                    </div>
                  {:else}
                    <span class="wb__drawer-note">{row.main} · {row.sub ?? row.time}</span>
                  {/if}
                {/snippet}
                {#snippet addDrawer()}
                  <form class="wb__drawer-fields" onsubmit={addDemoMoment}>
                    <div class="wb__add-row">
                      <label class="wb__drawer-field"><span>Hora</span><input class="pass__in" placeholder="19h" bind:value={newMomentTime} /></label>
                      <label class="wb__drawer-field"><span>Momento</span><input class="pass__in" placeholder="Cena equipo" bind:value={newMomentTitle} required /></label>
                    </div>
                    <div><button type="submit" class="pass__btn">{t('ui.save', locale)}</button></div>
                  </form>
                {/snippet}
              </FichaTimeline>
            {/snippet}
            {#snippet acts()}
              <nav class="piece__acts piece__acts--stacked piece__acts--card" aria-label={t('ahora.actions', locale)}>
                <a class="piece__act" href="#map" onclick={(e) => e.preventDefault()}>
                  <span class="piece__act-stack">
                    <span class="piece__big-word">{t('ahora.directions', locale)}</span>
                    <span class="piece__act-sub">{gigVenue}</span>
                  </span>
                </a>
                <a class="piece__act" href="#call" onclick={(e) => e.preventDefault()}>
                  <span class="piece__act-stack">
                    <span class="piece__big-word">{t('ahora.call', locale)}</span>
                    <span class="piece__act-sub">Julien · Régie</span>
                  </span>
                </a>
                <button type="button" class="piece__chat piece__chat--unread" aria-label="Chat del equipo · 3 nuevos">
                  <svg class="piece__icon piece__icon--chat" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                    ><path d="M13.5 7.75a5.5 5.5 0 0 1-8.25 4.76L2.25 13.5l.99-3A5.5 5.5 0 1 1 13.5 7.75Z" /></svg
                  ><span class="piece__chat-n">3</span>
                </button>
              </nav>
            {/snippet}
            {#snippet people()}
              <section class="ficha-section">
                <div class="ficha-section__head">
                  <h2 class="block-title block-title--s wb__sec-h">{t('ficha.people', locale)}</h2>
                  <span class="ficha-row__label">{gigCrew.length} van</span>
                </div>
                <div class="ficha-chips">
                  {#each gigCrew as person (person)}
                    <span class="ficha-person">
                      <span class="ficha-avatar" aria-hidden="true">{initialsOf(person)}</span>
                      <span>{person}</span>
                    </span>
                  {/each}
                  {#if !addingCrew}
                    <button type="button" class="ficha-add" onclick={() => (addingCrew = true)}>+ Persona</button>
                  {/if}
                </div>
                {#if addingCrew}
                  <form class="wb__crew-form" onsubmit={addDemoCrew}>
                    <input class="wb__paper-in" placeholder="Nombre…" bind:value={newCrewName} required />
                    <button type="submit" class="ficha-call">{t('ui.save', locale)}</button>
                    <button type="button" class="wb__paper-cancel" onclick={() => (addingCrew = false)}>{t('create.cancel', locale)}</button>
                  </form>
                {/if}
                <div class="ficha-contact">
                  <div class="ficha-contact__who">
                    <span class="ficha-avatar" aria-hidden="true">JM</span>
                    <div class="ficha-contact__info">
                      <span class="ficha-contact__name">Julien Morel</span>
                      <span class="ficha-contact__role">Régie · {gigVenue} · +33 6 42 18 90 12</span>
                    </div>
                  </div>
                  <a class="ficha-call" href="tel:+33642189012" onclick={(e) => e.preventDefault()}>
                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M14.2 11.3v2a1.3 1.3 0 0 1-1.4 1.3 13 13 0 0 1-5.7-2 12.8 12.8 0 0 1-4-4 13 13 0 0 1-2-5.7A1.3 1.3 0 0 1 2.4 1.5h2a1.3 1.3 0 0 1 1.3 1.1c.1.6.2 1.2.4 1.8a1.3 1.3 0 0 1-.3 1.4l-.8.8a10.5 10.5 0 0 0 4 4l.8-.8a1.3 1.3 0 0 1 1.4-.3c.6.2 1.2.4 1.8.4a1.3 1.3 0 0 1 1.2 1.4Z" />
                    </svg>
                    {t('ahora.call', locale)}
                  </a>
                </div>
              </section>
            {/snippet}
            {#snippet papers()}
              <FichaPapers
                performanceId="dev-perf-garonne"
                workspaceId={DEV_WS.id}
                materials={demoMaterials}
                canEdit={true}
                roadsheetUnshared={!gigRoadsheetShared}
                onShare={() => (gigRoadsheetShared = !gigRoadsheetShared)}
                sharedNote={gigSharedNote}
                onSaveSharedNote={async (next) => { gigSharedNote = next ?? ''; }}
                onAddMaterial={(input) => {
                  demoMaterials = [
                    {
                      id: `mat-${Date.now()}`,
                      kind: input.kind,
                      direction: input.direction,
                      url: input.url,
                      notes: input.notes,
                      uploaded_at: new Date().toISOString(),
                      scope: 'performance',
                    },
                    ...demoMaterials,
                  ];
                }}
                onRemoveMaterial={(assetId) => {
                  demoMaterials = demoMaterials.filter((m) => m.id !== assetId);
                }}
                {locale}
              >
                {#snippet privateNotes()}
                  <FichaNote {locale}>
                    <textarea class="wb__priv-area" rows="2" bind:value={gigPrivateNote}></textarea>
                  </FichaNote>
                {/snippet}
              </FichaPapers>
            {/snippet}
            {#snippet money()}
              <section class="ficha-section">
                <h2 class="block-title block-title--s ficha-section__head">{t('ficha.money', locale)}</h2>
                <div class="ficha-row">
                  <span class="ficha-row__label">{t('perf.bolo', locale)}</span>
                  <span>2 funciones · <strong>5.200 €</strong></span>
                  <span class="ficha-row__act"><a class="fact-act hit" href="#cuentas" onclick={(e) => e.preventDefault()}>{t('peek.open_books', locale)} ›</a></span>
                </div>
                <FichaExpenses
                  anchorKind="performance"
                  anchorId="dev-perf-garonne"
                  anchorLabel={`Toulouse · ${gigVenue}`}
                  workspaceId={DEV_WS.id}
                  fixtureItems={demoExpenses}
                  onAddFixture={(input) => {
                    demoExpenses = [
                      {
                        id: `exp-${Date.now()}`,
                        workspace_id: DEV_WS.id,
                        bolo_id: 'dev-bolo-garonne',
                        line_id: null,
                        project_id: null,
                        category: input.category,
                        description: input.description,
                        amount: input.amount,
                        currency: 'EUR',
                        incurred_on: DEV_TODAY,
                        reimbursed: false,
                        notes: null,
                        counterparty: null,
                        created_at: new Date().toISOString(),
                        paid_by_person_id: null,
                        paid_by_name: input.paidBy ?? 'Tú',
                        reimbursed_on: null,
                        receipt_url: null,
                      },
                      ...demoExpenses,
                    ];
                  }}
                  onRemoveFixture={(id) => {
                    demoExpenses = demoExpenses.filter((x) => x.id !== id);
                  }}
                  {locale}
                />
              </section>
            {/snippet}
          </Ficha>
        {:else if sheetKind === 'trip'}
          <Ficha
            {locale}
            project={{ slug: DEV_PROJECT_A.slug, name: DEV_PROJECT_A.name, accent: DEV_PROJECT_A.accent ?? null, initials: DEV_PROJECT_A.initials ?? null }}
            eye={t('pass.when_today', locale)}
            title={tripTitle}
            phrase={tripPhrase}
            at={sheetHour}
            now={sheetHour ? tripClearNow : undefined}
            label={t('pass.label_date', locale)}
          >
            {#snippet timeline()}
              <FichaTimeline
                rows={[
                  {
                    id: 't-dep',
                    kind: sheetHour ? 'stage' : 'missing',
                    time: sheetHour ?? '',
                    main: sheetHour ? 'Salida · Girona → El Masnou' : t('ficha.missing_departure', locale),
                    sub: sheetHour ? 'Conduce Bernat' : t('ficha.add_departure', locale),
                    missing: !sheetHour,
                    onpick: () => chooserEl?.showPopover?.(),
                  },
                ]}
                {locale}
              />
              <div
                class="wb__popover"
                popover
                id="wb-dep-popover"
                bind:this={chooserEl}
                ontoggle={onSheetChooserToggle}
              >
                <DepartureChooser
                  bind:this={sheetChooserComp}
                  day={DEV_TODAY}
                  zone={DEV_TZ}
                  viewerTz={DEV_TZ}
                  {locale}
                  hideLabel
                  autoFocus
                  onpick={pickSheetHour}
                />
              </div>
            {/snippet}
            {#snippet people()}
              <section class="ficha-section">
                <h2 class="block-title block-title--s ficha-section__head">{t('ficha.people', locale)}</h2>
                <p class="ficha-row"><span class="ficha-row__label">Viajan</span><span>Bernat, Anouk, Pau</span></p>
              </section>
            {/snippet}
            {#snippet money()}
              <section class="ficha-section">
                <h2 class="block-title block-title--s ficha-section__head">{t('ficha.money', locale)}</h2>
                <FichaExpenses
                  anchorKind="project"
                  anchorId={DEV_PROJECT_A.id}
                  anchorLabel={tripTitle}
                  workspaceId={DEV_WS.id}
                  fixtureItems={demoExpenses}
                  {locale}
                />
              </section>
            {/snippet}
          </Ficha>
        {/if}
      </Peek>
    </div>
  </QueryClientProvider>
{/if}

<style>
  @layer components {
    .wb {
      min-block-size: 100svh;
      padding-block-end: var(--space-2xl);
      background: var(--bg);
      color: var(--text-color);
    }
    .wb__bar {
      position: sticky;
      inset-block-start: 0;
      z-index: var(--z-sticky);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      padding: var(--space-s) var(--gutter);
      background: var(--bg);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .wb__brand {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing-loose);
      text-transform: uppercase;
      color: var(--text-muted);
    }
    .wb__controls {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-s);
    }
    .wb__group {
      display: inline-flex;
      gap: var(--space-2xs);
    }
    .wb__btn {
      padding: var(--space-2xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--btn-border-radius);
      background: none;
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      cursor: pointer;
    }
    .wb__btn[aria-pressed='true'] {
      border-color: var(--text-color);
      color: var(--heading-color);
    }
    /* Phone column (390px ≈ 24.375rem) or desktop column (48rem). */
    .wb__stage {
      display: grid;
      gap: var(--space-xl);
      inline-size: min(100%, 24.375rem);
      margin-inline: auto;
      padding: var(--space-l) var(--gutter);
    }
    .wb--desk .wb__stage {
      inline-size: min(100%, 48rem);
    }
    .wb__case {
      display: grid;
      gap: var(--space-xs);
    }
    .wb__meta {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-s);
    }
    .wb__label {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--mono-letter-spacing-loose);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .wb__open {
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-color);
      font-size: var(--text-xs);
      font-weight: 500;
      cursor: pointer;
    }
    .wb__choosers {
      display: grid;
      gap: var(--space-m);
    }
    .wb__popover {
      inline-size: min(var(--chooser-inline), calc(100vw - 2 * var(--gutter)));
      padding: 0;
      border: 0;
      background: transparent;
      overflow: visible;
    }
    .wb__popover:popover-open {
      display: block;
    }
    @supports (position-area: block-end) {
      .wb__popover {
        inset: auto;
        margin: var(--space-xs) 0;
        position-area: block-end span-inline-start;
        position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;
      }
    }
    .wb__sheet-clear {
      margin: 0;
    }
    .wb__quiet-act {
      padding: 0;
      border: 0;
      background: none;
      color: var(--surface-focus-muted);
      font: inherit;
      font-size: var(--text-s);
      cursor: pointer;
    }
    .wb__time-in {
      inline-size: 4.5rem;
      text-align: end;
    }
    .wb__drawer-fields {
      display: grid;
      gap: var(--space-xs);
    }
    .wb__drawer-field {
      display: grid;
      gap: var(--space-2xs);
      font-size: var(--text-xs);
      color: var(--surface-focus-muted);
    }
    .wb__drawer-area {
      inline-size: 100%;
      resize: none;
      line-height: 1.4;
    }
    .wb__drawer-note {
      font-size: var(--text-xs);
      color: var(--surface-focus-muted);
    }
    .wb__add-row {
      display: grid;
      grid-template-columns: 5.5rem minmax(0, 1fr);
      gap: var(--space-xs);
    }
    .wb__sec-h {
      margin: 0;
    }
    .wb__crew-form {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs);
    }
    .wb__paper-in {
      flex: 1 1 8rem;
      min-inline-size: 0;
      min-block-size: var(--control-size-s);
      padding: var(--space-2xs) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--btn-border-radius);
      background: var(--bg);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
    }
    .wb__paper-cancel {
      appearance: none;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      cursor: pointer;
    }
    .wb__priv-area {
      box-sizing: border-box;
      inline-size: 100%;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-s);
      line-height: 1.45;
      field-sizing: content;
      resize: none;
    }
    .wb__priv-area:focus {
      outline: none;
    }
  }
</style>
