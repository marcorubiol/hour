<script lang="ts">
  /**
   * THE SELECTOR AT THE TOP (S10, ADR-281): «cia demo · Todo ▾», the first
   * thing in the frame's bar on every page of /h. It says which company you
   * are in and what of it you see, and changes it: Todo, each show with its
   * tours under it, and Personal. The four lenses follow it, creating takes
   * its space and Ajustes opens it (the layout reads the same pins).
   *
   * The rows come from `$lib/scope-picker`. A combination it does not hold
   * (a person, two shows, built with «Ver solo…» in the palette) is said in
   * the trigger and checked at the top of the list.
   *
   * ON A PHONE, A CHIP INSIDE THE FIELD (ADR-305): the thumb's island passes
   * `account`, and the selector becomes a thing of its own inside the search
   * capsule, on its own paper: the company's mark (with the presence dot when
   * someone else is on), what you see and its caret. Its menu opens upward
   * and carries you on top (your name, Ajustes, help, theme, the way out);
   * what you choose stays at the bottom, by the finger.
   */
  import type { Snippet } from 'svelte';
  import Menu from '$lib/components/Menu.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import { usePins } from '$lib/stores/pins.svelte';
  import { scopePillLabel, type ScopeDoor } from '$lib/scope-door';
  import { pickPins, pickedRow, pickerRows, pickerTrigger, type PickerRow } from '$lib/scope-picker';
  import type { NavLine, NavProject, NavWorkspace } from '$lib/nav';
  import { appLocale, t } from '$lib/i18n';
  import { markText, spaceName } from '$lib/utils/identity';

  interface Props {
    door: ScopeDoor;
    workspaces: NavWorkspace[];
    projects: NavProject[];
    lines: NavLine[];
    /** Choosing a row: the layout sets the pins (and remembers the old ones). */
    onpick: (pins: string[]) => void;
    /** The island's chip (phone): your rows, drawn above what you see. */
    account?: Snippet<[{ close: (returnFocus?: boolean) => void }]>;
    /** The network presence count, the chip's dot (ADR-204), with the island. */
    presence?: number | null;
  }

  let { door, workspaces, projects, lines, onpick, account, presence = null }: Props = $props();

  const pins = usePins();
  const locale = appLocale();

  let rows = $derived(pickerRows(workspaces, projects, lines));
  let picked = $derived(pickedRow(rows, pins.pins, workspaces, projects));
  let custom = $derived(picked ? '' : (scopePillLabel(pins.pins, door.tokenLabel) ?? ''));
  let head = $derived(pickerTrigger(pins.pins, workspaces, projects, lines, custom));
  let what = $derived(head.all ? t('scope.all', locale) : head.what || t('scope.personal', locale));
  let name = $derived(head.company ? `${head.company} · ${what}` : what);

  // The chip names what you see; the company is its mark, glyph first.
  let mark = $derived(head.company ? spaceName(markText({ name: head.company })) : '');
  let someoneElse = $derived(presence !== null && presence > 1);
  let chipLabel = $derived(
    t('scope.picker_account_aria', locale, { scope: name }) +
      (someoneElse ? `, ${t('perf.presence_online_other', locale, { n: presence ?? 0 })}` : ''),
  );

  function rowLabel(r: PickerRow): string {
    if (r.kind === 'all') return t('scope.all', locale);
    if (r.kind === 'personal' && !r.label) return t('scope.personal', locale);
    return r.label;
  }
</script>

<Menu
  align="start"
  direction={account ? 'up' : 'down'}
  label={account ? chipLabel : t('scope.picker_aria', locale, { scope: name })}
  triggerClass={account ? 'pick pick--chip hit' : 'pick hit'}
  triggerAttrs={{
    title: name,
    'data-scoped': pins.pins.length > 0 ? '' : undefined,
    'data-help-return': account ? '' : undefined,
  }}
