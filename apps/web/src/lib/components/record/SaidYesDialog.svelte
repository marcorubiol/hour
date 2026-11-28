<script lang="ts">
  /**
   * «Dijo que sí» (C4, ADR-262): el sí de una sala se convierte en bolo desde
   * su conversación, en una pantalla. Sala, espectáculo y estado ya puestos;
   * la fecha (una o varias funciones) y el caché, si se saben. Al guardar, el
   * bolo nace colgado de la conversación (`POST /api/money/bolos`) y cada
   * fecha es una función suya (`POST /api/performances` con `bolo_id`), así
   * que la sala pasa a la etapa Bolo (ADR-258) y la función sale en el
   * Planificador. Sin fecha, queda como opción en los bolos del espectáculo.
   */
  import { useQueryClient } from '@tanstack/svelte-query';
  import { goto } from '$app/navigation';
  import { ApiError, mutateJSON } from '$lib/api';
  import Button from '$lib/components/Button.svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import Input from '$lib/components/Input.svelte';
  import Segmented from '$lib/components/Segmented.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import { refreshAfterWrite } from '$lib/query-refresh';
  import { t, type Locale } from '$lib/i18n';
  import { SAID_YES_STATUSES, saidYesBodies, type SaidYesStatus } from '$lib/said-yes';

  interface Props {
    open?: boolean;
    conversation: {
      id: string;
      line_id: string | null;
      project: { id: string; name: string | null } | null;
      organization: { name: string; city: string | null } | null;
    };
    /** Los bolos del espectáculo (donde vive uno sin fecha). */
    projectBolosHref: string | null;
    locale: Locale;
  }

  let { open = $bindable(false), conversation: conv, projectBolosHref, locale }: Props = $props();
  const queryClient = useQueryClient();

  let venue = $state('');
  let city = $state('');
  let status = $state<SaidYesStatus>('confirmed');
  let days = $state<string[]>(['']);
  let fee = $state<string | number>('');
  let busy = $state(false);

  // Fresh every time it opens: the venue and city of the conversation's organization.
  let wasOpen = false;
  $effect(() => {
    if (open && !wasOpen) {
      venue = conv.organization?.name ?? '';
      city = conv.organization?.city ?? '';
      status = 'confirmed';
      days = [''];
      fee = '';
    }
    wasOpen = open;
  });

  let statusOptions = $derived(SAID_YES_STATUSES.map((s) => ({ value: s, label: t(`perf.status_${s}`, locale) })));
  // A number field may hand back a number: read it as text either way.
  let feeNumber = $derived(String(fee ?? '').trim() === '' ? null : Number(String(fee).replace(',', '.')));
  let ready = $derived(!busy && Boolean(conv.project) && venue.trim() !== '' && (feeNumber === null || (Number.isFinite(feeNumber) && feeNumber >= 0)));

  async function save(event?: SubmitEvent) {
    event?.preventDefault();
    if (!ready || !conv.project) return;
    busy = true;
    try {
      const { bolo, performances } = saidYesBodies({
        projectId: conv.project.id,
        conversationId: conv.id,
        lineId: conv.line_id,
        venue,
        city,
        status,
        days,
        fee: feeNumber,
      });
      const created = await mutateJSON<{ bolo?: { id?: string } }>('POST', '/api/money/bolos', bolo);
      const boloId = created?.bolo?.id;
      if (!boloId) throw new Error(t('perf.unexpected', locale));
      for (const p of performances) await mutateJSON('POST', '/api/performances', { ...p, bolo_id: boloId });
      open = false;
      for (const key of ['conversation-bolos', 'money-bolos', 'conversations', 'conversation-overview', 'performances', 'conversation']) {
        void refreshAfterWrite(queryClient, [key]);
      }
      const href = performances.length === 0 ? projectBolosHref : null;
      addToast({
        tone: 'success',
        message: t(performances.length > 0 ? 'said_yes.saved' : 'said_yes.saved_undated', locale, {
          venue: venue.trim(),
          project: conv.project.name ?? '',
        }),
        action: href ? { label: t('conversations.bolo_see', locale), run: () => void goto(href) } : undefined,
      });
    } catch (err) {
      addToast({
        tone: 'danger',
        title: t('books.deal_not_created', locale),
        message:
          err instanceof ApiError && err.status === 403
            ? t('conversations.bolo_forbidden', locale)
            : err instanceof Error
              ? err.message
              : t('perf.unexpected', locale),
      });
    } finally {
      busy = false;
    }
  }

  let formEl = $state<HTMLFormElement>();
</script>

<Dialog bind:open title={t('said_yes.title', locale)} size="s">
  <form class="yes" bind:this={formEl} onsubmit={save} data-testid="said-yes">
    <p class="yes__who">{[conv.organization?.name, conv.project?.name].filter(Boolean).join(' · ')}</p>
    <Segmented label={t('said_yes.status', locale)} options={statusOptions} bind:value={status} />
    <div class="yes__days">
      {#each days as _, i (i)}
        <Input
          type="date"
          label={i === 0 ? t('said_yes.day', locale) : t('said_yes.day_more', locale, { n: i + 1 })}
          bind:value={days[i]}
        />
      {/each}
      <span>
        <button type="button" class="btn--quiet btn--xs" onclick={() => (days = [...days, ''])}>{t('said_yes.add_day', locale)}</button>
      </span>
      <p class="yes__hint">{t('said_yes.day_hint', locale)}</p>
    </div>
    <div class="yes__place">
      <Input label={t('create.venue', locale)} bind:value={venue} required />
      <Input label={t('create.city', locale)} bind:value={city} />
    </div>
    <Input label={t('said_yes.fee', locale)} type="number" placeholder="0" bind:value={fee} />
    <button type="submit" hidden aria-hidden="true"></button>
  </form>
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (open = false)}>{t('create.cancel', locale)}</Button>
    <Button onclick={() => formEl?.requestSubmit()} loading={busy} disabled={!ready}>{t('said_yes.save', locale)}</Button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    .yes {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }
    .yes__who,
    .yes__hint {
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-s);
    }
    .yes__hint {
      font-size: var(--text-xs);
    }
    .yes__days {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .yes__place {
      display: grid;
      grid-template-columns: 2fr 1fr;
      gap: var(--space-s);
    }
  }
</style>
