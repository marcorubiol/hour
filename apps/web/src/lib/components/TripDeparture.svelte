<script lang="ts" module>
  /** «Salimos ahora» as the host's big action (ADR-319): the host draws it with
      the piece's other acts (the card's foot, the sheet's foot); this runs it. */
  export interface TripLead {
    word: string;
    /** The line under the word, only where it adds (who it tells). */
    hint: string;
    busy: boolean;
    run: () => void;
  }
</script>

<script lang="ts">
  /**
   * «¿A QUÉ HORA SALÍS?» Y «SALIMOS AHORA» (repaso 29-11, ADR-297).
   *
   *   ¿A qué hora salís hacia Zaragoza?   [8h] [9h] [10h] [Otra]
   *   Salís a las 9h · llegáis hacia las 12h40          Deshacer
   *   [        Salimos ahora        ]     (Hoy and the vistazo, the day of the trip)
   *   Parece que habéis salido a las 9h05 · [Sí] [No]
   *   Quitar la salida  →  ¿Quitar la salida? [Quitar] [Cancelar]   (the sheet)
   *
   * One touch, no form (users with ADHD): a chip sets the trip and its first
   * leg leaving at that hour and the card says it. «Deshacer» lives in the
   * line itself for the ten minutes the server keeps it (a toast would sit
   * under the vistazo's modal `<dialog>`), and so do the errors.
   * Who edits the trip plans the hour; who goes on it says it left, which
   * tells the others on the bolo's board, without an alarm.
   *
   * `variant`: `piece` (Hoy's card: the button, the detection and the one
   * question about the location) or `compact` (the Agenda, the vistazo,
   * «Mañana»: the chips and the line; `act` adds «Salimos ahora» in the
   * vistazo). Colours come from the host (`--tdep-*`): the dark card passes
   * its own. The position is compared on the device (`$lib/departure`) and
   * never leaves it; only the hour the person confirms is sent.
   */
  import { untrack } from 'svelte';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { ApiError, fetchJSON, mutateJSON } from '$lib/api';
  import SlideAct from '$lib/components/SlideAct.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import { dualTime, hourMark } from '$lib/datetime';
  import { countdownParts } from '$lib/ahora';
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
    recommendedDeparture,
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
    /** Compact, but with «Salimos ahora» (the trip's vistazo, the day of the trip). */
    act?: boolean;
    /** The card already says when to leave for this leg («Sales a las…», ADR-277): no second line. */
    said?: boolean;
    /** Out: whether the one question about the location is due now. Hoy
        asks it in a line under its card, never inside it (revisión 30-11). */
    onasklocation?: (asks: boolean) => void;
    /** THE GAP'S CHOOSER (ADR-310): with an id, the hour is asked from the
        gap in the hour's place (`HourGap`, `popovertarget` this id), which
        opens Hour's three hours with the proposal among them; without, the
        chips in a row, as in the Agenda and «Mañana». The gap is the only
        question (ADR-319): no big action repeats the proposal. */
    chooser?: string | null;
    /** Out: the gap's chooser is live (this trip asks its hour and you may set it). */
    onask?: (live: boolean) => void;
    /** Out: «Salimos ahora», for the host to draw as its big action (ADR-319).
        Given, this does not draw its own button. */
    onlead?: (lead: TripLead | null) => void;
  }

  let { trip, tz, viewerTz, now, locale, variant = 'compact', act = false, said = false, onasklocation, chooser = null, onask, onlead }: Props = $props();

  type Rights = { edit: boolean; go: boolean; tz: string; day: string; today: string; undo: boolean; unset?: boolean };
  type Answer = { rights: Rights; hours: string[]; arrive_by: string | null; trip_sec: number | null; origins: Origin[] };

  /** How long the server keeps «Deshacer» (`trip_departure_undo`). */
  const UNDO_MS = 10 * 60_000;

  const queryClient = useQueryClient();
  const piece = $derived(variant === 'piece');
  const acts = $derived(piece || act);
  let gone = $derived(Boolean(trip.departed_at));
  let onDay = $derived(tripDay(trip, tz) === dayKeyInTz(now.toISOString(), tz));

  const query = createQuery(
    ownedStore(() => ({
      queryKey: ['trip-departure', trip.id, piece ? 'piece' : 'compact', locale] as const,
      // Asked only when there is something to offer: a sheet chooser for an hour
      // to set, the day of the trip where «Salimos ahora» lives, or a departure
      // that may still be undone or taken off in the sheet.
      enabled: (Boolean(chooser) && needsHour(trip, tz)) || (acts && onDay) || (act && !piece && (gone || Number.isFinite(plannedMs(trip)))),
      staleTime: 10 * 60_000,
      retry: false,
      meta: { persist: false },
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<Answer>(`/api/dates/${trip.id}/departure?lang=${locale}${piece ? '&route=1&origins=1' : act ? '&route=1' : ''}`, signal),
    })),
  );
  let ans = $derived($query.data as Answer | undefined);
  let rights = $derived(ans?.rights);
  /** The trip's clock as the server reads it (its first leg's zone, else the venue's, else the space's): chips, «Otra» and the day agree. */
  let zone = $derived(rights?.tz || tz);
  let asks = $derived(needsHour(trip, zone));
  let day = $derived(tripDay(trip, zone));

  const hour = (iso: string) => hourMark(dualTime(iso, zone, viewerTz).primary).replace(/^0(\d)/, '$1');

  /** What this screen just did, before the feeds answer again: the card says it at once. */
  let local = $state<{ at: string; eta: string | null; real: boolean } | null>(null);
  $effect(() => {
    // The feeds caught up: they speak again.
    if (local && ((local.real && trip.departed_at) || (!local.real && !needsHour(trip, zone)))) local = null;
  });
  /** Until when «Deshacer» stays in the line: what this screen did, or what the server still keeps for you. */
  let undoUntil = $state(0);
  let canUndo = $derived(now.getTime() < undoUntil || (undoUntil === 0 && rights?.undo === true));
  /** A failure, said in the line (a toast would hide under the vistazo's dialog). */
  let failure = $state('');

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
    if (shownEta) return t('departure.set_eta', locale, { time: hour(at), eta: hour(shownEta) });
    // The head already says «9h» beside its phrase, on the card and in the
    // sheet (ADR-319, one voice for time): said again only when «Deshacer»
    // needs a line to live in.
    return !canUndo ? '' : t('departure.set', locale, { time: hour(at) });
  });

  let showAsk = $derived(asks && !local && rights?.edit === true);
  /* ONE HONEST RECOMMENDATION: only when backed by a real arrival deadline +
     real road duration (never invent hours). */
  let rec = $derived(
    ans?.arrive_by && ans?.trip_sec && ans.trip_sec > 0
      ? recommendedDeparture({
          day,
          tz: zone,
          nowMs: now.getTime(),
          arriveByMs: Date.parse(ans.arrive_by),
          tripSec: ans.trip_sec,
        })
      : null,
  );
  function durLabel(minutes: number): string {
    const { h, m } = countdownParts(minutes);
    return h === 0 ? t('desk.dur_min', locale, { m }) : m === 0 ? t('desk.dur_h', locale, { h }) : t('desk.dur_hm', locale, { h, m });
  }
  let showNow = $derived(acts && !local?.real && rights?.go === true && nowButtonShown(trip, zone, now.getTime()));

  let busy = $state(false);
  let otherValue = $state('');
  let parsedOther = $derived(typedHour(day, otherValue, zone));
  let parsedLabel = $derived(parsedOther ? hour(parsedOther) : '');

  function refresh() {
    invalidateDateFeeds(queryClient);
    void queryClient.invalidateQueries({ queryKey: ['pulse-dates'] });
    void queryClient.invalidateQueries({ queryKey: ['travel-stages', trip.id] });
    void queryClient.invalidateQueries({ queryKey: ['date', trip.id] });
    void queryClient.invalidateQueries({ queryKey: ['trip-departure', trip.id] });
  }

  async function undo() {
    if (busy) return;
    busy = true;
    failure = '';
    try {
      await mutateJSON('DELETE', `/api/dates/${trip.id}/departure`);
      local = null;
      seems = null;
      undoUntil = -1;
      refresh();
      addToast({ tone: 'info', message: t('departure.undone', locale) });
    } catch (err) {
      // Somebody who edits changed it since: their change stays.
      failure = t(err instanceof ApiError && err.status === 400 ? 'departure.changed' : 'departure.error', locale);
      undoUntil = -1;
      refresh();
    } finally {
      busy = false;
    }
  }

  async function save(at: string, real: boolean) {
    if (busy) return;
    busy = true;
    failure = '';
    // The question goes at once: a second «Sí» would be a second line on the board.
    seems = null;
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
        addToast({ tone: 'info', message: t('departure.already', locale, { time: hour(r.trip.departed_at) }) });
        refresh();
        return;
      }
      local = { at, eta: r?.eta ?? null, real };
      undoUntil = Date.now() + UNDO_MS;
      const time = hour(at);
      const message = real
        ? r?.trip?.posted
          ? t('departure.saved_now', locale, { time })
          : t('departure.saved_now_quiet', locale, { time })
        : r?.eta
          ? t('departure.saved_plan_eta', locale, { time, eta: hour(r.eta) })
          : t('departure.saved_plan', locale, { time });
      // The toast says it where it can be seen (Hoy, the Agenda); the line keeps «Deshacer» in any case.
      addToast({ tone: 'success', message, duration: 8000, action: { label: t('departure.undo', locale), run: () => void undo() } });
      refresh();
    } catch {
      local = null;
      failure = t('departure.error', locale);
    } finally {
      busy = false;
    }
  }

  // ── Taking it off (Marco, 30-11): in the sheet, with a one-touch confirmation
  //    in place and «Deshacer» after (the server keeps it ten minutes). ──────
  /** Which departure is being confirmed: the planned hour or the real one. */
  let confirming = $state<'plan' | 'real' | null>(null);
  /** Taken off from this screen: until when its line keeps «Deshacer». */
  let clearedUntil = $state(0);
  let cleared = $derived(now.getTime() < clearedUntil);
  /** The planned hour, off by who edits, while it has not left (the sheet only). */
  let mayClearPlan = $derived(act && !piece && !gone && !local && !asks && !canUndo && rights?.edit === true && planned !== null);
  /** The real one, by who said it or who edits, once its own «Deshacer» is gone. */
  let mayClearReal = $derived(act && !piece && gone && !local?.real && rights?.unset === true && !canUndo);

  async function clear(real: boolean) {
    if (busy) return;
    busy = true;
    failure = '';
    confirming = null;
    try {
      await mutateJSON('POST', `/api/dates/${trip.id}/departure/clear`, { real });
      local = null;
      seems = null;
      undoUntil = -1;
      clearedUntil = Date.now() + UNDO_MS;
      refresh();
      addToast({ tone: 'info', message: t('departure.cleared', locale), duration: 8000, action: { label: t('departure.undo', locale), run: () => void undoClear() } });
    } catch {
      failure = t('departure.clear_error', locale);
      refresh();
    } finally {
      busy = false;
    }
  }

  async function undoClear() {
    clearedUntil = 0;
    await undo();
  }

  function submitOther(e: SubmitEvent) {
    e.preventDefault();
    const at = typedHour(day, otherValue, zone);
    if (at) void save(at, false);
  }

  // ── Noticing it (only with the person's yes; ADR-297) ─────────────────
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
    if (!fix || !watching) return;
    // A change seen on this phone: first at the start, later away from it (in memory only).
    const seen = `${trip.id}.${day}`;
    if (nearStart(fix, ans.origins)) here.sawNear.add(seen);
    const plan = plannedMs(trip);
    seems = detectDeparture(fix, ans.origins, Date.now(), { plannedMs: Number.isFinite(plan) ? plan : null, day, tz: zone, sawNear: here.sawNear.has(seen) });
  }
  $effect(() => {
    if (!watching) {
      seems = null;
      return;
    }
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
  let proposing = $derived(Boolean(seems) && !gone && !local?.real);

  /* The one question, with the button on screen (near the departure), and not
     while the hour is still asked: one question at a time on a phone. */
  let showAskLocation = $derived(piece && showNow && !showAsk && here.askable);
  $effect(() => {
    onasklocation?.(showAskLocation && !proposing);
  });
  // Told to the host without reading its state: its answer never loops back here.
  $effect(() => {
    const live = Boolean(chooser && showAsk && ans);
    untrack(() => onask?.(live));
  });
  /* «Salimos ahora» for the host: the word says it all on the card; its line
     only where it adds (30-11), who it tells. */
  let lead = $derived<TripLead | null>(
    showNow && !proposing
      ? { word: t('departure.now', locale), hint: piece ? '' : t('departure.now_hint', locale), busy, run: () => void save(new Date().toISOString(), true) }
      : null,
  );
  $effect(() => {
    const l = lead;
    untrack(() => onlead?.(l));
  });
  let chooserEl: HTMLElement | undefined = $state();
  /* The chooser is paper: it leaves the dark piece it was opened from (the
     piece redefines the tokens for what sits on it, `.on-focus`) and lives
     under <body>, or under the sheet when it was opened in one: a modal
     <dialog> makes everything outside it inert, so under <body> its hours
     drew but no touch reached them (30-11). */
  function onPaper(node: HTMLElement) {
    (node.closest('dialog') ?? document.body).appendChild(node);
    return { destroy: () => node.remove() };
  }
  function pick(at: string) {
    chooserEl?.hidePopover?.();
    void save(at, false);
  }
</script>

{#if line || (showAsk && chooser) || (showNow && !onlead) || proposing || failure || mayClearPlan || cleared}
  <div class="tdep" class:tdep--piece={piece} data-testid="trip-departure">
    {#if line}
      <p class="tdep__line" data-testid="trip-departure-line" aria-live="polite">
        <span>{line}</span>
        {#if canUndo && (local || gone || !asks)}<button type="button" class="tdep__undo" disabled={busy} onclick={() => void undo()} data-testid="trip-departure-undo"
            >{t('departure.undo', locale)}</button
          >{:else if mayClearReal && confirming !== 'real'}<button
            type="button"
            class="tdep__undo"
            disabled={busy}
            aria-label={t('departure.clear', locale)}
            onclick={() => (confirming = 'real')}
            data-testid="trip-departure-clear">{t('departure.clear_yes', locale)}</button
          >{/if}
      </p>
    {/if}
    {#if cleared && !line}
      <p class="tdep__line" data-testid="trip-departure-cleared" aria-live="polite">
        <span>{t('departure.cleared', locale)}</span>
        <button type="button" class="tdep__undo" disabled={busy} onclick={() => void undoClear()} data-testid="trip-departure-undo">{t('departure.undo', locale)}</button>
      </p>
    {:else if mayClearPlan && confirming !== 'plan'}
      <p class="tdep__line">
        <button type="button" class="tdep__undo tdep__clear" disabled={busy} onclick={() => (confirming = 'plan')} data-testid="trip-departure-clear"
          >{t('departure.clear', locale)}</button
        >
      </p>
    {/if}
    {#if confirming && (mayClearPlan || mayClearReal)}
      <!-- ONE TOUCH TO CONFIRM, IN PLACE (30-11): no dialog over the sheet. -->
      <p class="tdep__confirm" role="group" aria-label={t('departure.clear_q', locale)} data-testid="trip-departure-confirm">
        <span>{t('departure.clear_q', locale)}</span>
        <span class="tdep__confirm-acts">
          <button type="button" class="tdep__undo tdep__undo--strong" disabled={busy} onclick={() => void clear(confirming === 'real')} data-testid="trip-departure-clear-yes"
            >{t('departure.clear_yes', locale)}</button
          >
          <button type="button" class="tdep__undo" onclick={() => (confirming = null)} data-testid="trip-departure-clear-no">{t('departure.clear_no', locale)}</button>
        </span>
      </p>
    {/if}
    {#if failure}<p class="tdep__fail" role="alert" data-testid="trip-departure-error">{failure}</p>{/if}

    {#if showAsk && ans && chooser}
      <!-- MINIMAL CHOOSER: opened only on demand from «+ hora de salida».
           Never invents hours; when route duration + arrival deadline are
           known, explains why and offers ONE clickable recommended time inline.
           Numeric keypad (`inputmode="decimal"`) accepts 9, 9.10, 9,10, 9:10,
           9h10, 910, 0910 with live parsed preview on the submit button. -->
      <div class="tdep__chooser" popover id={chooser} bind:this={chooserEl} use:onPaper style:position-anchor={`--${chooser}`} aria-label={t('departure.ask_aria', locale)} data-testid="trip-departure-chooser">
        {#if rec && ans.arrive_by}
          <p class="tdep__rec">
            {t('departure.rec_lead', locale, { dur: durLabel(rec.durationMin), arrive: hour(ans.arrive_by) })}{' '}
            <button type="button" class="tdep__rec-btn" disabled={busy} onclick={() => pick(rec.at)} data-testid="trip-departure-chip"
              >{hour(rec.at)}</button
            >{' '}
            {t(rec.withStops ? 'departure.rec_stops' : 'departure.rec_margin', locale)}
          </p>
        {/if}
        <form class="tdep__other tdep__other--chooser" onsubmit={(e) => { submitOther(e); chooserEl?.hidePopover?.(); }}>
          <input
            class="tdep__time"
            type="text"
            inputmode="decimal"
            autocomplete="off"
            placeholder="9h30"
            aria-label={t('departure.other_hour', locale)}
            bind:value={otherValue}
            data-testid="trip-departure-input"
            required
          />
          <button type="submit" class="btn--primary btn--s" disabled={busy || !parsedOther} data-testid="trip-departure-submit"
            >{parsedLabel ? t('departure.other_set_at', locale, { time: parsedLabel }) : t('departure.other_set', locale)}</button
          >
        </form>
      </div>
    {/if}

    {#if proposing && seems}
      <div class="tdep__seems" role="status" data-testid="trip-departure-seems">
        <span class="tdep__q">{t('departure.seems', locale, { time: hour(new Date(seems.atMs).toISOString()) })}</span>
        <div class="tdep__pair">
          <button type="button" class="tdep__opt tdep__opt--on" disabled={busy} onclick={() => void save(new Date(seems!.atMs).toISOString(), true)}
            >{t('departure.seems_yes', locale)}</button
          >
          <button type="button" class="tdep__opt" onclick={dismiss}>{t('departure.seems_no', locale)}</button>
        </div>
      </div>
    {:else if showNow && !onlead}
      <SlideAct
        label={t('departure.now', locale)}
        hint={piece ? '' : t('departure.now_hint', locale)}
        disabled={busy}
        onconfirm={() => void save(new Date().toISOString(), true)}
        testid="trip-departure-now"
      />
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
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-s);
      margin: 0;
      font-weight: 500;
    }
    /* «Deshacer» in the line, for the ten minutes the server keeps it. */
    .tdep__undo {
      min-block-size: var(--field-size);
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      font-weight: 400;
      text-decoration: none;
      cursor: pointer;
    }
    /* «Quitar la salida»: a quiet verb, the text's size, never a box. */
    .tdep__clear {
      color: var(--tdep-faint, var(--text-muted));
    }
    .tdep__confirm {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-m);
      margin: 0;
      font-weight: 500;
    }
    .tdep__confirm-acts {
      display: inline-flex;
      gap: var(--space-m);
    }
    .tdep__undo--strong {
      font-weight: 600;
    }
    .tdep__fail {
      margin: 0;
      font-size: var(--text-s);
      color: var(--tdep-ink, var(--text-color));
    }
    /* On Hoy's card (the focus surface): its own ink, rule and act. */
    .tdep--piece {
      --tdep-ink: var(--surface-focus-ink);
      --tdep-faint: var(--surface-focus-muted);
      --tdep-rule: var(--surface-focus-rule);
      --tdep-act: var(--surface-focus-act);
      --tdep-act-hover: var(--surface-focus-act-hover);
      --tdep-scheme: var(--surface-focus-scheme);
      color: var(--tdep-ink);
    }
    .tdep__seems {
      display: grid;
      gap: var(--space-xs);
    }
    .tdep__q {
      margin: 0;
      font-weight: 500;
    }
    .tdep__pair {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--piece-act-min)), 1fr));
      gap: var(--space-xs);
    }
    /* A field's height with a mouse too (36 px; 44 on a finger). */
    .tdep__opt {
      min-block-size: var(--field-size);
      min-inline-size: var(--field-size);
      padding-block: 0;
      padding-inline: var(--space-m);
      white-space: nowrap;
      border: var(--line-hairline) solid var(--tdep-rule, var(--border-color-dark));
      border-radius: var(--btn-border-radius);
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
    .tdep__opt:disabled {
      opacity: 0.5;
      cursor: default;
    }
    .tdep__other {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
    }
    /* MINIMAL CHOOSER: compact paper popover over the trigger. */
    .tdep__chooser {
      inline-size: min(var(--chooser-inline), calc(100vw - 2 * var(--gutter)));
      padding: var(--space-s) var(--space-m);
      border: var(--line-hairline) solid var(--dialog-edge);
      border-radius: var(--radius-l);
      background: var(--dialog-paper);
      color: var(--text-color);
      box-shadow: var(--box-shadow-3);
      color-scheme: normal;
    }
    .tdep__chooser:popover-open {
      display: grid;
      gap: var(--space-xs);
    }
    @supports (position-area: block-end) {
      .tdep__chooser {
        inset: auto;
        margin: var(--space-xs) 0;
        position-area: block-end span-inline-start;
        position-try-fallbacks: flip-block, flip-inline;
      }
    }
    .tdep__rec {
      margin: 0;
      font-size: var(--text-s);
      line-height: 1.5;
      color: var(--text-muted);
    }
    /* Inline clickable recommended hour inside the sentence: crisp chip with
       shared button radius, clearly tappable in one touch. */
    .tdep__rec-btn {
      display: inline-flex;
      align-items: center;
      padding: var(--space-2xs) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--btn-border-radius);
      background: var(--bg-box);
      color: var(--heading-color);
      font: inherit;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      line-height: 1.2;
      vertical-align: baseline;
      cursor: pointer;
      transition:
        background var(--transition),
        border-color var(--transition);
    }
    .tdep__rec-btn:hover {
      background: var(--bg-box-hover);
      border-color: var(--heading-color);
    }
    .tdep__rec-btn:disabled {
      opacity: var(--disabled-opacity);
      cursor: default;
    }
    .tdep__other--chooser {
      display: flex;
      flex-wrap: nowrap;
      align-items: stretch;
      gap: var(--space-xs);
    }
    .tdep__other--chooser .tdep__time {
      flex: 1 1 auto;
      min-inline-size: 0;
      color-scheme: normal;
      color: var(--text-color);
      border-color: var(--border-color-light);
    }
    .tdep__time {
      flex: 0 1 auto;
      inline-size: auto;
      min-block-size: var(--field-size);
      color-scheme: var(--tdep-scheme, normal);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--tdep-rule, var(--border-color-dark));
      border-radius: var(--field-radius);
      background: none;
      color: var(--tdep-ink, inherit);
      font: inherit;
      font-variant-numeric: tabular-nums;
    }
  }
</style>
