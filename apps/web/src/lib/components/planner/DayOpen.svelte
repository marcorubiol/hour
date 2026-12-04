<script lang="ts">
  /**
   * EL DÍA ABIERTO (ADR-342): la ficha de papel de un día, la misma en el Mes,
   * la Agenda abierta, la Ruta y el Tablero. Arriba, el número grande con el día
   * y el mes al lado (regla 8) y la flecha que lo cierra; debajo, lo del día en
   * orden de hora en una columna de horas, sin eje ni puntos; el choque una vez,
   * con su raya a la izquierda de lo que pisa y su frase debajo; las ausencias
   * que la vista enseña; las puertas en filas de 44 px con «›»; y al pie, la
   * nota del día (`foot`). Sin «+»: el del marco crea en el día abierto.
   *
   * Qué filas y en qué orden lo decide `$lib/day-open`; aquí solo se dibuja.
   */
  import type { Snippet } from 'svelte';
  import { fade } from 'svelte/transition';
  import type { DayAbsenceIn, DayOpenVM } from '$lib/day-open';
  import { formatMonth, localeWeekdayLong } from '$lib/datetime';
  import { accentVarFor } from '$lib/utils/accent';
  import PhraseView from '$lib/components/Phrase.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import Avatar from '$lib/components/Avatar.svelte';

  interface Props {
    iso: string;
    vm: DayOpenVM;
    /** BCP-47, for the weekday and the month. */
    locale: string;
    /** Marks only when they inform (ADR-286). */
    marks: boolean;
    /** «Quién falta» is on (or the Agenda): the clash says who with the calm face. */
    faces: boolean;
    /** The absence of a person that covers the day, to open from the clash's face. */
    absenceOf: (personId: string) => DayAbsenceIn | null;
    emptyWord: string;
    closeLabel: string;
    onClose: () => void;
    onAway: (a: DayAbsenceIn) => void;
    foot?: Snippet;
  }

  let { iso, vm, locale, marks, faces, absenceOf, emptyWord, closeLabel, onClose, onAway, foot }: Props = $props();

  const FADE = { duration: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180 };
  let empty = $derived(vm.rows.length === 0 && vm.aways.length === 0);
  /* Nothing to say in the hour column (a day off alone): the column goes, the row does not hang to the right. */
  let bare = $derived(vm.rows.every((r) => !r.at && !r.atWord));
</script>

