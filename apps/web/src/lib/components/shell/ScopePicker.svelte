<script lang="ts">
  /**
   * THE SELECTOR AT THE TOP (S10, ADR-281): «cia demo · Todo ▾», the first
   * thing in the frame's bar on every page of /app. It says which company you
   * are in and what of it you see, and changes it: Todo, each show with its
   * tours under it, and Personal. The four lenses follow it, creating takes
   * its space and Ajustes opens it (the layout reads the same pins).
   *
   * The rows come from `$lib/scope-picker`. A combination it does not hold
   * (a person, two shows, built with «Ver solo…» in the palette) is said in
   * the trigger and checked at the top of the list.
   *
   * SAID BY ITS MARK (ADR-306): the trigger draws what you see with the
   * double monogram (`IdentityMark` with `space`): the company's cell in
   * lowercase, touching the show's. A tour adds its title, capped at
   * `--scope-title-max`; two shows, two cells; three or more, two and «+N».
   * «Todo» and «Personal» stay words. The whole name goes to the screen
   * reader and to the menu, whose chosen row may take two lines.
   *
   * ON A PHONE, A CHIP INSIDE THE FIELD (ADR-305, ADR-306): the thumb's island
   * passes `isle`, and the selector becomes a thing of its own inside the
   * search capsule, on its own paper. There a show is said by its cells
   * alone, and the mark takes the chip's round ends (`round`). Its menu opens
   * upward and holds what you see only: you have your own monogram at the
   * other end of the capsule (`AccountMenu`). On a desktop the same cells
   * carry the name beside them, as a pack.
   */
  import Menu from '$lib/components/Menu.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import { usePins } from '$lib/stores/pins.svelte';
  import { scopePillLabel, type ScopeDoor } from '$lib/scope-door';
  import { pickPins, pickedRow, pickerRows, pickerTrigger, type PickerRow } from '$lib/scope-picker';
  import type { NavLine, NavProject, NavWorkspace } from '$lib/nav';
  import { appLocale, t } from '$lib/i18n';
  import { spaceName } from '$lib/utils/identity';

  interface Props {
    door: ScopeDoor;
    workspaces: NavWorkspace[];
    projects: NavProject[];
    lines: NavLine[];
    /** Choosing a row: the layout sets the pins (and remembers the old ones). */
    onpick: (pins: string[]) => void;
    /** The island's chip (phone): inside the search capsule, opening upward. */
    isle?: boolean;
  }

  let { door, workspaces, projects, lines, onpick, isle = false }: Props = $props();

  const pins = usePins();
  const locale = appLocale();

  let rows = $derived(pickerRows(workspaces, projects, lines));
  let picked = $derived(pickedRow(rows, pins.pins, workspaces, projects));
  let custom = $derived(picked ? '' : (scopePillLabel(pins.pins, door.tokenLabel) ?? ''));
  let head = $derived(pickerTrigger(pins.pins, workspaces, projects, lines, custom));
  let what = $derived(head.all ? t('scope.all', locale) : head.what || t('scope.personal', locale));
  let name = $derived(head.company ? `${head.company} · ${what}` : what);
  let spoken = $derived(head.company ? `${head.company}, ${what}` : what);

  // The cells: the company's and up to two shows'. On a desktop the words
  // always go beside them; on the island only when the cells cannot say it.
  let marked = $derived(Boolean(head.company) || head.marks.length > 0);
  let words = $derived(!isle || head.words);
  // A company's symbol (ADR-327), by the name the trigger says and by a row's space.
  let symbolByName = $derived(new Map(workspaces.map((w) => [spaceName(w.name), w.mark_url ?? null])));
  let symbolById = $derived(new Map(workspaces.map((w) => [w.id, w.mark_url ?? null])));

  function rowLabel(r: PickerRow): string {
    if (r.kind === 'all') return t('scope.all', locale);
    if (r.kind === 'personal' && !r.label) return t('scope.personal', locale);
    return r.label;
  }
</script>

<Menu
  align="start"
  direction={isle ? 'up' : 'down'}
  label={t('scope.picker_aria', locale, { scope: spoken })}
  triggerClass={isle ? 'pick pick--chip hit' : 'pick hit'}
  triggerAttrs={{
    title: isle ? undefined : name,
    'data-scoped': pins.pins.length > 0 ? '' : undefined,
  }}
