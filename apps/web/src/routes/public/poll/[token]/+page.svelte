<script lang="ts">
  /**
   * Public candidate-dates poll (`/public/poll/[token]`).
   *
   * Anonymous, zero shell: external participants enter their name and vote
   * Yes / Maybe / No on each candidate date. Revocable, expiring, rate-limited.
   */

  import { page } from '$app/state';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import RecordState from '$lib/components/RecordState.svelte';
  import Button from '$lib/components/Button.svelte';
  import { ApiError } from '$lib/api';
  import { docTitle } from '$lib/doc-title';
  import { appLocale, LOCALE_TAG, t } from '$lib/i18n';
  import { formatDayLong, hourMark, timeInTz, viewerTimeZone } from '$lib/datetime';
  import {
    groupPollVoters,
    pollOptionDayKey,
    tallyPollOptions,
    type DatePollOption,
    type PollResponse,
    type PublicDatePoll,
  } from '$lib/date-poll';

  const locale = appLocale();
  const tag = LOCALE_TAG[locale];
  const tz = viewerTimeZone();
  const queryClient = useQueryClient();

  let token = $derived(page.params.token ?? '');

  async function fetchPublic(url: string, signal: AbortSignal): Promise<{ poll: PublicDatePoll }> {
    const res = await fetch(url, { signal, referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new ApiError(res.status, `Error ${res.status}`);
    return (await res.json()) as { poll: PublicDatePoll };
  }

  const query = createQuery(
    ownedStore(() => {
      const k = token;
      return {
        queryKey: ['public-poll', k] as const,
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          fetchPublic(`/api/public/poll/${encodeURIComponent(k)}`, signal),
        retry: false,
      };
    }),
  );

  let poll = $derived($query.data?.poll ?? null);
  let loading = $derived($query.isPending);
  let tallies = $derived(poll ? tallyPollOptions(poll.options, poll.votes) : new Map());
  let voters = $derived(poll ? groupPollVoters(poll.votes) : []);

  let voterName = $state('');
  let picks = $state<Record<string, PollResponse>>({});
  let saving = $state(false);
  let saved = $state(false);
  let saveError = $state<string | null>(null);

  $effect(() => {
    void token;
    picks = {};
    saved = false;
    saveError = null;
  });

  function formatOptionWhen(opt: DatePollOption): string {
    const day = formatDayLong(pollOptionDayKey(opt, tz), tag);
    if (opt.all_day) return day;
    const start = hourMark(timeInTz(opt.starts_at, tz));
    const end = opt.ends_at ? hourMark(timeInTz(opt.ends_at, tz)) : '';
    return end ? `${day} · ${start}–${end}` : `${day} · ${start}`;
  }

  function setPick(optionId: string, resp: PollResponse) {
    picks = { ...picks, [optionId]: resp };
    saved = false;
    saveError = null;
  }

  let canSubmit = $derived(
    Boolean(poll && poll.status === 'open' && voterName.trim().length > 0 && Object.keys(picks).length > 0 && !saving),
  );

  async function submitVotes(e: SubmitEvent) {
    e.preventDefault();
    if (!poll || !canSubmit) return;
    saving = true;
    saveError = null;
    try {
      const votes = Object.entries(picks).map(([option_id, response]) => ({ option_id, response }));
      const res = await fetch(`/api/public/poll/${encodeURIComponent(token)}/vote`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        referrerPolicy: 'no-referrer',
        body: JSON.stringify({ voter_name: voterName.trim(), votes }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        saveError =
          body.error === 'rate_limited'
            ? t('poll.err_rate_limited', locale)
            : t('poll.err_save', locale);
        return;
      }
      const data = (await res.json()) as { poll: PublicDatePoll };
      queryClient.setQueryData(['public-poll', token], data);
      saved = true;
    } catch {
      saveError = t('poll.err_save', locale);
    } finally {
      saving = false;
    }
  }
</script>

<svelte:head>
  <title>{docTitle(poll ? poll.title : t('poll.public_title', locale))}</title>
  <meta name="robots" content="noindex" />
  <meta name="referrer" content="no-referrer" />
</svelte:head>

<main class="pp">
  {#if loading || !poll}
    <RecordState
      {loading}
      error={$query.error}
      missingText={t('poll.public_gone', locale)}
      failedText={t('poll.public_error', locale)}
      onretry={() => void $query.refetch()}
      {locale}
    />
  {:else}
    <header class="pp__head">
      {#if poll.project_name}
        <p class="pp__eyebrow">{poll.project_name}</p>
      {/if}
      <h1 class="pp__title">{poll.title}</h1>
      <p class="pp__sub">
        {#if poll.status === 'closed'}
          {t('poll.status_closed_hint', locale)}
        {:else if poll.status === 'cancelled'}
          {t('poll.status_cancelled_hint', locale)}
        {:else}
          {t('poll.public_intro', locale)}
        {/if}
      </p>
    </header>

    <form class="pp__form" onsubmit={submitVotes}>
      {#if poll.status === 'open'}
        <label class="pp__name-field">
          <span class="pp__label">{t('poll.your_name', locale)}</span>
          <input
            type="text"
            class="pp__input"
            bind:value={voterName}
            maxlength="80"
            required
            placeholder={t('poll.your_name_placeholder', locale)}
          />
        </label>
      {/if}

      <ul class="pp__list">
        {#each poll.options as opt (opt.id)}
          {@const tally = tallies.get(opt.id)}
          {@const chosen = poll.chosen_option_id === opt.id}
          {@const myPick = picks[opt.id]}
          <li class="pp__opt" class:pp__opt--chosen={chosen} class:pp__opt--best={!chosen && tally?.worksForAll}>
            <div class="pp__opt-head">
              <div class="pp__opt-main">
                <span class="pp__when">{formatOptionWhen(opt)}</span>
                {#if opt.label}
                  <span class="pp__opt-label">{opt.label}</span>
                {/if}
              </div>
              <div class="pp__badges">
                {#if chosen}
                  <span class="pp__tag pp__tag--chosen">{t('poll.chosen_badge', locale)}</span>
                {:else if tally?.worksForAll}
                  <span class="pp__tag pp__tag--all">{t('poll.works_for_all', locale)}</span>
                {:else if tally?.partialFit}
                  <span class="pp__tag pp__tag--partial">{t('poll.partial_fit', locale)}</span>
                {/if}
              </div>
            </div>

            {#if poll.status === 'open'}
              <div class="pp__choices" role="group" aria-label={formatOptionWhen(opt)}>
                {#each ['yes', 'maybe', 'no'] as const as resp (resp)}
                  <button
                    type="button"
                    class="pp__choice"
                    class:pp__choice--on={myPick === resp}
                    class:pp__choice--yes={resp === 'yes'}
                    class:pp__choice--maybe={resp === 'maybe'}
                    class:pp__choice--no={resp === 'no'}
                    aria-pressed={myPick === resp}
                    onclick={() => setPick(opt.id, resp)}
                  >
                    {t(`poll.resp_${resp}`, locale)}
                  </button>
                {/each}
              </div>
            {/if}

            {#if tally && tally.totalVoters > 0}
              <p class="pp__tally">
                {t('poll.tally_line', locale, { yes: tally.yes, maybe: tally.maybe, no: tally.no })}
              </p>
            {/if}
          </li>
        {/each}
      </ul>

      {#if poll.status === 'open'}
        <div class="pp__actions">
          <Button type="submit" variant="primary" disabled={!canSubmit}>
            {saving ? t('poll.saving', locale) : t('poll.save_votes', locale)}
          </Button>
          {#if saved}
            <span class="pp__saved" role="status">{t('poll.saved_ok', locale)}</span>
          {/if}
          {#if saveError}
            <span class="pp__err" role="alert">{saveError}</span>
          {/if}
        </div>
      {/if}
    </form>

    {#if voters.length > 0}
      <section class="pp__voters">
        <h2 class="pp__section-title">{t('poll.responses_heading', locale, { n: voters.length })}</h2>
        <ul class="pp__voter-list">
          {#each voters as v (v.key)}
            <li class="pp__voter">
              <span class="pp__voter-name">{v.name}</span>
              <span class="pp__voter-summary">
                {#each poll.options as opt (opt.id)}
                  {@const r = v.byOption[opt.id]}
                  <span class="pp__dot" class:pp__dot--yes={r === 'yes'} class:pp__dot--maybe={r === 'maybe'} class:pp__dot--no={r === 'no'}>
                    {r ? t(`poll.resp_short_${r}`, locale) : '·'}
                  </span>
                {/each}
              </span>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  {/if}
</main>

<style>
  @layer components {
    .pp {
      max-inline-size: var(--measure-narrow, 38rem);
      margin-inline: auto;
      padding: var(--space-l) var(--space-m) var(--space-xl);
      display: flex;
      flex-direction: column;
      gap: var(--space-l);
    }
    .pp__head {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }
    .pp__eyebrow {
      margin: 0;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-xl);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .pp__title {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--text-xl);
      font-weight: 400;
      line-height: 1.15;
      color: var(--text-color);
    }
    .pp__sub {
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .pp__form {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
    }
    .pp__name-field {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }
    .pp__label {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-lg);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .pp__input {
      inline-size: 100%;
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color);
      border-radius: var(--radius-m);
      background: var(--bg-surface);
      color: var(--text-color);
      font-size: var(--text-m);
    }
    .pp__list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }
    .pp__opt {
      padding: var(--space-m);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
      background: var(--bg-ultra-light);
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }
    .pp__opt--chosen {
      border-color: var(--text-color);
    }
    .pp__opt--best {
      border-color: var(--border-color);
    }
    .pp__opt-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: var(--space-s);
      flex-wrap: wrap;
    }
    .pp__opt-main {
      display: flex;
      flex-direction: column;
      gap: var(--space-3xs);
    }
    .pp__when {
      font-size: var(--text-m);
      color: var(--text-color);
    }
    .pp__opt-label {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .pp__badges {
      display: flex;
      gap: var(--space-2xs);
    }
    .pp__tag {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      padding: var(--space-3xs) var(--space-xs);
      border-radius: var(--radius-full);
      border: var(--line-hairline) solid var(--border-color-light);
      color: var(--text-muted);
    }
    .pp__tag--chosen,
    .pp__tag--all {
      color: var(--text-color);
      border-color: var(--text-color);
    }
    .pp__tag--partial {
      color: var(--signal-urgent);
      border-color: var(--signal-urgent);
    }
    .pp__choices {
      display: flex;
      gap: var(--space-xs);
    }
    .pp__choice {
      flex: 1;
      min-block-size: var(--touch-target);
      padding: var(--space-2xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color);
      border-radius: var(--radius-m);
      background: var(--bg-surface);
      color: var(--text-muted);
      font-size: var(--text-s);
      cursor: pointer;
    }
    .pp__choice--on.pp__choice--yes {
      background: var(--text-color);
      border-color: var(--text-color);
      color: var(--bg-surface);
    }
    .pp__choice--on.pp__choice--maybe {
      background: var(--signal-urgent);
      border-color: var(--signal-urgent);
      color: var(--bg-surface);
    }
    .pp__choice--on.pp__choice--no {
      background: var(--signal-error);
      border-color: var(--signal-error);
      color: var(--bg-surface);
    }
    .pp__tally {
      margin: 0;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      color: var(--text-faint);
    }
    .pp__actions {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      flex-wrap: wrap;
    }
    .pp__saved {
      font-size: var(--text-s);
      color: var(--text-color);
    }
    .pp__err {
      font-size: var(--text-s);
      color: var(--signal-error);
    }
    .pp__voters {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      padding-block-start: var(--space-m);
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .pp__section-title {
      margin: 0;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-lg);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .pp__voter-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }
    .pp__voter {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: var(--space-s);
      font-size: var(--text-s);
      color: var(--text-color);
    }
    .pp__voter-summary {
      display: flex;
      gap: var(--space-2xs);
      font-family: var(--font-mono);
      font-size: var(--text-xs);
    }
    .pp__dot {
      min-inline-size: var(--space-m);
      text-align: center;
      color: var(--text-faint);
    }
    .pp__dot--yes {
      color: var(--text-color);
    }
    .pp__dot--maybe {
      color: var(--signal-urgent);
    }
    .pp__dot--no {
      color: var(--signal-error);
    }
  }
</style>