<!-- Another day changes in the same card: its content fades in, so the change is seen. -->
<!-- An absence in the voice of content (revisión 234, C1): who, then until when; an option leans. -->
{#snippet away(a: DayAbsenceIn)}
  <span class="do__door-w" class:guess={a.tentative}>{a.who} <span class="do__door-sub">{a.rest}</span></span>
{/snippet}

{#key iso}
  <article class="do" class:do--bare={bare} data-testid="day-open" data-day={iso} in:fade={FADE}>
    <header class="do__head">
      <span class="do__n">{Number(iso.slice(8, 10))}</span>
      <span class="do__dm"
        ><span class="do__wd">{localeWeekdayLong(iso, locale)}</span><span class="do__mo">{formatMonth(iso, locale)}</span></span
      >
      <button type="button" class="do__close hit" aria-label={closeLabel} aria-expanded="true" data-testid="day-open-close" onclick={onClose}
        ><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 10.5 8 6l4.5 4.5" /></svg></button
      >
    </header>

    {#each vm.rows as r (r.key)}
      <div class="do__row" class:do__row--step={r.step} class:do__row--clash={Boolean(r.clash)} data-testid="day-open-row">
        {#if !bare}<span class="do__at" class:guess={r.leans} class:do__at--word={!r.at}>{r.at ?? r.atWord ?? ''}{#if r.at && r.leans}?{/if}</span>{/if}
        <span class="do__main">
          {#if r.href}
            <a class="do__what do__what--door hit" href={r.href}
              >{#if marks && r.project}<IdentityMark mini accent={accentVarFor(r.project)} name={r.project.name} initials={r.project.initials} />{/if}<PhraseView
                phrase={r.phrase}
                leans={r.leans}
              /><span class="do__go" aria-hidden="true">›</span></a
            >
          {:else}
            <span class="do__what"
              >{#if marks && r.project && !r.step}<IdentityMark mini accent={accentVarFor(r.project)} name={r.project.name} initials={r.project.initials} />{/if}{#if r.step}{r.phrase.kind}{:else}<PhraseView
                  phrase={r.phrase}
                  leans={r.leans}
                />{/if}</span
            >
          {/if}
          {#if r.sub}<span class="do__sub" class:guess={r.leans}>{r.sub}</span>{/if}
          {#if r.clash}
            {@const c = r.clash}
            {@const who = faces && c.personIds.length === 1 ? absenceOf(c.personIds[0]) : null}
            <span class="do__clash" data-testid="day-open-clash"
              >{#if who?.blackoutId}<button type="button" class="do__clash-who hit" onclick={() => onAway(who)}
                  ><Avatar size="xs" name={who.subject} home decorative />{c.text}</button
                >{:else}<span>{c.text}</span>{/if}{#each c.fixes as f (f.href)}<span aria-hidden="true">·</span><a class="do__clash-fix hit" href={f.href}
                  >{f.label} ›</a
                >{/each}</span
            >
          {/if}
        </span>
      </div>
    {/each}

    {#each vm.aways as a (a.key)}
      {#if a.blackoutId}
        <button
          type="button"
          class="do__door do__away hit"
          data-testid="day-away-edit"
          onclick={() => onAway(a)}
          >{@render away(a)}<span class="do__go" aria-hidden="true">›</span></button
        >
      {:else}
        <p class="do__door do__away">{@render away(a)}</p>
      {/if}
    {/each}

    {#if empty}<p class="do__empty" data-testid="day-open-empty">{emptyWord}</p>{/if}

    {#each vm.doors as d (d.key)}
      <a class="do__door hit" href={d.href} data-testid="day-open-door"
        ><span class="do__door-w">{d.label}{#if d.sub}<span class="do__door-sub">{' · '}{d.sub}</span>{/if}</span><span class="do__go" aria-hidden="true">›</span></a
      >
    {/each}

    {#if foot}<div class="do__foot">{@render foot()}</div>{/if}
  </article>
{/key}

<style>
  @layer components {
    /* A ficha (rule 2): paper, the soft edge; never a second filled surface. */
    .do {
      --do-pad: var(--space-m);
      display: grid;
      padding: var(--space-xs) var(--do-pad) 0;
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
      background: var(--bg-ultra-light);
      color: var(--text-color);
      min-inline-size: 0;
      /* The face's ring is cut from this paper, not the page's (rule 7). */
      --avatar-paper: var(--bg-ultra-light);
    }
    /* Rule 8: the big number, the day and the month beside it. */
    .do__head {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      min-block-size: var(--day-open-row);
    }
    .do__n {
      font-family: var(--font-display);
      font-size: var(--display-tile);
      line-height: 1;
      color: var(--heading-color);
      font-variant-numeric: tabular-nums;
    }
    .do__dm {
      display: grid;
      line-height: 1.25;
    }
    .do__wd {
      font-family: var(--font-display);
      font-size: var(--text-m);
      color: var(--heading-color);
    }
    .do__mo {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-muted);
    }
    .do__close {
      display: grid;
      place-items: center;
      inline-size: var(--day-open-row);
      block-size: var(--day-open-row);
      margin-inline: auto calc(-1 * var(--space-s));
      padding: 0;
      border: 0;
      border-radius: var(--btn-border-radius);
      background: none;
      color: var(--text-muted);
      cursor: pointer;
      transition: background var(--transition), color var(--transition);
    }
    .do__close:hover {
      background: var(--bg-hover);
      color: var(--heading-color);
    }
    .do__close svg {
      inline-size: var(--icon-size);
      block-size: var(--icon-size);
      fill: none;
      stroke: currentColor;
      stroke-width: var(--icon-stroke);
    }

    /* THE DAY IN HOURS (§ 3): the hour in its column says the order. */
    .do__row {
      position: relative;
      display: grid;
      grid-template-columns: var(--step-hour) minmax(0, 1fr);
      column-gap: var(--space-s);
      align-items: baseline;
      min-block-size: var(--day-open-row);
      padding-block: var(--space-xs);
    }
    .do--bare .do__row {
      grid-template-columns: minmax(0, 1fr);
    }
    .do__at {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      font-weight: var(--lead-weight);
      color: var(--text-color);
      font-variant-numeric: tabular-nums;
    }
    .do__at--word,
    .do__row--step .do__at {
      font-weight: 400;
      color: var(--text-muted);
    }
    .do__main {
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    /* The mark, the phrase (it wraps inside itself) and, on a door, its «›» at the end. */
    .do__what {
      display: flex;
      align-items: baseline;
      gap: var(--space-xs);
      font-size: var(--text-m);
      overflow-wrap: anywhere;
    }
    .do__what > :global(.phrase) {
      flex: 1 1 auto;
      min-inline-size: 0;
    }
    .do__row--step .do__what {
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .do__what--door {
      color: inherit;
      text-decoration: none;
    }
    .do__what--door:hover,
    .do__what--door:hover .do__go {
      color: var(--heading-color);
    }
    .do__sub {
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    /* THE CLASH, ONCE (§ 2): a rule at the ficha's edge, in its own line style
       (a theme without chroma draws it double, rule 23), and its sentence. */
    .do__row--clash::before {
      content: '';
      position: absolute;
      inset-block: 0;
      inset-inline-start: calc(-1 * var(--do-pad));
      border-inline-start: var(--line-thick) var(--signal-clash-style) var(--signal-clash);
    }
    .do__clash {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2xs) var(--space-xs);
      font-size: var(--text-s);
      font-weight: var(--signal-urgent-weight);
      color: var(--signal-clash);
    }
    .do__clash-who {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      cursor: pointer;
    }
    .do__clash-fix {
      color: inherit;
      text-decoration: none;
    }
    /* On a finger, each act of the clash is a real 44 px box (revisión 234, B2):
       its reach never reaches into «Hoja de ruta» below, nor its neighbour. */
    @media (pointer: coarse) {
      .do__clash {
        row-gap: 0;
      }
      .do__clash-who,
      .do__clash-fix {
        display: inline-flex;
        align-items: center;
        min-block-size: var(--touch-target);
      }
    }
    .do__clash-fix:hover,
    .do__clash-who:hover {
      color: var(--signal-clash-strong);
    }

    /* The doors (§ 4): a row of 44 px with «›», in the voice of content. */
    .do__door {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      inline-size: 100%;
      min-block-size: var(--day-open-row);
      margin: 0;
      padding: 0;
      border: 0;
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      background: none;
      font: inherit;
      font-size: var(--text-m);
      text-align: start;
      color: inherit;
      text-decoration: none;
    }
    a.do__door:hover,
    a.do__door:hover .do__go,
    button.do__door:hover .do__door-w,
    button.do__door:hover .do__go {
      color: var(--heading-color);
    }
    button.do__door {
      cursor: pointer;
    }
    .do__door-sub {
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .do__go {
      color: var(--text-muted);
    }
    .do__empty {
      margin: 0;
      padding-block: var(--space-xs) var(--space-s);
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .do__foot {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
  }
</style>
