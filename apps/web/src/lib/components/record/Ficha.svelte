<script lang="ts">
  /**
   * Ficha: la ficha abierta de una cosa (ADR-307). La tarjeta de Hoy es la
   * misma pieza plegada; aquí crece y enseña lo que no le cabía, siempre en
   * el mismo orden (`$lib/ficha`):
   *
   *   ┌ VIAJE · IDA                      [Confirmado ▾] ┐  la cabeza, oscura:
   *   │ Girona → Zaragoza                          9h   │  1 qué es y cuándo
   *   │ sáb 30 nov · llegáis hacia las 12h40            │
   *   │ [ Salimos ahora ]                               │  2 lo que toca ahora
   *   └─────────────────────────────────────────────────┘
   *     Dónde · Quién va · el detalle                      3, 4, 5 en papel
   *     FALTA  Nadie confirmado para ir   apuntar          6 una sola voz, al final
   *     Bolo 2 funciones · 5.200 € ›                       7 el dinero, si se puede leer
   *
   * Dibuja lo que le dan y no deriva nada: cada ficha (día, viaje, función,
   * bolo) pone su título, su acción del momento y sus bloques. Todo se edita
   * tocando el dato, en su fila (ADR-139 p4, p7): los bloques de dentro ya
   * guardan al elegir.
   *
   * En la hoja, la cabeza sangra hasta los bordes y se une con la barra de la
   * hoja, que se oscurece con ella (`Peek`): la tarjeta oscura que crece es
   * esta cabeza. Fuera de la hoja (una página) es una pieza con su radio. La
   * hoja pasa cuánto sangrar por contrato (`--ficha-bleed-*`).
   */
  import type { Snippet } from 'svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import MissingBand, { type MissingItem } from '$lib/components/MissingBand.svelte';
  import { fichaPieces } from '$lib/ficha';
  import type { Locale } from '$lib/i18n';
  import { accentVarFor } from '$lib/utils/accent';
  import SavedLine from '$lib/components/SavedLine.svelte';
  import Phrase from '$lib/components/Phrase.svelte';
  import type { Phrase as PhraseWords } from '$lib/phrase';
  import type { SavedMark } from '$lib/saved-mark.svelte';
  import { peekChrome } from '$lib/peek-chrome';

  interface Props {
    locale: Locale;
    /** De quién es: su monograma, en la línea de arriba. */
    project?: { slug: string | null; name: string; accent: string | null; initials?: string | null } | null;
    /** La línea de arriba, la de la tarjeta: cuándo, desde ahora («Cena en 55 min», «Hoy»). */
    eye?: string;
    /** «Ahora»: un paso de peso, nunca solo color. */
    eyeNow?: boolean;
    /** La prisa de la pantalla (la de la tarjeta): ámbar y un paso de peso. */
    eyeUrgent?: boolean;
    /** El estado, como etiqueta (un menú para quien puede cambiarlo). */
    tag?: Snippet;
    /** El mismo título que la tarjeta plegada, en una línea (para quien no ve y los tests). */
    title: string;
    /** LA FRASE (ADR-310): «Viaje a **Palma**», el tipo en fino y el sitio con peso; manda sobre `title`. */
    phrase?: PhraseWords | null;
    /** El hueco de la hora, en su sitio, cuando falta (`HourGap`). */
    gap?: Snippet;
    /** La hora al tamaño del título, a la derecha («9h»). */
    at?: string | null;
    /** La hora es una puerta: cambiar cuándo, en su sitio. */
    atDoor?: { label: string; onclick: () => void; testid?: string } | null;
    /** Una opción se inclina: el título y su línea (regla 18). */
    leans?: boolean;
    /** Cuándo y dónde en una línea, debajo del título. */
    sub?: string;
    /** La línea de debajo con sus puertas (la fecha, el sitio), en vez de `sub`. */
    subline?: Snippet;
    /** «Guardado · Deshacer», en la cabeza tras un cambio de lo que dice (el estado, el día). */
    saved?: SavedMark | null;
    /** 2 · Lo que toca ahora, en la cabeza: lo que la pregunta o el aviso dicen. */
    now?: Snippet;
    /** Las acciones de la pieza (una grande y dos pequeñas): al pie de la hoja, fijas. */
    acts?: Snippet;
    /** 3 · Dónde. */
    where?: Snippet;
    /** 4 · Quién va. */
    who?: Snippet;
    /** 5 · El detalle: tramos y billetes, escaleta, hoja de ruta, notas. */
    detail?: Snippet;
    /** 6 · Lo que falta: una lista corta al final, una sola voz. */
    missing?: readonly MissingItem[];
    /** 7 · El dinero: el bolo en una línea (solo si se puede leer). */
    money?: Snippet;
    /** El nombre de la ficha para quien no ve. */
    label?: string;
    testid?: string;
  }

  let {
    locale,
    project = null,
    eye = '',
    eyeNow = false,
    eyeUrgent = false,
    tag,
    title,
    phrase = null,
    gap,
    at = null,
    atDoor = null,
    leans = false,
    sub = '',
    subline,
    saved = null,
    now,
    acts,
    where,
    who,
    detail,
    missing = [],
    money,
    label,
    testid = 'ficha',
  }: Props = $props();

  const pieces = fichaPieces('open');

  /* IN THE SHEET, the acts go to its foot and the head to its bar once it has
     gone up (ADR-319); the ficha that leaves takes its own back. */
  const chrome = peekChrome();
  $effect(() => {
    if (!chrome) return;
    const foot = acts ?? null;
    chrome.foot = foot;
    chrome.compact = compactLine;
    return () => {
      if (chrome.foot === foot) chrome.foot = null;
      if (chrome.compact === compactLine) chrome.compact = null;
    };
  });
