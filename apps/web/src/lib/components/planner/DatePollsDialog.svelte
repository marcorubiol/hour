<script lang="ts">
  import { env as publicEnv } from '$env/dynamic/public';
  import { appOrigin } from '$lib/app-origin';
  /**
   * Candidate dates poll dialog (Doodle/When2meet integrated + revocable public link).
   *
   * Opens from Planner (`CalToolbar` kebab or open-polls pill):
   * - Browse open (or closed) polls in scope, with Planner busy-day cross-check.
   * - Vote Yes / Maybe / No on candidate options as a workspace member.
   * - Create a new poll with 2..20 candidate options and optional public link.
   * - Copy / rotate / revoke the revocable `/public/poll/[token]` link.
   * - Confirm a winning option to create the real `confirmed` date in Planner.
   */

  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { ApiError, fetchJSON, mutateJSON } from '$lib/api';
  import Button from '$lib/components/Button.svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import { copyText } from '$lib/clipboard';
  import { appLocale, LOCALE_TAG, t } from '$lib/i18n';
  import { session } from '$lib/session.svelte';
  import { formatDayLong, hourMark, localDayISO, timeInTz, viewerTimeZone, wallClockToInstant } from '$lib/datetime';
  import {
    groupPollVoters,
    pollOptionDayKey,
    pollOptionHasConflict,
    publicPollPath,
    tallyPollOptions,
    type DatePoll,
    type DatePollOption,
    type PollKind,
    type PollResponse,
  } from '$lib/date-poll';

  interface ProjectOption {
    id: string;
    name: string;
    workspace_id: string;
  }

  interface Props {
    open: boolean;
    workspaceIds: string[];
    projectIds: string[];
    projects: ProjectOption[];
    canPlan: boolean;
    busyDays: ReadonlySet<string>;
    onDateCreated?: () => void;
  }

  let {
    open = $bindable(),
    workspaceIds,
    projectIds,
    projects,
    canPlan,
    busyDays,
    onDateCreated,
  }: Props = $props();

  const locale = appLocale();
  const tag = LOCALE_TAG[locale];
  const tz = viewerTimeZone();
  const queryClient = useQueryClient();
  let meUserId = $derived(session.user?.sub ?? null);

  let mode = $state<'list' | 'create'>('list');
  let showClosed = $state(false);
  let busyId = $state<string | null>(null);
  /** Newly issued or rotated public URLs keyed by poll id (shown once for easy copy). */
  let freshLinks = $state<Record<string, string>>({});

  // Draft votes keyed by pollId -> optionId -> response
  let voteDrafts = $state<Record<string, Record<string, PollResponse>>>({});

  // Create form state
  let draftProjectId = $state('');
  let draftKind = $state<PollKind>('rehearsal');
  let draftTitle = $state('');
  let draftNotes = $state('');
  let draftWithPublic = $state(true);
  let draftOptions = $state<Array<{ day: string; allDay: boolean; start: string; end: string; label: string }>>([]);
  let creating = $state(false);

  function defaultCreateRows() {
    const today = localDayISO();
    const d1 = new Date(`${today}T12:00:00Z`);
    d1.setUTCDate(d1.getUTCDate() + 7);
    const d2 = new Date(d1);
    d2.setUTCDate(d2.getUTCDate() + 1);
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    return [
      { day: iso(d1), allDay: true, start: '10:00', end: '14:00', label: '' },
      { day: iso(d2), allDay: true, start: '10:00', end: '14:00', label: '' },
    ];
  }

  function startCreate() {
    draftProjectId = projects[0]?.id ?? '';
    draftKind = 'rehearsal';
    draftTitle = '';
    draftNotes = '';
    draftWithPublic = true;
    draftOptions = defaultCreateRows();
    mode = 'create';
  }

  const pollsQuery = createQuery(
    ownedStore(() => {
      const qs = new URLSearchParams();
      if (projectIds.length > 0) qs.set('project_ids', projectIds.join(','));
      else if (workspaceIds.length > 0) qs.set('workspace_ids', workspaceIds.join(','));
      qs.set('status', showClosed ? 'all' : 'open');
      return {
        queryKey: ['polls', projectIds.join(','), workspaceIds.join(','), showClosed ? 'all' : 'open'] as const,
        enabled: open && (projectIds.length > 0 || workspaceIds.length > 0),
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          fetchJSON<{ items: DatePoll[] }>(`/api/polls?${qs.toString()}`, signal),
      };
    }),
  );

  let polls = $derived($pollsQuery.data?.items ?? []);

  function kindLabel(kind: PollKind): string {
    return t(kind === 'travel_day' ? 'create.type_travel' : `create.type_${kind}`, locale);
  }

  function formatOptWhen(opt: DatePollOption): string {
    const day = formatDayLong(pollOptionDayKey(opt, tz), tag);
    if (opt.all_day) return day;
    const start = hourMark(timeInTz(opt.starts_at, tz));
    const end = opt.ends_at ? hourMark(timeInTz(opt.ends_at, tz)) : '';
    return end ? `${day} · ${start}–${end}` : `${day} · ${start}`;
  }

  function currentPick(poll: DatePoll, optionId: string): PollResponse | undefined {
    const draft = voteDrafts[poll.id]?.[optionId];
    if (draft) return draft;
    if (!meUserId) return undefined;
    return poll.votes.find((v) => v.option_id === optionId && v.voter_user_id === meUserId)?.response;
  }

  function togglePick(pollId: string, optionId: string, resp: PollResponse) {
    voteDrafts = {
      ...voteDrafts,
      [pollId]: { ...(voteDrafts[pollId] ?? {}), [optionId]: resp },
    };
  }

  async function saveMyVotes(poll: DatePoll) {
    const draft = voteDrafts[poll.id];
    if (!draft || Object.keys(draft).length === 0) return;
    busyId = poll.id;
    try {
      const votes = Object.entries(draft).map(([option_id, response]) => ({ option_id, response }));
      await mutateJSON('POST', `/api/polls/${poll.id}/vote`, { votes });
      const next = { ...voteDrafts };
      delete next[poll.id];
      voteDrafts = next;
      await queryClient.invalidateQueries({ queryKey: ['polls'] });
      addToast({ tone: 'success', message: t('poll.saved_ok', locale) });
    } catch (err) {
      addToast({ tone: 'danger', message: err instanceof ApiError ? err.message : t('poll.err_save', locale) });
    } finally {
      busyId = null;
    }
  }

  async function issueLink(pollId: string) {
    busyId = pollId;
    try {
      const res = await mutateJSON<{ public_token: string }>('POST', `/api/polls/${pollId}/link`, {});
      if (!res?.public_token) return;
      const url = `${appOrigin(publicEnv)}${publicPollPath(res.public_token)}`;
      freshLinks = { ...freshLinks, [pollId]: url };
      await queryClient.invalidateQueries({ queryKey: ['polls'] });
      const copied = await copyText(url);
      addToast({
        tone: 'success',
        message: copied ? t('poll.link_copied', locale) : t('poll.link_ready', locale),
      });
    } catch (err) {
      addToast({ tone: 'danger', message: err instanceof ApiError ? err.message : t('poll.err_save', locale) });
    } finally {
      busyId = null;
    }
  }

  async function revokeLink(pollId: string) {
    busyId = pollId;
    try {
      await mutateJSON('DELETE', `/api/polls/${pollId}/link`);
      const next = { ...freshLinks };
      delete next[pollId];
      freshLinks = next;
      await queryClient.invalidateQueries({ queryKey: ['polls'] });
      addToast({ tone: 'info', message: t('poll.link_revoked', locale) });
    } catch (err) {
      addToast({ tone: 'danger', message: err instanceof ApiError ? err.message : t('poll.err_save', locale) });
    } finally {
      busyId = null;
    }
  }

  async function confirmOption(poll: DatePoll, optionId: string) {
    busyId = poll.id;
    try {
      await mutateJSON('POST', `/api/polls/${poll.id}/close`, { option_id: optionId });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['polls'] }),
        queryClient.invalidateQueries({ queryKey: ['dates'] }),
      ]);
      onDateCreated?.();
      addToast({ tone: 'success', message: t('poll.confirmed_toast', locale, { title: poll.title }) });
    } catch (err) {
      addToast({ tone: 'danger', message: err instanceof ApiError ? err.message : t('poll.err_save', locale) });
    } finally {
      busyId = null;
    }
  }

  async function cancelPoll(pollId: string) {
    busyId = pollId;
    try {
      await mutateJSON('POST', `/api/polls/${pollId}/close`, { option_id: null });
      await queryClient.invalidateQueries({ queryKey: ['polls'] });
      addToast({ tone: 'info', message: t('poll.cancelled_toast', locale) });
    } catch (err) {
      addToast({ tone: 'danger', message: err instanceof ApiError ? err.message : t('poll.err_save', locale) });
    } finally {
      busyId = null;
    }
  }

  function addOptionRow() {
    if (draftOptions.length >= 20) return;
    const last = draftOptions[draftOptions.length - 1];
    const base = last?.day ? new Date(`${last.day}T12:00:00Z`) : new Date();
    base.setUTCDate(base.getUTCDate() + 1);
    draftOptions = [
      ...draftOptions,
      {
        day: base.toISOString().slice(0, 10),
        allDay: last?.allDay ?? true,
        start: last?.start ?? '10:00',
        end: last?.end ?? '14:00',
        label: '',
      },
    ];
  }

  function removeOptionRow(idx: number) {
    if (draftOptions.length <= 2) return;
    draftOptions = draftOptions.filter((_, i) => i !== idx);
  }

  async function submitCreate(e: SubmitEvent) {
    e.preventDefault();
    if (!draftProjectId || !draftTitle.trim() || draftOptions.length < 2 || creating) return;
    const options = draftOptions.map((o) => {
      if (o.allDay) {
        return {
          starts_at: `${o.day}T00:00:00.000Z`,
          ends_at: null,
          all_day: true,
          label: o.label.trim() || null,
        };
      }
      const starts_at = wallClockToInstant(`${o.day}T${o.start || '10:00'}`, tz) ?? `${o.day}T10:00:00.000Z`;
      const ends_at = o.end ? (wallClockToInstant(`${o.day}T${o.end}`, tz) ?? null) : null;
      return { starts_at, ends_at, all_day: false, label: o.label.trim() || null };
    });

    creating = true;
    try {
      const res = await mutateJSON<{ poll: DatePoll; public_token: string | null }>('POST', '/api/polls', {
        project_id: draftProjectId,
        kind: draftKind,
        title: draftTitle.trim(),
        notes: draftNotes.trim() || null,
        with_public_link: draftWithPublic,
        options,
      });
      await queryClient.invalidateQueries({ queryKey: ['polls'] });
      if (res?.public_token && res.poll?.id) {
        const url = `${appOrigin(publicEnv)}${publicPollPath(res.public_token)}`;
        freshLinks = { ...freshLinks, [res.poll.id]: url };
        const copied = await copyText(url);
        addToast({
          tone: 'success',
          message: copied ? t('poll.created_and_copied', locale) : t('poll.created_toast', locale),
        });
      } else {
        addToast({ tone: 'success', message: t('poll.created_toast', locale) });
      }
      mode = 'list';
    } catch (err) {
      addToast({ tone: 'danger', message: err instanceof ApiError ? err.message : t('poll.err_save', locale) });
    } finally {
      creating = false;
    }
  }
