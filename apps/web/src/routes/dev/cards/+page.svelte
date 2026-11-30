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
  import { datePhrase, phraseText } from '$lib/phrase';
  import { recommendedDeparture, typedHour } from '$lib/departure';
  import { countdownParts } from '$lib/ahora';
  import { dualTime, hourMark } from '$lib/datetime';
  import DeskDay from '$lib/components/desk/DeskDay.svelte';
  import DeskComing from '$lib/components/desk/DeskComing.svelte';
  import Ficha from '$lib/components/record/Ficha.svelte';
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
  let sheetOpen = $state(false);
  let sheetHour = $state<string | null>(null);
  let customTime = $state('');
  let customTimeRec = $state('');
  let chooserEl = $state<HTMLElement | undefined>();

  function setTheme(nextDark: boolean) {
    dark = nextDark;
    document.documentElement.dataset.theme = nextDark ? 'dark' : 'light';
  }

  onMount(() => {
    dark = document.documentElement.dataset.theme === 'dark';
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

  let parsedCustom = $derived(typedHour(DEV_TODAY, customTime, DEV_TZ));
  let parsedCustomLabel = $derived(parsedCustom ? hourMark(dualTime(parsedCustom, DEV_TZ, DEV_TZ).primary).replace(/^0(\d)/, '$1') : '');
  let parsedCustomRec = $derived(typedHour(DEV_TODAY, customTimeRec, DEV_TZ));
  let parsedCustomRecLabel = $derived(parsedCustomRec ? hourMark(dualTime(parsedCustomRec, DEV_TZ, DEV_TZ).primary).replace(/^0(\d)/, '$1') : '');

  // Example real recommendation: 4h30 drive to arrive by 19h → 13h45 with stop margin
  const demoArriveIso = `${DEV_TODAY}T18:00:00Z`; // 19h Madrid
  const demoRec = recommendedDeparture({
    day: DEV_TODAY,
    tz: DEV_TZ,
    nowMs: DEV_MORNING.getTime(),
    arriveByMs: Date.parse(demoArriveIso),
    tripSec: 4.5 * 3600,
  });
  function durLabel(minutes: number): string {
    const { h, m } = countdownParts(minutes);
    return h === 0 ? t('desk.dur_min', locale, { m }) : m === 0 ? t('desk.dur_h', locale, { h }) : t('desk.dur_hm', locale, { h, m });
  }
  const fmtHour = (iso: string) => hourMark(dualTime(iso, DEV_TZ, DEV_TZ).primary).replace(/^0(\d)/, '$1');

  function pickSheetHour(h: string) {
    sheetHour = h;
    chooserEl?.hidePopover?.();
  }

  function submitCustomHour(e: SubmitEvent) {
    e.preventDefault();
    if (!parsedCustom) return;
    sheetHour = parsedCustomLabel;
    customTime = '';
    chooserEl?.hidePopover?.();
  }

  function submitCustomRecHour(e: SubmitEvent) {
    e.preventDefault();
    if (!parsedCustomRec) return;
    sheetHour = parsedCustomRecLabel;
    customTimeRec = '';
    sheetOpen = true;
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
            <button type="button" class="wb__open" onclick={() => (sheetOpen = true)}>Abrir hoja ›</button>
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
          <span class="wb__label">2 · Selector de hora de salida (sin inventar horas · recomendación clicable)</span>
          <div class="wb__choosers">
            <div class="wb__chooser-card">
              <form class="wb__chooser-other" onsubmit={submitCustomHour}>
                <input
                  class="wb__time"
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  placeholder="9h30"
                  aria-label={t('departure.other_hour', locale)}
                  bind:value={customTime}
                />
                <button type="submit" class="btn--primary btn--s" disabled={!parsedCustom}
                  >{parsedCustomLabel ? t('departure.other_set_at', locale, { time: parsedCustomLabel }) : t('departure.other_set', locale)}</button
                >
              </form>
            </div>

            {#if demoRec}
              <div class="wb__chooser-card">
                <p class="wb__rec">
                  {t('departure.rec_lead', locale, { dur: durLabel(demoRec.durationMin), arrive: fmtHour(demoArriveIso) })}{' '}
                  <button type="button" class="wb__rec-btn" onclick={() => { sheetHour = fmtHour(demoRec.at); sheetOpen = true; }}
                    >{fmtHour(demoRec.at)}</button
                  >{' '}
                  {t(demoRec.withStops ? 'departure.rec_stops' : 'departure.rec_margin', locale)}
                </p>
                <form class="wb__chooser-other" onsubmit={submitCustomRecHour}>
                  <input
                    class="wb__time"
                    type="text"
                    inputmode="decimal"
                    autocomplete="off"
                    placeholder="9h30"
                    aria-label={t('departure.other_hour', locale)}
                    bind:value={customTimeRec}
                  />
                  <button type="submit" class="btn--primary btn--s" disabled={!parsedCustomRec}
                    >{parsedCustomRecLabel ? t('departure.other_set_at', locale, { time: parsedCustomRecLabel }) : t('departure.other_set', locale)}</button
                  >
                </form>
              </div>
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
          <span class="wb__label">4 · Día de función (antes del teatro + chat fijo)</span>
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

      <!-- Real Peek sheet for Trip to El Masnou: test «+ hora de salida» live -->
      <Peek
        open={sheetOpen}
        label={t('pass.label_date', locale)}
        where={`${t('pass.when_today', locale)} · ${tripTitle}`}
        closeLabel={t('peek.close', locale)}
        phone={widthMode === 'phone'}
        onclose={() => (sheetOpen = false)}
      >
        <Ficha
          {locale}
          project={{ slug: DEV_PROJECT_A.slug, name: DEV_PROJECT_A.name, accent: DEV_PROJECT_A.accent ?? null, initials: DEV_PROJECT_A.initials ?? null }}
          eye={t('pass.when_today', locale)}
          title={tripTitle}
          phrase={tripPhrase}
          at={sheetHour}
          label={t('pass.label_date', locale)}
        >
          {#snippet now()}
            {#if sheetHour}
              <p class="wb__sheet-clear">
                <button type="button" class="wb__quiet-act" onclick={() => (sheetHour = null)}>{t('departure.clear', locale)}</button>
              </p>
            {/if}
          {/snippet}
          {#snippet where()}
            <section class="ficha-section">
              <h2 class="block-title block-title--s ficha-section__head">{t('ficha.where', locale)}</h2>
              <p class="ficha-row"><span class="ficha-row__label">{t('ficha.leaves_from', locale)}</span><span>Girona</span></p>
              <p class="ficha-row"><span class="ficha-row__label">{t('ficha.goes_to', locale)}</span><span>El Masnou</span><span class="verb">{t('ahora.map', locale)}</span></p>
            </section>
          {/snippet}
          {#snippet detail()}
            <section class="ficha-section">
              <h2 class="block-title block-title--s ficha-section__head">{t('peek.stages', locale)}</h2>
              <div class="wb__add-row">
                {#if !sheetHour}
                  <button
                    type="button"
                    class="ficha-add hit"
                    popovertarget="wb-dep-popover"
                    style:anchor-name="--wb-dep-popover"
                  >{t('ficha.add_departure', locale)}</button>
                {/if}
                <button type="button" class="ficha-add hit">{t('ficha.add_leg', locale)}</button>
              </div>
              <div class="wb__chooser-card wb__popover" popover id="wb-dep-popover" bind:this={chooserEl} style:position-anchor="--wb-dep-popover">
                <form class="wb__chooser-other" onsubmit={submitCustomHour}>
                  <input class="wb__time" type="text" inputmode="decimal" autocomplete="off" placeholder="9h30" aria-label={t('departure.other_hour', locale)} bind:value={customTime} />
                  <button type="submit" class="btn--primary btn--s" disabled={!parsedCustom}
                    >{parsedCustomLabel ? t('departure.other_set_at', locale, { time: parsedCustomLabel }) : t('departure.other_set', locale)}</button
                  >
                </form>
              </div>
            </section>
          {/snippet}
        </Ficha>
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
      gap: var(--space-s);
    }
    .wb__chooser-card {
      display: grid;
      gap: var(--space-xs);
      inline-size: min(var(--chooser-inline), 100%);
      padding: var(--space-s) var(--space-m);
      border: var(--line-hairline) solid var(--dialog-edge);
      border-radius: var(--radius-l);
      background: var(--dialog-paper);
      color: var(--text-color);
      box-shadow: var(--box-shadow-3);
    }
    .wb__popover {
      display: none;
    }
    .wb__popover:popover-open {
      display: grid;
    }
    @supports (position-area: block-end) {
      .wb__popover {
        inset: auto;
        margin: var(--space-xs) 0;
        position-area: block-end span-inline-start;
        position-try-fallbacks: flip-block, flip-inline;
      }
    }
    .wb__rec {
      margin: 0;
      font-size: var(--text-s);
      line-height: 1.5;
      color: var(--text-muted);
    }
    .wb__rec-btn {
      display: inline-flex;
      align-items: center;
      padding: var(--space-2xs) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--btn-border-radius);
      background: var(--bg-box);
      color: var(--heading-color);
      font: inherit;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      line-height: 1.2;
      vertical-align: baseline;
      cursor: pointer;
      transition:
        background var(--transition),
        border-color var(--transition);
    }
    .wb__rec-btn:hover {
      background: var(--bg-box-hover);
      border-color: var(--heading-color);
    }
    .wb__chooser-other {
      display: flex;
      align-items: stretch;
      gap: var(--space-xs);
    }
    .wb__time {
      flex: 1 1 auto;
      min-inline-size: 0;
      min-block-size: var(--field-size);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--field-radius);
      background: none;
      color: var(--text-color);
      font: inherit;
      font-variant-numeric: tabular-nums;
    }
    .wb__add-row {
      display: inline-flex;
      flex-wrap: wrap;
      gap: var(--space-xs) var(--space-l);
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
  }
</style>
