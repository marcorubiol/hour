<script lang="ts">
  /**
   * DateRecord: a date to be looked at (ADR-139 p1 A, flujos § 12). A
   * rehearsal, a trip, a day off, a residency, press, other: none has a page
   * of its own, and pressing one used to open its edit form, the type pills
   * on top and «Borrar» beside «Cancelar», to read at what time the train
   * leaves. Now it opens this, in the vistazo, and «Editar» opens the same
   * dialog as always.
   *
   * THE FICHA (ADR-307): the same piece as Hoy's card, open. The dark head
   * says what it is and when (a trip by its ends, ADR-257) and what touches
   * now («¿A qué hora salís?», «Salimos ahora», ADR-297); then, on paper,
   * where (the ends, the hotel, the map), who goes, the detail (a trip's legs
   * and tickets, anything else's day as stops), what is missing in one voice
   * at the end, and the bolo. Everything changes where it is said: the
   * blocks save in place (ADR-139 p7), the day opens the dialog of always,
   * and a change says «Guardado · Deshacer» in its row (a toast would sit
   * under the sheet).
   *
   * Reads the row by id (`GET /api/dates/:id`, the list's own select) under a
   * key inside `planner-dates`, so every write that refreshes the date feeds
   * (`invalidateDateFeeds`) refreshes this too.
   */
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { loadFailKind, retryLoad } from '$lib/load-fail';
  import { DATE_STATUSES, dateStatusTone, invalidateDateFeeds } from '$lib/date';
  import { passToneVar, type PassLine } from './RecordPass.svelte';
  import Ficha from './Ficha.svelte';
  import MapLink from '$lib/components/MapLink.svelte';
  import SavedLine from '$lib/components/SavedLine.svelte';
  import { savedMark } from '$lib/saved-mark.svelte';
  import { formatDay } from '$lib/datetime';
  import Menu from '$lib/components/Menu.svelte';
  import { daysBetween } from '$lib/away';
  import { mapsHref } from '$lib/ahora';
  import { closePeek } from '$lib/peek.svelte';
  import { dateFacts } from '$lib/date-record';
  import { localDayISO, viewerTimeZone } from '$lib/datetime';
  import { appLocale, tHere, setRecordSpace } from '$lib/i18n';
  import { workspacesQueryOptions } from '$lib/nav-queries';
  import { peopleOf } from '$lib/people';
  import PocketLine from '$lib/components/PocketLine.svelte';
  import { MISSING_MAX, dateMissing, dateReadiness, type DateMissing, type DateReadinessBox } from '$lib/record-missing';
  import type { DateEvent } from '$lib/month-events';
  import RecordState from '$lib/components/RecordState.svelte';
  import RunningOrder from '$lib/components/RunningOrder.svelte';
  import TravelStages, { stagesQuery } from '$lib/components/planner/TravelStages.svelte';
  import TripDeparture, { type TripLead } from '$lib/components/TripDeparture.svelte';
  import { pieceFor } from '$lib/piece.svelte';
  import HourGap from '$lib/components/HourGap.svelte';
  import { datePhrase, phraseText } from '$lib/phrase';
  import { needsHour } from '$lib/departure';
  import StayBlock from '$lib/components/StayBlock.svelte';
  import DayStops from '$lib/components/DayStops.svelte';
  import WhoGoes from '$lib/components/planner/WhoGoes.svelte';
  import EditDateDialog from '$lib/components/planner/EditDateDialog.svelte';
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

  /* THE ROW IN HAND PAINTS AT ONCE (30-11): the card or the agenda row it
     was opened from came in a feed (`pulse-dates`, `planner-dates`, the
     same select with the trip's stages), so the head, the trip's stages and
     its bolos ask in parallel instead of after `GET /api/dates/:id`. */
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
      // Inside `planner-dates`: the date feeds' invalidation reaches it.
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

  // ── Falta ──────────────────────────────────────────────────────────────
  // A trip's stages: the same cache entry TravelStages and the Day read.
  const stages = createQuery(ownedStore(() => ({ ...stagesQuery(id), enabled: isTrip, retry: false })));

  const today = localDayISO();
  let missing = $derived<DateMissing[]>(
    row && info
      ? dateMissing(
          {
            kind: row.kind,
            status: row.status,
            day: info.first,
            stages: isTrip && $stages.isSuccess ? $stages.data.stages.length : null,
          },
          today,
        )
      : [],
  );

  /* SAVED IN ITS ROW (ADR-307): a toast would sit under the sheet's modal,
     so the head says «Guardado · Deshacer» for ten seconds. */
  const headSaved = savedMark();
  const moneySaved = savedMark();
  const patch = createMutation({
    mutationFn: (status: string) => mutateJSON('PATCH', `/api/dates/${encodeURIComponent(id)}`, { status }),
    onSuccess: () => invalidateDateFeeds(queryClient),
    onError: (err) => {
      addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) });
    },
  });
  function changeStatus(next: string) {
    const prev = row?.status;
    $patch.mutate(next, { onSuccess: () => headSaved.mark(prev ? () => $patch.mutate(prev) : undefined) });
  }

  let stagesEl: HTMLElement | undefined = $state();

  /* Who may write the trip's hotel (ADR-270, review of 28-11): the same
     answer the running order reads (`can_edit` of its schedule). */
  const editQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['schedule', 'date', id] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<{ slots: unknown[]; can_edit: boolean }>(`/api/schedule/date/${id}`, signal),
    })),
  );
  let canEdit = $derived($editQuery.data?.can_edit === true);

  // ── Del bolo (ADR-245, fase 3 de «el viaje se ata a su bolo») ─────────
  // Los bolos se leen por la puerta de `read:money`: sin filas no hay nada que
  // ofrecer y la ficha calla (enmascarado y vacío se ven igual, como en el
  // selector función↔bolo). Hour sugiere el bolo; la persona lo confirma.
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
  // A bound bolo that the list does not carry (deleted, past the cap): say
  // nothing rather than offer a menu that would read «no bolo».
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

  function missingItem(m: DateMissing): PassLine {
    switch (m.kind) {
      case 'date_tentative':
        return {
          id: 'date_tentative',
          text: t('record.missing_date_tentative', locale),
          verbs: [
            { label: t('record.verb_confirm', locale), onclick: () => $patch.mutate('confirmed'), disabled: $patch.isPending },
            { label: t('record.verb_release', locale), onclick: () => $patch.mutate('cancelled'), disabled: $patch.isPending },
          ],
        };
      case 'trip_no_stages':
        return {
          id: 'trip_no_stages',
          text: t('record.missing_trip_no_stages', locale),
          verbs: [
            {
              label: t('record.verb_add', locale),
              onclick: () => {
                stagesEl?.scrollIntoView({ block: 'start', behavior: 'smooth' });
                stagesEl?.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true });
              },
            },
          ],
        };
    }
  }
  // ── El pase encogido (ADR-215) ─────────────────────────────────────────
  let going = $derived((row?.commitments ?? []).some((c) => c.state === 'going'));
  let readiness = $derived<DateReadinessBox[]>(
    row && info
      ? dateReadiness(
          {
            kind: row.kind,
            status: row.status,
            day: info.first,
            timed: info.start !== null,
            stages: isTrip && $stages.isSuccess ? $stages.data.stages.length : null,
            going: row.project ? going : null,
            place: Boolean(info.place || info.trip?.to || row.city || row.venue_name),
          },
          today,
        )
      : [],
  );
  function boxLine(b: DateReadinessBox): PassLine {
    switch (b.id) {
      case 'hours':
        return { id: 'hours', text: t('record.missing_no_time', locale), verbs: [{ label: t('peek.edit', locale), onclick: () => (editOpen = true) }] };
      case 'stages':
        return missingItem({ kind: 'trip_no_stages' });
      case 'team':
        return { id: 'team', text: t('record.missing_nobody_going', locale), verbs: [{ label: t('record.verb_sign_up', locale), href: '#who-goes' }] };
      case 'place':
        return { id: 'place', text: t('pass.line_no_place', locale), verbs: [{ label: t('peek.edit', locale), onclick: () => (editOpen = true) }] };
    }
  }
  let passLines = $derived.by((): PassLine[] =>
    [
      ...missing.filter((m) => m.kind === 'date_tentative').map(missingItem),
      /* Said once (ADR-319): the gap asks the hour, the route, empty, says
         it has no legs, and «Quién va» (always there with a project, the
         only case with a team box) offers «+ Voy»; «Falta» does not ask
         them again. Hoy's folded card, with no «Quién va», still says it. */
      ...readiness.filter((b) => !b.done && b.id !== 'stages' && b.id !== 'team' && !(b.id === 'hours' && gapped)).map(boxLine),
    ].slice(0, MISSING_MAX),
  );

  let passWhen = $derived.by(() => {
    if (!info) return '';
    const d = daysBetween(today, info.first);
    if (d === 0) return t('pass.when_today', locale);
    if (d === 1) return t('pass.when_tomorrow', locale);
    if (d === -1) return t('pass.when_yesterday', locale);
    return t(d > 0 ? 'pass.when_in' : 'pass.when_ago', locale, { n: Math.abs(d) });
  });
  // The start is the figure; the end goes under it, so a range never
  // overflows the piece (A1): a trip «llega 11h40», a session «hasta 14h».
  let passTime = $derived(info?.start ?? null);
  let passTimeEnd = $derived(
    info?.start && info.end ? t(isTrip ? 'ahora.arrives' : 'pass.until', locale, { time: info.end }) : null,
  );
  let passPlace = $derived(
    info?.trip ? [info.trip.from, info.trip.to].filter(Boolean).join(' → ') : (info?.place ?? ''),
  );
  let mapParts = $derived(row ? [row.venue_name, row.city] : []);
  /* THE FICHA (ADR-307): the same title as the card and the slip. A trip is
     named by its ends (ADR-257) and its own title goes under it. */
  /* THE PHRASE (ADR-310): «Viaje a Palma», «Ensayo en La Nau», the same as
     the card; the kind is in it, so the line above says when (and a trip's way). */
  let fichaPhrase = $derived(row ? datePhrase(row, (k) => t(k, locale)) : null);
  let fichaTitle = $derived(fichaPhrase ? phraseText(fichaPhrase) : title);
  let tripSubtitle = $derived(isTrip && row?.title && fichaPhrase?.place !== row.title ? row.title : null);
  /* THE CARD, WITHOUT VARIANTS (ADR-319): opened from Hoy's card (its day's
     one thing), the line above is the card's, countdown and hurry included;
     anywhere else, when it is from now, and its day when that is not today
     (the bar says it only once the head has gone up). */
  let card = $derived(pieceFor({ thing: id }));
  let eyeLine = $derived.by(() => {
    if (card) return card.eye;
    if (!passWhen) return '';
    const when = passWhen[0]!.toLocaleUpperCase() + passWhen.slice(1);
    return info && info.first !== today ? `${when} · ${formatDay(info.first, { locale: LOCALE_TAG[locale] })}` : when;
  });
  /* A trip without its hour: a gap in the hour's place, whose chooser is
     its `TripDeparture` (ADR-310). */
  let tripTz = $derived(row?.venue?.timezone || tz);
  let gapped = $derived(Boolean(isTrip && row && $stages.isSuccess && needsHour({ ...row, stages: $stages.data.stages }, tripTz)));
  /** The gap's chooser is live (`onask`), and the trip's «Salimos ahora» (`onlead`). */
  let tdepAsk = $state(false);
  let tdepLead = $state<TripLead | null>(null);
  let chooserId = $derived(`sheet-hour-${id}`);
  let whenText = $derived.by(() => {
    if (!info) return '';
    const tag = LOCALE_TAG[locale];
    const first = formatDay(info.first, { locale: tag });
    return info.last && info.last !== info.first ? `${first} – ${formatDay(info.last, { locale: tag })}` : first;
  });
  /** Where a trip goes, as a map app finds it: its place, else its city. */
  let destParts = $derived(row ? [row.venue_name, row.destination_city ?? row.city, row.country] : []);
  let destLabel = $derived(row?.venue_name ? `${row.venue_name} · ${info?.trip?.to ?? ''}`.replace(/ · $/, '') : (info?.trip?.to ?? ''));
  const STATUS_MENU = DATE_STATUSES;

  // ── Editar: the dialog of always, over the vistazo ─────────────────────
  let editOpen = $state(false);

  // Deleted from «Editar» (or from elsewhere while open): the row we were
  // looking at is gone, so the vistazo goes with it instead of showing a
  // copy of something that no longer exists.
  $effect(() => {
    if ($query.data && $query.isError && loadFailKind($query.error) === 'missing') closePeek();
  });
