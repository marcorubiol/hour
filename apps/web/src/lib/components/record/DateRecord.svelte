<script lang="ts">
  /**
   * DateRecord — la ficha abierta v4 de un viaje, ensayo, día libre, residencia,
   * prensa u otra fecha.
   *
   *   - Tarjeta oscura que crece: cabecera Hoy v4 (monograma + estado editable,
   *     cuenta atrás + hora editable, fecha y lugar editables en la sublínea),
   *     `TripDeparture` si toca, tramos (`TravelStages surface="focus"` con
   *     conductor y billetes) o escaleta (`RunningOrder surface="focus"`), y
   *     hotel (`StayBlock dark` con habitaciones y quién paga — también en
   *     `day_off` fuera de casa!).
   *   - Papel: Gente (`WhoGoes`) · Papeles (notas, enlace a la función) ·
   *     Dinero y Gastos (bolo con permiso + `FichaExpenses` para todo el equipo).
   *   - `···` en la barra superior abre `EditDateDialog` para edición avanzada
   *     de serie o borrado.
   */
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { loadFailKind, retryLoad } from '$lib/load-fail';
  import { DATE_STATUSES, dateStatusTone, invalidateDateFeeds } from '$lib/date';
  import { passToneVar } from './RecordPass.svelte';
  import Ficha from './Ficha.svelte';
  import FichaExpenses from './FichaExpenses.svelte';
  import FichaNote from './FichaNote.svelte';
  import FichaTalk from './FichaTalk.svelte';
  import TeamChatSheet from '$lib/components/TeamChatSheet.svelte';
  import MoreGlyph from '$lib/components/MoreGlyph.svelte';
  import Proposal from '$lib/components/Proposal.svelte';
  import SlideAct from '$lib/components/SlideAct.svelte';
  import MapLink from '$lib/components/MapLink.svelte';
  import SavedLine from '$lib/components/SavedLine.svelte';
  import { savedMark } from '$lib/saved-mark.svelte';
  import { formatDay, instantToWallClock, localDayISO, viewerTimeZone, wallClockToInstant } from '$lib/datetime';
  import Menu from '$lib/components/Menu.svelte';
  import { daysBetween } from '$lib/away';
  import { mapsHref, mapsRouteHref, type MapsApp } from '$lib/ahora';
  import { closePeek } from '$lib/peek.svelte';
  import { dateFacts } from '$lib/date-record';
  import { appLocale, tHere, setRecordSpace } from '$lib/i18n';
  import { workspacesQueryOptions } from '$lib/nav-queries';
  import { peopleOf } from '$lib/people';
  import PocketLine from '$lib/components/PocketLine.svelte';
  import type { DateEvent } from '$lib/month-events';
  import RecordState from '$lib/components/RecordState.svelte';
  import RunningOrder from '$lib/components/RunningOrder.svelte';
  import TravelStages, { stagesQuery } from '$lib/components/planner/TravelStages.svelte';
  import TripDeparture, { type TripLead } from '$lib/components/TripDeparture.svelte';
  import { pieceFor } from '$lib/piece.svelte';
  import { datePhrase, phraseText } from '$lib/phrase';
  import { needsHour } from '$lib/departure';
  import StayBlock from '$lib/components/StayBlock.svelte';
  import DayStops from '$lib/components/DayStops.svelte';
  import WhoGoes from '$lib/components/planner/WhoGoes.svelte';
  import EditDateDialog from '$lib/components/planner/EditDateDialog.svelte';
  import type { EatTarget } from '$lib/components/EatSheet.svelte';
  import { TYPE_LABEL_KEYS, type DateTypeKey } from '$lib/quick-add';
  import { addToast } from '$lib/components/Toast.svelte';
  import { LOCALE_TAG } from '$lib/i18n';
  import { projectBolosQueryOptions } from '$lib/bolo-queries';
  import { boloLabel, suggestBoloForTrip } from '$lib/bolo-pick';

  interface Props {
    id: string;
  }

  let { id }: Props = $props();
  setRecordSpace(() => row?.project?.workspace_id);
  const t = tHere();

  const locale = appLocale();
  const queryClient = useQueryClient();
  const viewerTz = viewerTimeZone();

  function fromFeeds(): { item: DateEvent } | undefined {
    for (const prefix of ['pulse-dates', 'planner-dates'])
      for (const [, data] of queryClient.getQueriesData<{ items?: DateEvent[] }>({ queryKey: [prefix] })) {
        const item = data?.items?.find((d) => d.id === id);
        if (item) return { item };
      }
    return undefined;
  }
  const query = createQuery(
    ownedStore(() => ({
      queryKey: ['planner-dates', 'one', id] as const,
      retry: retryLoad,
      placeholderData: fromFeeds,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ item: DateEvent }>(`/api/dates/${encodeURIComponent(id)}`, signal),
    })),
  );
  let row = $derived($query.data?.item ?? null);

  const wsQuery = createQuery(workspacesQueryOptions());
  let space = $derived(($wsQuery.data?.items ?? []).find((w) => w.id === row?.project?.workspace_id) ?? null);
  let workspaceSlug = $derived(space?.slug ?? '');
  let tz = $derived(space?.timezone || viewerTz);

  let kind = $derived((row?.kind ?? 'other') as DateTypeKey);
  let kindWord = $derived(t(TYPE_LABEL_KEYS[kind] ?? 'create.type_other', locale));
  let info = $derived(row ? dateFacts(row, tz) : null);
  let title = $derived(info?.name ?? kindWord);
  let isTrip = $derived(kind === 'travel_day');
  let showHotel = $derived(Boolean(row?.project && (isTrip || kind === 'day_off' || kind === 'residency')));

  const stages = createQuery(ownedStore(() => ({ ...stagesQuery(id), enabled: isTrip, retry: false })));
  const today = localDayISO();

  const headSaved = savedMark();
  const moneySaved = savedMark();

  const patchField = createMutation({
    mutationFn: (body: Record<string, unknown>) => mutateJSON('PATCH', `/api/dates/${encodeURIComponent(id)}`, body),
    onSuccess: () => invalidateDateFeeds(queryClient),
    onError: (err) => {
      addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) });
    },
  });

  function changeStatus(next: string) {
    const prev = row?.status;
    $patchField.mutate({ status: next }, { onSuccess: () => headSaved.mark(prev ? () => $patchField.mutate({ status: prev }) : undefined) });
  }

  // ── Inline editing: date and place ────────────────────────────────────
  let editingDate = $state(false);
  let editingPlace = $state(false);
  let fOrigin = $state('');
  let fDest = $state('');
  let fVenue = $state('');
  let fCity = $state('');

  function startPlaceEdit() {
    if (!row) return;
    fOrigin = row.origin_city ?? '';
    fDest = row.destination_city ?? row.city ?? '';
    fVenue = row.venue_name ?? '';
    fCity = row.city ?? '';
    editingPlace = true;
  }

  function commitPlace() {
    if (!row) return;
    const prev = isTrip
      ? { origin_city: row.origin_city ?? null, destination_city: row.destination_city ?? null }
      : { venue_name: row.venue_name ?? null, city: row.city ?? null };
    const next = isTrip
      ? { origin_city: fOrigin.trim() || null, destination_city: fDest.trim() || null }
      : { venue_name: fVenue.trim() || null, city: fCity.trim() || null };
    editingPlace = false;
    $patchField.mutate(next, { onSuccess: () => headSaved.mark(() => $patchField.mutate(prev)) });
  }

  function onDateChange(nextDay: string) {
    editingDate = false;
    if (!row || !/^\d{4}-\d{2}-\d{2}$/.test(nextDay)) return;
    const prevStart = row.starts_at;
    const prevEnd: string | null = row.ends_at ?? null;
    const zone = row.venue?.timezone || tz;
    let nextStart: string;
    let nextEnd: string | null = prevEnd;
    if (row.all_day) {
      nextStart = `${nextDay}T00:00:00.000Z`;
      if (prevEnd) {
        const delta = daysBetween(prevStart.slice(0, 10), nextDay);
        const [y, m, d] = prevEnd.slice(0, 10).split('-').map(Number);
        nextEnd = `${new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10)}T00:00:00.000Z`;
      }
    } else {
      const startWall = instantToWallClock(prevStart, zone);
      const fromDay = startWall ? startWall.slice(0, 10) : prevStart.slice(0, 10);
      const delta = daysBetween(fromDay, nextDay);
      nextStart = (startWall ? wallClockToInstant(`${nextDay}${startWall.slice(10)}`, zone) : null) ?? `${nextDay}${prevStart.slice(10) || 'T00:00:00.000Z'}`;
      if (prevEnd) {
        const endWall = instantToWallClock(prevEnd, zone);
        if (endWall) {
          const [y, m, d] = endWall.slice(0, 10).split('-').map(Number);
          const shiftedEndDay = new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
          nextEnd = wallClockToInstant(`${shiftedEndDay}${endWall.slice(10)}`, zone) ?? new Date(Date.parse(nextStart) + Math.max(0, Date.parse(prevEnd) - Date.parse(prevStart))).toISOString();
        } else {
          nextEnd = new Date(Date.parse(nextStart) + Math.max(0, Date.parse(prevEnd) - Date.parse(prevStart))).toISOString();
        }
      }
    }
    if (nextStart === prevStart && nextEnd === prevEnd) return;
    const patch = prevEnd !== null ? { starts_at: nextStart, ends_at: nextEnd } : { starts_at: nextStart };
    const undo = prevEnd !== null ? { starts_at: prevStart, ends_at: prevEnd } : { starts_at: prevStart };
    $patchField.mutate(
      patch,
      { onSuccess: () => headSaved.mark(() => $patchField.mutate(undo)) },
    );
  }

  function focusNow(node: HTMLInputElement) {
    node.focus();
  }

  const editQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['schedule', 'date', id] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<{ slots: unknown[]; can_edit: boolean }>(`/api/schedule/date/${id}`, signal),
    })),
  );
  let canEdit = $derived($editQuery.data?.can_edit === true);

  const tripBolosQuery = createQuery(
    ownedStore(() => projectBolosQueryOptions(row?.project?.id ?? '', isTrip && Boolean(row?.project?.id))),
  );
  let tripBolos = $derived(($tripBolosQuery.data?.items ?? []).filter((b) => b.status !== 'cancelled' || b.id === row?.bolo_id));
  let tripBolo = $derived(row?.bolo_id ? (tripBolos.find((b) => b.id === row!.bolo_id) ?? null) : null);
  let suggestedBoloId = $derived(
    isTrip && row && !row.bolo_id && info
      ? suggestBoloForTrip({ day: info.first, direction: row.travel_direction ?? null }, tripBolos)
      : null,
  );
  let suggestedBolo = $derived(suggestedBoloId ? (tripBolos.find((b) => b.id === suggestedBoloId) ?? null) : null);
  let showTripBolo = $derived(isTrip && tripBolos.length > 0 && (!row?.bolo_id || tripBolo !== null));

  const bindBolo = createMutation({
    mutationFn: (boloId: string | null) =>
      mutateJSON('PATCH', `/api/dates/${encodeURIComponent(id)}`, { bolo_id: boloId }),
    onMutate: () => ({ prev: row?.bolo_id ?? null }),
    onSuccess: (_d, _boloId, ctx) => {
      invalidateDateFeeds(queryClient);
      const prev = ctx?.prev ?? null;
      moneySaved.mark(() => $bindBolo.mutate(prev));
    },
    onError: (err) => {
      addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) });
    },
  });

  let passWhen = $derived.by(() => {
    if (!info) return '';
    const d = daysBetween(today, info.first);
    if (d === 0) return t('pass.when_today', locale);
    if (d === 1) return t('pass.when_tomorrow', locale);
    if (d === -1) return t('pass.when_yesterday', locale);
    return t(d > 0 ? 'pass.when_in' : 'pass.when_ago', locale, { n: Math.abs(d) });
  });
  let passTime = $derived(info?.start ?? null);
  let passTimeEnd = $derived(
    info?.start && info.end ? t(isTrip ? 'ahora.arrives' : 'pass.until', locale, { time: info.end }) : null,
  );
  let passPlace = $derived(
    info?.trip ? [info.trip.from, info.trip.to].filter(Boolean).join(' → ') : (info?.place ?? ''),
  );
  let mapParts = $derived(row ? [row.venue_name, row.city] : []);
  let fichaPhrase = $derived(row ? datePhrase(row, (k) => t(k, locale)) : null);
  let fichaTitle = $derived(fichaPhrase ? phraseText(fichaPhrase) : title);
  let tripSubtitle = $derived(isTrip && row?.title && fichaPhrase?.place !== row.title ? row.title : null);
  let card = $derived(pieceFor({ thing: id }));
  let eyeLine = $derived.by(() => {
    if (card) return card.eye;
    if (!passWhen) return '';
    const when = passWhen[0]!.toLocaleUpperCase() + passWhen.slice(1);
    return info && info.first !== today ? `${when} · ${formatDay(info.first, { locale: LOCALE_TAG[locale] })}` : when;
  });
  let tripTz = $derived(row?.venue?.timezone || tz);
  let gapped = $derived(Boolean(isTrip && row && $stages.isSuccess && needsHour({ ...row, stages: $stages.data.stages }, tripTz)));
  let tdepAsk = $state(false);
  let tdepLead = $state<TripLead | null>(null);
  let chooserId = $derived(`sheet-zerotour-${id}`);
  let whenText = $derived.by(() => {
    if (!info) return '';
    const tag = LOCALE_TAG[locale];
    const first = formatDay(info.first, { locale: tag });
    return info.last && info.last !== info.first ? `${first} – ${formatDay(info.last, { locale: tag })}` : first;
  });
  let destParts = $derived(row ? [row.venue_name, row.destination_city ?? row.city, row.country] : []);
  let destLabel = $derived(row?.venue_name ? `${row.venue_name} · ${info?.trip?.to ?? ''}`.replace(/ · $/, '') : (info?.trip?.to ?? ''));
  const STATUS_MENU = DATE_STATUSES;

  let editOpen = $state(false);
  let noteOpen = $state(false);
  let talkOpen = $state(false);
  let talkHighlight = $state<string | null>(null);
  let showNote = $derived(noteOpen || Boolean(row?.notes?.trim()));
  $effect(() => {
    void id;
    noteOpen = false;
    talkOpen = false;
    talkHighlight = null;
  });
  $effect(() => {
    if (!talkOpen) talkHighlight = null;
  });
  let Eat = $state<typeof import('$lib/components/EatSheet.svelte').default | null>(null);
  let eatOpen = $state(false);
  let eatChoice = $state<{ kind: 'lunch' | 'dinner'; at?: string | null } | null>(null);
  async function openEat(kind?: 'lunch' | 'dinner', at?: string) {
    eatChoice = kind ? { kind, at: at ?? null } : null;
    if (!Eat) Eat = (await import('$lib/components/EatSheet.svelte')).default;
    eatOpen = true;
  }
  let eatTargets = $derived.by<EatTarget[]>(() => {
    if (!row) return [];
    const city = row.destination_city ?? row.city ?? null;
    if (!city && !row.venue_name) return [];
    return [{ near: 'venue', where: [row.venue_name, city, row.country], city }];
  });

  // Expense anchor for this date (open to all crew)
  let expenseAnchor = $derived.by<{ kind: 'bolo' | 'line' | 'project'; id: string } | null>(() => {
    if (!row) return null;
    if (row.bolo_id) return { kind: 'bolo', id: row.bolo_id };
    if (row.line_id) return { kind: 'line', id: row.line_id };
    if (row.project?.id) return { kind: 'project', id: row.project.id };
    return null;
  });

  $effect(() => {
    if ($query.data && $query.isError && loadFailKind($query.error) === 'missing') closePeek();
  });
