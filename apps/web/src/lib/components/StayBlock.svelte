<script lang="ts" module>
  import type { Stay } from '$lib/stay';
  import { fetchJSON } from '$lib/api';

  /** The project's hotels that touch a day: one key for the record, the trip and Hoy's piece. */
  export function staysOfDayQuery(projectId: string, dayIso: string) {
    return {
      queryKey: ['stays', 'day', projectId, dayIso] as const,
      staleTime: 5 * 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: Stay[] }>(`/api/stays?project_ids=${projectId}&from=${dayIso}&to=${dayIso}`, signal),
    };
  }
</script>

<script lang="ts">
  /**
   * THE HOTEL OF A DAY (H2, ADR-270 · Propuesta 1 + structured detail chips):
   *   - Unified search-or-type hotel input (no duplicate Buscar + Hotel fields,
   *     no native browser validation popup). Typing queries `/api/maps/hotel`
   *     (extensible to Booking/Airbnb providers) and shows blue `h·` proposals;
   *     picking one collapses address/city/phone into a verified compact card.
   *   - Unified Airbnb-style date strip («Entrada → Salida», both clickable as
   *     date pickers) synced bidirectionally with the «− 1 noche +» stepper.
   *   - Single-accordion progressive detail chips with structured controls:
   *     Habitaciones (Individual / Doble / Triple steppers + optional text),
   *     Quién paga (La sala / Compañía / Cada uno / Otro…), Horarios (quick
   *     presets + exact time), Notas, and Dirección (manual mode).
   */
  import { tick, untrack } from 'svelte';
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import HourMark from '$lib/components/HourMark.svelte';
  import MapLink from '$lib/components/MapLink.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import SavedLine from '$lib/components/SavedLine.svelte';
  import { savedMark } from '$lib/saved-mark.svelte';
  import { mutateJSON } from '$lib/api';
  import { hourMark, localeDayMonth } from '$lib/datetime';
  import { LOCALE_TAG, t, type Locale } from '$lib/i18n';
  import { telHref } from '$lib/ahora';
  import {
    formatStayRooms,
    parseStayRooms,
    stayClock,
    stayDayPlus,
    stayMapParts,
    stayNights,
    type StayRoomLabels,
    type StayRoomsBreakdown,
  } from '$lib/stay';
  import { reveal } from '$lib/reveal';
  import type { HotelCandidate } from '$lib/hotel-lookup';

  interface Props {
    projectId: string;
    dayIso: string;
    /** Where a new stay hangs. */
    performanceId?: string | null;
    dateId?: string | null;
    /** The town a new stay starts in (the venue's, the trip's end). */
    city?: string | null;
    country?: string | null;
    canEdit?: boolean;
    /** Smaller, for a stop of the running order. */
    compact?: boolean;
    /** Rendered inside the dark grown card (e.g. a timeline drawer). */
    dark?: boolean;
    /** The space, for hotel proposals on a stay (task 198); without it, manual entry. */
    workspaceId?: string | null;
    /** Opened on purpose («+ Alojamiento», «Buscar»): the add form opens on mount, on its search. */
    autoOpen?: boolean;
    /** The add form closed with no stay written: whoever opened the block may fold it again. */
    onempty?: () => void;
    locale: Locale;
  }

  let {
    projectId,
    dayIso,
    performanceId = null,
    dateId = null,
    city = null,
    country = null,
    canEdit = false,
    compact = false,
    dark = false,
    workspaceId = null,
    autoOpen = false,
    onempty,
    locale,
  }: Props = $props();

  const queryClient = useQueryClient();
  const query = createQuery(ownedStore(() => ({ ...staysOfDayQuery(projectId, dayIso), enabled: Boolean(projectId && dayIso) })));
  let stays = $derived($query.data?.items ?? []);

  type DetailPanel = 'rooms' | 'paid' | 'times' | 'notes' | 'address';
  const IN_PRESETS = ['14:00', '15:00', '16:00'] as const;
  const OUT_PRESETS = ['10:00', '11:00', '12:00'] as const;

  let roomLabels = $derived<StayRoomLabels>({
    singleOne: t('stay.room_single_one', locale),
    singleMany: t('stay.room_single_many', locale),
    doubleOne: t('stay.room_double_one', locale),
    doubleMany: t('stay.room_double_many', locale),
    tripleOne: t('stay.room_triple_one', locale),
    tripleMany: t('stay.room_triple_many', locale),
  });
  let payerPresets = $derived([
    t('stay.payer_venue', locale),
    t('stay.payer_company', locale),
    t('stay.payer_self', locale),
  ]);

  /** null closed, 'new' the add form, else the stay being edited. */
  let editing = $state<'new' | string | null>(null);
  let f = $state({ name: '', address: '', city: '', phone: '', paid_by: '', notes: '', check_in: '', nights: 1, in_time: '', out_time: '' });
  let rooms = $state<StayRoomsBreakdown>({ single: 0, double: 0, triple: 0, other: '' });

  /** Progressive UI state: at most ONE detail sub-panel open at a time. */
  let picked = $state(false);
  let activeDetail = $state<DetailPanel | null>(null);
  let paidOtherOpen = $state(false);

  let roomsText = $derived(formatStayRooms(rooms, roomLabels));

  function open(s: Stay | null) {
    f = s
      ? {
          name: s.name,
          address: s.address ?? '',
          city: s.city ?? '',
          phone: s.phone ?? '',
          paid_by: s.paid_by ?? '',
          notes: s.notes ?? '',
          check_in: s.check_in,
          nights: stayNights(s),
          in_time: stayClock(s.check_in_time) ?? '',
          out_time: stayClock(s.check_out_time) ?? '',
        }
      : { name: '', address: '', city: city ?? '', phone: '', paid_by: '', notes: '', check_in: dayIso, nights: 1, in_time: '', out_time: '' };
    rooms = parseStayRooms(s?.rooms);
    editing = s ? s.id : 'new';
    picked = Boolean(s && (s.address || s.phone));
    activeDetail = null;
    paidOtherOpen = Boolean(s?.paid_by?.trim() && !payerPresets.includes(s.paid_by.trim()));
    clearLookup();
  }

  function toggleDetail(panel: DetailPanel) {
    activeDetail = activeDetail === panel ? null : panel;
  }

  function bumpRoom(kind: 'single' | 'double' | 'triple', delta: number) {
    rooms[kind] = Math.max(0, Math.min(40, rooms[kind] + delta));
  }

  function pickPayer(val: string) {
    if (f.paid_by.trim() === val && !paidOtherOpen) {
      f.paid_by = '';
      return;
    }
    paidOtherOpen = false;
    f.paid_by = val;
  }

  function openOtherPayer() {
    if (paidOtherOpen) {
      paidOtherOpen = false;
      if (!payerPresets.includes(f.paid_by.trim())) f.paid_by = '';
      return;
    }
    paidOtherOpen = true;
    if (payerPresets.includes(f.paid_by.trim())) f.paid_by = '';
  }

  /* UNIFIED SEARCH & PROPOSALS (Geoapify / Google Places; extensible to Booking / Airbnb):
     typing in the single hotel field updates `f.name` directly and queries
     `/api/maps/hotel` after a short pause. Picking a result collapses the
     hotel metadata into a verified card; typing freehand always saves cleanly
     with zero browser validation traps. */
  let found = $state<HotelCandidate[]>([]);
  let searching = $state(false);
  let nameInput = $state<HTMLInputElement | null>(null);
  let incNightsBtn = $state<HTMLButtonElement | null>(null);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inflight: AbortController | null = null;

  function clearLookup() {
    if (timer) clearTimeout(timer);
    timer = null;
    inflight?.abort();
    inflight = null;
    found = [];
    searching = false;
  }

  function onQueryInput() {
    if (timer) clearTimeout(timer);
    inflight?.abort();
    inflight = null;
    const q = f.name.trim();
    if (q.length < 2 || !workspaceId) {
      found = [];
      searching = false;
      return;
    }
    searching = true;
    timer = setTimeout(() => {
      timer = null;
      const ctrl = new AbortController();
      inflight = ctrl;
      const params = new URLSearchParams({ workspace_id: workspaceId ?? '', q: q.slice(0, 160), lang: locale });
      if (f.city.trim()) params.set('city', f.city.trim());
      fetchJSON<{ items: HotelCandidate[] }>(`/api/maps/hotel?${params}`, ctrl.signal)
        .then((res) => {
          if (inflight === ctrl) found = res.items ?? [];
        })
        .catch(() => {
          if (inflight === ctrl) found = [];
        })
        .finally(() => {
          if (inflight === ctrl) {
            inflight = null;
            searching = false;
          }
        });
    }, 240);
  }

  let pickedCountry = $state<string | null>(null);

  function apply(c: HotelCandidate) {
    f.name = c.name.slice(0, 200);
    f.address = (c.address ?? '').slice(0, 300);
    f.city = (c.city ?? f.city).slice(0, 120);
    f.phone = (c.phone ?? '').slice(0, 40);
    pickedCountry = c.country && /^[A-Za-z]{2}$/.test(c.country) ? c.country.toUpperCase() : null;
    picked = true;
    if (activeDetail === 'address') activeDetail = null;
    clearLookup();
    void tick().then(() => incNightsBtn?.focus());
  }

  function useTypedName() {
    clearLookup();
    void tick().then(() => incNightsBtn?.focus());
  }

  function changeHotel() {
    picked = false;
    if (activeDetail === 'address') activeDetail = null;
    clearLookup();
    void tick().then(() => {
      nameInput?.focus();
      nameInput?.select();
    });
  }

  function bumpNights(delta: number) {
    f.nights = Math.max(1, Math.min(60, Math.round(Number(f.nights) || 1) + delta));
  }

  function onCheckOutChange(nextOut: string) {
    if (!nextOut || !/^\d{4}-\d{2}-\d{2}$/.test(nextOut)) return;
    if (nextOut <= checkInIso) {
      f.nights = 1;
      return;
    }
    const diff = stayNights({ check_in: checkInIso, check_out: nextOut });
    f.nights = Math.max(1, Math.min(60, diff));
  }

  $effect(() => () => {
    if (timer) clearTimeout(timer);
    inflight?.abort();
  });

  /* Asked for (`autoOpen`): once, the add form and the cursor in its search. */
  let autoOpened = false;
  $effect(() => {
    if (!autoOpen || !canEdit || autoOpened) return;
    autoOpened = true;
    untrack(() => open(null));
    void tick().then(() => nameInput?.focus({ preventScroll: true }));
  });

  function cancel() {
    const wasNew = editing === 'new';
    clearLookup();
    pickedCountry = null;
    editing = null;
    if (wasNew && stays.length === 0) onempty?.();
  }

  /* The road sheet carries the stays too (`ahora-roadsheet`): it reads again. */
  const changed = () => {
    void queryClient.invalidateQueries({ queryKey: ['stays'] });
    void queryClient.invalidateQueries({ queryKey: ['ahora-roadsheet'] });
  };
  /* SAVED IN ITS ROW (ADR-307): over the sheet a toast would sit under the
     modal; «Guardado · Deshacer» says it here for ten seconds without moving
     the row height (sits inline on Line 1 of the saved stay). */
  const saved = savedMark();
  let savedForId = $state<string | null>(null);
  const fail = (err: unknown) => addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) });

  const save = createMutation({
    mutationFn: () => {
      const nights = Math.max(1, Math.min(60, Math.round(Number(f.nights) || 1)));
      const body = {
        name: f.name.trim(),
        address: f.address.trim() || null,
        city: f.city.trim() || null,
        phone: f.phone.trim() || null,
        rooms: roomsText.trim().slice(0, 300) || null,
        paid_by: f.paid_by.trim() || null,
        notes: f.notes.trim() || null,
        check_in: f.check_in || dayIso,
        check_out: stayDayPlus(f.check_in || dayIso, nights),
        check_in_time: f.in_time || null,
        check_out_time: f.out_time || null,
      };
      if (editing === 'new') {
        const iso = pickedCountry ?? (country && /^[A-Za-z]{2}$/.test(country) ? country.toUpperCase() : null);
        return mutateJSON<{ stay?: Stay }>('POST', '/api/stays', {
          ...body,
          project_id: projectId,
          performance_id: performanceId,
          date_id: dateId,
          ...(iso ? { country: iso } : {}),
        });
      }
      return mutateJSON<{ stay?: Stay }>('PATCH', `/api/stays/${editing}`, body);
    },
    onMutate: () => ({ before: editing === 'new' ? null : (stays.find((s) => s.id === editing) ?? null) }),
    onSuccess: (res, _v, ctx) => {
      const targetId = res?.stay?.id ?? (editing && editing !== 'new' ? editing : null);
      savedForId = targetId;
      changed();
      editing = null;
      const before = ctx?.before ?? null;
      const madeId = res?.stay?.id ?? null;
      saved.mark(
        before
          ? () =>
              void mutateJSON('PATCH', `/api/stays/${before.id}`, {
                name: before.name,
                address: before.address,
                city: before.city,
                phone: before.phone,
                rooms: before.rooms,
                paid_by: before.paid_by,
                notes: before.notes,
                check_in: before.check_in,
                check_out: before.check_out,
                check_in_time: before.check_in_time,
                check_out_time: before.check_out_time,
              }).then(changed, fail)
          : madeId
            ? () => $remove.mutate(madeId)
            : undefined,
      );
    },
    onError: fail,
  });

  const remove = createMutation({
    mutationFn: (id: string) => mutateJSON('DELETE', `/api/stays/${id}`),
    onSuccess: () => {
      changed();
      editing = null;
    },
    onError: fail,
  });

  const day = (iso: string) => localeDayMonth(iso, LOCALE_TAG[locale]);

  /** Line 1 headline: «Hotel · Ciudad» when street address exists and city isn't already in the name. */
  function stayHeadline(s: Stay): string {
    const cityTrim = s.city?.trim() ?? '';
    if (s.address?.trim() && cityTrim && !s.name.toLowerCase().includes(cityTrim.toLowerCase())) {
      return `${s.name} · ${cityTrim}`;
    }
    return s.name;
  }

  /** Line 2 map link label: street address when present, else city. */
  function stayAddrLabel(s: Stay): string | null {
    return s.address?.trim() || s.city?.trim() || null;
  }

  /** Line 2 quiet facts after the address: check-in time if set, plus nights/dates ONLY when non-default (>1 night or check-in ≠ show day). */
  function stayMetaRest(s: Stay): string | null {
    const parts: string[] = [];
    if (s.check_in_time) {
      parts.push(t('stay.check_in_at', locale, { time: hourMark(s.check_in_time) }));
    }
    const n = stayNights(s);
    if (s.check_in !== dayIso) {
      parts.push(`${day(s.check_in)} → ${day(s.check_out)}`);
    } else if (n > 1) {
      parts.push(t('stay.nights_n', locale, { n }));
    }
    return parts.length ? parts.join(' · ') : null;
  }

  let checkInIso = $derived(f.check_in || dayIso);
  let safeNights = $derived(Math.max(1, Math.min(60, Math.round(Number(f.nights) || 1))));
  let checkOutIso = $derived(stayDayPlus(checkInIso, safeNights));
  let timesSummary = $derived(
    [
      f.in_time ? t('stay.check_in_at', locale, { time: hourMark(f.in_time) }) : null,
      f.out_time ? t('stay.check_out_at', locale, { time: hourMark(f.out_time) }) : null,
    ]
      .filter(Boolean)
      .join(' · '),
  );
  let hasManualAddress = $derived(Boolean(f.address.trim() || f.phone.trim()));
  let pickedMeta = $derived(
    [
      f.address.trim()
        ? [f.address.trim(), f.city.trim() && !f.address.includes(f.city.trim()) ? f.city.trim() : null].filter(Boolean).join(', ')
        : f.city.trim() || null,
      f.phone.trim() || null,
    ]
      .filter(Boolean)
      .join(' · '),
  );
  let savedInlineOnStay = $derived(Boolean(savedForId && stays.some((s) => s.id === savedForId)));
