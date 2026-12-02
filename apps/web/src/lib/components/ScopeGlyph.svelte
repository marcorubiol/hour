<script lang="ts">
  /**
   * ScopeGlyph — what a scope IS, drawn with the marks of the rest of the
   * app (ADR-324), where a list names scopes: ⌘K, its building pills, the
   * task composer and its target picker.
   *
   * It used to have a vocabulary of its own (a hollow circle for a space, a
   * rhombus for a project, a dot for a person) and the circle meant a space
   * here and a person everywhere else. Now there is one vocabulary:
   *
   *   · space   — the company on its stage (`IdentityMark` with `space`)
   *   · project — the show's tile, in the SHOW's hue
   *   · line    — the show's tile with the kind's cell hung off it
   *   · person  — a face (`Avatar`): the team with the house ring, a contact
   *               from the book without it
   *
   * The host sets the size with `--glyph` (15px by default); `dense` asks
   * for the mark's dense treatment inside a small pill. A face never goes
   * under 20px (ADR-324), so a person keeps that size.
   */
  import Avatar from '$lib/components/Avatar.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';

  interface Props {
    kind: 'space' | 'project' | 'line' | 'person';
    /** The show's accent (project, line); unused for a space or a person. */
    accent?: string | null;
    /** The show's stored monogram (project, line). */
    initials?: string | null;
    /** The name: the company's for a space, the show's for a project or a
        line (its letters derive from it), the person's for a person. */
    name?: string | null;
    /** For a line: its kind (tour, season…), the glyph of its cell. */
    lineKind?: string;
    /** A person of the house (the team): the ring. */
    home?: boolean;
    /** Inside a small pill: the mark's dense treatment. */
    dense?: boolean;
  }
  let { kind, accent = null, initials = null, name = null, lineKind = '', home = false, dense = false }: Props = $props();
</script>

<span class="sg" class:sg--dense={dense}>
  {#if kind === 'space'}
    <IdentityMark space={{ name }} size="var(--_g)" mini={dense} decorative />
  {:else if kind === 'person'}
    <Avatar size="2xs" {name} {home} decorative />
  {:else}
    <IdentityMark
      accent={accent ?? 'var(--text-faint)'}
      {initials}
      {name}
      kind={kind === 'line' ? lineKind || 'other' : null}
      size="var(--_g)"
      mini={dense}
      decorative
    />
  {/if}
</span>

<style>
  .sg {
    /* base size — override per context by setting --glyph on a parent */
    --_g: var(--glyph, 0.9375rem);
    flex: none;
    display: inline-flex;
    align-items: center;
    /* One column for every kind in a list (a line is the widest: a tile and
       its kind's cell), so the names after it start on one vertical. */
    min-inline-size: calc(var(--_g) * 8 / 3);
  }
  .sg--dense {
    min-inline-size: 0;
  }
</style>
