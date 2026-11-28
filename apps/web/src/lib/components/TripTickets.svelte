<script lang="ts">
  /**
   * THE TICKETS OF A LEG (G4, ADR-291), under its line: «Tu billete» first and
   * marked, «Billete del grupo», then «Billete · Pau»; and «+ Billete», the
   * PDF or the photo, at one touch.
   *
   * Opening one with a network goes to the file (the phone's own viewer) and
   * keeps it in the pocket for a day without a signal (ADR-292). Without a
   * network, the service worker answers the same address from the pocket;
   * where there is no worker, the page draws the photo itself or hands the
   * PDF over as a download. A file kept shows a small mark, «guardado para
   * sin red».
   *
   * Whoever goes adds their own; whoever edits the trip (`production`) picks
   * whose it is among who goes, or the whole group's. Removing (in the trip's
   * pase, `removable`): production any, the others theirs.
   *
   * Inline, it takes the host's ink: `--tk-ink` and `--tk-faint` (a dark
   * piece passes its own).
   */
  import { useQueryClient } from '@tanstack/svelte-query';
  import { ApiError, fetchJSON, mutateJSON } from '$lib/api';
  import { invalidateDateFeeds } from '$lib/date';
  import { t, type Locale } from '$lib/i18n';
  import { addToast } from './Toast.svelte';
  import { PRIVATE_FILE_ACCEPT, uploadPrivateFile } from '$lib/upload';
  import { dropPocket, loadPocket, pocketDataUrl, pocketSaved, savePocket, workerServes } from '$lib/pocket.svelte';
  import { firstName, ticketKind, ticketsShown, type ShownTicket } from '$lib/tickets';
  import type { TravelTicket } from '$lib/travel-stage';
  import { session } from '$lib/session.svelte';

  interface Props {
    /** The leg; without it (a shared read), nothing can be added. */
    stageId?: string | null;
    tickets?: readonly TravelTicket[] | null;
    /** The viewer's person (`/api/me`). */
    me: string | null;
    /** Person id → full name. */
    names: ReadonlyMap<string, string>;
    /** The trip's space (where the file goes). */
    workspaceId?: string | null;
    /** The trip's day (YYYY-MM-DD): how long the pocket keeps it. */
    day: string;
    /** May add: whoever goes on the trip, or production. */
    canAdd?: boolean;
    /** Edits the trip: picks whose a ticket is, removes any. `null`: not
        known here (Hoy knows a space's owner, not a project's editor); the
        server is asked when a file is picked (`travel_ticket_role`). */
    production?: boolean | null;
    /** Who goes (person ids): what production picks from. */
    going?: readonly string[];
    /** Offer «Quitar» (the trip's pase). */
    removable?: boolean;
    locale: Locale;
  }

  let {
    stageId = null,
    tickets = [],
    me,
    names,
    workspaceId = null,
    day,
    canAdd = false,
    production = false,
    going = [],
    removable = false,
    locale,
  }: Props = $props();

  const queryClient = useQueryClient();
  let shown = $derived(ticketsShown(tickets, me, names, locale));
  let hasMine = $derived(shown.some((s) => s.mine));
  /* Yours is sent as yours (`person_id: me`), never as «nobody» (review B2):
     without your person there is no «yours» to add. */
  let addable = $derived(Boolean(canAdd && stageId && workspaceId && (production !== false || (me && !hasMine))));

  $effect(() => {
    if (shown.length > 0) void loadPocket();
  });

  const label = (s: ShownTicket) =>
    s.mine ? t('tickets.mine', locale) : s.group ? t('tickets.group', locale) : s.name ? t('tickets.of', locale, { name: firstName(s.name) ?? s.name }) : t('tickets.someone', locale);
  const mayRemove = (s: ShownTicket) => removable && (production === true || s.mine || (s.created_by !== null && s.created_by === session.user?.sub));

  // ── Opening ────────────────────────────────────────────────────────────
  let viewer = $state<string | null>(null);
  let dialog = $state<HTMLDialogElement | null>(null);
  $effect(() => {
    if (viewer && dialog && !dialog.open) dialog.showModal();
  });

  async function open(e: MouseEvent, s: ShownTicket) {
    if (navigator.onLine || workerServes()) {
      // The phone's viewer opens it; keep it for later, behind.
      void savePocket(s.file_url, day);
      return;
    }
    e.preventDefault();
    const data = await pocketDataUrl(s.file_url);
    if (!data) {
      addToast({ tone: 'info', message: t('tickets.offline_missing', locale) });
      return;
    }
    if (ticketKind(s.file_url) === 'image') {
      viewer = data;
      return;
    }
    const a = document.createElement('a');
    a.href = data;
    a.download = `${label(s)}.pdf`;
    a.click();
  }

  // ── Adding ─────────────────────────────────────────────────────────────
  let input = $state<HTMLInputElement | null>(null);
  let pending = $state<File | null>(null);
  let busy = $state(false);
  /** Whom production can pick: who goes, by name, the viewer first (also when not marked as going). */
  let whom = $derived(
    [...going, ...(me ? [me] : [])]
      .filter((id, i, all) => all.indexOf(id) === i)
      .map((id) => ({ id, name: id === me ? t('tickets.for_me', locale) : (firstName(names.get(id) ?? null) ?? '?') }))
      .sort((a, b) => Number(b.id === me) - Number(a.id === me) || a.name.localeCompare(b.name, locale)),
  );

  function refresh() {
    invalidateDateFeeds(queryClient);
    void queryClient.invalidateQueries({ queryKey: ['pulse-dates'] });
    void queryClient.invalidateQueries({ queryKey: ['travel-stages'] });
  }

  async function picked(e: Event) {
    const el = e.currentTarget as HTMLInputElement;
    const file = el.files?.[0] ?? null;
    el.value = '';
    if (!file || !stageId) return;
    // Production picks whose it is; a traveller's is theirs, said so.
    let producing = production;
    if (producing === null) {
      try {
        producing = (await fetchJSON<{ role: string | null }>(`/api/travel-stages/${stageId}/tickets`)).role === 'production';
      } catch {
        producing = false;
      }
    }
    if (producing) pending = file;
    else if (me) void upload(file, me);
    else addToast({ tone: 'danger', message: t('tickets.failed', locale) });
  }

  async function upload(file: File, person: string | null) {
    if (!stageId || !workspaceId) return;
    pending = null;
    busy = true;
    try {
      const url = await uploadPrivateFile(workspaceId, 'ticket', file, { stage: stageId });
      await mutateJSON('POST', `/api/travel-stages/${stageId}/tickets`, { url, person_id: person });
      // Yours or the group's: in the pocket already, for the platform.
      if (person === null || person === me) void savePocket(url, day);
      refresh();
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      addToast({
        tone: 'danger',
        message: t(status === 413 ? 'tickets.too_large' : status === 415 ? 'tickets.unsupported' : 'tickets.failed', locale),
      });
    } finally {
      busy = false;
    }
  }

  async function remove(s: ShownTicket) {
    busy = true;
    try {
      await mutateJSON('DELETE', `/api/travel-tickets/${s.id}`);
      // Out of this phone's pocket at once; the others' at their next open (`pocketDrops`).
      void dropPocket(s.file_url);
      refresh();
    } catch {
      addToast({ tone: 'danger', message: t('tickets.failed', locale) });
    } finally {
      busy = false;
    }
  }
