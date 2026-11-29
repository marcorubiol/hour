<script lang="ts">
  import Probe from './Probe.svelte';
  import { clock } from './clock.svelte';
</script>

{#if clock.shown}<Probe />{/if}