</script>

<div class="stay" class:stay--compact={compact} class:stay--dark={dark} data-testid="stay-block">
  {#each stays as s (s.id)}
    {#if editing === s.id}
      {@render form()}
    {:else}
      {@const addrLabel = stayAddrLabel(s)}
      {@const metaRest = stayMetaRest(s)}
      <div class="stay__one" class:stay__one--edit={canEdit} data-testid="stay-row">
        <div class="stay__head">
          {#if canEdit}
            <button type="button" class="stay__open" onclick={() => open(s)}>{stayHeadline(s)}</button>
          {:else}
            <span class="stay__name">{stayHeadline(s)}</span>
          {/if}
          {#if savedForId === s.id}
            <span class="stay__saved-slot"><SavedLine {saved} {locale} testid="stay-saved" /></span>
          {/if}
        </div>
        {#if addrLabel || metaRest}
          <div class="stay__meta">
            {#if addrLabel}
              <MapLink class="stay__map-link" parts={stayMapParts(s)} changeIn="settings" testid="stay-map"
                >{addrLabel} <span class="stay__arrow" aria-hidden="true">↗</span></MapLink
              >
            {/if}
            {#if addrLabel && metaRest}<span class="stay__sep" aria-hidden="true">·</span>{/if}
            {#if metaRest}<span class="stay__meta-rest">{metaRest}</span>{/if}
          </div>
        {/if}
      </div>
    {/if}
  {/each}

  {#if !savedInlineOnStay}
    <SavedLine {saved} {locale} testid="stay-saved" />
  {/if}
  {#if editing === 'new'}
    {@render form()}
  {:else if canEdit && editing === null && stays.length === 0}
    <button type="button" class="stay__add" onclick={() => open(null)} data-testid="stay-add">{t('stay.add', locale)}</button>
  {:else if stays.length === 0 && !canEdit && $query.isSuccess}
    <span class="stay__line stay__line--muted">{t('stay.none', locale)}</span>
  {/if}
</div>

{#snippet form()}
  <form
    class="stay__form"
    novalidate
    data-testid="stay-form"
    {@attach reveal}
    onsubmit={(e) => {
      e.preventDefault();
      if (f.name.trim()) $save.mutate();
      else nameInput?.focus();
    }}
  >
    <!-- 1 · Unified hotel search / verified hotel card -->
    {#if picked}
      <div class="stay__picked" data-testid="stay-picked">
        <div class="stay__picked-info">
          <span class="stay__picked-name">{f.name}</span>
          {#if pickedMeta}<span class="stay__picked-sub">{pickedMeta}</span>{/if}
        </div>
        <span class="stay__picked-acts">
          {#if f.phone.trim()}<a class="stay__link hit" href={telHref(f.phone)}>{t('stay.call', locale)}</a>{/if}
          <button type="button" class="stay__link hit" onclick={changeHotel}>{t('stay.change', locale)}</button>
          <button type="button" class="stay__link hit" onclick={() => toggleDetail('address')}>{t('stay.edit_details', locale)}</button>
        </span>
      </div>
    {:else}
      <div class="stay__search-block">
        <div class="stay__search">
          <svg class="stay__search-ico" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            type="text"
            class="stay__search-in"
            bind:value={f.name}
            bind:this={nameInput}
            oninput={onQueryInput}
            onkeydown={(e) => {
              if (e.key === 'Escape' && found.length > 0) {
                e.preventDefault();
                e.stopPropagation();
                clearLookup();
              }
            }}
            maxlength="200"
            autocomplete="off"
            spellcheck="false"
            aria-label={t('stay.lookup_label', locale)}
            placeholder={workspaceId ? t('stay.lookup_placeholder', locale) : t('stay.name_placeholder', locale)}
            data-testid="stay-name"
          />
          {#if f.city.trim()}
            <span class="stay__city-pill">{f.city.trim()}</span>
          {/if}
        </div>

        {#if found.length > 0}
          <div class="stay__proposals" data-testid="stay-lookup-results">
            <span class="stay__proposals-head">
              <HourMark size={12} />
              <span>{t('stay.lookup_proposal', locale)}{#if f.city.trim()}{' · '}{f.city.trim()}{/if}</span>
            </span>
            <ul class="stay__proposal-list" role="list">
              {#each found as c, i (`${c.name}|${c.city}|${i}`)}
                <li data-testid="stay-lookup-item">
                  <button type="button" class="stay__proposal-row" onclick={() => apply(c)} data-testid="stay-lookup-apply">
                    <span class="stay__proposal-text">
                      <span class="stay__proposal-name">{c.name}</span>
                      {#if c.address || c.city || c.phone}
                        <span class="stay__proposal-line"
                          >{[c.address, c.city && c.address?.includes(c.city) ? null : c.city, c.phone].filter(Boolean).join(' · ')}</span
                        >
                      {/if}
                    </span>
                    <span class="stay__proposal-act">{t('stay.lookup_apply', locale)}</span>
                  </button>
                </li>
              {/each}
              {#if f.name.trim()}
                <li>
                  <button type="button" class="stay__proposal-row stay__proposal-row--manual" onclick={useTypedName}>
                    <span>+ {t('stay.use_manual', locale, { name: f.name.trim() })}</span>
                  </button>
                </li>
              {/if}
            </ul>
          </div>
        {:else if searching}
          <span class="stay__searching" aria-live="polite">
            <HourMark size={12} />
            <span>{t('stay.lookup_searching', locale)}</span>
          </span>
        {/if}
      </div>
    {/if}

    <!-- 2 · Unified Airbnb-style Date + Nights Strip (both dates clickable + stepper) -->
    <div class="stay__strip">
      <div class="stay__dates">
        <label class="stay__date-btn">
          <span class="stay__date-kicker">{t('stay.check_in', locale)}</span>
          <span class="stay__date-val">{day(checkInIso)}</span>
          <input type="date" class="stay__date-native" bind:value={f.check_in} aria-label={t('stay.check_in', locale)} />
        </label>
        <span class="stay__date-arrow" aria-hidden="true">→</span>
        <label class="stay__date-btn">
          <span class="stay__date-kicker">{t('stay.check_out', locale)}</span>
          <span class="stay__date-val">{day(checkOutIso)}</span>
          <input
            type="date"
            class="stay__date-native"
            value={checkOutIso}
            min={stayDayPlus(checkInIso, 1)}
            max={stayDayPlus(checkInIso, 60)}
            aria-label={t('stay.check_out', locale)}
            onchange={(e) => onCheckOutChange(e.currentTarget.value)}
            data-testid="stay-check-out"
          />
        </label>
      </div>
      <div class="stay__stepper" role="group" aria-label={t('stay.nights', locale)}>
        <button
          type="button"
          class="stay__step-btn"
          disabled={safeNights <= 1}
          aria-label={t('stay.fewer_nights', locale)}
          onclick={() => bumpNights(-1)}>−</button
        >
        <span class="stay__step-val" data-testid="stay-nights">{t(safeNights === 1 ? 'stay.nights_one' : 'stay.nights_n', locale, { n: safeNights })}</span>
        <button
          type="button"
          class="stay__step-btn"
          bind:this={incNightsBtn}
          disabled={safeNights >= 60}
          aria-label={t('stay.more_nights', locale)}
          onclick={() => bumpNights(1)}>+</button
        >
      </div>
    </div>

    <!-- 3 · Progressive optional detail chips (live summaries, 1 panel open at a time) -->
    <div class="stay__chips">
      <button
        type="button"
        class="stay__chip"
        class:stay__chip--on={activeDetail === 'rooms'}
        class:stay__chip--filled={Boolean(roomsText)}
        aria-expanded={activeDetail === 'rooms'}
        onclick={() => toggleDetail('rooms')}
      >{roomsText || `+ ${t('stay.rooms', locale)}`}</button>

      <button
        type="button"
        class="stay__chip"
        class:stay__chip--on={activeDetail === 'paid'}
        class:stay__chip--filled={Boolean(f.paid_by.trim())}
        aria-expanded={activeDetail === 'paid'}
        onclick={() => toggleDetail('paid')}
      >{f.paid_by.trim() || `+ ${t('stay.paid_by', locale)}`}</button>

      <button
        type="button"
        class="stay__chip"
        class:stay__chip--on={activeDetail === 'times'}
        class:stay__chip--filled={Boolean(timesSummary)}
        aria-expanded={activeDetail === 'times'}
        onclick={() => toggleDetail('times')}
      >{timesSummary || `+ ${t('stay.times', locale)}`}</button>

      <button
        type="button"
        class="stay__chip"
        class:stay__chip--on={activeDetail === 'notes'}
        class:stay__chip--filled={Boolean(f.notes.trim())}
        aria-expanded={activeDetail === 'notes'}
        onclick={() => toggleDetail('notes')}
      >{f.notes.trim() ? t('stay.notes', locale) : `+ ${t('stay.notes', locale)}`}</button>

      {#if !picked}
        <button
          type="button"
          class="stay__chip"
          class:stay__chip--on={activeDetail === 'address'}
          class:stay__chip--filled={hasManualAddress}
          aria-expanded={activeDetail === 'address'}
          onclick={() => toggleDetail('address')}
        >{hasManualAddress ? t('stay.address', locale) : `+ ${t('stay.address', locale)}`}</button>
      {/if}
    </div>

    <!-- Active detail sub-panel (at most one mounted at a time) -->
    {#if activeDetail === 'rooms'}
      <div class="stay__subpanel" data-testid="stay-panel-rooms">
        <div class="stay__sub-head">
          <span>{t('stay.rooms', locale)}</span>
          {#if roomsText}<span class="stay__sub-preview">{roomsText}</span>{/if}
        </div>
        <div class="stay__room-row">
          <div class="stay__room-meta">
            <span class="stay__room-name">{t('stay.room_single', locale)}</span>
            <span class="stay__room-hint">{t('stay.room_single_hint', locale)}</span>
          </div>
          <div class="stay__stepper">
            <button type="button" class="stay__step-btn" disabled={rooms.single <= 0} aria-label={`${t('stay.room_single', locale)} −`} onclick={() => bumpRoom('single', -1)}>−</button>
            <span class="stay__room-count">{rooms.single}</span>
            <button type="button" class="stay__step-btn" disabled={rooms.single >= 40} aria-label={`${t('stay.room_single', locale)} +`} onclick={() => bumpRoom('single', 1)}>+</button>
          </div>
        </div>
        <div class="stay__room-row">
          <div class="stay__room-meta">
            <span class="stay__room-name">{t('stay.room_double', locale)}</span>
            <span class="stay__room-hint">{t('stay.room_double_hint', locale)}</span>
          </div>
          <div class="stay__stepper">
            <button type="button" class="stay__step-btn" disabled={rooms.double <= 0} aria-label={`${t('stay.room_double', locale)} −`} onclick={() => bumpRoom('double', -1)}>−</button>
            <span class="stay__room-count">{rooms.double}</span>
            <button type="button" class="stay__step-btn" disabled={rooms.double >= 40} aria-label={`${t('stay.room_double', locale)} +`} onclick={() => bumpRoom('double', 1)}>+</button>
          </div>
        </div>
        <div class="stay__room-row">
          <div class="stay__room-meta">
            <span class="stay__room-name">{t('stay.room_triple', locale)}</span>
            <span class="stay__room-hint">{t('stay.room_triple_hint', locale)}</span>
          </div>
          <div class="stay__stepper">
            <button type="button" class="stay__step-btn" disabled={rooms.triple <= 0} aria-label={`${t('stay.room_triple', locale)} −`} onclick={() => bumpRoom('triple', -1)}>−</button>
            <span class="stay__room-count">{rooms.triple}</span>
            <button type="button" class="stay__step-btn" disabled={rooms.triple >= 40} aria-label={`${t('stay.room_triple', locale)} +`} onclick={() => bumpRoom('triple', 1)}>+</button>
          </div>
        </div>
        <input
          type="text"
          class="stay__mini-in"
          bind:value={rooms.other}
          maxlength="200"
          aria-label={t('stay.rooms', locale)}
          placeholder={t('stay.room_other_ph', locale)}
          data-testid="stay-rooms"
        />
      </div>
    {:else if activeDetail === 'paid'}
      <div class="stay__subpanel" data-testid="stay-panel-paid">
        <div class="stay__sub-head"><span>{t('stay.paid_by', locale)}</span></div>
        <div class="stay__presets">
          {#each payerPresets as preset (preset)}
            <button
              type="button"
              class="stay__preset"
              class:stay__preset--on={!paidOtherOpen && f.paid_by.trim() === preset}
              onclick={() => pickPayer(preset)}
            >{preset}</button>
          {/each}
          <button
            type="button"
            class="stay__preset"
            class:stay__preset--on={paidOtherOpen}
            onclick={openOtherPayer}
          >{t('stay.payer_other', locale)}</button>
        </div>
        {#if paidOtherOpen}
          <input
            type="text"
            class="stay__mini-in"
            bind:value={f.paid_by}
            maxlength="200"
            aria-label={t('stay.paid_by', locale)}
            placeholder={t('stay.paid_by_placeholder', locale)}
            data-testid="stay-paid-by"
          />
        {/if}
      </div>
    {:else if activeDetail === 'times'}
      <div class="stay__subpanel" data-testid="stay-panel-times">
        <div class="stay__time-grid">
          <div class="stay__time-col">
            <span class="stay__field-lbl">{t('stay.in_time', locale)}</span>
            <div class="stay__presets">
              {#each IN_PRESETS as hh (hh)}
                <button
                  type="button"
                  class="stay__preset stay__preset--sm"
                  class:stay__preset--on={f.in_time === hh}
                  onclick={() => (f.in_time = f.in_time === hh ? '' : hh)}
                >{hourMark(hh)}</button>
              {/each}
            </div>
            <input type="time" class="stay__mini-in" bind:value={f.in_time} aria-label={t('stay.in_time', locale)} />
          </div>
          <div class="stay__time-col">
            <span class="stay__field-lbl">{t('stay.out_time', locale)}</span>
            <div class="stay__presets">
              {#each OUT_PRESETS as hh (hh)}
                <button
                  type="button"
                  class="stay__preset stay__preset--sm"
                  class:stay__preset--on={f.out_time === hh}
                  onclick={() => (f.out_time = f.out_time === hh ? '' : hh)}
                >{hourMark(hh)}</button>
              {/each}
            </div>
            <input type="time" class="stay__mini-in" bind:value={f.out_time} aria-label={t('stay.out_time', locale)} />
          </div>
        </div>
      </div>
    {:else if activeDetail === 'notes'}
      <div class="stay__subpanel" data-testid="stay-panel-notes">
        <div class="stay__sub-head"><span>{t('stay.notes', locale)}</span></div>
        <input
          type="text"
          class="stay__mini-in"
          bind:value={f.notes}
          maxlength="1000"
          aria-label={t('stay.notes', locale)}
          placeholder={t('stay.notes_ph', locale)}
        />
      </div>
    {:else if activeDetail === 'address'}
      <div class="stay__subpanel" data-testid="stay-panel-address">
        <div class="stay__sub-head"><span>{t('stay.address', locale)}</span></div>
        <div class="stay__extra-grid">
          {#if picked}
            <label class="stay__field stay__field--wide"
              ><span>{t('stay.name', locale)}</span><input type="text" bind:value={f.name} maxlength="200" placeholder={t('stay.name_placeholder', locale)} data-testid="stay-name" /></label
            >
          {/if}
          <label class="stay__field stay__field--wide"
            ><span>{t('stay.address', locale)}</span><input type="text" bind:value={f.address} maxlength="300" placeholder={t('stay.address_placeholder', locale)} data-testid="stay-address" /></label
          >
          <label class="stay__field"><span>{t('create.city', locale)}</span><input type="text" bind:value={f.city} maxlength="120" /></label>
          <label class="stay__field"><span>{t('stay.phone', locale)}</span><input type="tel" inputmode="tel" bind:value={f.phone} maxlength="40" /></label>
        </div>
      </div>
    {/if}

    <!-- 4 · Calm cancel + high-contrast primary Save -->
    <div class="stay__form-acts">
      <div class="stay__form-acts-start">
        <button type="button" class="stay__cancel hit" onclick={cancel}>{t('create.cancel', locale)}</button>
        {#if editing && editing !== 'new'}
          {@const id = editing}
          <button type="button" class="stay__cancel hit" onclick={() => open(null)} data-testid="stay-add">{t('stay.add_another', locale)}</button>
          <button type="button" class="stay__cancel stay__cancel--rm hit" disabled={$remove.isPending} onclick={() => $remove.mutate(id)}
            >{t('stay.remove', locale)}</button
          >
        {/if}
      </div>
      <button type="submit" class="stay__commit" disabled={!f.name.trim() || $save.isPending}>
        {t('ui.save', locale)}
      </button>
    </div>
  </form>
{/snippet}

<style>
  @layer components {
    .stay {
      display: grid;
      gap: var(--space-xs);
      min-inline-size: 0;
    }
    .stay__one {
      position: relative;
      display: grid;
      gap: var(--line-hairline);
      min-inline-size: 0;
      margin-inline: calc(-1 * var(--space-xs));
      margin-block: calc(-1 * var(--space-2xs));
      padding-inline: var(--space-xs);
      padding-block: var(--space-2xs);
      border-radius: var(--btn-border-radius);
      transition: background var(--transition);
    }
    .stay__one--edit:hover {
      background: var(--bg-hover);
    }
    .stay__head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    .stay__open {
      appearance: none;
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
      font-weight: 400;
      text-align: start;
      overflow-wrap: anywhere;
      cursor: pointer;
    }
    .stay__open::after {
      content: '';
      position: absolute;
      inset: 0;
      z-index: 1;
    }
    .stay__name {
      font-size: var(--text-s);
      font-weight: 400;
      color: var(--text-color);
      overflow-wrap: anywhere;
    }
    .stay__saved-slot {
      position: relative;
      z-index: 2;
      flex: none;
      line-height: 1;
    }
    .stay :global(.saved-line) {
      font-size: var(--text-xs);
      white-space: nowrap;
    }
    .stay__meta {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 var(--space-2xs);
      font-size: var(--text-xs);
      color: var(--text-faint);
      min-inline-size: 0;
    }
    .stay__meta :global(.stay__map-link) {
      position: relative;
      z-index: 2;
      color: inherit;
      text-decoration: none;
      overflow-wrap: anywhere;
      transition: color var(--transition);
    }
    .stay__meta :global(.stay__map-link:hover) {
      color: var(--heading-color);
    }
    .stay__arrow {
      font-size: 0.9em;
      opacity: 0.72;
    }
    .stay__sep {
      opacity: 0.55;
    }
    .stay__meta-rest {
      color: inherit;
    }
    .stay__line {
      font-size: var(--text-s);
      color: var(--text-color);
    }
    .stay__line--muted {
      color: var(--text-muted);
    }
    .stay__add {
      justify-self: start;
      min-block-size: var(--touch-target);
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-s);
      cursor: pointer;
    }
    .stay__add:hover {
      color: var(--text-color);
    }

    /* ── Propuesta 1 Form Card ── */
    .stay__form {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      padding: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
      background: var(--bg-ultra-light);
      min-inline-size: 0;
    }

    /* Unified hotel search input */
    .stay__search-block {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      min-inline-size: 0;
    }
    .stay__search {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      min-block-size: var(--touch-target);
      padding: 0 var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-m);
      background: var(--bg);
      transition: border-color var(--transition), background var(--transition);
    }
    .stay__search:focus-within {
      border-color: var(--info);
    }
    .stay__search-ico {
      inline-size: 0.95rem;
      block-size: 0.95rem;
      flex: none;
      stroke: currentColor;
      fill: none;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
      color: var(--text-faint);
    }
    .stay__search-in {
      flex: 1;
      min-inline-size: 0;
      padding: var(--space-xs) 0;
      border: 0;
      border-radius: 0;
      background: transparent;
      box-shadow: none;
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-s);
      outline: none;
    }
    .stay__search-in:focus,
    .stay__search-in:focus-visible {
      outline: none;
      box-shadow: none;
      border: 0;
    }
    .stay__search-in::placeholder {
      color: var(--text-faint);
    }
    .stay__city-pill {
      flex: none;
      max-inline-size: 9rem;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      padding: var(--line) var(--space-xs);
      border-radius: var(--radius-circle);
      background: var(--bg-box);
      color: var(--text-muted);
      font-size: var(--text-2xs);
    }

    /* Proposals dropdown (blue Hour h· suggestion grammar) */
    .stay__proposals {
      border: var(--line-hairline) solid var(--suggest-edge);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
      overflow: hidden;
    }
    .stay__proposals-head {
      display: flex;
      align-items: center;
      gap: var(--space-2xs);
      padding: var(--space-2xs) var(--space-s);
      background: var(--suggest-wash);
      color: var(--suggest-ink);
      font-size: var(--text-2xs);
      font-weight: 500;
    }
    .stay__proposal-list {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .stay__proposal-list li + li {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .stay__proposal-row {
      appearance: none;
      inline-size: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      padding: var(--space-xs) var(--space-s);
      border: 0;
      background: transparent;
      color: var(--text-color);
      font: inherit;
      text-align: start;
      cursor: pointer;
      transition: background var(--transition);
    }
    .stay__proposal-row:hover {
      background: var(--suggest-wash);
    }
    .stay__proposal-row--manual {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .stay__proposal-text {
      display: grid;
      gap: var(--line-hairline);
      min-inline-size: 0;
    }
    .stay__proposal-name {
      font-size: var(--text-s);
      font-weight: 500;
      color: var(--heading-color);
    }
    .stay__proposal-line {
      font-size: var(--text-xs);
      color: var(--text-muted);
      overflow-wrap: anywhere;
    }
    .stay__proposal-act {
      flex: none;
      font-size: var(--text-xs);
      font-weight: 500;
      color: var(--suggest-ink);
    }
    .stay__searching {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      font-size: var(--text-xs);
      color: var(--text-muted);
      padding-inline: var(--space-2xs);
    }

    /* Verified picked hotel card */
    .stay__picked {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--space-s);
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg);
    }
    .stay__picked-info {
      display: grid;
      gap: var(--line-hairline);
      min-inline-size: 0;
    }
    .stay__picked-name {
      font-size: var(--text-s);
      font-weight: 600;
      color: var(--heading-color);
    }
    .stay__picked-sub {
      font-size: var(--text-xs);
      color: var(--text-muted);
      line-height: 1.35;
      overflow-wrap: anywhere;
    }
    .stay__picked-acts {
      display: inline-flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: var(--space-xs);
      flex: none;
    }
    .stay__link {
      appearance: none;
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      text-decoration: none;
      cursor: pointer;
    }
    .stay__link:hover {
      color: var(--heading-color);
    }

    /* Unified Airbnb-style Date + Nights Strip */
    .stay__strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-s);
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg);
    }
    .stay__dates {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
    }
    .stay__date-btn {
      position: relative;
      display: inline-flex;
      flex-direction: column;
      gap: var(--line-hairline);
      cursor: pointer;
    }
    .stay__date-kicker {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .stay__date-val {
      font-size: var(--text-s);
      font-weight: 500;
      color: var(--heading-color);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .stay__date-btn:hover .stay__date-val {
      opacity: 0.8;
    }
    .stay__date-native {
      position: absolute;
      inset: 0;
      opacity: 0;
      inline-size: 100%;
      block-size: 100%;
      cursor: pointer;
    }
    .stay__date-arrow {
      color: var(--text-faint);
      font-size: var(--text-xs);
      margin-block-start: var(--space-xs);
    }
    .stay__stepper {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
    }
    .stay__step-btn {
      appearance: none;
      inline-size: 1.75rem;
      block-size: 1.75rem;
      padding: 0;
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-circle);
      background: var(--bg-ultra-light);
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-m);
      line-height: 1;
      display: grid;
      place-items: center;
      cursor: pointer;
      transition: background var(--transition), border-color var(--transition);
    }
    .stay__step-btn:hover:not(:disabled) {
      background: var(--bg-box-hover);
    }
    .stay__step-btn:disabled {
      opacity: 0.32;
      cursor: default;
    }
    .stay__step-val {
      font-size: var(--text-xs);
      font-weight: 500;
      color: var(--heading-color);
      font-variant-numeric: tabular-nums;
      min-inline-size: 3.8rem;
      text-align: center;
      white-space: nowrap;
    }

    /* Progressive optional detail chips */
    .stay__chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2xs);
    }
    .stay__chip {
      appearance: none;
      padding: var(--space-2xs) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      cursor: pointer;
      transition: background var(--transition), color var(--transition), border-color var(--transition);
    }
    .stay__chip:hover {
      color: var(--heading-color);
      border-color: var(--border-color-dark);
    }
    .stay__chip--on {
      background: var(--bg-box);
      border-color: var(--border-color-dark);
      color: var(--heading-color);
      font-weight: 500;
    }
    .stay__chip--filled {
      background: var(--suggest-wash);
      border-color: var(--suggest-edge);
      color: var(--suggest-ink);
      font-weight: 500;
    }

    /* Single-accordion detail sub-panel */
    .stay__subpanel {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg);
    }
    .stay__sub-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .stay__sub-preview {
      font-family: var(--font-sans);
      font-size: var(--text-xs);
      letter-spacing: 0;
      text-transform: none;
      color: var(--suggest-ink);
      font-weight: 500;
    }
    .stay__room-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      padding-block: var(--space-2xs);
    }
    .stay__room-row + .stay__room-row {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .stay__room-meta {
      display: grid;
      gap: var(--line-hairline);
    }
    .stay__room-name {
      font-size: var(--text-s);
      font-weight: 500;
      color: var(--heading-color);
    }
    .stay__room-hint {
      font-size: var(--text-2xs);
      color: var(--text-faint);
    }
    .stay__room-count {
      font-size: var(--text-s);
      font-weight: 600;
      color: var(--heading-color);
      min-inline-size: 1.4rem;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }
    .stay__presets {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2xs);
    }
    .stay__preset {
      appearance: none;
      padding: var(--space-2xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: var(--bg-ultra-light);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      cursor: pointer;
      transition: background var(--transition), color var(--transition), border-color var(--transition);
    }
    .stay__preset--sm {
      padding: var(--line) var(--space-xs);
      font-size: var(--text-2xs);
    }
    .stay__preset--on {
      background: var(--heading-color);
      border-color: var(--heading-color);
      color: var(--bg);
      font-weight: 600;
    }
    .stay__time-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.5rem), 1fr));
      gap: var(--space-s);
    }
    .stay__time-col {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .stay__field-lbl {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .stay__mini-in {
      box-sizing: border-box;
      inline-size: 100%;
      min-inline-size: 0;
      min-block-size: var(--control-size-s);
      padding: var(--space-2xs) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--btn-border-radius);
      background: var(--bg-ultra-light);
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-s);
    }

    /* Optional revealed inputs */
    .stay__extra-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 8.5rem), 1fr));
      gap: var(--space-xs) var(--space-s);
    }
    .stay__field {
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .stay__field--wide {
      grid-column: 1 / -1;
    }
    .stay__field input {
      box-sizing: border-box;
      inline-size: 100%;
      min-inline-size: 0;
      min-block-size: var(--control-size-s);
      padding: var(--space-2xs) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--btn-border-radius);
      background: var(--bg-ultra-light);
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-s);
    }

    /* Footer actions */
    .stay__form-acts {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      padding-block-start: var(--space-2xs);
    }
    .stay__form-acts-start {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs) var(--space-s);
    }
    .stay__cancel {
      appearance: none;
      padding: var(--space-2xs) 0;
      border: 0;
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      cursor: pointer;
    }
    .stay__cancel:hover {
      color: var(--heading-color);
    }
    .stay__commit {
      appearance: none;
      min-block-size: var(--control-size-s);
      padding: 0 var(--space-m);
      border: 0;
      border-radius: var(--radius-circle);
      background: var(--heading-color);
      color: var(--bg);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 600;
      cursor: pointer;
      transition: opacity var(--transition);
    }
    .stay__commit:hover:not(:disabled) {
      opacity: 0.9;
    }
    .stay__commit:disabled {
      opacity: 0.38;
      cursor: default;
    }

    /* ── Dark surface overrides (`dark={true}` inside Ficha spine) ── */
    .stay--dark {
      --saved-line-ink: var(--surface-focus-faint);
    }
    .stay--dark .stay__one--edit:hover {
      background: var(--surface-focus-row-hover);
    }
    .stay--dark .stay__open,
    .stay--dark .stay__name {
      color: var(--surface-focus-ink);
    }
    .stay--dark .stay__meta {
      color: var(--surface-focus-muted);
    }
    .stay--dark .stay__meta :global(.stay__map-link:hover) {
      color: var(--surface-focus-ink);
    }
    .stay--dark .stay__line {
      color: var(--surface-focus-muted);
    }
    .stay--dark .stay__line--muted {
      color: var(--surface-focus-faint);
    }
    .stay--dark .stay__add {
      color: var(--surface-focus-muted);
    }
    .stay--dark .stay__add:hover {
      color: var(--surface-focus-ink);
    }
    .stay--dark .stay__form {
      border-color: var(--surface-focus-rule);
      background: color-mix(in oklch, var(--surface-focus-ink) 4%, transparent);
    }
    .stay--dark .stay__search {
      border-color: color-mix(in oklch, var(--surface-focus-ink) 18%, transparent);
      background: color-mix(in oklch, var(--surface-focus-ink) 6%, transparent);
    }
    .stay--dark .stay__search:focus-within {
      border-color: color-mix(in oklch, var(--info) 72%, var(--surface-focus-rule));
      background: color-mix(in oklch, var(--surface-focus-ink) 9%, transparent);
    }
    .stay--dark .stay__search-ico {
      color: var(--surface-focus-faint);
    }
    .stay--dark .stay__search-in {
      color: var(--surface-focus-ink);
    }
    .stay--dark .stay__search-in::placeholder {
      color: var(--surface-focus-faint);
    }
    .stay--dark .stay__city-pill {
      background: color-mix(in oklch, var(--surface-focus-ink) 9%, transparent);
      color: var(--surface-focus-muted);
    }
    .stay--dark .stay__proposals {
      border-color: color-mix(in oklch, var(--info) 40%, var(--surface-focus-rule));
      background: color-mix(in oklch, var(--surface-focus) 82%, black);
    }
    .stay--dark .stay__proposals-head {
      background: var(--suggest-on-focus);
      color: var(--surface-focus-ink);
    }
    .stay--dark .stay__proposal-list li + li {
      border-block-start-color: var(--surface-focus-rule);
    }
    .stay--dark .stay__proposal-row {
      color: var(--surface-focus-ink);
    }
    .stay--dark .stay__proposal-row:hover {
      background: color-mix(in oklch, var(--suggest-on-focus) 55%, transparent);
    }
    .stay--dark .stay__proposal-row--manual {
      color: var(--surface-focus-muted);
    }
    .stay--dark .stay__proposal-name {
      color: var(--surface-focus-ink);
    }
    .stay--dark .stay__proposal-line {
      color: var(--surface-focus-muted);
    }
    .stay--dark .stay__proposal-act {
      color: var(--surface-focus-ink);
      opacity: 0.85;
    }
    .stay--dark .stay__searching {
      color: var(--surface-focus-muted);
    }
    .stay--dark .stay__picked {
      border-color: var(--surface-focus-rule);
      background: color-mix(in oklch, var(--surface-focus-ink) 6%, transparent);
    }
    .stay--dark .stay__picked-name {
      color: var(--surface-focus-ink);
    }
    .stay--dark .stay__picked-sub,
    .stay--dark .stay__link {
      color: var(--surface-focus-muted);
    }
    .stay--dark .stay__link:hover {
      color: var(--surface-focus-ink);
    }
    .stay--dark .stay__strip {
      border-color: var(--surface-focus-rule);
      background: color-mix(in oklch, var(--surface-focus-ink) 5%, transparent);
    }
    .stay--dark .stay__date-kicker,
    .stay--dark .stay__date-arrow {
      color: var(--surface-focus-faint);
    }
    .stay--dark .stay__date-val,
    .stay--dark .stay__step-val {
      color: var(--surface-focus-ink);
    }
    .stay--dark .stay__date-native {
      color-scheme: dark;
    }
    .stay--dark .stay__step-btn {
      border-color: color-mix(in oklch, var(--surface-focus-ink) 24%, transparent);
      background: color-mix(in oklch, var(--surface-focus-ink) 7%, transparent);
      color: var(--surface-focus-ink);
    }
    .stay--dark .stay__step-btn:hover:not(:disabled) {
      background: color-mix(in oklch, var(--surface-focus-ink) 15%, transparent);
    }
    .stay--dark .stay__chip {
      border-color: var(--surface-focus-rule);
      color: var(--surface-focus-muted);
    }
    .stay--dark .stay__chip:hover {
      color: var(--surface-focus-ink);
      border-color: color-mix(in oklch, var(--surface-focus-ink) 28%, transparent);
    }
    .stay--dark .stay__chip--on {
      background: color-mix(in oklch, var(--surface-focus-ink) 12%, transparent);
      border-color: color-mix(in oklch, var(--surface-focus-ink) 28%, transparent);
      color: var(--surface-focus-ink);
    }
    .stay--dark .stay__chip--filled {
      background: var(--suggest-on-focus);
      border-color: color-mix(in oklch, var(--info) 48%, var(--surface-focus-rule));
      color: var(--surface-focus-ink);
    }
    .stay--dark .stay__subpanel {
      border-color: var(--surface-focus-rule);
      background: color-mix(in oklch, var(--surface-focus-ink) 4%, transparent);
    }
    .stay--dark .stay__sub-head,
    .stay--dark .stay__room-hint {
      color: var(--surface-focus-faint);
    }
    .stay--dark .stay__sub-preview {
      color: var(--surface-focus-ink);
      opacity: 0.85;
    }
    .stay--dark .stay__room-row + .stay__room-row {
      border-block-start-color: var(--surface-focus-rule);
    }
    .stay--dark .stay__room-name,
    .stay--dark .stay__room-count {
      color: var(--surface-focus-ink);
    }
    .stay--dark .stay__preset {
      border-color: var(--surface-focus-rule);
      background: color-mix(in oklch, var(--surface-focus-ink) 6%, transparent);
      color: var(--surface-focus-muted);
    }
    .stay--dark .stay__preset:hover {
      color: var(--surface-focus-ink);
      border-color: color-mix(in oklch, var(--surface-focus-ink) 28%, transparent);
    }
    .stay--dark .stay__preset--on {
      background: var(--surface-focus-act-commit);
      border-color: var(--surface-focus-act-commit);
      color: var(--surface-focus-act-commit-ink);
    }
    .stay--dark .stay__field,
    .stay--dark .stay__field-lbl {
      color: var(--surface-focus-muted);
    }
    .stay--dark .stay__field input,
    .stay--dark .stay__mini-in {
      color-scheme: dark;
      background: var(--surface-focus-act);
      border-color: var(--surface-focus-rule);
      color: var(--surface-focus-ink);
    }
    .stay--dark .stay__field input::placeholder,
    .stay--dark .stay__mini-in::placeholder {
      color: var(--surface-focus-faint);
    }
    .stay--dark .stay__cancel {
      color: var(--surface-focus-muted);
    }
    .stay--dark .stay__cancel:hover {
      color: var(--surface-focus-ink);
    }
    .stay--dark .stay__commit {
      background: var(--surface-focus-act-commit);
      color: var(--surface-focus-act-commit-ink);
    }
  }
</style>