</script>

{#if shown.length > 0 || addable}
  <span class="tk" data-testid="trip-tickets">
    {#each shown as s (s.id)}
      {@const saved = pocketSaved.has(s.file_url)}
      <span class="tk__item">
        <a
          class="tk__chip hit"
          class:tk__chip--mine={s.mine}
          href={s.file_url}
          target="_blank"
          rel="noopener"
          data-testid={s.mine ? 'ticket-mine' : 'ticket'}
          onclick={(e) => void open(e, s)}
          ><svg class="tk__icon" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
            ><path d="M2 5.5V4h12v1.5a2.5 2.5 0 0 0 0 5V12H2v-1.5a2.5 2.5 0 0 0 0-5Z" /><path d="M10 4v8" stroke-dasharray="1.5 1.5" /></svg
          >{label(s)}{#if saved}<span class="tk__saved" title={t('tickets.saved', locale)} data-testid="ticket-saved"
              ><svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"
                ><path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13.5h10" /></svg
              ><span class="visually-hidden">{t('tickets.saved', locale)}</span></span
            >{/if}</a
        >{#if mayRemove(s)}<button
            type="button"
            class="tk__x hit"
            aria-label={t('tickets.remove_aria', locale, { what: label(s) })}
            disabled={busy}
            onclick={() => void remove(s)}>×</button
          >{/if}
      </span>
    {/each}
    {#if addable}
      <button
        type="button"
        class="tk__add hit"
        aria-label={t('tickets.add_aria', locale)}
        disabled={busy}
        data-testid="ticket-add"
        onclick={() => input?.click()}>{busy ? t('tickets.uploading', locale) : t('tickets.add', locale)}</button
      >
      <input bind:this={input} class="visually-hidden" type="file" accept={PRIVATE_FILE_ACCEPT} tabindex="-1" onchange={picked} />
    {/if}
  </span>
  {#if pending}
    <span class="tk__whom" role="group" aria-label={t('tickets.for_whom', locale)} data-testid="ticket-whom">
      <span class="tk__whom-q">{t('tickets.for_whom', locale)}</span>
      {#each whom as w (w.id)}<button type="button" class="tk__pick hit" onclick={() => pending && void upload(pending, w.id)}>{w.name}</button>{/each}
      <button type="button" class="tk__pick hit" onclick={() => pending && void upload(pending, null)}>{t('tickets.for_group', locale)}</button>
      <button type="button" class="tk__pick tk__pick--quiet hit" onclick={() => (pending = null)}>{t('tickets.cancel', locale)}</button>
    </span>
  {/if}
{/if}

{#if viewer}
  <dialog class="tk__viewer" bind:this={dialog} onclose={() => (viewer = null)} data-testid="ticket-viewer">
    <img src={viewer} alt={t('tickets.mine', locale)} />
    <form method="dialog"><button class="tk__close">{t('tickets.close', locale)}</button></form>
  </dialog>
{/if}

<style>
  @layer components {
    .tk,
    .tk__whom {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2xs) var(--space-xs);
      margin-block-start: var(--space-2xs);
    }
    .tk__item {
      display: inline-flex;
      align-items: center;
    }
    .tk__chip,
    .tk__add,
    .tk__pick {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      padding-block: var(--space-2xs);
      padding-inline: var(--space-xs);
      border: var(--line) solid color-mix(in oklch, var(--tk-ink, var(--text-color)) 28%, transparent);
      border-radius: var(--radius-circle);
      background: none;
      color: var(--tk-faint, var(--text-muted));
      font: inherit;
      font-size: var(--text-xs);
      text-decoration: none;
      white-space: nowrap;
      cursor: pointer;
    }
    /* Yours stands out: its ink, its weight, a wash. Never amber (that is
       for what is missing and in a hurry). */
    .tk__chip--mine {
      border-color: var(--tk-ink, var(--text-color));
      background: color-mix(in oklch, var(--tk-ink, var(--text-color)) 12%, transparent);
      color: var(--tk-ink, var(--text-color));
      font-weight: 600;
    }
    .tk__add {
      border-style: dashed;
    }
    .tk__icon {
      flex: none;
    }
    .tk__saved {
      display: inline-flex;
    }
    .tk__x {
      padding-inline: var(--space-2xs);
      border: 0;
      background: none;
      color: var(--tk-faint, var(--text-muted));
      font: inherit;
      cursor: pointer;
    }
    .tk__whom-q {
      font-size: var(--text-xs);
      color: var(--tk-ink, var(--text-color));
    }
    .tk__pick {
      color: var(--tk-ink, var(--text-color));
    }
    .tk__pick--quiet {
      border-color: transparent;
      color: var(--tk-faint, var(--text-muted));
    }
    @media (hover: hover) and (pointer: fine) {
      .tk__chip:hover,
      .tk__add:hover,
      .tk__pick:hover {
        color: var(--tk-ink, var(--text-color));
        border-color: var(--tk-ink, var(--text-color));
      }
    }
    .tk__viewer {
      max-inline-size: calc(100vw - 2 * var(--space-m));
      padding: var(--space-s);
      border: 0;
      border-radius: var(--radius-m);
      background: var(--bg);
      color: var(--text-color);
    }
    .tk__viewer::backdrop {
      background: color-mix(in oklch, var(--text-color) 60%, transparent);
    }
    .tk__viewer img {
      display: block;
      max-inline-size: 100%;
      max-block-size: 80vh;
    }
    .tk__close {
      margin-block-start: var(--space-s);
      min-block-size: var(--touch-target);
    }
  }
</style>
