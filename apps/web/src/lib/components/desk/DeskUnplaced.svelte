<script lang="ts">
  /**
   * «Sin colocar» (163 fase 3): private notes saved without a day (`on_day IS NULL`),
   * e.g. from ⌘K / «+» via ⇧↵ or the note dialog with no date. Drawn on Hoy only
   * when at least one unplaced note exists, so empty days stay silent.
   */
  import BlockHead from '$lib/components/BlockHead.svelte';
  import { t, type Locale } from '$lib/i18n';

  export interface UnplacedNote {
    id: string;
    workspace_id: string;
    project_id: string | null;
    body: string;
    created_at: string;
  }

  interface Props {
    items: readonly UnplacedNote[];
    today: string;
    spaceLabel?: (workspaceId: string) => string | null;
    onplace: (id: string, day: string) => void;
    onremove: (id: string) => void;
    busyId?: string | null;
    locale: Locale;
  }

  let { items, today, spaceLabel, onplace, onremove, busyId = null, locale }: Props = $props();

  let pickingId = $state<string | null>(null);
  let pickDay = $state('');

  function openPick(id: string) {
    if (pickingId === id) {
      pickingId = null;
      return;
    }
    pickingId = id;
    pickDay = today;
  }

  function commitPick(id: string) {
    if (!pickDay) return;
    pickingId = null;
    onplace(id, pickDay);
  }
</script>

{#if items.length > 0}
  <section class="unplaced" aria-label={t('desk.unplaced_title', locale)} data-testid="desk-unplaced">
    <BlockHead title={t('desk.unplaced_title', locale)} count={items.length} />
    <ul class="unplaced__list">
      {#each items as item (item.id)}
        {@const space = spaceLabel?.(item.workspace_id)}
        {@const busy = busyId === item.id}
        <li class="unplaced__row" data-testid="unplaced-row">
          <div class="unplaced__body">
            <p class="unplaced__text">{item.body}</p>
            {#if space}<span class="unplaced__meta">{space}</span>{/if}
          </div>
          <div class="unplaced__acts">
            {#if pickingId === item.id}
              <form
                class="unplaced__pick"
                onsubmit={(e) => {
                  e.preventDefault();
                  commitPick(item.id);
                }}
              >
                <input
                  type="date"
                  class="unplaced__date"
                  bind:value={pickDay}
                  aria-label={t('perf.date', locale)}
                  required
                />
                <button type="submit" class="unplaced__act unplaced__act--primary" disabled={busy}>
                  {t('desk.unplaced_place', locale)}
                </button>
                <button type="button" class="unplaced__act" onclick={() => (pickingId = null)}>
                  {t('create.cancel', locale)}
                </button>
              </form>
            {:else}
              <button
                type="button"
                class="unplaced__act"
                disabled={busy}
                onclick={() => onplace(item.id, today)}
                data-testid="unplaced-today"
              >
                {t('desk.unplaced_today', locale)}
              </button>
              <button
                type="button"
                class="unplaced__act"
                disabled={busy}
                onclick={() => openPick(item.id)}
                data-testid="unplaced-pick"
              >
                {t('desk.unplaced_day', locale)}
              </button>
              <button
                type="button"
                class="unplaced__act unplaced__act--quiet"
                disabled={busy}
                aria-label={t('edit.delete', locale)}
                onclick={() => onremove(item.id)}
                data-testid="unplaced-delete"
              >
                {t('edit.delete', locale)}
              </button>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  @layer components {
    .unplaced {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }

    .unplaced__list {
      list-style: none;
      margin: 0;
      padding: 0;
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }

    .unplaced__row {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-s);
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }

    .unplaced__body {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      flex: 1 1 14rem;
      min-inline-size: 0;
    }

    .unplaced__text {
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-color);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .unplaced__meta {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      color: var(--text-faint);
    }

    .unplaced__acts {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs);
    }

    .unplaced__pick {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs);
    }

    .unplaced__date {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-color);
      background: var(--bg);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius);
      padding: var(--space-2xs) var(--space-xs);
    }

    .unplaced__act {
      padding: var(--space-2xs) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius);
      background: transparent;
      color: var(--text-muted);
      font-size: var(--text-xs);
      cursor: pointer;
      transition: background var(--transition), color var(--transition), border-color var(--transition);
    }

    .unplaced__act:hover {
      background: var(--bg-hover);
      color: var(--text-color);
      border-color: var(--border-color-dark);
    }

    .unplaced__act--primary {
      border-color: var(--border-color-dark);
      color: var(--text-color);
    }

    .unplaced__act--quiet {
      border-color: transparent;
      color: var(--text-faint);
    }

    .unplaced__act--quiet:hover {
      color: var(--signal-error);
      border-color: transparent;
    }
  }
</style>
