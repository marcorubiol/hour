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
   * ON A PHONE, THE ISLAND'S CAPSULE (ADR-305; it was an icon, ADR-231): the
   * field with its word, «Buscar», at the foot of the screen over the
   * sections, and inside it, at its start, what you see (`lead`, the
   * selector's chip): the «search in …» of any search box. The chip sits
   * above the field's button, which takes every other press.
   */
  import type { Snippet } from 'svelte';
  import { appLocale, t } from '$lib/i18n';

  let {
    onopen,
    lead,
    label,
  }: {
    onopen: () => void;
    /** What the search runs in, drawn inside the field (the island's chip). */
    lead?: Snippet;
    /** The field's word, when it is not «Buscar en todo» (the island's «Buscar»). */
    label?: string;
  } = $props();

  const locale = appLocale();
</script>

<search class="field" class:field--lead={Boolean(lead)}>
  {#if lead}{@render lead()}{/if}
  <svg class="field__glass" viewBox="0 0 14 14" aria-hidden="true">
    <circle cx="6.2" cy="6.2" r="4.2" />
    <path d="M9.4 9.4 12 12" />
  </svg>
  <button type="button" class="field__open" aria-keyshortcuts="Meta+K" onclick={onopen}>
    <span class="field__label" class:visually-hidden--narrow={!lead}>{label ?? t('shell.search_everything', locale)}</span>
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
  /* On a phone the field is the island's capsule (ADR-305): the whole
     width the «+» leaves, drawn at --control-size-m, its word in the
     margin's ink (never fainter: it is what you read to find it), and what
     you see at its start. */
  @media (max-width: 47.999rem) {
    .field__kbd {
      display: none;
    }
    .field {
      container-type: inline-size;
      flex: 1 1 auto;
      block-size: var(--control-size-m);
      padding-inline: var(--space-m);
      gap: var(--space-s);
      color: var(--text-muted);
    }
    .field--lead {
      padding-inline-start: var(--space-xs);
    }
    /* The chip's menu lives inside the capsule: its focus is not the field's
       (the forms' underline, base.css `.field:focus-within`, would draw). */
    .field.field--lead:focus-within {
      border-block-end-color: var(--border-color-dark);
      box-shadow: none;
    }
    /* The chip gives way first, and never more than most of the field. */
    .field--lead > :global(.menu-wrapper) {
      flex: 0 1 auto;
      min-inline-size: 0;
      max-inline-size: 62%;
    }
    .field__label {
      font-size: var(--text-m);
      color: var(--text-muted);
    }
    .field .field__open {
      cursor: text;
    }
    /* The finger's reach is the island's row, past the drawn capsule. */
    .field .field__open::before {
      inset-block: min(0em, calc((var(--control-size-m) - var(--touch-target)) / 2 - var(--line-hairline)));
    }
  }
  /* Too narrow for the word beside the chip (a long name, large type): the
     glass alone, at the end. */
  @container (max-width: 15rem) {
    .field--lead .field__label {
      display: none;
    }
    .field--lead .field__glass {
      margin-inline-start: auto;
    }
    .field--lead .field__open {
      flex: none;
    }
  }
</style>
