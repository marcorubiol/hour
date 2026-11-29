<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import { clock, probe } from './clock.svelte';

  let day = $derived(clock.now * 2);
  const q = createQuery(probe.makeStore(() => ({ queryKey: ['probe', day] as const, queryFn: async () => day, initialData: 0 })));
</script>

<p>{$q.data}</p>