</script>

<Dialog bind:open title={t('poll.dialog_title', locale)} size="l">
  <div class="dp">
    <div class="dp__bar">
      {#if mode === 'list'}
        <label class="dp__toggle">
          <input type="checkbox" bind:checked={showClosed} />
          <span>{t('poll.show_closed', locale)}</span>
        </label>
        {#if canPlan && projects.length > 0}
          <Button variant="primary" size="xs" onclick={startCreate}>
            {t('poll.new_btn', locale)}
          </Button>
        {/if}
      {:else}
        <Button variant="quiet" size="xs" onclick={() => (mode = 'list')}>
          {t('ui.back', locale)}
        </Button>
      {/if}
    </div>

    {#if mode === 'create'}
      <form class="dp__form" onsubmit={submitCreate}>
        <div class="dp__row">
          <label class="dp__field">
            <span class="dp__lbl">{t('poll.project_label', locale)}</span>
            <select class="dp__ctrl" bind:value={draftProjectId} required>
              {#each projects as pr (pr.id)}
                <option value={pr.id}>{pr.name}</option>
              {/each}
            </select>
          </label>
          <label class="dp__field">
            <span class="dp__lbl">{t('poll.kind_label', locale)}</span>
            <select class="dp__ctrl" bind:value={draftKind}>
              <option value="rehearsal">{t('create.type_rehearsal', locale)}</option>
              <option value="residency">{t('create.type_residency', locale)}</option>
              <option value="press">{t('create.type_press', locale)}</option>
              <option value="other">{t('create.type_other', locale)}</option>
            </select>
          </label>
        </div>

        <label class="dp__field">
          <span class="dp__lbl">{t('poll.title_label', locale)}</span>
          <input
            type="text"
            class="dp__ctrl"
            bind:value={draftTitle}
            maxlength="200"
            required
            placeholder={t('poll.title_placeholder', locale)}
          />
        </label>

        <div class="dp__opts-edit">
          <span class="dp__lbl">{t('poll.options_label', locale)}</span>
          {#each draftOptions as row, i (i)}
            <div class="dp__opt-edit-row">
              <input type="date" class="dp__ctrl" bind:value={row.day} required />
              <label class="dp__inline-check">
                <input type="checkbox" bind:checked={row.allDay} />
                <span>{t('poll.all_day', locale)}</span>
              </label>
              {#if !row.allDay}
                <input type="time" class="dp__ctrl dp__time" bind:value={row.start} />
                <input type="time" class="dp__ctrl dp__time" bind:value={row.end} />
              {/if}
              <input
                type="text"
                class="dp__ctrl dp__opt-lbl-in"
                bind:value={row.label}
                maxlength="120"
                placeholder={t('poll.option_note_placeholder', locale)}
              />
              {#if draftOptions.length > 2}
                <button
                  type="button"
                  class="dp__rm"
                  aria-label={t('poll.remove_option', locale)}
                  onclick={() => removeOptionRow(i)}>×</button
                >
              {/if}
            </div>
          {/each}
          {#if draftOptions.length < 20}
            <Button type="button" variant="quiet" size="xs" onclick={addOptionRow}>
              {t('poll.add_option', locale)}
            </Button>
          {/if}
        </div>

        <label class="dp__toggle">
          <input type="checkbox" bind:checked={draftWithPublic} />
          <span>{t('poll.with_public_link', locale)}</span>
        </label>

        <div class="dp__foot">
          <Button type="button" variant="quiet" onclick={() => (mode = 'list')}>{t('create.cancel', locale)}</Button>
          <Button type="submit" variant="primary" disabled={creating || !draftTitle.trim()}>
            {creating ? t('poll.saving', locale) : t('poll.create_submit', locale)}
          </Button>
        </div>
      </form>
    {:else if $pollsQuery.isPending}
      <p class="dp__empty">{t('poll.loading', locale)}</p>
    {:else if polls.length === 0}
      <div class="dp__empty-box">
        <p class="dp__empty">{t('poll.empty', locale)}</p>
        {#if canPlan && projects.length > 0}
          <Button variant="primary" size="xs" onclick={startCreate}>{t('poll.new_btn', locale)}</Button>
        {/if}
      </div>
    {:else}
      <div class="dp__list">
        {#each polls as poll (poll.id)}
          {@const tallies = tallyPollOptions(poll.options, poll.votes)}
          {@const voters = groupPollVoters(poll.votes)}
          {@const hasDraft = Boolean(voteDrafts[poll.id] && Object.keys(voteDrafts[poll.id]).length > 0)}
          {@const freshUrl = freshLinks[poll.id]}
          <article class="dp__card" class:dp__card--closed={poll.status !== 'open'}>
            <header class="dp__card-head">
              <div>
                {#if poll.project?.name}
                  <span class="dp__eyebrow">{poll.project.name} · {kindLabel(poll.kind)}</span>
                {/if}
                <h3 class="dp__card-title">{poll.title}</h3>
              </div>
              <span class="dp__status">{t(`poll.status_${poll.status}`, locale)}</span>
            </header>

            {#if freshUrl}
              <div class="dp__link-box">
                <code class="dp__link-url">{freshUrl}</code>
                <Button
                  size="xs"
                  variant="secondary"
                  onclick={() => void copyText(freshUrl).then(() => addToast({ tone: 'success', message: t('poll.link_copied', locale) }))}
                >
                  {t('poll.copy_link', locale)}
                </Button>
              </div>
            {/if}

            <ul class="dp__opts">
              {#each poll.options as opt (opt.id)}
                {@const tally = tallies.get(opt.id)}
                {@const clash = pollOptionHasConflict(opt, busyDays, tz)}
                {@const pick = currentPick(poll, opt.id)}
                {@const chosen = poll.chosen_option_id === opt.id}
                <li class="dp__opt" class:dp__opt--chosen={chosen}>
                  <div class="dp__opt-top">
                    <div class="dp__opt-when">
                      <span>{formatOptWhen(opt)}</span>
                      {#if opt.label}<span class="dp__opt-note">· {opt.label}</span>{/if}
                    </div>
                    <div class="dp__opt-tags">
                      {#if chosen}
                        <span class="dp__badge dp__badge--ok">{t('poll.chosen_badge', locale)}</span>
                      {:else if tally?.worksForAll}
                        <span class="dp__badge dp__badge--ok">{t('poll.works_for_all', locale)}</span>
                      {:else if tally?.partialFit}
                        <span class="dp__badge dp__badge--warn">{t('poll.partial_fit', locale)}</span>
                      {/if}
                      {#if clash && poll.status === 'open'}
                        <span class="dp__badge dp__badge--clash">{t('poll.busy_in_plan', locale)}</span>
                      {/if}
                    </div>
                  </div>

                  <div class="dp__opt-controls">
                    {#if poll.status === 'open'}
                      <div class="dp__votes" role="group" aria-label={formatOptWhen(opt)}>
                        {#each ['yes', 'maybe', 'no'] as const as resp (resp)}
                          <button
                            type="button"
                            class="dp__vbtn"
                            class:dp__vbtn--on={pick === resp}
                            class:dp__vbtn--yes={resp === 'yes'}
                            class:dp__vbtn--maybe={resp === 'maybe'}
                            class:dp__vbtn--no={resp === 'no'}
                            aria-pressed={pick === resp}
                            onclick={() => togglePick(poll.id, opt.id, resp)}
                          >
                            {t(`poll.resp_${resp}`, locale)}
                          </button>
                        {/each}
                      </div>
                    {/if}

                    {#if tally && tally.totalVoters > 0}
                      <span class="dp__tally">
                        {t('poll.tally_line', locale, { yes: tally.yes, maybe: tally.maybe, no: tally.no })}
                      </span>
                    {/if}

                    {#if canPlan && poll.status === 'open'}
                      <Button
                        size="xs"
                        variant={tally?.recommended ? 'primary' : 'secondary'}
                        disabled={busyId === poll.id}
                        onclick={() => confirmOption(poll, opt.id)}
                      >
                        {t('poll.confirm_date', locale)}
                      </Button>
                    {/if}
                  </div>
                </li>
              {/each}
            </ul>

            {#if voters.length > 0}
              <p class="dp__voters">
                {t('poll.voters_inline', locale, { names: voters.map((v) => v.name).join(', ') })}
              </p>
            {/if}

            {#if poll.status === 'open'}
              <div class="dp__card-actions">
                {#if hasDraft}
                  <Button size="xs" variant="primary" disabled={busyId === poll.id} onclick={() => saveMyVotes(poll)}>
                    {t('poll.save_votes', locale)}
                  </Button>
                {/if}
                {#if canPlan}
                  <Button size="xs" variant="quiet" disabled={busyId === poll.id} onclick={() => issueLink(poll.id)}>
                    {poll.has_public_link ? t('poll.rotate_link', locale) : t('poll.create_link', locale)}
                  </Button>
                  {#if poll.has_public_link}
                    <Button size="xs" variant="quiet" disabled={busyId === poll.id} onclick={() => revokeLink(poll.id)}>
                      {t('poll.revoke_link', locale)}
                    </Button>
                  {/if}
                  <Button size="xs" variant="quiet" disabled={busyId === poll.id} onclick={() => cancelPoll(poll.id)}>
                    {t('poll.cancel_poll', locale)}
                  </Button>
                {/if}
              </div>
            {/if}
          </article>
        {/each}
      </div>
    {/if}
  </div>
</Dialog>

<style>
  @layer components {
    .dp {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
    }
    .dp__bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: var(--space-s);
      flex-wrap: wrap;
    }
    .dp__toggle,
    .dp__inline-check {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      font-size: var(--text-s);
      color: var(--text-muted);
      cursor: pointer;
    }
    .dp__form {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
    }
    .dp__row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-s);
    }
    .dp__field {
      display: flex;
      flex-direction: column;
      gap: var(--space-3xs);
    }
    .dp__lbl {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-lg);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .dp__ctrl {
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color);
      border-radius: var(--radius-m);
      background: var(--bg-surface);
      color: var(--text-color);
      font-size: var(--text-s);
    }
    .dp__opts-edit {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .dp__opt-edit-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs);
    }
    .dp__time {
      inline-size: 6.5rem;
    }
    .dp__opt-lbl-in {
      flex: 1;
      min-inline-size: 8rem;
    }
    .dp__rm {
      border: 0;
      background: none;
      color: var(--text-faint);
      font-size: var(--text-m);
      cursor: pointer;
      min-inline-size: var(--touch-target);
      min-block-size: var(--touch-target);
    }
    .dp__foot {
      display: flex;
      justify-content: flex-end;
      gap: var(--space-xs);
    }
    .dp__empty-box {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-s);
      padding-block: var(--space-m);
    }
    .dp__empty {
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .dp__list {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
    }
    .dp__card {
      padding: var(--space-m);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
      background: var(--bg-ultra-light);
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }
    .dp__card--closed {
      opacity: 0.85;
    }
    .dp__card-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--space-s);
    }
    .dp__eyebrow {
      display: block;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-lg);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .dp__card-title {
      margin: var(--space-3xs) 0 0;
      font-size: var(--text-m);
      font-weight: 500;
      color: var(--text-color);
    }
    .dp__status {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .dp__link-box {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs);
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color);
      border-radius: var(--radius-m);
      background: var(--bg-surface);
    }
    .dp__link-url {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .dp__opts {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .dp__opt {
      padding: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg-surface);
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .dp__opt--chosen {
      border-color: var(--text-color);
    }
    .dp__opt-top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: var(--space-xs);
      flex-wrap: wrap;
    }
    .dp__opt-when {
      font-size: var(--text-s);
      color: var(--text-color);
      display: flex;
      gap: var(--space-2xs);
      flex-wrap: wrap;
    }
    .dp__opt-note {
      color: var(--text-muted);
    }
    .dp__opt-tags {
      display: flex;
      gap: var(--space-2xs);
      flex-wrap: wrap;
    }
    .dp__badge {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      padding: var(--space-3xs) var(--space-xs);
      border-radius: var(--radius-full);
      border: var(--line-hairline) solid var(--border-color-light);
      color: var(--text-muted);
    }
    .dp__badge--ok {
      color: var(--text-color);
      border-color: var(--text-color);
    }
    .dp__badge--warn {
      color: var(--signal-urgent);
      border-color: var(--signal-urgent);
    }
    .dp__badge--clash {
      color: var(--signal-error);
      border-color: var(--signal-error);
    }
    .dp__opt-controls {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      flex-wrap: wrap;
    }
    .dp__votes {
      display: flex;
      gap: var(--space-2xs);
    }
    .dp__vbtn {
      padding: var(--space-3xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color);
      border-radius: var(--radius-m);
      background: var(--bg-surface);
      color: var(--text-muted);
      font-size: var(--text-xs);
      cursor: pointer;
    }
    .dp__vbtn--on.dp__vbtn--yes {
      background: var(--text-color);
      border-color: var(--text-color);
      color: var(--bg-surface);
    }
    .dp__vbtn--on.dp__vbtn--maybe {
      background: var(--signal-urgent);
      border-color: var(--signal-urgent);
      color: var(--bg-surface);
    }
    .dp__vbtn--on.dp__vbtn--no {
      background: var(--signal-error);
      border-color: var(--signal-error);
      color: var(--bg-surface);
    }
    .dp__tally {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      color: var(--text-faint);
    }
    .dp__voters {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .dp__card-actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
      padding-block-start: var(--space-2xs);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
  }
</style>
