<script lang="ts">
  /**
   * Performance detail — Phase 0.1 trabajo #3, mobile-first (single
   * column; wide screens get breathing room, not a second column).
   *
   * Data: GET /api/performances/:slug?ws=<workspace> — the full bundle
   * (venue, schedule, jsonb, crew, cast, dates, assets, programmer).
   * The road sheet sub-view (ADR-023) links from the header.
   *
   * One record, two frames (ADR-139 p1 A): the page `/app/<space>/performance/
   * <slug>` and the vistazo over a lens draw THIS component, so «abrir
   * completa» lands on the same head, facts, «Falta» and blocks.
   *
   * The «pase» (brief `ficha-pase`; ADR-212, ADR-213): the piece and its
   * stub, then the day stop by stop (the running order, `placing="stops"`,
   * with a trip's ends, the show without an hour and the night woven in, and
   * the address and the contact hung on their stop). No «Edit details»: the
   * date and the place change in place on the piece, each saving itself;
   * only what does not fit a row (the linked venue, the directory) waits
   * behind «Cambiar de sala…», and the bolo behind its own small dialog.
   */

  import { docTitle } from '$lib/doc-title';
  import { goto } from '$app/navigation';
  import { closePeek, openPeek } from '$lib/peek.svelte';
  import { invalidateDateFeeds } from '$lib/date';
  import { addDaysIso, dayKeyInTz } from '$lib/planner';
  import { deviceCacheActive } from '$lib/offline/query-cache';
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { retryLoad } from '$lib/load-fail';
  import RecordState from '$lib/components/RecordState.svelte';
  import { backThroughHistory } from '$lib/back';
  import Button from '$lib/components/Button.svelte';
  import Checkbox from '$lib/components/Checkbox.svelte';
  import VenueEditDialog, { type VenueEditable } from '$lib/components/VenueEditDialog.svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import Field from '$lib/components/Field.svelte';
  import Menu from '$lib/components/Menu.svelte';
  import ProductionStub from '$lib/components/ProductionStub.svelte';
  import PerformanceCopyDialog from './PerformanceCopyDialog.svelte';
  import RunningOrder from '$lib/components/RunningOrder.svelte';
  import { pieceFor, pieceInfo } from '$lib/piece.svelte';
  import { tick } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { WIDE_QUERY } from '$lib/breakpoints';
  import { revealUnderHead } from '$lib/under-head';
  import YNotes from '$lib/components/YNotes.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import type { Json } from '$lib/db-types';
  import type { KVObject } from '$lib/kv-lines';
  import { dayLabel, dayMonth, dayParts, dualTime, hourMark, localDayISO, viewerTimeZone, formatDay, dayInTz } from '$lib/datetime';
  import { LOCALE_TAG, appLocale, tHere, setRecordSpace, tradeFor } from '$lib/i18n';
  import { phraseText, showPhrase } from '$lib/phrase';
  import {
    HOLD_NOTICE_DEFAULT,
    PERFORMANCE_MENU_STATUSES,
    SHARED_NOTE_MAX,
    holdDeadlineLabel,
    isHoldStatus,
    isValidHoldNotice,
    performanceStatusTone,
    performanceStatusLabel,
    type PerformancePatch,
    type PerformanceStatus,
  } from '$lib/performance';
  import type { VenueContact } from '$lib/venue';
  import DirectoryPicker from '$lib/components/DirectoryPicker.svelte';
  import WhoGoes from '$lib/components/planner/WhoGoes.svelte';
  import TeamChatSheet from '$lib/components/TeamChatSheet.svelte';
  import { THREAD_REFRESH_MS, boardUnread, type BoardView } from '$lib/threads';
  import ConceptHint from '$lib/components/ConceptHint.svelte';
  import type { Commitment } from '$lib/people';
  import { performanceRoster } from '$lib/planner';
  import Select from '$lib/components/Select.svelte';
  import { boloLineText, boloOf, boloOptions, boloPatch, booksHref, type BoloLite } from '$lib/bolo-pick';
  import { fmtCurrency, type MoneyBolo } from '$lib/money';
  import { stayMapParts, stayOn } from '$lib/stay';
  import { usePins } from '$lib/stores/pins.svelte';
  import { lensOn } from '$lib/lenses.svelte';
  import { performanceBoloQueryOptions, projectBolosQueryOptions } from '$lib/bolo-queries';
  import { activeProjectsQueryOptions, meQueryOptions, projectPreparationQueryOptions, teamQueryOptions, workspacesQueryOptions } from '$lib/nav-queries';
  import { closerFirstName, readManual, readManualStates, readPreparation, thingRank, type ManualEstado, type Preparation } from '$lib/preparation';
  import { goingPersonIds, type GoingPerson } from '$lib/bolo-access';
  import RecordHead from '$lib/components/RecordHead.svelte';
  import BlockHead from '$lib/components/BlockHead.svelte';
  import { spaceCrumb, type Crumb } from '$lib/record-crumbs';
  import { isGuestIn } from '$lib/workspace-role';
  import Fold from '$lib/components/Fold.svelte';
  import RecordPass, { passToneVar, type PassAct, type PassBox, type PassClosed, type PassLine } from './RecordPass.svelte';
  import Ficha from './Ficha.svelte';
  import FichaTalk from './FichaTalk.svelte';
  import FichaVenue from './FichaVenue.svelte';
  import FichaPapers, { type FichaMaterial } from './FichaPapers.svelte';
  import FichaExpenses from './FichaExpenses.svelte';
  import FichaDossier, { type DossierCell, type DossierSectionKey } from './FichaDossier.svelte';
  import Proposal from '$lib/components/Proposal.svelte';
  import ExpenseDialog from '$lib/components/ExpenseDialog.svelte';
  import type { ExpenseAnchor, ExpenseItem } from '$lib/expense';
  import type { RiderDiff, RiderVersion } from '$lib/rider-version';
  import MoreGlyph from '$lib/components/MoreGlyph.svelte';
  import type { EatTarget } from '$lib/components/EatSheet.svelte';
  import { peekSheet } from '$lib/peek.svelte';
  import type { MissingItem } from '$lib/components/MissingBand.svelte';
  import { savedMark } from '$lib/saved-mark.svelte';
  import { daysBetween } from '$lib/away';
  import { passFigure, passWhenWord } from '$lib/pass-read';
  import { logisticsLines, mapsHref, telHref, venueCall } from '$lib/ahora';
  import StayBlock, { staysOfDayQuery } from '$lib/components/StayBlock.svelte';
  import { performancePageQuery, performanceScheduleQuery, performanceTripsQuery } from '$lib/ahora-feeds.svelte';
  import PlacesHere from '$lib/components/PlacesHere.svelte';
  import MapLink from '$lib/components/MapLink.svelte';
  import SunView from '$lib/components/sun/SunView.svelte';
  import Switch from '$lib/components/Switch.svelte';
  import { isOutdoor, outdoorPatch } from '$lib/outdoor';
  import { otherDayTrips, tripStops, type ExtraStop, type TripStop } from '$lib/pass-stops';
  import TripGroup from '$lib/components/TripGroup.svelte';
  import TripStops from '$lib/components/TripStops.svelte';
  import { dayStopsQuery } from '$lib/travel-stop-feed';
  import type { RoadsheetTrip } from '$lib/roadsheet';
  import { dayOf } from '$lib/running-order';
  import { hasJsonContent } from '$lib/components/JsonKV.svelte';
  import {
    isUrgentThing,
    performanceMissing,
    performanceReadiness,
    type PerformanceMissing,
    type PerformanceMissingInput,
    type ReadinessBox,
  } from '$lib/record-missing';
  import { ROADSHEET_ROLES, type RoadsheetRole, type RoadsheetShare } from '$lib/roadsheet';
  import { sheetLinksLive } from '$lib/roadsheet-wall';
  import type { TeamMember } from '$lib/roadsheet-late';
  import RoadsheetShareList from './RoadsheetShare.svelte';
  import RoadsheetPreview from './RoadsheetPreview.svelte';
  import Segmented from '$lib/components/Segmented.svelte';

  type PersonEmbed = {
    id: string;
    slug: string;
    full_name: string;
    email: string | null;
    phone: string | null;
    organization_name?: string | null;
  };

  type Bundle = {
    performance: {
      id: string;
      slug: string | null;
      workspace_id: string;
      venue_id: string | null;
      performed_at: string;
      status: string;
      venue_name: string | null;
      city: string | null;
      country: string | null;
      notes: string | null;
      /** ADR-226: the note every shared link carries; null on a base without the column. */
      shared_note?: string | null;
      /** ADR-226: who the venue calls (a person of the team); null = the company. */
      venue_contact_person_id?: string | null;
      /** 217 (ADR-328): this performance's exception to its show's «al aire libre»; null = as the show. */
      outdoor?: boolean | null;
      /** 217: where the audience looks, compass degrees; null = undecided. */
      audience_facing?: number | null;
      hold_notice_days: number | null;
      /** `custom_fields.preparation` is the hand things' state (ADR-221). */
      custom_fields?: Json;
      load_in_at: string | null;
      soundcheck_at: string | null;
      start_at: string | null;
      loadout_at: string | null;
      wrap_at: string | null;
      schedule?: Array<{ kind: string | null; label: string | null; at: string; ends_at: string | null }>;
      logistics: Json;
      hospitality: Json;
      technical: Json;
      venue: {
        id: string;
        slug: string | null;
        name: string;
        city: string | null;
        country: string | null;
        address: string | null;
        capacity: number | null;
        timezone: string | null;
        contacts?: Json;
      } | null;
      line: { id: string; slug: string; name: string; kind: string } | null;
      project: { id: string; slug: string; name: string; accent: string | null; outdoor?: boolean } | null;
      conversation: {
        id: string;
        slug: string;
        status: string;
        person: PersonEmbed | null;
        organization?: { name: string } | null;
      } | null;
      crew_assignment: Array<{
        id: string;
        role: string;
        notes: string | null;
        person: PersonEmbed | null;
      }>;
      cast_override: Array<{
        id: string;
        role: string;
        reason: string | null;
        person: PersonEmbed | null;
        replaces_person: { id: string; full_name: string } | null;
      }>;
      /** ADR-103 — each person's «voy / no voy». */
      commitments?: Commitment[];
      date: Array<{
        id: string;
        kind: string;
        status: string;
        title: string | null;
        starts_at: string;
        ends_at: string | null;
        all_day: boolean;
        venue_name: string | null;
        city: string | null;
        venue: { timezone: string | null } | null;
      }>;
      asset_version: Array<{
        id: string;
        kind: string;
        direction: string;
        url: string;
        notes: string | null;
        uploaded_at: string | null;
      }>;
    };
    cast_members: Array<{
      id: string;
      role: string;
      notes: string | null;
      person: PersonEmbed | null;
    }>;
    line_materials?: FichaMaterial[];
  };

  interface Props {
    workspaceSlug: string;
    slug: string;
    /** Drawn in the vistazo (ADR-139 p1): no document title, and a delete closes the panel. */
    inPeek?: boolean;
  }

  let { workspaceSlug, slug, inPeek = false }: Props = $props();
  setRecordSpace(() => workspaceSlug);
  const t = tHere();
  // «Crear el bolo» in Cuentas leaves your scope alone when it already shows
  // the project. The bolo links keep `scope=p:`: a click peeks the bolo, and
  // the peek reads its project there (`peekFromLink`).
  const pins = usePins();
  let booksHere = $derived({ pins: pins.pins, workspaceSlug });

  // One key with the pocket's preload of today's and tomorrow's pages (G5, ADR-292).
  const queryOptions = ownedStore(() => ({ ...performancePageQuery<Bundle>(workspaceSlug, slug), retry: retryLoad }));

  const query = createQuery(queryOptions);

  const wsQuery = createQuery(workspacesQueryOptions());
  let activeWorkspaceName = $derived(
    $wsQuery.data?.items.find((w) => w.slug === workspaceSlug)?.name ?? workspaceSlug,
  );

  // ── Write path (ADR-043): status menu + details dialog ─────────────────
  const queryClient = useQueryClient();

  const patchMutation = createMutation({
    mutationFn: async (patch: PerformancePatch) => {
      const body = await mutateJSON<{
        performance?: unknown;
        schedule_rezoned?: { from: string; to: string };
        schedule_rezone_failed?: { from: string; to: string };
      }>(
        'PATCH',
        `/api/performances/${encodeURIComponent(slug)}?ws=${encodeURIComponent(workspaceSlug)}`,
        patch,
      );
      if (!body?.performance) throw new Error(t('perf.unexpected_response', locale));
      return body;
    },
    onSuccess: (body, patch) => {
      dialogOpen = false;
      boloDialogOpen = false;
      markSaved();
      // The row the PATCH answers goes into the cache now: reopening «Edit
      // details» before the refetch lands must not fill the form from the old
      // row (a «save as venue» would read «None» and unlink it on the next
      // save). The embeds are not in the answer: the venue's stays only while
      // the link is the same, and the refetch brings the rest.
      queryClient.setQueryData<Bundle>(['performance', { ws: workspaceSlug, slug }], (old) => {
        if (!old) return old;
        const row = body.performance as Partial<Bundle['performance']>;
        const venueId = row.venue_id === undefined ? old.performance.venue_id : row.venue_id;
        return {
          ...old,
          performance: {
            ...old.performance,
            ...row,
            venue: old.performance.venue?.id === venueId ? old.performance.venue : null,
          },
        };
      });
      void queryClient.invalidateQueries({ queryKey: ['performance'] });
      void queryClient.invalidateQueries({ queryKey: ['planner-performances'] });
      // 217: another venue or city is another sun (its key carries the place too).
      if (perf && ('venue_id' in patch || 'city' in patch || 'country' in patch)) {
        void queryClient.invalidateQueries({ queryKey: ['performance-sun', perf.id] });
      }
      // Mover una función de bolo cambia el enlace y el recuento de los dos.
      if ('bolo_id' in patch) void queryClient.invalidateQueries({ queryKey: ['money-bolos'] });
      // Relinked to a venue in another zone: the running order kept its wall
      // clock and moved to new instants (the PATCH asks the collab doc, which
      // owns the order, ADR-090 P2). Say so, or say it could not.
      if (body.schedule_rezoned) {
        void queryClient.invalidateQueries({ queryKey: ['schedule'] });
        addToast({
          tone: 'info',
          message: t('planner.ro_rezoned', locale, body.schedule_rezoned),
        });
      } else if (body.schedule_rezone_failed) {
        addToast({ tone: 'warning', message: t('planner.ro_rezone_failed', locale) });
      }
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('edit.not_saved', locale),
        message: t('perf.try_again', locale, {
          error: err instanceof Error ? err.message : t('perf.unexpected', locale),
        }),
      });
    },
  });

  /**
   * Logística, acogida y técnica, línea a línea (Marco, 2026-10-20): the
   * same PATCH, without the generic mutation's toast. These save in place,
   * so «guardado» and a failure are said on the row (`JsonKVEdit`), never in
   * a corner (ADR-139 p7).
   */
  async function saveJson(field: 'logistics' | 'hospitality' | 'technical', next: KVObject) {
    await mutateJSON(
      'PATCH',
      `/api/performances/${encodeURIComponent(slug)}?ws=${encodeURIComponent(workspaceSlug)}`,
      { [field]: next } satisfies PerformancePatch,
    );
    void queryClient.invalidateQueries({ queryKey: ['performance'] });
    void queryClient.invalidateQueries({ queryKey: ['ahora-roadsheet'] });
  }

  /* CANCELAR SE CONFIRMA (Marco, 2026-10-18). Es la única puerta para
     cancelar una función: la Agenda tenía un «soltado» de un clic que se
     leía como estado y cancelaba un bolo firme. Aquí se pregunta antes. */
  let confirmCancelOpen = $state(false);
  function changeStatus(status: PerformanceStatus) {
    if (!perf || perf.status === status) return;
    if (status === 'cancelled') {
      confirmCancelOpen = true;
      return;
    }
    $patchMutation.mutate({ status });
  }

  const locale = appLocale();

  /** «Cambiar de sala…»: the linked venue and the directory (ADR-213). */
  let dialogOpen = $state(false);
  let fVenue = $state('');
  let fCity = $state('');
  let fCountry = $state('');
  let fVenueId = $state('');
  // «Save as venue» is kept as an intent and done by «Save» (ADR-139 p7).
  let fSaveAsVenue = $state(false);
  // ADR-080 §2 — hold decision notice, in place while the gig is hold*.
  // null = empty = standard default.
  let fHoldNotice = $state<number | null>(null);
  let holdNoticeBad = $state(false);
  // ADR-087 · § 36 — el bolo del que cuelga; '' = sin bolo.
  let fBolo = $state('');
  let boloDialogOpen = $state(false);

  function openVenueDialog() {
    if (!perf) return;
    fVenue = perf.venue_name ?? '';
    fCity = perf.city ?? '';
    fCountry = perf.country ?? '';
    fVenueId = perf.venue_id ?? '';
    fSaveAsVenue = false;
    dialogOpen = true;
  }

  function openBolo() {
    fBolo = currentBoloId ?? '';
    boloDialogOpen = true;
  }

  // ── Each change saves itself (ADR-139 p4, p7; ADR-213) ─────────────────
  let saved = $state(false);
  let savedTimer: ReturnType<typeof setTimeout> | undefined;
  function markSaved() {
    saved = true;
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => (saved = false), 2000);
  }
  /** One field, one PATCH: «Guardado» on the piece, a failure in a toast. */
  function savePatch(patch: PerformancePatch) {
    $patchMutation.mutate(patch);
  }

  let editingDate = $state(false);
  let editingPlace = $state(false);
  function onDateChange(value: string) {
    if (!perf || !value || value === perf.performed_at.slice(0, 10)) return;
    savePatch({ performed_at: value });
  }
  /** A text field of the place, saved when it changes; empty is null. */
  function onPlaceChange(field: 'venue_name' | 'city' | 'country', value: string) {
    if (!perf) return;
    const next = value.trim() || null;
    if (next === (perf[field] ?? null)) return;
    savePatch({ [field]: next });
  }
  function onHoldNoticeChange() {
    holdNoticeBad = !isValidHoldNotice(fHoldNotice);
    if (holdNoticeBad || !perf || fHoldNotice === perf.hold_notice_days) return;
    savePatch({ hold_notice_days: fHoldNotice });
  }
  $effect(() => {
    if (perf) fHoldNotice = perf.hold_notice_days;
  });

  // ADR-226 — «Nota para quien recibe la hoja»: a plain field, saved through
  // the PATCH when it loses focus (not the live notes doc: this one is not
  // collaborative). Empty is null; the draft follows the row until it is edited.
  let fSharedNote = $state('');
  let sharedNoteFocused = $state(false);
  /** What was sent and has not come back yet. While it is out, the draft is
      the person's: a failed save must not put the old text over it (they
      come back to the field and leaving it saves again). */
  let sharedNoteSent = $state<{ value: string | null } | null>(null);
  $effect(() => {
    if (!perf) return;
    const row = perf.shared_note ?? null;
    if (sharedNoteSent && sharedNoteSent.value === row) sharedNoteSent = null;
    if (!sharedNoteFocused && !sharedNoteSent) fSharedNote = row ?? '';
  });
  function onSharedNoteBlur() {
    sharedNoteFocused = false;
    if (!perf) return;
    const next = fSharedNote.trim() || null;
    if (next === (perf.shared_note ?? null)) {
      sharedNoteSent = null;
      return;
    }
    sharedNoteSent = { value: next };
    savePatch({ shared_note: next });
  }

  /** Focus a field the moment it appears (the date opened in place). */
  function focusNow(node: HTMLInputElement) {
    node.focus();
  }

  // «Cambiar de sala…»: the venue asked for with «Save as venue» is made
  // now, then linked in the same PATCH; if it cannot be made, nothing else
  // is written either.
  async function saveVenue() {
    let venueId = fVenueId || null;
    if (fSaveAsVenue && !venueId && fVenue.trim()) {
      try {
        venueId = (await $promoteVenue.mutateAsync()).id;
      } catch {
        return;
      }
    }
    $patchMutation.mutate({
      venue_name: fVenue.trim() || null,
      city: fCity.trim() || null,
      country: fCountry.trim() || null,
      venue_id: venueId,
    });
  }

  function saveBolo() {
    const next = boloPatch(currentBoloId, fBolo);
    if ('bolo_id' in next) $patchMutation.mutate(next);
    else boloDialogOpen = false;
  }

  let bundle = $derived($query.data ?? null);
  let perf = $derived(bundle?.performance ?? null);

  // WHO WRITES HERE (`edit:performance` on the project): the running order's
  // own answer (`/api/schedule`), under its key, so the two share one
  // request. Only an explicit «no» takes the doors away (as the lenses and
  // access do): a guest of a bolo reads the performance, its board and its
  // road sheet, and is offered no editor that would answer 403.
  const editQuery = createQuery(
    ownedStore(() => ({
      ...performanceScheduleQuery<{ slots: unknown[]; can_edit: boolean }>(perf?.id ?? ''),
      enabled: Boolean(perf?.id),
    })),
  );
  /* Only a «yes» edits (Neon B3): unknown (loading, no network, never kept)
     shows no edit, no «Borrar función…». */
  let canEdit = $derived($editQuery.data?.can_edit === true);

  // «Invitar» (ADR-173 § 10, plan del público § 6.1): una invitación en
  // borrador con proyecto y función puestos, sin destinatarios; en su pantalla
  // se elige la lista, profesionales o los dos.
  const inviteAccess = createQuery(
    ownedStore(() => ({
      queryKey: ['can-invite', perf?.workspace_id ?? '', perf?.project?.id ?? ''] as const,
      enabled: Boolean(perf?.workspace_id),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ can_invite: boolean }>(
          `/api/mailout/invitation?workspace_id=${perf!.workspace_id}&project_id=${perf!.project?.id ?? ''}`,
          signal,
        ),
    })),
  );
  let canInvite = $derived($inviteAccess.data?.can_invite === true);
  const invite = createMutation({
    mutationFn: () =>
      mutateJSON<{ id: string; workspace_slug: string }>('POST', '/api/mailout/invitation', {
        workspace_id: perf!.workspace_id,
        performance_id: perf!.id,
      }),
    onSuccess: (r) => {
      if (r) void goto(`/app/${r.workspace_slug}/mailout/${r.id}`);
    },
    onError: (err) =>
      addToast({
        tone: 'danger',
        title: t('mailout.not_created', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      }),
  });

  // ADR-087 · § 36 — DE QUÉ BOLO CUELGA. `bolo_id` no viaja en el bundle (es
  // dinero, fuera del SELECT por columnas), así que se lee aparte por la
  // puerta de `read:money`. Sin fila, la ficha no dice nada del trato ni
  // ofrece cambiarlo: «no te toca» y «sin bolo» no se distinguen.
  const boloLinkQuery = createQuery(
    ownedStore(() => performanceBoloQueryOptions(perf?.id ?? '')),
  );
  let boloLink = $derived($boloLinkQuery.data ?? null);
  let boloReadable = $derived(boloLink?.readable === true);
  let currentBoloId = $derived(boloLink?.readable ? boloLink.bolo_id : null);
  const projectBolosQuery = createQuery(
    ownedStore(() => projectBolosQueryOptions(perf?.project?.id ?? '', boloReadable)),
  );
  let projectBolos = $derived<BoloLite[]>($projectBolosQuery.data?.items ?? []);
  let currentBolo = $derived(projectBolos.find((b) => b.id === currentBoloId) ?? null);
  let bolosOptions = $derived(boloOptions(projectBolos, locale, currentBoloId, tradeFor(workspaceSlug)));
  // El campo solo existe si el enlace se pudo leer Y hay algo que elegir:
  // guardar sin saber el valor actual lo borraría.
  // Y si el bolo actual no está entre las opciones (borrado, fuera del
  // límite), tampoco: el desplegable diría «sin bolo» sobre uno que existe.
  let showBoloSelect = $derived(
    boloReadable &&
      bolosOptions.length > 1 &&
      (currentBoloId === null || currentBolo !== null),
  );
  // Quien lee dinero en un proyecto sin bolos: el campo apagado y el enlace
  // a Cuentas, igual que en el alta.
  let showBoloEmpty = $derived(
    boloReadable &&
      currentBoloId === null &&
      $projectBolosQuery.isSuccess &&
      bolosOptions.length === 1,
  );

  // ADR-080 §2 — the notice field rides the dialog only for hold* gigs.
  let showHoldNotice = $derived(Boolean(perf && isHoldStatus(perf.status)));

  // Address: Space › Project › [Line ›] Función. The title is the venue (a
  // performance has no name of its own), so the address ends with the kind.
  let crumbs = $derived.by<Crumb[]>(() => {
    // A guest of the space (here through a bolo) has no portada of it to go
    // back to: the space is named, not linked.
    const space = spaceCrumb(activeWorkspaceName, workspaceSlug);
    const out: Crumb[] = [
      isGuestIn($wsQuery.data?.items.find((w) => w.slug === workspaceSlug)) ? { ...space, href: undefined } : space,
    ];
    if (perf?.project) {
      out.push({ label: perf.project.name, href: `/app/${workspaceSlug}/project/${perf.project.slug}/` });
      if (perf.line) {
        out.push({
          label: perf.line.name,
          href: `/app/${workspaceSlug}/project/${perf.project.slug}/line/${perf.line.slug}`,
        });
      }
    }
    out.push({ label: t('perf.label', locale) });
    return out;
  });

  // ── Delete (ADR-052) — for gigs created by mistake. A gig that fell
  // through is status `cancelled`, not a deletion. ─────────────────────
  let confirmDeleteOpen = $state(false);

  const deleteMutation = createMutation({
    mutationFn: () =>
      mutateJSON(
        'DELETE',
        `/api/performances/${encodeURIComponent(slug)}?ws=${encodeURIComponent(workspaceSlug)}`,
      ),
    onSuccess: async () => {
      confirmDeleteOpen = false;
      dialogOpen = false;
      void queryClient.invalidateQueries({ queryKey: ['planner-performances'] });
      // money v3: lo que cuenta una función borrada es su bolo, no un feed
      // de funciones con caché (`money-performances` ya no existe).
      void queryClient.invalidateQueries({ queryKey: ['money-bolos'] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      addToast({ tone: 'success', message: t('perf.deleted', locale) });
      // Calendar se llama Planner desde ADR-088; la ruta vieja solo vive como
      // redirect del servidor, y desde aquí costaba una recarga entera.
      if (inPeek) closePeek();
      else await goto('/app/planner');
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('edit.not_deleted', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });

  // ── Venue entity (ADR-049) — after the `perf` derived: the ownedStore
  // callback runs on creation and would hit the TDZ otherwise. ─────────
  type VenueLite = {
    id: string;
    name: string;
    city: string | null;
    country: string | null;
    address: string | null;
    capacity: number | null;
    timezone: string | null;
    contacts: VenueContact[];
    notes: string | null;
  };

  const venuesOptions = ownedStore(() => {
    const wsId = perf?.workspace_id ?? '';
    return {
      queryKey: ['venues', wsId] as const,
      enabled: dialogOpen && Boolean(wsId),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: VenueLite[] }>(`/api/venues?workspace_ids=${wsId}`, signal),
    };
  });
  const venuesQuery = createQuery(venuesOptions);
  let venues = $derived($venuesQuery.data?.items ?? []);

  // Promote the typed venue fields to a venue row, from «Save» only (see
  // saveEdit). Idempotent server-side: an existing name+city match returns
  // the existing venue.
  const promoteVenue = createMutation({
    mutationFn: async () => {
      const body = await mutateJSON<{ venue?: VenueLite }>('POST', '/api/venues', {
        workspace_id: perf!.workspace_id,
        name: fVenue.trim(),
        city: fCity.trim() || null,
        country: fCountry.trim() || null,
      });
      if (!body?.venue) throw new Error(t('perf.unexpected_response', locale));
      return body.venue;
    },
    onSuccess: (venue) => {
      fVenueId = venue.id;
      fSaveAsVenue = false;
      void queryClient.invalidateQueries({ queryKey: ['venues'] });
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('perf.venue_not_created', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });
  // A venue adopted from the directory is linked at once; the free-text
  // fields take its words only when they are empty (never overwritten).
  function onDirectoryAdopt(venue: { id: string; name: string; city: string | null; country: string | null }) {
    fVenueId = venue.id;
    if (!fVenue.trim()) {
      fVenue = venue.name;
      fCity = venue.city ?? '';
      fCountry = venue.country ?? '';
    }
    void queryClient.invalidateQueries({ queryKey: ['venues'] });
  }

  // ── Venue edit (ADR-053): one editor, `VenueEditDialog`, also drawn by
  // the venue's own record (ADR-164 § 1). ────────────────────────────────
  let venueEditOpen = $state(false);
  let editingVenue = $derived<VenueEditable | null>(venues.find((vn) => vn.id === fVenueId) ?? null);

  function openVenueEdit() {
    if (editingVenue) venueEditOpen = true;
  }

  let loading = $derived($query.isPending);

  const viewerTz = viewerTimeZone();

  // Timezone rule (spec § Timezone rule): hours are the VENUE's wall clock,
  // falling back to the home space's when no venue is linked, never silently
  // the browser's. The running order (ADR-090 P3) types its hours here; the
  // details dialog no longer carries the five slots.
  let workspaceTz = $derived(
    $wsQuery.data?.items.find((w) => w.slug === workspaceSlug)?.timezone ?? null,
  );

  // The title is the venue: when it is a venue of the space, it links to its
  // record (ADR-164 § 1); its id while it has no slug (the route reads both).
  let titleHref = $derived(
    perf?.venue ? `/app/${workspaceSlug}/venue/${encodeURIComponent(perf.venue.slug ?? perf.venue.id)}` : null,
  );

  // «Con <organización>»: who the deal is with, a fact of the head that opens
  // the conversation (ADR-138 § 6, ADR-164 § 3). Its organization, else the
  // contact's own, else the contact.
  let withWhom = $derived.by(() => {
    const c = perf?.conversation;
    if (!c) return null;
    const name = c.organization?.name || c.person?.organization_name || c.person?.full_name || '';
    const key = c.slug || c.id;
    return name ? { name, slug: key, href: `/app/${workspaceSlug}/conversation/${encodeURIComponent(key)}` } : null;
  });

  let title = $derived(
    perf?.venue?.name ?? perf?.venue_name ?? perf?.project?.name ?? slug,
  );
  let placeLine = $derived(
    perf
      ? [perf.venue?.city ?? perf.city, perf.venue?.country ?? perf.country]
          .filter(Boolean)
          .join(', ')
      : '',
  );

  // Timezone rule: a related date renders on ITS venue's day, falling back
  // to the gig's venue, then the home space — never silently the browser's.
  // All-day rows are calendar dates: UTC-anchored, no zone shifting.
  function formatDateRow(d: {
    starts_at: string;
    all_day: boolean;
    venue: { timezone: string | null } | null;
  }): string {
    if (d.all_day) return dayMonth(d.starts_at);
    const tz = d.venue?.timezone ?? perf?.venue?.timezone ?? workspaceTz ?? viewerTz;
    return formatDay(dayInTz(d.starts_at, tz), { locale: LOCALE_TAG[locale] });
  }

  /** The word for a DB enum value (date kind, asset direction/kind); the raw
      value with spaces when the dictionary has no word for it. */
  function enumWord(prefix: string, value: string): string {
    const key = prefix + value;
    const word = t(key, locale);
    return word === key ? value.replace(/_/g, ' ') : word;
  }

  // Comms carril 2, fase 2: quién va (reparto y «voy»), con nombre, para
  // que el acceso del bolo proponga invitar a quien va y no lo ve. Los
  // nombres, del propio bundle y del equipo (la misma consulta que «quién va»).
  const goingTeamQuery = createQuery(
    ownedStore(() => teamQueryOptions(perf?.workspace_id ? [perf.workspace_id] : [])),
  );
  /* The tickets of the day's legs (G4): whose each is, and who looks. */
  const meQuery = createQuery(meQueryOptions());
  let myPerson = $derived($meQuery.data?.person_id ?? null);
  let teamNames = $derived(new Map(($goingTeamQuery.data?.items ?? []).map((m) => [m.person_id, m.full_name] as [string, string])));
  let goingPeople = $derived.by<GoingPerson[]>(() => {
    if (!bundle || !perf) return [];
    const names = new Map<string, string>();
    for (const m of $goingTeamQuery.data?.items ?? []) names.set(m.person_id, m.full_name);
    for (const c of bundle.cast_members) if (c.person) names.set(c.person.id, c.person.full_name);
    for (const o of perf.cast_override) if (o.person) names.set(o.person.id, o.person.full_name);
    for (const c of perf.crew_assignment) if (c.person) names.set(c.person.id, c.person.full_name);
    return goingPersonIds(performanceRoster(bundle), perf.commitments).flatMap((id) => {
      const name = names.get(id);
      return name ? [{ person_id: id, name }] : [];
    });
  });

  let hasTeam = $derived(
    (bundle?.cast_members.length ?? 0) > 0 ||
      (perf?.cast_override.length ?? 0) > 0 ||
      (perf?.crew_assignment.length ?? 0) > 0,
  );
  /* Roster roles & fallback names for the open Ficha's unified «Gente» chips
     (no duplicate `perf__people` list underneath the chips). */
  let rosterNames = $derived.by(() => {
    const map = new Map<string, string>();
    for (const m of bundle?.cast_members ?? []) if (m.person) map.set(m.person.id, m.person.full_name);
    for (const o of perf?.cast_override ?? []) if (o.person) map.set(o.person.id, o.person.full_name);
    for (const c of perf?.crew_assignment ?? []) if (c.person) map.set(c.person.id, c.person.full_name);
    return map;
  });
  let rosterRoles = $derived.by(() => {
    const map = new Map<string, string[]>();
    const add = (pid: string, role: string | null | undefined) => {
      const r = role?.trim();
      if (!r) return;
      const list = map.get(pid) ?? [];
      if (!list.includes(r)) list.push(r);
      map.set(pid, list);
    };
    const replaced = new Set(
      (perf?.cast_override ?? []).flatMap((o) => (o.replaces_person ? [o.replaces_person.id] : [])),
    );
    for (const m of bundle?.cast_members ?? []) if (m.person && !replaced.has(m.person.id)) add(m.person.id, m.role);
    for (const o of perf?.cast_override ?? []) if (o.person) add(o.person.id, o.role);
    for (const c of perf?.crew_assignment ?? []) if (c.person) add(c.person.id, c.role);
    return new Map([...map].map(([k, v]) => [k, v.join(' · ')]));
  });
  let teamNotes = $derived.by<Array<{ id: string; who: string; note: string }>>(() => {
    const out: Array<{ id: string; who: string; note: string }> = [];
    for (const o of perf?.cast_override ?? []) {
      if (o.replaces_person) {
        const who = o.person?.full_name ?? '—';
        const note =
          t('perf.replaces', locale, { name: o.replaces_person.full_name }) + (o.reason ? ` · ${o.reason}` : '');
        out.push({ id: `ov:${o.id}`, who, note });
      }
    }
    for (const c of perf?.crew_assignment ?? []) {
      if (c.notes?.trim()) {
        out.push({ id: `cr:${c.id}`, who: c.person?.full_name ?? c.role, note: c.notes.trim() });
      }
    }
    return out;
  });

  // ── Hechos y «Falta» (ADR-139 p2 A) ────────────────────────────────────
  // La hora de la función, en el reloj de la sala (regla de zona horaria).
  /* THE PASE SAYS THE HOUR THE DAY SAYS (Neon B4): the running order tells
     its show's hour, a change kept offline included; until it does, the
     row's. Two hours side by side was the bug. */
  let orderStart = $state<string | null | undefined>(undefined);
  let orderStarts = $state<string[] | undefined>(undefined);
  let effectiveStarts = $derived(
    orderStarts !== undefined
      ? orderStarts
      : (perf?.schedule?.filter((m) => m.kind === 'start').map((m) => m.at) ?? (perf?.start_at ? [perf.start_at] : [])),
  );
  let effectiveStart = $derived(orderStart === undefined ? (effectiveStarts[0] ?? perf?.start_at ?? null) : orderStart);
  let startTime = $derived.by(() => {
    const tz = perf?.venue?.timezone ?? workspaceTz ?? viewerTz;
    if (effectiveStarts.length > 1) {
      const figs = [...new Set(effectiveStarts.map((iso) => passFigure(iso, tz)).filter((x): x is string => Boolean(x)))];
      if (figs.length > 0) return figs.join(' · ');
    }
    return passFigure(effectiveStart, tz);
  });

  // Los enlaces de la hoja de ruta: la misma lectura (y caché) que su página.
  // Solo los ve quien edita la función; para el resto la respuesta es un
  // error y «Falta» no pregunta por ellos (null: no lo sabe).
  const sharesQuery = createQuery(
    ownedStore(() => {
      const k = { ws: workspaceSlug, slug };
      return {
        queryKey: ['roadsheet-shares', k] as const,
        // Only an editor reads the links (the endpoint answers 403 to the team, review B7).
        enabled: canEdit && $editQuery.isSuccess && perf?.status === 'confirmed',
        retry: false,
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          fetchJSON<{ items: RoadsheetShare[]; team?: TeamMember[] }>(
            `/api/performances/${encodeURIComponent(k.slug)}/roadsheet/shares?ws=${encodeURIComponent(k.ws)}`,
            signal,
          ),
      };
    }),
  );

  // ── «Qué preparamos»: lo hecho a mano (ADR-221, fase 3) ─────────────────
  const handMutation = createMutation({
    mutationFn: async (v: { thing: string; estado: ManualEstado | null }) =>
      mutateJSON<{ preparation: unknown }>('PUT', `/api/performances/${encodeURIComponent(perf?.id ?? '')}/preparation`, v),
    onSuccess: (body) => {
      // The answer is the performance's whole state: into the cache now, so the
      // row closes before the refetch lands.
      queryClient.setQueryData<Bundle>(['performance', { ws: workspaceSlug, slug }], (old) =>
        old
          ? {
              ...old,
              performance: {
                ...old.performance,
                custom_fields: { ...((old.performance.custom_fields as Record<string, unknown> | null) ?? {}), preparation: (body?.preparation ?? {}) as Json },
              },
            }
          : old,
      );
      void queryClient.invalidateQueries({ queryKey: ['performance'] });
      void queryClient.invalidateQueries({ queryKey: ['planner-performances'] });
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('edit.not_saved', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });
  const closeHand = (thing: string, estado: ManualEstado | null) => $handMutation.mutate({ thing, estado });

  /* The day follows the clock (review of 28-11): a record left open on the
     eve turns into the gig mode at midnight without a reload. */
  let dayTick = $state(new Date());
  $effect(() => {
    const id = setInterval(() => (dayTick = new Date()), 60_000);
    return () => clearInterval(id);
  });
  let today = $derived(localDayISO(dayTick));
  /** A thing of the project's list that is the hotel («Reservar l'hotel»). */
  function isHotelThing(name: string): boolean {
    return /hotel|hostal|allotjament|alojamiento|hébergement|accommodation/i.test(name);
  }
  let missingInput = $derived<PerformanceMissingInput | null>(
    perf && bundle
      ? {
          status: perf.status,
          day: perf.performed_at,
          hold_notice_days: perf.hold_notice_days,
          roster: performanceRoster(bundle),
          commitments: perf.commitments,
          start_at: effectiveStart,
          hasBolo: boloReadable ? currentBoloId !== null : null,
          // An expired link opens nothing (ADR-163 § 2), the screen's shares
          // no sheet (ADR-329): neither counts.
          roadsheetLinks: $sharesQuery.isSuccess ? sheetLinksLive($sharesQuery.data.items) : null,
        }
      : null,
  );
  /** «Qué preparamos» of this performance's project (ADR-221), read on its
      own (any status); until it arrives, or if it cannot be read (a guest
      through a bolo), it is the default. */
  const preparationQuery = createQuery(ownedStore(() => projectPreparationQueryOptions(perf?.project?.id)));
  let preparation = $derived<Preparation>(readPreparation($preparationQuery.data?.project.preparation));
  let missing = $derived<PerformanceMissing[]>(missingInput ? performanceMissing(missingInput, today, preparation) : []);
  // El talón del pase: las casillas, derivadas de lo mismo que «Falta».
  let readiness = $derived<ReadinessBox[]>(missingInput ? performanceReadiness(missingInput, today, preparation) : []);

  function missingItem(m: PerformanceMissing): PassLine {
    switch (m.kind) {
      case 'hold_deadline':
        return {
          id: 'hold_deadline',
          text: t('record.missing_hold', locale),
          meta: holdDeadlineLabel(m.day, today, locale, LOCALE_TAG[locale]),
          verbs: [
            { label: t('record.verb_confirm', locale), onclick: () => changeStatus('confirmed'), disabled: $patchMutation.isPending },
            { label: t('record.verb_release', locale), onclick: () => changeStatus('cancelled'), disabled: $patchMutation.isPending },
          ],
        };
      case 'nobody_going':
        return {
          id: 'nobody_going',
          text: t('record.missing_nobody_going', locale),
          verbs: [{ label: t('record.verb_sign_up', locale), href: '#who-goes' }],
        };
      case 'no_bolo':
        return {
          id: 'no_bolo',
          text: t('record.missing_no_bolo', locale),
          verbs: showBoloSelect
            ? [{ label: t('record.verb_pick', locale), onclick: openBolo }]
            : perf?.project && lensOn('books')
              ? [{ label: t('perf.bolo_create_link', locale), href: booksHref(perf.project.id, { newBolo: true, here: booksHere }) }]
              : [],
        };
      case 'no_time':
        return {
          id: 'no_time',
          text: t('record.missing_no_time', locale),
          verbs: [{ label: t('record.verb_add', locale), href: '#running-order' }],
        };
      case 'roadsheet_unshared':
        return {
          id: 'roadsheet_unshared',
          text: t('record.missing_roadsheet', locale),
          verbs: [
            // «Compartir» opens for everyone: the links for an editor, the preview for whoever cannot manage them.
            // While this line offers it, the thumb row drops its own «Compartir»: this one carries its test id.
            { label: t('record.verb_share', locale), onclick: () => (shareOpen = true), testid: 'pass-share' },
          ],
        };
    }
  }
  let missingItems = $derived(missing.map(missingItem));

  // ── El pase (brief ficha-pase, fase 1) ─────────────────────────────────
  const BOX_LABEL: Record<ReadinessBox['id'], string> = {
    status: 'pass.box_status',
    hours: 'pass.box_hours',
    team: 'pass.box_team',
    sheet: 'pass.box_sheet',
  };
  let manualReading = $derived(
    readManual(preparation, readManualStates((perf?.custom_fields as { preparation?: unknown } | null)?.preparation)),
  );
  /** The boxes of the bar, in the project's order: the app's and the project's own. A hand
      thing closed as «aquí no hace falta» has no box (ADR-221). */
  let passBoxes = $derived.by<PassBox[]>(() => {
    // A hand thing is asked only of a confirmed performance that is not past (as the app's).
    const perfDay = perf?.performed_at.slice(0, 10) ?? today;
    const hand = perf && perf.status === 'confirmed' && perfDay >= today;
    const boxes: (PassBox & { rank: number })[] = readiness.map((b) => ({
      id: b.id,
      label: t(BOX_LABEL[b.id], locale),
      done: b.done,
      urgent: b.urgent,
      rank: thingRank(preparation, b.id),
    }));
    if (hand) {
      for (const m of manualReading.open) {
        // The project's «Reservar l'hotel» is done once a stay holds the night (review of 28-11).
        const byStay = sleepsHere && isHotelThing(m.name);
        boxes.push({ id: m.id, label: m.name, done: byStay, urgent: !byStay && isUrgentThing(m.id, perfDay, today, preparation), rank: thingRank(preparation, m.id) });
      }
      for (const m of manualReading.closed) {
        if (m.state.estado === 'hecho') boxes.push({ id: m.id, label: m.name, done: true, rank: thingRank(preparation, m.id) });
      }
    }
    if (hotelAsked && !projectHotelThing) boxes.push({ id: 'hotel', label: t('ahora.hotel', locale), done: sleepsHere, rank: Number.MAX_SAFE_INTEGER });
    // ONE AMBER (review of 28-11): only the box of the stub's first line with hurry.
    const amber = passLines.find((l) => l.urgent);
    const amberBox = amber ? lineThing(amber.id) : null;
    return boxes
      .sort((x, y) => x.rank - y.rank)
      .map(({ rank: _rank, ...b }) => ({ ...b, urgent: Boolean(b.urgent) && b.id === amberBox }));
  });

  /** «La función es en 2 días»: why a thing with hurry has it. */
  function urgentReason(): string | undefined {
    if (!perf) return undefined;
    const d = daysBetween(today, perf.performed_at.slice(0, 10));
    if (d <= 0) return t('pass.urgent_today', locale);
    return d === 1 ? t('pass.urgent_tomorrow', locale) : t('pass.urgent_days', locale, { n: d });
  }

  /** One line per open box, with its verb, then what the stub has no box for
      («sin bolo»). All that is open, none hidden; the ones with hurry first,
      in amber with their reason. */
  function boxLine(b: ReadinessBox): PassLine | null {
    switch (b.id) {
      case 'status':
        if (b.holdDay) return missingItem({ kind: 'hold_deadline', day: b.holdDay });
        return {
          id: 'status',
          text: t('pass.line_status', locale),
          verbs: [{ label: t('record.verb_confirm', locale), onclick: () => changeStatus('confirmed'), disabled: $patchMutation.isPending }],
        };
      case 'hours':
        return missingItem({ kind: 'no_time' });
      case 'team':
        return missingItem({ kind: 'nobody_going' });
      case 'sheet':
        return missingItem({ kind: 'roadsheet_unshared' });
    }
  }
  /** The project's own things still open: a box and the text that opens «Hecho» / «Aquí no hace falta». */
  let handLines = $derived.by<PassLine[]>(() =>
    perf && perf.status === 'confirmed' && perf.performed_at.slice(0, 10) >= today
      ? manualReading.open.filter((m) => !(sleepsHere && isHotelThing(m.name))).map((m) => ({
          id: m.id,
          text: m.name,
          verbs: [],
          urgent: isUrgentThing(m.id, perf!.performed_at.slice(0, 10), today, preparation),
          hand: {
            onDone: () => closeHand(m.id, 'hecho'),
            onNa: () => closeHand(m.id, 'no_aplica'),
            busy: $handMutation.isPending,
          },
        }))
      : [],
  );
  /** «Hoy», «ayer», «hace 3 días»: when a thing was closed, in the reader's days. */
  function closedWhen(iso: string | null): string | undefined {
    if (!iso) return undefined;
    const at = new Date(iso);
    if (Number.isNaN(at.getTime())) return undefined;
    const day = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
    const d = daysBetween(day, today);
    if (d <= 0) return t('pass.when_today', locale);
    if (d === 1) return t('pass.when_yesterday', locale);
    return t('pass.when_ago', locale, { n: d });
  }
  let passClosed = $derived<PassClosed[]>(
    canEdit
      ? manualReading.closed.map((m) => ({
          id: m.id,
          text: m.name,
          meta: [
            m.state.estado === 'no_aplica' ? t('pass.hand_na_short', locale) : undefined,
            closerFirstName(m.state.nombre),
            m.state.estado === 'no_aplica' ? undefined : closedWhen(m.state.cuando),
          ]
            .filter(Boolean)
            .join(', '),
          onReopen: () => closeHand(m.id, null),
          busy: $handMutation.isPending,
        }))
      : [],
  );
  /** The list's thing a line belongs to («sin bolo» is none: it ranks last). */
  const LINE_THING: Record<string, string> = { hold_deadline: 'status', no_time: 'hours', nobody_going: 'team', roadsheet_unshared: 'sheet' };
  const lineThing = (id: string) => LINE_THING[id] ?? id;
  let urgentIds = $derived(new Set(readiness.filter((b) => b.urgent && b.id !== 'status').map((b) => b.id as string)));
  let passLines = $derived.by<PassLine[]>(() =>
    canEdit
      ? [
          ...readiness.filter((b) => !b.done).flatMap((b) => boxLine(b) ?? []),
          ...missing.filter((m) => m.kind === 'no_bolo').map(missingItem),
        ]
          // Hurry: a hold's deadline, or a thing inside the days its project gave it.
          .map((l) => (l.id === 'hold_deadline' ? { ...l, urgent: true } : l))
          .map((l) => (urgentIds.has(lineThing(l.id)) ? { ...l, urgent: true, reason: urgentReason() } : l))
          // The project's order (the app's by `thingRank`, the project's own by theirs);
          // «sin bolo» is not on the list: it goes last.
          .concat(handLines.map((l) => (l.urgent ? { ...l, reason: urgentReason() } : l)))
          .sort((a, b) => thingRank(preparation, lineThing(a.id)) - thingRank(preparation, lineThing(b.id)))
          .sort((a, b) => Number(Boolean(b.urgent)) - Number(Boolean(a.urgent)))
          .concat(
            hotelAsked && !projectHotelThing && !sleepsHere
              ? [{ id: 'no_hotel', text: t('pass.line_hotel', locale), verbs: [{ label: t('ficha.stay_suggest_act', locale), onclick: writeHotel }] }]
              : [],
          )
          // ONE AMBER per screen: the first thing with hurry keeps it, the rest are open and neutral.
          .map((l, i, all) => (l.urgent && all.findIndex((x) => x.urgent) !== i ? { ...l, urgent: false, reason: undefined } : l))
      : [],
  );

  let passWhen = $derived(perf ? passWhenWord(today, perf.performed_at, locale) : '');
  let passPlace = $derived(
    [perf?.venue?.name ?? perf?.venue_name, placeLine].filter(Boolean).join(' · '),
  );
  /* H8 (ADR-270): THE PASS IN TWO MODES. Until the eve, preparing: the stub
     says what is missing. On the day, the gig: what is done folds and the
     acts are the ones you need there, big: the load-in dock, the hotel,
     the venue's call and the team. */
  let gigMode = $derived(Boolean(perf && perf.status !== 'cancelled' && perf.performed_at.slice(0, 10) === today));
  /* ADR-344 + ADR-345 + ADR-348: el diseño unificado de la ficha en hoja
     (`inPeek`) se activa siempre —cabecera fija entera, «+ Añadir» al pie, las
     cuatro puertas fijadas abajo en el móvil, el equipo en el Info del chat y
     las pestañas «Equipo» / «Con <Sala>». Lo vivo del día (`live`: parada de
     ahora en grande, raíl que se llena y cuenta atrás «en N min» en la
     siguiente) sigue activo solo cuando la función es hoy (`gigMode`). */
  let live = $derived(gigMode && inPeek);
  /** En móvil y tableta estrecha: una columna, las cuatro puertas abajo y el equipo en el chat. */
  const wide = new MediaQuery(WIDE_QUERY, true);
  let phoneSheet = $derived(inPeek && !wide.current);
  let teamInChat = $derived.by(() => phoneSheet && Boolean(boardView?.bolo));
  /** ADR-345 § 2 + ADR-348: el chat lleva pestaña para la conversación con la sala cuando existe. */
  let venueChat = $derived(inPeek && withWhom ? { name: withWhom.name, slug: withWhom.slug } : null);
  /* The sheet's acts are the card's when it is Hoy's card (ADR-319): its
     chat button opens the card's sheet, which reads the team (on the
     phone) and the venue's conversation from here. */
  $effect(() => {
    if (!inPeek || !boardView?.bolo || !perf) return;
    const shared = { id: perf.id, info: teamInChat ? teamWho : undefined, venue: venueChat };
    pieceInfo.current = shared;
    return () => {
      if (pieceInfo.current === shared) pieceInfo.current = null;
    };
  });
  let passActs = $derived.by<PassAct[]>(() => {
    if (!perf) return [];
    const out: PassAct[] = [];
    const call = venueCall(perf.venue?.contacts);
    const v = perf.venue;
    const mapParts = v?.address ? [v.address, v.city ?? perf.city] : [v?.name ?? perf.venue_name, v?.city ?? perf.city];
    // «Hablar» is «Equipo» now (S9): the board of the bolo's people, next to
    // «Llamar» to the venue. Only with a bolo behind it (no bolo, no board).
    const team: PassAct | null = boardView?.bolo
      ? {
          id: 'talk',
          label: t('pass.talk', locale),
          lead: !gigMode,
          count: boardNew,
          ariaLabel: boardNew > 0 ? t('pass.talk_new', locale, { n: boardNew }) : undefined,
          onclick: () => (talkOpen = true),
          testid: 'pass-talk',
        }
      : null;
    const callAct: PassAct | null = call?.phone
      ? {
          id: 'call',
          label: gigMode ? t('ahora.call_aria', locale, { name: call.name.split(' ')[0] }) : t('ahora.call', locale),
          href: telHref(call.phone),
          ariaLabel: t('ahora.call_aria', locale, { name: call.name }),
        }
      : null;
    if (gigMode) {
      if (mapsHref(mapParts) !== null)
        out.push({ id: 'load', label: t(logistics.load_access ? 'pass.act_load' : 'stay.venue_map', locale), map: mapParts, ariaLabel: logistics.load_access ?? undefined, testid: 'pass-load' });
      const night = stayOn(dayStays, dayIso).tonight;
      if (night) out.push({ id: 'hotel', label: t('stay.map', locale), map: stayMapParts(night), testid: 'pass-hotel' });
      if (callAct) out.push(callAct);
      out.push(team ?? { id: 'team', label: t('pass.talk', locale), href: '#who-goes' });
      return out;
    }
    if (team) out.push(team);
    if (callAct) out.push(callAct);
    if (mapsHref(mapParts) !== null) out.push({ id: 'map', label: t('ahora.map', locale), map: mapParts });
    // «Compartir» (ADR-222, ADR-230): sharing lives in the pass. The dialog
    // opens for everyone; whoever cannot edit the performance cannot manage
    // links (the endpoint would answer 403), so it shows them only the preview.
    // While «Hoja de ruta sin compartir» offers it right above, once (neon M7).
    if (!missing.some((m) => m.kind === 'roadsheet_unshared')) {
      // Whoever cannot edit only previews the sheet (M6): the button says so.
      out.push({ id: 'sheet', label: t(canEdit ? 'pass.share' : 'pass.see_sheet', locale), onclick: () => (shareOpen = true), testid: 'pass-share' });
    }
    return out;
  });

  /* THE FICHA (ADR-307): the sheet's title is the card's (rule 19: whose
     it is; without a project, the room, else the city). Where: the thumb's
     acts that take you somewhere (the dock, the hotel, the call); «Equipo»
     is in «quién» and «Compartir» in the detail. */
  /* THE PHRASE (ADR-310): «Función en Théâtre Garonne», the same as the card;
     the project goes in the monogram, never in the headline. */
  let fichaPhrase = $derived(perf ? showPhrase(perf, (k) => t(k, locale)) : null);
  let fichaTitle = $derived(fichaPhrase ? phraseText(fichaPhrase) : title);
  let fichaDay = $derived(perf ? formatDay(perf.performed_at.slice(0, 10), { locale: LOCALE_TAG[locale] }) : '');
  /* THE CARD IN THE SHEET (ADR-319): opened from Hoy's card (its day's one
     thing), the line above, the stop marked and the three acts are the card's. */
  let card = $derived(perf ? pieceFor({ thing: perf.id }) : null);
  /* ONE MONOGRAM (ADR-319): the project's stored initials, as Hoy's card draws
     them; the page's answer does not carry them, the nav's projects do. */
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  let projectInitials = $derived(($projectsQuery.data?.items ?? []).find((p) => p.id === perf?.project?.id)?.initials ?? null);
  let fichaEye = $derived.by(() => {
    if (card) return card.eye;
    if (!perf || !passWhen) return '';
    const when = passWhen[0]!.toLocaleUpperCase() + passWhen.slice(1);
    return dayIso !== today ? `${when} · ${fichaDay}` : when;
  });
  /* «Dónde» as rows (ADR-319): label · value · verb, the verb a word beside
     its datum («Mapa», «Llamar»), never another box with the same act. */
  let venueCallRow = $derived(perf ? venueCall(perf.venue?.contacts) : null);
  let venueMapParts = $derived.by(() => {
    if (!perf) return [];
    const v = perf.venue;
    return v?.address ? [v.address, v.city ?? perf.city] : [v?.name ?? perf.venue_name, v?.city ?? perf.city];
  });
  let nightStay = $derived.by(() => (perf ? stayOn(dayStays, dayIso).tonight : null));
  /** What is missing, in the one voice of the list (`MissingBand`): a thing
      of the project's own keeps its two verbs as words. */
  /* In the sheet (ADR-319), «Falta» does not ask what a section in view
     already offers: «Quién va» its «+ Voy», the day its stops and hours
     (both there whenever the lines are, for an editor). */
  const FICHA_SAID = new Set(['nobody_going', 'no_time']);
  let fichaMissing = $derived<MissingItem[]>(
    passLines.filter((l) => !FICHA_SAID.has(l.id)).map((l) =>
      l.hand
        ? {
            id: l.id,
            text: l.text,
            meta: l.meta,
            verbs: [
              { label: t('pass.hand_done', locale).toLocaleLowerCase(), onclick: l.hand.onDone, disabled: l.hand.busy, ariaLabel: t('pass.hand_done_aria', locale, { name: l.text }) },
              { label: t('pass.hand_na', locale).toLocaleLowerCase(), onclick: l.hand.onNa, disabled: l.hand.busy },
            ],
          }
        : { id: l.id, text: l.text, meta: l.meta, verbs: l.verbs },
    ),
  );
  /* «Guardado» in the head after the day or the place changed (a toast
     would sit under the sheet). */
  const headSaved = savedMark();
  $effect(() => {
    if (saved && inPeek) headSaved.mark();
  });

  /* S9 (ADR-270): THE BOLO IN ONE LINE, under the pass. «2 funciones ·
     cobrado en parte · 5.512 € · con Teatro de las Esquinas ›»: a tap to its
     money (Cuentas), another to the conversation. The money only for whoever
     reads it (`read:money`, the bolo link); the venue for everyone. */
  // The project's bolos come from the money feed (`MoneyBolo`): fee and collected ride along.
  let boloMoney = $derived(currentBolo as unknown as MoneyBolo | null);
  let boloHead = $derived.by(() => {
    if (!perf?.project || !currentBolo || !boloReadable) return null;
    const m = boloMoney;
    return {
      href: lensOn('books') ? booksHref(perf.project.id, { boloId: currentBolo.id }) : null,
      text: boloLineText({ ...currentBolo, fee_amount: m?.fee_amount ?? null, fee_currency: m?.fee_currency ?? null, collected: m ? m.collected : null, status: m?.status ?? currentBolo.status }, locale),
    };
  });

  // ── El día, parada a parada (ADR-213) ──────────────────────────────────
  let dayTz = $derived(perf?.venue?.timezone ?? workspaceTz ?? viewerTz);
  let dayIso = $derived(perf?.performed_at.slice(0, 10) ?? '');

  /* THE SHOW'S STOPS (ADR-293): picked in «Comer» without a leg. */
  const perfStopsQuery = createQuery(ownedStore(() => dayStopsQuery(perf ? [perf.workspace_id] : [], { performanceId: perf?.id ?? null })));
  let perfStops = $derived($perfStopsQuery.data?.items ?? []);

  /* THE POCKET (G5, ADR-292): the day's page opens without a network from
     what the phone kept, and says so calmly; the pages of today and tomorrow
     say they are kept («Guardado para sin red»). Never kept and no network:
     it says that, instead of waiting forever. */
  let online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);
  $effect(() => {
    const on = () => (online = true);
    const off = () => (online = false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  });
  let offlineUnsaved = $derived(!online && !perf && $query.fetchStatus === 'paused');
  let pocketLine = $derived.by(() => {
    if (!perf) return '';
    if (!online && $query.dataUpdatedAt) {
      const iso = new Date($query.dataUpdatedAt).toISOString();
      const time = hourMark(dualTime(iso, null, viewerTz).primary);
      const d = dayKeyInTz(iso, viewerTz);
      return d === today ? t('pocket.offline', locale, { time }) : t('pocket.offline_day', locale, { day: formatDay(d, { locale }), time });
    }
    // Any page opened is kept (Neon M3), not only today's and tomorrow's; in
    // the sheet, said only without a network (ADR-319: with one it is noise).
    return online && !inPeek && deviceCacheActive() ? t('pocket.saved', locale) : '';
  });

  // ADR-242 + ADR-243: trips serving this performance (bound to its bolo,
  // bound to its line without a bolo, or suggested by day + eve when none are
  // bound). Resolved in Postgres so every reader with read:performance sees
  // bound trips without needing read:money. Same-day departures/arrivals feed
  // `pass-stops`; other days render in a short line above the stops.
  const tripsQuery = createQuery(
    ownedStore(() => ({ ...performanceTripsQuery<{ items: RoadsheetTrip[] }>(perf?.id ?? ''), enabled: Boolean(perf?.id) })),
  );
  let perfTrips = $derived<RoadsheetTrip[]>($tripsQuery.data?.items ?? []);
  /* EACH TRIP OF THE DAY IS A GROUP (P3): «Furgo · Bernat» with its legs,
     «Tren · Anouk, Pau, Júlia, Laia» with its own, in the order they leave.
     They were two stops each woven into the running order, with neither the
     trip nor who goes in it. */
  let dayTrips = $derived(
    perfTrips
      .map((d) => ({ trip: d, stops: tripStops(d.id, d.stages, (iso) => dayOf(iso, dayTz) === dayIso) }))
      .filter((x) => x.stops.length > 0)
      .sort((a, b) => Date.parse(a.stops[0].at) - Date.parse(b.stops[0].at))
      .map((x) => x.trip),
  );
  let asideTrips = $derived.by(() => {
    if (!dayIso) return [];
    const other = otherDayTrips(perfTrips, dayIso, dayOf, dayTz);
    // ADR-245: a suggested trip of the same day also gets a line, so it can be
    // bound to the bolo with one tap (its stops stay on the day).
    const listed = new Set(other.map((o) => o.trip.id));
    const sameDaySuggested = perfTrips
      .filter((tr) => tr.link_source === 'suggested' && !listed.has(tr.id))
      .map((trip) => ({ trip, day: dayIso }));
    return [...other, ...sameDaySuggested].sort((a, b) => Date.parse(a.trip.starts_at) - Date.parse(b.trip.starts_at));
  });

  // ── Atar y crear viajes desde el pase (ADR-245) ─────────────────────────
  // Solo quien lee el bolo (read:money) y edita la función: atar exige ver el
  // bolo (la guarda de la base lo pide) y crear un viaje, editar.
  let canBindTrips = $derived(canEdit && boloReadable && currentBoloId !== null);
  let hasBoloOutbound = $derived(perfTrips.some((tr) => tr.link_source === 'bolo' && tr.travel_direction === 'outbound'));
  let hasBoloReturn = $derived(perfTrips.some((tr) => tr.link_source === 'bolo' && tr.travel_direction === 'return'));

  // The date feeds include ['performance-trips'] (ADR-243).
  const tripsChanged = () => invalidateDateFeeds(queryClient);

  const bindTripMutation = createMutation({
    mutationFn: (dateId: string) =>
      mutateJSON('PATCH', `/api/dates/${encodeURIComponent(dateId)}`, { bolo_id: currentBoloId }),
    onSuccess: () => {
      tripsChanged();
      addToast({ tone: 'success', message: t('edit.saved', locale) });
    },
    onError: (err) =>
      addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
  });

  const addTripMutation = createMutation({
    mutationFn: (direction: 'outbound' | 'return') => {
      const city = perf?.venue?.city ?? perf?.city ?? null;
      // La ida, la víspera; la vuelta, el día siguiente: días enteros, que la
      // persona ajusta en el pase del viaje con sus tramos.
      const day = addDaysIso(dayIso, direction === 'outbound' ? -1 : 1);
      return mutateJSON<{ date: { id: string } }>('POST', '/api/dates', {
        project_id: perf!.project!.id,
        kind: 'travel_day',
        starts_at: `${day}T00:00:00.000Z`,
        all_day: true,
        status: 'tentative',
        travel_direction: direction,
        bolo_id: currentBoloId,
        ...(perf?.line?.id ? { line_id: perf.line.id } : {}),
        ...(direction === 'outbound' ? { destination_city: city } : { origin_city: city }),
      });
    },
    onSuccess: (res) => {
      tripsChanged();
      addToast({ tone: 'success', message: t('trip.added', locale) });
      if (res?.date?.id) openPeek({ kind: 'date', id: res.date.id });
    },
    onError: (err) =>
      addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
  });

  function tripLineLabel(trip: RoadsheetTrip, tripDayIso: string): string {
    const dir =
      trip.travel_direction === 'outbound' || trip.travel_direction === 'return' || trip.travel_direction === 'leg'
        ? t(`create.direction_${trip.travel_direction}`, locale)
        : t('planner.kind_travel_day', locale);
    const when = dayParts(tripDayIso, LOCALE_TAG[locale]).short;
    const route = [trip.origin_city, trip.destination_city].filter(Boolean).join(' → ') || trip.title || '';
    const people = (trip.going ?? []).map((n) => n.trim().split(/\s+/)[0]).filter(Boolean);
    const who =
      people.length > 2
        ? `${people.slice(0, 2).join(', ')} +${people.length - 2}`
        : people.join(', ');
    const extraTitle =
      !who && trip.title?.trim() && !route.toLowerCase().includes(trip.title.trim().toLowerCase())
        ? trip.title.trim()
        : '';
    return [dir, when, route, who || extraTitle].filter(Boolean).join(' · ');
  }

  let logistics = $derived(logisticsLines(perf?.logistics));
  /* THE HOTEL AS DATA (H2, ADR-270): the project's stays that touch the
     day, the same cache as Hoy's piece and the trip. The night is a stop
     when there is one, or when whoever edits can write it there. */
  const staysQuery = createQuery(
    ownedStore(() => ({ ...staysOfDayQuery(perf?.project?.id ?? '', dayIso), enabled: Boolean(perf?.project?.id && dayIso) })),
  );
  let dayStays = $derived($staysQuery.data?.items ?? []);
  /* THE HOTEL IN «FALTA» (H8): asked of a confirmed performance still ahead
     when a trip of it leaves or comes back on another day (someone sleeps
     away); done once a stay touches the day. */
  /** A stay holds the night of the performance (not the one left that morning: review of 28-11). */
  let sleepsHere = $derived(stayOn(dayStays, dayIso).tonight !== null);
  let hotelAsked = $derived(
    Boolean(perf && canEdit && perf.status === 'confirmed' && perf.performed_at.slice(0, 10) >= today && $staysQuery.isSuccess) &&
      (sleepsHere || (dayIso !== '' && otherDayTrips(perfTrips, dayIso, dayOf, dayTz).length > 0)),
  );
  /** The project's own list already asks for the hotel («Reservar l'hotel»): the stub does not ask twice. */
  let projectHotelThing = $derived([...manualReading.open, ...manualReading.closed].some((m) => isHotelThing(m.name)));
  /* THE NIGHT ON DEMAND (Marco, 01-12): the night is a stop of the line only
     when a stay touches the day or someone asked to write one; Zerø Tour does not
     assume you sleep away. The draft belongs to one performance: moving to
     the next one folds it. */
  let stayDraftFor = $state<string | null>(null);
  let stayDraftOpen = $derived(Boolean(perf?.id) && stayDraftFor === perf?.id);
  function openStayDraft() {
    stayDraftFor = perf?.id ?? null;
  }
  /** A trip of this performance leaves or returns another day and no stay is written: the blue proposal asks once. */
  let staySuggest = $derived(Boolean(perf?.project) && hotelAsked && !sleepsHere && dayStays.length === 0 && !stayDraftOpen);
  /** Neither a stay nor a reason to ask: «+ Alojamiento» stays one quiet tap away. */
  let stayAddQuiet = $derived(Boolean(canEdit && perf?.project && $staysQuery.isSuccess) && dayStays.length === 0 && !hotelAsked && !stayDraftOpen);
  function writeHotel() {
    // No night stop yet: open it, and its form opens itself (`autoOpen`).
    if (dayStays.length === 0) {
      openStayDraft();
      return;
    }
    const target =
      document.querySelector<HTMLButtonElement>('[data-testid="stay-add"]') ??
      document.querySelector<HTMLButtonElement>('[data-testid="stay-row"] button');
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target?.click();
  }

  /** In the ficha the blue proposal already asks for the stay: «Por preparar» does not ask twice (ADR-319). */
  let prepLines = $derived(staySuggest ? passLines.filter((l) => l.id !== 'no_hotel') : passLines);

  let dayExtras = $derived<ExtraStop[]>([
    // The show without an hour: a stop with a dash (the running order drops
    // it once a row is the show).
    { key: 'show', kind: 'show', at: null },
    ...((dayStays.length > 0 || stayDraftOpen) && perf?.project ? [{ key: 'night', kind: 'night' as const, at: null }] : []),
  ]);

  // What hangs on the stops: the address and the load access on the arrival,
  // the contact on the load-in (`hangPlaces`).
  let dayAddress = $derived(
    [perf?.venue?.address, logistics.load_access, logistics.parking].filter(Boolean).join(' · ') || null,
  );
  let dayMap = $derived(
    perf?.venue?.address ? [perf.venue.address, perf.venue.city ?? perf.city] : null,
  );
  let dayCall = $derived(venueCall(perf?.venue?.contacts));
  let dayContact = $derived(
    dayCall ? [dayCall.name, dayCall.role].filter(Boolean).join(', ') : null,
  );

  // ── Hablar (ADR-214): el tablón del bolo, en una hoja ──────────────────
  // The same key and request as the board itself (and as Hoy's «Tablón · N
  // nuevos»), so the count and the sheet share one answer.
  const boardQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['bolo-board', perf?.id ?? ''] as const,
      enabled: Boolean(perf?.id),
      staleTime: 0,
      refetchInterval: THREAD_REFRESH_MS,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<BoardView>(`/api/boards/${perf!.id}`, signal),
    })),
  );
  let boardView = $derived($boardQuery.data ?? null);
  let boardNew = $derived(boardUnread(boardView));
  let talkOpen = $state(false);
  let talkHighlight = $state<string | null>(null);
  /** The venue's row opens the chat on its tab (ADR-345 § 2). */
  let talkTab = $state<'team' | 'venue'>('team');
  $effect(() => {
    if (talkOpen) return;
    talkHighlight = null;
    talkTab = 'team';
  });
  /** «Compartir» (ADR-222): the road sheet's links, as a dialog over the pass. */
  let shareOpen = $state(false);
  let editStartNonce = $state(0);
  let Eat = $state<typeof import('$lib/components/EatSheet.svelte').default | null>(null);
  let eatOpen = $state(false);
  let eatChoice = $state<{ kind: 'lunch' | 'dinner'; at?: string | null } | null>(null);
  async function openEat(kind?: 'lunch' | 'dinner', at?: string) {
    eatChoice = kind ? { kind, at: at ?? null } : null;
    if (!Eat) Eat = (await import('$lib/components/EatSheet.svelte')).default;
    eatOpen = true;
  }
  let eatTargets = $derived.by<EatTarget[]>(() => {
    if (!perf) return [];
    const out: EatTarget[] = [];
    if (nightStay) {
      out.push({
        near: 'hotel',
        where: stayMapParts(nightStay),
        city: nightStay.city ?? perf.venue?.city ?? perf.city,
      });
    }
    if (venueMapParts.length > 0) {
      out.push({
        near: 'venue',
        where: venueMapParts,
        venueId: perf.venue?.id ?? perf.venue_id,
        city: perf.venue?.city ?? perf.city,
      });
    }
    return out;
  });
  /* THE FOOT OF THE OPEN FICHA (Marco, 01-12): Hoy's card grammar, word for
     word (`DeskDay` act()): a constant verb over today's datum («Cómo llegar
     · Théâtre Garonne», «Dónde comer · Cerca del teatro», «Llamar · Julien ·
     Régie»), the same icon per act, at most two, in Hoy's order. */
  type FootKey = 'map' | 'call' | 'eat' | 'stay';
  let footCall = $derived(venueCallRow?.phone ? venueCallRow : null);
  let footKeys = $derived.by<FootKey[]>(() => {
    if (!perf) return [];
    const has: Record<FootKey, boolean> = {
      map: mapsHref(venueMapParts) !== null,
      call: footCall !== null,
      eat: eatTargets.length > 0,
      stay: nightStay !== null,
    };
    const order: FootKey[] = gigMode ? ['map', 'call', 'eat', 'stay'] : ['map', 'eat', 'stay', 'call'];
    return order.filter((k) => has[k]).slice(0, 2);
  });
  let footMapSub = $derived(perf?.venue?.name ?? perf?.venue_name ?? null);
  let footEatSub = $derived.by(() => {
    const near = eatTargets[0]?.near;
    if (near === 'hotel') return t('eat.near_hotel', locale);
    if (near === 'venue') return t('eat.near_venue', locale);
    return null;
  });
  let fichaMaterials = $derived.by<FichaMaterial[]>(() => {
    if (!perf) return [];
    const own: FichaMaterial[] = perf.asset_version.map((a) => ({ ...a, scope: 'performance' }));
    const inherited: FichaMaterial[] = (bundle?.line_materials ?? []).filter((m) => !own.some((o) => o.id === m.id));
    return [...own, ...inherited];
  });

  // ── Dossier Sereno (5++, Marco + Opus 01-12) ────────────────────────────
  // Shared cache keys with FichaExpenses & FichaPapers: zero duplicate network calls.
  const perfExpensesQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['expenses', 'performance', perf?.id ?? ''] as const,
      enabled: Boolean(perf?.id),
      staleTime: 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: ExpenseItem[] }>(
          `/api/expenses?performance_ids=${encodeURIComponent(perf!.id)}&limit=100`,
          signal,
        ),
    })),
  );
  let perfExpenses = $derived<readonly ExpenseItem[]>($perfExpensesQuery.data?.items ?? []);
  let perfExpenseTotals = $derived.by(() => {
    const sums = new Map<string, number>();
    for (const e of perfExpenses) sums.set(e.currency, (sums.get(e.currency) ?? 0) + Number(e.amount));
    return [...sums.entries()].map(([cur, n]) => fmtCurrency(n, cur, locale));
  });

  interface PerfRiderSummary {
    latest: RiderVersion | null;
    diff: RiderDiff;
    can_edit: boolean;
  }
  const perfRiderQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['performance-rider', perf?.id ?? ''] as const,
      enabled: Boolean(perf?.id),
      retry: false,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<PerfRiderSummary>(`/api/performances/${encodeURIComponent(perf!.id)}/rider`, signal),
    })),
  );
  let perfRider = $derived($perfRiderQuery.data ?? null);

  let activeDossier = $state<DossierSectionKey | null>(null);
  let papersAutoAdd = $state(false);
  let whoPickerOpen = $state(false);
  let directExpenseOpen = $state(false);
  let expenseAnchors = $derived<ExpenseAnchor[]>(
    perf ? [{ value: `performance:${perf.id}`, label: fichaTitle, workspaceId: perf.workspace_id }] : [],
  );

  // Reset right-column drill-in when jumping to another performance.
  $effect(() => {
    void perf?.id;
    activeDossier = null;
    papersAutoAdd = false;
    whoPickerOpen = false;
  });
  $effect(() => {
    if (activeDossier !== 'papers') papersAutoAdd = false;
  });
  /** A door of the dock (ADR-344 § 8): its detail, brought up under the fixed head. */
  async function openDoor(key: DossierSectionKey) {
    activeDossier = key;
    await tick();
    const drill = document.querySelector<HTMLElement>(`[data-testid="ficha-drill-${key}"]`);
    if (drill) revealUnderHead(drill, true);
  }

  // Anti-cascade attention line (Opus + Marco 01-12): closed list of real
  // actionable blockers captured when the Ficha opens; resolving one only
  // makes the count go down — never pops a surprise next warning.
  interface AttnItem {
    id: string;
    text: string;
    verb: string;
    onclick?: () => void;
    href?: string;
  }
  let rawAttnItems = $derived.by<AttnItem[]>(() => {
    if (!perf || gigMode) return [];
    const out: AttnItem[] = [];
    const rsLine = prepLines.find((l) => l.id === 'roadsheet_unshared');
    if (rsLine) {
      out.push({
        id: 'roadsheet_unshared',
        text: rsLine.text,
        verb: t('pass.share', locale),
        onclick: () => (shareOpen = true),
      });
    }
    if (perfRider?.diff?.status === 'outdated' && perfRider.diff.sentVersion != null && perfRider.diff.latestVersion != null) {
      out.push({
        id: 'rider_outdated',
        text: t('ficha.rider_outdated_short', locale, {
          sent: perfRider.diff.sentVersion,
          latest: perfRider.diff.latestVersion,
        }),
        verb: t('ficha.papers', locale),
        onclick: () => (activeDossier = 'papers'),
      });
    }
    const holdLine = prepLines.find((l) => l.id === 'hold_deadline');
    if (holdLine) {
      out.push({
        id: 'hold_deadline',
        text: holdLine.text,
        verb: holdLine.verbs[0]?.label ?? t('pass.done', locale),
        onclick: holdLine.verbs[0]?.onclick,
        href: holdLine.verbs[0]?.href,
      });
    }
    return out;
  });
  let attnPerfId = $state<string | null>(null);
  let attnSeenIds = $state<Set<string>>(new Set());
  let attnLocked = $state(false);
  $effect(() => {
    const pid = perf?.id ?? null;
    if (pid !== attnPerfId) {
      attnPerfId = pid;
      attnSeenIds = new Set();
      attnLocked = false;
    }
    if (!pid) return;
    if (!attnLocked) {
      const next = new Set(attnSeenIds);
      for (const item of rawAttnItems) next.add(item.id);
      if (next.size !== attnSeenIds.size) attnSeenIds = next;
      // Lock once shares & rider queries have had their initial read.
      const sharesSettled = !canEdit || perf?.status !== 'confirmed' || !$sharesQuery.isPending;
      const riderSettled = !$perfRiderQuery.isPending;
      if (sharesSettled && riderSettled) attnLocked = true;
    }
  });
  let visibleAttnItems = $derived(
    attnLocked ? rawAttnItems.filter((item) => attnSeenIds.has(item.id)) : rawAttnItems,
  );
  /** Whether the warm paper below the dark card has anything to draw (on a
      phone sheet with the team in the chat, no alerts and no open door, the
      sheet stays focus-only without a blank white strip above the dock). */
  let hasDossierPaper = $derived(Boolean(activeDossier || visibleAttnItems.length > 0 || !teamInChat || !phoneSheet));

  // Split other-day trips into chronological outbound (before show) vs return (after show).
  let outboundAsideTrips = $derived(
    asideTrips.filter((item) => item.trip.travel_direction === 'outbound' || item.day < dayIso),
  );
  let returnAsideTrips = $derived(
    asideTrips.filter((item) => !(item.trip.travel_direction === 'outbound' || item.day < dayIso)),
  );

  let activeShareCount = $derived(sheetLinksLive($sharesQuery.data?.items ?? []));

  let dossierCells = $derived.by<DossierCell[]>(() => {
    if (!perf) return [];
    const rsUnshared = missing.some((m) => m.kind === 'roadsheet_unshared');
    const rsSub =
      activeShareCount === 1
        ? t('ficha.roadsheet_shared_one', locale)
        : activeShareCount > 1
          ? t('ficha.roadsheet_shared_count', locale, { n: activeShareCount })
          : perf.shared_note?.trim()
            ? perf.shared_note.trim()
            : t('ficha.roadsheet_summary_empty', locale);

    const venueBits = [
      logistics.load_access,
      perf.venue?.address,
      venueCallRow?.name,
    ].filter((x): x is string => Boolean(x?.trim()));
    const venueHas = venueBits.length > 0 || Boolean(perf.venue?.capacity);
    // In the open air the cell says so first: the sun lives in its detail.
    const outdoorWord = perf.project && isOutdoor(perf, perf.project) ? t('sun.outdoor', locale) : null;
    const venueSub = venueHas
      ? [outdoorWord, ...venueBits].filter(Boolean).slice(0, 2).join(' · ')
      : (outdoorWord ?? t('ficha.venue_summary_empty', locale));

    const riderDiff = perfRider?.diff;
    const riderBit =
      riderDiff?.status === 'current' && riderDiff.sentVersion != null
        ? `${t('rider.title', locale)} v${riderDiff.sentVersion}`
        : riderDiff?.status === 'outdated' && riderDiff.sentVersion != null
          ? `${t('rider.title', locale)} v${riderDiff.sentVersion}`
          : null;
    const papersBits = [
      riderBit,
      fichaMaterials.length > 0 ? `${fichaMaterials.length} ${t('books.documents', locale).toLocaleLowerCase()}` : null,
    ].filter(Boolean);
    const papersHas = papersBits.length > 0;
    const papersSub = papersHas ? papersBits.join(' · ') : t('ficha.papers_summary_empty', locale);

    const boloShort = boloHead?.text ?? (currentBolo && perf.project ? boloOf(currentBolo, locale, tradeFor(workspaceSlug)) : null);
    const expShort = perfExpenseTotals.length > 0 ? perfExpenseTotals.join(' + ') : null;
    const moneySub = [boloShort, expShort].filter(Boolean).join(' · ') || t('ficha.money_summary_empty', locale);

    return [
      {
        key: 'roadsheet',
        title: t('roadsheet.title', locale),
        door: t('ficha.door_roadsheet', locale),
        subtitle: rsSub,
        quiet: rsUnshared && activeShareCount === 0 && !perf.shared_note?.trim(),
        pill: null,
      },
      {
        key: 'venue',
        title: t('ficha.venue_title', locale),
        subtitle: venueSub,
        quiet: !venueHas,
        pill: venueCallRow?.phone
          ? {
              label: t('stay.call', locale),
              ariaLabel: venueCallRow.name ? t('ahora.call_aria', locale, { name: venueCallRow.name }) : t('stay.call', locale),
              href: telHref(venueCallRow.phone),
              accent: true,
              testid: 'ficha-venue-call-direct',
            }
          : null,
      },
      {
        key: 'papers',
        title: t('ficha.papers', locale),
        subtitle: papersSub,
        quiet: !papersHas,
        pill: canEdit
          ? {
              label: t('ficha.upload_short', locale),
              ariaLabel: t('ficha.add_material', locale).replace(/^\+\s*/, ''),
              onclick: () => {
                papersAutoAdd = true;
                activeDossier = 'papers';
              },
              testid: 'ficha-papers-upload-direct',
            }
          : null,
      },
      {
        key: 'money',
        title: t('ficha.money', locale),
        subtitle: moneySub,
        quiet: !boloShort && !expShort,
        pill: {
          label: t('books.add_expense_short', locale),
          ariaLabel: t('books.add_expense', locale),
          onclick: () => (directExpenseOpen = true),
          testid: 'ficha-money-add-direct',
        },
      },
    ];
  });

  let dossierDetailTitle = $derived.by(() => {
    if (activeDossier === 'roadsheet') return t('roadsheet.title', locale);
    if (activeDossier === 'venue') return perf?.venue?.name ?? perf?.venue_name ?? t('ficha.venue_title', locale);
    if (activeDossier === 'papers') return t('ficha.papers', locale);
    if (activeDossier === 'money') return t('ficha.money', locale);
    return '';
  });
  let peekFocusSlot = $derived(
    peekSheet.focus && peekSheet.focus.key === `performance/${workspaceSlug}/${slug}` ? peekSheet.focus.row : null,
  );
  let showDateText = $derived(perf ? formatDay(perf.performed_at.slice(0, 10), { locale: LOCALE_TAG[locale] }) : '');
  async function saveSharedNoteValue(next: string | null) {
    if (!perf) return;
    await $patchMutation.mutateAsync({ shared_note: next });
  }
  /** The role being previewed inside «Compartir». */
  let shareRole = $state<RoadsheetRole>('full');
  /** The preview in place of the links. */
  let shareView = $state(false);
  /** Whoever cannot edit has no links to manage: the preview is all there is. */
  let sharePreviewing = $derived(!canEdit || shareView);
  /** The word for a road sheet role; the raw value with spaces if unknown. */
  function shareRoleWord(r: string): string {
    const key = `roadsheet.role_${r}`;
    const word = t(key, locale);
    return word === key ? r.replace(/_/g, ' ') : word;
  }
  // `?share=1` (the old road sheet page's redirect, a link to «Compartir»)
  // opens the dialog once the pass is there. The param stays, like `#board`.
  let shareFromUrl = false;
  $effect(() => {
    if (shareFromUrl || !perf || inPeek) return;
    shareFromUrl = true;
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('share') === '1') shareOpen = true;
  });
  // A link to the board (`#board`: Hoy's «Tablón», a thread row, an
  // invitation's landing) opens the sheet once the board is there.
  let talkFromHash = false;
  $effect(() => {
    if (talkFromHash || !boardView?.bolo) return;
    talkFromHash = true;
    if (typeof location !== 'undefined' && location.hash === '#board') talkOpen = true;
  });

  // «Detalles»: lo de consulta, plegado. Cerrado, dice lo que guarda.
  let detailsOpen = $state(false);
  let copyOpen = $state(false);
  let hasProduction = $derived(
    Boolean(
      perf &&
        (perf.venue?.address ||
          perf.venue?.capacity ||
          perf.venue?.timezone ||
          (Array.isArray(perf.venue?.contacts) && perf.venue.contacts.length > 0) ||
          hasJsonContent(perf.logistics) ||
          hasJsonContent(perf.hospitality) ||
          hasJsonContent(perf.technical)),
    ),
  );
  let detailsKeeps = $derived(
    perf
      ? [
          hasProduction ? t('perf.production', locale) : null,
          perf.date.length > 0 ? `${t('perf.dates', locale)} ${perf.date.length}` : null,
          perf.asset_version.length > 0 ? `${t('perf.assets', locale)} ${perf.asset_version.length}` : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : '',
  );
</script>

<!-- «Equipo de este bolo»: in the paper, or in the chat's Info on the phone of a today ficha (ADR-344 § 8). -->
{#snippet teamWho()}
  <div class="perf__team-head">
    <h2 class="perf__team-title">
      <svg class="perf__team-ico" viewBox="0 0 24 24" aria-hidden="true">
        <circle class="perf__team-duo" cx="9" cy="8" r="3.5" />
        <path d="M3 20a6 6 0 0 1 12 0" />
        <circle cx="17" cy="9" r="2.5" />
        <path d="M17 14a4.5 4.5 0 0 1 4.5 4.5" />
      </svg>
      <span>{t('ficha.team_of_gig', locale)}</span>
    </h2>
    {#if canEdit}
      <button
        type="button"
        class="perf__team-add hit"
        aria-expanded={whoPickerOpen}
        onclick={() => (whoPickerOpen = !whoPickerOpen)}
      >+ {t('prep.add', locale)}</button>
    {/if}
  </div>
  {#if hasTeam || (perf?.commitments?.length ?? 0) > 0 || teamNotes.length > 0 || whoPickerOpen}
    <div class="perf__team-body">
      <WhoGoes
        target="performance"
        id={perf?.id ?? ''}
        workspaceId={perf?.workspace_id ?? ''}
        commitments={perf?.commitments}
        roster={bundle ? performanceRoster(bundle) : null}
        showRoster={true}
        roles={rosterRoles}
        fallbackNames={rosterNames}
        collapseOver={4}
        hideInlineAdd
        pickerPlaceholder={t('ficha.add_person_ph', locale)}
        bind:pickerOpen={whoPickerOpen}
        compact
        editable={canEdit}
        {locale}
      />
      {#if teamNotes.length > 0}
        <div class="perf__team-notes">
          {#each teamNotes as note (note.id)}
            <p class="ficha-kv">
              <span class="ficha-kv__key">{note.who}</span>
              <span class="ficha-kv__val ficha-kv__val--quiet">{note.note}</span>
            </p>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
{/snippet}


<svelte:head>
  {#if !inPeek}<title>{docTitle(title, t('perf.label', locale))}</title>{/if}
</svelte:head>

<article class="record perf" class:perf--peek={inPeek} aria-busy={loading}>
  {#if offlineUnsaved}
    <p class="perf__pocket perf__pocket--miss" role="status" data-testid="perf-pocket-miss">{t('pocket.not_saved', locale)}</p>
    <p class="perf__pocket-back"><a class="link-arrow hit" href="/app/today" onclick={backThroughHistory}>{t('perf.back', locale)}</a></p>
  {:else if loading || ($query.isError && !perf)}
    <RecordState
      {loading}
      error={$query.error}
      missingText={t('perf.not_found', locale)}
      failedText={t('perf.load_error', locale)}
      onretry={() => void $query.refetch()}
      back={{ href: '/app/today', label: t('perf.back', locale), history: true }}
      {locale}
    />
  {:else if perf}
    {#snippet statusTag()}
        {#if canEdit}
          <Menu
            label={t('perf.status_menu', locale, { status: performanceStatusLabel(perf!.status, locale) })}
            align={inPeek ? 'start' : 'end'}
            triggerClass="pass__tag"
            triggerAttrs={{ 'data-testid': 'perf-status', style: `--pass-tone: ${passToneVar(performanceStatusTone(perf!.status))}` }}
          >
            {#snippet trigger()}{performanceStatusLabel(perf!.status, locale)}<span class="status-caret" aria-hidden="true">▾</span>{/snippet}
            {#snippet children({ close })}
              <!-- «Facturado» y «cobrado» son del bolo: se leen en el trigger si
                   la función ya los tiene, no se ofrecen (Marco, 2026-10-20). -->
              {#each PERFORMANCE_MENU_STATUSES as s (s)}
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    class="menu__item{s === perf!.status ? ' menu__item--active' : ''}"
                    onclick={() => {
                      close();
                      changeStatus(s);
                    }}
                  >
                    {performanceStatusLabel(s, locale)}
                  </button>
                </li>
              {/each}
            {/snippet}
          </Menu>
        {:else}
          <span
            class="pass__tag"
            data-testid="perf-status"
            style={`--pass-tone: ${passToneVar(performanceStatusTone(perf!.status))}`}>{performanceStatusLabel(perf!.status, locale)}</span
          >
        {/if}
    {/snippet}

    {#snippet boloHeadBlock()}
    {#if boloHead || withWhom}
      <!-- S9: the bolo and who it is with, one tap each. -->
      <p class="perf__bolo-head" data-testid="perf-bolo-head">
        <span class="perf__bolo-eye">{t('perf.bolo', locale)}</span>{' '}
        {#if boloHead}
          {#if boloHead.href}<a href={boloHead.href} data-testid="perf-bolo-money">{boloHead.text} ›</a>{:else}<span>{boloHead.text}</span>{/if}
        {/if}
        {#if withWhom}<span class="perf__bolo-with"
            ><a href={withWhom.href} data-testid="perf-bolo-with"
              >{boloHead ? t('perf.with', locale).toLocaleLowerCase() : t('perf.with', locale)} {withWhom.name} ›</a
            ></span
          >{/if}
      </p>
    {/if}
    {/snippet}

    {#snippet whoBlock()}
    <!-- Null-safe on purpose: jumping from one performance to the next drops
         `perf` to null for a tick, and a child's effect may read its props
         before the branch is gone (the `pageerror` of 29-11, 181). -->
    {#if canEdit || hasTeam || (perf?.commitments?.length ?? 0) > 0}
      <section class="perf__section" id="who-goes" data-slot="who">
        <WhoGoes
          target="performance"
          id={perf?.id ?? ''}
          workspaceId={perf?.workspace_id ?? ''}
          commitments={perf?.commitments}
          roster={bundle ? performanceRoster(bundle) : null}
          showRoster={false}
          compact
          editable={canEdit}
          {locale}
        />
      </section>
    {/if}
    {/snippet}

    {#snippet placesBlock()}
    <PlacesHere workspaceId={perf?.workspace_id ?? ''} venueId={perf?.venue?.id ?? perf?.venue_id} city={perf?.venue?.city ?? perf?.city} {locale} />
    {/snippet}

    {#snippet notesBlock()}
    {#if canEdit}
      <section class="perf__section" aria-label={t('perf.notes', locale)} data-slot="notes">
        <BlockHead title={t('perf.notes', locale)} />
        <YNotes
          targetTable="performance"
          targetId={perf.id}
          placeholder={t('perf.notes_placeholder', locale)}
          {locale}
        />
        <!-- ADR-226: the other note. It leaves the house: every shared link
             carries it (the notes above never do). -->
        <Field
          id="f-shared-note"
          label={t('pass.shared_note', locale)}
          helper={t('pass.shared_note_hint', locale)}
          stack
        >
          <textarea
            id="f-shared-note"
            rows="3"
            maxlength={SHARED_NOTE_MAX}
            placeholder={t('pass.shared_note_placeholder', locale)}
            bind:value={fSharedNote}
            onfocus={() => (sharedNoteFocused = true)}
            onblur={onSharedNoteBlur}
            data-testid="pass-shared-note"
          ></textarea>
        </Field>
      </section>
    {/if}
    {/snippet}

    {#snippet dayBlock()}
    <div id="running-order" data-slot="day">
      {#if asideTrips.length > 0 || (canBindTrips && (!hasBoloOutbound || !hasBoloReturn)) || stayAddQuiet}
        <ul class="perf__other-trips" role="list" aria-label={t('pass.trips_other_days', locale)} data-testid="perf-other-trips">
          {#each asideTrips as item (item.trip.id)}
            <li class="perf__other-trip">
              <a class="perf__other-trip-link" href={`/app/planner?peek=date/${item.trip.id}`}>
                {tripLineLabel(item.trip, item.day)}
              </a>
              {#if item.trip.link_source === 'suggested'}
                <span class="perf__other-trip-hint">{t('pass.trip_suggested', locale)}</span>
                {#if canBindTrips}
                  <button
                    type="button"
                    class="fact-act"
                    data-testid="perf-trip-bind"
                    disabled={$bindTripMutation.isPending}
                    onclick={() => $bindTripMutation.mutate(item.trip.id)}>{t('trip.bolo_confirm', locale)}</button
                  >
                {/if}
              {/if}
            </li>
          {/each}
          {#if (canBindTrips && (!hasBoloOutbound || !hasBoloReturn)) || stayAddQuiet}
            <li class="perf__other-trip perf__other-trip--add">
              {#if canBindTrips && !hasBoloOutbound}
                <button
                  type="button"
                  class="fact-act"
                  data-testid="perf-trip-add-outbound"
                  disabled={$addTripMutation.isPending}
                  onclick={() => $addTripMutation.mutate('outbound')}>{t('trip.add_outbound', locale)}</button
                >
              {/if}
              {#if canBindTrips && !hasBoloReturn}
                <button
                  type="button"
                  class="fact-act"
                  data-testid="perf-trip-add-return"
                  disabled={$addTripMutation.isPending}
                  onclick={() => $addTripMutation.mutate('return')}>{t('trip.add_return', locale)}</button
                >
              {/if}
              {#if stayAddQuiet}
                <button type="button" class="fact-act" data-testid="perf-stay-add" onclick={openStayDraft}>{t('stay.add', locale)}</button>
              {/if}
            </li>
          {/if}
        </ul>
      {/if}
      {#if dayTrips.length > 0}
        <div class="perf__trips" data-testid="perf-trips">
          {#each dayTrips as tr (tr.id)}
            <TripGroup
              title={tr.title}
              legs={tr.stages.filter((st) => [st.depart_at, st.arrive_at].some((iso) => iso && dayOf(iso, dayTz) === dayIso))}
              people={tr.going}
              tz={tr.tz ?? dayTz}
              {viewerTz}
              {locale}
              href={`/app/planner?peek=date/${tr.id}`}
              route={[tr.origin_city, tr.destination_city].filter(Boolean).join(' → ') || null}
              tickets={{
                me: myPerson,
                names: teamNames,
                workspaceId: perf.workspace_id,
                day: dayIso,
                // Sure only once known (review M6): while it loads, nobody is production.
                production: $editQuery.data?.can_edit === true,
                canAdd: $editQuery.data?.can_edit === true || Boolean(myPerson && tr.going_ids?.includes(myPerson)),
                going: tr.going_ids ?? [],
              }}
            />
          {/each}
        </div>
      {/if}
      {#if perf && perfStops.length > 0}
        <div class="perf__stops" data-testid="perf-stops">
          <!-- Its own head (Neon M2): the show's stops, not the last leg's. -->
          <h3 class="perf__stops-head">{t('stops.day_head', locale)}</h3>
          <TripStops stops={perfStops} workspaceId={perf.workspace_id} names={teamNames} me={myPerson} edits={$editQuery.data?.can_edit === true} tz={dayTz} {viewerTz} city={perf.venue?.city ?? perf.city} {locale} />
        </div>
      {/if}
      <RunningOrder
        target="performance"
        id={perf.id}
        dayIso={perf.performed_at.slice(0, 10)}
        tz={perf.venue?.timezone ?? workspaceTz ?? viewerTz}
        {viewerTz}
        {locale}
        placing="stops"
        title={t(effectiveStart ? 'pass.day_title' : 'pass.day_title_open', locale)}
        extras={dayExtras}
        onstart={(at) => (orderStart = at)}
        onstarts={(ats) => (orderStarts = ats)}
        extra={dayStop}
        hangs={{ address: dayAddress ? addressHang : undefined, contact: dayContact ? contactHang : undefined }}
      />
    </div>
    {/snippet}

    {#snippet outdoorToggle()}
      {#if canEdit && perf!.project}
        <!-- 217 (ADR-328): «al aire libre», the show's unless this performance says otherwise. -->
        {@const outdoorNow = isOutdoor(perf, perf!.project)}
        <div class="perf__outdoor" data-testid="perf-outdoor">
          <Switch
            checked={outdoorNow}
            label={t('sun.outdoor', locale)}
            disabled={$patchMutation.isPending}
            onchange={(next) => $patchMutation.mutate({ outdoor: outdoorPatch(next, perf!.project) })}
          />
          <span class="perf__outdoor-word">{t('sun.outdoor', locale)}</span>
          <span class="perf__outdoor-hint"
            >{perf!.outdoor == null
              ? t('sun.outdoor_follow', locale)
              : t(perf!.outdoor ? 'sun.outdoor_on_here' : 'sun.outdoor_off_here', locale)}</span
          >
        </div>
      {/if}
    {/snippet}

    {#snippet sunBlock()}
      <!-- 217 (ADR-328): the sun over the site, only for a performance in the open air. -->
      {#if isOutdoor(perf, perf.project)}
        <div class="perf__section" data-slot="sun">
          <SunView
            performanceId={perf.id}
            placeKey={[perf.venue_id, perf.venue?.address, perf.venue?.city, perf.venue?.country, perf.city, perf.country].join('|')}
            day={perf.performed_at.slice(0, 10)}
            tz={perf.venue?.timezone ?? workspaceTz ?? viewerTz}
            loadInAt={perf.load_in_at}
            startAt={effectiveStart}
            startsAt={effectiveStarts}
            loadOutAt={perf.loadout_at}
            facing={perf.audience_facing ?? null}
            {canEdit}
            onfacing={(deg) => $patchMutation.mutateAsync({ audience_facing: deg })}
            {locale}
          />
        </div>
      {/if}
    {/snippet}

    {#snippet foldsBlock()}
    <div data-slot="folds">
    <Fold word={t('record.details', locale)} keeps={detailsKeeps} bind:open={detailsOpen} id="details" testid="record-details">
      <!-- El dato del bolo y «Con…», que antes iban en la cabecera. -->
      {#if withWhom || (boloReadable && currentBolo && perf.project)}
        <p class="perf__bolo-line" data-testid="perf-bolo-line">{@render boloFacts()}</p>
      {/if}
    {#if hasTeam}
      <ul class="perf__people" role="list" aria-label={t('perf.team', locale)}>
        {#each bundle!.cast_members as m (m.id)}
          <li>
            <span class="perf__person-role">{t('perf.role_cast', locale)} · {m.role}</span>
            <span class="perf__person-name">{m.person?.full_name ?? '—'}</span>
          </li>
        {/each}
        {#each perf.cast_override as o (o.id)}
          <li>
            <span class="perf__person-role">{t('perf.role_cast', locale)} · {o.role}</span>
            <span class="perf__person-name">
              {o.person?.full_name ?? '—'}
              {#if o.replaces_person}
                <span class="perf__person-note">
                  {t('perf.replaces', locale, { name: o.replaces_person.full_name })}{#if o.reason} · {o.reason}{/if}
                </span>
              {/if}
            </span>
          </li>
        {/each}
        {#each perf.crew_assignment as c (c.id)}
          <li>
            <span class="perf__person-role">{t('perf.role_crew', locale)} · {c.role}</span>
            <span class="perf__person-name">
              {c.person?.full_name ?? '—'}
              {#if c.notes}<span class="perf__person-note">{c.notes}</span>{/if}
            </span>
          </li>
        {/each}
      </ul>
    {/if}
      {@render outdoorToggle()}
      {#if canEdit && showHoldNotice}
        <!-- ADR-080 §2 — discreet, hold-only, saved when it changes. Empty =
             default 30 (the placeholder says it), 0 = no notice. -->
        <Field
          id="f-hold-notice"
          label={t('perf.hold_notice', locale)}
          helper={fHoldNotice === 0 ? t('perf.hold_notice_none', locale) : undefined}
          error={holdNoticeBad ? t('perf.hold_notice_invalid', locale) : undefined}
        >
          <input
            id="f-hold-notice"
            type="number"
            min="0"
            max="365"
            step="1"
            inputmode="numeric"
            bind:value={fHoldNotice}
            onchange={onHoldNoticeChange}
            placeholder={String(HOLD_NOTICE_DEFAULT)}
          />
          {#snippet suffix()}{t('perf.hold_notice_suffix', locale)}{/snippet}
        </Field>
      {/if}
      <ProductionStub
        venue={perf.venue}
        venueName={perf.venue_name}
        city={perf.city}
        country={perf.country}
        logistics={perf.logistics}
        hospitality={perf.hospitality}
        technical={perf.technical}
        {viewerTz}
        fallbackTz={workspaceTz}
        withSchedule={false}
        {locale}
        saveJson={canEdit ? saveJson : undefined}
      />

      {#if perf.date.length > 0}
        <section class="perf__section" aria-label={t('perf.related_dates', locale)}>
          <BlockHead title={t('perf.dates', locale)} level={3} />
          <ul class="perf__dates" role="list">
            {#each perf.date as d (d.id)}
              <li>
                <span class="perf__date-when">{formatDateRow(d)}</span>
                <span class="perf__date-kind">{enumWord('perf.date_kind_', d.kind)}</span>
                <span class="perf__date-title">{d.title ?? ''}</span>
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if perf.asset_version.length > 0}
        <section class="perf__section" aria-label={t('perf.assets', locale)}>
          <BlockHead title={t('perf.assets', locale)} level={3} />
          <ul class="perf__assets" role="list">
            {#each perf.asset_version as a (a.id)}
              <li>
                <span class="perf__asset-dir">{enumWord('perf.asset_dir_', a.direction)}</span>
                <span class="perf__asset-kind">{enumWord('perf.asset_kind_', a.kind)}</span>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    </Fold>
    </div>
    {/snippet}

    {#snippet footBlock()}
    {#if canEdit}
      <!-- Al pie (ADR-213): copiar de otra función (ADR-169) y borrar la que
           se creó por error (ADR-052). -->
      <footer class="perf__foot" data-testid="perf-foot" data-slot="foot">
        {#if perf.project}
          <button type="button" class="perf__foot-act" onclick={() => (copyOpen = true)}>{t('perf_copy.open', locale)}</button>
          <PerformanceCopyDialog
            bind:open={copyOpen}
            perf={{ ...perf, project_id: perf.project.id }}
            {workspaceSlug}
            tz={perf.venue?.timezone ?? workspaceTz ?? viewerTz}
            fallbackTz={workspaceTz ?? viewerTz}
            {locale}
            oncopied={() => {
              void queryClient.invalidateQueries({ queryKey: ['performance'] });
              void queryClient.invalidateQueries({ queryKey: ['schedule'] });
            }}
          />
        {/if}
        <button type="button" class="perf__foot-act perf__foot-act--warn" onclick={() => (confirmDeleteOpen = true)}
          >{t('perf.delete', locale)}</button
        >
      </footer>
    {/if}
    {/snippet}

    <!-- THE FICHA v4 ("La tarjeta que crece" en móvil + 2 columnas en escritorio):
         1. Tarjeta oscura que crece: cabecera Hoy v4 (monograma + estado a izq.,
            cuenta atrás + hora grande editable a dcha., sala + fecha editables
            en la sublínea) + escaleta oscura vertical con cajones inline +
            acciones v4 fijas al pie (Cómo llegar, Llamar, chat circular).
         2. Papel: Por preparar (solo hasta la víspera) · Gente · Papeles (hoja
            técnica enviada/recibida en 1 toque, hoja de ruta, nota compartida,
            técnica/acogida/logística, notas privadas) · Dinero y Gastos (gastos
            visibles y añadibles para todo el equipo; bolo solo con read:money). -->
    {#snippet fichaSubline()}
      {#if editingDate}
        {@render dateEdit()}
      {:else if canEdit}
        <button
          type="button"
          class="ficha__door hit"
          aria-label={t('ficha.edit_date', locale)}
          data-testid="perf-date-door"
          onclick={() => (editingDate = true)}>{showDateText}</button
        >
      {:else}
        <span>{showDateText}</span>
      {/if}
      {#if passPlace && !editingPlace}
        <span aria-hidden="true"> · </span>
        {#if canEdit}<button
            type="button"
            class="ficha__door hit"
            aria-label={t('record.edit_where', locale)}
            data-testid="perf-where"
            onclick={() => (editingPlace = true)}>{passPlace}</button
          >{:else}{passPlace}{/if}
      {:else if !passPlace && !editingPlace && canEdit}
        <span aria-hidden="true"> · </span>
        <button type="button" class="ficha__door hit" data-testid="pass-put-place" onclick={() => (editingPlace = true)}>{t('ficha.add_place', locale)}</button>
      {/if}
      {#if editingPlace}<div class="ficha__place-edit" data-testid="pass-place-edit">{@render placeEdit()}</div>{/if}
    {/snippet}

    {#snippet fichaBookendTop()}
      {#each outboundAsideTrips as item (item.trip.id)}
        <span class="perf__bookend-item perf__bookend-item--done">
          <svg class="perf__bookend-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          <a class="perf__bookend-link" href={`/app/planner?peek=date/${item.trip.id}`}>{tripLineLabel(item.trip, item.day)}</a>
          {#if item.trip.link_source === 'suggested' && canBindTrips}
            <Proposal
              what={t('trip.bolo_confirm', locale)}
              {locale}
              tone="focus"
              data-testid="perf-trip-bind"
              disabled={$bindTripMutation.isPending}
              onclick={() => $bindTripMutation.mutate(item.trip.id)}
            />
          {/if}
        </span>
      {/each}
      {#if canBindTrips && !hasBoloOutbound}
        <button
          type="button"
          class="perf__bookend-btn"
          data-testid="perf-trip-add-outbound"
          disabled={$addTripMutation.isPending}
          onclick={() => $addTripMutation.mutate('outbound')}
        >
          <svg class="perf__bookend-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          <span>+ {t('trip.add_outbound', locale)}</span>
        </button>
      {/if}
    {/snippet}

    {#snippet fichaBookendBottom()}
      {#if stayAddQuiet}
        <button type="button" class="perf__bookend-btn" data-testid="perf-stay-add" onclick={openStayDraft}>
          <svg class="perf__bookend-ico" viewBox="0 0 24 24" aria-hidden="true">
            <path class="perf__bookend-duo" d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.8 6.8 0 0 0 9.8 9.8z" />
          </svg>
          <span>{t('stay.add', locale)}</span>
        </button>
      {/if}
      {#each returnAsideTrips as item (item.trip.id)}
        <span class="perf__bookend-item perf__bookend-item--done">
          <svg class="perf__bookend-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5" /><path d="M20 20v-7a4 4 0 0 0-4-4H4" /></svg>
          <a class="perf__bookend-link" href={`/app/planner?peek=date/${item.trip.id}`}>{tripLineLabel(item.trip, item.day)}</a>
          {#if item.trip.link_source === 'suggested' && canBindTrips}
            <Proposal
              what={t('trip.bolo_confirm', locale)}
              {locale}
              tone="focus"
              data-testid="perf-trip-bind"
              disabled={$bindTripMutation.isPending}
              onclick={() => $bindTripMutation.mutate(item.trip.id)}
            />
          {/if}
        </span>
      {/each}
      {#if canBindTrips && !hasBoloReturn}
        <button
          type="button"
          class="perf__bookend-btn"
          data-testid="perf-trip-add-return"
          disabled={$addTripMutation.isPending}
          onclick={() => $addTripMutation.mutate('return')}
        >
          <svg class="perf__bookend-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5" /><path d="M20 20v-7a4 4 0 0 0-4-4H4" /></svg>
          <span>+ {t('trip.add_return', locale)}</span>
        </button>
      {/if}
    {/snippet}

    {#snippet fichaTimeline()}
      {@const hasTopBookend = outboundAsideTrips.length > 0 || (canBindTrips && !hasBoloOutbound)}
      {@const hasBottomBookend = stayAddQuiet || returnAsideTrips.length > 0 || (canBindTrips && !hasBoloReturn)}
      <div id="running-order" data-slot="day">
        {#if dayTrips.length > 0}
          <div class="perf__trips" data-testid="perf-trips">
            {#each dayTrips as tr (tr.id)}
              <TripGroup
                title={tr.title}
                legs={tr.stages.filter((st) => [st.depart_at, st.arrive_at].some((iso) => iso && dayOf(iso, dayTz) === dayIso))}
                people={tr.going}
                tz={tr.tz ?? dayTz}
                {viewerTz}
                {locale}
                href={`/app/planner?peek=date/${tr.id}`}
                route={[tr.origin_city, tr.destination_city].filter(Boolean).join(' → ') || null}
                tickets={{
                  me: myPerson,
                  names: teamNames,
                  workspaceId: perf!.workspace_id,
                  day: dayIso,
                  production: $editQuery.data?.can_edit === true,
                  canAdd: $editQuery.data?.can_edit === true || Boolean(myPerson && tr.going_ids?.includes(myPerson)),
                  going: tr.going_ids ?? [],
                }}
              />
            {/each}
          </div>
        {/if}
        {#if perf && perfStops.length > 0}
          <div class="perf__stops" data-testid="perf-stops">
            <h3 class="perf__stops-head">{t('stops.day_head', locale)}</h3>
            <TripStops stops={perfStops} workspaceId={perf.workspace_id} names={teamNames} me={myPerson} edits={$editQuery.data?.can_edit === true} tz={dayTz} {viewerTz} city={perf.venue?.city ?? perf.city} {locale} />
          </div>
        {/if}
        {#if staySuggest}
          <Proposal
            what={t('ficha.stay_suggest', locale)}
            {locale}
            tone="focus"
            shape="block"
            class="perf__stay-suggest"
            data-testid="perf-stay-suggest"
            onclick={openStayDraft}
          />
        {/if}
        <RunningOrder
          target="performance"
          id={perf!.id}
          dayIso={perf!.performed_at.slice(0, 10)}
          tz={perf!.venue?.timezone ?? workspaceTz ?? viewerTz}
          {viewerTz}
          {locale}
          placing="stops"
          surface="focus"
          focusSlot={peekFocusSlot}
          {editStartNonce}
          onEat={eatTargets.length > 0 ? (m, at) => void openEat(m, at) : null}
          title={t(effectiveStart ? 'pass.day_title' : 'pass.day_title_open', locale)}
          extras={dayExtras}
          today={live}
          footAdd={inPeek}
          amber={card ? card.urgent : null}
          onstart={(at) => (orderStart = at)}
          onstarts={(ats) => (orderStarts = ats)}
          extra={dayStopDark}
          hangs={{ address: dayAddress ? addressHang : undefined, contact: dayContact ? contactHang : undefined }}
          bookendTop={hasTopBookend ? fichaBookendTop : undefined}
          bookendBottom={hasBottomBookend ? fichaBookendBottom : undefined}
        />
      </div>
    {/snippet}

    {#snippet dayStopDark(stop: ExtraStop)}
      {#if stop.kind === 'show'}
        <span class="hours__w perf__stop-show">{t('desk.anchor_show', locale)}</span>
      {:else if stop.kind === 'night'}
        {#if dayStays.length === 0}<span class="hours__w">{t('pass.stop_hotel', locale)}</span>{/if}
        {#if perf!.project}
          <StayBlock
            compact
            dark
            projectId={perf!.project.id}
            workspaceId={perf!.workspace_id}
            dayIso={perf!.performed_at.slice(0, 10)}
            performanceId={perf!.id}
            city={perf!.venue?.city ?? perf!.city}
            country={perf!.venue?.country ?? perf!.country}
            {canEdit}
            autoOpen={stayDraftOpen}
            onempty={() => (stayDraftFor = null)}
            {locale}
          />
        {/if}
      {:else}
        {@const trip = stop as TripStop}
        <span class="hours__w"
          >{trip.place
            ? t(trip.kind === 'depart' ? 'pass.stop_depart' : 'pass.stop_arrive', locale, { place: trip.place })
            : t(trip.kind === 'depart' ? 'pass.stop_depart_bare' : 'pass.stop_arrive_bare', locale)}</span
        >
        <a class="hours__n perf__stop-link" href={`/app/planner?peek=date/${trip.tripId}`}>{t('pass.stop_trip', locale)}</a>
      {/if}
    {/snippet}

    {#snippet fichaHoldNotice()}
      <Field
        id="f-hold-notice-peek"
        label={t('perf.hold_notice', locale)}
        helper={fHoldNotice === 0 ? t('perf.hold_notice_none', locale) : undefined}
        error={holdNoticeBad ? t('perf.hold_notice_invalid', locale) : undefined}
      >
        <input
          id="f-hold-notice-peek"
          type="number"
          min="0"
          max="365"
          step="1"
          inputmode="numeric"
          bind:value={fHoldNotice}
          onchange={onHoldNoticeChange}
          placeholder={String(HOLD_NOTICE_DEFAULT)}
        />
        {#snippet suffix()}{t('perf.hold_notice_suffix', locale)}{/snippet}
      </Field>
    {/snippet}

    {#snippet fichaMore()}
      <Menu
        label={t('ficha.more_actions', locale)}
        align="end"
        triggerClass="peek__x"
        triggerAttrs={{ 'data-testid': 'ficha-more' }}
      >
        {#snippet trigger()}<MoreGlyph />{/snippet}
        {#snippet children({ close })}
          {#if perf!.project}
            <li role="none">
              <button type="button" role="menuitem" class="menu__item" onclick={() => { close(); copyOpen = true; }}>
                {t('perf_copy.open', locale)}
              </button>
            </li>
          {/if}
          <li role="none">
            <button type="button" role="menuitem" class="menu__item" onclick={() => { close(); openVenueDialog(); }}>
              {t('pass.change_venue', locale)}
            </button>
          </li>
          {#if canInvite && !gigMode}
            <li role="none">
              <button type="button" role="menuitem" class="menu__item" onclick={() => { close(); $invite.mutate(); }}>
                {t('audience.invite_from_performance', locale)}
              </button>
            </li>
          {/if}
          <li class="menu-separator" role="separator"></li>
          <li role="none">
            <button type="button" role="menuitem" class="menu__item" onclick={() => { close(); confirmDeleteOpen = true; }}>
              {t('perf.delete', locale)}
            </button>
          </li>
        {/snippet}
      </Menu>
    {/snippet}

    {#snippet footIcon(key: FootKey)}
      {#if key === 'call'}<svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
          ><path d="M3.5 2.5h3l1.2 3-1.8 1.2a8 8 0 0 0 3.4 3.4l1.2-1.8 3 1.2v3a1.5 1.5 0 0 1-1.6 1.5A11.5 11.5 0 0 1 2 4.1 1.5 1.5 0 0 1 3.5 2.5Z" /></svg
        >{:else if key === 'map'}<svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
          ><path d="M8.7 1.8a1 1 0 0 0-1.4 0L1.8 7.3a1 1 0 0 0 0 1.4l5.5 5.5a1 1 0 0 0 1.4 0l5.5-5.5a1 1 0 0 0 0-1.4L8.7 1.8Z" /><path d="M6.2 9.8V7.5h3.5M8.3 6l1.5 1.5L8.3 9" /></svg
        >{:else if key === 'stay'}<svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
          ><path d="M2.5 13.5v-9h11v9M2.5 9.5h11M5.5 9.5V7h3v2.5" /></svg
        >{:else if key === 'eat'}<svg class="piece__icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
          ><path d="M4 2v5a2 2 0 0 0 4 0V2M6 2v12M11.5 14V2c-1.5 0-2.5 2-2.5 4.5S10 9 11.5 9" /></svg
        >{/if}
    {/snippet}

    <!-- HOY CARDS v4 FOOTER: max 2 quiet 2-line utility links + circular team
         chat button with unread badge (no retired v3 `.piece__big`). -->
    {#snippet ownActs()}
      {#if footKeys.length > 0 || boardView?.bolo}
        <nav class="piece__acts piece__acts--stacked piece__acts--card" aria-label={t('ahora.actions', locale)} data-testid="sheet-acts">
          {#each footKeys as k (k)}
            {#if k === 'call' && footCall?.phone}
              {@const callWho = [footCall.name ? footCall.name.split(' ')[0] : '', footCall.role || t(`ahora.contact_${footCall.by}`, locale)].filter(Boolean).join(' · ')}
              <a class="piece__act" href={telHref(footCall.phone)} aria-label={footCall.name ? t('ahora.call_aria', locale, { name: footCall.name }) : t('ahora.call', locale)}
                >{@render footIcon('call')}<span class="piece__act-stack"
                  ><span class="piece__big-word">{t('ahora.call', locale)}</span>{#if callWho}<span class="piece__act-sub">{callWho}</span>{/if}</span
                ></a
              >
            {:else if k === 'map'}
              <MapLink class="piece__act" parts={venueMapParts} route changeIn="settings" ariaLabel={footMapSub ? t('stops.map_aria', locale, { name: footMapSub }) : undefined} testid="pass-load"
                >{@render footIcon('map')}<span class="piece__act-stack"
                  ><span class="piece__big-word">{t('ahora.directions', locale)}</span>{#if footMapSub}<span class="piece__act-sub">{footMapSub}</span>{/if}</span
                ></MapLink
              >
            {:else if k === 'stay' && nightStay}
              <MapLink class="piece__act" parts={stayMapParts(nightStay)} route changeIn="settings" testid="pass-hotel"
                >{@render footIcon('stay')}<span class="piece__act-stack"
                  ><span class="piece__big-word">{t('ahora.directions', locale)}</span><span class="piece__act-sub">{nightStay.name}</span></span
                ></MapLink
              >
            {:else if k === 'eat'}
              <button type="button" class="piece__act" data-testid="sheet-eat" aria-haspopup="dialog" onclick={() => void openEat()}
                >{@render footIcon('eat')}<span class="piece__act-stack"
                  ><span class="piece__big-word">{t('eat.act', locale)}</span>{#if footEatSub}<span class="piece__act-sub">{footEatSub}</span>{/if}</span
                ></button
              >
            {/if}
          {/each}
          {#if boardView?.bolo}
            <button
              type="button"
              class="piece__chat"
              class:piece__chat--unread={boardNew > 0}
              aria-haspopup="dialog"
              aria-label={boardNew > 0 ? t('pass.talk_new', locale, { n: boardNew }) : t('pass.talk', locale)}
              data-testid="sheet-board"
              onclick={() => (talkOpen = true)}
            >
              <svg class="piece__icon piece__icon--chat" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                ><path d="M13.5 7.75a5.5 5.5 0 0 1-8.25 4.76L2.25 13.5l.99-3A5.5 5.5 0 1 1 13.5 7.75Z" /></svg
              >{#if boardNew > 0}<span class="piece__chat-n">{boardNew}</span>{/if}
            </button>
          {/if}
        </nav>
      {/if}
    {/snippet}

    {#snippet dossierDetail()}
      {#if activeDossier === 'roadsheet'}
        <FichaPapers
          performanceId={perf!.id}
          workspaceId={perf!.workspace_id}
          materials={fichaMaterials}
          {canEdit}
          section="roadsheet"
          hideHeading
          onShare={() => (shareOpen = true)}
          roadsheetUnshared={missing.some((m) => m.kind === 'roadsheet_unshared')}
          sharedNote={perf!.shared_note ?? null}
          onSaveSharedNote={canEdit ? saveSharedNoteValue : null}
          {locale}
        />
      {:else if activeDossier === 'venue'}
        <FichaVenue
          venue={perf!.venue}
          logistics={perf!.logistics}
          hospitality={perf!.hospitality}
          technical={perf!.technical}
          {canEdit}
          hideHeading
          saveJson={canEdit ? saveJson : null}
          onChangeVenue={null}
          {locale}
        />
        <!-- 217 in the sheet, inside «Sala» (Marco, 04-12: appended under the
             ficha it sat outside the sheet's columns and squeezed them). -->
        <div class="perf__sheet-sun">
          {@render outdoorToggle()}
          {@render sunBlock()}
        </div>
      {:else if activeDossier === 'papers'}
        <FichaPapers
          performanceId={perf!.id}
          workspaceId={perf!.workspace_id}
          materials={fichaMaterials}
          {canEdit}
          section="papers"
          hideHeading
          autoAdd={papersAutoAdd}
          technical={canEdit && showHoldNotice ? fichaHoldNotice : undefined}
          {locale}
        />
      {:else if activeDossier === 'money'}
        {#if boloHead || (boloReadable && currentBolo && perf!.project)}
          <div class="ficha-kv" data-testid="perf-bolo-head">
            <span class="ficha-kv__key">{t('perf.bolo', locale)}</span>
            <span class="ficha-kv__val">{@render boloFacts()}</span>
            {#if boloHead?.href}<span class="ficha-kv__act"><a class="verb hit" href={boloHead.href} data-testid="perf-bolo-money">{t('peek.open_books', locale)} ›</a></span>{/if}
          </div>
        {/if}
        <FichaExpenses
          anchorKind="performance"
          anchorId={perf!.id}
          anchorLabel={fichaTitle}
          workspaceId={perf!.workspace_id}
          canManageMoney={boloReadable}
          {locale}
        />
      {/if}
    {/snippet}

    {#snippet dossierDetailAct()}
      {#if activeDossier === 'venue' && canEdit}
        <button type="button" class="fact-act hit" onclick={openVenueDialog}>{t('pass.change_venue', locale)}</button>
      {/if}
    {/snippet}

    {#snippet fichaDoors()}
      <FichaDossier cells={dossierCells} doors activeSection={activeDossier} ondoor={(k) => void openDoor(k)} {locale} />
    {/snippet}

    {#snippet fichaDossier()}
      {#if activeDossier}
        <FichaDossier
          cells={dossierCells}
          bind:activeSection={activeDossier}
          detailTitle={dossierDetailTitle}
          detailAct={activeDossier === 'venue' && canEdit ? dossierDetailAct : undefined}
          detail={dossierDetail}
          {locale}
        />
      {:else}
        {#if visibleAttnItems.length > 0}
          <section class="perf__attn" class:perf__attn--single={visibleAttnItems.length === 1} aria-label={t('ficha.prep', locale)} data-testid="ficha-prep">
            {#if visibleAttnItems.length === 1}
              {@const item = visibleAttnItems[0]!}
              <span class="perf__attn-text"><span class="perf__attn-dot" aria-hidden="true"></span><span>{item.text}</span></span>
              {#if item.href}
                <a class="perf__attn-chip hit" href={item.href}>{item.verb}</a>
              {:else if item.onclick}
                <button type="button" class="perf__attn-chip hit" onclick={item.onclick}>{item.verb}</button>
              {/if}
            {:else}
              <span class="perf__attn-head">
                <span class="perf__attn-dot" aria-hidden="true"></span>
                <span>{t('ficha.pending_many', locale, { n: visibleAttnItems.length })}</span>
              </span>
              <div class="perf__attn-chips">
                {#each visibleAttnItems.slice(0, 2) as item (item.id)}
                  {#if item.href}
                    <a class="perf__attn-chip hit" href={item.href}>{item.text}</a>
                  {:else if item.onclick}
                    <button type="button" class="perf__attn-chip hit" onclick={item.onclick}>{item.text}</button>
                  {/if}
                {/each}
              </div>
            {/if}
          </section>
        {/if}

        {#if !teamInChat}
        <section
          class="perf__team-card" id="who-goes" data-slot="who" aria-label={t('ficha.team_of_gig', locale)} data-testid="ficha-people">
          {@render teamWho()}
          {#if boardView?.bolo || withWhom}
            <div class="perf__team-chat">
              <FichaTalk
                performanceId={perf!.id}
                project={perf!.project ? { slug: perf!.project.slug, name: perf!.project.name, accent: perf!.project.accent ?? null, initials: projectInitials } : null}
                venueName={perf!.venue?.name ?? perf!.venue_name ?? null}
                city={perf!.venue?.city ?? perf!.city ?? null}
                people={goingPeople}
                conversation={withWhom}
                onboard={boardView?.bolo ? (msgId) => { talkHighlight = msgId ?? null; talkOpen = true; } : null}
                onvenue={venueChat && boardView?.bolo ? () => { talkTab = 'venue'; talkOpen = true; } : null}
                {locale}
              />
            </div>
          {/if}
        </section>
        {/if}

        <!-- On the phone the venue's thread is a tab of the chat
             (ADR-345 § 2, ADR-348): no row for it on the paper. -->
        {#if !phoneSheet}
          <FichaDossier cells={dossierCells} bind:activeSection={activeDossier} {locale} />
        {/if}
      {/if}
    {/snippet}

    {#snippet fichaView()}
      <Ficha
        {locale}
        project={perf!.project ? { slug: perf!.project.slug, name: perf!.project.name, accent: perf!.project.accent ?? null, initials: projectInitials } : null}
        eye={live ? '' : fichaEye}
        eyeNow={card?.eyeNow ?? false}
        eyeUrgent={card?.urgent ?? false}
        title={fichaTitle}
        phrase={fichaPhrase}
        at={startTime}
        atDoor={canEdit ? { label: t('ficha.edit_time', locale), onclick: () => (editStartNonce += 1), testid: 'perf-when' } : null}
        leans={isHoldStatus(perf!.status)}
        label={t('pass.label', locale)}
        saved={headSaved}
        tag={statusTag}
        more={canEdit ? fichaMore : undefined}
        subline={fichaSubline}
        timeline={fichaTimeline}
        acts={card?.acts ?? (footKeys.length > 0 || boardView?.bolo ? ownActs : undefined)}
        pinned={inPeek}
        dock={phoneSheet ? fichaDoors : undefined}
        dossier={hasDossierPaper ? fichaDossier : undefined}
      />
      {#if perf!.workspace_id && perf!.id}
        <ExpenseDialog bind:open={directExpenseOpen} anchors={expenseAnchors} anchor={`performance:${perf!.id}`} lockAnchor />
      {/if}
      {#if pocketLine}<p class="perf__pocket" class:perf__pocket--focus={!hasDossierPaper} data-testid="perf-pocket">{pocketLine}</p>{/if}
      {#if canEdit && perf!.project}
        <PerformanceCopyDialog
          bind:open={copyOpen}
          perf={{ ...perf!, project_id: perf!.project.id }}
          {workspaceSlug}
          tz={perf!.venue?.timezone ?? workspaceTz ?? viewerTz}
          fallbackTz={workspaceTz ?? viewerTz}
          {locale}
          oncopied={() => {
            void queryClient.invalidateQueries({ queryKey: ['performance'] });
            void queryClient.invalidateQueries({ queryKey: ['schedule'] });
          }}
        />
      {/if}
      {#if Eat && eatOpen && eatTargets.length > 0}
        <Eat
          open={eatOpen}
          onclose={() => (eatOpen = false)}
          targets={eatTargets}
          workspaceId={perf!.workspace_id}
          workspaceIds={[perf!.workspace_id]}
          day={perf!.performed_at.slice(0, 10)}
          performanceId={perf!.id}
          meal={canEdit ? { target: 'performance', id: perf!.id } : null}
          mealChoice={eatChoice}
          tz={perf!.venue?.timezone ?? workspaceTz ?? viewerTz}
          {viewerTz}
          now={new Date()}
          {locale}
        />
      {/if}
    {/snippet}

    {#if inPeek}
      {@render fichaView()}
    {:else}
    <!-- Una sola cabecera: la pieza del pase ya dice qué es y de quién, así
         que aquí solo quedan las migas y «Invitar al público». «Abrir la hoja
         de ruta» es el botón Hoja del pase; el bolo y «Con…» van al pliegue. -->
    <RecordHead
      slim
      {crumbs}
      {title}
      tools={canInvite && !gigMode
        ? [{ label: t('audience.invite_from_performance', locale), loading: $invite.isPending, onclick: () => $invite.mutate() }]
        : []}
    />
    {#if pocketLine}<p class="perf__pocket" data-testid="perf-pocket">{pocketLine}</p>{/if}

    <div class="pass-grid">
      <div class="pass-grid__left">
    <RecordPass
      {locale}
      project={perf.project}
      eyebrow={`${t('perf.label', locale)} · ${passWhen}`}
      dayIso={perf.performed_at.slice(0, 10)}
      time={startTime}
      show={perf.project?.name ?? null}
      place={passPlace}
      placeHref={titleHref}
      onEditDate={canEdit ? () => (editingDate = true) : null}
      onEditPlace={canEdit ? () => (editingPlace = true) : null}
      dateEdit={editingDate ? dateEdit : null}
      placeEdit={editingPlace ? placeEdit : null}
      {saved}
      editDateLabel={t('record.edit_when', locale)}
      editPlaceLabel={t('record.edit_where', locale)}
      acts={passActs}
      boxes={passBoxes}
      lines={passLines}
      closed={passClosed}
      mode={gigMode ? 'gig' : 'prep'}
    >
      {#snippet tag()}{@render statusTag()}{/snippet}
    </RecordPass>

    {@render boloHeadBlock()}
    {@render whoBlock()}
    {@render placesBlock()}
    {@render notesBlock()}
      </div>
      <div class="pass-grid__right">
    {@render dayBlock()}
    {@render sunBlock()}
    {@render foldsBlock()}
    {@render footBlock()}
      </div>
    </div>
    {/if}

    {#snippet dateEdit()}
      <input
        class="pass__in"
        type="date"
        aria-label={t('perf.date', locale)}
        value={perf!.performed_at.slice(0, 10)}
        use:focusNow
        onchange={(e) => onDateChange(e.currentTarget.value)}
        onblur={() => (editingDate = false)}
        onkeydown={(e) => {
          if (e.key === 'Escape' || e.key === 'Enter') editingDate = false;
        }}
      />
    {/snippet}

    {#snippet placeEdit()}
      {#if perf!.venue}
        <span class="perf__place-linked">{passPlace}</span>
      {:else}
        <span class="perf__place-fields">
          <label class="perf__place-field"
            ><span>{t('perf.venue', locale)}</span><input
              class="pass__in"
              value={perf!.venue_name ?? ''}
              placeholder={t('perf.venue_placeholder', locale)}
              onchange={(e) => onPlaceChange('venue_name', e.currentTarget.value)}
            /></label
          >
          <label class="perf__place-field"
            ><span>{t('create.city', locale)}</span><input
              class="pass__in"
              value={perf!.city ?? ''}
              onchange={(e) => onPlaceChange('city', e.currentTarget.value)}
            /></label
          >
          <label class="perf__place-field perf__place-field--short"
            ><span>{t('perf.country', locale)}</span><input
              class="pass__in"
              value={perf!.country ?? ''}
              placeholder="ES"
              onchange={(e) => onPlaceChange('country', e.currentTarget.value)}
            /></label
          >
        </span>
      {/if}
      <span class="perf__place-acts">
        <button type="button" class="pass__btn" onclick={openVenueDialog}>{t('pass.change_venue', locale)}</button>
        <button type="button" class="pass__btn" onclick={() => (editingPlace = false)}>{t('pass.done', locale)}</button>
      </span>
    {/snippet}

    {#snippet dayStop(stop: ExtraStop)}
      {#if stop.kind === 'show'}
        <span class="hours__w perf__stop-show">{t('desk.anchor_show', locale)}</span>
      {:else if stop.kind === 'night'}
        {#if dayStays.length === 0}<span class="hours__w">{t('pass.stop_hotel', locale)}</span>{/if}
        {#if perf!.project}
          <StayBlock
            dark={inPeek}
            compact
            projectId={perf!.project.id}
            workspaceId={perf!.workspace_id}
            dayIso={perf!.performed_at.slice(0, 10)}
            performanceId={perf!.id}
            city={perf!.venue?.city ?? perf!.city}
            country={perf!.venue?.country ?? perf!.country}
            {canEdit}
            autoOpen={stayDraftOpen}
            onempty={() => (stayDraftFor = null)}
            {locale}
          />
        {/if}
      {:else}
        {@const trip = stop as TripStop}
        <span class="hours__w"
          >{trip.place
            ? t(trip.kind === 'depart' ? 'pass.stop_depart' : 'pass.stop_arrive', locale, { place: trip.place })
            : t(trip.kind === 'depart' ? 'pass.stop_depart_bare' : 'pass.stop_arrive_bare', locale)}</span
        >
        <a class="hours__n perf__stop-link" href={`/app/planner?peek=date/${trip.tripId}`}>{t('pass.stop_trip', locale)}</a>
      {/if}
    {/snippet}

    {#snippet addressHang()}
      <span class="hours__n">{dayAddress}</span>
      {#if dayMap}
        <span class="perf__hang-acts"><MapLink class="verb hit" parts={dayMap} changeIn="settings">{t('ahora.map', locale)}</MapLink></span>
      {/if}
    {/snippet}

    {#snippet contactHang()}
      <span class="hours__n">{dayContact}</span>
      {#if dayCall?.phone}
        <span class="perf__hang-acts"
          ><a class="verb hit" href={telHref(dayCall.phone)}>{t('pass.call_name', locale, { name: dayCall.name })}</a></span
        >
      {/if}
    {/snippet}
  {/if}
</article>

{#snippet boloFacts()}
  {#if withWhom}
    <span data-testid="perf-with"
      >{t('perf.with', locale)} <a class="lenshead__frag" href={withWhom.href}>{withWhom.name}</a></span
    >
  {/if}
  {#if boloReadable && currentBolo && perf!.project}
    <span class="perf__bolo-fact">
      {#if showBoloSelect}
        <Menu label={t('record.bolo_menu', locale, { bolo: boloOf(currentBolo, locale, tradeFor(workspaceSlug)) })} triggerClass="fact-act">
          {#snippet trigger()}{boloOf(currentBolo, locale, tradeFor(workspaceSlug))}<span class="status-caret" aria-hidden="true">▾</span>{/snippet}
          {#snippet children({ close })}
            {#each bolosOptions as o (o.value)}
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  class="menu__item{o.value === (currentBoloId ?? '') ? ' menu__item--active' : ''}"
                  onclick={() => {
                    close();
                    const next = boloPatch(currentBoloId, o.value);
                    if ('bolo_id' in next) $patchMutation.mutate(next);
                  }}>{o.label}</button
                >
              </li>
            {/each}
            {#if lensOn('books')}
              <li class="menu-separator" role="separator"></li>
              <li role="none">
                <a role="menuitem" class="menu__item" href={booksHref(perf!.project!.id, { boloId: currentBolo!.id })}
                  >{t('record.bolo_in_books', locale)}</a
                >
              </li>
            {/if}
          {/snippet}
        </Menu>
      {:else if lensOn('books')}
        <a class="lenshead__frag" href={booksHref(perf!.project.id, { boloId: currentBolo.id })}>{boloOf(currentBolo, locale, tradeFor(workspaceSlug))}</a>
      {:else}
        {boloOf(currentBolo, locale, tradeFor(workspaceSlug))}
      {/if}
      <ConceptHint concept="bolo" />
    </span>
  {/if}
{/snippet}

{#snippet boloMessage()}
  {t('perf.bolo_helper_short', locale)}
  {#if perf?.project && lensOn('books')}
    <!-- Otra pestaña: la edición a medio escribir no se pierde (Marco, 2026-10-10). -->
    <a href={booksHref(perf.project.id, { newBolo: true, here: booksHere })} target="_blank" rel="noopener"
      >{t('perf.bolo_create_link', locale)}</a
    >
  {/if}
{/snippet}

<!-- «Cambiar de sala…» (ADR-213): only what does not fit a row, the linked
     venue and the directory. The date, the room's name and the city change
     in place on the piece. -->
<Dialog bind:open={dialogOpen} title={t('pass.change_venue_title', locale)} size="m">
  <div class="perf__venue-link">
    <Select id="f-venue-entity" label={t('perf.linked_venue', locale)} bind:value={fVenueId}>
      <option value="">{t('perf.linked_venue_none', locale)}</option>
      {#each venues as vn (vn.id)}
        <option value={vn.id}>{vn.name}{vn.city ? ` — ${vn.city}` : ''}</option>
      {/each}
    </Select>
    <!-- An intent, not an act (ADR-139 p7): the venue is created and linked
         by «Save», with everything else, and «Cancel» leaves nothing behind. -->
    {#if !fVenueId}
      <Checkbox label={t('perf.save_as_venue', locale)} bind:checked={fSaveAsVenue} disabled={!fVenue.trim()} />
    {/if}
    <Button variant="secondary" size="s" disabled={!fVenueId} onclick={openVenueEdit}>
      {t('perf.edit_venue', locale)}
    </Button>
  </div>
  <p class="perf__dialog-hint">{t('perf.linked_venue_hint', locale)}</p>
  {#if perf?.workspace_id}
    <!-- Directorio global de salas: adopt a venue instead of typing it. -->
    <DirectoryPicker workspaceId={perf.workspace_id} {locale} onadopt={onDirectoryAdopt} />
    <p class="perf__dialog-hint">{t('directory.hint', locale)}</p>
  {/if}
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (dialogOpen = false)}>{t('create.cancel', locale)}</Button>
    <Button onclick={saveVenue} loading={$patchMutation.isPending || $promoteVenue.isPending}>{t('edit.save', locale)}</Button>
  {/snippet}
</Dialog>

<!-- «Equipo» (Task 201): hilo de equipo unificado estilo WhatsApp/Telegram. -->
{#if perf}
  <TeamChatSheet
    bind:open={talkOpen}
    performanceId={perf.id}
    {workspaceSlug}
    tz={perf.venue?.timezone ?? workspaceTz ?? viewerTz}
    workspaceTz={workspaceTz ?? viewerTz}
    going={goingPeople}
    highlightMessageId={talkHighlight}
    info={teamInChat ? teamWho : undefined}
    venue={venueChat}
    startTab={talkTab}
    {locale}
  />
{/if}

<!-- «Compartir» (ADR-222, ADR-230): los enlaces de la hoja de ruta y la vista
     previa por rol, sin salir del pase. Quien no puede editar sólo ve la vista
     previa (gestionar enlaces le daría 403). -->
{#if perf}
  <!-- keepsDraft: nothing here is a draft (links act at once, the role is a
       view), so a role picked must not raise the «discard?» guard. -->
  <Dialog
    keepsDraft
    bind:open={shareOpen}
    title={t('pass.share_title', locale)}
    size={sharePreviewing ? 'm' : 's'}
    onclose={() => ((shareView = false), (shareRole = 'full'))}
  >
    {#if shareOpen}
      {#if sharePreviewing}
        {#if canEdit}
          <p class="perf__share-back">
            <button type="button" class="link-arrow" data-testid="pass-share-links" onclick={() => (shareView = false)}>
              {t('pass.share_back', locale)}
            </button>
          </p>
        {/if}
        <RoadsheetPreview {workspaceSlug} {slug} {locale} bind:role={shareRole} />
      {:else}
        <p class="perf__share-hint">{t('pass.share_hint', locale)}</p>
        <RoadsheetShareList {workspaceSlug} {slug} {locale} />
        <div class="perf__share-view">
          <span class="perf__share-view-label">{t('roadsheet.view_as', locale)}</span>
          <Segmented
            options={ROADSHEET_ROLES.map((r) => ({ value: r, label: shareRoleWord(r) }))}
            ariaLabel={t('roadsheet.preview_as', locale)}
            onchange={(r) => ((shareRole = r), (shareView = true))}
            optionTestid={(r) => `pass-share-role-${r}`}
          />
        </div>
      {/if}
    {/if}
  </Dialog>
{/if}

<!-- ADR-087 · § 36: el bolo del que cuelga, elegido desde «Falta» cuando no
     cuelga de ninguno (con uno, se cambia desde su dato en la cabecera). -->
<Dialog bind:open={boloDialogOpen} title={t('perf.bolo', locale)} size="s">
  {#if showBoloSelect}
    <Select label={t('perf.bolo', locale)} options={bolosOptions} bind:value={fBolo} message={boloMessage} />
  {:else if showBoloEmpty}
    <Select
      label={t('perf.bolo', locale)}
      options={[{ value: '', label: t('perf.bolo_empty', locale) }]}
      disabled
      message={boloMessage}
    />
  {/if}
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (boloDialogOpen = false)}>{t('create.cancel', locale)}</Button>
    <Button onclick={saveBolo} loading={$patchMutation.isPending}>{t('edit.save', locale)}</Button>
  {/snippet}
</Dialog>

<VenueEditDialog bind:open={venueEditOpen} venue={editingVenue} workspaceId={perf?.workspace_id ?? ''} />

<Dialog bind:open={confirmCancelOpen} title={t('perf.cancel_title', locale)} size="s">
  <p>
    {t('perf.cancel_body', locale, {
      what: title,
      when: perf ? dayLabel(perf.performed_at, 'short') : '',
    })}
  </p>
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (confirmCancelOpen = false)}>{t('perf.keep', locale)}</Button>
    <Button
      variant="secondary"
      tone="warn"
      onclick={() => {
        confirmCancelOpen = false;
        $patchMutation.mutate({ status: 'cancelled' });
      }}
      loading={$patchMutation.isPending}
    >
      {t('perf.cancel_confirm', locale)}
    </Button>
  {/snippet}
</Dialog>

<Dialog bind:open={confirmDeleteOpen} title={t('perf.delete_title', locale)} size="s">
  <p>
    {t('perf.delete_body', locale, {
      what: title,
      when: perf ? dayLabel(perf.performed_at, 'short') : '',
    })}
  </p>
  <p class="perf__dialog-hint">{t('perf.delete_no_undo', locale)}</p>
  <p class="perf__dialog-hint">{t('perf.delete_hint', locale)}</p>
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (confirmDeleteOpen = false)}>{t('perf.keep', locale)}</Button>
    <Button variant="secondary" tone="warn" onclick={() => $deleteMutation.mutate()} loading={$deleteMutation.isPending}>
      {t('edit.delete', locale)}
    </Button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    .perf--peek {
      flex: 1;
      min-block-size: 0;
      gap: 0;
    }
    /* G5: the pocket's quiet word, under the crumbs. Never amber: without a
       network nothing is wrong, the page is what was kept. */
    .perf__pocket {
      margin: 0 0 var(--space-xs);
      font-size: var(--text-xs);
      color: var(--text-faint);
    }
    .perf__pocket--focus {
      margin: 0;
      padding: var(--space-xs) var(--space-xs) var(--space-s);
      color: var(--surface-focus-faint);
    }
    .perf__pocket-back a {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--touch-target);
    }
    .perf__pocket--miss {
      margin-block: var(--space-l);
      font-size: var(--text-m);
      color: var(--text-muted);
    }
    /* S9: the bolo under the pass, one line, each part a door. */
    /* Each part its own box, apart by the gap: a wrapped line never starts
       with a loose «·» (review B7). */
    .perf__bolo-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      column-gap: var(--space-m);
      margin: 0;
      line-height: 1.6;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .perf__bolo-with {
      white-space: nowrap;
    }
    .perf__bolo-head a {
      display: inline-block;
      min-block-size: var(--touch-target);
      padding-block: var(--space-xs);
      color: var(--text-color);
      text-decoration: none;
    }
    .perf__bolo-head a:hover {
      opacity: 0.75;
    }
    .perf__bolo-eye {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing-loose);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .perf__bolo-line {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs) var(--space-m);
      margin: 0;
      font-size: var(--text-s);
    }
    .perf__bolo-fact {
      display: inline-flex;
      align-items: baseline;
    }


    .perf__dialog-hint {
      font-size: var(--text-xs);
      color: var(--text-faint);
    }


    /* Wraps: at phone width the select was squeezed to its caret by the
       two buttons beside it. */
    .perf__venue-link {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-s) var(--space-m);
      margin-block-start: var(--space-s);
    }
    .perf__venue-link > :global(.field) {
      flex: 1 1 100%;
    }


    /* Al pie: two quiet verbs, the second one in the warning ink. */
    .perf__foot {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-s) var(--space-l);
      margin-block-start: var(--space-l);
      padding-block-start: var(--space-m);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .perf__foot-act {
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-size: var(--text-s);
      color: var(--text-muted);
      text-decoration: none;
      cursor: pointer;
    }
    .perf__foot-act:hover {
      color: var(--text-color);
    }
    .perf__foot-act--warn {
      color: var(--signal-error);
    }

    /* The place, changed in place on the piece. */
    .perf__place-fields {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-s) var(--space-m);
    }
    .perf__place-field {
      display: grid;
      flex: 1 1 10rem;
      gap: var(--space-2xs);
      font-size: var(--text-xs);
      color: var(--surface-focus-muted);
    }
    .perf__place-field--short {
      flex: 0 1 4rem;
    }
    .perf__place-field :global(input) {
      font-size: var(--text-m);
      color: var(--surface-focus-ink);
    }
    .perf__place-linked {
      font-size: var(--text-m);
    }
    .perf__share-hint {
      font-size: var(--text-xs);
      color: var(--text-faint);
      margin-block-end: var(--space-s);
    }

    .perf__share-view {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      margin-block-start: var(--space-m);
    }

    .perf__share-view-label {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--tracking-s);
      color: var(--text-faint);
    }

    .perf__share-back {
      font-size: var(--text-xs);
    }

    .perf__share-back button {
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      color: var(--text-muted);
      cursor: pointer;
    }

    .perf__place-acts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-s);
    }

    /* What hangs on a stop: a line of text and, when there is data, a verb. */
    /* The stop's verbs are words beside its datum (ADR-319), not boxes. */
    .perf__hang-acts {
      display: flex;
      gap: var(--space-s);
    }
    .perf__stop-show {
      font-family: var(--font-display);
      font-size: var(--text-l);
    }
    .perf__stop-link {
      color: var(--text-muted);
    }

    /* P3: the day's trips, one group each, above the running order. */
    .perf__trips {
      display: grid;
      gap: var(--space-s);
      margin-block-end: var(--space-m);
    }
    .perf__stops {
      display: grid;
      gap: var(--space-2xs);
      margin-block-end: var(--space-m);
      padding-block-start: var(--space-s);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .perf__stops-head {
      margin: 0;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      font-weight: 400;
      letter-spacing: var(--tracking-xl);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    /* «Alojamiento: dormís fuera» (Marco, 01-12; ADR-326): a trip of this
       performance sleeps away and no stay is written. A Proposal on the dark
       card: touching it opens the form, nothing is written before. */
    :global(.perf__stay-suggest) {
      margin-block-end: var(--space-s);
      font-size: var(--text-s);
    }
    /* Chronological dark-spine bookends (Ida above; Alojamiento & Vuelta below) */
    .perf__bookend-btn,
    .perf__bookend-item {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      min-inline-size: 0;
      max-inline-size: 100%;
      color: var(--surface-focus-faint);
      font-size: var(--text-xs);
    }
    .perf__bookend-btn {
      appearance: none;
      padding: var(--space-2xs) 0;
      border: 0;
      background: none;
      font: inherit;
      cursor: pointer;
      transition: color var(--transition);
    }
    .perf__bookend-btn:hover:not(:disabled) {
      color: var(--surface-focus-ink);
    }
    .perf__bookend-btn:disabled {
      opacity: 0.45;
      cursor: default;
    }
    .perf__bookend-item--done {
      color: var(--surface-focus-muted);
    }
    .perf__bookend-link {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: inherit;
      text-decoration: none;
    }
    .perf__bookend-link:hover {
      color: var(--surface-focus-ink);
    }
    .perf__bookend-ico {
      inline-size: 0.85rem;
      block-size: 0.85rem;
      flex: none;
      stroke: currentColor;
      fill: none;
      stroke-width: 1.6;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .perf__bookend-duo {
      fill: currentColor;
      fill-opacity: 0.16;
    }

    /* Dossier Sereno (5++): single calm anti-cascade attention bar above Equipo */
    .perf__attn {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) solid color-mix(in oklch, var(--signal-urgent) 22%, var(--border-color-light));
      border-radius: var(--radius-m);
      background: var(--signal-urgent-wash);
      color: var(--signal-urgent-ink);
      font-size: var(--text-xs);
    }
    .perf__attn--single {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
    }
    .perf__attn-head,
    .perf__attn-text {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      font-weight: 500;
      min-inline-size: 0;
    }
    .perf__attn-dot {
      inline-size: 0.4rem;
      block-size: 0.4rem;
      border-radius: var(--radius-circle);
      background: var(--signal-urgent);
      flex: none;
    }
    .perf__attn-chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2xs);
    }
    .perf__attn-chip {
      appearance: none;
      display: inline-flex;
      align-items: center;
      min-block-size: 1.65rem;
      padding: 0 var(--space-s);
      border: var(--line-hairline) solid color-mix(in oklch, var(--signal-urgent) 26%, var(--border-color-light));
      border-radius: var(--radius-circle);
      background: var(--bg-ultra-light);
      color: var(--signal-urgent-ink);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      text-decoration: none;
      white-space: nowrap;
      cursor: pointer;
      transition: background var(--transition);
    }
    @media (hover: hover) {
      .perf__attn-chip:hover {
        background: var(--bg);
        text-decoration: none;
      }
    }

    /* Dossier Sereno (5++): unified white card for «Equipo de este bolo» + chat */
    .perf__team-card {
      padding: 0;
      gap: 0;
      background: var(--bg-ultra-light);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
      overflow: hidden;
    }
    .perf__team-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      padding: var(--space-s) var(--space-m);
    }
    .perf__team-head:has(+ .perf__team-body) {
      padding-block-end: var(--space-xs);
    }
    .perf__team-title {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      margin: 0;
      font-family: var(--font-sans);
      font-size: var(--text-xs);
      font-weight: 600;
      color: var(--text-muted);
    }
    .perf__team-ico {
      inline-size: 0.9rem;
      block-size: 0.9rem;
      flex: none;
      stroke: currentColor;
      fill: none;
      stroke-width: 1.6;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .perf__team-duo {
      fill: currentColor;
      fill-opacity: 0.14;
    }
    .perf__team-add {
      appearance: none;
      display: inline-flex;
      align-items: center;
      min-block-size: 1.65rem;
      padding: 0 var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: var(--bg);
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      cursor: pointer;
      transition: background var(--transition), color var(--transition), border-color var(--transition);
    }
    @media (hover: hover) {
      .perf__team-add:hover {
        background: var(--bg-box-hover);
        border-color: var(--border-color-dark);
        color: var(--heading-color);
      }
    }
    .perf__team-body {
      padding: 0 var(--space-m) var(--space-s);
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .perf__team-notes {
      display: flex;
      flex-direction: column;
    }
    .perf__team-chat {
      padding: var(--space-xs) var(--space-m);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      background: color-mix(in oklch, var(--bg) 42%, var(--bg-ultra-light));
    }
    /* ADR-344 § 8: in the chat's Info the team takes the panel's own margins. */
    :global(.group__info-section > .perf__team-head),
    :global(.group__info-section > .perf__team-body) {
      padding-inline: 0;
    }
    /* ADR-243: trips of other days in a quiet line above pass-stops. */
    .perf__other-trips {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      margin: 0 0 var(--space-s);
      padding: 0;
      list-style: none;
    }
    .perf__other-trip {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-xs);
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .perf__other-trip-link {
      color: var(--text-color);
      text-decoration: none;
    }
    .perf__other-trip-link:hover {
      opacity: 0.75;
    }
    .perf__other-trip-hint {
      font-size: var(--text-xs);
      color: var(--text-faint);
    }

    .perf__section {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }



    .perf__people li,
    .perf__dates li,
    .perf__assets li {
      display: flex;
      gap: var(--space-m);
      align-items: baseline;
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }

    .perf__person-role,
    .perf__date-kind,
    .perf__asset-dir {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--tracking-s);
      color: var(--text-faint);
      min-inline-size: var(--record-label-inline);
    }

    .perf__person-name,
    .perf__date-title,
    .perf__asset-kind {
      font-size: var(--text-s);
      color: var(--text-color);
    }

    .perf__person-note {
      display: block;
      font-size: var(--text-xs);
      color: var(--text-faint);
    }

    .perf__date-when {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
      min-inline-size: 4rem;
    }


  }
  @layer components {
    .perf__outdoor {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs) var(--space-s);
    }

    .perf__outdoor-hint {
      flex-basis: 100%;
      color: var(--text-muted);
      font-size: var(--text-s);
    }
  }
  /* 217 in the sheet: the switch and the sun stand apart from the card above. */
  .perf__sheet-sun {
    display: grid;
    gap: var(--space-l);
    margin-block-start: var(--space-l);
  }
</style>
