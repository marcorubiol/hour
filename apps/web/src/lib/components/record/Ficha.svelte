<script lang="ts">
  /**
   * Ficha — la ficha abierta v4 ("La tarjeta que crece" en móvil + 2 columnas
   * en escritorio).
   *
   * Anatomía fiel a las Hoy Cards v4:
   *   ┌─ Tarjeta oscura que crece (.ficha__card.on-focus) ────────────┐
   *   │ [MK] Estado ▾                       HOY · EN 55 MIN           │
   *   │ Función en **Toulouse**                           21h         │ ← único título; en móvil se fija y encoge al subir
   *   │ Théâtre Garonne · sáb 30 nov                                  │
   *   │ (aviso / salida si toca: `now`)                               │
   *   │ ── Escaleta oscura vertical (`timeline`, 1 cajón abierto) ──  │
   *   │ (acciones v4 al pie en escritorio; fijas en `Peek` en móvil)  │
   *   └───────────────────────────────────────────────────────────────┘
   *   ┌─ Papel cálido (--bg) con tarjetas elevadas (--bg-ultra-light) ┐
   *   │ Por preparar (solo hasta la víspera)                          │
   *   │ Gente (chips con inicial + tarjeta de contacto)               │
   *   │ Papeles (hojas técnicas, hoja de ruta, nota compartida, etc.) │
   *   │ Dinero y Gastos (gastos para todo el equipo; bolo con permiso)│
   *   └───────────────────────────────────────────────────────────────┘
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
    /** De quién es: su monograma (`--mark-head`), a la izquierda de la cabecera. */
    project?: { slug: string | null; name: string; accent: string | null; initials?: string | null } | null;
    /** Cuándo desde ahora («Hoy · en 55 min», «Mañana»): siempre a la derecha, sobre la hora. */
    eye?: string;
    /** «Ahora»: un paso de peso, nunca solo color. */
    eyeNow?: boolean;
    /** La prisa de la pantalla: ámbar y un paso de peso. */
    eyeUrgent?: boolean;
    /** El estado editable (menú): junto al monograma a la izquierda. */
    tag?: Snippet;
    /** Menú `···` opcional para la barra superior de la hoja. */
    more?: Snippet;
    /** Título accesible y de respaldo. */
    title: string;
    /** La frase v4 («Función en **Toulouse**»). */
    phrase?: PhraseWords | null;
    /** La hora grande a la derecha («21h»). */
    at?: string | null;
    /** Puerta para cambiar la hora (tocar «21h» edita la hora, nunca la fecha). */
    atDoor?: { label: string; onclick: () => void; testid?: string; popovertarget?: string; anchorName?: string } | null;
    /** Editor inline de hora (cuando la hora se edita en su sitio). Pasar `undefined` cuando no se edita. */
    timeEdit?: Snippet;
    /** Una opción se inclina y lleva `grain` + borde discontinuo (regla 18). */
    leans?: boolean;
    /** Subtítulo plano bajo el título. */
    sub?: string;
    /** Subtítulo interactivo (puertas de sala y fecha). */
    subline?: Snippet;
    /** «Guardado · Deshacer» en la cabeza. */
    saved?: SavedMark | null;
    /** Lo que toca ahora dentro de la tarjeta oscura (`TripDeparture`, `HoldDecide`). */
    now?: Snippet;
    /** Escaleta oscura vertical integrada dentro de la tarjeta oscura que crece. */
    timeline?: Snippet;
    /** Acciones v4 (fijas al pie de la hoja en móvil; al pie de la tarjeta oscura en escritorio). */
    acts?: Snippet;
    /** ADR-344: la ficha de una función que es hoy. La cabecera entera (marca,
        estado, título, hora, fecha y sala) se queda fija mientras el día se
        desplaza; las demás fichas la encogen al subir. */
    pinned?: boolean;
    /** ADR-344 § 8: una fila fija sobre las acciones, en el móvil (las cuatro puertas). */
    dock?: Snippet;
    /** Nuevo orden en papel: Por preparar (pre-bolo), Gente y Hilos, Sala, Papeles, Dinero. */
    prep?: Snippet;
    people?: Snippet;
    venue?: Snippet;
    papers?: Snippet;
    money?: Snippet;
    /** Dossier Sereno (5++): columna derecha unificada (aviso + Equipo + matriz 2×2 con detalle en sitio). */
    dossier?: Snippet;
    /** Slots heredados (compatibilidad con BoloRecord). */
    where?: Snippet;
    who?: Snippet;
    detail?: Snippet;
    missing?: readonly MissingItem[];
    /** Nombre accesible de la ficha. */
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
    more,
    title,
    phrase = null,
    at = null,
    atDoor = null,
    timeEdit,
    leans = false,
    sub = '',
    subline,
    saved = null,
    now,
    timeline,
    acts,
    pinned = false,
    dock,
    prep,
    people,
    venue,
    papers,
    money,
    dossier,
    where,
    who,
    detail,
    missing = [],
    label,
    testid = 'ficha',
  }: Props = $props();

  const pieces = fichaPieces('open');
  const chrome = peekChrome();

  let hasPaper = $derived(
    Boolean(
      dossier ||
        prep ||
        people ||
        venue ||
        papers ||
        money ||
        (pieces.has('where') && where) ||
        (pieces.has('who') && who) ||
        (pieces.has('detail') && detail) ||
        (pieces.has('missing') && missing.length > 0),
    ),
  );
  /** Split 2-column mode on desktop whenever the ficha uses the grown card (`timeline`) + paper. */
  let splitMode = $derived(Boolean(timeline && hasPaper));

  $effect(() => {
    if (!chrome) return;
    const foot = acts ?? null;
    const moreMenu = more ?? null;
    const dockRow = dock ?? null;
    chrome.foot = foot;
    chrome.dock = dockRow;
    chrome.compact = null;
    chrome.stickyHead = true;
    chrome.more = moreMenu;
    return () => {
      if (chrome.foot === foot) chrome.foot = null;
      if (chrome.dock === dockRow) chrome.dock = null;
      if (chrome.more === moreMenu) chrome.more = null;
      chrome.stickyHead = false;
    };
  });
  $effect(() => {
    if (!chrome) return;
    chrome.focusOnly = !hasPaper;
    return () => {
      chrome.focusOnly = false;
    };
  });
