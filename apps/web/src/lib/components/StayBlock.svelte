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
   * THE HOTEL OF A DAY (H2, ADR-270): the stays of the project that touch
   * this day, each with its address, its nights and «Mapa · hotel», and,
   * for whoever edits, «Apuntar hotel» in three taps (the button, the name,
   * «Guardar»). Written from a performance, the stay hangs from it; from a
   * trip, from the trip. Check-in is the day, one night unless said.
   *
   *   Hotel Sauce                      [Mapa · hotel] [Llamar]
   *   Calle Espoz y Mina 33, Zaragoza
   *   28 nov → 30 nov · 2 noches · entrada 14h
   */
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import Button from '$lib/components/Button.svelte';
  import MapLink from '$lib/components/MapLink.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import SavedLine from '$lib/components/SavedLine.svelte';
  import { savedMark } from '$lib/saved-mark.svelte';
  import { mutateJSON } from '$lib/api';
  import { hourMark, localeDayMonth } from '$lib/datetime';
  import { LOCALE_TAG, t, type Locale } from '$lib/i18n';
  import { telHref } from '$lib/ahora';
  import { stayClock, stayDayPlus, stayMapParts, stayNights } from '$lib/stay';
  import { reveal } from '$lib/reveal';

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
    locale: Locale;
  }

  let { projectId, dayIso, performanceId = null, dateId = null, city = null, country = null, canEdit = false, compact = false, dark = false, locale }: Props = $props();

  const queryClient = useQueryClient();
  const query = createQuery(ownedStore(() => ({ ...staysOfDayQuery(projectId, dayIso), enabled: Boolean(projectId && dayIso) })));
  let stays = $derived($query.data?.items ?? []);

  /** null closed, 'new' the add form, else the stay being edited. */
  let editing = $state<'new' | string | null>(null);
  let f = $state({ name: '', address: '', city: '', phone: '', rooms: '', paid_by: '', notes: '', check_in: '', nights: 1, in_time: '', out_time: '' });

  function open(s: Stay | null) {
    f = s
      ? {
          name: s.name,
          address: s.address ?? '',
          city: s.city ?? '',
          phone: s.phone ?? '',
          rooms: s.rooms ?? '',
          paid_by: s.paid_by ?? '',
          notes: s.notes ?? '',
          check_in: s.check_in,
          nights: stayNights(s),
          in_time: stayClock(s.check_in_time) ?? '',
          out_time: stayClock(s.check_out_time) ?? '',
        }
      : { name: '', address: '', city: city ?? '', phone: '', rooms: '', paid_by: '', notes: '', check_in: dayIso, nights: 1, in_time: '', out_time: '' };
    editing = s ? s.id : 'new';
  }

  /* The road sheet carries the stays too (`ahora-roadsheet`): it reads again. */
  const changed = () => {
    void queryClient.invalidateQueries({ queryKey: ['stays'] });
    void queryClient.invalidateQueries({ queryKey: ['ahora-roadsheet'] });
  };
  /* SAVED IN ITS ROW (ADR-307): over the sheet a toast would sit under the
     modal; «Guardado · Deshacer» says it here for ten seconds. */
  const saved = savedMark();
  const fail = (err: unknown) => addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) });

  const save = createMutation({
    mutationFn: () => {
      const nights = Math.max(1, Math.min(60, Math.round(Number(f.nights) || 1)));
      const body = {
        name: f.name.trim(),
        address: f.address.trim() || null,
        city: f.city.trim() || null,
        phone: f.phone.trim() || null,
        rooms: f.rooms.trim() || null,
        paid_by: f.paid_by.trim() || null,
        notes: f.notes.trim() || null,
        check_in: f.check_in || dayIso,
        check_out: stayDayPlus(f.check_in || dayIso, nights),
        check_in_time: f.in_time || null,
        check_out_time: f.out_time || null,
      };
      if (editing === 'new') {
        return mutateJSON<{ stay?: Stay }>('POST', '/api/stays', {
          ...body,
          project_id: projectId,
          performance_id: performanceId,
          date_id: dateId,
          ...(country && /^[A-Za-z]{2}$/.test(country) ? { country } : {}),
        });
      }
      return mutateJSON<{ stay?: Stay }>('PATCH', `/api/stays/${editing}`, body);
    },
    // What was there, to take it back from the row (ADR-307).
    onMutate: () => ({ before: editing === 'new' ? null : (stays.find((s) => s.id === editing) ?? null) }),
    onSuccess: (res, _v, ctx) => {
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
  /** «28 nov → 30 nov · 2 noches · entrada 14h · salida 11h». */
  function when(s: Stay): string {
    const n = stayNights(s);
    return [
      `${day(s.check_in)} → ${day(s.check_out)}`,
      t(n === 1 ? 'stay.nights_one' : 'stay.nights_n', locale, { n }),
      s.check_in_time ? t('stay.check_in_at', locale, { time: hourMark(s.check_in_time) }) : null,
      s.check_out_time ? t('stay.check_out_at', locale, { time: hourMark(s.check_out_time) }) : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }
</script>

<div class="stay" class:stay--compact={compact} class:stay--dark={dark} data-testid="stay-block">
  {#each stays as s (s.id)}
    {#if editing === s.id}
      {@render form()}
    {:else}
      <div class="stay__one" data-testid="stay-row">
        <div class="stay__text">
          <span class="stay__name">{s.name}</span>
          {#if s.address || s.city}<span class="stay__line">{[s.address, s.address?.includes(s.city ?? '') ? null : s.city].filter(Boolean).join(', ')}</span>{/if}
          <span class="stay__line stay__line--muted">{when(s)}</span>
          {#if s.rooms || s.paid_by}<span class="stay__line stay__line--muted">{[s.rooms, s.paid_by].filter(Boolean).join(' · ')}</span>{/if}
          {#if s.notes}<span class="stay__line stay__line--muted">{s.notes}</span>{/if}
        </div>
        <span class="stay__acts">
          <MapLink class="stay__act" parts={stayMapParts(s)} changeIn="settings" testid="stay-map">{t('stay.map', locale)}</MapLink>
          {#if s.phone}<a class="stay__act" href={telHref(s.phone)}>{t('stay.call', locale)}</a>{/if}
          {#if canEdit}<button type="button" class="stay__act stay__act--quiet" onclick={() => open(s)}>{t('stay.edit', locale)}</button>{/if}
        </span>
      </div>
    {/if}
  {/each}

  <SavedLine {saved} {locale} testid="stay-saved" />
  {#if editing === 'new'}
    {@render form()}
  {:else if canEdit && editing === null}
    <button type="button" class="stay__add" onclick={() => open(null)} data-testid="stay-add">{t(stays.length ? 'stay.add_another' : 'stay.add', locale)}</button>
  {:else if stays.length === 0 && !canEdit && $query.isSuccess}
    <span class="stay__line stay__line--muted">{t('stay.none', locale)}</span>
  {/if}
</div>

{#snippet form()}
  <form
    class="stay__form"
    data-testid="stay-form"
    {@attach reveal}
    onsubmit={(e) => {
      e.preventDefault();
      if (f.name.trim()) $save.mutate();
    }}
  >
    <label class="stay__field stay__field--wide"
      ><span>{t('stay.name', locale)}</span><input type="text" bind:value={f.name} required maxlength="200" placeholder={t('stay.name_placeholder', locale)} data-testid="stay-name" /></label
    >
    <label class="stay__field stay__field--wide"
      ><span>{t('stay.address', locale)}</span><input type="text" bind:value={f.address} maxlength="300" placeholder={t('stay.address_placeholder', locale)} data-testid="stay-address" /></label
    >
    <label class="stay__field"><span>{t('create.city', locale)}</span><input type="text" bind:value={f.city} maxlength="120" /></label>
    <label class="stay__field"><span>{t('stay.phone', locale)}</span><input type="tel" bind:value={f.phone} maxlength="40" /></label>
    <label class="stay__field"><span>{t('stay.check_in', locale)}</span><input type="date" bind:value={f.check_in} required /></label>
    <label class="stay__field"><span>{t('stay.nights', locale)}</span><input type="number" min="1" max="60" step="1" inputmode="numeric" bind:value={f.nights} data-testid="stay-nights" /></label>
    <label class="stay__field"><span>{t('stay.in_time', locale)}</span><input type="time" bind:value={f.in_time} /></label>
    <label class="stay__field"><span>{t('stay.out_time', locale)}</span><input type="time" bind:value={f.out_time} /></label>
    <label class="stay__field"><span>{t('stay.rooms', locale)}</span><input type="text" bind:value={f.rooms} maxlength="300" placeholder={t('stay.rooms_placeholder', locale)} data-testid="stay-rooms" /></label>
    <label class="stay__field"><span>{t('stay.paid_by', locale)}</span><input type="text" bind:value={f.paid_by} maxlength="200" placeholder={t('stay.paid_by_placeholder', locale)} data-testid="stay-paid-by" /></label>
    <label class="stay__field stay__field--wide"><span>{t('stay.notes', locale)}</span><input type="text" bind:value={f.notes} maxlength="1000" /></label>
    <span class="stay__form-acts">
      <Button type="submit" size="xs" disabled={!f.name.trim()} loading={$save.isPending}>{t('ui.save', locale)}</Button>
      <button type="button" class="stay__act stay__act--quiet" onclick={() => (editing = null)}>{t('create.cancel', locale)}</button>
      {#if editing && editing !== 'new'}
        {@const id = editing}
        <button type="button" class="stay__act stay__act--quiet stay__act--end" disabled={$remove.isPending} onclick={() => $remove.mutate(id)}
          >{t('stay.remove', locale)}</button
        >
      {/if}
    </span>
  </form>
{/snippet}

<style>
  .stay {
    display: grid;
    gap: var(--space-s);
    min-inline-size: 0;
  }
  .stay__one {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-xs) var(--space-m);
  }
  .stay__text {
    display: grid;
    gap: var(--space-2xs);
    min-inline-size: 0;
  }
  .stay__name {
    font-weight: 600;
    color: var(--heading-color);
  }
  .stay__line {
    font-size: var(--text-s);
    color: var(--text-color);
  }
  .stay__line--muted {
    color: var(--text-muted);
  }
  .stay--compact .stay__name {
    font-weight: 500;
  }
  .stay__acts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-xs);
  }
  .stay__acts :global(.stay__act),
  .stay__act {
    display: inline-flex;
    align-items: center;
    min-block-size: var(--touch-target);
    padding-inline: var(--space-s);
    border: var(--line-hairline) solid var(--border-color-dark);
    border-radius: var(--btn-border-radius);
    background: none;
    color: var(--text-color);
    font: inherit;
    font-size: var(--text-s);
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
    transition: background var(--transition);
  }
  .stay__acts :global(.stay__act:hover),
  .stay__act:hover {
    background: var(--bg-hover);
    text-decoration: none;
  }
  .stay__act--quiet {
    border-color: transparent;
    color: var(--text-muted);
  }
  .stay__act--end {
    margin-inline-start: auto;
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
  .stay__form {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 9rem), 1fr));
    gap: var(--space-s);
    padding: var(--space-s);
    border: var(--line-hairline) solid var(--border-color-dark);
    border-radius: var(--radius-m);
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
    min-block-size: var(--touch-target);
    font-size: var(--text-s);
  }
  .stay__form-acts {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-s);
  }
  .stay--dark .stay__name {
    color: var(--surface-focus-ink);
  }
  .stay--dark .stay__line {
    color: var(--surface-focus-muted);
  }
  .stay--dark .stay__line--muted {
    color: var(--surface-focus-faint);
  }
  .stay--dark .stay__acts :global(.stay__act),
  .stay--dark .stay__act {
    border-color: var(--surface-focus-rule);
    color: var(--surface-focus-ink);
  }
  .stay--dark .stay__acts :global(.stay__act:hover),
  .stay--dark .stay__act:hover {
    background: var(--surface-focus-act);
  }
  .stay--dark .stay__act--quiet {
    border-color: transparent;
    color: var(--surface-focus-muted);
  }
  .stay--dark .stay__add {
    color: var(--surface-focus-muted);
  }
  .stay--dark .stay__add:hover {
    color: var(--surface-focus-ink);
  }
  .stay--dark .stay__form {
    border-color: var(--surface-focus-rule);
  }
  .stay--dark .stay__field {
    color: var(--surface-focus-muted);
  }
  .stay--dark .stay__field input {
    color-scheme: dark;
    background: var(--surface-focus-act);
    border-color: var(--surface-focus-rule);
    color: var(--surface-focus-ink);
  }
</style>
