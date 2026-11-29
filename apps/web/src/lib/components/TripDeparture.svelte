<script lang="ts">
  /**
   * «¿A QUÉ HORA SALÍS?» Y «SALIMOS AHORA» (repaso 29-11, ADR-296).
   *
   *   ¿A qué hora salís?   [8h] [9h] [10h] [Otra]
   *   Salís a las 9h · llegáis hacia las 12h40
   *   [        Salimos ahora        ]     (Hoy, the day of the trip)
   *   Parece que habéis salido a las 9h05 · [Sí] [No]
   *
   * One touch, no form (users with ADHD): a chip sets the trip and its first
   * leg leaving at that hour, the card says it, the toast has «Deshacer».
   * Who edits the trip plans the hour; who goes on it says it left, which
   * tells the others on the bolo's board, without an alarm.
   *
   * `variant`: `piece` (Hoy's card: the button, the detection and the one
   * question about the location) or `compact` (the Agenda, the trip's
   * vistazo, «Mañana»: the chips and the line). The position is compared on
   * the device (`$lib/departure`) and never leaves it; only the hour the
   * person confirms is sent.
   */
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { toStore } from 'svelte/store';
  import { ApiError, fetchJSON, mutateJSON } from '$lib/api';
  import { addToast } from '$lib/components/Toast.svelte';
  import { dualTime, hourMark } from '$lib/datetime';
  import { t, type Locale } from '$lib/i18n';
  import { invalidateDateFeeds } from '$lib/date';
  import { dayKeyInTz } from '$lib/planner';
  import {
    detectDeparture,
    firstLeg,
    nearStart,
    needsHour,
    nowButtonShown,
    plannedMs,
    tripDay,
    typedHour,
    watchable,
    watchesDeparture,
    type Origin,
    type TripLike,
  } from '$lib/departure';
  import { here } from '$lib/here.svelte';

  interface Props {
    trip: TripLike & { id: string };
    /** The trip's clock. */
    tz: string;
    viewerTz: string;
    now: Date;
    locale: Locale;
    variant?: 'piece' | 'compact';
    /** The card already says when to leave for this leg («Sales a las…», ADR-277): no second line. */
    said?: boolean;
  }

  let { trip, tz, viewerTz, now, locale, variant = 'compact', said = false }: Props = $props();

  type Rights = { edit: boolean; go: boolean; tz: string; day: string; today: string; undo: boolean };
  type Answer = { rights: Rights; hours: string[]; arrive_by: string | null; trip_sec: number | null; origins: Origin[] };

  const queryClient = useQueryClient();
  const piece = $derived(variant === 'piece');
  let gone = $derived(Boolean(trip.departed_at));

  const query = createQuery(
    toStore(() => ({
      queryKey: ['trip-departure', trip.id, piece ? 'piece' : 'compact', locale] as const,
      // Asked only when there is something to offer: an hour to set, or the day of the trip in Hoy.
      enabled: !gone && (needsHour(trip, tz) || (piece && tripDay(trip, tz) === dayKeyInTz(now.toISOString(), tz))),
      staleTime: 10 * 60_000,
      retry: false,
      meta: { persist: false },
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<Answer>(`/api/dates/${trip.id}/departure?lang=${locale}${piece ? '&route=1&origins=1' : ''}`, signal),
    })),
  );
  let ans = $derived($query.data as Answer | undefined);
  let rights = $derived(ans?.rights);
  /** The trip's clock as the server reads it (its first leg's zone, else the venue's, else the space's): chips, «Otra» and the day agree. */
  let zone = $derived(rights?.tz || tz);
  let asks = $derived(needsHour(trip, zone));
  let day = $derived(tripDay(trip, zone));
  let today = $derived(dayKeyInTz(now.toISOString(), zone));

  const hour = (iso: string) => hourMark(dualTime(iso, zone, viewerTz).primary).replace(/^0(\d)/, '$1');

  /** What this screen just did, before the feeds answer again: the card says it at once. */
  let local = $state<{ at: string; eta: string | null; real: boolean } | null>(null);
  $effect(() => {
    // The feeds caught up: they speak again.
    if (local && ((local.real && trip.departed_at) || (!local.real && !needsHour(trip, zone)))) local = null;
  });

  let planned = $derived(Number.isFinite(plannedMs(trip)) ? new Date(plannedMs(trip)).toISOString() : null);
  let eta = $derived(local ? local.eta : (trip.arrive_eta ?? null));
  /** «Salisteis a las 9h05 · llegáis hacia las 12h40», or «Salís a las 9h…». */
  let line = $derived.by(() => {
    if (local?.real || gone) {
      const at = local?.real ? local.at : trip.departed_at!;
      return eta ? t('departure.gone_eta', locale, { time: hour(at), eta: hour(eta) }) : t('departure.gone', locale, { time: hour(at) });
    }
    const at = local?.at ?? (asks ? null : planned);
    if (!at || said) return '';
    // The plan is news until it leaves: the day before, the day itself.
    if (Date.parse(at) + 2 * 3_600_000 < now.getTime()) return '';
    const leg = firstLeg(trip.stages);
    // The leg's written arrival is already on its row: only an estimate is said here.
    const shownEta = eta && !leg?.arrive_at ? eta : null;
    return shownEta ? t('departure.set_eta', locale, { time: hour(at), eta: hour(shownEta) }) : t('departure.set', locale, { time: hour(at) });
  });

  let showAsk = $derived(asks && !local && rights?.edit === true);
  let showNow = $derived(piece && !local?.real && rights?.go === true && nowButtonShown(trip, zone, now.getTime()));

  let busy = $state(false);
  let otherOpen = $state(false);
  let otherValue = $state('');

  function refresh() {
    invalidateDateFeeds(queryClient);
    void queryClient.invalidateQueries({ queryKey: ['pulse-dates'] });
    void queryClient.invalidateQueries({ queryKey: ['travel-stages', trip.id] });
    void queryClient.invalidateQueries({ queryKey: ['date', trip.id] });
    void queryClient.invalidateQueries({ queryKey: ['trip-departure', trip.id] });
  }

  async function undo() {
    try {
      await mutateJSON('DELETE', `/api/dates/${trip.id}/departure`);
      local = null;
      seems = null;
      refresh();
      addToast({ tone: 'info', message: t('departure.undone', locale) });
    } catch (err) {
      // Somebody who edits changed it since: their change stays.
      const changed = err instanceof ApiError && err.status === 400;
      addToast({ tone: 'danger', message: t(changed ? 'departure.changed' : 'departure.error', locale) });
      refresh();
    }
  }

  async function save(at: string, real: boolean) {
    if (busy) return;
    busy = true;
    otherOpen = false;
    local = { at, eta: null, real };
    try {
      const r = await mutateJSON<{ trip: { posted?: boolean; already?: boolean; departed_at?: string | null; arrive_eta?: string | null } | null; eta: string | null }>(
        'POST',
        `/api/dates/${trip.id}/departure`,
        { at, real, lang: locale },
      );
      // Someone else said it first (another phone): theirs stands, nothing to undo here.
      if (r?.trip?.already && r.trip.departed_at) {
        local = { at: r.trip.departed_at, eta: r.trip.arrive_eta ?? null, real: true };
        seems = null;
        addToast({ tone: 'info', message: t('departure.already', locale, { time: hour(r.trip.departed_at) }) });
        refresh();
        return;
      }
      local = { at, eta: r?.eta ?? null, real };
      const time = hour(at);
      const message = real
        ? r?.trip?.posted
          ? t('departure.saved_now', locale, { time })
          : t('departure.saved_now_quiet', locale, { time })
        : r?.eta
          ? t('departure.saved_plan_eta', locale, { time, eta: hour(r.eta) })
          : t('departure.saved_plan', locale, { time });
      addToast({ tone: 'success', message, duration: 8000, action: { label: t('departure.undo', locale), run: () => void undo() } });
      refresh();
    } catch {
      local = null;
      addToast({ tone: 'danger', message: t('departure.error', locale) });
    } finally {
      busy = false;
    }
  }

  function submitOther(e: SubmitEvent) {
    e.preventDefault();
    const at = typedHour(day, otherValue, zone);
    if (at) void save(at, false);
  }

  // ── Noticing it (only with the person's yes; ADR-296) ─────────────────
  let seems = $state<{ atMs: number } | null>(null);
  const noKey = $derived(`hour.depart.no.${trip.id}.${day}`);
  function saidNo(): boolean {
    try {
      return localStorage.getItem(noKey) === '1';
    } catch {
      return false;
    }
  }
  function dismiss() {
    seems = null;
    try {
      localStorage.setItem(noKey, '1');
    } catch {
      /* this visit only */
    }
  }

  let watching = $derived(
    piece && !local?.real && rights?.go === true && watchable(ans?.origins ?? []) && watchesDeparture(trip, zone, now.getTime(), here.on ? 'yes' : 'no'),
  );
  async function look(fresh = false) {
    if (!watching || !ans || saidNo() || document.visibilityState !== 'visible') return;
    const fix = await here.locate(fresh);
    if (!fix) return;
    // A change seen on this phone: first at the start, later away from it (in memory only).
    const seen = `${trip.id}.${day}`;
    if (nearStart(fix, ans.origins)) here.sawNear.add(seen);
    const plan = plannedMs(trip);
    seems = detectDeparture(fix, ans.origins, Date.now(), { plannedMs: Number.isFinite(plan) ? plan : null, day, tz: zone, sawNear: here.sawNear.has(seen) });
  }
  $effect(() => {
    if (!watching) return;
    void look();
    // While Hoy is open and in view, every five minutes; never in the background.
    const id = setInterval(() => void look(true), 5 * 60_000);
    // Coming back to Hoy is a new look: the phone may have moved meanwhile.
    const onVisible = () => void look(true);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  });

  /** The one question, the day of the trip, to who may say it left. */
  /* Asked when it matters: with the button on screen (near the departure), not hours before. */
  let showAskLocation = $derived(showNow && here.askable);
