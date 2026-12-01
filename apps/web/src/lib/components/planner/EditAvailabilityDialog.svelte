<script lang="ts">
  /**
   * Edit or delete ONE manual availability block (absence / company closure) —
   * task 181: `PATCH` and `DELETE /api/availability/:id` existed with full RLS
   * coverage and no direct edit sheet in the Planner.
   *
   * Scope follows `AvailabilityPatchSchema` (`starts_on`, `ends_on`,
   * `certainty`, `note`): moving an absence to another person or workspace is
   * delete + recreate. External calendar busy blocks (`source === 'calendar'`)
   * are read-only and never open here.
   */
  import { createMutation, useQueryClient } from '@tanstack/svelte-query';
  import { mutateJSON } from '$lib/api';
  import {
    buildAvailabilityPatch,
    invalidateAvailabilityFeeds,
    type AvailabilityCertainty,
    type AvailabilityItem,
  } from '$lib/availability';
  import { appLocale, t } from '$lib/i18n';
  import Button from '../Button.svelte';
  import ConfirmDialog from '../ConfirmDialog.svelte';
  import Dialog from '../Dialog.svelte';
  import Input from '../Input.svelte';
  import Segmented from '../Segmented.svelte';
  import { addToast } from '../Toast.svelte';

  interface Props {
    open?: boolean;
    block?: AvailabilityItem | null;
    /** Person name or workspace name (for company-wide closures). */
    subjectLabel?: string;
  }

  let { open = $bindable(false), block = null, subjectLabel = '' }: Props = $props();

  const locale = appLocale();
  const queryClient = useQueryClient();

  let startsOn = $state('');
  let endsOn = $state('');
  let certainty = $state<AvailabilityCertainty>('unavailable');
  let note = $state('');
  let errRange = $state<string | undefined>(undefined);
  let confirmDelete = $state(false);
  let formEl: HTMLFormElement | undefined = $state();

  let loadedKey = $state<string | null>(null);
  $effect(() => {
    if (!open || !block) {
      loadedKey = null;
      return;
    }
    const key = `${block.id}:${block.updated_at ?? ''}`;
    if (loadedKey === key) return;
    loadedKey = key;
    startsOn = block.starts_on;
    endsOn = block.ends_on;
    certainty = block.certainty === 'tentative' ? 'tentative' : 'unavailable';
    note = block.note ?? '';
    errRange = undefined;
    confirmDelete = false;
  });

  function onStartChange() {
    if (startsOn && endsOn && endsOn < startsOn) endsOn = startsOn;
    errRange = undefined;
  }

  let isDirty = $derived(
    Boolean(block && buildAvailabilityPatch(block, { starts_on: startsOn, ends_on: endsOn, certainty, note })),
  );

  const savePatch = createMutation({
    mutationFn: (patch: NonNullable<ReturnType<typeof buildAvailabilityPatch>>) =>
      mutateJSON<{ block: AvailabilityItem }>('PATCH', `/api/availability/${encodeURIComponent(block!.id)}`, patch),
    onSuccess: () => {
      void invalidateAvailabilityFeeds(queryClient);
      addToast({ tone: 'success', message: t('edit.saved', locale) });
      open = false;
    },
    onError: (err) => {
      addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) });
    },
  });

  const deleteBlock = createMutation({
    mutationFn: () => mutateJSON('DELETE', `/api/availability/${encodeURIComponent(block!.id)}`),
    onSuccess: () => {
      void invalidateAvailabilityFeeds(queryClient);
      confirmDelete = false;
      open = false;
      addToast({ tone: 'success', message: t('edit.deleted', locale) });
    },
    onError: (err) => {
      confirmDelete = false;
      addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) });
    },
  });

  function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!block) return;
    if (!startsOn || !endsOn || endsOn < startsOn) {
      errRange = t('create.end_before_start', locale);
      return;
    }
    errRange = undefined;
    const patch = buildAvailabilityPatch(block, { starts_on: startsOn, ends_on: endsOn, certainty, note });
    if (!patch) {
      open = false;
      return;
    }
    $savePatch.mutate(patch);
  }

  let pending = $derived($savePatch.isPending || $deleteBlock.isPending);
  let title = $derived(subjectLabel.trim() || t('create.type_unavailable', locale));
  let description = $derived(
    block?.person_id === null ? t('blackout.person_company', locale) : t('create.type_unavailable', locale),
  );
  let certaintyOptions = $derived([
    { value: 'unavailable', label: t('create.type_unavailable', locale) },
    { value: 'tentative', label: t('edit.status_tentative', locale) },
  ]);
</script>

<Dialog bind:open {title} {description} size="s" dirty={isDirty}>
  {#if block}
    <form class="ead__form" bind:this={formEl} onsubmit={submit} data-testid="edit-availability-form">
      <div class="ead__dates">
        <Input
          label={t('blackout.from', locale)}
          type="date"
          bind:value={startsOn}
          onchange={onStartChange}
          required
        />
        <Input
          label={t('qa.until', locale)}
          type="date"
          bind:value={endsOn}
          min={startsOn || undefined}
          onchange={() => (errRange = undefined)}
          error={errRange}
          required
        />
      </div>
      <Segmented
        label={t('edit.status', locale)}
        options={certaintyOptions}
        bind:value={certainty}
      />
      <Input
        label={t('blackout.note', locale)}
        bind:value={note}
        maxlength={500}
        autocomplete="off"
      />
      <button type="submit" hidden aria-hidden="true"></button>
    </form>
  {/if}

  {#snippet lead()}
    <Button variant="quiet" tone="warn" disabled={pending} onclick={() => (confirmDelete = true)}>
      {t('edit.delete', locale)}
    </Button>
  {/snippet}
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (open = false)}>{t('create.cancel', locale)}</Button>
    <Button onclick={() => formEl?.requestSubmit()} loading={$savePatch.isPending}>{t('edit.save', locale)}</Button>
  {/snippet}
</Dialog>

<ConfirmDialog
  bind:open={confirmDelete}
  title={t('edit.delete_date_title', locale)}
  body={t('edit.delete_date_body', locale)}
  confirm={t('edit.delete', locale)}
  busy={$deleteBlock.isPending}
  {locale}
  onconfirm={() => $deleteBlock.mutate()}
/>

<style>
  @layer components {
    .ead__form {
      display: flex;
      flex-direction: column;
      gap: var(--field-gap);
    }
    .ead__dates {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
      gap: var(--space-s);
    }
  }
</style>
