<script lang="ts">
  /**
   * Public road sheet (ADR-047, D6) — the page behind a signed link. No
   * account, no shell: the token is the capability and the server already
   * filtered the projection to the share's pinned role. Draws the pass in read
   * mode (PassSheet, ADR-224), the same as the operator's «view as».
   *
   * 121 B (ADR-183): a personal link says whose sheet it is and, on the day,
   * offers «Llego tarde» (RoadsheetLate). A role link has neither.
   *
   * 143: no shell sets the trade here, so the sheet brings its space's and
   * this screen speaks it (ADR-129 § 4: a screen speaks its spaces' trade).
   * An answer without it (a base before 20261113110000) speaks stage.
   *
   * 214: `?pared=1` is the same sheet as a dressing-room screen
   * (RoadsheetWall), for a tablet on the stand; a quiet link under the pass
   * opens it. ADR-329: the screen has its own link (`wall` role), which is
   * the screen alone, with no sheet behind it; a personal link never offers
   * or opens the screen (`wallMode`).
   */

  import { docTitle } from '$lib/doc-title';
  import { crewRoleWord } from '$lib/crew-role';
  import { page } from '$app/state';
  import { createQuery } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import PassSheet from '$lib/components/record/PassSheet.svelte';
  import RoadsheetLate from '$lib/components/RoadsheetLate.svelte';
  import RecordState from '$lib/components/RecordState.svelte';
  import RoadsheetWall from '$lib/components/RoadsheetWall.svelte';
  import { WALL_PARAM, isWall, wallDay, wallLinkGone, wallMode, wallRefetch } from '$lib/roadsheet-wall';
  import { wallSurface } from '$lib/wall-surface';
  import { viewerTimeZone } from '$lib/datetime';
  import { ApiError } from '$lib/api';
  import { loadFailKind } from '$lib/load-fail';
  import { appLocale, setTrade, t, tradeOf } from '$lib/i18n';
  import type { Roadsheet } from '$lib/roadsheet';
  import type { PublicLate, RoadsheetHolder } from '$lib/roadsheet-late';

  type Response = {
    roadsheet: Roadsheet;
    venue_timezone: string | null;
    holder?: RoadsheetHolder | null;
    late?: PublicLate | null;
    trade?: string | null;
  };

  let token = $derived(page.params.token ?? '');

  /** An anonymous reader: the browser's language if Zerø Tour speaks it (ca, es,
      en, fr), else English. That is exactly `appLocale()`. */
  const locale = appLocale();

  async function fetchPublic(url: string, signal: AbortSignal): Promise<Response> {
    const res = await fetch(url, { signal });
    // No session here, so not fetchJSON; the same ApiError, so the same two
    // answers (`load-fail.ts`): a revoked link is `missing`, the rest `failed`.
    if (!res.ok) throw new ApiError(res.status, `Error ${res.status}`);
    return (await res.json()) as Response;
  }

  /** Whether this answer is drawn as the screen, and from where (`wallMode`). */
  function modeOf(data: Response | undefined) {
    return data ? wallMode(data.roadsheet.role, !!data.holder, isWall(page.url.searchParams)) : null;
  }

  const queryOptions = ownedStore(() => {
    const k = token;
    // Read here, not in the callback: going from the sheet to `?pared=1`
    // renews the options and starts the refresh (review v2 2).
    const pared = isWall(page.url.searchParams);
    return {
      queryKey: ['public-roadsheet', k] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchPublic(`/api/public/roadsheet/${encodeURIComponent(k)}`, signal),
      retry: false,
      // The screen on the stand reads the sheet again every two minutes while
      // it shows (TanStack stops in a hidden tab); the sheet in a hand does
      // not, nor a link already withdrawn (review v2 8).
      refetchInterval: wallRefetch(pared),
    };
  });
  const query = createQuery(queryOptions);

  let sheet = $derived($query.data?.roadsheet ?? null);
  let venueTz = $derived($query.data?.venue_timezone ?? null);
  let loading = $derived($query.isPending);
  let mode = $derived(modeOf($query.data));
  let wall = $derived(mode !== null);
  /* A link withdrawn while the screen shows says so on the next read (review
     3); a failed read keeps what it had, and the screen says how old it is. */
  let gone = $derived(
    $query.isError && (sheet && wall ? wallLinkGone($query.error) : !sheet && loadFailKind($query.error) === 'missing'),
  );
  let lateState = $derived($query.data?.late ?? null);
  let holder = $derived.by(() => {
    const h = $query.data?.holder;
    if (!h?.name) return null;
    return t('roadsheet.holder', locale, { name: h.role ? `${h.name} · ${crewRoleWord(h.role, locale)}` : h.name });
  });
  let moments = $derived(sheet?.schedule?.moments ?? []);
  /** The screen only where it has a day to show: its own rule (review 12). */
  let hasDay = $derived(sheet ? wallDay(sheet, venueTz || viewerTimeZone()).length > 0 : false);
  /** The door only where `?pared=1` would open the screen: `modeOf`'s rule, not
      whether the holder has a name (review v2 7). */
  let canWall = $derived(
    $query.data ? wallMode($query.data.roadsheet.role, !!$query.data.holder, true) === 'from-sheet' : false,
  );
  /** The root's dark follows what is drawn; before the answer, the address's guess (theme-init.js). */
  let surface = $derived($query.data ? wall : isWall(page.url.searchParams));

  $effect(() => {
    wallSurface(surface);
    return () => wallSurface(false);
  });

  $effect(() => {
    setTrade(tradeOf([{ trade: $query.data?.trade }]));
  });
