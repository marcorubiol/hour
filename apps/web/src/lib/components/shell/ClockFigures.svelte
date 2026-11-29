<script lang="ts">
  /**
   * The shell clock's figures (ADR-208). Entering calm they give way to the
   * clock without figures for a moment, then the hour is back: the two share
   * one cell, so the clock keeps the hour's width and nothing beside it moves.
   * One home: the rail's clock and the phone's top bar both draw this.
   * The colon is drawn a step quieter than the figures (ADR-303): the hour
   * and the minute read as the piece, the mark between them as air.
   */
  import { useCalm } from '$lib/stores/calm.svelte';

  let { time }: { time: string } = $props();
  const calm = useCalm();
  // «19:32» → «19», «:», «32». A shape the clock never takes is drawn whole.
  let parts = $derived(/^(\d+)(\D)(\d+)$/.exec(time));
</script>

<span class="figures" class:figures--blank={calm.blank}>
  <span class="figures__time"
    >{#if parts}{parts[1]}<span class="figures__sep">{parts[2]}</span>{parts[3]}{:else}{time}{/if}</span
  >
  <span class="figures__blank" aria-hidden="true">--:--</span>
</span>

<style>
  .figures {
    display: inline-grid;
    justify-items: center;
  }
  .figures > * {
    grid-area: 1 / 1;
    transition: opacity var(--duration-slow) var(--transition-timing);
  }
  .figures__sep {
    color: var(--text-faint);
  }
  .figures__blank,
  .figures--blank .figures__time {
    opacity: 0;
  }
  .figures--blank .figures__blank {
    opacity: 1;
  }
</style>
