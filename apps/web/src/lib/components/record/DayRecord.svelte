<script lang="ts">
  /**
   * DayRecord — la ficha abierta v4 de un día compuesto de gira (viaje +
   * comidas + función + hotel), con el mismo formato "tarjeta oscura que crece"
   * en móvil y 2 columnas en escritorio.
   *
   *   - Tarjeta oscura que crece: cabecera Hoy v4 (con estado y hora editables!),
   *     avisos (`HoldDecide`, `TripDeparture`), escaleta oscura unificada
   *     (tramos con conductor y billetes, momentos de la función y otros eventos,
   *     paradas y hotel con habitaciones/quién paga).
   *   - Papel: Gente (`WhoGoes`, `FichaTalk`) · Papeles (`FichaPapers` con la
   *     hoja técnica enviada/recibida en 1 toque!) · Dinero y Gastos
   *     (`BoloLine` con permiso + `FichaExpenses` para todo el equipo).
   */
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { mutateJSON } from '$lib/api';
  import { scheduleQuery } from '$lib/schedule-feed';
  import { appLocale, LOCALE_TAG, t } from '$lib/i18n';
  import { formatDayLong, localDayISO, viewerTimeZone } from '$lib/datetime';
  import { createPulseFeeds, pulseSlip, pulseSlipContext } from '$lib/pulse-feeds.svelte';
  import { dayAgenda, type AgendaPoint } from '$lib/day-agenda';
  import { dayHead } from '$lib/day-head';
  import SlideAct from '$lib/components/SlideAct.svelte';
  import { dayHolds, editHostOf, holdPast } from '$lib/day-things';
  import { savedMark } from '$lib/saved-mark.svelte';
  import HoldDecide from '$lib/components/HoldDecide.svelte';
  import SavedLine from '$lib/components/SavedLine.svelte';
  import Menu from '$lib/components/Menu.svelte';
  import { scopePulseInput } from '$lib/hoy';
  import { usePins } from '$lib/stores/pins.svelte';
  import { buildLineIndex, buildProjectIndex, resolveScope, type NavWorkspace, type RawLine } from '$lib/nav';
  import { activeProjectsQueryOptions, allLinesQueryOptions, workspacesQueryOptions } from '$lib/nav-queries';
  import { perfWorkspaceId, type SlipKind } from '$lib/month-events';
  import { performancePageQuery } from '$lib/ahora-feeds.svelte';
  import { peopleOf } from '$lib/people';
  import { logisticsLines, mapsHref, telHref, venueCall } from '$lib/ahora';
  import { DATE_STATUSES, dateStatusTone, invalidateDateFeeds } from '$lib/date';
  import {
    PERFORMANCE_MENU_STATUSES,
    performanceStatusLabel,
    performanceStatusTone,
  } from '$lib/performance';
  import { passToneVar } from './RecordPass.svelte';
  import type { Json } from '$lib/db-types';
  import Ficha from './Ficha.svelte';
  import FichaTalk from './FichaTalk.svelte';
  import FichaVenue from './FichaVenue.svelte';
  import TeamChatSheet from '$lib/components/TeamChatSheet.svelte';
  import FichaPapers, { type FichaMaterial } from './FichaPapers.svelte';
  import FichaExpenses from './FichaExpenses.svelte';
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
  import type { EatTarget } from '$lib/components/EatSheet.svelte';
  import { addToast } from '$lib/components/Toast.svelte';

  let { day }: { day: string } = $props();

  const locale = appLocale();
  const viewerTz = viewerTimeZone();
  const today = localDayISO();
  const queryClient = useQueryClient();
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
  let focusPoint = $derived(agenda.focus !== null ? agenda.points[agenda.focus] : null);
  let slipCtx = $derived(pulseSlipContext(feeds.workspaces, viewerTz, (kind: SlipKind) => t(`planner.kind_${kind}`, locale)));
  let head = $derived(
    agenda.focus !== null ? dayHead(agenda, { locale, viewerTz, slipCtx, day, now, me: feeds.personId, today }) : null,
  );

  // ── What the day holds ─────────────────────────────────────────────────
  let holds = $derived(dayHolds(agenda.points));
  let trips = $derived(holds.trips);
  let others = $derived(holds.others);
  let perfs = $derived(holds.perfs);
  let main = $derived(holds.main);
  let stopsWs = $derived(trips[0]?.project?.workspace_id ?? (main ? perfWorkspaceId(main) : null) ?? null);
  const pointOf = (id: string) => agenda.points.find((p) => p.ref.row.id === id) ?? null;
  const tzOf = (id: string) => pointOf(id)?.tz || viewerTz;
  const spaceSlug = (wsId: string | null | undefined) => feeds.workspaces.find((w) => w.id === wsId)?.slug ?? '';
  const hrefOf = (p: AgendaPoint | null) => (p ? (pulseSlip(p.ref, day, slipCtx).href ?? null) : null);

  type PerfPage = {
    performance: {
      id: string;
      workspace_id: string;
      status: string;
      shared_note?: string | null;
      logistics?: Json | null;
      hospitality?: Json | null;
      technical?: Json | null;
      venue: { name?: string | null; address?: string | null; city?: string | null; capacity?: number | null; contacts?: Json | null } | null;
      conversation?: {
        id: string;
        slug: string | null;
        organization?: { name: string } | null;
        person?: { full_name?: string | null; organization_name?: string | null } | null;
      } | null;
      asset_version?: Array<{
        id: string;
        kind: string;
        direction: string;
        url: string;
        notes: string | null;
        uploaded_at: string | null;
      }>;
    };
    line_materials?: FichaMaterial[];
  };
  let mainWs = $derived(main ? spaceSlug(perfWorkspaceId(main)) : '');
  const pageQuery = createQuery(
    ownedStore(() => ({ ...performancePageQuery<PerfPage>(mainWs, main?.slug ?? main?.id ?? ''), enabled: Boolean(main && mainWs) })),
  );
  let perfPage = $derived($pageQuery.data?.performance ?? null);
  let dayMaterials = $derived.by<FichaMaterial[]>(() => {
    const own: FichaMaterial[] = (perfPage?.asset_version ?? []).map((a) => ({ ...a, scope: 'performance' }));
    const inherited: FichaMaterial[] = ($pageQuery.data?.line_materials ?? []).filter((m) => !own.some((o) => o.id === m.id));
    return [...own, ...inherited];
  });
  let conversation = $derived.by(() => {
    const c = perfPage?.conversation;
    if (!c || !mainWs) return null;
    const name = c.organization?.name || c.person?.organization_name || c.person?.full_name || '';
    return name ? { name, href: `/app/${mainWs}/conversation/${encodeURIComponent(c.slug || c.id)}` } : null;
  });
  let mainHref = $derived(main ? hrefOf(pointOf(main.id)) : null);
  let loadAccess = $derived(logisticsLines(perfPage?.logistics).load_access ?? null);
  let call = $derived(venueCall(perfPage?.venue?.contacts));

  let host = $derived(editHostOf(holds));
  let editHost = $derived(host?.target === 'date' ? host.row : null);
  const editQuery = createQuery(ownedStore(() => scheduleQuery(host?.target ?? 'performance', host?.row.id ?? '', Boolean(host))));
  let canEdit = $derived($editQuery.data?.can_edit === true);
  let stayProject = $derived(main?.project ?? editHost?.project ?? null);

  // ── Editable status & start time on the day's head ─────────────────────
  const headSaved = savedMark();
  let editStartNonce = $state(0);

  const patchMainPerf = createMutation({
    mutationFn: (body: Record<string, unknown>) =>
      mutateJSON('PATCH', `/api/performances/${encodeURIComponent(main!.slug ?? main!.id)}?ws=${encodeURIComponent(mainWs)}`, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['performance'] });
      void queryClient.invalidateQueries({ queryKey: ['pulse-performances'] });
      void queryClient.invalidateQueries({ queryKey: ['planner-performances'] });
    },
    onError: (err) => addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
  });

  const patchEditDate = createMutation({
    mutationFn: (body: Record<string, unknown>) => mutateJSON('PATCH', `/api/dates/${encodeURIComponent(editHost!.id)}`, body),
    onSuccess: () => invalidateDateFeeds(queryClient),
    onError: (err) => addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
  });

  function changePerfStatus(next: string) {
    if (!main) return;
    const prev = main.status;
    $patchMainPerf.mutate({ status: next }, { onSuccess: () => headSaved.mark(() => $patchMainPerf.mutate({ status: prev })) });
  }
  function changeDateStatus(next: string) {
    if (!editHost) return;
    const prev = editHost.status;
    $patchEditDate.mutate({ status: next }, { onSuccess: () => headSaved.mark(() => $patchEditDate.mutate({ status: prev })) });
  }
  async function saveDaySharedNote(next: string | null) {
    if (!main || !mainWs) return;
    await $patchMainPerf.mutateAsync({ shared_note: next });
  }

  // ── Past holds ─────────────────────────────────────────────────────────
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

  // ── EatSheet ───────────────────────────────────────────────────────────
  let Eat = $state<typeof import('$lib/components/EatSheet.svelte').default | null>(null);
  let eatOpen = $state(false);
  let eatChoice = $state<{ kind: 'lunch' | 'dinner'; at?: string | null } | null>(null);
  async function openEat(kind?: 'lunch' | 'dinner', at?: string) {
    eatChoice = kind ? { kind, at: at ?? null } : null;
    if (!Eat) Eat = (await import('$lib/components/EatSheet.svelte')).default;
    eatOpen = true;
  }
  let eatTargets = $derived.by<EatTarget[]>(() => {
    const out: EatTarget[] = [];
    const venueName = main?.venue?.name ?? main?.venue_name ?? editHost?.venue_name ?? null;
    const city = main?.venue?.city ?? main?.city ?? editHost?.destination_city ?? editHost?.city ?? null;
    if (venueName || city) {
      out.push({ near: 'venue', where: [perfPage?.venue?.address ?? venueName, city], venueId: main?.venue?.id ?? null, city });
    }
    return out;
  });

  let card = $derived(pieceFor({ day }));
  let tripLeads = $state<Record<string, TripLead | null>>({});
  let ownLead = $derived(Object.values(tripLeads).find((l): l is TripLead => Boolean(l)) ?? null);

  let settled = $derived(feeds.settled);
  let title = $derived(head?.what || formatDayLong(day, LOCALE_TAG[locale]));
  let sub = $derived(
    head
      ? [head.sub, head.rest].filter(Boolean).join(' · ')
      : t(agenda.points.length > 0 ? 'desk.piece_done' : 'ficha.day_empty', locale),
  );
  let mainWorkspaceId = $derived(main ? perfWorkspaceId(main) : (editHost?.project?.workspace_id ?? null));
  let talkOpen = $state(false);
  let talkHighlight = $state<string | null>(null);
  $effect(() => {
    if (!talkOpen) talkHighlight = null;
  });
