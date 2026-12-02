<script lang="ts">
  /**
   * One thing of the Day (ADR-247, amending ADR-233 and ADR-237): the day is
   * always the same, one thing or fifteen — the strip, and under it a white
   * box per thing, by hour, that opens its pase. No stops and no buttons: the
   * detail and the editing live in the pase (Marco, 24-11-2026, lámina
   * `dia-abrir/H-cabecera-recomendada.png`).
   *
   * A performance carries a thin dark band on top — dark is «función», as on
   * the strip — with its venue and, when there is one before the curtain,
   * the hour you have to be there («CARGA 16H»). The project speaks once, by
   * its monogram; the state only when it is not closed (never «Confirmada»).
   * A clash is said inside the box it is about.
   */
  import type { Snippet } from 'svelte';
  import Avatar from '$lib/components/Avatar.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import type { ProjectLite } from '$lib/month-events';
  import { accentVarFor } from '$lib/utils/accent';

  interface Props {
    href: string | null;
    project?: ProjectLite | null;
    /** «Función · Vic», «Ensayo?», «Viaje»… with its «?» when it leans. */
    what: string;
    /** The hour as the house writes it, or null («—»). */
    at: string | null;
    noHourWord: string;
    /** Small, under the name: where, and the state only when not closed. */
    sub?: string;
    guess?: boolean;
    /** A performance: its band. `place` left, `call` right («Carga 16h»). */
    band?: { place: string; call: string | null } | null;
    /** The clash sentences this thing is in. */
    clashes?: string[];
    done?: boolean;
    /** One line (ADR-249): the day opened in place in Month or Agenda,
        where a full day has to sit beside its neighbours. */
    compact?: boolean;
    /** A trip's people (P3): their faces after its name, «Furgo · Bernat». */
    faces?: readonly string[];
    /** What goes under the line: a trip's legs (`TripLeg`). */
    children?: Snippet;
  }
  let {
    href,
    project = null,
    what,
    at,
    noHourWord,
    sub = '',
    guess = false,
    band = null,
    clashes = [],
    done = false,
    compact = false,
    faces = [],
    children,
  }: Props = $props();
</script>

<svelte:element
  this={href ? 'a' : 'div'}
  {href}
  class="dbox"
  class:dbox--show={band !== null}
  class:dbox--done={done}
  class:dbox--compact={compact}
  data-testid="day-box"
