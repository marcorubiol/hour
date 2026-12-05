<script lang="ts">
  /**
   * RoadsheetsModule — "Road sheets" module of the line detail stack
   * (ADR-056). Only a reading: with no performance it draws nothing (ADR-145
   * § 1, LineModule).
   *
   * Lists the line's performances (API-ordered by performed_at asc) with a
   * per-row jump into that gig's road sheet. Deliberately NO fee fields —
   * money lives in the Money lens (ADR-043/046).
   */

  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import LineModule from './LineModule.svelte';
  import { createQuery } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON } from '$lib/api';
  import StateBadge from '$lib/components/StateBadge.svelte';
  import { dayLabel } from '$lib/datetime';
  import { appLocale, t } from '$lib/i18n';
  import { performanceStatusLabel, performanceStatusTone } from '$lib/performance';

  type PerformanceItem = {
    id: string;
    slug: string | null;
    performed_at: string;
    status: string;
    venue_name: string | null;
    city: string | null;
    country: string | null;
    venue: { name: string; city: string | null } | null;
  };

  interface Props {
    line: {
      id: string;
      slug: string | null;
      name: string;
      kind: string;
      project_id: string;
      workspace_id: string;
    };
    workspaceSlug: string;
    title: string;
  }

  let { line, workspaceSlug, title }: Props = $props();

  const locale = appLocale();

  // Reactive to line.id — the route component is reused across lines.
  const performancesOptions = ownedStore(() => ({
    queryKey: ['line-performances', line.id] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<{ items: PerformanceItem[] }>(
        `/api/performances?line_id=${line.id}&status=any&limit=200`,
        signal,
      ),
  }));
  const performancesQuery = createQuery(performancesOptions);

  let items = $derived($performancesQuery.data?.items ?? []);
  let loading = $derived($performancesQuery.isLoading);
  let errorMsg = $derived(
    $performancesQuery.error instanceof Error ? $performancesQuery.error.message : '',
  );

  function whereLabel(p: PerformanceItem): string {
    const name = p.venue?.name ?? p.venue_name ?? '—';
    const city = p.venue?.city ?? p.city;
    return city ? `${name} · ${city}` : name;
  }
</script>

{#if !($performancesQuery.isSuccess && items.length === 0)}
  <LineModule {title}>
    {#if errorMsg}
      <p class="load-fail" role="alert">{errorMsg}</p>
    {:else if loading}
      <EmptyLine text={t('desk.loading', locale)} busy />
    {:else}
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('perf.date', locale)}</th>
              <th>{t('edit.status', locale)}</th>
              <th>{t('line.where', locale)}</th>
              <th aria-label={t('line.roadsheet', locale)}></th>
            </tr>
          </thead>
          <tbody>
            {#each items as p (p.id)}
              <tr>
                <td class="rsm__cell-date">{dayLabel(p.performed_at)}</td>
                <td>
                  <StateBadge
                    label={performanceStatusLabel(p.status, locale)}
                    tone={performanceStatusTone(p.status)}
                  />
                </td>
                <td class="rsm__cell-muted">{whereLabel(p)}</td>
                <td class="rsm__cell-sheet">
                  {#if p.slug}
                    <a class="link-arrow" href={`/app/${workspaceSlug}/performance/${p.slug}?share=1`}>
                      {t('line.roadsheet', locale)} →
                    </a>
                  {:else}
                    <span class="rsm__sheet--unlinked">{t('line.roadsheet', locale)} →</span>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </LineModule>
{/if}

<style>
  @layer components {

    .rsm__cell-date {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
      white-space: nowrap;
    }

    .rsm__cell-muted {
      color: var(--text-dark-muted);
      font-size: var(--text-s);
    }

    .rsm__cell-sheet {
      text-align: end;
      white-space: nowrap;
    }

    .rsm__sheet--unlinked {
      font-size: var(--text-s);
      color: var(--text-faint);
    }
  }
</style>