</script>

{#snippet tag()}
  {#if row}
    <Menu
      label={t('perf.status_menu', locale, { status: t(`edit.status_${row.status}`, locale) })}
      align="start"
      triggerClass="pass__tag"
      triggerAttrs={{ 'data-testid': 'date-status', style: `--pass-tone: ${passToneVar(dateStatusTone(row.status))}` }}
    >
      {#snippet trigger()}{t(`edit.status_${row!.status}`, locale)}<span class="status-caret" aria-hidden="true">▾</span>{/snippet}
      {#snippet children({ close })}
        {#each STATUS_MENU as s (s)}
          <li role="none">
            <button
              type="button"
              role="menuitem"
              class="menu__item{s === row!.status ? ' menu__item--active' : ''}"
              onclick={() => {
                close();
                if (s !== row!.status) changeStatus(s);
              }}>{t(`edit.status_${s}`, locale)}</button
            >
          </li>
        {/each}
      {/snippet}
    </Menu>
  {/if}
{/snippet}

{#snippet moreMenu()}
  {#if canEdit}
    <Menu label={t('ficha.more_actions', locale)} align="end" triggerClass="peek__x" triggerAttrs={{ 'data-testid': 'date-more' }}>
      {#snippet trigger()}<MoreGlyph />{/snippet}
      {#snippet children({ close })}
        <li role="none">
          <button type="button" role="menuitem" class="menu__item" onclick={() => { close(); editOpen = true; }}>
            {t('stay.edit', locale)}
          </button>
        </li>
      {/snippet}
    </Menu>
  {/if}
{/snippet}

{#snippet whenLine()}
  {#if editingDate && info}
    <input
      class="pass__in"
      type="date"
      aria-label={t('perf.date', locale)}
      value={info.first}
      use:focusNow
      onchange={(e) => onDateChange(e.currentTarget.value)}
      onblur={() => (editingDate = false)}
      onkeydown={(e) => { if (e.key === 'Escape' || e.key === 'Enter') editingDate = false; }}
    />
  {:else if canEdit}
    <button type="button" class="ficha__door hit" aria-label={t('ficha.edit_date', locale)} onclick={() => (editingDate = true)}>{whenText}</button>
  {:else}
    <span>{whenText}</span>
  {/if}
  {#if passTimeEnd}<span aria-hidden="true"> · </span><span>{passTimeEnd}</span>{/if}
  {#if !editingPlace}
    {#if passPlace}
      <span aria-hidden="true"> · </span>
      {#if canEdit}
        <button type="button" class="ficha__door hit" data-testid="date-place-door" onclick={startPlaceEdit}>{passPlace}</button>
      {:else}
        <span>{passPlace}</span>
      {/if}
    {:else if canEdit}
      <span aria-hidden="true"> · </span>
      <button type="button" class="ficha__door hit" data-testid="pass-put-place" onclick={startPlaceEdit}>{t('ficha.add_place', locale)}</button>
    {/if}
  {/if}
  {#if tripSubtitle}<span aria-hidden="true"> · </span><span>{tripSubtitle}</span>{/if}
  {#if editingPlace}
    <div class="ficha__place-edit">
      {#if isTrip}
        <input class="pass__in" placeholder={t('ficha.leaves_from', locale)} bind:value={fOrigin} />
        <input class="pass__in" placeholder={t('ficha.goes_to', locale)} bind:value={fDest} />
      {:else}
        <input class="pass__in" placeholder={t('ficha.place', locale)} bind:value={fVenue} />
        <input class="pass__in" placeholder={t('create.city', locale)} bind:value={fCity} />
      {/if}
      <div class="date-record__place-acts">
        <button type="button" class="pass__btn" onclick={commitPlace}>{t('ui.save', locale)}</button>
        <button type="button" class="pass__btn" onclick={() => (editingPlace = false)}>{t('create.cancel', locale)}</button>
      </div>
    </div>
  {/if}
{/snippet}

{#snippet ownActs()}
  {@const mapDest = isTrip ? destParts : mapParts}
  {@const hasMap = mapsHref(mapDest) !== null}
  {#if hasMap}
    <nav class="piece__acts piece__acts--stacked piece__acts--card" aria-label={t('ahora.actions', locale)} data-testid="sheet-acts">
      <MapLink
        class="piece__act"
        parts={mapDest}
        build={(a: MapsApp) => mapsRouteHref(mapDest, a, { drive: isTrip })}
        changeIn="settings"
        ariaLabel={t('stops.map_aria', locale, { name: destLabel || passPlace })}
      >
        <span class="piece__act-stack">
          <span class="piece__big-word">{t('ahora.directions', locale)}</span>
          {#if destLabel || passPlace}<span class="piece__act-sub">{destLabel || passPlace}</span>{/if}
        </span>
      </MapLink>
    </nav>
  {/if}
  {#if tdepLead}
    <div class="piece__lead-act" data-testid="sheet-lead">
      <SlideAct label={tdepLead.word} hint={tdepLead.hint} disabled={tdepLead.busy} onconfirm={tdepLead.run} testid="trip-departure-now" />
    </div>
  {/if}
{/snippet}

{#snippet addDeparture()}
  <button
    type="button"
    class="ficha-add hit"
    popovertarget={chooserId}
    style:anchor-name={`--${chooserId}`}
    data-testid="trip-add-departure"
  >{t('ficha.add_departure', locale)}</button>
{/snippet}

{#snippet nowPiece()}
  {#if row && $stages.isSuccess}
    <TripDeparture
      trip={{ ...row, stages: $stages.data.stages }}
      tz={tripTz}
      {viewerTz}
      now={new Date()}
      {locale}
      act
      chooser={gapped ? chooserId : null}
      onask={(live) => (tdepAsk = live)}
      onlead={(lead) => (tdepLead = lead)}
    />
  {/if}
{/snippet}

{#snippet timelinePiece()}
  {#if row && info}
    {#if isTrip}
      <TravelStages
        {id}
        dayIso={info.first ?? row.starts_at.slice(0, 10)}
        {tz}
        {locale}
        origin={row.origin_city ?? null}
        workspaceId={row.project?.workspace_id ?? null}
        going={peopleOf({ commitments: row.commitments }).personIds}
        extraAdd={gapped && tdepAsk ? addDeparture : undefined}
        surface="focus"
      />
      <DayStops
        workspaceId={row.project?.workspace_id ?? null}
        day={info.first ?? row.starts_at.slice(0, 10)}
        performanceIds={[row.performance_id]}
        edits={canEdit}
        tz={tripTz}
        {viewerTz}
        city={row.destination_city ?? row.city ?? null}
        {locale}
      />
    {:else}
      <RunningOrder
        target="date"
        {id}
        dayIso={info.first ?? row.starts_at.slice(0, 10)}
        tz={row.venue?.timezone || tz}
        {viewerTz}
        {locale}
        placing="stops"
        surface="focus"
        onEat={eatTargets.length > 0 ? (m, at) => void openEat(m, at) : null}
        title={t('pass.day_title', locale)}
      />
    {/if}
    {#if showHotel && row.project}
      <div class="date-record__stay-dark" data-testid="trip-stay">
        <span class="date-record__stay-eye">{t('stay.name', locale)}</span>
        <StayBlock
          dark
          compact
          projectId={row.project.id}
          workspaceId={row.project.workspace_id}
          dayIso={info.last ?? row.starts_at.slice(0, 10)}
          dateId={row.id}
          city={row.destination_city ?? row.city ?? null}
          country={row.country ?? null}
          {canEdit}
          {locale}
        />
      </div>
    {/if}
  {/if}
{/snippet}

{#snippet peoplePiece()}
  {#if row?.project}
    {@const goingCount = peopleOf({ commitments: row.commitments }).personIds.length}
    <section class="ficha-section" id="who-goes" aria-label={t('ficha.people', locale)}>
      <div class="ficha-section__head">
        <h2 class="block-title block-title--s">{t('ficha.people', locale)}</h2>
        {#if goingCount > 0}<span class="ficha-section__meta">{goingCount}</span>{/if}
      </div>
      <WhoGoes target="date" {id} workspaceId={row.project.workspace_id} commitments={row.commitments} compact editable={canEdit} {locale} />
      {#if row.performance_id && workspaceSlug}
        <FichaTalk
          performanceId={row.performance_id}
          project={row.project ? { slug: row.project.slug, name: row.project.name, accent: row.project.accent ?? null, initials: row.project.initials ?? null } : null}
          venueName={row.venue_name ?? null}
          onboard={(msgId) => { talkHighlight = msgId ?? null; talkOpen = true; }}
          boardHref={`/app/${workspaceSlug}/performance/${row.performance_id}#board`}
          {locale}
        />
      {/if}
    </section>
  {/if}
{/snippet}

{#snippet papersPiece()}
  {#if row && (row.performance_id || canEdit)}
    <section class="ficha-section" aria-label={t('ficha.papers', locale)}>
      <h2 class="block-title block-title--s ficha-section__head">{t('ficha.papers', locale)}</h2>
      {#if row.performance_id && workspaceSlug}
        <p class="ficha-row" data-slot="of">
          <span class="ficha-row__label">{t('peek.date_of_performance', locale)}</span>
          <span></span>
          <span class="ficha-row__act">
            <a class="fact-act hit" href={`/app/${workspaceSlug}/performance/${row.performance_id}`}>{t('peek.see_performance', locale)} ›</a>
          </span>
        </p>
      {/if}
      {#if canEdit}
        {#if showNote}
          <FichaNote targetTable="date" targetId={id} placeholder={t('planner.ro_notes_ph', locale)} {locale} />
        {:else}
          <button type="button" class="ficha-add hit" data-testid="date-note-add" onclick={() => (noteOpen = true)}>
            + {t('perf.notes', locale)}
          </button>
        {/if}
      {/if}
    </section>
  {/if}
{/snippet}

{#snippet moneyPiece()}
  {#if row}
    <section class="ficha-section" aria-label={t('ficha.money', locale)}>
      <div class="ficha-section__head">
        <h2 class="block-title block-title--s">{t('ficha.money', locale)}</h2>
        <SavedLine saved={moneySaved} {locale} testid="trip-bolo-saved" />
      </div>
      {#if showTripBolo}
        <div class="ficha-row" data-slot="bolo" data-testid="trip-bolo">
          <span class="ficha-row__label">{t('perf.bolo', locale)}</span>
          <span class="date-record__bolo-val">
            {#if tripBolo}
              {boloLabel(tripBolo, locale)}
            {:else if suggestedBolo}
              <Proposal
                what={boloLabel(suggestedBolo, locale)}
                {locale}
                data-testid="trip-bolo-confirm"
                disabled={$bindBolo.isPending}
                onclick={() => $bindBolo.mutate(suggestedBolo!.id)}
                ><span data-testid="trip-bolo-suggested">{boloLabel(suggestedBolo, locale)}</span></Proposal
              >
            {/if}
          </span>
          <span class="ficha-row__act">
            <Menu
              label={tripBolo ? t('trip.bolo_menu', locale, { bolo: boloLabel(tripBolo, locale) }) : t('trip.bolo_pick', locale)}
              align="end"
              triggerClass="fact-act"
              triggerAttrs={{ 'data-testid': 'trip-bolo-menu' }}
            >
              {#snippet trigger()}{tripBolo
                  ? t('roadsheet.change', locale)
                  : suggestedBolo
                    ? t('trip.bolo_other', locale)
                    : t('trip.bolo_pick', locale)}<span class="status-caret" aria-hidden="true">▾</span>{/snippet}
              {#snippet children({ close })}
                {#each tripBolos as b (b.id)}
                  <li role="none">
                    <button
                      type="button"
                      role="menuitem"
                      class="menu__item{b.id === row!.bolo_id ? ' menu__item--active' : ''}"
                      onclick={() => {
                        close();
                        if (b.id !== row!.bolo_id) $bindBolo.mutate(b.id);
                      }}>{boloLabel(b, locale)}</button
                    >
                  </li>
                {/each}
                {#if row!.bolo_id}
                  <li class="menu-separator" role="separator"></li>
                  <li role="none">
                    <button
                      type="button"
                      role="menuitem"
                      class="menu__item"
                      onclick={() => {
                        close();
                        $bindBolo.mutate(null);
                      }}>{t('trip.bolo_unbind', locale)}</button
                    >
                  </li>
                {/if}
              {/snippet}
            </Menu>
          </span>
        </div>
      {/if}
      {#if expenseAnchor && row.project?.workspace_id}
        <FichaExpenses
          anchorKind={expenseAnchor.kind}
          anchorId={expenseAnchor.id}
          anchorLabel={fichaTitle}
          workspaceId={row.project.workspace_id}
          {locale}
        />
      {/if}
    </section>
  {/if}
{/snippet}

<article class="record date-record" aria-busy={$query.isLoading} data-testid="date-record">
  {#if $query.isLoading || !row}
    <RecordState
      loading={$query.isLoading}
      error={$query.error}
      missingText={t('peek.date_not_found', locale)}
      failedText={t('peek.date_load_error', locale)}
      onretry={() => void $query.refetch()}
      {locale}
    />
  {:else}
    <Ficha
      {locale}
      project={row.project ? { slug: row.project.slug, name: row.project.name, accent: row.project.accent ?? null, initials: row.project.initials ?? null } : null}
      eye={eyeLine}
      eyeNow={card?.eyeNow ?? false}
      eyeUrgent={card?.urgent ?? false}
      title={fichaTitle}
      phrase={fichaPhrase}
      at={passTime}
      atDoor={canEdit
        ? gapped && tdepAsk
          ? { label: t('ficha.edit_time', locale), onclick: () => {}, popovertarget: chooserId, anchorName: `--${chooserId}`, testid: 'date-when' }
          : { label: t('record.edit_when', locale), onclick: () => (editOpen = true), testid: 'date-when' }
        : null}
      subline={whenLine}
      label={t('pass.label_date', locale)}
      saved={headSaved}
      {tag}
      more={canEdit ? moreMenu : undefined}
      now={isTrip && $stages.isSuccess ? nowPiece : undefined}
      timeline={timelinePiece}
      acts={card?.acts ?? ownActs}
      people={row.project ? peoplePiece : undefined}
      papers={row.performance_id || canEdit ? papersPiece : undefined}
      money={showTripBolo || (expenseAnchor && row.project?.workspace_id) ? moneyPiece : undefined}
    />
    {#if isTrip}<PocketLine updatedAt={$query.dataUpdatedAt} {locale} testid="trip-pocket" />{/if}

    <EditDateDialog bind:open={editOpen} date={row} inSeries={Boolean(row.series_id)} />
    {#if row.performance_id && workspaceSlug}
      <TeamChatSheet
        bind:open={talkOpen}
        performanceId={row.performance_id}
        {workspaceSlug}
        {tz}
        workspaceTz={space?.timezone ?? viewerTz}
        highlightMessageId={talkHighlight}
        {locale}
      />
    {/if}
    {#if Eat && eatOpen && eatTargets.length > 0 && row.project?.workspace_id}
      <Eat
        open={eatOpen}
        onclose={() => (eatOpen = false)}
        targets={eatTargets}
        workspaceId={row.project.workspace_id}
        workspaceIds={[row.project.workspace_id]}
        day={info?.first ?? row.starts_at.slice(0, 10)}
        meal={canEdit && !isTrip ? { target: 'date', id: row.id } : null}
        mealChoice={eatChoice}
        tz={row.venue?.timezone || tz}
        {viewerTz}
        now={new Date()}
        {locale}
      />
    {/if}
  {/if}
</article>

<style>
  @layer components {
    .date-record {
      display: contents;
    }
    .date-record__bolo-val {
      min-inline-size: 0;
      color: var(--heading-color);
    }
    .date-record__place-acts {
      display: flex;
      gap: var(--space-xs);
    }
    .date-record__stay-dark {
      display: grid;
      gap: var(--space-xs);
      margin-block-start: var(--space-s);
      padding-block-start: var(--space-s);
      border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
    }
    .date-record__stay-eye {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing);
      text-transform: uppercase;
      color: var(--surface-focus-faint);
    }
  }
</style>
