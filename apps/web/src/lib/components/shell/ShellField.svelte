<script lang="ts">
  /**
   * The frame's one field: search, on every lens and at every width
   * (ADR-202 § 12, design-system rule 15). It says «Buscar en todo». What you
   * see is no longer a tag inside it: the selector beside it says it (S10,
   * ADR-281, `ScopePicker`).
   *
   * It is a door, not an input: pressing it opens the palette (ADR-178), whose
   * first rows with nothing typed are the saved scopes and the recents
   * (ADR-203 § 6). The field's own button takes every press the tag does not:
   * its hit area spans the whole field, and the tag sits above it.
   *
   * ON A PHONE, AN ICON (ADR-231): the field took a whole row on every
   * screen. It is the glass in a circle beside the selector and the «+»; it
   * opens the same palette, and its label stays its name.
   */
  import { appLocale, t } from '$lib/i18n';

  let { onopen }: { onopen: () => void } = $props();

  const locale = appLocale();
</script>

<search class="field">
  <svg class="field__glass" viewBox="0 0 14 14" aria-hidden="true">
    <circle cx="6.2" cy="6.2" r="4.2" />
    <path d="M9.4 9.4 12 12" />
  </svg>
  <button type="button" class="field__open" aria-keyshortcuts="Meta+K" onclick={onopen}>
    <span class="field__label visually-hidden--narrow">{t('shell.search_everything', locale)}</span>
    <kbd class="kbd keys field__kbd" aria-hidden="true">⌘K</kbd>
  </button>
</search>

<style>
  /* The field's frame: a rounded box on the page's raised paper. Its height
     is the frame's (`--shell-field-size`, the /h layout), its width the
     cell's. One line, always: what does not fit ellipsizes. */
  .field {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-s);
    min-inline-size: 0;
    block-size: var(--shell-field-size, auto);
    padding-block: var(--space-xs);
    padding-inline: var(--space-m) var(--space-s);
    border: var(--line-hairline) solid var(--border-color-dark);
    border-radius: var(--radius-circle);
    background: var(--bg-ultra-light);
    color: var(--text-faint);
    white-space: nowrap;
    transition: border-color var(--transition);
  }
  @media (hover: hover) {
    .field:hover {
      border-color: var(--text-muted);
    }
  }
  /* The ring of the field's button is the field's: the box it draws is not
     the button's (which only spans what follows the tag). */
  .field:has(.field__open:focus-visible) {
    outline: var(--focus-width) solid var(--focus-color);
    outline-offset: var(--focus-offset);
  }
  .field__glass {
    flex: none;
    inline-size: 0.875rem;
    block-size: 0.875rem;
    fill: none;
    stroke: currentColor;
    stroke-width: var(--mark-stroke);
  }
  .field__open {
    display: flex;
    flex: 1 1 0;
    align-items: center;
    gap: var(--space-s);
    min-inline-size: 0;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: text;
  }
  .field__open:focus-visible {
    outline: none;
  }
  /* Every press on the field that is not the tag's is this button's. */
  .field__open::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
  }
  .field__label {
    flex: 1;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: var(--text-s);
    color: var(--text-faint);
  }
  /* ⌘K is a keyboard's promise: from 48 rem, and only while there is room. */
  .field__kbd {
    flex: none;
  }
  /* On a phone the field is its lupa: a circle of the bar's one size, on
     the same raised paper as the selector beside it (ADR-303). */
  @media (max-width: 47.999rem) {
    .field__kbd {
      display: none;
    }
    .field {
      justify-content: center;
      inline-size: var(--control-size-s);
      block-size: var(--control-size-s);
      padding: 0;
      gap: 0;
      color: var(--text-muted);
    }
    /* The finger's target grows past the drawn circle, never the circle. */
    .field .field__open::before {
      inset: min(0em, calc((var(--control-size-s) - var(--touch-target)) / 2));
    }
    .field .field__open {
      flex: none;
      cursor: pointer;
    }
  }
</style>