>
  {#snippet trigger()}
    {#if account}
      {#if mark}<span class="pick__mark" class:avatar-signal={someoneElse}
          ><span class="avatar avatar--xs avatar--paper pick__glyph" aria-hidden="true">{mark}</span>{#if someoneElse}<span
              class="avatar-signal__dot"
              aria-hidden="true"
            ></span>{/if}</span
        >{/if}
    {:else if head.company}<span class="pick__co">{head.company}</span><span class="pick__dot" aria-hidden="true">·</span
      >{/if}<span class="pick__what">{what}</span><svg class="pick__caret" viewBox="0 0 10 10" aria-hidden="true"
      ><path d="M2 3.5 5 6.5 8 3.5" /></svg
    >
  {/snippet}
  {#snippet children({ close })}
    {#if account}
      {@render account({ close })}
      <li role="separator" class="pick__sep"></li>
      <li role="presentation" class="pick__group">{t('scope.group_what', locale)}</li>
    {/if}
    {#if !picked}
      <li role="none">
        <button type="button" role="menuitem" class="menu__item pick__row pick__row--on" onclick={() => close()}>
          <span class="pick__name">{custom}</span>
          <span class="pick__check" aria-hidden="true">✓</span>
          <span class="visually-hidden">{t('scope.picked', locale)}</span>
        </button>
      </li>
    {/if}
    {#each rows as r (r.key)}
      {@const on = picked?.key === r.key}
      {#if r.kind === 'personal' && rows[rows.indexOf(r) - 1]?.kind !== 'personal'}
        <li role="separator" class="pick__sep"></li>
      {/if}
      <li role="none">
        <button
          type="button"
          role="menuitem"
          class="menu__item pick__row pick__row--{r.level}"
          class:pick__row--on={on}
          onclick={() => {
            close();
            const next = pickPins(r, picked, pins.pins);
            if (next) onpick(next);
          }}
        >
          {#if r.kind === 'project'}
            <span class="pick__name"
              ><IdentityMark
                variant="full"
                accent={r.mark?.accent ?? 'var(--text-faint)'}
                initials={r.mark?.initials}
                name={r.label}
              /></span
            >
          {:else}
            <span class="pick__name">{rowLabel(r)}</span>
          {/if}
          {#if on}
            <span class="pick__check" aria-hidden="true">✓</span>
            <span class="visually-hidden">{t('scope.picked', locale)}</span>
          {/if}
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
  /* THE TRIGGER. The company in the margin's ink, what you see in ink, and a
     caret: a control in the body's face, the same height as the field. On a
     phone that height is the bar's one control size and `.hit` gives the
     finger its 44px (ADR-303). */
  :global(.pick) {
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
    white-space: nowrap;
    cursor: pointer;
    transition: border-color var(--transition);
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
  .pick__co {
    flex: 0 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--text-muted);
  }
  .pick__dot {
    flex: none;
    color: var(--text-faint);
  }
  .pick__what {
    flex: 0 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-weight: 500;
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
     of a split pill. Its own paper (--bg-light on the field's
     --bg-ultra-light), drawn at --control-size-s; `.hit` gives it the row's
     44px. It never takes more than most of the capsule, so «Buscar» keeps
     its word. */
  :global(.pick.pick--chip) {
    position: relative;
    z-index: 1;
    max-inline-size: 100%;
    block-size: var(--control-size-s);
    padding-inline: var(--space-2xs) var(--space-s);
    border: 0;
    background: var(--bg-light);
    font-weight: 500;
  }
  :global(.pick.pick--chip[aria-expanded='true']) {
    background: var(--heading-color);
    color: var(--bg);
  }
  /* Open, the caret points where the menu went: up. */
  :global(.pick.pick--chip[aria-expanded='true']) .pick__caret {
    stroke: var(--bg);
    transform: scaleY(-1);
  }
  /* The company's mark: its letters in lowercase (a space is an address,
     `$lib/utils/identity`), in a ring of the field's paper. */
  .pick__mark {
    position: relative;
    --avatar-signal-ring: var(--bg-light);
    flex: none;
    display: inline-grid;
  }
  /* The paper avatar's ring (ADR-303), with a space's letters: mono, as
     they come (lowercase). */
  .pick__glyph {
    font-family: var(--font-mono);
    letter-spacing: 0;
  }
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

  /* THE LIST. Shows a step in from «Todo», their tours another. */
  :global(.menu:has(.pick__row)) {
    inline-size: max-content;
    max-inline-size: min(22rem, calc(100vw - 2 * var(--shell-gutter)));
    max-block-size: calc(100dvh - var(--header-height) - var(--space-l));
    overflow-y: auto;
  }
  .pick__row {
    gap: var(--space-s);
  }
  .pick__row--1 {
    padding-inline-start: var(--space-l);
  }
  .pick__row--2 {
    padding-inline-start: var(--space-xl);
    color: var(--text-muted);
  }
  .pick__row--on {
    color: var(--heading-color);
    font-weight: 500;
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
  .pick__sep {
    block-size: 0;
    margin-block: var(--space-2xs);
    border-block-start: var(--line-hairline) solid var(--border-color-light);
  }
  .pick__more {
    color: var(--text-muted);
  }
</style>