</script>

{#snippet tag()}
  {#if row}
    <Menu
      label={t('perf.status_menu', locale, { status: t(`edit.status_${row.status}`, locale) })}
      align="end"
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

<!-- 1 · Under the title, what the phrase does not say: the end, a trip's
     own title, the days of a range. The day itself is the bar's (ADR-319):
     no third «hoy», no dotted date; the hour is the door to change when. -->
{#snippet whenLine()}
  {[info?.last && info.last !== info.first ? whenText : null, passTimeEnd, tripSubtitle].filter(Boolean).join(' · ')}
{/snippet}

<!-- THE PIECE'S ACTS of its own (ADR-319), when this ficha is not Hoy's
     card: «Salimos ahora» on the day of the trip. -->
{#snippet ownActs()}
  {#if tdepLead}
    <div class="piece__lead-act" data-testid="sheet-lead">
      <button type="button" class="piece__big" disabled={tdepLead.busy} onclick={tdepLead.run} data-testid="trip-departure-now"
        ><span class="piece__big-word">{tdepLead.word}</span>{#if tdepLead.hint}<span class="piece__big-sub">{tdepLead.hint}</span>{/if}</button
      >
    </div>
  {/if}
{/snippet}

<!-- The hour's gap (ADR-310): live while the trip asks for it. -->
{#snippet hourGap()}
  <HourGap chooser={tdepAsk ? chooserId : null} urgent={tdepAsk && (card?.urgent ?? false)} {locale} testid="ficha-hour-gap" />
{/snippet}

<!-- 2 · What touches now: «¿A qué hora salís?», «Salimos ahora» (ADR-297). -->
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

<!-- 3 · Where: a trip's ends and where it sleeps (ADR-270 H2); anything
     else, its place with its map, or «+ lugar» in its place. -->
{#snippet wherePiece()}
  {#if row && info}
    <section class="ficha-section" aria-label={t('ficha.where', locale)} data-testid="date-where">
      <h2 class="block-title block-title--s ficha-section__head">{t('ficha.where', locale)}</h2>
      {#if isTrip}
        {#if info.trip?.from}<p class="ficha-row"><span class="ficha-row__label">{t('ficha.leaves_from', locale)}</span><span>{info.trip.from}</span></p>{/if}
        {#if info.trip?.to}
          <p class="ficha-row">
            <span class="ficha-row__label">{t('ficha.goes_to', locale)}</span>
            <span>{destLabel}</span>
            {#if mapsHref(destParts) !== null}<MapLink class="verb hit" parts={destParts} changeIn="settings" ariaLabel={t('stops.map_aria', locale, { name: destLabel })}>{t('ahora.map', locale)}</MapLink>{/if}
          </p>
        {/if}
        {#if !info.trip}<button type="button" class="ficha-add hit" data-testid="pass-put-place" onclick={() => (editOpen = true)}>{t('ficha.add_place', locale)}</button>{/if}
        {#if row.project}
          <div class="date-record__stay" data-testid="trip-stay">
            <h3 class="ficha-row__label">{t('stay.name', locale)}</h3>
            <StayBlock
              projectId={row.project.id}
              dayIso={info.last ?? row.starts_at.slice(0, 10)}
              dateId={row.id}
              city={row.destination_city ?? row.city ?? null}
              country={row.country ?? null}
              {canEdit}
              {locale}
            />
          </div>
        {/if}
      {:else if passPlace}
        <p class="ficha-row">
          <span class="ficha-row__label">{t('ficha.place', locale)}</span>
          <span>{passPlace}</span>
          {#if mapsHref(mapParts) !== null}<MapLink class="verb hit" parts={mapParts} changeIn="settings" ariaLabel={t('stops.map_aria', locale, { name: passPlace })}>{t('ahora.map', locale)}</MapLink>{/if}
        </p>
      {:else}
        <button type="button" class="ficha-add hit" data-testid="pass-put-place" onclick={() => (editOpen = true)}>{t('ficha.add_place', locale)}</button>
      {/if}
    </section>
  {/if}
{/snippet}

<!-- 4 · Who goes. -->
{#snippet whoPiece()}
  {#if row?.project}
    <section class="date-record__section" id="who-goes" aria-label={t('peek.who_goes', locale)}>
      <WhoGoes target="date" {id} workspaceId={row.project.workspace_id} commitments={row.commitments} compact {locale} />
    </section>
  {/if}
{/snippet}

<!-- 5 · The detail: a trip's legs and tickets; anything else, the day as stops. -->
{#snippet detailPiece()}
  {#if row && info}
    {#if isTrip}
      <section class="date-record__section" aria-label={t('peek.stages', locale)} bind:this={stagesEl}>
        <TravelStages
          {id}
          dayIso={info.first ?? row.starts_at.slice(0, 10)}
          {tz}
          {locale}
          origin={row.origin_city ?? null}
          workspaceId={row.project?.workspace_id ?? null}
          going={peopleOf({ commitments: row.commitments }).personIds}
        />
        <!-- The day's stops without a leg (a trip without legs): taken off here too (30-11). -->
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
      </section>
    {:else}
      <RunningOrder
        target="date"
        {id}
        dayIso={info.first ?? row.starts_at.slice(0, 10)}
        tz={row.venue?.timezone || tz}
        {viewerTz}
        {locale}
        placing="stops"
        title={t('pass.day_title', locale)}
      />
    {/if}
    {#if row.performance_id && workspaceSlug}
      <p class="date-record__of" data-slot="of">
        <span class="eyebrow eyebrow--sub">{t('peek.date_of_performance', locale)}</span>
        <a class="link-arrow" href={`/h/${workspaceSlug}/performance/${row.performance_id}`}>{t('peek.see_performance', locale)}</a>
      </p>
    {/if}
  {/if}
{/snippet}

<!-- 7 · Money: the bolo the trip belongs to (only whoever reads money sees bolos). -->
{#snippet moneyPiece()}
  {#if row}
    <div class="date-record__of" data-slot="bolo" data-testid="trip-bolo">
      <span class="eyebrow eyebrow--sub">{t('trip.bolo_label', locale)}</span>
      <span class="date-record__bolo">
        {#if !tripBolo && suggestedBolo}
          <span data-testid="trip-bolo-suggested">{boloLabel(suggestedBolo, locale)}</span>
          <button
            type="button"
            class="fact-act"
            data-testid="trip-bolo-confirm"
            disabled={$bindBolo.isPending}
            onclick={() => $bindBolo.mutate(suggestedBolo!.id)}>{t('trip.bolo_confirm', locale)}</button
          >
        {/if}
        <Menu
          label={tripBolo ? t('trip.bolo_menu', locale, { bolo: boloLabel(tripBolo, locale) }) : t('trip.bolo_pick', locale)}
          triggerClass="fact-act"
          triggerAttrs={{ 'data-testid': 'trip-bolo-menu' }}
        >
          {#snippet trigger()}{tripBolo
              ? boloLabel(tripBolo, locale)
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
        <SavedLine saved={moneySaved} {locale} testid="trip-bolo-saved" />
      </span>
    </div>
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
      gap={gapped ? hourGap : undefined}
      at={passTime}
      atDoor={{ label: t('record.edit_when', locale), onclick: () => (editOpen = true), testid: 'date-when' }}
      subline={whenLine}
      label={t('pass.label_date', locale)}
      saved={headSaved}
      {tag}
      now={isTrip && $stages.isSuccess ? nowPiece : undefined}
      acts={card?.acts ?? (tdepLead ? ownActs : undefined)}
      where={wherePiece}
      who={row.project ? whoPiece : undefined}
      detail={detailPiece}
      missing={passLines}
      money={showTripBolo ? moneyPiece : undefined}
    />
    {#if isTrip}<PocketLine updatedAt={$query.dataUpdatedAt} {locale} testid="trip-pocket" />{/if}

    <EditDateDialog bind:open={editOpen} date={row} inSeries={Boolean(row.series_id)} />
  {/if}
</article>

<style>
  @layer components {
    .date-record__of {
      display: flex;
      align-items: baseline;
      gap: var(--space-s);
      margin: 0;
    }
    .date-record__of .eyebrow {
      min-inline-size: var(--record-label-inline);
    }
    /* «Del bolo» wraps on a phone instead of losing its end (Neon M8). */
    .date-record__of {
      flex-wrap: wrap;
    }
    .date-record__bolo :global(.fact-act) {
      white-space: normal;
      text-align: start;
    }
    .date-record__bolo {
      display: inline-flex;
      flex-wrap: wrap;
      min-inline-size: 0;
      align-items: baseline;
      gap: var(--space-s);
    }
    .date-record__section {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }
    .date-record__stay {
      display: grid;
      gap: var(--space-xs);
      margin-block-start: var(--space-xs);
    }
    .date-record__stay h3 {
      margin: 0;
    }
  }
</style>
