<script lang="ts">
  /**
   * IdentityMark — the marks of what is OURS: the company and its shows (and
   * a show's line). Letters are ours; people are a circle (`Avatar`) and
   * outside organizations a square with a drawing (`ChatMonogram`), so no
   * letters here ever stand for someone from outside (ADR-324).
   *
   * Presentational only: it renders the tinted monogram tile (and, in the
   * `full` variant, the name beside it). Interactivity — tap-to-edit — is
   * added by the surfaces that host an editor (the identity popover), never
   * baked in here, so the mark can sit inside a link (calendar event) without
   * nesting interactive elements.
   *
   * Variable contract (philosophy §3): the caller sets `--c` (the accent as a
   * CSS value — `var(--accent-N)` or a literal). The mark derives its own soft
   * background and *legible* foreground from it; the foreground is forced to
   * a fixed lightness via relative-color so 2–3 letters stay readable across
   * every hue.
   *
   * Three variants:
   *   - compact (default) — tint + monogram. Dense chips, list rows.
   *   - full               — tint + monogram + name. Legends, headers.
   *   - bare               — tint only, no letters (same 5:3 tile).
   *
   * ── A TILE FOR THREE (Marco, 2026-11-16, ADR-210) ───────────────────────
   * One measure and one proportion at every size and for 1, 2 or 3
   * characters: a 5:3 cell (width = height × 5/3) drawn for three letters
   * in mono, what does not fill it is centred. The letters never set the
   * width, so a column of monograms starts its names on one vertical. The
   * company's letters keep that same measure on their stage.
   *
   * ── THE COMPANY IS THE STAGE (Marco, 2026-12-02, ADR-324) ───────────────
   * A company is not a subject you look at, it is where its shows stand. So
   * it has no box: its letters in the display serif, lowercase (the norm of
   * `spaceName`), on a line of ink that runs under the shows it carries —
   * `mc VR` standing on one stage. Alone, the stage carries its own letters,
   * or a word («Todo»). Three rules keep it from reading as underlined text:
   * the line overhangs what stands on it, it is never thinner than 2px, and
   * everything on it shares one BASELINE (serif, mono and sans all sit on
   * the same line, so `mc`, `VR` and «Todo» align). The stage pads its top
   * as much as line + bottom pad, so the letters sit on the box's centre and
   * a host that centres the mark (the island) centres the letters.
   *
   * ── ITS SYMBOL (ADR-327) ───────────────────────────────────────────────
   * A company that has one (`space.mark`, `workspace.mark_url`) stands its
   * symbol on the stage instead of its letters: a square of the letters'
   * height, drawn in the stage's ink through its transparency (a CSS mask
   * over `currentColor`), never in its own colours — hue is the shows'.
   *
   * ── MORE THAN ONE SHOW (ADR-306) ────────────────────────────────────────
   * `also` adds project cells after the first, each with its own hue, all on
   * the same stage.
   *
   * ── A LINE (ADR-324) ────────────────────────────────────────────────────
   * `kind` (a line's `line_kind`) hangs a square cell off the show's tile,
   * touching: the show, then the glyph of its kind ringed in the show's hue
   * (`VR│→`, a tour of Vol Ras). Only with one show; a surface that has no
   * room asks for the show alone.
   *
   * ── MONOGRAM + NAME IS ALWAYS A PACK (Marco, 2026-08-09) ────────────────
   * The mark and the name are one object, and the mark comes FIRST — in the
   * reading direction, whichever direction that is. So no surface assembles
   * that pair by hand: it asks for `variant="full"`, and if it needs the pair
   * turned it asks for `run="down"` (a show only: no surface turns a stage).
   */
  import { markText, spaceName } from '$lib/utils/identity';
  import { lineKindGlyph } from '$lib/utils/line-kind';
  import { appLocale, t } from '$lib/i18n';

  interface Props {
    /** Accent as a CSS value: var(--accent-N) or a literal color. Without
        it there is no project cell: the company alone (with `space`), or in
        `full` just the name beside it. */
    accent?: string | null;
    /** Stored monogram; when absent it derives from `name`. */
    initials?: string | null;
    /** Entity name — used for the `full` label, aria, and derived initials. */
    name?: string | null;
    variant?: 'compact' | 'full' | 'bare';
    /** Base tile size; overridable per context via the `--mark` var. */
    size?: string;
    /**
     * THE DENSE TREATMENT — `--mark-mini` tall (12 by 20), a flat corner,
     * and NO RING: at this size a 1px ring takes 15% of the tile and closes
     * on the letters. Every Planner drawing uses it.
     */
    mini?: boolean;
    /**
     * THE STAGE. Give it the company and the mark stands on it: `mc VR`.
     * Pass it WITHOUT an accent and the stage carries the company alone, or
     * with a word in `full` («mc Todo», the selector's form).
     */
    space?: { name?: string | null; initials?: string | null; mark?: string | null } | null;
    /** WHICH WAY THE PACK RUNS. `across` is the sentence; `down` is the
        spine (the board's rail). A show only. */
    run?: 'across' | 'down';
    /** More project cells after the first (ADR-306). */
    also?: { accent: string; initials?: string | null; name?: string | null }[];
    /** A line's kind: its glyph in a cell hung off the show (ADR-324). */
    kind?: string | null;
    /** Inside a control that already names it: hidden from assistive tech,
        so the name is not read twice. */
    decorative?: boolean;
  }

  let {
    accent,
    initials,
    name,
    variant = 'compact',
    size,
    mini = false,
    space = null,
    run = 'across',
    also = [],
    kind = null,
    decorative = false,
  }: Props = $props();

  let text = $derived(variant === 'bare' ? '' : markText({ initials, name }));
  let label = $derived(name ?? text ?? t('picker.kind_project', appLocale()));
  /** The company's letters — the SAME derivation as any monogram, set low by
      the one writer of the norm. */
  let spaceText = $derived(space ? spaceName(markText(space)) : '');
  let spaceLabel = $derived(spaceName(space?.name ?? spaceText));
  let kindGlyph = $derived(kind && accent && also.length === 0 ? lineKindGlyph(kind) : '');
  /** In `full`, the name goes ON the stage when nothing else stands there
      («mc Todo»); beside the pack otherwise. */
  let nameOnStage = $derived(Boolean(space) && !accent && variant === 'full' && Boolean(name));
