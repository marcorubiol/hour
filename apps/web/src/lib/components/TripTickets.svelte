<script lang="ts">
  /**
   * THE TICKETS OF A LEG (G4, ADR-291), under its line: «Tu billete» first and
   * marked, «Billete del grupo», then «Billete · Pau»; and «+ Billete», the
   * PDF or the photo, at one touch. Two of the same person say which is
   * which («Tu billete · PDF», «Tu billete · foto»).
   *
   * Opening one with a network goes to the file (the phone's own viewer) and
   * keeps it in the pocket for a day without a signal (ADR-292). Without a
   * network, a file kept opens from the pocket (the service worker answers
   * its address; where there is none, the page draws the photo or hands the
   * PDF over as a download); a file not kept says so, calmly, and never
   * leaves Zerø Tour for a broken tab. A file kept shows a small check,
   * «guardado para sin red».
   *
   * Whoever goes adds their own; whoever edits the trip (`production`) picks
   * whose it is among who goes, or the whole group's. Removing
   * (`removable`): production any, the others theirs; `'own'` offers only
   * yours (Hoy, the performance's page). It goes after a moment, with
   * «Deshacer» meanwhile: the file is deleted only then.
   *
   * Inline, it takes the host's ink: `--tk-ink` and `--tk-faint` (a dark
   * piece passes its own).
   */
  import { useQueryClient } from '@tanstack/svelte-query';
  import { SvelteSet } from 'svelte/reactivity';
  import { ApiError, fetchJSON, mutateJSON } from '$lib/api';
  import { invalidateDateFeeds } from '$lib/date';
  import { t, type Locale } from '$lib/i18n';
  import Button from './Button.svelte';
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
    /** Offer «Quitar»: on every ticket the viewer may remove, or only on theirs (`'own'`). */
    removable?: boolean | 'own';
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
  /** Taken off, waiting for «Deshacer» to pass. */
  const leaving = new SvelteSet<string>();
  let all = $derived(ticketsShown(tickets, me, names, locale));
  let shown = $derived(all.filter((s) => !leaving.has(s.id)));
  let hasMine = $derived(shown.some((s) => s.mine));
  /* Yours is sent as yours (`person_id: me`), never as «nobody» (review B2).
     Once you have yours, «+ Billete» goes, unless you are production (Neon B4). */
  let addable = $derived(Boolean(canAdd && stageId && workspaceId && (production === true || (me && !hasMine))));

  let online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);
  $effect(() => {
    const on = () => (online = true);
    const off = () => (online = false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  });

  $effect(() => {
    if (shown.length > 0) void loadPocket();
  });

  /** Whose, in words; two of the same person say which is which. */
  let twice = $derived.by(() => {
    const n = new Map<string, number>();
    for (const s of shown) n.set(s.person_id ?? '', (n.get(s.person_id ?? '') ?? 0) + 1);
    return n;
  });
  function label(s: ShownTicket): string {
    const who = s.mine
      ? t('tickets.mine', locale)
      : s.group
        ? t('tickets.group', locale)
        : s.name
          ? t('tickets.of', locale, { name: firstName(s.name) ?? s.name })
          : t('tickets.someone', locale);
    if ((twice.get(s.person_id ?? '') ?? 0) < 2) return who;
    return `${who} · ${t(ticketKind(s.file_url) === 'pdf' ? 'tickets.kind_pdf' : 'tickets.kind_photo', locale)}`;
  }
  const mayRemove = (s: ShownTicket) =>
    Boolean(removable) &&
    (removable === 'own'
      ? s.mine || (s.created_by !== null && s.created_by === session.user?.sub)
      : production === true || s.mine || (s.created_by !== null && s.created_by === session.user?.sub));

  /* Said where it happened, under the tickets, not in a toast: inside the
     trip's peek (a modal) the app's toasts sit under its veil. */
  let notice = $state<{ text: string; tone: 'info' | 'danger' } | null>(null);
  let noticeTimer: ReturnType<typeof setTimeout> | null = null;
  function say(key: string, tone: 'info' | 'danger' = 'info') {
    notice = { text: t(key, locale), tone };
    if (noticeTimer) clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (notice = null), 5000);
  }
  const quiet = (key: string) => say(key);

  // ── Opening ────────────────────────────────────────────────────────────
  let viewer = $state<{ src: string; label: string } | null>(null);
  let dialog = $state<HTMLDialogElement | null>(null);
  $effect(() => {
    if (viewer && dialog && !dialog.open) dialog.showModal();
  });

  async function open(e: MouseEvent, s: ShownTicket) {
    if (navigator.onLine) {
      // The phone's viewer opens it; keep it for later, behind.
      void savePocket(s.file_url, day);
      return;
    }
    // Without a network: only a file kept leaves the page (Neon B5).
    if (workerServes() && pocketSaved.has(s.file_url)) return;
    e.preventDefault();
    const data = await pocketDataUrl(s.file_url);
    if (!data) {
      quiet('tickets.offline_missing');
      return;
    }
    if (ticketKind(s.file_url) === 'image') {
      viewer = { src: data, label: label(s) };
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

  function choose() {
    if (!online) return quiet('tickets.offline_action');
    input?.click();
  }

  /** A PDF or a photo; anything else is said before it travels (Neon M2). */
  const acceptable = (f: File) => f.type === 'application/pdf' || f.type.startsWith('image/');

  async function picked(e: Event) {
    const el = e.currentTarget as HTMLInputElement;
    const file = el.files?.[0] ?? null;
    el.value = '';
    if (!file || !stageId) return;
    if (!acceptable(file)) {
      say('tickets.unsupported', 'danger');
      return;
    }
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
    else say('tickets.failed', 'danger');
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
      say(status === 413 ? 'tickets.too_large' : status === 415 ? 'tickets.unsupported' : 'tickets.failed', 'danger');
    } finally {
      busy = false;
    }
  }

  // ── Removing, with «Deshacer» (Neon B2) ─────────────────────────────────
  /** How long «Deshacer» stays before the ticket and its file go. */
  const UNDO_MS = 6000;

  /** «Deshacer» lives where the ticket was, not in a toast: inside the trip's
      peek (a modal) the app's toasts cannot be touched. */
  const undone = new SvelteSet<string>();
  const leftAs = new Map<string, string>();

  function remove(s: ShownTicket) {
    if (!online) return quiet('tickets.offline_action');
    leftAs.set(s.id, label(s));
    undone.delete(s.id);
    leaving.add(s.id);
    setTimeout(async () => {
      if (undone.has(s.id)) {
        undone.delete(s.id);
        return;
      }
      try {
        await mutateJSON('DELETE', `/api/travel-tickets/${s.id}`);
        // Out of this phone's pocket at once; the others' at their next open (`pocketDrops`).
        void dropPocket(s.file_url);
        refresh();
      } catch {
        leaving.delete(s.id);
        say('tickets.remove_failed', 'danger');
      }
    }, UNDO_MS);
  }

  function closeOnBackdrop(e: MouseEvent) {
    if (e.target === dialog) dialog?.close();
  }
</script>

{#if all.length > 0 || addable}
  <span class="tk" data-testid="trip-tickets">
    {#each all as s (s.id)}
      {@const saved = pocketSaved.has(s.file_url)}
      {#if leaving.has(s.id)}
        <span class="tk__item tk__gone" role="status" data-testid="ticket-gone"
          >{t('tickets.removed', locale, { what: leftAs.get(s.id) ?? label(s) })}<button
            type="button"
            class="tk__undo hit"
            data-testid="ticket-undo"
            onclick={() => {
              undone.add(s.id);
              leaving.delete(s.id);
            }}>{t('tickets.undo', locale)}</button
          ></span
        >
      {:else}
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
              ><svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"
                ><path d="M3 8.5 6.5 12 13 4.5" /></svg
              ><span class="visually-hidden">{t('tickets.saved', locale)}</span></span
            >{/if}</a
        >{#if mayRemove(s)}<button
            type="button"
            class="tk__x hit"
            aria-label={t('tickets.remove_aria', locale, { what: label(s) })}
            data-testid="ticket-remove"
            onclick={() => remove(s)}>×</button
          >{/if}
      </span>
      {/if}
    {/each}
    {#if addable}
      <button
        type="button"
        class="tk__add hit"
        class:tk__add--off={!online}
        aria-label={t('tickets.add_aria', locale)}
        disabled={busy}
        data-testid="ticket-add"
        onclick={choose}>{busy ? t('tickets.uploading', locale) : t('tickets.add', locale)}</button
      >
      <input bind:this={input} class="visually-hidden" type="file" accept={PRIVATE_FILE_ACCEPT} tabindex="-1" onchange={picked} />
    {/if}
  </span>
  {#if notice}<span class="tk__note" class:tk__note--bad={notice.tone === 'danger'} role="status" data-testid="ticket-note">{notice.text}</span>{/if}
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
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
  <dialog class="tk__viewer" bind:this={dialog} onclose={() => (viewer = null)} onclick={closeOnBackdrop} data-testid="ticket-viewer">
    <p class="tk__viewer-name">{viewer.label}</p>
    <img src={viewer.src} alt={viewer.label} />
    <div class="tk__viewer-foot"><Button variant="secondary" onclick={() => dialog?.close()}>{t('tickets.close', locale)}</Button></div>
  </dialog>
{/if}

<style>
  @layer components {
    .tk {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs) var(--space-s);
      margin-block-start: var(--space-2xs);
    }
    /* «¿De quién es?»: room between the names for a thumb (Neon M7). */
    .tk__whom {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-s);
      margin-block-start: var(--space-xs);
    }
    .tk__item {
      display: inline-flex;
      align-items: center;
      /* The × keeps its distance: a tap on the chip's edge opens it (Neon B2). */
      gap: var(--space-xs);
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
    /* The chip sits over its neighbours' finger targets, never under. */
    .tk__chip {
      position: relative;
      z-index: 1;
    }
    .tk__pick {
      padding-block: var(--space-xs);
      padding-inline: var(--space-s);
    }
    /* Yours stands out: its ink, its weight, a wash. Never amber (that is
       for what is missing and in a hurry). */
    .tk__chip--mine {
      border-color: var(--tk-ink, var(--text-color));
      background: color-mix(in oklch, var(--tk-ink, var(--text-color)) 12%, transparent);
      color: var(--tk-ink, var(--text-color));
      font-weight: 600;
    }
    /* «+ Billete» is an empty thing in its place, in grey: no dashed edge,
       which says «equipo» in the signal table (ADR-319). */
    .tk__add {
      border-color: transparent;
      background: none;
      color: var(--tk-faint, var(--text-muted));
    }
    .tk__add--off {
      opacity: var(--disabled-opacity);
    }
    .tk__icon {
      flex: none;
    }
    .tk__note {
      display: block;
      margin-block-start: var(--space-2xs);
      font-size: var(--text-xs);
      color: var(--tk-ink, var(--text-color));
    }
    .tk__note--bad {
      font-weight: 600;
    }
    .tk__gone {
      font-size: var(--text-xs);
      color: var(--tk-faint, var(--text-muted));
    }
    .tk__undo {
      padding-inline: var(--space-xs);
      border: 0;
      background: none;
      color: var(--tk-ink, var(--text-color));
      font: inherit;
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
    }
    .tk__saved {
      display: inline-flex;
    }
    .tk__x {
      padding-inline: var(--space-xs);
      border: 0;
      background: none;
      color: var(--tk-faint, var(--text-muted));
      font: inherit;
      cursor: pointer;
    }
    .tk__whom-q {
      flex-basis: 100%;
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
    .tk__viewer-name {
      margin: 0 0 var(--space-xs);
      font-weight: 600;
    }
    .tk__viewer img {
      display: block;
      max-inline-size: 100%;
      max-block-size: 75vh;
    }
    .tk__viewer-foot {
      display: flex;
      justify-content: flex-end;
      margin-block-start: var(--space-s);
    }
  }
</style>