</script>

{#snippet statusTag()}
  {#if main && canEdit && mainWs}
    <Menu
      label={t('perf.status_menu', locale, { status: performanceStatusLabel(main.status, locale) })}
      align="start"
      triggerClass="pass__tag"
      triggerAttrs={{ 'data-testid': 'day-status', style: `--pass-tone: ${passToneVar(performanceStatusTone(main.status))}` }}
    >
      {#snippet trigger()}{performanceStatusLabel(main!.status, locale)}<span class="status-caret" aria-hidden="true">▾</span>{/snippet}
      {#snippet children({ close })}
        {#each PERFORMANCE_MENU_STATUSES as s (s)}
          <li role="none">
            <button
              type="button"
              role="menuitem"
              class="menu__item{s === main!.status ? ' menu__item--active' : ''}"
              onclick={() => { close(); if (s !== main!.status) changePerfStatus(s); }}
            >{performanceStatusLabel(s, locale)}</button>
          </li>
        {/each}
      {/snippet}
    </Menu>
  {:else if editHost && canEdit}
    <Menu
      label={t('perf.status_menu', locale, { status: t(`edit.status_${editHost.status}`, locale) })}
      align="start"
      triggerClass="pass__tag"
      triggerAttrs={{ 'data-testid': 'day-status', style: `--pass-tone: ${passToneVar(dateStatusTone(editHost.status))}` }}
    >
      {#snippet trigger()}{t(`edit.status_${editHost!.status}`, locale)}<span class="status-caret" aria-hidden="true">▾</span>{/snippet}
      {#snippet children({ close })}
        {#each DATE_STATUSES as s (s)}
          <li role="none">
            <button
              type="button"
              role="menuitem"
              class="menu__item{s === editHost!.status ? ' menu__item--active' : ''}"
              onclick={() => { close(); if (s !== editHost!.status) changeDateStatus(s); }}
            >{t(`edit.status_${s}`, locale)}</button>
          </li>
        {/each}
      {/snippet}
    </Menu>
  {/if}
{/snippet}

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

{#snippet ownActs()}
  {@const mainVenue = main?.venue?.name ?? main?.venue_name ?? null}
  {@const mainCity = main?.venue?.city ?? main?.city ?? null}
  {@const venueParts = main ? [perfPage?.venue?.address ?? mainVenue, mainCity] : []}
  {#if mapsHref(venueParts) !== null || call?.phone}
    <nav class="piece__acts piece__acts--stacked piece__acts--card" aria-label={t('ahora.actions', locale)} data-testid="sheet-acts">
      {#if mapsHref(venueParts) !== null}
        <MapLink class="piece__act" parts={venueParts} route changeIn="settings">
          <span class="piece__act-stack">
            <span class="piece__big-word">{t('ahora.directions', locale)}</span>
            {#if mainVenue}<span class="piece__act-sub">{mainVenue}</span>{/if}
          </span>
        </MapLink>
      {/if}
      {#if call?.phone}
        <a class="piece__act" href={telHref(call.phone)} data-testid="day-call">
          <span class="piece__act-stack">
            <span class="piece__big-word">{t('ahora.call', locale)}</span>
            {#if call.name}<span class="piece__act-sub">{call.name}</span>{/if}
          </span>
        </a>
      {/if}
    </nav>
  {/if}
  {#if ownLead}
    <div class="piece__lead-act" data-testid="sheet-lead">
      <SlideAct label={ownLead.word} hint={ownLead.hint} disabled={ownLead.busy} onconfirm={ownLead.run} testid="trip-departure-now" />
    </div>
  {/if}
{/snippet}

{#snippet timelinePiece()}
  <div class="day-record__timeline">
    {#each trips as d (d.id)}
      {@const href = hrefOf(pointOf(d.id))}
      <div class="day-record__block">
        <div class="day-record__block-head">
          <span class="day-record__block-eye">{cap(t('planner.kind_travel_day', locale))}</span>
          {#if href}<a class="day-record__open" {href} data-testid="day-open-trip">{[d.origin_city, d.destination_city ?? d.city].filter(Boolean).join(' → ') || t('peek.kind_date', locale)} ›</a>{/if}
        </div>
        <TravelStages
          id={d.id}
          dayIso={day}
          tz={d.venue?.timezone || tzOf(d.id)}
          {locale}
          origin={d.origin_city ?? null}
          workspaceId={d.project?.workspace_id ?? null}
          going={peopleOf({ commitments: d.commitments }).personIds}
          surface="focus"
        />
      </div>
    {/each}
    {#each perfs as p (p.id)}
      {@const href = hrefOf(pointOf(p.id))}
      <div class="day-record__block">
        <div class="day-record__block-head">
          <span class="day-record__block-eye">{cap(t('planner.kind_show', locale))}</span>
          {#if href}<a class="day-record__open" {href} data-testid="day-open-performance">{p.venue?.name ?? p.venue_name ?? p.city ?? t('peek.kind_performance', locale)} ›</a>{/if}
        </div>
        <RunningOrder
          target="performance"
          id={p.id}
          dayIso={day}
          tz={p.venue?.timezone || tzOf(p.id)}
          {viewerTz}
          {locale}
          placing="stops"
          surface="focus"
          editStartNonce={p.id === main?.id ? editStartNonce : 0}
          onEat={eatTargets.length > 0 ? (m, at) => void openEat(m, at) : null}
          title={t('pass.day_title', locale)}
          next={focusPoint?.ref.row.id === p.id ? focusPoint.at : null}
        />
      </div>
    {/each}
    {#each others as d (d.id)}
      {@const href = hrefOf(pointOf(d.id))}
      <div class="day-record__block">
        <div class="day-record__block-head">
          <span class="day-record__block-eye">{kindLabel((d.kind as SlipKind) ?? 'other')}</span>
          {#if href}<a class="day-record__open" {href} data-testid="day-open-date">{d.title || d.venue_name || d.city || t('peek.kind_date', locale)} ›</a>{/if}
        </div>
        <RunningOrder
          target="date"
          id={d.id}
          dayIso={day}
          tz={d.venue?.timezone || tzOf(d.id)}
          {viewerTz}
          {locale}
          placing="stops"
          surface="focus"
          onEat={eatTargets.length > 0 ? (m, at) => void openEat(m, at) : null}
          title={t('pass.day_title', locale)}
          next={focusPoint?.ref.row.id === d.id ? focusPoint.at : null}
        />
      </div>
    {/each}
    {#if loadAccess}
      <p class="day-record__fact"><span class="day-record__block-eye">{t('ahora.load_access', locale)}</span><span>{loadAccess}</span></p>
    {/if}
    {#if stopsWs}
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
    {#if stayProject}
      <div class="day-record__stay-dark" data-testid="day-stay">
        <span class="day-record__block-eye">{t('ficha.night', locale)}</span>
        <StayBlock
          dark
          compact
          projectId={stayProject.id}
          workspaceId={mainWorkspaceId}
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
  </div>
{/snippet}

{#snippet peoplePiece()}
  <section class="ficha-section" aria-label={t('ficha.people', locale)}>
    <h2 class="block-title block-title--s ficha-section__head">{t('ficha.people', locale)}</h2>
    {#if main}
      {@const ws = perfWorkspaceId(main)}
      {#if ws}
        <WhoGoes target="performance" id={main.id} workspaceId={ws} commitments={main.commitments} roster={main.person_ids ?? null} showRoster={false} compact editable={canEdit} {locale} />
      {/if}
      <FichaTalk
        performanceId={main.id}
        project={head?.eyeProject ? { slug: head.eyeProject.slug ?? null, name: head.eyeProject.name, accent: head.eyeProject.accent ?? null, initials: head.eyeProject.initials ?? null } : null}
        venueName={main.venue?.name ?? main.venue_name ?? null}
        {conversation}
        onboard={mainWs ? (msgId) => { talkHighlight = msgId ?? null; talkOpen = true; } : null}
        boardHref={mainHref ? `${mainHref}#board` : null}
        {locale}
      />
    {:else if editHost?.project}
      <WhoGoes target="date" id={editHost.id} workspaceId={editHost.project.workspace_id} commitments={editHost.commitments} compact editable={canEdit} {locale} />
    {/if}
  </section>
{/snippet}

{#snippet venuePiece()}
  {#if perfPage}
    <FichaVenue
      venue={perfPage.venue}
      logistics={perfPage.logistics}
      hospitality={perfPage.hospitality}
      technical={perfPage.technical}
      canEdit={false}
      {locale}
    />
  {/if}
{/snippet}

{#snippet papersPiece()}
  {#if main && mainWorkspaceId}
    <FichaPapers
      performanceId={main.id}
      workspaceId={mainWorkspaceId}
      materials={dayMaterials}
      {canEdit}
      sharedNote={perfPage?.shared_note ?? null}
      onSaveSharedNote={canEdit && mainWs ? saveDaySharedNote : null}
      {locale}
    />
  {/if}
{/snippet}

{#snippet moneyPiece()}
  <section class="ficha-section" aria-label={t('ficha.money', locale)}>
    <h2 class="block-title block-title--s ficha-section__head">{t('ficha.money', locale)}</h2>
    {#if main?.project}<BoloLine performanceId={main.id} projectId={main.project.id} {locale} />{/if}
    {#if main && mainWorkspaceId}
      <FichaExpenses
        anchorKind="performance"
        anchorId={main.id}
        anchorLabel={title}
        workspaceId={mainWorkspaceId}
        {locale}
      />
    {:else if stayProject && mainWorkspaceId}
      <FichaExpenses
        anchorKind="project"
        anchorId={stayProject.id}
        anchorLabel={title}
        workspaceId={mainWorkspaceId}
        {locale}
      />
    {/if}
  </section>
{/snippet}

<div class="day-record" data-testid="day-record">
  {#if !settled}
    <RecordState loading error={null} missingText="" failedText="" onretry={() => {}} {locale} />
  {:else}
    <Ficha
      {locale}
      project={head?.eyeProject ? { slug: head.eyeProject.slug ?? null, name: head.eyeProject.name, accent: head.eyeProject.accent ?? null, initials: head.eyeProject.initials ?? null } : null}
      eye={card?.eye ?? ([head?.eye, head?.rest].filter(Boolean).join(' · ') || '')}
      eyeNow={card ? card.eyeNow : (head?.eyeNow ?? false)}
      eyeUrgent={card?.urgent ?? false}
      {title}
      phrase={head?.phrase ?? null}
      at={head?.at ?? null}
      atDoor={main && canEdit ? { label: t('ficha.edit_time', locale), onclick: () => (editStartNonce += 1), testid: 'day-when' } : null}
      leans={head?.leans ?? false}
      {sub}
      saved={headSaved}
      tag={(main && canEdit && mainWs) || (editHost && canEdit) ? statusTag : undefined}
      label={t('peek.kind_day', locale)}
      testid="day-ficha"
      now={trips.length > 0 || pastHolds.length > 0 || holdMark.current || holdFail ? nowPiece : undefined}
      timeline={agenda.points.length > 0 || stayProject ? timelinePiece : undefined}
      acts={card?.acts ?? ownActs}
      people={main || editHost?.project ? peoplePiece : undefined}
      venue={perfPage ? venuePiece : undefined}
      papers={main && mainWorkspaceId ? papersPiece : undefined}
      money={main?.project || (stayProject && mainWorkspaceId) ? moneyPiece : undefined}
    />
    {#if Eat && eatOpen && eatTargets.length > 0 && mainWorkspaceId}
      <Eat
        open={eatOpen}
        onclose={() => (eatOpen = false)}
        targets={eatTargets}
        workspaceId={mainWorkspaceId}
        workspaceIds={[mainWorkspaceId]}
        {day}
        performanceId={main?.id ?? null}
        meal={canEdit && host ? { target: host.target, id: host.row.id } : null}
        mealChoice={eatChoice}
        tz={main ? tzOf(main.id) : viewerTz}
        {viewerTz}
        {now}
        {locale}
      />
    {/if}
    {#if main && mainWs}
      <TeamChatSheet
        bind:open={talkOpen}
        performanceId={main.id}
        workspaceSlug={mainWs}
        tz={tzOf(main.id)}
        workspaceTz={feeds.workspaces.find((w) => w.id === mainWorkspaceId)?.timezone ?? viewerTz}
        highlightMessageId={talkHighlight}
        {locale}
      />
    {/if}
  {/if}
</div>

<style>
  @layer components {
    .day-record {
      display: contents;
    }
    .day-record__hold {
      display: grid;
      gap: var(--space-xs);
    }
    .day-record__hold-q {
      margin: 0;
      font-weight: 500;
    }
    .day-record__timeline {
      display: grid;
      gap: var(--space-m);
    }
    .day-record__block {
      display: grid;
      gap: var(--space-2xs);
    }
    .day-record__block-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-s);
    }
    .day-record__block-eye {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing);
      text-transform: uppercase;
      color: var(--surface-focus-faint);
    }
    .day-record__open {
      font-size: var(--text-s);
      color: var(--surface-focus-muted);
      text-decoration: none;
    }
    .day-record__open:hover {
      color: var(--surface-focus-ink);
    }
    .day-record__fact {
      margin: 0;
      display: grid;
      gap: var(--space-2xs);
      font-size: var(--text-s);
      color: var(--surface-focus-muted);
    }
    .day-record__stay-dark {
      display: grid;
      gap: var(--space-xs);
      padding-block-start: var(--space-s);
      border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
    }
  }
</style>