</script>

{#if line || showAsk || showNow || seems || showAskLocation}
  <div class="tdep" class:tdep--piece={piece} data-testid="trip-departure">
    {#if line}<p class="tdep__line" data-testid="trip-departure-line">{line}</p>{/if}

    {#if showAsk && ans}
      <div class="tdep__ask" role="group" aria-label={t('departure.ask_aria', locale)} data-testid="trip-departure-ask">
        <span class="tdep__q">{t('departure.ask', locale)}</span>
        <div class="tdep__opts">
          {#each ans.hours as h (h)}
            <button type="button" class="tdep__opt" disabled={busy} onclick={() => void save(h, false)} data-testid="trip-departure-chip">{hour(h)}</button>
          {/each}
          {#if otherOpen}
            <form class="tdep__other" onsubmit={submitOther}>
              <!-- svelte-ignore a11y_autofocus -->
              <input class="tdep__time" type="time" bind:value={otherValue} aria-label={t('departure.other_label', locale)} autofocus required />
              <button type="submit" class="tdep__opt tdep__opt--on" disabled={busy || !otherValue}>{t('departure.other_set', locale)}</button>
            </form>
          {:else}
            <button type="button" class="tdep__opt tdep__opt--quiet" onclick={() => (otherOpen = true)} data-testid="trip-departure-other">{t('departure.other', locale)}</button>
          {/if}
        </div>
      </div>
    {/if}

    {#if seems}
      <div class="tdep__seems" role="status" data-testid="trip-departure-seems">
        <span class="tdep__q">{t('departure.seems', locale, { time: hour(new Date(seems.atMs).toISOString()) })}</span>
        <div class="tdep__pair">
          <button type="button" class="tdep__opt tdep__opt--on" disabled={busy} onclick={() => void save(new Date(seems!.atMs).toISOString(), true)}
            >{t('departure.seems_yes', locale)}</button
          >
          <button type="button" class="tdep__opt" onclick={dismiss}>{t('departure.seems_no', locale)}</button>
        </div>
      </div>
    {:else if showNow}
      <button type="button" class="tdep__now" disabled={busy} onclick={() => void save(new Date().toISOString(), true)} data-testid="trip-departure-now">
        <span class="tdep__now-word">{t('departure.now', locale)}</span>
        <span class="tdep__now-hint">{t('departure.now_hint', locale)}</span>
      </button>
    {/if}

    {#if showAskLocation && !seems}
      <div class="tdep__loc" data-testid="trip-departure-location">
        <p class="tdep__q">{t('departure.loc_q', locale)}</p>
        <p class="tdep__why">{t('departure.loc_why', locale)}</p>
        <div class="tdep__pair">
          <button type="button" class="tdep__opt tdep__opt--on" onclick={() => void here.allow()}>{t('departure.loc_yes', locale)}</button>
          <button type="button" class="tdep__opt" onclick={() => here.answer('no')}>{t('departure.loc_no', locale)}</button>
        </div>
      </div>
    {/if}
  </div>
{/if}

<style>
  @layer components {
    .tdep {
      position: relative;
      z-index: 2;
      display: grid;
      gap: var(--space-s);
    }
    .tdep__line {
      margin: 0;
      font-weight: 500;
    }
    /* On Hoy's card (the focus surface): its own ink, rule and act. */
    .tdep--piece {
      --tdep-ink: var(--surface-focus-ink);
      --tdep-faint: var(--surface-focus-muted);
      --tdep-rule: var(--surface-focus-rule);
      --tdep-act: var(--surface-focus-act);
      --tdep-act-hover: var(--surface-focus-act-hover);
      color: var(--tdep-ink);
    }
    .tdep__ask,
    .tdep__seems,
    .tdep__loc {
      display: grid;
      gap: var(--space-xs);
    }
    .tdep__q {
      margin: 0;
      font-weight: 500;
    }
    .tdep__why {
      margin: 0;
      font-size: var(--text-s);
      color: var(--tdep-faint, var(--text-muted));
    }
    .tdep__opts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
    }
    .tdep__pair {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--piece-act-min)), 1fr));
      gap: var(--space-xs);
    }
    .tdep__opt {
      min-block-size: var(--touch-target);
      min-inline-size: var(--touch-target);
      padding-inline: var(--space-m);
      border: var(--line-hairline) solid var(--tdep-rule, var(--border-color-dark));
      border-radius: var(--radius-m);
      background: var(--tdep-act, none);
      color: var(--tdep-ink, inherit);
      font: inherit;
      font-variant-numeric: tabular-nums;
      font-weight: 500;
      cursor: pointer;
      transition: background var(--transition);
    }
    .tdep__opt:hover {
      background: var(--tdep-act-hover, var(--bg-hover));
    }
    .tdep__opt--on {
      border-color: currentColor;
    }
    .tdep__opt--quiet {
      font-weight: 400;
    }
    .tdep__opt:disabled {
      opacity: 0.5;
      cursor: default;
    }
    .tdep__other {
      display: flex;
      gap: var(--space-xs);
    }
    .tdep__time {
      min-block-size: var(--touch-target);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--tdep-rule, var(--border-color-dark));
      border-radius: var(--radius-m);
      background: none;
      color: var(--tdep-ink, inherit);
      font: inherit;
    }
    /* THE BIG BUTTON: the whole width, at the thumb (design-system rule 13). */
    .tdep__now {
      display: grid;
      justify-items: center;
      gap: var(--space-2xs);
      inline-size: 100%;
      min-block-size: calc(var(--touch-target) * 1.5);
      padding: var(--space-s) var(--space-m);
      border: 0;
      border-radius: var(--radius);
      background: var(--tdep-act, var(--surface-focus-act));
      color: var(--tdep-ink, inherit);
      font: inherit;
      cursor: pointer;
      transition: background var(--transition);
    }
    .tdep__now:hover {
      background: var(--tdep-act-hover, var(--surface-focus-act-hover));
    }
    .tdep__now:disabled {
      opacity: 0.6;
    }
    .tdep__now-word {
      font-size: var(--text-l);
      font-weight: 600;
    }
    .tdep__now-hint {
      font-size: var(--text-xs);
      color: var(--tdep-faint, var(--text-muted));
    }
  }
</style>
