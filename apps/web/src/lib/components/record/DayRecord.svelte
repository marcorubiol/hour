<script lang="ts">
  /**
   * DayRecord: la ficha del día (ADR-307), lo que abre la tarjeta de Hoy. En
   * un día de gira la unidad que se vive es el día (el viaje por la mañana,
   * la función por la noche, el hotel), no un registro: la tarjeta ya es el
   * día (ADR-256 § 2), así que crece hasta esto, en el mismo orden:
   *
   *   1 qué y cuándo   el titular de la tarjeta, el mismo (`$lib/day-head`)
   *   2 ahora          «¿A qué hora salís?», «Salimos ahora» (ADR-297)
   *   3 dónde          los sitios del día con su hora (la salida, la sala,
   *                    dónde hemos quedado para comer, el hotel), cada uno
   *                    con su mapa; el hotel en su sitio
   *   4 quién          quién va, la conversación con la sala y el tablón
   *   5 el detalle     el viaje con sus tramos y billetes, la función parada
   *                    a parada (su nombre abre su ficha)
   *   6 lo que falta   una lista corta, una sola voz
   *   7 dinero         el bolo en una línea, para quien lo lee
   *
   * Lee lo mismo que Hoy (los feeds del pulso, el ámbito de los pins), así
   * que no pide nada nuevo y dice lo mismo que la tarjeta. Cada bloque guarda
   * en su sitio (ADR-139 p7).
   */
  import { createQuery } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { scheduleQuery } from '$lib/schedule-feed';
  import { placesByIdQuery } from '$lib/company-place-feed';
  import { placeName } from '$lib/company-place';
  import { seenNames } from '$lib/place-names.svelte';
  import { mealsOf } from '$lib/meal';
  import { appLocale, LOCALE_TAG, t } from '$lib/i18n';
  import { dualTime, formatDayLong, hourMark, localDayISO, viewerTimeZone } from '$lib/datetime';
  import { createPulseFeeds, pulseSlip, pulseSlipContext } from '$lib/pulse-feeds.svelte';
  import { dayAgenda, type AgendaPoint } from '$lib/day-agenda';
  import { dayHead, dayWords } from '$lib/day-head';
  import { dayHolds, editHostOf, holdPast } from '$lib/day-things';
  import { savedMark } from '$lib/saved-mark.svelte';
  import HoldDecide from '$lib/components/HoldDecide.svelte';
  import SavedLine from '$lib/components/SavedLine.svelte';
  import { scopePulseInput } from '$lib/hoy';
  import { usePins } from '$lib/stores/pins.svelte';
  import { buildLineIndex, buildProjectIndex, resolveScope, type NavWorkspace, type RawLine } from '$lib/nav';
  import { activeProjectsQueryOptions, allLinesQueryOptions, workspacesQueryOptions } from '$lib/nav-queries';
  import { perfWorkspaceId, type DateEvent, type PerformanceEvent, type SlipKind } from '$lib/month-events';
  import { performancePageQuery } from '$lib/ahora-feeds.svelte';
  import { stagePlace } from '$lib/travel-stage';
  import { peopleOf } from '$lib/people';
  import { logisticsLines, mapsHref, telHref, venueCall } from '$lib/ahora';
  import type { Json } from '$lib/db-types';
  import type { MissingItem } from '$lib/components/MissingBand.svelte';
  import Ficha from './Ficha.svelte';
  import FichaTalk from './FichaTalk.svelte';
  import BoloLine from './BoloLine.svelte';
  import MapLink from '$lib/components/MapLink.svelte';
  import TripDeparture, { type TripLead } from '$lib/components/TripDeparture.svelte';
  import { pieceFor } from '$lib/piece.svelte';
  import TravelStages from '$lib/components/planner/TravelStages.svelte';
  import RunningOrder from '$lib/components/RunningOrder.svelte';
  import StayBlock from '$lib/components/StayBlock.svelte';
  import DayStops from '$lib/components/DayStops.svelte';
  import WhoGoes from '$lib/components/planner/WhoGoes.svelte';
  import RecordState from '$lib/components/RecordState.svelte';

  let { day }: { day: string } = $props();

  const locale = appLocale();
  const viewerTz = viewerTimeZone();
  const today = localDayISO();
  let now = $state(new Date());
  $effect(() => {
    const id = setInterval(() => (now = new Date()), 60_000);
    return () => clearInterval(id);
  });

  // ── The same rows as Hoy, in the same scope ────────────────────────────
  const feeds = createPulseFeeds(() => today);
  const pins = usePins();
  const workspacesQuery = createQuery(workspacesQueryOptions());
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  const linesQuery = createQuery(allLinesQueryOptions());
  let workspaces = $derived<NavWorkspace[]>($workspacesQuery.data?.items ?? []);
  let scope = $derived(
    resolveScope(
      pins.pins,
      workspaces,
      buildLineIndex(workspaces, ($linesQuery.data?.items as RawLine[]) ?? []),
      buildProjectIndex(workspaces, $projectsQuery.data?.items ?? []),
    ),
  );
  let input = $derived(
    scopePulseInput({ performances: feeds.performances, dates: feeds.dates, viewerTz, axis: feeds.axis, me: feeds.personId }, scope),
  );
  let agenda = $derived(dayAgenda(input, day, now));
  const cap = (x: string) => (x ? x[0].toLocaleUpperCase() + x.slice(1) : x);
  const kindLabel = (kind: SlipKind) => cap(t(`planner.kind_${kind}`, locale));
  /** «Lo siguiente»: the card's focus, so both mark the same stop (ADR-307 § 8). */
  let focusPoint = $derived(agenda.focus !== null ? agenda.points[agenda.focus] : null);
  let slipCtx = $derived(pulseSlipContext(feeds.workspaces, viewerTz, (kind: SlipKind) => t(`planner.kind_${kind}`, locale)));
  let words = $derived(dayWords({ locale, viewerTz, slipCtx, day }));
  let head = $derived(
    agenda.focus !== null ? dayHead(agenda, { locale, viewerTz, slipCtx, day, now, me: feeds.personId, today }) : null,
  );

  // ── What the day holds: its trips, its performances, its other dates ───
  let holds = $derived(dayHolds(agenda.points));
  let trips = $derived(holds.trips);
  let others = $derived(holds.others);
  let perfs = $derived(holds.perfs);
  let main = $derived(holds.main);
  /** Whose space the day's stops are read in: its first trip's, else its performance's. */
  let stopsWs = $derived(trips[0]?.project?.workspace_id ?? (main ? perfWorkspaceId(main) : null) ?? null);
  const pointOf = (id: string) => agenda.points.find((p) => p.ref.row.id === id) ?? null;
  const tzOf = (id: string) => pointOf(id)?.tz || viewerTz;
  const hour = (iso: string, tz: string | null) => hourMark(dualTime(iso, tz, viewerTz).primary).replace(/^0(\d)/, '$1');
  const spaceSlug = (wsId: string | null | undefined) => feeds.workspaces.find((w) => w.id === wsId)?.slug ?? '';
  const hrefOf = (p: AgendaPoint | null) => (p ? (pulseSlip(p.ref, day, slipCtx).href ?? null) : null);

  /* The main performance's page (one key with the pocket's preload of today
     and tomorrow, ADR-292): its venue's address and its conversation. */
  type PerfPage = {
    performance: {
      logistics?: Json | null;
      venue: { address?: string | null; city?: string | null; contacts?: Json | null } | null;
      conversation?: {
        id: string;
        slug: string | null;
        organization?: { name: string } | null;
        person?: { full_name?: string | null; organization_name?: string | null } | null;
      } | null;
    };
  };
  let mainWs = $derived(main ? spaceSlug(perfWorkspaceId(main)) : '');
  const pageQuery = createQuery(
    ownedStore(() => ({ ...performancePageQuery<PerfPage>(mainWs, main?.slug ?? main?.id ?? ''), enabled: Boolean(main && mainWs) })),
  );
  let page = $derived($pageQuery.data?.performance ?? null);
  let conversation = $derived.by(() => {
    const c = page?.conversation;
    if (!c || !mainWs) return null;
    const name = c.organization?.name || c.person?.organization_name || c.person?.full_name || '';
    return name ? { name, href: `/h/${mainWs}/conversation/${encodeURIComponent(c.slug || c.id)}` } : null;
  });
  let mainHref = $derived(main ? hrefOf(pointOf(main.id)) : null);
  /* What the gig day's card used to say (ADR-203 § 4), here in «dónde»: the
     load and the venue's call. */
  let loadAccess = $derived(logisticsLines(page?.logistics).load_access ?? null);
  let call = $derived(venueCall(page?.venue?.contacts));

  /* WHAT THE DAY EDITS, AND WHO MAY: its show, else its trip, else its other
     date with a project. The hotel and «quién va» hang from it, and the
     right is the server's own (`edit:performance` on its project, the rule
     the hotel's insert and the running order's doc check), read from the
     running order of that thing: with a trip or a rehearsal alone, too. */
  let host = $derived(editHostOf(holds));
  let editHost = $derived(host?.target === 'date' ? host.row : null);
  const editQuery = createQuery(ownedStore(() => scheduleQuery(host?.target ?? 'performance', host?.row.id ?? '', Boolean(host))));
  let canEdit = $derived($editQuery.data?.can_edit === true);
  /* Where we meet to eat (ADR-308): the meals of the day's running order
     (its show's, else its first other day's), each a place with its hour. */
  let mealHost = $derived(main ? null : (others[0] ?? null));
  const hostQuery = createQuery(ownedStore(() => scheduleQuery('date', mealHost?.id ?? '', Boolean(mealHost))));
  let meals = $derived(mealsOf((main ? $editQuery.data?.slots : $hostQuery.data?.slots) ?? []));
  let mealTz = $derived(main ? main.venue?.timezone || tzOf(main.id) : mealHost ? mealHost.venue?.timezone || tzOf(mealHost.id) : viewerTz);
  const mealNames = createQuery(
    ownedStore(() => placesByIdQuery(meals.map((m) => m.place_id).filter((x): x is string => Boolean(x)), locale)),
  );
  let mealPlaces = $derived(new Map(($mealNames.data?.items ?? []).map((p) => [p.id, p] as const)));
  let stayProject = $derived(main?.project ?? editHost?.project ?? null);

  // ── 3 · The places of the day, with their hour ─────────────────────────
  type Place = { key: string; at: string | null; what: string; label: string; map: (string | null | undefined)[]; sort?: string | null };
  let places = $derived.by((): Place[] => {
    const out: Place[] = [];
    for (const d of trips) {
      // Its ends are its legs' even before they have an hour: a trip whose
      // cities are only written on its legs still says where it goes.
      const legs = d.stages ?? [];
      const first = legs[0];
      const last = legs[legs.length - 1];
      const tz = tzOf(d.id);
      const from = first ? stagePlace(first.from_city, first.from_place) : d.origin_city;
      const to = last ? stagePlace(last.to_city, last.to_place) : (d.destination_city ?? d.city);
      if (from)
        out.push({ key: `${d.id}-from`, at: first?.depart_at ? hour(first.depart_at, first.depart_tz ?? tz) : null, what: t('ficha.depart', locale), label: from, map: [first?.from_place, first?.from_city ?? d.origin_city], sort: first?.depart_at ?? null });
      if (to)
        out.push({ key: `${d.id}-to`, at: last?.arrive_at ? hour(last.arrive_at, last.arrive_tz ?? tz) : null, what: t('ficha.arrive', locale), label: to, map: [last?.to_place, last?.to_city ?? d.destination_city ?? d.city], sort: last?.arrive_at ?? null });
    }
    for (const p of perfs) {
      const first = agenda.points.find((x) => x.ref.row.id === p.id && x.at);
      const venue = p.venue?.name ?? p.venue_name;
      const addr = p.id === main?.id ? page?.venue?.address : null;
      out.push({
        key: p.id,
        at: first?.at ? hour(first.at, first.tz) : null,
        // What is done there at that hour (the load-in at 12h), not «Función».
        what: first ? cap(words.word(first)) || cap(t('planner.kind_show', locale)) : cap(t('planner.kind_show', locale)),
        label: [venue, p.venue?.city ?? p.city].filter(Boolean).join(' · '),
        map: addr ? [addr, p.venue?.city ?? p.city] : [venue, p.venue?.city ?? p.city],
        sort: first?.at ?? null,
      });
    }
    for (const d of others) {
      const pt = pointOf(d.id);
      // Its name first («Ràdio Girona»), as the head says it, then its place.
      const label = [...new Set([d.title, d.venue_name, d.city].filter(Boolean))].join(' · ');
      if (label) out.push({ key: d.id, at: pt?.at ? hour(pt.at, pt.tz) : null, what: kindLabel((d.kind as SlipKind) ?? 'other'), label, map: [d.venue_name, d.city], sort: pt?.at ?? null });
    }
    // «21h · Cena · Le Bibent», before the first place with a later hour.
    const later = (at: string) => out.findIndex((x) => x.sort && Date.parse(x.sort) > Date.parse(at));
    const city = main?.venue?.city ?? main?.city ?? mealHost?.city ?? null;
    for (const m of meals) {
      const p = m.place_id ? mealPlaces.get(m.place_id) : null;
      const label = (p ? placeName(p, seenNames.map) : null) ?? m.address;
      if (!label) continue;
      const i = later(m.at);
      out.splice(i < 0 ? out.length : i, 0, {
        key: m.id,
        at: hour(m.at, mealTz),
        what: cap(t(m.kind === 'lunch' ? 'desk.anchor_lunch' : 'desk.anchor_dinner', locale)),
        label,
        map: p ? [label, p.address ?? p.city ?? city] : [m.address, city],
        sort: m.at,
      });
    }
    return out;
  });

  // ── 2 · An option past its deadline, decided here (revisión 30-11) ────
  /* The card says «opción · plazo pasado»; the ficha lets you confirm it or
     let it go with one touch. «Guardado · Deshacer» lives in the ficha, not
     in the option's row: a let-go option leaves the day. */
  let pastHolds = $derived(
    perfs.filter((p) => {
      const pt = pointOf(p.id);
      const sl = pt ? pulseSlip(pt.ref, day, slipCtx) : null;
      return sl?.cert === 'hold' && holdPast(sl.hold, today);
    }),
  );
  const holdMark = savedMark();
  let holdFail = $state('');
  function holdSaved(_next: 'confirmed' | 'cancelled', undo: () => Promise<void>) {
    holdFail = '';
    holdMark.mark(() => void undo().catch((err: unknown) => (holdFail = err instanceof Error ? err.message : t('perf.unexpected', locale))));
  }

  // ── 6 · What is missing, in one voice ──────────────────────────────────
  /* WHAT IS MISSING, the card's own (ADR-319): the same things its foot says,
     the whole list here; a trip without legs is said by its empty route. */
  let missing = $derived.by((): MissingItem[] =>
    (card?.falta ?? []).map((f) => ({ id: f.id, text: f.text, verbs: [{ label: f.verb.label, href: f.verb.href, onclick: f.verb.onclick, disabled: f.verb.busy }] })),
  );

  /* THE CARD, GROWN (ADR-319): the same line above, the same stop marked and
     the same three acts fixed at the sheet's foot as Hoy's card of this day. */
  let card = $derived(pieceFor({ day }));
  /** The day's trips' «Salimos ahora», when no card gives the acts. */
  let tripLeads = $state<Record<string, TripLead | null>>({});
  let ownLead = $derived(Object.values(tripLeads).find((l): l is TripLead => Boolean(l)) ?? null);

  let settled = $derived(feeds.settled);
  let title = $derived(head?.what || formatDayLong(day, LOCALE_TAG[locale]));
  let sub = $derived(
    head
      ? [head.sub, head.rest].filter(Boolean).join(' · ')
      : t(agenda.points.length > 0 ? 'desk.piece_done' : 'ficha.day_empty', locale),
  );
