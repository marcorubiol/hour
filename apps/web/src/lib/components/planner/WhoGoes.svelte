<!--
  «Quién va» (ADR-103) — who a performance or a date involves, and each
  person's word on it.

  Two kinds of people, and the drawing is the fact:
    · the roster of a performance — no button, because leaving it is a
      roster edit, not an answer (Marco, 12-10);
    · whoever gave their word — «voy», with the way back; «no voy» stays
      listed, struck, so the answer can be undone.
  Nobody is listed on a guess (ADR-147): the project's cast is not who goes,
  so a date nobody answered lists nobody, and «+ Voy» is how somebody joins.

  The RPC is the gate (your own word: being able to read the row; anybody
  else's: `edit:performance`), so a refused write says so here.

  Two save models, one per place (ADR-139 p7): on a record page each word is
  written at once (in place); inside a dialog (`deferred`) the words are
  only drawn, and the dialog's «Guardar» writes them with `commit()`, so
  «Cancelar» takes them back like any other field. `changed` tells the
  dialog there is something unsaved.
-->
<script lang="ts">
  import BlockHead from '$lib/components/BlockHead.svelte';
  import Menu from '$lib/components/Menu.svelte';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { ApiError } from '$lib/api';
  import { setCommitment, type CommitmentTarget } from '$lib/commitments';
  import { t, type Locale } from '$lib/i18n';
  import PersonPicker from '$lib/components/PersonPicker.svelte';
  import { teamQueryOptions } from '$lib/nav-queries';
  import { attendance, type Commitment, type CommitmentState } from '$lib/people';
  import { reveal } from '$lib/reveal';

  interface Props {
    target: CommitmentTarget;
    id: string;
    workspaceId: string;
    commitments: readonly Commitment[] | null | undefined;
    /** A performance's explicit roster. A date has none. */
    roster?: readonly string[] | null;
    /** False where the page already draws the roster (the performance's
        team section): it is still read, to leave those people out. */
    showRoster?: boolean;
    /** Inside a dialog: hold the words until the dialog saves (`commit`). */
    deferred?: boolean;
    /** False for whoever cannot write the plan here (`edit:performance`; a
        guest of a bolo): the list is read, nobody is added and no word is
        changed, so no button answers «refused». */
    editable?: boolean;
    /** Bindable: words drawn but not written yet (deferred only). */
    changed?: boolean;
    /** The pass's quiet row: the names in one line and a button; the list
        and the picker open only when the button is pressed. */
    compact?: boolean;
    /** Optional role per person (shown softly inside compact chips). */
    roles?: ReadonlyMap<string, string> | null;
    /** Optional fallback names for roster people not yet in the team feed. */
    fallbackNames?: ReadonlyMap<string, string> | null;
    /** Optional custom label for the compact add button (defaults to «+ Voy»). */
    addLabel?: string | null;
    /** Optional custom placeholder for the compact PersonPicker input. */
    pickerPlaceholder?: string | null;
    /** When > 0, collapse chips past this count into stacked avatars + «y N más». */
    collapseOver?: number;
    /** Hide the compact add button inside the chip row when the parent renders it in its own header. */
    hideInlineAdd?: boolean;
    /** Bindable toggle so a parent header button can open/close the compact picker. */
    pickerOpen?: boolean;
    locale: Locale;
  }

  let {
    target,
    id,
    workspaceId,
    commitments,
    roster = null,
    showRoster = true,
    deferred = false,
    editable = true,
    changed = $bindable(false),
    compact = false,
    roles = null,
    fallbackNames = null,
    addLabel = null,
    pickerPlaceholder = null,
    collapseOver = 0,
    hideInlineAdd = false,
    pickerOpen = $bindable(false),
    locale,
  }: Props = $props();

  const queryClient = useQueryClient();
  const teamQuery = createQuery(ownedStore(() => teamQueryOptions(workspaceId ? [workspaceId] : [])));

  /** The words as this sheet last saw them: the feed row is a snapshot the
      dialog holds, so a write updates the copy here instead of waiting for it. */
  let words = $state<Commitment[]>([]);
  /** Deferred: the words drawn but not yet written, by person. */
  let pending = $state(new Map<string, CommitmentState | null>());
  $effect.pre(() => {
    void id;
    words = [...(commitments ?? [])];
    pending = new Map();
  });
  $effect(() => {
    changed = pending.size > 0;
  });

  let names = $derived(
    new Map(($teamQuery.data?.items ?? []).map((m) => [m.person_id, m.full_name])),
  );
  let rosterIds = $derived([...new Set(roster ?? [])]);
  /** No roster (a date): the list is open, and «no voy» is an answer. */
  let open = $derived(rosterIds.length === 0);

  type Row = { personId: string; word: CommitmentState };
  let rows = $derived.by<Row[]>(() => {
    const out: Row[] = [];
    const seen = new Set(rosterIds);
    for (const w of words) {
      if (seen.has(w.person_id)) continue;
      seen.add(w.person_id);
      out.push({ personId: w.person_id, word: w.state });
    }
    return out;
  });

  let addable = $derived(
    ($teamQuery.data?.items ?? []).filter(
      (m) =>
        m.workspace_id === workspaceId &&
        !rosterIds.includes(m.person_id) &&
        !rows.some((r) => r.personId === m.person_id),
    ),
  );

  let busy = $state<string | null>(null);
  let addText = $state('');
  let refused = $state(false);

  function draw(personId: string, state: CommitmentState | null) {
    words =
      state === null
        ? words.filter((w) => w.person_id !== personId)
        : [...words.filter((w) => w.person_id !== personId), { person_id: personId, state }];
  }

  /**
   * Write what a deferred list holds. Throws on a refused write, so the
   * dialog keeps itself open and says so; the words written before it stay.
   */
  export async function commit(): Promise<void> {
    refused = false;
    for (const [personId, state] of pending) {
      try {
        await setCommitment(queryClient, target, id, personId, state);
      } catch (err) {
        if (err instanceof ApiError) refused = true;
        throw err;
      }
      pending.delete(personId);
      pending = new Map(pending);
    }
    void queryClient.invalidateQueries({ queryKey: ['planner-team'] });
  }

  async function answer(personId: string, state: CommitmentState | null) {
    if (deferred) {
      const saved = (commitments ?? []).find((w) => w.person_id === personId)?.state ?? null;
      const next = new Map(pending);
      if (state === saved) next.delete(personId);
      else next.set(personId, state);
      pending = next;
      draw(personId, state);
      return;
    }
    busy = personId;
    refused = false;
    try {
      await setCommitment(queryClient, target, id, personId, state);
      draw(personId, state);
    } catch (err) {
      if (err instanceof ApiError) refused = true;
      else throw err;
    } finally {
      busy = null;
    }
  }

  /** Names picked here: a person created in the picker is on no team feed
      until their «voy» is written (deferred: until the dialog saves). */
  let picked = $state(new Map<string, string>());
  const nameOf = (personId: string) => names.get(personId) ?? fallbackNames?.get(personId) ?? picked.get(personId) ?? '—';

  let expandedChips = $state(false);
  const known = (personId: string) => names.get(personId) ?? fallbackNames?.get(personId) ?? picked.get(personId) ?? null;

  function initialsOf(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '·';
    if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
    return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
  }

  type CompactChip = { personId: string; name: string; role: string | null; kind: 'roster' | 'going' | 'not_going' | 'open' };
  let compactChips = $derived.by<CompactChip[]>(() => {
    const a = attendance({ roster: rosterIds, commitments: words });
    const out: CompactChip[] = [];
    const seen = new Set<string>();
    const rosterSet = new Set(rosterIds);
    const roleOf = (pid: string) => roles?.get(pid) ?? null;
    if (showRoster) {
      for (const pid of rosterIds) {
        const name = known(pid);
        if (!name || seen.has(pid)) continue;
        seen.add(pid);
        out.push({ personId: pid, name, role: roleOf(pid), kind: 'roster' });
      }
    }
    for (const pid of a.going) {
      if (!showRoster && rosterSet.has(pid)) continue;
      const name = known(pid);
      if (!name || seen.has(pid)) continue;
      seen.add(pid);
      out.push({ personId: pid, name, role: roleOf(pid), kind: 'going' });
    }
    for (const pid of a.out.keys()) {
      const name = known(pid);
      if (!name || seen.has(pid)) continue;
      seen.add(pid);
      out.push({ personId: pid, name, role: roleOf(pid), kind: 'not_going' });
    }
    for (const pid of a.open) {
      if (!showRoster && rosterSet.has(pid)) continue;
      const name = known(pid);
      if (!name || seen.has(pid)) continue;
      seen.add(pid);
      out.push({ personId: pid, name, role: roleOf(pid), kind: 'open' });
    }
    return out;
  });
</script>

<!-- Somebody can always be added (ADR-107), so the section is always there. -->
{#if (showRoster && rosterIds.length > 0) || rows.length > 0 || (editable && workspaceId)}
{#if compact}
  {@const collapsed = collapseOver > 0 && !expandedChips && compactChips.length > collapseOver}
  <div class="who who--compact" aria-label={t('commitment.who_goes', locale)}>
    {#if compactChips.length > 0 || (editable && !hideInlineAdd)}
    <div class="ficha-chips" data-testid="who-line">
      {#if collapsed}
        {@const head = compactChips.slice(0, collapseOver)}
        {@const extraCount = compactChips.length - head.length}
        {@const firstNames = head.slice(0, 3).map((c) => c.name.trim().split(/\s+/)[0] ?? c.name).join(', ')}
        <button type="button" class="who__stack-btn hit" onclick={() => (expandedChips = true)}>
          <span class="who__stack" aria-hidden="true">
            {#each head as chip (chip.personId)}
              <span class="ficha-avatar who__stack-av">{initialsOf(chip.name)}</span>
            {/each}
          </span>
          <span class="who__stack-names">{t('ficha.and_more', locale, { names: firstNames, n: extraCount })}</span>
        </button>
      {:else}
        {#each compactChips as chip (chip.personId)}
          {#if editable && chip.kind !== 'roster'}
            <Menu
              label={chip.name}
              triggerClass={`ficha-person${chip.kind === 'not_going' ? ' ficha-person--out' : chip.kind === 'open' ? ' ficha-person--open' : ''}`}
            >
              {#snippet trigger()}
                <span class="ficha-avatar" aria-hidden="true">{initialsOf(chip.name)}</span>
                <span class="ficha-person__name">{chip.name}</span>
                {#if chip.role}<span class="ficha-person__role">· {chip.role}</span>{/if}
                {#if chip.kind === 'open'}<span class="visually-hidden"> ({t('planner.cast_open', locale, { names: '' }).trim()})</span>{/if}
              {/snippet}
              {#snippet children({ close })}
                {#if chip.kind !== 'going'}
                  <li role="none">
                    <button type="button" role="menuitem" class="menu__item" disabled={busy !== null} onclick={() => { close(); void answer(chip.personId, 'going'); }}>
                      {t('commitment.going', locale)}
                    </button>
                  </li>
                {/if}
                {#if chip.kind !== 'not_going' && open}
                  <li role="none">
                    <button type="button" role="menuitem" class="menu__item" disabled={busy !== null} onclick={() => { close(); void answer(chip.personId, 'not_going'); }}>
                      {t('commitment.not_going', locale)}
                    </button>
                  </li>
                {/if}
                <li role="none">
                  <button type="button" role="menuitem" class="menu__item" disabled={busy !== null} onclick={() => { close(); void answer(chip.personId, null); }}>
                    {t('commitment.clear', locale)}
                  </button>
                </li>
              {/snippet}
            </Menu>
          {:else}
            <span
              class="ficha-person"
              class:ficha-person--out={chip.kind === 'not_going'}
              class:ficha-person--open={chip.kind === 'open'}
            >
              <span class="ficha-avatar" aria-hidden="true">{initialsOf(chip.name)}</span>
              <span class="ficha-person__name">{chip.name}</span>
              {#if chip.role}<span class="ficha-person__role">· {chip.role}</span>{/if}
              {#if chip.kind === 'open'}<span class="visually-hidden"> ({t('planner.cast_open', locale, { names: '' }).trim()})</span>{/if}
            </span>
          {/if}
        {/each}
      {/if}
      {#if editable && !hideInlineAdd}
        <button
          type="button"
          class="ficha-add hit"
          aria-expanded={pickerOpen}
          onclick={() => (pickerOpen = !pickerOpen)}
        >{addLabel ?? `+ ${t('commitment.going', locale)}`}</button>
      {/if}
    </div>
    {/if}
    {#if editable && pickerOpen}
      <div class="who__add" {@attach reveal}>
        <PersonPicker
          options={addable}
          {workspaceId}
          label={pickerPlaceholder ?? t('commitment.going', locale)}
          placeholder={pickerPlaceholder ?? `+ ${t('commitment.going', locale)}…`}
          showLabel={false}
          disabled={busy !== null}
          {locale}
          bind:text={addText}
          onpick={async (p) => {
            addText = '';
            picked = new Map(picked).set(p.person_id, p.full_name);
            await answer(p.person_id, 'going');
            if (!deferred && !names.has(p.person_id)) {
              void queryClient.invalidateQueries({ queryKey: ['planner-team'] });
            }
          }}
        />
      </div>
    {/if}
    {#if refused}
      <p class="who__err" role="alert">{t('commitment.refused', locale)}</p>
    {/if}
  </div>
{:else}
<section class="who" aria-label={t('commitment.who_goes', locale)}>
  {#if target === 'performance'}
    <!-- On a performance's page it is one of the record's blocks (ADR-139 § 4);
         in a date's dialog, a small head of its own. -->
    <BlockHead  title={t('commitment.who_goes', locale)} concept="cast" />
  {:else}
    <h3 class="who__h">{t('commitment.who_goes', locale)}</h3>
  {/if}
  <ul class="who__list">
    {#if showRoster}
      {#each rosterIds as personId (personId)}
        <li class="who__row"><span class="who__name">{nameOf(personId)}</span></li>
      {/each}
    {/if}
    {#each rows as row (row.personId)}
      <li class="who__row">
        <span class="who__name" class:who__name--out={row.word === 'not_going'}>{nameOf(row.personId)}</span>
        {#if editable}
        <span class="who__acts">
          {#if row.word !== 'going'}
            <button
              type="button"
              class="who__btn"
              disabled={busy !== null}
              onclick={() => answer(row.personId, 'going')}>{t('commitment.going', locale)}</button
            >
          {/if}
          {#if row.word !== 'not_going' && open}
            <button
              type="button"
              class="who__btn"
              disabled={busy !== null}
              onclick={() => answer(row.personId, 'not_going')}
              >{t('commitment.not_going', locale)}</button
            >
          {/if}
          {#if row.word !== null}
            <button
              type="button"
              class="who__btn"
              disabled={busy !== null}
              onclick={() => answer(row.personId, null)}>{t('commitment.clear', locale)}</button
            >
          {/if}
        </span>
        {/if}
      </li>
    {/each}
  </ul>

  <!-- «+ Voy»: somebody of the team, or a name that is nobody yet, created
       right here (ADR-107) and answered «voy». -->
  {#if editable}
  <div class="who__add">
    <PersonPicker
      options={addable}
      {workspaceId}
      label={t('commitment.going', locale)}
      placeholder={`+ ${t('commitment.going', locale)}…`}
      showLabel={false}
      disabled={busy !== null}
      {locale}
      bind:text={addText}
      onpick={async (p) => {
        addText = '';
        picked = new Map(picked).set(p.person_id, p.full_name);
        await answer(p.person_id, 'going');
        // A new person is on the team from their «voy» on: the feed that
        // names them is refetched (GET /api/team counts going words).
        if (!deferred && !names.has(p.person_id)) {
          void queryClient.invalidateQueries({ queryKey: ['planner-team'] });
        }
      }}
    />
  </div>
  {/if}

  {#if refused}
    <p class="who__err" role="alert">{t('commitment.refused', locale)}</p>
  {/if}
</section>
{/if}
{/if}

<style>
  @layer components {
    .who {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }
    .who--compact {
      gap: var(--space-s);
    }
    .who__h {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      font-weight: 400;
      letter-spacing: var(--mono-letter-spacing-loose);
      text-transform: uppercase;
      color: var(--text-faint);
      margin: 0;
    }
    .who__list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }
    .who__row {
      display: flex;
      align-items: baseline;
      gap: var(--space-xs);
      font-size: var(--text-s);
    }
    .who__name--out {
      text-decoration: line-through;
      color: var(--text-faint);
    }
    .who__name {
      min-inline-size: 0;
    }
    .who__acts {
      margin-inline-start: auto;
      white-space: nowrap;
      display: flex;
      gap: var(--space-xs);
    }
    .who__btn {
      all: unset;
      cursor: pointer;
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing-loose);
      color: var(--text-muted);
    }
    .who__btn:hover {
      color: var(--text-color);
    }
    .who__btn:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
    .who__btn:disabled {
      cursor: default;
      color: var(--text-faint);
    }
    .who__add {
      align-self: start;
      inline-size: min(100%, 18rem);
      font-size: var(--text-xs);
    }
    .who__err {
      font-size: var(--text-xs);
      color: var(--text-faint);
      margin: 0;
    }
    .who__stack-btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      color: var(--text-muted);
      cursor: pointer;
    }
    .who__stack-btn:hover {
      color: var(--heading-color);
    }
    .who__stack {
      display: inline-flex;
      align-items: center;
    }
    .who__stack-av {
      border: var(--line) solid var(--bg-ultra-light);
    }
    .who__stack-av + .who__stack-av {
      margin-inline-start: -0.4rem;
    }
    .who__stack-names {
      font-size: var(--text-xs);
    }
  }
</style>
