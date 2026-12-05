<script lang="ts">
  /**
   * The public show sheet (tarea 199): the page behind a revocable link, no
   * account, no shell. The show and the company, the public texts the team
   * wrote for it, the current master rider (version, day, summary, file) and
   * its version history. The server already returned only what is public.
   */
  import { docTitle } from '$lib/doc-title';
  import { page } from '$app/state';
  import { createQuery } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import RecordState from '$lib/components/RecordState.svelte';
  import { ApiError } from '$lib/api';
  import { loadFailKind } from '$lib/load-fail';
  import { localDayISO, localeDayMonthNear } from '$lib/datetime';
  import { LOCALE_TAG, appLocale, t } from '$lib/i18n';
  import type { PublicShow } from '$lib/rider-version';

  let token = $derived(page.params.token ?? '');

  /** An anonymous reader: the browser's language if Zerø Tour speaks it, else English. */
  const locale = appLocale();
  const today = localDayISO();
  const when = (iso: string) => localeDayMonthNear(localDayISO(new Date(iso)), today, LOCALE_TAG[locale]);

  async function fetchPublic(url: string, signal: AbortSignal): Promise<{ show: PublicShow }> {
    const res = await fetch(url, { signal, referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new ApiError(res.status, `Error ${res.status}`);
    return (await res.json()) as { show: PublicShow };
  }

  const query = createQuery(
    ownedStore(() => {
      const k = token;
      return {
        queryKey: ['public-show', k] as const,
        queryFn: ({ signal }: { signal: AbortSignal }) => fetchPublic(`/api/public/show/${encodeURIComponent(k)}`, signal),
        retry: false,
      };
    }),
  );

  let show = $derived($query.data?.show ?? null);
  let rider = $derived(show?.current_rider ?? null);
  let older = $derived((show?.history ?? []).filter((h) => h.version !== rider?.version));
  let gone = $derived($query.isError && !show && loadFailKind($query.error) === 'missing');
  /** Same shape the RPC enforces: no `?`, `&`, `#` or whitespace can smuggle headers or a body into the mailto. */
  const SAFE_EMAIL = /^[^@\s?&#]+@[^@\s?&#]+\.[^@\s?&#]+$/;
  let mailHref = $derived(
    show?.contact_email && SAFE_EMAIL.test(show.contact_email) ? `mailto:${encodeURI(show.contact_email)}` : null,
  );
</script>

<svelte:head>
  <title>{docTitle(show?.project_name, t('public_show.title', locale))}</title>
  <meta name="robots" content="noindex" />
  <meta name="referrer" content="no-referrer" />
</svelte:head>

<main class="pshow">
  {#if gone}
    <div class="pshow__gone">
      <h1 class="pshow__title">{t('public_show.gone_title', locale)}</h1>
      <p class="pshow__muted">{t('public_show.gone_body', locale)}</p>
    </div>
  {:else if $query.isPending || ($query.isError && !show)}
    <RecordState
      loading={$query.isPending}
      error={$query.error}
      missingText={t('public_show.gone_title', locale)}
      failedText={t('public_show.load_error', locale)}
      onretry={() => void $query.refetch()}
      {locale}
    />
  {:else if show}
    <article class="pshow__sheet" data-testid="public-show">
      <header class="pshow__head">
        <p class="pshow__kicker">{show.workspace_name}</p>
        <h1 class="pshow__title">{show.project_name}</h1>
        {#if show.headline}<p class="pshow__headline">{show.headline}</p>{/if}
      </header>

      <section class="pshow__block" aria-label={t('public_show.rider', locale)}>
        <h2 class="pshow__label">{t('public_show.rider', locale)}</h2>
        {#if rider}
          <p class="pshow__rider-title">{rider.title}</p>
          <p class="pshow__muted" data-testid="public-show-version">
            {t('public_show.version', locale, { n: rider.version, date: when(rider.created_at) })}
          </p>
          {#if rider.summary}<p class="pshow__text">{rider.summary}</p>{/if}
          {#if rider.file_url}
            <a class="pshow__download" href={rider.file_url} target="_blank" rel="noopener noreferrer">
              {t('public_show.download', locale)} ↓
            </a>
          {/if}
          {#if rider.change_note}
            <p class="pshow__muted">{t('public_show.changed', locale, { note: rider.change_note })}</p>
          {/if}
        {:else}
          <p class="pshow__muted">{t('public_show.no_rider', locale)}</p>
        {/if}
      </section>

      {#if show.public_notes}
        <section class="pshow__block" aria-label={t('public_show.notes', locale)}>
          <h2 class="pshow__label">{t('public_show.notes', locale)}</h2>
          <p class="pshow__text">{show.public_notes}</p>
        </section>
      {/if}

      {#if show.contact_email}
        <section class="pshow__block" aria-label={t('public_show.contact', locale)}>
          <h2 class="pshow__label">{t('public_show.contact', locale)}</h2>
          {#if mailHref}
            <a class="pshow__mail" href={mailHref}>{show.contact_email}</a>
          {:else}
            <span class="pshow__mail">{show.contact_email}</span>
          {/if}
        </section>
      {/if}

      {#if older.length > 0}
        <section class="pshow__block" aria-label={t('public_show.history', locale)}>
          <h2 class="pshow__label">{t('public_show.history', locale)}</h2>
          <ol class="pshow__history" role="list">
            {#each older as h (h.version)}
              <li class="pshow__hist">
                <span class="pshow__ver">{t('rider.version', locale, { n: h.version })}</span>
                <span class="pshow__hist-main">
                  <span>{h.title}</span>
                  {#if h.change_note}<span class="pshow__muted">{h.change_note}</span>{/if}
                </span>
                <span class="pshow__muted">{when(h.created_at)}</span>
              </li>
            {/each}
          </ol>
        </section>
      {/if}
    </article>
  {/if}
</main>

<style>
  @layer components {
    .pshow {
      display: grid;
      justify-items: stretch;
      max-inline-size: 36rem;
      margin-inline: auto;
      padding: var(--space-xl) var(--space-m) var(--space-xxl);
    }
    .pshow__sheet {
      display: grid;
      gap: var(--space-l);
    }
    .pshow__head {
      display: grid;
      gap: var(--space-xs);
      padding-block-end: var(--space-m);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .pshow__kicker,
    .pshow__label {
      margin: 0;
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      font-weight: 400;
      letter-spacing: var(--mono-letter-spacing);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .pshow__title {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--text-xxl);
      font-weight: 400;
      line-height: 1.1;
      color: var(--heading-color);
    }
    .pshow__headline {
      margin: 0;
      font-size: var(--text-m);
      color: var(--text-color);
    }
    .pshow__block {
      display: grid;
      gap: var(--space-xs);
      justify-items: start;
    }
    .pshow__rider-title {
      margin: 0;
      font-size: var(--text-m);
      font-weight: 500;
      color: var(--heading-color);
    }
    .pshow__text {
      margin: 0;
      font-size: var(--text-s);
      line-height: 1.55;
      color: var(--text-color);
      white-space: pre-wrap;
    }
    .pshow__muted {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--text-muted);
      overflow-wrap: anywhere;
    }
    .pshow__download {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--touch-target);
      padding: 0 var(--space-m);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--btn-border-radius);
      color: var(--heading-color);
      font-size: var(--text-s);
      font-weight: 500;
      text-decoration: none;
    }
    @media (hover: hover) {
      .pshow__download:hover {
        background: var(--bg-box);
      }
    }
    .pshow__mail {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--touch-target);
      max-inline-size: 100%;
      overflow-wrap: anywhere;
      font-size: var(--text-s);
      color: var(--heading-color);
      text-decoration: none;
    }
    .pshow__history {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      inline-size: 100%;
    }
    .pshow__hist {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: baseline;
      gap: var(--space-s);
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      font-size: var(--text-s);
      color: var(--text-color);
    }
    .pshow__hist:last-child {
      border-block-end: 0;
    }
    .pshow__hist-main {
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .pshow__ver {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }
    .pshow__gone {
      display: grid;
      gap: var(--space-s);
      padding-block: var(--space-xxl);
      text-align: center;
    }
  }
</style>