>
  {#if band}
    <span class="dbox__band"
      ><span class="dbox__place">{band.place}</span>{#if band.call}<span class="dbox__call">{band.call}</span>{/if}</span
    >
  {/if}
  <span class="dbox__in">
    <span class="dbox__at" class:dbox__at--none={at === null} title={at === null ? noHourWord : undefined}
      >{at ?? (compact ? noHourWord : '—')}</span
    >
    <span class="dbox__body">
      <span class="dbox__what" class:guess
        >{#if project}<span class="dbox__mark"
            ><IdentityMark mini accent={accentVarFor(project)} name={project.name} initials={project.initials} /></span
          >{/if}<span>{what}</span>{#if faces.length > 0}<span class="dbox__faces" aria-hidden="true"
            >{#each faces as f (f)}<Avatar home size="xs" name={f} />{/each}</span
          >{/if}</span
      >
      {#if sub}<span class="dbox__sub">{sub}</span>{/if}
      {#if children}<span class="dbox__more">{@render children()}</span>{/if}
      {#each clashes as c (c)}<span class="dbox__clash">{c}</span>{/each}
    </span>
    {#if href}<span class="dbox__go" aria-hidden="true">›</span>{/if}
  </span>
</svelte:element>

<style>
  @layer components {
    .dbox {
      display: grid;
      inline-size: 100%;
      max-inline-size: var(--pass-width);
      overflow: hidden;
      border: var(--line-hairline) solid var(--border-color);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
      color: inherit;
      text-decoration: none;
    }
    a.dbox:hover {
      border-color: var(--text-muted);
    }
    .dbox--show {
      border-color: var(--surface-focus);
    }
    .dbox--done {
      opacity: 0.55;
    }
    /* On dark paper the dimmed box still reads (Neon M9). */
    :global(:root[data-mode='dark']) .dbox--done {
      opacity: 0.75;
    }
    @media (prefers-color-scheme: dark) {
      :global(:root:not([data-mode='light'])) .dbox--done {
        opacity: 0.75;
      }
    }
    .dbox__band {
      display: flex;
      justify-content: space-between;
      gap: var(--space-s);
      padding: var(--space-xs) var(--space-s);
      background: var(--surface-focus);
      color: var(--surface-focus-muted);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--mono-letter-spacing-loose);
      text-transform: uppercase;
    }
    .dbox__place {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    .dbox__call {
      flex: none;
      color: var(--surface-focus-ink);
    }
    .dbox__in {
      display: grid;
      grid-template-columns: 3.5rem minmax(0, 1fr) auto;
      gap: var(--space-s);
      align-items: center;
      padding: var(--space-s);
      min-block-size: var(--touch-target);
    }
    .dbox__faces {
      display: inline-flex;
      margin-inline-start: var(--space-xs);
      vertical-align: middle;
    }
    .dbox__faces > :global(* + *) {
      margin-inline-start: calc(var(--space-2xs) * -1);
    }
    .dbox__more:empty {
      display: none;
    }
    .dbox__more {
      display: grid;
      gap: var(--space-2xs);
      font-size: var(--text-xs);
    }
    .dbox__at {
      font-family: var(--font-mono);
      font-size: var(--text-s);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .dbox--show .dbox__at {
      font-weight: 500;
    }
    .dbox__at--none {
      color: var(--text-muted);
    }
    .dbox__body {
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .dbox__what {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      font-family: var(--font-display);
      font-size: var(--text-l);
      line-height: 1.15;
    }
    .dbox__mark {
      display: inline-flex;
      flex: none;
    }
    .dbox__sub {
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    /* Red is conflict, and only conflict. */
    .dbox__clash {
      font-size: var(--text-s);
      color: var(--signal-clash);
    }
    .dbox__go {
      color: var(--text-muted);
    }
    /* ONE LINE (ADR-249): hour, mark, what · where. The band stays the head
       of its box, flush to the edge; a clash still says itself underneath. */
    .dbox--compact {
      max-inline-size: none;
      border-radius: var(--radius);
    }
    .dbox--compact .dbox__band {
      padding: calc(var(--space-xs) * 0.75) var(--space-s);
    }
    .dbox--compact .dbox__in {
      grid-template-columns: 3.5rem minmax(0, 1fr) auto;
      gap: var(--space-xs);
      padding: var(--space-xs) var(--space-s);
      min-block-size: 2.5rem;
    }
    /* «all day» / «todo el día» in place of an hour (25-11): two short lines
       at most, never over the mark beside it. */
    .dbox--compact .dbox__at {
      font-size: var(--text-xs);
      white-space: normal;
      line-height: 1.15;
    }
    .dbox--compact .dbox__body {
      display: block;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    /* A trip's legs wrap: their destination and «llega» are the point
       (Neon B2), never cut at the box's edge. */
    .dbox--compact .dbox__more {
      white-space: normal;
    }
    .dbox--compact:has(.dbox__more:not(:empty)) .dbox__body {
      white-space: normal;
    }
    .dbox--compact .dbox__what {
      display: inline-flex;
      font-family: inherit;
      font-size: var(--text-s);
      line-height: 1.3;
    }
    .dbox--compact .dbox__sub {
      font-size: var(--text-xs);
    }
    .dbox--compact .dbox__sub::before {
      content: ' · ';
    }
    .dbox--compact .dbox__clash {
      display: block;
      white-space: normal;
      font-size: var(--text-xs);
    }
  }
</style>
