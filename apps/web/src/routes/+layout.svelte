<script lang="ts">
  import '../styles/base.css';
  import { QueryClient, QueryClientProvider } from '@tanstack/svelte-query';
  import { browser } from '$app/environment';
  import { onMount, type Snippet } from 'svelte';
  import { afterNavigate, onNavigate } from '$app/navigation';
  import Toast from '$lib/components/Toast.svelte';
  import { bindQueryCache, prewarmDB, registerServiceWorker } from '$lib/offline';
  import { provideTheme } from '$lib/theme.svelte';
  import { isEmbedPath } from '$lib/public-route';
  import { stylesheetsSettled, trackStylesheets } from '$lib/stylesheets';
  import { bootDeadline, bootDone } from '$lib/boot';

  interface Props {
    children: Snippet;
  }

  let { children }: Props = $props();

  // Theme context — available to every route. The actual DOM flip on
  // first paint is done by the inline script in app.html (avoids FOIC);
  // this provider keeps the store in sync for the toggle component.
  provideTheme();

  // One QueryClient per session. SSR-safe: enabled only on the client to avoid
  // sharing cache across requests when SvelteKit prerenders or runs SSR.
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        enabled: browser,
        staleTime: 30_000,
        // The device cache (ADR-144) writes back what is in memory; a query
        // collected after the default 5 minutes unobserved would be dropped
        // from it, and the next open of that lens would start blank. A day
        // outlives any session on a phone; the record's own age limit is
        // MAX_AGE_MS in $lib/offline/query-cache.
        gcTime: 24 * 3_600_000,
        // notifyOnChangeProps: 'all' is a correctness setting here, not a perf
        // knob. TanStack's default tracked-props optimisation notifies an
        // observer ONLY when a prop the consumer actually read changes. Our
        // lens pages compute `loading`/`errorMsg` with short-circuiting `||`/
        // `??` chains AND read each feed's `.data` only from inside loops over
        // ANOTHER feed's rows. So while the first feed is still loading, a
        // sibling feed has only `error` tracked; when THAT sibling resolves,
        // status/isLoading/data change but error doesn't, the notification is
        // suppressed, and its Svelte store freezes at isLoading:true forever —
        // the non-deterministic "Cuentas stuck on Loading…" bug (a reload
        // cured it). Opting every query out of tracked-props makes each
        // resolution notify unconditionally. Cost is negligible: queries here
        // are lens/page-level, not per-row, and Svelte's own equality checks
        // absorb any redundant notifications.
        notifyOnChangeProps: 'all',
      },
    },
  });

  // A wipe (logout, refused session, another user) clears this client too.
  if (browser) bindQueryCache(queryClient);

  // A page never paints before its stylesheets ($lib/stylesheets): tracking
  // starts here, before any child's onMount can preload code, and every
  // navigation waits for the stylesheets still on their way.
  if (browser) trackStylesheets();
  onNavigate(() => stylesheetsSettled());

  // The boot skeleton (app.html): the /app frame takes it away when it has
  // something to draw; a landing anywhere else (the login, a public page)
  // takes it away at once. Never longer than `BOOT_MAX_MS` either way.
  if (browser) bootDeadline();
  afterNavigate(({ to }) => {
    const path = to?.url.pathname ?? '';
    if (path !== '/' && path !== '/app' && !path.startsWith('/app/')) bootDone();
  });

  // Offline scaffold — register SW + open the IndexedDB schema. Both are
  // idempotent and browser-only; helpers have their own guards (Playwright,
  // SSR, no-IDB-support). Not inside another site's iframe (the audience form,
  // ADR-175): nothing of the app's stays in someone else's web.
  onMount(() => {
    if (isEmbedPath(location.pathname)) return;
    void registerServiceWorker();
    prewarmDB();
  });
</script>

<QueryClientProvider client={queryClient}>
  {@render children()}
</QueryClientProvider>

<!-- App-global toast region (module store in Toast.svelte — any code calls
     addToast()). Lives outside the provider: it renders no queries. -->
<Toast />
