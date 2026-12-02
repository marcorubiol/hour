<script lang="ts">
  /**
   * A TRIP IS A GROUP WITH A NAME AND FACES (P3, revisión 28-11): «Furgo ·
   * Bernat», «Tren · Anouk, Pau, Júlia, Laia», and its legs under it, one
   * `TripLeg` each. Two trips the same day answer «¿a qué hora salgo yo y
   * desde dónde?» without deducing.
   *
   * The name is `tripGroupName` (the title, else the first leg's mode, else
   * «viaje»); the people are whoever said «voy» (nobody named is a company
   * trip, and nobody is guessed, ADR-147).
   */
  import Avatar from './Avatar.svelte';
  import TripLeg from './TripLeg.svelte';
  import TripTickets from './TripTickets.svelte';
  import TripStops from './TripStops.svelte';
  import type { TravelStop } from '$lib/travel-stop';
  import { legTakesTicket } from '$lib/tickets';
  import { t, type Locale } from '$lib/i18n';
  import { tripGroupHead, tripGroupName, type TravelStageRow, type TravelTicket } from '$lib/travel-stage';

  type Leg = Pick<TravelStageRow, 'mode' | 'from_city' | 'from_place' | 'to_city' | 'to_place' | 'depart_at' | 'arrive_at'> & {
    depart_tz?: string | null;
    arrive_tz?: string | null;
    reference?: string | null;
    id?: string;
    tickets?: TravelTicket[];
    stops?: TravelStop[];
  };

  /** The tickets' context (G4, ADR-291): who looks, and whether they may add. */
  interface TicketCtx {
    me: string | null;
    names: ReadonlyMap<string, string>;
    workspaceId: string | null;
    day: string;
    production: boolean;
    canAdd: boolean;
    /** Who goes, by id: whom production picks (review B2). */
    going: readonly string[];
  }

  interface Props {
    title?: string | null;
    /** The legs with an hour, in time order. */
    legs: readonly Leg[];
    /** Full names of who goes. */
    people?: readonly string[];
    tz: string | null;
    viewerTz: string;
    locale: Locale;
    /** The trip's pase. */
    href?: string | null;
    /** The route, said when the trip has no legs yet («Barcelona → Zaragoza»). */
    route?: string | null;
    /** Draw each leg's tickets (internal reads only). */
    tickets?: TicketCtx | null;
  }

  let { title = null, legs, people = [], tz, viewerTz, locale, href = null, route = null, tickets = null }: Props = $props();

  let name = $derived(tripGroupName({ title, stages: legs }, (m) => t(`planner.mode_${m}`, locale)) ?? t('planner.kind_travel_day', locale));
  /** The same people in the same order everywhere (Neon M9): by name. */
  let sorted = $derived([...people].sort((a, b) => a.localeCompare(b, locale)));
  let head = $derived(tripGroupHead(name, sorted));
</script>

<div class="tgroup" data-testid="trip-group">
  <!-- The name first, the faces after it: as the day's box says it (Neon M9). -->
  <p class="tgroup__head">
    {#if href}<a class="tgroup__name" {href}>{head}</a>{:else}<span class="tgroup__name">{head}</span>{/if}
    {#if sorted.length > 0}<span class="tgroup__faces" aria-hidden="true"
        >{#each sorted as p (p)}<Avatar home size="xs" name={p} />{/each}</span
      >{/if}
  </p>
  {#if legs.length > 0}
    <ol class="tgroup__legs">
      <!-- The ticket under its leg (Neon M10): «AVE 03071 · cotxe 6». -->
      {#each legs as leg, i (i)}<li>
          <TripLeg {leg} {tz} {viewerTz} {locale} />{#if leg.reference}<span class="tgroup__ref">{leg.reference}</span>{/if}
          {#if tickets && leg.id && ((leg.tickets?.length ?? 0) > 0 || (tickets.canAdd && legTakesTicket(leg.mode)))}<div class="tgroup__tickets">
              <TripTickets
                stageId={leg.id}
                tickets={leg.tickets}
                me={tickets.me}
                names={tickets.names}
                workspaceId={tickets.workspaceId}
                day={tickets.day}
                canAdd={tickets.canAdd && legTakesTicket(leg.mode)}
                production={tickets.production}
                going={tickets.going}
                removable="own"
                {locale}
              />
            </div>{/if}
          {#if tickets && (leg.stops?.length ?? 0) > 0}<div class="tgroup__stops">
              <TripStops stops={leg.stops} workspaceId={tickets.workspaceId} names={tickets.names} me={tickets.me} edits={tickets.production === true} {tz} {viewerTz} city={leg.to_city} {locale} />
            </div>{/if}
        </li>{/each}
    </ol>
  {:else if route}
    <p class="tgroup__route">{route}</p>
  {/if}
</div>

<style>
  @layer components {
    .tgroup {
      display: grid;
      gap: var(--space-2xs);
    }
    .tgroup__head {
      display: flex;
      align-items: center;
      gap: var(--space-2xs);
      margin: 0;
      font-weight: 500;
    }
    .tgroup__faces {
      display: inline-flex;
    }
    /* The faces overlap a little: a group, not a list. */
    .tgroup__faces > :global(* + *) {
      margin-inline-start: calc(var(--space-2xs) * -1);
    }
    .tgroup__name {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--touch-target);
      color: inherit;
    }
    .tgroup__legs {
      margin: 0;
      padding: 0;
      list-style: none;
      display: grid;
      gap: var(--space-2xs);
      font-size: var(--text-s);
    }
    .tgroup__ref {
      display: block;
      font-size: var(--text-xs);
      color: var(--leg-faint, var(--text-faint));
    }
    /* A stop belongs to its leg: air below it before the next one (Neon M2). */
    .tgroup__stops {
      margin-block: var(--space-2xs) var(--space-s);
    }
    .tgroup__route {
      margin: 0;
      font-size: var(--text-s);
      color: var(--leg-faint, var(--text-faint));
    }
  }
</style>
