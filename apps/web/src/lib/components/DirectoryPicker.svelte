<script lang="ts">
  /**
   * DIRECTORIO GLOBAL DE SALAS (fase 1): find a venue in the public directory
   * and ADOPT it into the space. Adopting copies the entry into a `venue` of
   * the space (with `directory_id`), which from then on is the space's and is
   * edited like any other; adopting twice returns the same venue.
   *
   * Every word typed must be in the entry's name or town. Each row says
   * where it is and what it is; an entry its source stopped listing says
   * «not listed since». The credit line names the sources and leads to the
   * licences page: the licences ask for attribution where the data appears.
   */
  import { formatDay } from '$lib/datetime';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { t, type Locale } from '$lib/i18n';
  import Input from '$lib/components/Input.svelte';
  import Button from '$lib/components/Button.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import type { DirectoryEntry, VenueKind } from '$lib/venue-directory';

  interface Props {
    /** The space the venue is adopted into. */
    workspaceId: string;
    locale: Locale;
    /** After adopting: the space's venue (with the venue endpoints' columns). */
    onadopt: (venue: { id: string; name: string; city: string | null; country: string | null }) => void;
  }

  let { workspaceId, locale, onadopt }: Props = $props();

  /** One literal key per kind, so the dictionaries guard can see them. */
  const KIND_KEY: Record<VenueKind, string> = {
    theatre: 'directory.kind_theatre',
    opera: 'directory.kind_opera',
    concert_hall: 'directory.kind_concert_hall',
    auditorium: 'directory.kind_auditorium',
    arena: 'directory.kind_arena',
    creation_centre: 'directory.kind_creation_centre',
    multipurpose: 'directory.kind_multipurpose',
    cultural_centre: 'directory.kind_cultural_centre',
    other_stage: 'directory.kind_other_stage',
  };

  let q = $state('');
  let items = $state<DirectoryEntry[]>([]);
  let asked = $state('');
  let adopting = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;

  // ── Phase 2: community proposals (corrections + new venues + validation) ──
  type ProposalItem = {
    id: string;
    kind: 'correction' | 'addition';
    directory_id: string | null;
    proposer_workspace_id: string;
    payload: Record<string, unknown>;
    source_note: string;
    status: string;
    votes?: Array<{ workspace_id: string; vote: 'confirm' | 'reject' }>;
    entry?: { id: string; name: string; city: string | null; country: string } | null;
  };
  let proposalMode = $state<'closed' | 'correction' | 'addition'>('closed');
  let targetEntry = $state<DirectoryEntry | null>(null);
  let propName = $state('');
  let propCity = $state('');
  let propCountry = $state('ES');
  let propAddress = $state('');
  let propCapacity = $state('');
  let propSource = $state('');
  let submittingProp = $state(false);
  let proposalsOpen = $state(false);
  let proposals = $state<ProposalItem[]>([]);
  let loadingProposals = $state(false);
  let votingId = $state<string | null>(null);

  function openCorrection(entry: DirectoryEntry) {
    targetEntry = entry;
    propName = entry.name;
    propCity = entry.city ?? '';
    propCountry = entry.country;
    propAddress = entry.address ?? '';
    propCapacity = entry.capacity ? String(entry.capacity) : '';
    propSource = '';
    proposalMode = 'correction';
  }

  function openAddition() {
    targetEntry = null;
    propName = q.trim();
    propCity = '';
    propCountry = 'ES';
    propAddress = '';
    propCapacity = '';
    propSource = '';
    proposalMode = 'addition';
  }

  async function loadProposals() {
    loadingProposals = true;
    try {
      const res = await fetchJSON<{ items: ProposalItem[] }>('/api/venue-directory/proposals?status=pending');
      proposals = res.items;
    } catch {
      proposals = [];
    } finally {
      loadingProposals = false;
    }
  }

  async function submitProposal(e: SubmitEvent) {
    e.preventDefault();
    if (submittingProp || propSource.trim().length < 2) return;
    const payload: Record<string, unknown> = {};
    if (proposalMode === 'addition') {
      if (!propName.trim()) return;
      payload.name = propName.trim();
      payload.country = propCountry.trim().toUpperCase() || 'ES';
      if (propCity.trim()) payload.city = propCity.trim();
      if (propAddress.trim()) payload.address = propAddress.trim();
      const cap = Number(propCapacity);
      if (propCapacity.trim() && Number.isInteger(cap) && cap > 0) payload.capacity = cap;
    } else if (targetEntry) {
      if (propName.trim() && propName.trim() !== targetEntry.name) payload.name = propName.trim();
      if (propCity.trim() !== (targetEntry.city ?? '')) payload.city = propCity.trim() || null;
      if (propAddress.trim() !== (targetEntry.address ?? '')) payload.address = propAddress.trim() || null;
      const cap = propCapacity.trim() ? Number(propCapacity) : null;
      if (cap !== targetEntry.capacity && (cap === null || (Number.isInteger(cap) && cap > 0))) {
        payload.capacity = cap;
      }
      if (Object.keys(payload).length === 0) {
        addToast({ tone: 'info', message: t('directory.prop_no_changes', locale) });
        return;
      }
    }

    submittingProp = true;
    try {
      await mutateJSON('POST', '/api/venue-directory/proposals', {
        workspace_id: workspaceId,
        kind: proposalMode,
        directory_id: targetEntry?.id ?? null,
        source_note: propSource.trim(),
        payload,
      });
      addToast({ tone: 'success', message: t('directory.prop_sent', locale) });
      proposalMode = 'closed';
      if (proposalsOpen) void loadProposals();
    } catch (err) {
      addToast({
        tone: 'danger',
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    } finally {
      submittingProp = false;
    }
  }

  async function voteProposal(id: string, vote: 'confirm' | 'reject') {
    votingId = id;
    try {
      const res = await mutateJSON<{ result?: { status: string } }>(
        'POST',
        `/api/venue-directory/proposals/${id}/vote`,
        { workspace_id: workspaceId, vote },
      );
      addToast({
        tone: 'success',
        message:
          res?.result?.status === 'applied'
            ? t('directory.prop_applied', locale)
            : t('directory.prop_voted', locale),
      });
      await loadProposals();
    } catch (err) {
      addToast({
        tone: 'danger',
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    } finally {
      votingId = null;
    }
  }

  let regions = $derived(new Intl.DisplayNames([locale], { type: 'region' }));
  const countryName = (cc: string) => {
    try {
      return regions.of(cc) ?? cc;
    } catch {
      return cc;
    }
  };

  function search() {
    clearTimeout(timer);
    const text = q.trim();
    if (text.length < 2) {
      items = [];
      asked = '';
      return;
    }
    timer = setTimeout(async () => {
      try {
        const res = await fetchJSON<{ items: DirectoryEntry[] }>(
          `/api/venue-directory?${new URLSearchParams({ q: text })}`,
        );
        if (q.trim() !== text) return;
        items = res.items;
        asked = text;
      } catch {
        items = [];
        asked = text;
      }
    }, 200);
  }

  async function adopt(entry: DirectoryEntry) {
    adopting = entry.id;
    try {
      const body = await mutateJSON<{
        venue?: { id: string; name: string; city: string | null; country: string | null };
      }>('POST', '/api/venue-directory/adopt', { workspace_id: workspaceId, directory_id: entry.id });
      if (!body?.venue) throw new Error(t('perf.unexpected', locale));
      addToast({ tone: 'success', message: t('directory.adopted', locale, { name: body.venue.name }) });
      onadopt(body.venue);
    } catch (err) {
      addToast({
        tone: 'danger',
        title: t('directory.adopt_failed', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    } finally {
      adopting = null;
    }
  }

  /** A day in the reader's language (the source's day, so UTC). */
  const dateOf = (iso: string) => formatDay(iso, { locale });

  function whereOf(e: DirectoryEntry): string {
    return [e.city, countryName(e.country), t(KIND_KEY[e.kind], locale), e.capacity ? t('directory.capacity', locale, { n: e.capacity }) : '']
      .filter(Boolean)
      .join(' · ');
  }
</script>

<section class="dir" aria-label={t('directory.search_label', locale)}>
  <Input
    label={t('directory.search_label', locale)}
    placeholder={t('directory.search_placeholder', locale)}
    autocomplete="off"
    bind:value={q}
    oninput={search}
  />
  {#if items.length}
    <ul class="dir__list">
      {#each items as e (e.id)}
        <li class="dir__row">
          <span class="dir__what">
            <span class="dir__name">{e.name}</span>
            <span class="dir__where">
              {whereOf(e)}{#if e.status === 'missing'}
                · <em>{t('directory.missing', locale, { date: dateOf(e.last_seen_at) })}</em>{/if}
            </span>
          </span>
          <div class="dir__row-acts">
            <Button variant="quiet" size="xs" onclick={() => openCorrection(e)}>
              {t('directory.prop_correct_btn', locale)}
            </Button>
            <Button variant="secondary" size="s" loading={adopting === e.id} disabled={adopting !== null} onclick={() => adopt(e)}>
              {t('directory.adopt', locale)}
            </Button>
          </div>
        </li>
      {/each}
    </ul>
  {:else if asked}
    <div class="dir__empty-row">
      <p class="dir__empty">{t('directory.empty', locale, { q: asked })}</p>
      <Button variant="quiet" size="xs" onclick={openAddition}>{t('directory.prop_new_btn', locale)}</Button>
    </div>
  {/if}

  {#if proposalMode !== 'closed'}
    <form class="dir__prop" onsubmit={submitProposal}>
      <p class="dir__prop-head">
        {proposalMode === 'correction'
          ? t('directory.prop_correct_title', locale, { name: targetEntry?.name ?? '' })
          : t('directory.prop_new_title', locale)}
      </p>
      <div class="dir__prop-grid">
        <input class="dir__prop-in" type="text" bind:value={propName} placeholder={t('directory.prop_name', locale)} required />
        <input class="dir__prop-in" type="text" bind:value={propCity} placeholder={t('directory.prop_city', locale)} />
        {#if proposalMode === 'addition'}
          <input class="dir__prop-in" type="text" maxlength="2" bind:value={propCountry} placeholder="ES" required />
        {/if}
        <input class="dir__prop-in" type="text" bind:value={propAddress} placeholder={t('directory.prop_address', locale)} />
        <input class="dir__prop-in" type="number" min="1" bind:value={propCapacity} placeholder={t('directory.prop_capacity', locale)} />
      </div>
      <input
        class="dir__prop-in"
        type="text"
        bind:value={propSource}
        required
        minlength="2"
        maxlength="500"
        placeholder={t('directory.prop_source_placeholder', locale)}
      />
      <div class="dir__prop-acts">
        <Button type="button" variant="quiet" size="xs" onclick={() => (proposalMode = 'closed')}>
          {t('create.cancel', locale)}
        </Button>
        <Button type="submit" variant="primary" size="xs" disabled={submittingProp || propSource.trim().length < 2}>
          {t('directory.prop_submit', locale)}
        </Button>
      </div>
    </form>
  {/if}

  <details
    class="dir__community"
    ontoggle={(e) => {
      proposalsOpen = (e.currentTarget as HTMLDetailsElement).open;
      if (proposalsOpen) void loadProposals();
    }}
  >
    <summary class="dir__community-sum">{t('directory.prop_community_toggle', locale)}</summary>
    {#if loadingProposals}
      <p class="dir__empty">{t('poll.loading', locale)}</p>
    {:else if proposals.length === 0}
      <p class="dir__empty">{t('directory.prop_none', locale)}</p>
    {:else}
      <ul class="dir__prop-list">
        {#each proposals as p (p.id)}
          {@const confirms = (p.votes ?? []).filter((v) => v.vote === 'confirm').length}
          {@const canVote = p.proposer_workspace_id !== workspaceId && !(p.votes ?? []).some((v) => v.workspace_id === workspaceId)}
          <li class="dir__prop-item">
            <div class="dir__what">
              <span class="dir__name">
                {p.kind === 'correction' ? (p.entry?.name ?? String(p.payload.name ?? '')) : String(p.payload.name ?? '')}
              </span>
              <span class="dir__where">
                {t(p.kind === 'correction' ? 'directory.prop_kind_correction' : 'directory.prop_kind_addition', locale)}
                · {p.source_note} · {t('directory.prop_votes', locale, { n: confirms })}
              </span>
            </div>
            {#if canVote}
              <div class="dir__row-acts">
                <Button variant="secondary" size="xs" disabled={votingId === p.id} onclick={() => voteProposal(p.id, 'confirm')}>
                  {t('directory.prop_confirm', locale)}
                </Button>
                <Button variant="quiet" size="xs" disabled={votingId === p.id} onclick={() => voteProposal(p.id, 'reject')}>
                  {t('directory.prop_reject', locale)}
                </Button>
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </details>

  <p class="dir__credit">
    {t('directory.credit', locale)}
    <a href="/app/legal" target="_blank" rel="noopener">{t('directory.sources_link', locale)}</a>
  </p>
</section>

<style>
  @layer components {
    .dir {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }
    .dir__list {
      display: flex;
      flex-direction: column;
      margin: 0;
      padding: 0;
      list-style: none;
      max-block-size: 16rem;
      overflow-y: auto;
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
    }
    .dir__row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      padding: var(--space-2xs) var(--space-xs);
    }
    .dir__row + .dir__row {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .dir__what {
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
    }
    .dir__name {
      font-size: var(--text-s);
      color: var(--text-color);
      overflow-wrap: anywhere;
    }
    .dir__where,
    .dir__empty {
      font-size: var(--text-xs);
      color: var(--text-faint);
      overflow-wrap: anywhere;
    }
    .dir__empty {
      margin: 0;
    }
    .dir__credit {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--text-faint);
    }
    .dir__credit a {
      color: inherit;
    }
    .dir__row-acts,
    .dir__empty-row,
    .dir__prop-acts {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      flex-wrap: wrap;
    }
    .dir__prop {
      padding: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .dir__prop-head {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--text-color);
    }
    .dir__prop-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-2xs);
    }
    .dir__prop-in {
      padding: var(--space-2xs) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color);
      border-radius: var(--radius-s);
      background: var(--bg-surface);
      color: var(--text-color);
      font-size: var(--text-xs);
    }
    .dir__community {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .dir__community-sum {
      cursor: pointer;
    }
    .dir__prop-list {
      list-style: none;
      margin: var(--space-2xs) 0 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }
    .dir__prop-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs);
      padding: var(--space-2xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-s);
    }
  }
</style>
