<script lang="ts">
  import Peek from '../peek/Peek.svelte';
  import Ficha from '../record/Ficha.svelte';

  let { withPaper = false }: { withPaper?: boolean } = $props();
</script>

{#snippet timeline()}<p>Load-in</p>{/snippet}
{#snippet dock()}<nav data-testid="test-dock">Doors</nav>{/snippet}
{#snippet acts()}<nav data-testid="test-acts">Directions</nav>{/snippet}
{#snippet dossier()}<section data-testid="test-dossier">Venue details</section>{/snippet}

<Peek open phone label="Performance" where="Today" closeLabel="Close" onclose={() => {}}>
  <Ficha locale="en" title="Performance in Chalon-sur-Saône" pinned {timeline} {dock} {acts} dossier={withPaper ? dossier : undefined} />
</Peek>