</script>

<svelte:head>
  <title>{docTitle(sheet?.title, t('roadsheet.title', locale))}</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<main class="prs" class:prs--wall={wall && !!sheet && !gone}>
  {#if gone}
    <div class="prs__gone">
      <h1>{t('roadsheet.gone_title', locale)}</h1>
      <p>{t('roadsheet.gone_body', locale)}</p>
    </div>
  {:else if loading || ($query.isError && !sheet)}
    <RecordState
      {loading}
      error={$query.error}
      missingText={t('roadsheet.gone_title', locale)}
      failedText={t('roadsheet.load_error', locale)}
      onretry={() => void $query.refetch()}
      {locale}
    />
  {:else if sheet && wall}
    <RoadsheetWall
      {sheet}
      {venueTz}
      {locale}
      updatedAt={$query.dataUpdatedAt}
      backHref={mode === 'from-sheet' ? page.url.pathname : null}
    />
  {:else if sheet}
    <PassSheet {sheet} {venueTz} {locale} {holder}>
      {#snippet late()}
        {#if lateState && (lateState.open || lateState.last)}
          <RoadsheetLate
            {token}
            late={lateState}
            {moments}
            {venueTz}
            {locale}
            onsent={() => void $query.refetch()}
          />
        {/if}
      {/snippet}
    </PassSheet>
    {#if hasDay && canWall}
      <a class="prs__wall" href="?{WALL_PARAM}=1" title={t('wall.open_hint', locale)} data-testid="roadsheet-wall-open">
        {t('wall.open', locale)}
      </a>
    {/if}
  {/if}
</main>

<style>
  @layer components {
    /* One column, never wider than a pass's 480 px; the pass itself is 380. */
    .prs {
      display: grid;
      justify-items: center;
      max-inline-size: 30rem;
      margin-inline: auto;
      padding: var(--space-l) var(--space-m) var(--space-xxl);
    }
    .prs > :global(*) {
      min-inline-size: 0;
    }
    /* The screen takes the whole window, edge to edge. */
    .prs--wall {
      display: block;
      justify-items: normal;
      max-inline-size: none;
      padding: 0;
    }

    /* Quiet, under the pass: a door for whoever sets up the dressing room. */
    .prs__wall {
      margin-block-start: var(--space-l);
      font-size: var(--text-s);
      color: var(--text-muted);
    }

    .prs__gone {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      padding-block: var(--space-xxl);
      text-align: center;
    }

    .prs__gone h1 {
      font-family: var(--font-display);
      font-size: var(--text-xxl);
      font-weight: 400;
      color: var(--text-color);
    }

    .prs__gone p {
      font-size: var(--text-s);
      color: var(--text-muted);
    }

    @media print {
      .prs {
        max-inline-size: none;
      }
      .prs__wall {
        display: none;
      }
    }
  }
</style>