</script>

{#snippet markOf()}
  {#if project}<span class="ficha__mark"
      ><IdentityMark
        size="var(--mark-head)"
        accent={accentVarFor(project)}
        name={project.name}
        initials={project.initials ?? null}
      /></span
    >{/if}
{/snippet}

{#snippet headOf()}
  {#if eye || tag || saved?.current || project}
    <div class="ficha__top on-focus" class:grain={leans} data-testid="ficha-head">
      <div class="ficha__eyeline">
        <span class="ficha__id">
          {@render markOf()}
          {#if tag}<span class="ficha__tag">{@render tag()}</span>{/if}
        </span>
        <span class="ficha__when-meta" data-testid="ficha-eye">
          {#if saved}<SavedLine {saved} {locale} testid="ficha-saved" />{/if}
          {#if eye}<span class="ficha__eye"
              ><span class="ficha__rel" class:ficha__rel--now={eyeNow} class:ficha__rel--urgent={eyeUrgent}>{eye}</span></span
            >{/if}
        </span>
      </div>
    </div>
  {/if}

  <header class="ficha__sticky on-focus" class:grain={leans} data-testid="peek-compact">
    <div class="ficha__lead">
      <h1 class="ficha__title" class:guess={leans && !phrase} data-testid="ficha-title" aria-label={phrase ? title : undefined}
        >{#if phrase}<Phrase {phrase} {leans} />{:else}{title}{/if}</h1
      >
      {#if timeEdit}
        <div class="ficha__time-edit">{@render timeEdit()}</div>
      {:else if at && atDoor}
        <button
          type="button"
          class="ficha__at ficha__at--door"
          aria-label={atDoor.label}
          data-testid={atDoor.testid ?? 'ficha-at'}
          popovertarget={atDoor.popovertarget}
          style:anchor-name={atDoor.anchorName}
          onclick={atDoor.onclick}>{at}</button
        >
      {:else if at}
        <span class="ficha__at" data-testid="ficha-at">{at}</span>
      {/if}
    </div>
  </header>
{/snippet}

{#snippet subOf()}
  {#if subline}
    <div class="ficha__sub">{@render subline()}</div>
  {:else if sub}
    <p class="ficha__sub" class:guess={leans}>{sub}</p>
  {/if}
{/snippet}

<article
  class="ficha"
  class:ficha--split={splitMode}
  class:ficha--in-peek={Boolean(chrome)}
  class:ficha--pinned={pinned}
  class:ficha--focus-only={!hasPaper}
  aria-label={label}
  data-testid={testid}
>
  <div
    class="ficha__card on-focus"
    class:grain={leans}
    class:ficha__card--hold={leans}
    class:ficha__card--glow={Boolean(project)}
    style:--ficha-accent={project ? accentVarFor(project) : undefined}
  >
    <div class="ficha__card-scroll">
      {#if pinned}
        <div class="ficha__pin on-focus" class:grain={leans} data-testid="ficha-pin">
          {@render headOf()}
          {@render subOf()}
        </div>
      {:else}
        {@render headOf()}
      {/if}

      <div class="ficha__card-body on-focus" class:grain={leans} class:ficha__card-body--hold={leans}>
        {#if !pinned}{@render subOf()}{/if}
        {#if pieces.has('now') && now}<div class="ficha__now" data-piece="now">{@render now()}</div>{/if}
        {#if timeline}
          <div class="ficha__timeline" data-piece="timeline">
            {@render timeline()}
          </div>
        {/if}
      </div>
    </div>

    {#if acts && (!chrome || splitMode)}
      <div class="ficha__card-foot" class:ficha__card-foot--desktop={Boolean(chrome && splitMode)} data-piece="acts">
        {@render acts()}
      </div>
    {/if}
  </div>

  {#if hasPaper}
    <div class="ficha__paper" class:ficha__paper--dossier={Boolean(dossier)}>
      {#if dossier}
        <div class="ficha__dossier">{@render dossier()}</div>
      {:else}
        {#if prep}<div class="ficha__piece" data-piece="prep">{@render prep()}</div>{/if}
        {#if pieces.has('where') && where}<div class="ficha__piece" data-piece="where">{@render where()}</div>{/if}
        {#if people}<div class="ficha__piece" data-piece="people">{@render people()}</div>
        {:else if pieces.has('who') && who}<div class="ficha__piece" data-piece="who">{@render who()}</div>{/if}
        {#if venue}<div class="ficha__piece" data-piece="venue">{@render venue()}</div>{/if}
        {#if papers}<div class="ficha__piece" data-piece="papers">{@render papers()}</div>{/if}
        {#if pieces.has('detail') && detail}<div class="ficha__piece" data-piece="detail">{@render detail()}</div>{/if}
        {#if pieces.has('missing') && missing.length > 0}
          <div class="ficha__piece" data-piece="missing"><MissingBand items={[...missing]} {locale} /></div>
        {/if}
        {#if pieces.has('money') && money}<div class="ficha__piece ficha__money" data-piece="money">{@render money()}</div>{/if}
      {/if}
    </div>
  {/if}
</article>

<style>
  @layer components {
    .ficha {
      display: flex;
      flex-direction: column;
      gap: 0;
      min-inline-size: 0;
    }

    /* Standalone (outside Peek): regular rounded dark card + paper below */
    .ficha__card {
      display: flex;
      flex-direction: column;
      border-radius: var(--ficha-head-radius, var(--radius-xl));
      overflow: hidden;
    }
    .ficha__card-scroll {
      display: flex;
      flex-direction: column;
    }
    .ficha__top {
      padding: var(--space-m) var(--ficha-head-pad-inline, var(--space-l)) var(--space-2xs);
    }
    .ficha__sticky {
      position: relative;
      padding: var(--space-2xs) var(--ficha-head-pad-inline, var(--space-l)) var(--space-xs);
    }
    .ficha__card-body {
      display: grid;
      gap: var(--space-s);
      padding: 0 var(--ficha-head-pad-inline, var(--space-l)) var(--space-m);
    }
    .ficha__card-body--hold {
      border-block-end: var(--line-hairline) dashed var(--surface-focus-rule);
    }
    .ficha--focus-only .ficha__card-body--hold {
      border-block-end: 0;
    }

    /* INSIDE PEEK ON MOBILE: flatten `.ficha__card` & `.ficha__card-scroll`
       via `display: contents` so the SINGLE real `.ficha__sticky` title bar
       sticks across both the timeline AND the entire warm paper column! */
    .ficha--in-peek .ficha__card,
    .ficha--in-peek .ficha__card-scroll {
      display: contents;
    }
    .ficha--in-peek .ficha__top,
    .ficha--in-peek .ficha__sticky,
    .ficha--in-peek .ficha__card-body {
      margin-inline: calc(-1 * var(--ficha-bleed-inline, 0rem));
    }
    .ficha--in-peek .ficha__top {
      /* Clears the floating × button in the top-right corner on initial view */
      padding-block-start: calc(var(--sheet-close) + var(--space-xs));
    }
    .ficha--in-peek .ficha__sticky {
      position: sticky;
      inset-block-start: 0;
      z-index: 4;
    }
    .ficha--in-peek .ficha__sticky::after {
      content: '';
      position: absolute;
      inset-inline: 0;
      inset-block-end: 0;
      block-size: var(--line-hairline);
      background: var(--surface-focus-rule);
      opacity: var(--ficha-scroll-p, 0);
      pointer-events: none;
    }

    /* Smooth compositor-only shrinking of the SAME real title as you scroll up */
    @keyframes ficha-condense {
      from {
        transform: scale(1);
      }
      to {
        transform: scale(0.72);
      }
    }
    @keyframes ficha-stuck-rule {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }

    @media (prefers-reduced-motion: no-preference) {
      .ficha--in-peek .ficha__lead {
        transform-origin: left center;
        transform: scale(calc(1 - var(--ficha-scroll-p, 0) * 0.28));
      }
      @supports ((animation-timeline: scroll()) and (animation-range: 0% 100%)) {
        .ficha--in-peek .ficha__lead {
          transform: none;
          animation: ficha-condense linear both;
          animation-timeline: scroll(nearest block);
          animation-range: 0rem 4.5rem;
        }
        .ficha--in-peek .ficha__sticky::after {
          opacity: 0;
          animation: ficha-stuck-rule linear both;
          animation-timeline: scroll(nearest block);
          animation-range: 2.25rem 5rem;
        }
      }
    }

    /* ADR-344 § 6: the today ficha keeps its whole head fixed (mark, state,
       title, hour, date and room, and the rule) while the day scrolls. */
    .ficha__pin {
      display: grid;
      padding-block-end: var(--space-s);
      border-block-end: var(--line-hairline) solid var(--surface-focus-rule);
    }
    .ficha__pin .ficha__sub {
      padding-inline: var(--ficha-head-pad-inline, var(--space-l));
    }
    .ficha--pinned :global(.ro--focus) {
      margin-block-start: 0;
      border-block-start: 0;
    }
    .ficha--in-peek .ficha__pin {
      position: sticky;
      inset-block-start: 0;
      z-index: 4;
      margin-inline: calc(-1 * var(--ficha-bleed-inline, 0rem));
    }
    .ficha--in-peek .ficha__pin > .ficha__top,
    .ficha--in-peek .ficha__pin > .ficha__sticky {
      position: static;
      margin-inline: 0;
    }
    .ficha--in-peek .ficha__pin .ficha__sticky::after {
      display: none;
    }
    .ficha--in-peek.ficha--pinned .ficha__lead {
      animation: none;
      transform: none;
    }

    .ficha__eyeline {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-s);
    }
    .ficha__id {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      min-inline-size: 0;
    }
    .ficha__when-meta {
      display: inline-flex;
      align-items: center;
      gap: var(--space-s);
      margin-inline-start: auto;
      --saved-line-ink: var(--surface-focus-muted);
    }
    .ficha__eye {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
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
    }
    .ficha__tag {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
    }
    .ficha__tag :global(.pass__tag) {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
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
      text-decoration: none;
    }
    .ficha__tag :global(.pass__tag::before) {
      content: '';
      inline-size: var(--dot-s);
      block-size: var(--dot-s);
      border-radius: var(--radius-50);
      background: currentColor;
    }
    .ficha__tag :global(.pass__tag .status-caret) {
      font-size: 0.72em;
      line-height: 1;
      margin-inline-start: calc(-1 * var(--space-2xs));
      color: var(--surface-focus-faint);
    }
    .ficha__rel--now {
      color: var(--surface-focus-ink);
      font-weight: var(--today-weight);
    }
    .ficha__rel--urgent {
      color: var(--signal-urgent);
      font-weight: var(--signal-urgent-weight);
    }

    /* Lead row: Phrase + big editable hour */
    .ficha__lead {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-s);
      font-family: var(--font-display);
      font-size: var(--display-piece);
      line-height: 1.04;
    }
    .ficha__title {
      flex: 1 1 10rem;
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
        opacity: 0.8;
      }
    }
    .ficha__time-edit {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      font-family: var(--font-sans);
      font-size: var(--text-m);
    }
    .ficha__sub {
      margin: 0;
      font-size: var(--text-m);
      color: var(--surface-focus-muted);
    }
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
      }
    }
    .ficha__now {
      display: grid;
      gap: var(--space-s);
    }
    .ficha__now:empty {
      display: none;
    }
    .ficha__timeline {
      min-inline-size: 0;
    }
    .ficha__card-foot {
      flex: none;
      display: grid;
      gap: var(--space-xs);
      padding: var(--space-s) var(--ficha-head-pad-inline, var(--space-l)) var(--space-m);
      border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
    }
    /* On mobile inside Peek, chrome.foot owns the fixed footer; show card-foot only on desktop split */
    .ficha__card-foot--desktop {
      display: none;
    }
    /* One door to the team thread per screen: on the desktop split the
       «Equipo» preview already sits beside the card in the paper column, so
       the round chat icon in the card's foot would be a second door. On
       mobile the paper is scrolled below the card and the icon stays. */
    .ficha__card--glow {
      background:
        radial-gradient(20rem 12rem at 8% 0%, color-mix(in oklch, var(--ficha-accent) 18%, transparent), transparent 72%),
        var(--surface-focus);
    }
    .ficha__card-foot--desktop :global(.piece__chat) {
      display: none;
    }
    .ficha__card-foot :global(.piece__acts--card) {
      gap: var(--space-xs);
    }
    .ficha__card-foot :global(.piece__act) {
      margin: 0;
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) solid color-mix(in oklch, var(--surface-focus-ink) 10%, transparent);
      border-radius: var(--radius-m);
      background: color-mix(in oklch, var(--surface-focus-ink) 6%, transparent);
      transition: background var(--transition), border-color var(--transition);
    }
    @media (hover: hover) {
      .ficha__card-foot :global(.piece__act:hover) {
        background: color-mix(in oklch, var(--surface-focus-ink) 11%, transparent);
        border-color: color-mix(in oklch, var(--surface-focus-ink) 18%, transparent);
      }
    }
    .ficha__dossier {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      max-inline-size: 34rem;
      min-inline-size: 0;
    }

    /* «LIBRO DE GIRA»: continuous warm paper (--bg ground), one firm hairline
       between sections (as in Cuentas), light hairlines between the rows of a
       section, no boxes, no dashed pills. */
    .ficha__paper {
      display: flex;
      flex-direction: column;
      gap: 0;
      padding-block-start: var(--space-xs);
      min-inline-size: 0;
    }
    .ficha__piece {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      min-inline-size: 0;
      padding: var(--space-m) 0;
      background: none;
      border: 0;
      border-radius: 0;
      box-shadow: none;
      border-block-start: var(--line-hairline) solid var(--border-color-dark);
    }
    .ficha__piece:first-child {
      border-block-start: 0;
      padding-block-start: var(--space-s);
    }
    .ficha__piece:empty {
      display: none;
    }

    /* DESKTOP 2-COLUMN SPLIT (Option B) */
    @media (min-width: 64rem) {
      .ficha--split {
        flex: 1;
        min-block-size: 0;
        display: grid;
        grid-template-columns: minmax(0, 1.02fr) minmax(0, 0.98fr);
        grid-template-rows: minmax(0, 1fr);
        gap: 0;
      }
      .ficha--split .ficha__card {
        display: flex;
        flex-direction: column;
        margin: 0;
        border-radius: 0;
        min-block-size: 0;
        overflow: hidden;
      }
      .ficha--split .ficha__card-scroll {
        display: flex;
        flex-direction: column;
        gap: var(--space-xs);
        flex: 1;
        min-block-size: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: var(--space-l) var(--space-l) var(--space-l);
      }
      .ficha--split .ficha__top,
      .ficha--split .ficha__sticky,
      .ficha--split .ficha__card-body {
        margin-inline: 0;
        padding: 0;
        background: transparent;
      }
      .ficha--split .ficha__sticky {
        position: static;
      }
      .ficha--split .ficha__sticky::after {
        display: none;
      }
      .ficha--split .ficha__lead {
        animation: none;
        transform: none;
      }
      .ficha--split .ficha__card-body--hold {
        border-block-end: 0;
      }
      /* The pinned head reaches the card's edges, so the project's glow
         behind it draws the same as the card's (one glow, no darker band). */
      .ficha--split.ficha--pinned .ficha__card-scroll {
        padding-block-start: 0;
      }
      .ficha--split .ficha__pin {
        margin-inline: calc(-1 * var(--space-l));
        padding: var(--space-l) var(--space-l) var(--space-s);
        background: var(--surface-focus);
      }
      .ficha--split .ficha__card--glow .ficha__pin {
        background:
          radial-gradient(20rem 12rem at 8% 0%, color-mix(in oklch, var(--ficha-accent) 18%, transparent), transparent 72%),
          var(--surface-focus);
      }
      .ficha--split .ficha__pin .ficha__sub {
        padding-inline: 0;
      }
      .ficha--split .ficha__card-foot--desktop {
        display: grid;
      }
      .ficha--split .ficha__paper {
        min-block-size: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: calc(var(--sheet-close) + var(--space-s)) var(--space-xl) var(--space-xxl);
        background: var(--bg);
        gap: 0;
      }
      .ficha--split .ficha__piece {
        max-inline-size: 34rem;
        padding-block: var(--space-m);
      }
      .ficha--split .ficha__piece:first-child {
        padding-block-start: var(--space-2xs);
      }
    }

    /* Shared section & editorial row grammar inside Ficha paper */
    .ficha :global(.ficha-section) {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      padding: 0;
      min-inline-size: 0;
    }
    .ficha :global(.ficha-section__head) {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-s);
      margin: 0;
      padding: 0;
    }
    /* Quiet verbs at the end of a section's head («Cambiar de sala…», «+ Añadir»). */
    .ficha :global(.ficha-section__acts) {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: flex-end;
      gap: var(--space-2xs) var(--space-m);
      min-inline-size: 0;
      font-size: var(--text-s);
    }
    .ficha :global(.ficha-section__meta) {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing);
      font-variant-numeric: tabular-nums;
      color: var(--text-faint);
      white-space: nowrap;
    }
    .ficha__piece :global(.block-title) {
      margin: 0;
      padding: 0;
    }
    .ficha :global(.ficha-row) {
      display: grid;
      grid-template-columns: var(--ficha-label-inline) minmax(0, 1fr) auto;
      align-items: baseline;
      gap: var(--space-2xs) var(--space-s);
      margin: 0;
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      font-size: var(--text-s);
    }
    .ficha :global(.ficha-row:last-child) {
      border-block-end: 0;
      padding-block-end: 0;
    }
    .ficha :global(.ficha-row__act) {
      justify-self: end;
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-s);
      white-space: nowrap;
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
    .ficha :global(.ficha-row__label--hour) {
      text-transform: none;
      font-variant-numeric: tabular-nums;
    }

    /* The editorial key-value line of the paper («Libro de gira»): the key
       muted at the start, the value in ink at the end, an optional quiet verb
       after it; a light hairline above each line. Used by Sala, Papeles and
       Gastos for facts and for the one quiet «+ …» line an empty part keeps. */
    .ficha :global(.ficha-kv) {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: baseline;
      gap: var(--space-2xs) var(--space-s);
      margin: 0;
      padding-block: var(--space-xs);
      border-block-start: var(--divider-light);
      font-size: var(--text-s);
      line-height: 1.4;
    }
    .ficha :global(.ficha-kv:not(:has(> .ficha-kv__act:not(:empty)))) {
      grid-template-columns: auto minmax(0, 1fr);
    }
    /* A mono `.ficha-row` followed by a kv line (Dinero: the bolo, then
       Gastos) keeps one hairline between them, not two. */
    .ficha :global(.ficha-row:has(+ .ficha-kv, + * > .ficha-kv:first-child)) {
      border-block-end: 0;
    }
    .ficha :global(.ficha-kv__key) {
      color: var(--text-muted);
      white-space: nowrap;
    }
    .ficha :global(.ficha-kv__val) {
      min-inline-size: 0;
      text-align: end;
      font-weight: 500;
      color: var(--heading-color);
      overflow-wrap: anywhere;
    }
    .ficha :global(.ficha-kv__val--quiet) {
      font-weight: 400;
      color: var(--text-muted);
    }
    .ficha :global(.ficha-kv__act) {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-s);
      white-space: nowrap;
    }
    .ficha :global(.ficha-kv__act:empty) {
      display: none;
    }

    /* Compact preparation checklist row: tight status mark next to the text
       (never a wide mono column leaving a gap after `!`). */
    .ficha :global(.ficha-prep) {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: baseline;
      gap: var(--space-2xs) var(--space-xs);
      margin: 0;
      padding-block: var(--space-xs);
      border-block-start: var(--divider-light);
      font-size: var(--text-s);
      line-height: 1.4;
    }
    .ficha :global(.ficha-prep__mark) {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      font-weight: 600;
      color: var(--text-faint);
      min-inline-size: 1ch;
      text-align: center;
    }
    .ficha :global(.ficha-prep__mark--urgent) {
      color: var(--signal-urgent);
    }
    .ficha :global(.ficha-prep__text) {
      min-inline-size: 0;
      color: var(--heading-color);
    }
    .ficha :global(.ficha-prep__verb) {
      display: inline-block;
    }
    .ficha :global(.ficha-prep__verb::first-letter) {
      text-transform: uppercase;
    }

    /* Tactile people chips & contact rows */
    .ficha :global(.ficha-chips) {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
      align-items: center;
    }
    .ficha :global(.ficha-person) {
      appearance: none;
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      padding: var(--space-2xs) var(--space-s) var(--space-2xs) var(--space-2xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: var(--bg-ultra-light);
      color: var(--heading-color);
      font: inherit;
      /* The face's house ring cuts its slot out of the pill (ADR-324). */
      --avatar-paper: var(--bg-ultra-light);
      font-size: var(--text-s);
      line-height: 1.2;
    }
    .ficha :global(button.ficha-person) {
      cursor: pointer;
    }
    @media (hover: hover) {
      .ficha :global(button.ficha-person:hover) {
        border-color: var(--border-color-dark);
        background: var(--bg-box);
      }
    }
    .ficha :global(.ficha-person--out) {
      color: var(--text-faint);
      background: transparent;
    }
    .ficha :global(.ficha-person--out .ficha-person__name) {
      text-decoration: line-through;
    }
    .ficha :global(.ficha-person__role) {
      color: var(--text-muted);
      font-size: var(--text-xs);
    }
    .ficha :global(.ficha-person--open) {
      border-style: dashed;
      border-color: var(--border-color-dark);
      background: transparent;
      color: var(--text-muted);
    }
    .ficha :global(.ficha-contact) {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      padding-block: var(--space-xs);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .ficha :global(.ficha-contact__who) {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    .ficha :global(.ficha-contact__info) {
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .ficha :global(.ficha-contact__name) {
      font-size: var(--text-s);
      font-weight: 500;
      color: var(--heading-color);
    }
    .ficha :global(.ficha-contact__role) {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .ficha :global(.ficha-call) {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      min-block-size: var(--control-size-s);
      padding: 0 var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-circle);
      background: var(--bg-ultra-light);
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      text-decoration: none;
      cursor: pointer;
      flex: none;
    }
    @media (hover: hover) {
      .ficha :global(.ficha-call:hover) {
        background: var(--bg-box-hover);
      }
    }

    /* Team-only private note enclosure: the ONE dashed box on paper (Rule 20) */
    .ficha :global(.ficha-note) {
      display: grid;
      gap: var(--space-xs);
      padding: var(--space-s) var(--space-m);
      border: var(--line-hairline) dashed var(--signal-team-edge);
      border-radius: var(--radius-m);
      transition: border-color var(--transition);
    }
    .ficha :global(.ficha-note:focus-within) {
      border-color: var(--border-color-dark);
    }
    .ficha :global(.ficha-note:has(.ynotes--remote)) {
      border-color: var(--info);
    }
    .ficha :global(.ficha-note__label) {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing);
      text-transform: uppercase;
      color: var(--text-faint);
    }

    .ficha :global(.ficha-add) {
      appearance: none;
      justify-self: start;
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      min-block-size: var(--control-size-s);
      padding: 0 var(--space-s);
      border: var(--line-hairline) dashed var(--border-color-dark);
      border-radius: var(--radius-circle);
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      cursor: pointer;
      transition: background var(--transition), border-color var(--transition), color var(--transition);
    }
    @media (hover: hover) {
      .ficha :global(.ficha-add:hover) {
        border-style: solid;
        background: var(--bg-box);
        color: var(--text-color);
      }
    }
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
      border-radius: var(--btn-border-radius);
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
      }
    }
    .ficha__card :global(.pass__in) {
      min-inline-size: 0;
      padding: 0 0 var(--line-hairline);
      border: 0;
      border-block-end: var(--line-hairline) solid var(--surface-focus-rule);
      background: none;
      color: inherit;
      font: inherit;
      font-size: max(var(--text-field-min), 1em);
      color-scheme: var(--surface-focus-scheme);
    }
    .ficha__card :global(.pass__in:focus) {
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
    .ficha__card :global(.pass__btn) {
      padding: var(--space-2xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--btn-border-radius);
      background: var(--bg-box);
      color: inherit;
      font: inherit;
      font-size: var(--text-s);
      cursor: pointer;
    }
    @media (hover: hover) {
      .ficha__card :global(.pass__btn:hover) {
        background: var(--bg-box-hover);
      }
    }
    .ficha__money {
      font-size: var(--text-s);
    }
  }
</style>
