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
   *
   * AND AT ITS END, YOU (ADR-306): `trail`, your monogram with the account's
   * menu, like the avatar in a mail search bar. Three things in one shape,
   * each at its own end, the lupa between them. To make room for a long
   * title the word goes, but whole: «Buscar» is read entire or not at all,
   * never «Bu…»; the lupa stays.
   *
   * BESIDE THE RAIL TOO (tarea 227): the bar's field closes with you, the
   * same piece. ⌘K stays the button's last word and your face comes after
   * it, the field's last thing; the keyboard meets them in that order, the
   * field, then you.
   */
  import type { Snippet } from 'svelte';
  import { appLocale, t } from '$lib/i18n';

  let {
    onopen,
    lead,
    trail,
    label,
  }: {
    onopen: () => void;
    /** What the search runs in, drawn inside the field (the island's chip). */
    lead?: Snippet;
    /** What closes the field at its end: your monogram, at every width. */
    trail?: Snippet;
    /** The field's word, when it is not «Buscar en todo» (the island's «Buscar»). */
    label?: string;
  } = $props();

  const locale = appLocale();
</script>

<search class="field" class:field--lead={Boolean(lead)} class:field--trail={Boolean(trail)}>
  {#if lead}<span class="field__lead">{@render lead()}</span>{/if}
  <svg class="field__glass" viewBox="0 0 14 14" aria-hidden="true">
    <circle cx="6.2" cy="6.2" r="4.2" />
    <path d="M9.4 9.4 12 12" />
  </svg>
  <button type="button" class="field__open" aria-keyshortcuts="Meta+K" onclick={onopen}>
    <span class="field__label" class:visually-hidden--narrow={!lead}>{label ?? t('shell.search_everything', locale)}</span>
    <kbd class="kbd keys field__kbd" aria-hidden="true">⌘K</kbd>
  </button>
  {#if trail}<span class="field__trail">{@render trail()}</span>{/if}
</search>

<style>
  /* The field's frame: a rounded box on the page's raised paper. Its height
     is the frame's (`--shell-field-size`, the /app layout), its width the
     cell's. One line, always: what does not fit ellipsizes. */
  .field {
    --field-glass: 0.875rem;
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
    inline-size: var(--field-glass);
    block-size: var(--field-glass);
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
  /* YOU, AT THE END (tarea 227): above the field's button like the chip, so
     its press is its own; as far from the field's end as from its top. */
  .field--trail {
    padding-inline-end: var(--space-xs);
  }
  .field__trail {
    position: relative;
    z-index: 1;
    display: flex;
    flex: none;
  }
  /* Your menu lives inside the field: its focus is not the field's (the
     forms' underline, base.css `.field:focus-within`, would draw). */
  .field.field--trail:focus-within {
    border-block-end-color: var(--border-color-dark);
    box-shadow: none;
  }
  /* With you inside, ⌘K keeps to where the bar has room (from 75 rem, the
     two panes' cut): under it the field would take what-you-see's width. */
  @media (max-width: 74.999rem) {
    .field--trail .field__kbd {
      display: none;
    }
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
      flex: 1 1 auto;
      block-size: var(--control-size-m);
      padding-inline: var(--space-m);
      gap: var(--space-s);
      color: var(--text-muted);
    }
    /* With the chip inside, the capsule's air is the chip's: it sits as far
       from the start as from the top, and the three things share the
       smaller gap, so a tour's title fits whole (ADR-306). */
    .field--lead {
      gap: var(--space-xs);
      padding-inline-start: calc((var(--control-size-m) - var(--isle-chip)) / 2 - var(--line-hairline));
    }
    /* Your monogram sits as far from the capsule's end as from its top. */
    .field--trail {
      padding-inline-end: calc((var(--control-size-m) - var(--control-size-xs)) / 2 - var(--line-hairline));
    }
    /* The chip's menu lives inside the capsule too. */
    .field.field--lead:focus-within {
      border-block-end-color: var(--border-color-dark);
      box-shadow: none;
    }
    /* The chip keeps its content (its title has its own measure) and never
       takes the room of the lupa, your monogram and the gaps between them. */
    .field__lead {
      display: flex;
      flex: 0 0 auto;
      min-inline-size: 0;
      max-inline-size: calc(100% - var(--control-size-xs) - var(--field-glass) - 3 * var(--space-xs));
    }
    .field__lead > :global(.menu-wrapper) {
      display: flex;
      min-inline-size: 0;
    }
    /* THE WORD, WHOLE OR GONE (ADR-306). The button is one line tall and
       wraps: an empty first item leaves the word on the first line only
       when it fits entire; otherwise it falls to the second, which is
       clipped. No measure to keep in step with the type. */
    .field--lead .field__open {
      flex-wrap: wrap;
      align-content: flex-start;
      gap: 0;
      block-size: 1lh;
      overflow: hidden;
      font-size: var(--text-m);
    }
    .field--lead .field__open::after {
      content: '';
      flex: none;
      block-size: 1lh;
    }
    /* No padding of its own: base.css's form label shares the class name. */
    .field--lead .field__label {
      flex: none;
      order: 1;
      padding-block: 0;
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
</style>