</script>

{#snippet nowPiece()}
  {#each pastHolds as p (p.id)}
    <div class="day-record__hold">
      <p class="day-record__hold-q">{t('record.missing_hold', locale)}{perfs.length + trips.length + others.length > 1 ? ` · ${p.venue?.name ?? p.venue_name ?? p.city ?? ''}` : ''}</p>
      <HoldDecide id={p.id} status={p.status} {locale} variant="piece" onsaved={holdSaved} onfailed={(m) => (holdFail = m)} />
    </div>
  {/each}
  <SavedLine saved={holdMark} {locale} testid="day-hold-saved" />
  {#if holdFail}<p class="day-record__hold-q" role="alert">{holdFail}</p>{/if}
  {#each trips as d (d.id)}
    <TripDeparture
      trip={d}
      tz={d.venue?.timezone || tzOf(d.id)}
      {viewerTz}
      {now}
      {locale}
      act
      onlead={(lead) => {
        if (tripLeads[d.id] !== lead) tripLeads = { ...tripLeads, [d.id]: lead };
      }}
    />
  {/each}
{/snippet}

<!-- The piece's acts of its own, when no card of this day gives them. -->
{#snippet ownActs()}
  {#if ownLead}
    <div class="piece__lead-act" data-testid="sheet-lead">
      <button type="button" class="piece__big" disabled={ownLead.busy} onclick={ownLead.run} data-testid="trip-departure-now"
        ><span class="piece__big-word">{ownLead.word}</span>{#if ownLead.hint}<span class="piece__big-sub">{ownLead.hint}</span>{/if}</button
      >
    </div>
  {/if}
{/snippet}

{#snippet wherePiece()}
  <section class="ficha-section" aria-label={t('ficha.places', locale)} data-testid="day-places">
    <!-- No places, no heading: the hotel alone says «Noche» under nothing. -->
    {#if places.length > 0 || loadAccess || call?.phone}<h2 class="block-title block-title--s ficha-section__head">{t('ficha.places', locale)}</h2>{/if}
    <!-- Label · value · verb (ADR-319): «Mapa» and «Llamar» beside their datum. -->
    {#each places as pl (pl.key)}
      <p class="ficha-row day-record__place">
        <span class="ficha-row__label" class:ficha-row__label--hour={Boolean(pl.at)}>{pl.at ?? pl.what}</span>
        <span>{#if pl.at}<span class="day-record__what">{pl.what}</span>{' · '}{/if}{pl.label}</span>
        {#if mapsHref(pl.map) !== null}<MapLink class="verb hit" parts={pl.map} changeIn="settings" ariaLabel={t('stops.map_aria', locale, { name: pl.label })}
            >{t('ahora.map', locale)}</MapLink
          >{/if}
      </p>
    {/each}
    {#if loadAccess}
      <p class="ficha-row"><span class="ficha-row__label">{t('ahora.load_access', locale)}</span><span>{loadAccess}</span></p>
    {/if}
    {#if call?.phone}
      <p class="ficha-row">
        <span class="ficha-row__label">{t('ahora.venue', locale)}</span>
        <span>{call.name || call.phone}{#if call.name}<span class="ficha-row__note">{call.phone}</span>{/if}</span>
        <a class="verb hit" href={telHref(call.phone)} data-testid="day-call" aria-label={call.name ? t('ahora.call_aria', locale, { name: call.name }) : t('ahora.call', locale)}
          >{t('ahora.call', locale)}</a
        >
      </p>
    {/if}
    {#if stayProject}
      <div class="day-record__stay" data-testid="day-stay">
        <h3 class="ficha-row__label">{t('ficha.night', locale)}</h3>
        <StayBlock
          projectId={stayProject.id}
          dayIso={day}
          performanceId={main?.id ?? null}
          dateId={main ? null : (editHost?.id ?? null)}
          city={main?.venue?.city ?? main?.city ?? (editHost ? (editHost.destination_city ?? editHost.city) : null) ?? null}
          country={main?.venue?.country ?? main?.country ?? null}
          {canEdit}
          {locale}
        />
      </div>
    {/if}
  </section>
{/snippet}

{#snippet whoPiece()}
  {#if main}
    {@const ws = perfWorkspaceId(main)}
    {#if ws}
      <section class="day-record__section" id="who-goes" aria-label={t('peek.who_goes', locale)}>
        <WhoGoes target="performance" id={main.id} workspaceId={ws} commitments={main.commitments} roster={main.person_ids ?? null} showRoster={false} compact editable={canEdit} {locale} />
      </section>
    {/if}
    <FichaTalk performanceId={main.id} {conversation} boardHref={mainHref ? `${mainHref}#board` : null} {locale} />
  {:else if editHost?.project}
    <section class="day-record__section" id="who-goes" aria-label={t('peek.who_goes', locale)}>
      <WhoGoes target="date" id={editHost.id} workspaceId={editHost.project.workspace_id} commitments={editHost.commitments} compact editable={canEdit} {locale} />
    </section>
  {/if}
{/snippet}

{#snippet detailPiece()}
  {#each trips as d (d.id)}
    {@const href = hrefOf(pointOf(d.id))}
    <section class="ficha-section" aria-label={t('peek.stages', locale)}>
      <h2 class="block-title block-title--s ficha-section__head">
        <span>{cap(t('planner.kind_travel_day', locale))}</span>
        {#if href}<a class="link-arrow day-record__open" {href} data-testid="day-open-trip">{[d.origin_city, d.destination_city ?? d.city].filter(Boolean).join(' → ') || t('peek.kind_date', locale)}</a>{/if}
      </h2>
      <TravelStages
        id={d.id}
        dayIso={day}
        tz={d.venue?.timezone || tzOf(d.id)}
        {locale}
        origin={d.origin_city ?? null}
        workspaceId={d.project?.workspace_id ?? null}
        going={peopleOf({ commitments: d.commitments }).personIds}
      />
    </section>
  {/each}
  {#each perfs as p (p.id)}
    {@const href = hrefOf(pointOf(p.id))}
    <section class="ficha-section" aria-label={cap(t('planner.kind_show', locale))}>
      <h2 class="block-title block-title--s ficha-section__head">
        <span>{cap(t('planner.kind_show', locale))}</span>
        {#if href}<a class="link-arrow day-record__open" {href} data-testid="day-open-performance">{p.venue?.name ?? p.venue_name ?? p.city ?? t('peek.kind_performance', locale)}</a>{/if}
      </h2>
      <RunningOrder target="performance" id={p.id} dayIso={day} tz={p.venue?.timezone || tzOf(p.id)} {viewerTz} {locale} placing="stops" title={t('pass.day_title', locale)} next={focusPoint?.ref.row.id === p.id ? focusPoint.at : null} />
    </section>
  {/each}
  {#each others as d (d.id)}
    {@const href = hrefOf(pointOf(d.id))}
    <!-- Each thing of the day opens its own ficha, second in the sheet with
         the pill back (ADR-300 § 3): a rehearsal too, not only a trip or a show. -->
    <section class="ficha-section" aria-label={kindLabel((d.kind as SlipKind) ?? 'other')}>
      <h2 class="block-title block-title--s ficha-section__head">
        <span>{kindLabel((d.kind as SlipKind) ?? 'other')}</span>
        {#if href}<a class="link-arrow day-record__open" {href} data-testid="day-open-date">{d.title || d.venue_name || d.city || t('peek.kind_date', locale)}</a>{/if}
      </h2>
      <RunningOrder target="date" id={d.id} dayIso={day} tz={d.venue?.timezone || tzOf(d.id)} {viewerTz} {locale} placing="stops" title={t('pass.day_title', locale)} next={focusPoint?.ref.row.id === d.id ? focusPoint.at : null} />
    </section>
  {/each}
  {#if stopsWs}
    <!-- The day's stops without a leg, taken off here too (30-11). -->
    <DayStops
      workspaceId={stopsWs}
      {day}
      performanceIds={perfs.map((p) => p.id)}
      edits={canEdit}
      tz={trips[0] ? tzOf(trips[0].id) : main ? tzOf(main.id) : viewerTz}
      {viewerTz}
      city={trips[0]?.destination_city ?? main?.venue?.city ?? main?.city ?? null}
      {locale}
    />
  {/if}
{/snippet}

{#snippet moneyPiece()}
  {#if main?.project}<BoloLine performanceId={main.id} projectId={main.project.id} {locale} />{/if}
{/snippet}

<div class="day-record" data-testid="day-record">
  {#if !settled}
    <RecordState loading error={null} missingText="" failedText="" onretry={() => {}} {locale} />
  {:else}
    <Ficha
      {locale}
      project={head?.eyeProject ? { slug: head.eyeProject.slug ?? null, name: head.eyeProject.name, accent: head.eyeProject.accent ?? null, initials: head.eyeProject.initials ?? null } : null}
      eye={card?.eye ?? head?.eye ?? ''}
      eyeNow={card ? card.eyeNow : (head?.eyeNow ?? false)}
      eyeUrgent={card?.urgent ?? false}
      {title}
      phrase={head?.phrase ?? null}
      at={head?.at ?? null}
      leans={head?.leans ?? false}
      {sub}
      label={t('peek.kind_day', locale)}
      testid="day-ficha"
      now={trips.length > 0 || pastHolds.length > 0 || holdMark.current || holdFail ? nowPiece : undefined}
      acts={card?.acts ?? (ownLead ? ownActs : undefined)}
      where={places.length > 0 || stayProject || loadAccess || call?.phone ? wherePiece : undefined}
      who={main || editHost?.project ? whoPiece : undefined}
      detail={agenda.points.length > 0 ? detailPiece : undefined}
      {missing}
      money={main?.project ? moneyPiece : undefined}
    />
  {/if}
</div>

<style>
  @layer components {
    .day-record {
      display: contents;
    }
    .day-record__section {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }
    .day-record__hold {
      display: grid;
      gap: var(--space-xs);
    }
    .day-record__hold-q {
      margin: 0;
      font-weight: 500;
    }
    .day-record__what {
      color: var(--text-muted);
    }
    .day-record__stay {
      display: grid;
      gap: var(--space-xs);
      margin-block-start: var(--space-xs);
    }
    .day-record__stay h3 {
      margin: 0;
    }
    .day-record__open {
      font-family: var(--font-sans);
      font-size: var(--text-s);
    }
  }
</style>
