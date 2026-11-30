<script lang="ts">
  /**
   * IdentityMark — the project identity monogram that replaces the color dot
   * everywhere it appears (calendar chips, lists, legends, detail headers).
   *
   * Presentational only: it renders the tinted monogram tile (and, in the
   * `full` variant, the name beside it). Interactivity — tap-to-edit — is
   * added by the surfaces that host an editor (the identity popover), never
   * baked in here, so the mark can sit inside a link (calendar event) without
   * nesting interactive elements.
   *
   * Variable contract (philosophy §3): the caller sets `--c` (the accent as a
   * CSS value — `var(--accent-N)` or a literal). The mark derives its own soft
   * background and *legible* foreground from it. The soft tint reuses the
   * ScopeGlyph tile recipe; the foreground is forced to a fixed lightness via
   * relative-color so 2–3 letters stay readable across all 12 hues — the one
   * thing the letter-less dot never had to solve.
   *
   * Three variants:
   *   - compact (default) — tint + monogram. Dense chips, list rows.
   *   - full               — tint + monogram + name. Legends, headers.
   *   - bare               — tint only, no letters. The anti-dot fallback for
   *                          contexts too tight for text (same 5:3 tile, so
   *                          it never regresses to a foreign circle).
   *
   * ── A TILE FOR THREE (Marco, 2026-11-16, ADR-210) ───────────────────────
   * One measure and one proportion at every size and for 1, 2 or 3
   * characters: a 5:3 cell (width = height × 5/3) drawn for three letters
   * in mono, what does not fill it is centred. The letters never set the
   * width, so a column of monograms starts its names on one vertical. Where
   * a tile and its address (2 × 5:3) do not fit, the surface asks for the
   * project alone; the tile never shrinks.
   *
   * ── ONE MARK, TWO LEVELS (Marco, 2026-08-09) ────────────────────────────
   * There is no such thing as a SPACE mark anywhere in this app: a space is
   * not a subject you look at, it is the address a project lives at. So the
   * monogram grows ONE CELL TO THE LEFT and reads as one — `mk│MM` — with
   * the space in LOWERCASE and untinted, and the project in caps with its
   * hue. The lowercase is what orders the reading: the eye lands on the
   * tinted block first and takes the space as context. Inside one box,
   * because that is the only thing that keeps it from reading as loose text.
   *
   * The space cell is OPEN ON THE RIGHT — square corner, no edge — where a
   * project follows it. Alone (no `accent`), it CLOSES: with «Todo» or a
   * person's name beside it, it is not waiting for anyone (ADR-306).
   *
   * ── MORE THAN ONE SHOW (ADR-306) ────────────────────────────────────────
   * `also` adds project cells after the first, touching: `mc│MdF│VR`, the
   * selector saying two shows at once. Each cell carries its own hue; the
   * joints stay square and only the two outer ends round.
   *
   * ── ROUND ENDS (Marco, 2026-11-30, ADR-306) ─────────────────────────────
   * Inside a rounded chip (the island's «what you see»), a square-cornered
   * mark reads as a stamp stuck on it. `round` rounds the OUTER ends to the
   * tile's half-height, so the mark follows the chip's curve; the joints
   * between cells stay square. Only there: everywhere else the tile keeps
   * its corner.
   *
   * ── MONOGRAM + NAME IS ALWAYS A PACK (Marco, 2026-08-09) ────────────────
   * The mark and the name are one object, and the mark comes FIRST — in the
   * reading direction, whichever direction that is. So no surface assembles
   * that pair by hand: it asks for `variant="full"`, and if it needs the pair
   * turned it asks for `run="down"`. The board's rail learned this the hard
   * way — hand-stacked, its glyph ended up last in a bottom-up read.
   */
  import { markText, spaceName } from '$lib/utils/identity';
  import { appLocale, t } from '$lib/i18n';

  interface Props {
    /** Accent as a CSS value: var(--accent-N) or a literal color. Without
        it there is no project cell: the space alone (with `space`), or in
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
     * and NO RING.
     *
     * It is one named treatment and not three props because the three always
     * travel together, and the ring is the reason: at this size a 1px ring
     * takes 15% of the tile and closes on the letters until `MM` reads as a
     * smudge. The tint alone carries the identity at this size — which is the
     * whole job — and the ring comes back the moment the tile is big enough
     * to spend a pixel on definition.
     *
     * This is what every Planner drawing uses: the slip, the bands and the
     * board all sit inside a cell that gives a monogram about thirty pixels.
     */
    mini?: boolean;
    /**
     * THE ADDRESS. Give it the space and the mark grows a cell to the left:
     * `mk│MM`, one box, two levels. Pass it WITHOUT an accent and the space
     * stands alone, closed: «mc Todo», the selector's form (ADR-306).
     */
    space?: { name?: string | null; initials?: string | null } | null;
    /**
     * WHICH WAY THE PACK RUNS. `across` is the sentence; `down` is the spine —
     * a rail up the side of the rows it names. The pack does not change, only
     * its axis: the glyph still comes first, and it stays UPRIGHT while the
     * name turns, because a monogram is a symbol and symbols are not read
     * letter by letter.
     */
    run?: 'across' | 'down';
    /** More project cells after the first, touching (ADR-306). */
    also?: { accent: string; initials?: string | null; name?: string | null }[];
    /** Round outer ends, for a mark inside a rounded chip (ADR-306). */
    round?: boolean;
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
    round = false,
    decorative = false,
  }: Props = $props();

  let text = $derived(variant === 'bare' ? '' : markText({ initials, name }));
  let label = $derived(name ?? text ?? t('picker.kind_project', appLocale()));
  /** The space's cell — the SAME derivation as any monogram, set low by the
      one writer of the norm: one writer for what a mark's letters are, one
      for the register a space is written in. */
  let spaceText = $derived(space ? spaceName(markText(space)) : '');
  let spaceLabel = $derived(spaceName(space?.name ?? spaceText));