</script>

{#snippet markOf()}
  {#if project}<span class="ficha__mark"
      ><IdentityMark mini accent={accentVarFor(project)} name={project.name} initials={project.initials ?? null} /></span
    >{/if}
{/snippet}

<!-- The head in one line, for the sheet's bar when the big one has gone up. -->
{#snippet compactLine()}
  <span class="ficha__eye ficha__compact-eye"
    >{@render markOf()}<span class="ficha__rel" class:ficha__rel--now={eyeNow} class:ficha__rel--urgent={eyeUrgent}>{eye}</span></span
  >
  <span class="ficha__compact-line"
    ><span class="ficha__compact-phrase">{#if phrase}<Phrase {phrase} {leans} />{:else}{title}{/if}</span
    >{#if at}<span class="ficha__compact-at">{at}</span>{/if}</span
  >
{/snippet}

<article class="ficha" aria-label={label} data-testid={testid}>
  <header class="ficha__head on-focus" data-testid="ficha-head">
    {#if eye || tag || saved?.current || project}
      <div class="ficha__eyeline">
        <span class="ficha__eye" data-testid="ficha-eye"
          >{@render markOf()}<span class="ficha__rel" class:ficha__rel--now={eyeNow} class:ficha__rel--urgent={eyeUrgent}>{eye}</span></span
        >
        <span class="ficha__tag"
          >{#if saved}<SavedLine {saved} {locale} testid="ficha-saved" />{/if}{#if tag}{@render tag()}{/if}</span
        >
      </div>
    {/if}
    <div class="ficha__lead">
      <h1 class="ficha__title" class:guess={leans && !phrase} data-testid="ficha-title" aria-label={phrase ? title : undefined}
        >{#if phrase}<Phrase {phrase} {leans} />{:else}{title}{/if}</h1
      >
      {#if !gap && at && atDoor}<button
          type="button"
          class="ficha__at ficha__at--door"
          aria-label={atDoor.label}
          data-testid={atDoor.testid ?? 'ficha-at'}
          onclick={atDoor.onclick}>{at}</button
        >{:else if !gap && at}<span class="ficha__at" data-testid="ficha-at">{at}</span>{/if}
    </div>
    <!-- The gap under the phrase, as on the card (ADR-319: the head is the card). -->
    {#if gap}{@render gap()}{/if}
    {#if subline}
      <div class="ficha__sub">{@render subline()}</div>
    {:else if sub}
      <p class="ficha__sub" class:guess={leans}>{sub}</p>
    {/if}
    {#if pieces.has('now') && now}<div class="ficha__now" data-piece="now">{@render now()}</div>{/if}
    {#if acts && !chrome}<div class="ficha__now ficha__acts" data-piece="acts">{@render acts()}</div>{/if}
  </header>

  {#if pieces.has('where') && where}<div class="ficha__piece" data-piece="where">{@render where()}</div>{/if}
  {#if pieces.has('who') && who}<div class="ficha__piece" data-piece="who">{@render who()}</div>{/if}
  {#if pieces.has('detail') && detail}<div class="ficha__piece" data-piece="detail">{@render detail()}</div>{/if}
  {#if pieces.has('missing') && missing.length > 0}
    <div class="ficha__piece" data-piece="missing"><MissingBand items={[...missing]} {locale} /></div>
  {/if}
  {#if pieces.has('money') && money}<div class="ficha__piece ficha__money" data-piece="money">{@render money()}</div>{/if}
</article>

<style>
  @layer components {
    .ficha {
      display: flex;
      flex-direction: column;
      gap: var(--space-l);
    }
    /* THE HEAD: the card that grew. On a page, a piece with its radius; in
       the sheet it bleeds to the edges and meets the sheet's dark bar. */
    .ficha__head {
      display: grid;
      gap: var(--space-s);
      margin-inline: calc(-1 * var(--ficha-bleed-inline, 0rem));
      margin-block-start: calc(-1 * var(--ficha-bleed-top, 0rem));
      padding: var(--space-s) var(--ficha-head-pad-inline, var(--space-m)) var(--space-m);
      border-radius: var(--ficha-head-radius, var(--radius-xl));
    }
    .ficha__eyeline {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-s);
    }
    .ficha__eye {
      display: flex;
      align-items: center;
      min-inline-size: 0;
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing-loose);
      text-transform: uppercase;
      color: var(--surface-focus-muted);
    }
    .ficha__mark {
      display: inline-flex;
      flex: none;
      margin-inline-end: var(--space-xs);
    }
    .ficha__tag {
      display: inline-flex;
      align-items: center;
      gap: var(--space-s);
    }
    .ficha__tag {
      --saved-line-ink: var(--surface-focus-muted);
    }
    /* THE STATE IS A FACT, NOT A HEADLINE (ADR-319): the word and its dot in
       the line's quiet ink, no box; a door only by its caret and, under the
       pointer, an underline. */
    .ficha__tag :global(.pass__tag) {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--surface-focus-muted);
      font: inherit;
      font-size: var(--text-s);
      cursor: pointer;
    }
    .ficha__tag :global(button.pass__tag:hover) {
      color: var(--surface-focus-ink);
      text-decoration: underline;
      text-decoration-thickness: var(--line-hairline);
      text-underline-offset: var(--link-underline-offset);
    }
    .ficha__tag :global(.pass__tag::before) {
      content: '';
      inline-size: var(--dot-s);
      block-size: var(--dot-s);
      border-radius: var(--radius-50);
      background: currentColor;
    }
    .ficha__tag :global(.pass__tag .status-caret) {
      color: var(--surface-focus-faint);
    }
    /* «Ahora» with a step of weight and the full ink; the screen's hurry in
       amber and a step of weight: never by colour alone (rule 23). */
    .ficha__rel--now {
      color: var(--surface-focus-ink);
      font-weight: var(--today-weight);
    }
    .ficha__rel--urgent {
      color: var(--signal-urgent);
      font-weight: var(--signal-urgent-weight);
    }
    /* The head in one line, in the sheet's bar (ADR-319). */
    .ficha__compact-line {
      display: flex;
      align-items: baseline;
      gap: var(--space-s);
      min-inline-size: 0;
      font-family: var(--font-display);
      font-size: var(--text-xl);
      line-height: 1.15;
      color: var(--surface-focus-ink);
    }
    .ficha__compact-phrase {
      flex: 1;
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ficha__compact-at {
      flex: none;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    /* What and its hour, one size (rule 6), as on the card: the one
       headline of the head. The gap of a missing hour goes under it. */
    .ficha__lead {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-s);
      font-family: var(--font-display);
      font-size: var(--display-piece);
      line-height: 1.02;
    }
    .ficha__title {
      flex: 1 1 10rem; /* the phrase's least before its hour drops under it */
      min-inline-size: 0;
      margin: 0;
      font: inherit;
      color: inherit;
      text-wrap: balance;
      overflow-wrap: anywhere;
    }
    .ficha__title:focus {
      outline: none;
    }
    .ficha__at {
      flex: none;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    /* The hour that changes when touched: the figure itself, underlined only
       under the pointer (no dotted line at rest, ADR-319). */
    .ficha__at--door {
      appearance: none;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    @media (hover: hover) {
      .ficha__at--door:hover {
        text-decoration: underline;
        text-decoration-color: var(--surface-focus-faint);
        text-decoration-thickness: var(--line-hairline);
        text-underline-offset: var(--said-mark-offset);
      }
    }
    .ficha__sub {
      margin: 0;
      font-size: var(--text-m);
      color: var(--surface-focus-muted);
    }
    /* A door on the line under the title (the date, the place): the word
       itself, underlined only under the pointer. */
    .ficha__sub :global(.ficha__door) {
      appearance: none;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: inherit;
      cursor: pointer;
    }
    @media (hover: hover) {
      .ficha__sub :global(.ficha__door:hover) {
        color: var(--surface-focus-ink);
        text-decoration: underline;
        text-decoration-color: var(--surface-focus-faint);
        text-decoration-thickness: var(--line-hairline);
        text-underline-offset: var(--said-mark-offset);
      }
    }
    .ficha__now {
      display: grid;
      gap: var(--space-s);
    }
    .ficha__now:empty {
      display: none;
    }
    .ficha__piece {
      display: flex;
      flex-direction: column;
      gap: var(--space-l);
      min-inline-size: 0;
    }
    .ficha__piece:empty {
      display: none;
    }
    /* A block of a piece: its serif head and its rows (rule 11). */
    .ficha :global(.ficha-section) {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    .ficha :global(.ficha-section__head) {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-s);
      margin: 0;
    }
    /* A ROW SAYS LABEL · VALUE · VERB (ADR-319): the verb as a word beside
       its datum («Mapa», «Llamar»), never another box with the same act. */
    .ficha :global(.ficha-row) {
      display: grid;
      grid-template-columns: var(--record-label-inline) minmax(0, 1fr) auto;
      align-items: baseline;
      gap: var(--space-2xs) var(--space-s);
      margin: 0;
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      font-size: var(--text-s);
    }
    .ficha :global(.ficha-row__note) {
      display: block;
      color: var(--text-muted);
    }
    .ficha :global(.ficha-row__label) {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    /* An hour is written as hours are (rule 22): «12h», never «12H». */
    .ficha :global(.ficha-row__label--hour) {
      text-transform: none;
      font-variant-numeric: tabular-nums;
    }
    /* The empty thing, in its place: «+ hotel», «+ tramo». */
    .ficha :global(.ficha-add) {
      appearance: none;
      justify-self: start;
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-s);
      cursor: pointer;
    }
    @media (hover: hover) {
      .ficha :global(.ficha-add:hover) {
        color: var(--text-color);
      }
    }
    @media (pointer: coarse) {
      .ficha :global(.ficha-add) {
        min-block-size: var(--touch-target);
      }
    }
    /* THE THUMB'S ACTS (design-system rule 13): equal parts across the
       width; on paper in the ficha's body, on the head's ink when they are
       what touches now. */
    .ficha :global(.ficha-acts) {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(var(--ficha-act-min), 1fr));
      gap: var(--space-xs);
    }
    .ficha :global(.ficha-act) {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--space-xs);
      min-block-size: var(--field-size);
      padding: 0 var(--space-s);
      border: 0;
      border-radius: var(--radius);
      background: var(--bg-box);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
      text-decoration: none;
      cursor: pointer;
    }
    @media (hover: hover) {
      .ficha :global(.ficha-act:hover) {
        background: var(--bg-box-hover);
        text-decoration: none;
      }
      .ficha__head :global(.ficha-act:hover) {
        background: var(--surface-focus-act-hover);
      }
    }
    .ficha__head :global(.ficha-act) {
      background: var(--surface-focus-act);
      color: var(--surface-focus-ink);
    }
    /* Changing the day or the place in place: bare fields on the head's ink. */
    .ficha__sub :global(.pass__in) {
      min-inline-size: 0;
      padding: 0 0 var(--line-hairline);
      border: 0;
      border-block-end: var(--line-hairline) solid var(--surface-focus-rule);
      background: none;
      color: inherit;
      font: inherit;
      font-size: max(var(--text-field-min), 1em);
      color-scheme: dark;
    }
    .ficha__sub :global(.pass__in:focus) {
      outline: none;
      border-block-end-color: var(--surface-focus-muted);
    }
    .ficha__sub :global(.ficha__place-edit) {
      display: grid;
      gap: var(--space-s);
      margin-block-start: var(--space-s);
      padding-block-start: var(--space-s);
      border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
    }
    .ficha__sub :global(.pass__btn) {
      padding: var(--space-2xs) var(--space-s);
      border: var(--line-hairline) solid var(--surface-focus-rule);
      border-radius: var(--radius);
      background: var(--surface-focus-act);
      color: inherit;
      font: inherit;
      font-size: var(--text-s);
      cursor: pointer;
    }
    .ficha__sub :global(.pass__btn:hover) {
      background: var(--surface-focus-act-hover);
    }
    /* The money line: one row with its door at the end. */
    .ficha__money {
      font-size: var(--text-s);
    }
  }
</style>
