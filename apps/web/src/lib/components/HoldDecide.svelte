<script lang="ts">
  /**
   * «CONFIRMAR · SOLTAR» UNA OPCIÓN CON EL PLAZO PASADO, de un toque (revisión
   * de la tarjeta, 30-11). La tarjeta de Hoy decía «opción · plazo pasado» y
   * ni ella ni la ficha del día dejaban decidir. Es la misma escritura de
   * siempre (el PATCH de estado de la función, como «Liberar» en Hoy,
   * ADR-165 § 1), con «Deshacer» en vez de una pregunta: quien lo pinta dice
   * lo guardado (`onsaved`) donde no se pierde cuando la opción se va.
   *
   * Solo a quien puede escribir la función: el permiso es el de su escaleta
   * (`edit:performance` en su proyecto, la regla del PATCH).
   */
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { ApiError, mutateJSON } from '$lib/api';
  import { scheduleQuery } from '$lib/schedule-feed';
  import { invalidatePerformanceFeeds } from '$lib/plan-create';
  import { t, type Locale } from '$lib/i18n';

  interface Props {
    /** The performance and the status it has now (what «Deshacer» puts back). */
    id: string;
    status: string;
    locale: Locale;
    /** Hoy's dark card, or the paper of a ficha. */
    variant?: 'piece' | 'paper';
    /** Said where it is not lost: `undo` puts the old status back. */
    onsaved: (next: 'confirmed' | 'cancelled', undo: () => Promise<void>) => void;
    onfailed: (message: string) => void;
  }

  let { id, status, locale, variant = 'paper', onsaved, onfailed }: Props = $props();

  const queryClient = useQueryClient();
  const rights = createQuery(ownedStore(() => scheduleQuery('performance', id)));
  let canEdit = $derived($rights.data?.can_edit === true);
  let busy = $state(false);

  async function write(next: string) {
    await mutateJSON('PATCH', `/api/performances/${encodeURIComponent(id)}`, { status: next });
    await Promise.all([invalidatePerformanceFeeds(queryClient), queryClient.invalidateQueries({ queryKey: ['performance'] })]);
  }
  async function decide(next: 'confirmed' | 'cancelled') {
    if (busy) return;
    busy = true;
    const prev = status;
    try {
      await write(next);
      onsaved(next, () => write(prev));
    } catch (err) {
      onfailed(err instanceof ApiError ? err.message : t('perf.unexpected', locale));
    } finally {
      busy = false;
    }
  }
  const cap = (x: string) => (x ? x[0].toLocaleUpperCase() + x.slice(1) : x);
</script>

{#if canEdit}
  <div class="hold-decide" class:hold-decide--piece={variant === 'piece'} role="group" aria-label={t('record.missing_hold', locale)} data-testid="hold-decide">
    <button type="button" class="hold-decide__act hold-decide__act--on" disabled={busy} onclick={() => void decide('confirmed')} data-testid="hold-confirm"
      >{cap(t('record.verb_confirm', locale))}</button
    >
    <button type="button" class="hold-decide__act" disabled={busy} onclick={() => void decide('cancelled')} data-testid="hold-release"
      >{cap(t('record.verb_release', locale))}</button
    >
  </div>
{/if}

<style>
  @layer components {
    .hold-decide {
      position: relative;
      z-index: 2;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--piece-act-min)), 1fr));
      gap: var(--space-xs);
    }
    .hold-decide--piece {
      --hold-ink: var(--surface-focus-ink);
      --hold-rule: var(--surface-focus-rule);
      --hold-act: var(--surface-focus-act);
      --hold-act-hover: var(--surface-focus-act-hover);
    }
    .hold-decide__act {
      min-block-size: var(--field-size);
      padding-block: 0;
      padding-inline: var(--space-m);
      border: var(--line-hairline) solid var(--hold-rule, var(--border-color-dark));
      border-radius: var(--btn-border-radius);
      background: var(--hold-act, none);
      color: var(--hold-ink, inherit);
      font: inherit;
      font-weight: 500;
      cursor: pointer;
      transition: background var(--transition);
    }
    .hold-decide__act--on {
      border-color: currentColor;
    }
    .hold-decide__act:hover:not(:disabled) {
      background: var(--hold-act-hover, var(--bg-hover));
    }
    .hold-decide__act:disabled {
      opacity: var(--disabled-opacity);
      cursor: default;
    }
    @media (pointer: coarse) {
      .hold-decide__act {
        min-block-size: var(--touch-target);
      }
    }
  }
</style>
