<script lang="ts">
  /**
   * The head of a block, in ONE VOICE (S6, ADR-285; the migration Marco
   * started on Hoy, 23-11): the title in the display serif, upright, in its
   * own case, no hairline; its figure after it in the data's mono («Te toca ·
   * 3»); its action at the end of the line. One for every dashboard and every
   * block of a record's page. The italic serif is each screen's own title
   * (ADR-130 § 1); the mono, a datum's label; the sans, the content. The
   * figure is part of the heading, so a screen reader hears it with the name;
   * `alert` says it in the urgent amber (S1). `level` 3 is a block inside a
   * block, one step smaller.
   */
  import type { Snippet } from 'svelte';
  import ConceptHint from '$lib/components/ConceptHint.svelte';
  import type { HelpConcept } from '$lib/help';

  interface Props {
    title: string;
    /** The figure (or a short fact) after the title; a dash while loading. */
    count?: string | number | null;
    alert?: boolean;
    /** A second fact after the figure that asks for attention («3 vencidas»):
        the block's one red (ADR-139 § 6), so the figure stays in ink. */
    alertNote?: string | null;
    id?: string;
    /** Names a region by its words alone, without the figure (Desk's bands). */
    titleId?: string;
    /** The heading takes focus from a script (after a filter, a band that folds). */
    focusable?: boolean;
    el?: HTMLElement | null | undefined;
    /** The concept's «i», beside the heading and outside it (its name stays the title). */
    concept?: HelpConcept;
    /** The heading's rank: 2 for a block of the page, 3 for a block inside one. */
    level?: 2 | 3;
    /** The action at the end: a `.block-head__act` link or button. */
    children?: Snippet;
    /** Words that sit on the title's line, after it (a block's filter words). */
    inline?: Snippet;
  }

  let {
    title,
    count = null,
    alert = false,
    alertNote = null,
    id,
    titleId,
    focusable = false,
    el = $bindable(),
    concept,
    level = 2,
    children,
    inline,
  }: Props = $props();
</script>

{#snippet words()}
  {#if titleId}<span id={titleId}>{title}</span>{:else}{title}{/if}{#if count !== null && count !== ''}<span
      class="block-head__n"
      class:block-head__n--alert={alert}>&nbsp;· {count}</span
    >{/if}{#if alertNote}<span class="block-head__n block-head__n--alert">&nbsp;· {alertNote}</span>{/if}
{/snippet}

{#snippet heading()}
  <svelte:element
    this={`h${level}`}
    class="block-head__title block-head__title--{level}"
    {id}
    tabindex={focusable ? -1 : undefined}
    bind:this={el}>{@render words()}</svelte:element
  >
{/snippet}

<div class="block-head">
  {#if concept}
    <span class="block-head__lead">{@render heading()}<ConceptHint {concept} /></span>
  {:else}
    {@render heading()}
  {/if}
  {#if inline}<span class="block-head__inline">{@render inline()}</span>{/if}
  {#if children}{@render children()}{/if}
</div>
