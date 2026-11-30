<script lang="ts">
  /**
   * THE DAY'S STOPS WITHOUT A LEG, IN A SHEET (Marco, 30-11): «las paradas
   * apuntadas en ruta no se pueden quitar desde la hoja». A stop put on a trip
   * without legs hangs from its performance or from the day of who put it
   * (ADR-293 § 4); Hoy's card drew them, the sheets did not, so they could not
   * be taken off there. Here, the same `TripStops` (with «Quitar», its
   * confirmation and «Deshacer»), under the trip's route or the day's things.
   * The server decides who may take one off; `edits` only shows the verb.
   */
  import { createQuery } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { meQueryOptions, teamQueryOptions } from '$lib/nav-queries';
  import { dayStops } from '$lib/travel-stop';
  import { dayStopsQuery } from '$lib/travel-stop-feed';
  import type { Locale } from '$lib/i18n';
  import TripStops from './TripStops.svelte';

  interface Props {
    workspaceId: string | null;
    day: string | null;
    /** The day's performances: their stops, besides your own. */
    performanceIds?: readonly (string | null | undefined)[];
    edits?: boolean;
    tz: string | null;
    viewerTz: string;
    city?: string | null;
    locale: Locale;
  }

  let { workspaceId, day, performanceIds = [], edits = false, tz, viewerTz, city = null, locale }: Props = $props();

  const stopsQ = createQuery(ownedStore(() => dayStopsQuery(workspaceId ? [workspaceId] : [], { day })));
  let stops = $derived(dayStops($stopsQ.data?.items ?? [], performanceIds));
  const meQuery = createQuery(meQueryOptions());
  let me = $derived($meQuery.data?.person_id ?? null);
  const teamQuery = createQuery(ownedStore(() => teamQueryOptions(workspaceId ? [workspaceId] : [])));
  let names = $derived(new Map(($teamQuery.data?.items ?? []).map((m) => [m.person_id, m.full_name] as [string, string])));
</script>

{#if stops.length > 0}
  <div class="day-stops" data-testid="sheet-day-stops">
    <TripStops {stops} {workspaceId} {names} {me} {edits} {tz} {viewerTz} {city} {locale} />
  </div>
{/if}

<style>
  @layer components {
    .day-stops {
      margin-block-start: var(--space-s);
    }
  }
</style>