</script>

<span
  class="mark mark--{variant}"
  class:mark--mini={mini}
  class:mark--addr={Boolean(space)}
  class:mark--down={run === 'down'}
  class:mark--round={round}
  aria-hidden={decorative || undefined}
  style={`${accent ? `--c: ${accent}` : ''}${size ? `; --mark: ${size}` : ''}`}
>
  {#if space}
    <span class="mark__space" role="img" aria-label={spaceLabel}>{spaceText}</span>
  {/if}
  {#if accent}
    <span
      class="mark__chip"
      role="img"
      aria-label={label}
    >{text}</span>
    {#each also as cell, i (i)}
      <span
        class="mark__chip"
        role="img"
        aria-label={cell.name ?? markText(cell)}
        style={`--c: ${cell.accent}`}
      >{variant === 'bare' ? '' : markText(cell)}</span>
    {/each}
  {/if}
  {#if variant === 'full' && name}
    <span class="mark__name">{name}</span>
  {/if}
</span>

<style>
  @layer components {
    .mark {
      /* base tile size — override per context by setting --mark */
      --_m: var(--mark, 1.125rem);
      /* the outer corner of the shape; the joints between cells are square */
      --_r: calc(var(--_m) * 0.28);

      display: inline-flex;
      align-items: center;
      gap: var(--mark-name-gap, var(--space-2xs, 0.375rem));
      min-inline-size: 0;
    }
    /* Soft tint (ScopeGlyph tile recipe) + forced-legible fg (relative
       color: same hue, fixed lightness → contrast holds on all 12 hues).
       Worked out on each cell too, so a cell of `also` that sets its own
       --c takes its own hue. */
    .mark,
    .mark__chip {
      --_c: var(--c, var(--accent-1));
      --_bg: color-mix(in oklch, var(--_c) var(--identity-tint), var(--identity-tint-base));
      --_fg: oklch(from var(--_c) var(--identity-ink-l) c h);
      --_bd: color-mix(in oklch, var(--_c) 26%, transparent);
    }

    /* ── the tile · 5:3, three characters wide (ADR-210) ──────────────
       Both cells are the same tile, a box the letters never size (`bare`
       included: no letters, same tile). Mono at 500, one of the two
       JetBrains Mono weights we load; no tracking; and its own case, so a
       host that sets capitals cannot turn `MdA` into `MDA`. */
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

    /* ── mini · the dense treatment (see the `mini` prop) ─────────────── */
    .mark--mini {
      /* 12 tall, so 20 wide. At 13 the chip was the tallest thing on a head
         line whose other tokens are 9px, so the tile set the line's height.
         THE FLOOR IS HERE: this tile is the ONE token a whole board can be
         read by, and the moment its letters go it is a coloured dot again. */
      --_m: var(--mark-mini);
      /* A flatter corner, not just a smaller one: at this size a rounder
         tile loses the letters to its own curve. */
      --_r: var(--radius-xs);
    }
    .mark--mini .mark__chip,
    .mark--mini .mark__space {
      /* Not height × 0.54 (6.5 at 12): the smallest text step, capped where
         three mono letters (0.6em each) still fit the 20 wide tile when that
         step grows on touch, on a narrow screen and in the stress theme. */
      font-size: min(var(--text-2xs), calc(var(--_m) * 0.75));
    }
    .mark--mini .mark__chip {
      box-shadow: none;
    }

    /* ── round · the outer ends follow a rounded chip (ADR-306) ────────── */
    /* Not `mark--pill`: the pill system styles any class that holds the
       word (`[class*="pill"]`, base.css). */
    .mark--round {
      --_r: calc(var(--_m) / 2);
    }

    /* ── the address · space cell + project cell, ONE box ─────────────
       The space is a NEUTRAL tile: hue belongs to the project, and a second
       tinted cell would make the address read as two subjects. It is open on
       the right (square corner, no divider of its own) so the pair closes as
       one shape — and so a space without a project is a cell still waiting.
       Two tiles side by side: 2 × 5:3. */
    .mark__space {
      border-start-start-radius: var(--_r);
      border-end-start-radius: var(--_r);
      /* A host on another paper (a chip turned dark when open) passes its
         own grey here. */
      background: var(--mark-space-bg, color-mix(in oklch, var(--text-color) 7%, var(--bg-ultra-light)));
      color: var(--text-faint);
      font-size: calc(var(--_m) * 0.5);
    }
    /* The two cells touch: an address is one object, so no gap between its
       halves — the gap the mark keeps is for the NAME beside it. */
    .mark--addr {
      gap: 0;
    }
    .mark--addr .mark__name {
      margin-inline-start: var(--mark-name-gap, var(--space-2xs, 0.375rem));
    }
    /* The joints: a cell that follows another starts square, a cell that
       another follows ends square. Only the outer ends round. */
    .mark__space + .mark__chip,
    .mark__chip + .mark__chip {
      border-start-start-radius: 0;
      border-end-start-radius: 0;
    }
    .mark__chip:has(+ .mark__chip) {
      border-start-end-radius: 0;
      border-end-end-radius: 0;
    }
    /* The space alone closes: nothing follows it (ADR-306). */
    .mark__space:not(:has(+ .mark__chip)) {
      border-radius: var(--_r);
    }

    /* The name's contract: a host may cap it (`--mark-name-max`), give it
       its own ink (`--mark-name-ink`, the selector's when it inverts) and
       its own air from the cells (`--mark-name-gap`, on the mark). */
    .mark__name {
      max-inline-size: var(--mark-name-max, none);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--mark-name-ink, var(--text-color));
    }

    /* ── run: down · the same pack, turned ─────────────────────────────
       THE WHOLE PACK TURNS, tile included (Marco, 2026-08-09): a monogram
       left upright in a vertical run stops being part of the object and
       starts being a badge stuck to it. Everything reads bottom-up — the
       spine reading — so the stack is REVERSED too: last in the box is
       first off the bottom. That is what keeps DOM order (mark, then name)
       true once the axis flips.

       The tile needs no new geometry: its box is written in logical
       properties, so `block-size` becomes its width and the 5:3
       `inline-size` its height the moment the writing mode turns. The same
       tile stood on end (12 across, 20 down in mini), by construction. */
    .mark--down {
      flex-direction: column-reverse;
      align-items: center;
      /* The name may be longer than the rows it addresses; it gives, the
         glyph never does. */
      min-block-size: 0;
    }
    .mark--down .mark__chip,
    .mark--down .mark__space,
    .mark--down .mark__name {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
    }
    .mark--down .mark__name {
      /* A rail borrows the voice of whatever it hangs off. */
      color: inherit;
      max-block-size: 100%;
    }
  }
</style>