</script>

{#snippet cells()}
  {#if accent}
    <span class="mark__chip" class:mark__chip--line={Boolean(kindGlyph)} role="img" aria-label={label}>{text}</span>
    {#if kindGlyph}<span class="mark__kind" aria-hidden="true">{kindGlyph}</span>{/if}
    {#each also as cell, i (i)}
      <span
        class="mark__chip"
        role="img"
        aria-label={cell.name ?? markText(cell)}
        style={`--c: ${cell.accent}`}
      >{variant === 'bare' ? '' : markText(cell)}</span>
    {/each}
  {/if}
{/snippet}

<span
  class="mark mark--{variant}"
  class:mark--mini={mini}
  class:mark--addr={Boolean(space)}
  class:mark--down={run === 'down'}
  aria-hidden={decorative || undefined}
  style={`${accent ? `--c: ${accent}` : ''}${size ? `; --mark: ${size}` : ''}`}
>
  {#if space}
    <span class="mark__stage">
      {#if space.mark}
        <!-- The path is the app's own (`/m/ws/…/mark/…`, a CHECK in the base): safe in a url(). -->
        <span class="mark__space mark__space--symbol" role="img" aria-label={spaceLabel} style={`--mark-src: url("${space.mark}")`}
        ></span>
      {:else}
        <span class="mark__space" role="img" aria-label={spaceLabel}>{spaceText}</span>
      {/if}
      {@render cells()}
      {#if nameOnStage}<span class="mark__name mark__name--stage">{name}</span>{/if}
    </span>
  {:else}
    {@render cells()}
  {/if}
  {#if variant === 'full' && name && !nameOnStage}
    <span class="mark__name">{name}</span>
  {/if}
</span>

<style>
  @layer components {
    .mark {
      /* base tile size — override per context by setting --mark */
      --_m: var(--mark, 1.125rem);
      --_r: calc(var(--_m) * 0.28);

      display: inline-flex;
      align-items: center;
      gap: var(--mark-name-gap, var(--space-2xs, 0.375rem));
      min-inline-size: 0;
    }
    /* Soft tint + forced-legible fg (relative color: same hue, fixed
       lightness → contrast holds on every hue). Worked out on each cell too,
       so a cell of `also` that sets its own --c takes its own hue. */
    .mark,
    .mark__chip {
      --_c: var(--c, var(--accent-1));
      --_bg: color-mix(in oklch, var(--_c) var(--identity-tint), var(--identity-tint-base));
      --_fg: oklch(from var(--_c) var(--identity-ink-l) c h);
      --_bd: color-mix(in oklch, var(--_c) 26%, transparent);
    }

    /* ── the tile · 5:3, three characters wide (ADR-210) ──────────────
       A box the letters never size (`bare` included). Mono at 500; no
       tracking; its own case, so a host that sets capitals cannot turn
       `MdA` into `MDA`. */
    .mark__chip,
    .mark__space {
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      block-size: var(--_m);
      inline-size: calc(var(--_m) * 5 / 3);
      font-family: var(--font-mono);
      font-size: calc(var(--_m) * 0.54);
      font-weight: 500;
      line-height: 1;
      letter-spacing: 0;
      text-transform: none;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .mark__chip {
      border-radius: var(--_r);
      background: var(--_bg);
      color: var(--_fg);
      box-shadow: 0 0 0 var(--line-hairline) var(--_bd) inset;
    }

    /* ── a line · the kind's cell, hung off the show (ADR-324) ──────── */
    .mark__chip--line {
      border-start-end-radius: 0;
      border-end-end-radius: 0;
    }
    .mark__kind {
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      block-size: var(--_m);
      inline-size: var(--_m);
      border-start-end-radius: var(--_r);
      border-end-end-radius: var(--_r);
      background: var(--identity-tint-base);
      color: var(--_fg);
      box-shadow: 0 0 0 var(--line-hairline) color-mix(in oklch, var(--_c) 60%, transparent) inset;
      font-family: var(--font-sans);
      font-size: calc(var(--_m) * 0.66);
      line-height: 1;
    }

    /* ── mini · the dense treatment (see the `mini` prop) ─────────────── */
    .mark--mini {
      /* 12 tall, so 20 wide. THE FLOOR IS HERE: the moment its letters go
         it is a coloured dot again. */
      --_m: var(--mark-mini);
      /* A flatter corner: at this size a rounder tile loses the letters. */
      --_r: var(--radius-xs);
    }
    .mark--mini .mark__chip {
      /* The smallest text step, capped where three mono letters still fit
         the 20 wide tile when that step grows on touch and in «stress». */
      font-size: min(var(--text-2xs), calc(var(--_m) * 0.75));
      box-shadow: none;
    }

    /* ── the stage · the company and what stands on it (ADR-324) ──────
       Its line overhangs, is never under 2px, and pads the top as much as
       line + bottom so the letters sit on the box's centre. */
    .mark__stage {
      --_line: clamp(2px, calc(var(--_m) * 0.09), 3px);
      --_pad: max(1.5px, calc(var(--_m) * 0.08));
      display: inline-flex;
      align-items: baseline;
      gap: calc(var(--_m) * 0.18);
      flex: none;
      padding-block: calc(var(--_pad) + var(--_line)) var(--_pad);
      padding-inline: max(0.1875rem, calc(var(--_m) * 0.2));
      /* A host on another paper (the island's chip, turned dark when open)
         passes its own ink here; the line follows it. */
      color: var(--mark-space-ink, var(--heading-color));
      border-block-end: var(--_line) solid color-mix(in oklch, currentColor 72%, transparent);
    }
    .mark__space {
      inline-size: auto;
      min-inline-size: calc(var(--_m) * 5 / 3);
      font-family: var(--font-display);
      font-size: calc(var(--_m) * 0.78);
      font-weight: 600;
      line-height: var(--_m);
      color: inherit;
    }
    /* The symbol: a square the letters' height, in the stage's ink. Empty,
       so it stands on the shared baseline by its foot. */
    .mark__space--symbol {
      min-inline-size: 0;
      inline-size: var(--_m);
      block-size: var(--_m);
      background: currentColor;
      mask: var(--mark-src) center / contain no-repeat;
    }
    .mark--addr .mark__name:not(.mark__name--stage) {
      margin-inline-start: var(--mark-name-gap, var(--space-2xs, 0.375rem));
    }
    .mark--addr {
      gap: 0;
    }
    .mark__name--stage {
      line-height: var(--_m);
    }

    /* The name's contract: a host may cap it (`--mark-name-max`), give it
       its own ink (`--mark-name-ink`) and its own air from the cells
       (`--mark-name-gap`, on the mark). */
    .mark__name {
      max-inline-size: var(--mark-name-max, none);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--mark-name-ink, var(--text-color));
    }

    /* ── run: down · the same pack, turned ─────────────────────────────
       THE WHOLE PACK TURNS, tile included (Marco, 2026-08-09). Everything
       reads bottom-up — the spine reading — so the stack is REVERSED too,
       which keeps DOM order (mark, then name) true once the axis flips. The
       tile's box is written in logical properties, so it stands on end by
       construction. */
    .mark--down {
      flex-direction: column-reverse;
      align-items: center;
      min-block-size: 0;
    }
    .mark--down .mark__chip,
    .mark--down .mark__name {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
    }
    .mark--down .mark__name {
      color: inherit;
      max-block-size: 100%;
    }
  }
</style>