>
  {#snippet trigger()}
    {#if marked}<IdentityMark
        variant={words ? 'full' : 'compact'}
        accent={head.marks[0]?.accent}
        initials={head.marks[0]?.initials}
        name={words ? what : head.marks[0]?.name}
        also={head.marks.slice(1)}
        space={head.company ? { name: head.company, mark: symbolByName.get(head.company) } : null}
        size="var(--scope-mark)"
        decorative
      />{#if !words && head.rest > 0}<span class="pick__rest" aria-hidden="true">+{head.rest}</span>{/if}
    {:else}<span class="pick__what">{what}</span>{/if}<svg class="pick__caret" viewBox="0 0 10 10" aria-hidden="true"
      ><path d="M2 3.5 5 6.5 8 3.5" /></svg
    >
  {/snippet}
  {#snippet children({ close })}
    {#if isle}
      <!-- The voice of a label puts its words in capitals; the company's
           name stays as spaceName() wrote it (design-system, Identidad). -->
      <li role="presentation" class="pick__group">
        {t('scope.group_what', locale)}{#if head.company}{' · '}<span class="space-name">{head.company}</span>{/if}
      </li>
    {/if}
    {#if !picked}
      <li role="none">
        <button
          type="button"
          role="menuitemradio"
          aria-checked="true"
          class="menu__item pick__row pick__row--on"
          onclick={() => close()}
        >
          <span class="pick__name">{custom}</span>
          <span class="pick__check" aria-hidden="true">✓</span>
        </button>
      </li>
    {/if}
    {#each rows as r, i (r.key)}
      {@const on = picked?.key === r.key}
      <!-- A rule between companies, and before your own spaces. -->
      {#if r.kind === 'space' || (r.kind === 'personal' && rows[i - 1]?.kind !== 'personal')}
        <li role="separator" class="pick__sep"></li>
      {/if}
      <li role="none">
        <button
          type="button"
          role="menuitemradio"
          aria-checked={on}
          class="menu__item pick__row pick__row--{r.level}"
          class:pick__row--space={r.kind === 'space'}
          class:pick__row--on={on}
          onclick={() => {
            close();
            const next = pickPins(r, picked, pins.pins);
            if (next) onpick(next);
          }}
        >
          <!-- A company with its cell, closed (the trigger's «te» opened);
               a show with its own. The mark is drawn, the name is said once. -->
          {#if r.kind === 'space'}
            <span class="pick__name"
              ><IdentityMark variant="full" space={{ name: r.label, mark: r.spaceId ? symbolById.get(r.spaceId) : null }} name={r.label} size="var(--scope-mark)" decorative
              /><span class="visually-hidden">{r.label}</span></span
            >
          {:else if r.kind === 'project'}
            <span class="pick__name"
              ><IdentityMark
                variant="full"
                accent={r.mark?.accent ?? 'var(--text-faint)'}
                initials={r.mark?.initials}
                name={r.label}
                size="var(--scope-mark)"
                decorative
              /><span class="visually-hidden">{r.label}</span></span
            >
          {:else}
            <span class="pick__name">{rowLabel(r)}</span>
          {/if}
          {#if on}<span class="pick__check" aria-hidden="true">✓</span>{/if}
        </button>
      </li>
    {/each}
    <li role="separator" class="pick__sep"></li>
    <li role="none">
      <button
        type="button"
        role="menuitem"
        class="menu__item pick__row pick__more"
        onclick={() => {
          close(false);
          door.openPalette();
        }}>{t('scope.more', locale)}</button
      >
    </li>
  {/snippet}
</Menu>

<style>
  /* THE TRIGGER. The company's cell and the show's, what you see in ink,
     and a caret: a control in the body's face, the same height as the field.
     On a phone that height is the bar's one control size and `.hit` gives the
     finger its 44px (ADR-303). The name beside the cells keeps the trigger's
     ink and stops at the title's measure (IdentityMark's contract). */
  :global(.pick) {
    --mark-name-ink: currentColor;
    --mark-name-max: var(--scope-title-max);
    --mark-name-gap: var(--space-xs);
    display: inline-flex;
    align-items: center;
    gap: var(--space-xs);
    max-inline-size: 100%;
    min-inline-size: 0;
    block-size: var(--shell-field-size, var(--control-size-m));
    padding-inline: var(--space-m) var(--space-s);
    border: var(--line-hairline) solid var(--border-color-dark);
    border-radius: var(--radius-circle);
    background: var(--bg-ultra-light);
    color: var(--heading-color);
    font: inherit;
    font-size: var(--text-s);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition: border-color var(--transition);
  }
  /* With cells, they open the trigger closer to its edge than a word. */
  :global(.pick:has(.mark)) {
    padding-inline-start: var(--space-s);
  }
  @media (hover: hover) {
    :global(.pick:hover) {
      border-color: var(--text-muted);
    }
  }
  :global(.pick:focus-visible) {
    outline: var(--focus-width) solid var(--focus-color);
    outline-offset: var(--focus-offset);
  }
  .pick__what {
    flex: 0 1 auto;
    min-inline-size: 0;
    max-inline-size: var(--scope-title-max);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pick__rest {
    flex: none;
  }
  .pick__caret {
    flex: none;
    inline-size: 0.625rem;
    block-size: 0.625rem;
    fill: none;
    stroke: var(--text-muted);
    stroke-width: var(--mark-stroke);
  }

  /* THE ISLAND'S CHIP (ADR-305): a thing inside the search capsule, not half
     of a split pill. Its own paper, a step darker than the field's so it
     reads as a thing (`--isle-chip-bg`), drawn at `--isle-chip`, close
     round its cells (Marco, 30-11: the air was too much); `.hit` gives it
     the row's 44px. The mark sits as far from the chip's edge as from its
     top; the company's stage centres its letters on the chip (ADR-324). */
  :global(.pick.pick--chip) {
    position: relative;
    z-index: 1;
    max-inline-size: 100%;
    block-size: var(--isle-chip);
    padding-inline: var(--space-s) var(--space-xs);
    border: 0;
    background: var(--isle-chip-bg);
  }
  :global(.pick.pick--chip:has(.mark)) {
    padding-inline-start: calc((var(--isle-chip) - var(--scope-mark)) / 2);
  }
  /* WITH A WORD («Todo», «Personal», a person), the word gets the air of a
     word: --space-s from both ends, and from the company's cell before it.
     Cells alone (a show, two) keep the tight measure: the mark is the
     chip's end. A tour's title spends that air on itself. */
  :global(.pick.pick--chip:is(:has(.pick__what), :has(.mark--full))) {
    gap: var(--space-xs);
    padding-inline-end: var(--space-s);
  }
  :global(.pick.pick--chip:has(.mark--full):not(:has(.mark__chip))) {
    --mark-name-gap: var(--space-xs);
  }
  :global(.pick.pick--chip:has(.mark--full .mark__chip)) {
    padding-inline-end: var(--space-xs);
  }
  /* Open, it turns over, and the company's stage takes the new ink. */
  :global(.pick.pick--chip[aria-expanded='true']) {
    --mark-space-ink: var(--bg);
    background: var(--heading-color);
    color: var(--bg);
  }
  /* Open, the caret points where the menu went: up. */
  :global(.pick.pick--chip[aria-expanded='true']) .pick__caret {
    stroke: var(--bg);
    transform: scaleY(-1);
  }
  /* The island's menu opens with what it is, in the label's voice; the
     company's name inside it stays lowercase (`.space-name`, base.css). */
  .pick__group {
    padding-block: var(--space-xs) var(--space-2xs);
    padding-inline: var(--space-s);
    font-family: var(--font-mono);
    font-size: var(--text-2xs);
    letter-spacing: var(--mono-letter-spacing);
    text-transform: uppercase;
    color: var(--text-faint);
  }
  /* Upward from the island, as wide as the field allows, and never past the
     bar at the top. */
  :global(.menu.menu--up:has(.pick__row)) {
    inline-size: min(22rem, calc(100vw - 2 * var(--shell-gutter) - var(--control-size-m)));
    max-block-size: calc(100dvh - var(--header-height) - var(--shell-foot) - var(--space-m));
    color: var(--text-color);
    white-space: normal;
  }

  /* THE LIST, THE LEGEND (ADR-313). Rows touch, each drawn at --pick-row
     (44 on a phone: the reach is the row, no neighbour's is stepped on).
     The cells at --scope-mark, as in the trigger, with --pick-name-gap of
     air; and a ladder: a show starts under its company's name, a tour under
     its show's (--pick-step, one cell and that air). */
  :global(.menu:has(.pick__row)) {
    --mark-name-gap: var(--pick-name-gap);
    gap: 0;
    inline-size: max-content;
    max-inline-size: min(22rem, calc(100vw - 2 * var(--shell-gutter)));
    max-block-size: calc(100dvh - var(--header-height) - var(--space-l));
    overflow-y: auto;
  }
  .pick__row {
    gap: var(--space-s);
    min-block-size: var(--pick-row);
    padding-block: var(--space-2xs);
  }
  .pick__row--1 {
    padding-inline-start: calc(var(--space-s) + var(--pick-step));
  }
  .pick__row--2 {
    padding-inline-start: calc(var(--space-s) + 2 * var(--pick-step));
    color: var(--text-muted);
  }
  /* A company heads its group: its name in the title's ink, at 500. */
  .pick__row--space {
    --mark-name-ink: var(--heading-color);
    font-weight: 500;
  }
  /* WHAT YOU SEE, on raised paper with its edge and its ✓ in ink: it is
     the strongest thing in the list, stronger than a pointer passing. */
  .pick__row--on,
  .pick__row--on:hover {
    --mark-name-ink: var(--heading-color);
    background: var(--bg-ultra-light);
    box-shadow: inset 0 0 0 var(--line-hairline) var(--border-color-dark);
    color: var(--heading-color);
    font-weight: 500;
  }
  /* A pointer passing is quieter (a mouse only: base.css). */
  @media (hover: hover) {
    .pick__row:not(.pick__row--on):hover {
      background: var(--bg-light);
    }
  }
  /* The chosen row says the whole name, in two lines if it needs them. */
  .pick__row--on > .pick__name {
    white-space: normal;
  }
  .pick__name {
    flex: 1;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pick__check {
    flex: none;
    color: var(--text-muted);
  }
  .pick__row--on > .pick__check {
    color: var(--heading-color);
  }
  .pick__sep {
    block-size: 0;
    margin-block: var(--space-xs);
    border-block-start: var(--line-hairline) solid var(--border-color-light);
  }
  .pick__more {
    color: var(--text-muted);
  }
</style>
