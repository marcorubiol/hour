<script lang="ts">
  /**
   * THE RUNNING ORDER · the day of one thing, hour by hour (ADR-090 P3).
   *
   * The order of a gig or a rehearsal day: load-in, soundcheck, photo call,
   * show, load-out… It is the road sheet's schedule grown into a list anybody
   * can extend, and it is filled IN THE MOMENT: during a rehearsal somebody
   * types `17h05 photo call` and it lands where its hour says.
   *
   * ONE COMPONENT, TWO PLACES (Marco, 2026-10-10): the Planner's Day view,
   * under the strip (the only place that holds both parents: a rehearsal has
   * no page), and the performance's own page, where it replaces the fixed
   * five-slot table. There is one way to write an hour in the whole app, and
   * this is it. What varies by place is ONE axis, `placing` (the `Slip`'s
   * rule), never a copy:
   *
   * - `list` (the Planner's day): the hours list, as it always was.
   * - `stops` (the record's «pase», ADR-213): the same rows as stops on a
   *   line, the show the big one, with the page's read-only stops woven in
   *   (`extras`: a trip's departure and arrival, the show without an hour,
   *   the night) and the page's facts hung under their stop (`hangs`). An
   *   editor of a performance gets the card that asks for the show's hour,
   *   and once it has one, «Rellenar el día» (`$lib/pass-stops`).
   *
   * WHAT IT DRAWS: only what somebody wrote down, the strip's law. No
   * estimated durations, no placeholder five. An empty order is one line.
   *
   * THE ORDER RULE (`placeByTime` in `$lib/running-order`): the hand-made
   * order is the order. The hour places a moment once, when it is added;
   * after that only a move changes its place: drag a row, Alt+↑/↓ on a
   * focused row, or the up/down verbs while editing it.
   *
   * HOW IT WRITES (ADR-090 P2, Marco 2026-10-10: the doc manda, like the
   * notes): into the `schedule` Y.Array of the target's collab doc, the same
   * doc that holds a performance's notes. Every change is still the WHOLE next
   * order, and `writeSchedule` turns it into the fewest CRDT operations, so
   * two people editing during a rehearsal merge instead of overwriting. The
   * Durable Object materializes the array into `schedule_slot` and says so;
   * then the other surfaces refetch. Nothing else writes these rows.
   *
   * WHO SEES WHAT: an editor reads the live doc once it has synced (before
   * that, the rows, read-only). A reader cannot open the doc (the upgrade
   * gates on the edit permission) and reads the rows from `GET
   * /api/schedule`.
   */
  import { tick, untrack, type Snippet } from 'svelte';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { scheduleQuery } from '$lib/schedule-feed';
  import { companyPlacesQuery, placesByIdQuery } from '$lib/company-place-feed';
  import { placeName, placesFor, type CompanyPlace, type PlaceContext } from '$lib/company-place';
  import { seenNames } from '$lib/place-names.svelte';
  import { normPlace } from '$lib/places';
  import { isMeal } from '$lib/meal';
  import { LOCALES, type Locale, tHere, voiceHere } from '$lib/i18n';
  import Proposal from './Proposal.svelte';
  import type { ScheduleSlotInput } from '$lib/schedule-slot';
  import type * as Y from 'yjs';
  import {
    KIND_WORD_KEYS,
    NAMED_KINDS,
    clockText,
    dayOf,
    endFor,
    inputsOf,
    instantFor,
    moveSlot,
    namedSlot,
    outOfTime,
    parseClock,
    placeByTime,
    kindWordIn,
    recognisedWords,
    replayOrder,
    slotWord,
    type RunningOrderTarget,
  } from '$lib/running-order';
  import { orderNow } from '$lib/ficha-now';
  import { PRE_CALL_WINDOW_MIN, countdownParts } from '$lib/ahora';
  import { RANK_NOW, urgentClaim } from '$lib/signal.svelte';
  import { MOBILE_QUERY } from '$lib/breakpoints';
  import { revealUnderHead } from '$lib/under-head';
  import {
    fillDay,
    templateAt,
    templateClockAt,
    templateFor,
    hangPlaces,
    weaveStops,
    type ExtraStop,
    type HangAt,
    type StopItem,
  } from '$lib/pass-stops';

  interface Props {
    target: RunningOrderTarget;
    id: string;
    /** The day being looked at, `YYYY-MM-DD`: where a typed hour lands. */
    dayIso: string;
    /** The zone a typed hour means (ADR-078 §11: the venue's wall clock,
        else the space's). */
    tz: string;
    /** The reader's zone. When it reads another hour, the row says it too
        (D-PRE-10, the road sheet's dual time). */
    viewerTz?: string;
    locale: Locale;
    /** Whose order this is, when the day holds more than one. */
    name?: string | null;
    /** Where it is drawn: the Planner's list, or the record's stops (ADR-213). */
    placing?: 'list' | 'stops';
    /** `stops`: the page's own stops, read-only, woven in by time. */
    extras?: readonly ExtraStop[];
    /** `stops`: what an extra stop says (the page knows its words and links). */
    extra?: Snippet<[ExtraStop]>;
    /** `stops`: the page's facts, each hung under its stop (`hangPlaces`):
        the address under the arrival, the contact under the load-in. */
    hangs?: { address?: Snippet; contact?: Snippet };
    /** `stops`: the lid's word, when it is not the running order's. */
    title?: string | null;
    /** Called once the doc says the rows moved (the page refetches itself). */
    onwritten?: () => void;
    /** The show's hour as this order has it now, a change kept offline
        included (Neon B4): the page's pase says the same hour. */
    onstart?: (at: string | null) => void;
    /** All `start` instants when a day has multiple shows (e.g. 17h · 20h30). */
    onstarts?: (ats: string[]) => void;
    /** Draw the hours, write none (the Day shows; the pase writes, ADR-233). */
    readonly?: boolean;
    /** `stops` in a ficha: the stop the day calls «lo siguiente» (its hour,
        from `$lib/day-agenda`, the card's own). Given (null included), the
        show loses its big dot and only this stop is marked, quietly: its hour
        in ink and a filled dot, as on the card (ADR-307 § 8). The day's
        ficha; a performance that is today draws `today` instead. */
    next?: string | null;
    /** `stops` in the ficha of a performance that is today (ADR-344): the
        order opens on the stop of now. What has gone by dims, what is on now
        is big with its stretch of rail filling, the next one carries its
        «en N min», and «+ Añadir» goes to the foot. Now and next are the
        agenda's (`$lib/ficha-now`), the same answer as Hoy's rail. */
    today?: boolean;
    /** `stops`: keep «+ Añadir» at the foot of the plan, beside «+ Añadir
        vuelta» (ADR-344 § 7, ADR-348: always on in the performance sheet). */
    footAdd?: boolean;
    /** `today`: whether the screen's amber is this order's «en N min». Given
        by Hoy's card when the ficha is that card (its amber moves here);
        null: the order claims it itself (`urgentClaim`). */
    amber?: boolean | null;
    /** Rendered inside the dark grown card (`focus`) vs paper (`paper`). */
    surface?: 'paper' | 'focus';
    /** Slot kind or id to auto-open & scroll into view (e.g. tapped from Hoy). */
    focusSlot?: string | null;
    /** Increment to focus & edit the `start` slot (tapping the big header hour). */
    editStartNonce?: number;
    /** Opens EatSheet for a meal slot right from its inline drawer. */
    onEat?: ((meal: 'lunch' | 'dinner', atIso?: string) => void) | null;
    /** Chronological bookends inside the dark Ficha spine (outbound trip above; stay & return below). */
    bookendTop?: Snippet;
    bookendBottom?: Snippet;
  }

  let {
    target,
    id,
    dayIso,
    tz,
    viewerTz,
    locale,
    name = null,
    placing = 'list',
    extras = [],
    extra,
    hangs = {},
    title = null,
    onwritten,
    onstart,
    onstarts,
    readonly = false,
    next,
    today = false,
    footAdd = false,
    amber = null,
    surface = 'paper',
    focusSlot = null,
    editStartNonce = 0,
    onEat = null,
    bookendTop,
    bookendBottom,
  }: Props = $props();
  let stops = $derived(placing === 'stops');
  let onFocus = $derived(surface === 'focus');
  const t = tHere();

  const queryClient = useQueryClient();
  const queryKey = $derived(['schedule', target, id] as const);

  const feed = createQuery(ownedStore(() => scheduleQuery(target, id)));

  let canEdit = $derived(!readonly && ($feed.data?.can_edit ?? false));

  // ── The live doc: opened for an editor, closed when this order goes ────
  /** The doc, once it has synced with the server: only then is it written. */
  let live = $state.raw<Y.Doc | null>(null);
  /** The order as the doc has it; null until it has synced. */
  let liveOrder = $state.raw<ScheduleSlotInput[] | null>(null);
  let connection = $state<'connecting' | 'live' | 'offline'>('connecting');

  /* THE DOC WAITS FOR A HAND (30-11): Yjs and its provider (~93 kB) came
     with every record that has a running order, for an editor who mostly
     only reads it. Now they arrive the first time a hand comes near the
     order (a pointer on it, the focus in it) or when this device kept a
     change for it; a change made in that moment is kept and replayed, as
     offline (P4). */
  let liveMod = $state.raw<typeof import('$lib/running-order-live') | null>(null);
  let woken = false;
  /** The doc has been asked for a while and has not synced: say the change is kept. */
  let slow = $state(false);
  function wake() {
    if (woken || !canEdit) return;
    woken = true;
    import('$lib/running-order-live')
      .then((m) => (liveMod = m))
      .catch(() => (woken = false));
  }
  let rootEl = $state<HTMLElement | null>(null);
  $effect(() => {
    const el = rootEl;
    if (!el || !canEdit) return;
    const onPointer = () => wake();
    el.addEventListener('pointerdown', onPointer);
    el.addEventListener('pointerover', onPointer);
    el.addEventListener('focusin', onPointer);
    return () => {
      el.removeEventListener('pointerdown', onPointer);
      el.removeEventListener('pointerover', onPointer);
      el.removeEventListener('focusin', onPointer);
    };
  });
  $effect(() => {
    if (canEdit && pending.length > 0) wake();
  });
  $effect(() => {
    if (!canEdit || live || pending.length === 0) return;
    const timer = setTimeout(() => (slow = true), 2_000);
    return () => {
      clearTimeout(timer);
      slow = false;
    };
  });

  $effect(() => {
    const mod = liveMod;
    if (!canEdit || !mod) return;
    const { openCollabDoc, readSchedule, scheduleArray } = mod;
    const collab = openCollabDoc(target, id);
    const { doc } = collab;
    const array = scheduleArray(doc);
    let synced = false;
    const pull = () => {
      if (synced) liveOrder = readSchedule(doc);
    };
    array.observeDeep(pull);
    collab.onSynced(() => {
      synced = true;
      live = doc;
      pull();
    });
    collab.onStatus((connected) => {
      connection = connected ? 'live' : 'offline';
    });
    // The DO wrote the rows: every surface that reads them refetches.
    collab.onMessage((message) => {
      if (message === 'schedule:materialized') settle();
    });
    return () => {
      array.unobserveDeep(pull);
      collab.close();
      live = null;
      liveOrder = null;
      connection = 'connecting';
    };
  });

  /* WRITTEN WITHOUT THE DOC, KEPT FOR IT (P4, revisión 28-11): in a venue
     without coverage the doc never syncs, and the hour of your own show
     could not be put. A change made before the doc arrives is kept here and
     on this device (it survives a reload), drawn at once, and replayed on
     the doc's order when it syncs (`replayOrder`). Only a reorder waits for
     the doc: it carries nothing to replay. */
  type Pending = { base: ScheduleSlotInput[]; next: ScheduleSlotInput[] };
  const pendingKey = $derived(`zerotour:ro-pending:${target}:${id}`);
  function readPending(key: string): Pending[] {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as Pending[]) : [];
    } catch {
      return [];
    }
  }
  function keepPending(key: string, list: Pending[]) {
    try {
      if (list.length) localStorage.setItem(key, JSON.stringify(list));
      else localStorage.removeItem(key);
    } catch {
      // Storage off: kept for this visit only.
    }
  }
  let pending = $state.raw<Pending[]>([]);
  $effect(() => {
    pending = readPending(pendingKey);
  });
  /** The doc arrived: what was kept is done again on its order, once. */
  $effect(() => {
    const doc = live;
    const mod = liveMod;
    if (!doc || !mod || pending.length === 0) return;
    let cur: ScheduleSlotInput[] = mod.readSchedule(doc);
    for (const p of pending) cur = replayOrder(p.base, p.next, cur);
    mod.writeSchedule(doc, cur);
    pending = [];
    keepPending(untrack(() => pendingKey), []);
  });

  // A queue left on a device that may no longer write is not shown (review 6):
  // it would never be replayed, and the rows are the truth.
  let order = $derived(liveOrder ?? (canEdit ? pending.at(-1)?.next : undefined) ?? inputsOf($feed.data?.slots ?? []));
  // The show's hour(s) the order says, told to the page (Neon B4).
  let orderStarts = $derived(order.filter((m) => m.kind === 'start').map((m) => m.at));
  let orderStart = $derived(orderStarts[0] ?? null);
  let orderKnown = $derived(Boolean($feed.data || liveOrder || (canEdit && pending.length)));
  $effect(() => {
    if (orderKnown) {
      onstart?.(orderStart);
      onstarts?.(orderStarts);
    }
  });
  /** Nobody may write here (a reader): drawn, not written. */
  let waiting = $derived(!canEdit);
  /** An editor whose doc has not arrived yet: a change is kept, a move waits. */
  let unsynced = $derived(live === null);
  let isToday = $derived(dayOf(new Date().toISOString(), tz) === dayIso);

  /** The word for a kind, in the app's language (the strip's, Desk's), with
      a capital like the names people write («Carga», «Dinar»). */
  function kindWord(kind: string): string {
    const key = KIND_WORD_KEYS[kind];
    const w = key ? t(key, locale) : kind.replace(/_/g, ' ');
    return w ? w[0].toLocaleUpperCase() + w.slice(1) : w;
  }
  /** Marking «lo siguiente» instead of the show only when a real next stop is active. */
  let nextIndex = $derived.by(() => {
    if (!next || liveNow) return -1;
    const at = Date.parse(next);
    return order.findIndex((s) => s.at !== null && s.at !== undefined && Date.parse(s.at) === at);
  });
  /** The show keeps its big serif unless another stop is marked (`next`, or the stop of now). */
  let showMarked = $derived.by(() => nextIndex < 0 && !liveNow);
  /* THE STOP OF NOW (ADR-344): only the ficha of a performance that is
     today, on the minute the page already ticks. */
  let clock = $state(new Date());
  $effect(() => {
    if (!today) return;
    const id = setInterval(() => (clock = new Date()), 60_000);
    return () => clearInterval(id);
  });
  let liveNow = $derived(
    today && stops && dayOf(clock.toISOString(), tz) === dayIso ? orderNow(order, { id, day: dayIso, tz }, clock) : null,
  );
  /** Whether «+ Añadir» sits at the foot of the plan instead of the header bar (ADR-344 § 7, ADR-348). */
  let addAtFoot = $derived(stops && (footAdd || Boolean(liveNow)));
  /** The row the ficha opens on: what is on now, else the next one; none after the day. */
  let focusRow = $derived(liveNow ? (liveNow.current ?? liveNow.next) : null);
  /** «en N min» turns amber within the pre-call window, for a call (Hoy's rule, ADR-146 v2). */
  let soon = $derived(
    Boolean(liveNow && liveNow.next !== null && liveNow.nextCalls && liveNow.minutes !== null && liveNow.minutes <= PRE_CALL_WINDOW_MIN),
  );
  const claim = urgentClaim(() => (soon && amber === null ? RANK_NOW + 1 : null));
  let soonAmber = $derived(soon && (amber ?? claim.holds));
  function inWords(minutes: number): string {
    const { h, m } = countdownParts(minutes);
    return h === 0 ? t('ahora.in_min', locale, { m }) : m === 0 ? t('ahora.in_h', locale, { h }) : t('ahora.in_hm', locale, { h, m });
  }
  /** Position of each drawn item, and of the focus row among them (extras before it dim too). */
  let focusPos = $derived.by(() => (focusRow === null ? -1 : items.findIndex((it) => it.type === 'row' && it.index === focusRow)));
  function itemPast(pos: number, item: (typeof items)[number]): boolean {
    if (!liveNow) return false;
    if (item.type === 'row') return liveNow.past[item.index] ?? false;
    return liveNow.after ? Boolean(item.stop.at) : focusPos >= 0 && pos < focusPos;
  }
  /* It opens scrolled to now, once: the stops gone by stay above, whole and
     a gesture away (one on a phone, two on a wide screen, ADR-344 § 1),
     under the ficha's fixed head. A stop tapped from Hoy (`focusSlot`) wins. */
  let opened = false;
  $effect(() => {
    if (opened || !liveNow || !orderKnown || order.length === 0 || focusSlot || !listEl) return;
    opened = true;
    const row = focusRow;
    if (row === null) return;
    void tick().then(() => {
      const el = listEl?.querySelector<HTMLElement>(`.hours__row[data-index="${row}"]`);
      if (!el) return;
      let above: Element | null = el;
      const back = matchMedia(MOBILE_QUERY).matches ? 1 : 2;
      for (let k = 0; k < back && above?.previousElementSibling; k++) above = above.previousElementSibling;
      revealUnderHead(above as HTMLElement);
    });
  });
  /** Offered while typing: the five in the reader's language. */
  let offered = $derived(NAMED_KINDS.map((k) => [k, kindWord(k)] as const));
  /** Recognised when written: the five in every language the app speaks, and synonyms. */
  /* From the kinds' own table (`KIND_WORDS`), not the four dictionaries:
     loading them cost ~690 kB on the first record opened (30-11). */
  const voice = voiceHere();
  let known = $derived(recognisedWords((key, loc) => kindWordIn(key, loc, voice()), LOCALES));

  /** The other hour, only when the reader's clock says something else. */
  function viewerClock(iso: string): string | null {
    if (!viewerTz || viewerTz === tz) return null;
    const mine = clockText(iso, viewerTz);
    return mine === clockText(iso, tz) ? null : mine;
  }

  /** The rows moved: this order's feed and every surface that reads them. */
  function settle() {
    // The strip, the agenda, Desk and the performance page read the order
    // from their own feeds.
    onwritten?.();
    for (const key of [
      queryKey,
      ['planner-performances'],
      ['today-performances'],
      ['pulse-performances'],
      ['pulse-dates'],
      ['planner-dates'],
      ['performance'],
    ]) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
  }

  /**
   * Write the whole next order into the doc. Synchronous and local: the CRDT
   * takes it at once, here and offline, and syncs when it can. No rigid
   * load-in ≤ soundcheck ≤ show gate: a day can hold double shows (e.g. a 12h
   * matinee before an 18h30 soundcheck and 20h30 show) or be edited in any
   * sequence; `placeByTime` places new moments by clock, and the hand-made
   * order is the order.
   */
  function write(next: ScheduleSlotInput[]): boolean {
    if (!canEdit) return false;
    if (!live || !liveMod) {
      pending = [...pending, { base: $state.snapshot(order) as ScheduleSlotInput[], next }];
      keepPending(pendingKey, pending);
      return true;
    }
    liveMod.writeSchedule(live, next);
    return true;
  }

  let listEl = $state<HTMLOListElement | null>(null);

  /** Move a moment and keep the keyboard on it. */
  async function move(from: number, to: number, refocus: 'line' | 'edit' = 'line') {
    if (unsynced || to < 0 || to >= order.length || from === to) return;
    if (!write(moveSlot(order, from, to))) return;
    if (editing === from) editing = to;
    await tick();
    const sel = refocus === 'line' ? `[data-index="${to}"] .hours__line` : `[data-index="${to}"] .ro__act--move`;
    listEl?.querySelector<HTMLElement>(sel)?.focus();
  }

  function onLineKey(e: KeyboardEvent, i: number) {
    if (!e.altKey) return;
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      void move(i, i - 1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      void move(i, i + 1);
    }
  }

  // ── Dragging: the native medium (HTML drag and drop), rows as targets ──
  let dragFrom = $state<number | null>(null);
  let dragOver = $state<number | null>(null);

  function onDragStart(e: DragEvent, i: number) {
    dragFrom = i;
    e.dataTransfer?.setData('text/plain', String(i));
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }
  function onDragOver(e: DragEvent, i: number) {
    if (dragFrom === null) return;
    e.preventDefault();
    dragOver = i;
  }
  function onDrop(e: DragEvent, i: number) {
    e.preventDefault();
    if (dragFrom !== null) void move(dragFrom, i);
    dragFrom = null;
    dragOver = null;
  }
  function onDragEnd() {
    dragFrom = null;
    dragOver = null;
  }

  let open = $state(true);

  // ── Adding: an hour and a word, Enter. The hour places it, once. ───────
  let aClock = $state('');
  let aWord = $state('');
  let aBad = $state(false);

  function add(e: SubmitEvent) {
    e.preventDefault();
    const clock = parseClock(aClock);
    const named = namedSlot(aWord, null, known);
    aBad = clock === null;
    if (!clock || !named || waiting) return;
    const at = instantFor(dayIso, clock, tz, order, { kind: named.kind });
    if (!at) {
      aBad = true;
      return;
    }
    const slot: ScheduleSlotInput = { ...named, at, ends_at: null, notes: null, ...(isMeal(named.kind) ? placeOf(aPlace) : {}) };
    if (write(placeByTime(order, slot))) {
      aClock = '';
      aWord = '';
      aPlace = '';
      adding = false;
    }
  }
  async function openAdd() {
    adding = true;
    await tick();
    listEl?.querySelector<HTMLInputElement>('.hours__row--add input')?.focus();
  }

  // ── Editing one moment: the row becomes its form, in its place. ────────
  let editing = $state<number | null>(null);
  let eClock = $state('');
  let eEnd = $state('');
  let eWord = $state('');
  let eNotes = $state('');
  let eBad = $state(false);

  function startEdit(i: number) {
    wake();
    const s = order[i];
    editing = i;
    eClock = clockText(s.at, tz);
    eEnd = s.ends_at ? clockText(s.ends_at, tz) : '';
    eWord = slotWord(s, kindWord);
    eNotes = s.notes ?? '';
    ePlace = whereOf(s) ?? '';
    eBad = false;
  }

  /* Focus a specific slot when opened from a Hoy timeline row (`focusSlot`). */
  let focusedSlotKey = '';
  $effect(() => {
    const want = focusSlot?.replace(/^slot:/, '') ?? '';
    if (!want || want === focusedSlotKey || order.length === 0) return;
    const idx = order.findIndex((s) => s.id === want || s.kind === want);
    if (idx < 0) return;
    focusedSlotKey = want;
    if (canEdit) startEdit(idx);
    void tick().then(() => {
      listEl?.querySelector<HTMLElement>(`[data-index="${idx}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  });

  /* Tapping the big header hour (`21h` or `12h · 20h30`) edits a `start` slot in place, cycling when there are multiple shows. */
  let seenStartNonce = 0;
  let startCyclePos = -1;
  $effect(() => {
    if (!editStartNonce || editStartNonce === seenStartNonce) return;
    seenStartNonce = editStartNonce;
    if (!canEdit) return;
    wake();
    const startIndices = order.map((s, i) => (s.kind === 'start' ? i : -1)).filter((i) => i >= 0);
    if (startIndices.length > 0) {
      startCyclePos = (startCyclePos + 1) % startIndices.length;
      const idx = startIndices[startCyclePos]!;
      startEdit(idx);
      void tick().then(() => {
        listEl?.querySelector<HTMLElement>(`[data-index="${idx}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    } else {
      const askInput = rootEl?.querySelector<HTMLInputElement>('[data-testid="ro-ask-time"] input');
      if (askInput) {
        askInput.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        askInput.focus();
      } else {
        aWord = kindWord('start');
        void openAdd();
      }
    }
  });

  function cancelEdit() {
    editing = null;
  }

  function commitEdit(e: SubmitEvent) {
    e.preventDefault();
    if (editing === null || waiting) return;
    const i = editing;
    const prev = order[i];
    const clock = parseClock(eClock);
    const endClock = eEnd.trim() ? parseClock(eEnd) : null;
    const named = namedSlot(eWord, prev.kind, known);
    eBad = clock === null || (eEnd.trim() !== '' && endClock === null);
    if (eBad || !clock || !named) return;
    // An untouched hour keeps its instant (a 1h30 that already ran past
    // midnight stays tomorrow); a new hour is read on the day, like a new
    // moment. Either way the moment KEEPS ITS PLACE: the order is the hand's.
    const unchanged = parseClock(clockText(prev.at, tz));
    const same = unchanged !== null && unchanged.h === clock.h && unchanged.m === clock.m;
    const prevDay = dayOf(prev.at, tz);
    const keepMorningDay = unchanged !== null && unchanged.h < 6 && prevDay === dayIso && clock.h < 6 ? dayIso : null;
    const others = order.filter((_, j) => j !== i);
    const at = same ? prev.at : instantFor(dayIso, clock, tz, others, { kind: named.kind, keepDay: keepMorningDay });
    if (!at) {
      eBad = true;
      return;
    }
    const ends_at = endClock ? endFor(at, endClock, tz) : null;
    // A meal keeps its place when the field still says it; another kind has none.
    const place = !isMeal(named.kind)
      ? { place_id: null, address: null }
      : ePlace.trim() === (whereOf(prev) ?? '')
        ? { place_id: prev.place_id ?? null, address: prev.address ?? null }
        : placeOf(ePlace);
    const slot: ScheduleSlotInput = { ...prev, ...named, at, ends_at, notes: eNotes.trim() || null, ...place };
    const next = order.map((s, j) => (j === i ? slot : s));
    if (write(next)) editing = null;
  }

  function remove() {
    if (editing === null || waiting) return;
    const i = editing;
    if (write(order.filter((_, j) => j !== i))) editing = null;
  }

  function onEditKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelEdit();
    }
  }

  function onAddKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && stops) {
      e.preventDefault();
      e.stopPropagation();
      adding = false;
      aBad = false;
    }
  }

  /** Focus the first field of a row the moment it becomes a form. */
  function focusFirst(node: HTMLElement) {
    node.querySelector<HTMLInputElement>('input')?.select();
  }

  /* WHERE A MEAL IS (ADR-308): a lunch or a dinner points at a place, a
     company place or a loose address. The row says it («Cena · Le
     Bibent»); the form asks for it only on a meal, offering the company's
     places of here (the order's venue and city). A company place's name
     follows its RLS: a guest of the bolo reads «Cena» alone. */
  let placeIds = $derived([...new Set(order.map((s) => s.place_id).filter((x): x is string => Boolean(x)))]);
  const namesQuery = createQuery(ownedStore(() => placesByIdQuery(placeIds, locale)));
  let placeById = $derived(new Map(($namesQuery.data?.items ?? []).map((p) => [p.id, p] as const)));
  function whereOf(s: Pick<ScheduleSlotInput, 'place_id' | 'address'>): string | null {
    if (s.place_id) {
      const p = placeById.get(s.place_id);
      return p ? placeName(p, seenNames.map) : null;
    }
    return s.address ?? null;
  }
  let here = $derived($feed.data?.here ?? null);
  let hereCtx = $derived<PlaceContext>({ venueIds: here?.venue_id ? [here.venue_id] : [], cities: here?.city ? [here.city] : [] });
  let aPlace = $state('');
  let ePlace = $state('');
  let aMeal = $derived(isMeal(namedSlot(aWord, null, known)?.kind));
  let eMeal = $derived(editing !== null && isMeal(namedSlot(eWord, order[editing]?.kind ?? null, known)?.kind));
  const hereQuery = createQuery(
    ownedStore(() => companyPlacesQuery(here ? [here.workspace_id] : [], locale, hereCtx, canEdit && (aMeal || eMeal))),
  );
  let herePlaces = $derived(
    placesFor(($hereQuery.data?.items ?? []) as CompanyPlace[], hereCtx)
      .filter((p) => p.kind !== 'avoid')
      .map((p) => ({ id: p.id, name: placeName(p, seenNames.map) }))
      .filter((p): p is { id: string; name: string } => Boolean(p.name)),
  );
  /** What was typed as the place: one of the company's places by its name, else a loose address. */
  function placeOf(typed: string): { place_id: string | null; address: string | null } {
    const text = typed.trim().replace(/\s+/g, ' ').slice(0, 300);
    if (!text) return { place_id: null, address: null };
    const hit = herePlaces.find((p) => normPlace(p.name) === normPlace(text));
    return hit ? { place_id: hit.id, address: null } : { place_id: null, address: text };
  }

  let listId = $derived(`ro-words-${id}`);
  let placesListId = $derived(`ro-places-${id}`);
  let lidWord = $derived(
    title ?? (name ? `${t('planner.ro_title', locale)} · ${name}` : t('planner.ro_title', locale)),
  );

  // ── The stops (placing `stops`, ADR-213) ─────────────────────────────
  let hasStart = $derived(order.some((s) => s.kind === 'start'));
  /** The show's dashed stop only while no row is the show. */
  let shown = $derived(extras.filter((e) => e.kind !== 'show' || !hasStart));
  let items = $derived<StopItem[]>(
    stops ? weaveStops(order, shown) : order.map((_, index) => ({ type: 'row' as const, index })),
  );
  /** Where each fact hangs, by the kinds the day has (`hangPlaces`). */
  let hangAt = $derived.by(() => {
    const out = new Map<HangAt, Snippet[]>();
    if (!stops) return out;
    const places = hangPlaces(
      order.map((s) => s.kind),
      shown.some((e) => e.kind === 'arrive'),
    );
    for (const [what, at] of [
      ['address', places.address],
      ['contact', places.contact],
    ] as const) {
      const snippet = hangs[what];
      if (snippet) out.set(at, [...(out.get(at) ?? []), snippet]);
    }
    return out;
  });
  /** The rows that carry a hang: the first of each kind. */
  let hangRow = $derived.by(() => {
    const at = new Map<number, Snippet[]>();
    for (const k of ['load_in', 'start'] as const) {
      const list = hangAt.get(k);
      const i = order.findIndex((s) => s.kind === k);
      if (list && i >= 0) at.set(i, list);
    }
    return at;
  });
  /** The extras that carry a hang: the last arrival, the show's dashed stop. */
  function extraHangs(stop: ExtraStop): Snippet[] {
    if (stop.kind === 'show') return hangAt.get('show') ?? [];
    if (stop.kind === 'arrive') {
      const last = shown.filter((e) => e.kind === 'arrive').at(-1);
      return last?.key === stop.key ? (hangAt.get('arrive') ?? []) : [];
    }
    return [];
  }
  /** No moment has an hour yet: the line is dotted and the card asks for one. */
  let noHours = $derived(stops && order.length === 0);
  let canAsk = $derived(stops && canEdit && target === 'performance');

  // «Pon la hora de la función»: one hour, the show's, written as its row.
  /** The hour proposed on the card: written, so the button is always ready. */
  const SHOW_CLOCK = '20h30';
  let sClock = $state(SHOW_CLOCK);
  let sBad = $state(false);
  /** `stops`: the last stop's form is closed until it is asked for. */
  let adding = $state(false);
  function putShow(e: SubmitEvent) {
    e.preventDefault();
    const clock = parseClock(sClock);
    sBad = clock === null;
    if (!clock || waiting) return;
    const at = instantFor(dayIso, clock, tz, order, { kind: 'start' });
    if (!at) {
      sBad = true;
      return;
    }
    if (write(placeByTime(order, { kind: 'start', label: null, at, ends_at: null, notes: null }))) sClock = SHOW_CLOCK;
  }

  // «Rellenar el día» (ADR-213, an exception to ADR-090 by the person's
  // touch only): the moments the day lacks, each with its proposed hour,
  // editable before anything is written.
  let offer = $derived(canAsk && hasStart ? templateFor(order.map((s) => s.kind)) : []);
  let fillOpen = $state(false);
  let fillDismissed = $state(false);
  let fillClocks = $state<Record<string, string>>({});
  let fillBad = $state(false);
  type GhostOffer = { kind: string; at: string; clock: string; label: string };
  let startSlot = $derived(order.find((s) => s.kind === 'start') ?? null);
  let lastStartSlot = $derived(order.findLast((s) => s.kind === 'start') ?? startSlot);
  function anchorForTemplate(offset: number): ScheduleSlotInput | null {
    return offset >= 0 ? lastStartSlot : startSlot;
  }
  let ghostOffers = $derived.by<GhostOffer[]>(() => {
    if (!onFocus || !startSlot || offer.length === 0 || fillDismissed || fillOpen) return [];
    return offer.map((m) => {
      const anchor = anchorForTemplate(m.offset) ?? startSlot;
      const at = templateAt(anchor.at, m);
      return { kind: m.kind, at, clock: clockText(at, tz), label: kindWord(m.kind) };
    });
  });
  let ghostBefore = $derived(
    startSlot ? ghostOffers.filter((g) => Date.parse(g.at) < Date.parse(startSlot.at)) : [],
  );
  let ghostAfter = $derived(
    lastStartSlot ? ghostOffers.filter((g) => Date.parse(g.at) >= Date.parse(lastStartSlot.at)) : [],
  );
  let firstNightKey = $derived(
    items.find((it) => it.type === 'extra' && it.stop.kind === 'night')?.type === 'extra'
      ? (items.find((it) => it.type === 'extra' && it.stop.kind === 'night') as { type: 'extra'; stop: ExtraStop }).stop.key
      : null,
  );
  function acceptOffer() {
    if (waiting || ghostOffers.length === 0) return;
    write(
      fillDay(
        order,
        ghostOffers.map((g) => ({ kind: g.kind, at: g.at })),
        placeByTime,
      ),
    );
  }
  function openFill() {
    if (!startSlot) return;
    fillClocks = Object.fromEntries(
      offer.map((m) => {
        const anchor = anchorForTemplate(m.offset) ?? startSlot;
        return [m.kind, clockText(templateAt(anchor.at, m), tz)];
      }),
    );
    fillBad = false;
    fillOpen = true;
  }
  function doFill(e: SubmitEvent) {
    e.preventDefault();
    if (waiting || !startSlot) return;
    const moments: { kind: string; at: string }[] = [];
    // By kind, not by place: another hand may have written one of them
    // meanwhile, and the offer shrinks under the open form.
    for (const m of offer) {
      const anchor = anchorForTemplate(m.offset) ?? startSlot;
      const clock = parseClock(fillClocks[m.kind] ?? '');
      const at = clock ? templateClockAt(templateAt(anchor.at, m), clock, tz) : null;
      if (!at) {
        fillBad = true;
        return;
      }
      moments.push({ kind: m.kind, at });
    }
    if (write(fillDay(order, moments, placeByTime))) fillOpen = false;
  }

</script>

{#snippet quietAdd(foot = false)}
  {#if canEdit && stops && !adding && foot === addAtFoot}
    <span class="hours__row--add ro__add">
      <button
        type="button"
        class="ro__add-open"
        data-testid="ro-add-open"
        aria-label={t('pass.add_moment', locale).replace(/^\+\s*/, '')}
        title={t('pass.add_moment', locale).replace(/^\+\s*/, '')}
        disabled={waiting}
        onclick={openAdd}>+ {t('prep.add', locale)}</button
      >
    </span>
  {/if}
{/snippet}

<!-- Empty and not yours to write: no lid (ADR-154). While it loads, or when
     the read fails, it is drawn, so an editor's lid does not jump in. -->
{#if canEdit || order.length > 0 || $feed.isPending || $feed.isError || (stops && shown.length > 0)}
<section bind:this={rootEl} class="hours" class:ro--stops={stops} class:ro--focus={onFocus} class:ro--open={noHours} aria-busy={$feed.isPending} data-placing={placing}>
  {#if stops && !onFocus}
    <!-- On the record the day is not a section with a lid: a word, and the
         line right under it (the drawing's «El día, parada a parada»). -->
    <div class="ro__bar">
      <h2 class="block-title block-title--s ro__label">{lidWord}</h2>
      {@render quietAdd()}
    </div>
  {:else if !stops}
    <button type="button" class="lid" aria-expanded={open} onclick={() => (open = !open)}>
      <span class="lid__w">{lidWord}</span>
      <span class="lid__n"
        >{order.length === 0 ? t('planner.lid_empty', locale) : order.length}<span class="lid__sign" aria-hidden="true">{open ? '▴' : '▾'}</span></span
      >
    </button>
  {/if}

  {#if open || stops}
    <datalist id={listId}>
      {#each offered as [k, w] (k)}<option value={w}></option>{/each}
    </datalist>
    <datalist id={placesListId}>
      {#each herePlaces as p (p.id)}<option value={p.name}></option>{/each}
    </datalist>

    {#if canEdit && !live && pending.length > 0 && slow}
      <!-- P4: kept on this device, written when the doc arrives. -->
      <p class="ro__zone" role="status" data-testid="ro-queued">{t('pass.saved_on_return', locale)}</p>
    {:else if live && connection === 'offline'}
      <!-- Written offline is still written: the doc syncs on reconnect. -->
      <p class="ro__zone" role="status">{t('perf.notes_offline', locale)}</p>
    {/if}
    {#if viewerTz && order.some((s) => viewerClock(s.at))}
      <!-- Said once, not on every row: whose clock the hours are, and that
           the small one under each is the reader's. -->
      <p class="ro__zone">{t('planner.ro_zones', locale, { tz, yours: viewerTz })}</p>
    {/if}
    {#if canAsk && !hasStart && !$feed.isPending}
      {#if onFocus && canEdit && !adding}
        <div class="ro__bar ro__bar--focus">
          <span class="ro__kicker">{t('planner.ro_title', locale)}</span>
          {@render quietAdd()}
        </div>
      {/if}
      <!-- Sin horas (ADR-213): the card asks for ONE hour, the show's. -->
      <form class="ro__ask" onsubmit={putShow} data-testid="ro-ask-time">
        <p class="ro__ask-title">{t('pass.ask_time', locale)}</p>
        <p class="ro__ask-body">{t('pass.ask_time_body', locale)}</p>
        <span class="ro__ask-row">
          <input
            class="hours__in hours__in--clock"
            aria-label={t('pass.show_time', locale)}
            aria-invalid={sBad}
            placeholder="20h30"
            inputmode="numeric"
            autocomplete="off"
            bind:value={sClock}
            disabled={waiting}
          />
          <button type="submit" class="ro__ask-go" disabled={waiting}>{t('pass.put_time', locale)}</button>
        </span>
        {#if sBad}<span class="hours__hint" role="status">{t('planner.ro_bad_clock', locale)}</span>{/if}
      </form>
    {:else if offer.length > 0 && !fillDismissed}
      <!-- «Rellenar el día»: proposed, never written until pressed. -->
      {#if fillOpen}
        {#if onFocus && canEdit && !adding}
          <div class="ro__bar ro__bar--focus">
            <span class="ro__kicker">{t('planner.ro_title', locale)}</span>
            {@render quietAdd()}
          </div>
        {/if}
        <form class="ro__ask" onsubmit={doFill} data-testid="ro-fill">
          <p class="ro__ask-body">{t('pass.fill_body', locale)}</p>
          <span class="ro__fill">
            {#each offer as m (m.kind)}
              <label class="ro__fill-one">
                <span class="ro__fill-w">{kindWord(m.kind)}</span>
                <input
                  class="hours__in hours__in--clock"
                  aria-invalid={fillBad}
                  inputmode="numeric"
                  autocomplete="off"
                  bind:value={fillClocks[m.kind]}
                  disabled={waiting}
                />
              </label>
            {/each}
          </span>
          <span class="ro__ask-row">
            <button type="submit" class="ro__ask-go" disabled={waiting}>{t('pass.fill', locale)}</button>
            <button type="button" class="hours__act" onclick={() => (fillOpen = false)}>{t('planner.ro_cancel', locale)}</button>
          </span>
          {#if fillBad}<span class="hours__hint" role="status">{t('planner.ro_bad_clock', locale)}</span>{/if}
        </form>
      {:else if onFocus && ghostOffers.length > 0}
        <div class="ro__bar ro__bar--focus">
          <span class="ro__kicker">{t('planner.ro_title', locale)}</span>
          <span class="ro__bar-acts">
            <Proposal
              what={ghostOffers.map((g) => `${g.label} ${g.clock}`).join(', ')}
              {locale}
              tone="focus"
              data-testid="ro-fill-open"
              disabled={waiting}
              onclick={acceptOffer}>{ghostOffers.map((g) => g.clock).join(' · ')}</Proposal
            >
            {@render quietAdd()}
          </span>
        </div>
      {:else}
        <div class="ro__bar ro__bar--offer">
          <span class="ro__offer">
            <button type="button" class="ro__ask-go ro__ask-go--quiet" onclick={openFill} data-testid="ro-fill-open"
              >{t('pass.fill', locale)}</button
            >
            <button type="button" class="ro__offer-no" onclick={() => (fillDismissed = true)}
              >{t('pass.fill_not_now', locale)}</button
            >
          </span>
        </div>
      {/if}
    {:else if onFocus && stops && (order.length > 0 || shown.length > 0 || canEdit)}
      <div class="ro__bar ro__bar--focus">
        <span class="ro__kicker">{t('planner.ro_title', locale)}</span>
        {@render quietAdd()}
      </div>
    {/if}
    {#if bookendTop}
      <div class="ro__bookend ro__bookend--top">{@render bookendTop()}</div>
    {/if}
    <ol class="hours__list" bind:this={listEl}>
      {#each ghostBefore as g (g.kind)}
        <li class="hours__row ro__ghost" data-ghost={g.kind}>
          <button type="button" class="hours__line ro__ghost-line" disabled={waiting} onclick={acceptOffer}>
            <span class="hours__at">{g.clock}</span>
            <span class="hours__body"><span class="hours__w">{g.label}</span></span>
          </button>
        </li>
      {/each}
      {#each items as item, pos (item.type === 'row' ? (order[item.index]?.id ?? `row-${item.index}`) : `x-${item.stop.key}`)}
        {#if item.type === 'extra' && item.stop.key === firstNightKey}
          {#each ghostAfter as g (g.kind)}
            <li class="hours__row ro__ghost" data-ghost={g.kind}>
              <button type="button" class="hours__line ro__ghost-line" disabled={waiting} onclick={acceptOffer}>
                <span class="hours__at">{g.clock}</span>
                <span class="hours__body"><span class="hours__w">{g.label}</span></span>
              </button>
            </li>
          {/each}
        {/if}
        {#if item.type === 'extra'}
          <li class="hours__row ro__extra" class:ro__past={itemPast(pos, item)} data-stop={item.stop.kind}>
            <div class="ro__xline">
              <span class="hours__at"
                >{#if item.stop.at}{clockText(item.stop.at, tz)}{:else if item.stop.kind === 'night'}{t('pass.night', locale)}{:else}–{/if}</span
              >
              <span class="hours__body">{@render extra?.(item.stop)}</span>
            </div>
            {#if extraHangs(item.stop).length > 0}
              <div class="ro__hang">{#each extraHangs(item.stop) as h, k (k)}{@render h()}{/each}</div>
            {/if}
          </li>
        {:else}
        {@const i = item.index}
        {@const s = order[i]}
        {@const tomorrow = dayOf(s.at, tz) !== dayIso}
        {@const alt = viewerClock(s.at)}
        {@const off = outOfTime(order, i)}
        {@const where = isMeal(s.kind) ? whereOf(s) : null}
        {#if editing === i}
          <li class="hours__row hours__row--edit" data-index={i}>
            <form class="hours__form" onsubmit={commitEdit} use:focusFirst>
              <span class="hours__at hours__at--edit">
                <input
                  class="hours__in hours__in--clock"
                  aria-label={t('planner.ro_clock', locale)}
                  aria-invalid={eBad}
                  placeholder="20h30"
                  inputmode="numeric"
                  autocomplete="off"
                  bind:value={eClock}
                  onkeydown={onEditKey}
                  disabled={waiting}
                />
                <span class="hours__dash" aria-hidden="true">–</span>
                <input
                  class="hours__in hours__in--clock"
                  aria-label={t('planner.ro_until', locale)}
                  placeholder={t('planner.ro_until', locale)}
                  inputmode="numeric"
                  autocomplete="off"
                  bind:value={eEnd}
                  onkeydown={onEditKey}
                  disabled={waiting}
                />
              </span>
              <span class="hours__body">
                <input
                  class="hours__in hours__in--word"
                  aria-label={t('planner.ro_moment', locale)}
                  placeholder={t('planner.ro_moment_ph', locale)}
                  list={listId}
                  autocomplete="off"
                  bind:value={eWord}
                  onkeydown={onEditKey}
                  disabled={waiting}
                />
                {#if eMeal}
                  <input
                    class="hours__in hours__in--notes"
                    aria-label={t('planner.ro_place', locale)}
                    placeholder={t('planner.ro_place_ph', locale)}
                    list={placesListId}
                    autocomplete="off"
                    maxlength="300"
                    bind:value={ePlace}
                    onkeydown={onEditKey}
                    disabled={waiting}
                    data-testid="ro-place"
                  />
                  {#if onEat}
                    <button
                      type="button"
                      class="hours__act ro__eat-btn"
                      onclick={() => onEat(order[i]?.kind === 'dinner' ? 'dinner' : 'lunch', order[i]?.at)}
                      data-testid="ro-find-eat"
                    >{t('ficha.find_eat', locale)} ›</button>
                  {/if}
                {/if}
                <input
                  class="hours__in hours__in--notes"
                  aria-label={t('planner.ro_notes', locale)}
                  placeholder={t('planner.ro_notes_ph', locale)}
                  autocomplete="off"
                  bind:value={eNotes}
                  onkeydown={onEditKey}
                  disabled={waiting}
                />
              </span>
              <span class="hours__acts">
                <button type="submit" class="hours__act" disabled={waiting}>{t('planner.ro_save', locale)}</button>
                <button type="button" class="hours__act" onclick={cancelEdit} disabled={waiting}
                  >{t('planner.ro_cancel', locale)}</button
                >
                <button
                  type="button"
                  class="hours__act hours__act--quiet ro__act--move"
                  onclick={() => move(i, i - 1, 'edit')}
                  disabled={unsynced || i === 0}>{t('planner.ro_up', locale)}</button
                >
                <button
                  type="button"
                  class="hours__act hours__act--quiet"
                  onclick={() => move(i, i + 1, 'edit')}
                  disabled={unsynced || i === order.length - 1}>{t('planner.ro_down', locale)}</button
                >
                <button type="button" class="hours__act hours__act--quiet" onclick={remove} disabled={waiting}
                  >{t('planner.ro_remove', locale)}</button
                >
              </span>
            </form>
          </li>
        {:else}
          <li
            class="hours__row"
            class:ro__show={showMarked && s.kind === 'start'}
            class:ro__next={i === nextIndex}
            class:ro__past={itemPast(pos, item)}
            class:ro__now={liveNow?.current === i}
            class:ro__soon={liveNow?.next === i}
            style:--ro-fill={liveNow?.current === i && liveNow.fill !== null ? liveNow.fill : undefined}
            aria-current={liveNow?.current === i || i === nextIndex ? 'time' : undefined}
            class:ro__row--drop={dragOver === i && dragFrom !== null && dragFrom !== i}
            class:ro__row--dragging={dragFrom === i}
            data-index={i}
            data-kind={s.kind ?? undefined}
            draggable={canEdit && !unsynced}
            ondragstart={(e) => onDragStart(e, i)}
            ondragover={(e) => onDragOver(e, i)}
            ondrop={(e) => onDrop(e, i)}
            ondragend={onDragEnd}
          >
            <svelte:element
              this={canEdit ? 'button' : 'div'}
              class="hours__line"
              {...canEdit
                ? {
                    type: 'button',
                    'aria-label': t('planner.ro_edit', locale, { moment: slotWord(s, kindWord) }),
                    'aria-keyshortcuts': 'Alt+ArrowUp Alt+ArrowDown',
                    onclick: () => startEdit(i),
                    onkeydown: (e: KeyboardEvent) => onLineKey(e, i),
                  }
                : {}}
            >
              <span class="hours__at" class:ro__at--off={off} title={off ? t('planner.ro_out_of_time', locale) : undefined}
                >{clockText(s.at, tz)}{#if tomorrow}<sup
                    class="hours__plus"
                    title={t('planner.ro_next_day', locale)}>+1</sup
                  >{/if}{#if s.ends_at}<span class="hours__end">–{clockText(s.ends_at, tz)}</span>{/if}{#if alt}<span
                    class="ro__alt"
                    title={t('planner.ro_yours', locale)}>{alt}</span
                  >{/if}</span
              >
              <span class="hours__body">
                {#if liveNow?.current === i}<span class="ro__cue" data-testid="ro-now">{t('ficha.now', locale)}</span
                  >{:else if liveNow?.next === i && liveNow.minutes !== null}<span
                    class="ro__cue ro__cue--soon"
                    class:ro__cue--urgent={soonAmber}
                    data-testid="ro-soon">{inWords(liveNow.minutes)}</span
                  >{/if}
                <span class="hours__w" class:ro__w--show={showMarked && s.kind === 'start'}
                  >{slotWord(s, kindWord)}{#if where}{' · '}{where}{/if}</span
                >
                {#if s.notes}<span class="hours__n">{s.notes}</span>{/if}
              </span>
              {#if canEdit && !unsynced}<span class="ro__grip" aria-hidden="true"></span>{/if}
            </svelte:element>
            {#if liveNow?.current === i && liveNow.fill !== null}<span class="ro__fill" aria-hidden="true"></span>{/if}
            {#if hangRow.get(i)}
              <div class="ro__hang">{#each hangRow.get(i) ?? [] as h, k (k)}{@render h()}{/each}</div>
            {/if}
          </li>
        {/if}
        {/if}
      {/each}

      {#if canEdit && (adding || !stops)}
        <li class="hours__row hours__row--add">
          <form class="hours__form" onsubmit={add}>
            <span class="hours__at hours__at--edit">
              <input
                class="hours__in hours__in--clock"
                aria-label={t('planner.ro_clock', locale)}
                aria-invalid={aBad}
                placeholder="20h30"
                inputmode="numeric"
                autocomplete="off"
                bind:value={aClock}
                onkeydown={onAddKey}
                disabled={waiting}
              />
              {#if isToday}
                <button
                  type="button"
                  class="hours__act hours__act--quiet"
                  onclick={() => {
                    aClock = clockText(new Date().toISOString(), tz);
                    aBad = false;
                  }}>{t('planner.ro_now', locale)}</button
                >
              {/if}
            </span>
            <span class="hours__body">
              <input
                class="hours__in hours__in--word"
                aria-label={t('planner.ro_moment', locale)}
                placeholder={t('planner.ro_moment_ph', locale)}
                list={listId}
                autocomplete="off"
                bind:value={aWord}
                onkeydown={onAddKey}
                disabled={waiting}
              />
              {#if stops}
                <span class="ro__kind-picks" role="group" aria-label={t('planner.ro_moment', locale)}>
                  {#each offered as [k, w] (k)}
                    <button
                      type="button"
                      class="ro__kind-pick"
                      class:ro__kind-pick--on={aWord.trim().toLowerCase() === w.toLowerCase()}
                      disabled={waiting}
                      onclick={() => (aWord = w)}
                    >{w}</button>
                  {/each}
                </span>
              {/if}
              {#if aMeal}
                <input
                  class="hours__in hours__in--notes"
                  aria-label={t('planner.ro_place', locale)}
                  placeholder={t('planner.ro_place_ph', locale)}
                  list={placesListId}
                  autocomplete="off"
                  maxlength="300"
                  bind:value={aPlace}
                  onkeydown={onAddKey}
                  disabled={waiting}
                  data-testid="ro-add-place"
                />
              {/if}
            </span>
            <span class="hours__acts">
              <button
                type="submit"
                class="hours__act"
                disabled={waiting || !aClock.trim() || !aWord.trim()}>{t('planner.ro_add', locale)}</button
              >
              {#if stops}
                <button
                  type="button"
                  class="hours__act hours__act--quiet"
                  onclick={() => {
                    adding = false;
                    aBad = false;
                  }}
                  disabled={waiting}>{t('planner.ro_cancel', locale)}</button
                >
              {/if}
            </span>
          </form>
        </li>
      {:else if !canEdit && order.length === 0 && !$feed.isPending && !stops}
        <li class="hours__row hours__row--empty">{t('planner.ro_empty', locale)}</li>
      {/if}
      {#if !firstNightKey}
        {#each ghostAfter as g (g.kind)}
          <li class="hours__row ro__ghost" data-ghost={g.kind}>
            <button type="button" class="hours__line ro__ghost-line" disabled={waiting} onclick={acceptOffer}>
              <span class="hours__at">{g.clock}</span>
              <span class="hours__body"><span class="hours__w">{g.label}</span></span>
            </button>
          </li>
        {/each}
      {/if}
    </ol>
    {#if addAtFoot && canEdit && !adding}
      <!-- ADR-344 § 7 + ADR-348: «+ Añadir» at the foot of the plan, beside «+ Añadir vuelta». -->
      <div class="ro__foot">
        {#if bookendBottom}<div class="ro__bookend">{@render bookendBottom()}</div>{/if}
        {@render quietAdd(true)}
      </div>
    {:else if bookendBottom}
      <div class="ro__bookend ro__bookend--bottom">{@render bookendBottom()}</div>
    {/if}
    {#if aBad}<p class="hours__hint" role="status">{t('planner.ro_bad_clock', locale)}</p>{/if}
    {#if eBad}<p class="hours__hint" role="status">{t('planner.ro_bad_clock', locale)}</p>{/if}
  {/if}
</section>
{/if}

<style>
  @layer components {
    /* The list itself (columns, rows, fields, verbs) lives in
       `styles/hours.css`, shared with the travel stages. Only what is the
       running order's own stays here. */
    /* The show is why the day exists: the serif, the strip's full ink. */
    .ro__w--show {
      font-family: var(--font-display);
      font-size: var(--text-m);
    }
    /* The reader's own hour, when it is another (D-PRE-10): a gloss under
       the hour, never beside it, so the column keeps its width. */
    .ro__alt {
      display: block;
      font-size: var(--text-xs);
      color: var(--text-faint);
    }
    /* The hand put it after a later hour: allowed, and said quietly. */
    .ro__at--off {
      font-style: italic;
      color: var(--text-muted);
    }
    /* Moving: the grip says a row can be dragged; the line shows where
       it lands. Alt+Up/Down does the same from the keyboard. */
    .ro__grip {
      align-self: center;
      justify-self: end;
      inline-size: var(--dot-m);
      block-size: 0.75rem;
      background: radial-gradient(circle, var(--text-faint) 1px, transparent 1.2px) 0 0 / 3px 3px;
      opacity: 0;
      cursor: grab;
      transition: opacity var(--duration-fast);
    }
    .hours__row:hover .ro__grip,
    .hours__line:focus-visible .ro__grip {
      opacity: 1;
    }
    .ro__row--dragging {
      opacity: 0.4;
    }
    .hours__row.ro__row--drop {
      border-block-start: var(--line-hairline) solid var(--text-muted);
    }
    .ro__zone {
      margin: var(--space-2xs) 0 0;
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-l);
      color: var(--text-faint);
    }
    @container (max-width: 30rem) {
      .ro__grip {
        display: none;
      }
    }

    /* ── STOPS (placing `stops`, ADR-213): the same rows on a line ───────
       The hour on the left, quiet and right-aligned; a dot on the line;
       what happens to the right. The line is the list's own background, a
       hairline at the dot's centre: solid while the day has hours, dotted
       while it has none. The show is the big stop. */
    .ro--stops {
      --stop-ink: var(--text-muted);
      --stop-line: var(--border-color-dark);
      /* Where the dot's centre sits, from the top of a row. */
      --stop-mid: calc(var(--space-xs) + 0.7em);
    }
    /* The line, row by row: a hairline in the moment's column (an absolute
       grid child takes its column as containing block), from the first
       dot to the last one. */
    .ro--stops .hours__row {
      position: relative;
    }
    /* The hour column is as wide as its widest hour at any width, so the
       line sits at the same place on a phone, in the vistazo on the right
       and on the page (ADR-216): the stops read as one column, never as a
       table with an empty margin on its left. */
    .ro--stops .hours__list {
      grid-template-columns: max-content minmax(0, 1fr) auto;
      column-gap: var(--space-s);
    }
    .ro--stops .hours__row::before {
      content: '';
      position: absolute;
      grid-column: 2 / 3;
      inset-block: 0;
      inset-inline-start: calc(0.3125rem - var(--line-hairline) / 2);
      inline-size: var(--line-hairline);
      background: var(--stop-line);
    }
    .ro--stops.ro--open .hours__row::before {
      background: repeating-linear-gradient(to bottom, var(--stop-line) 0 3px, transparent 3px 6px);
    }
    .ro--stops .hours__list > .hours__row:first-child::before {
      inset-block-start: var(--stop-mid);
    }
    .ro--stops .hours__list > .hours__row:not(.hours__row--add):last-child::before {
      inset-block-end: auto;
      block-size: var(--stop-mid);
    }
    .ro--stops .hours__list > .hours__row:only-child::before,
    .ro--stops .hours__row--add:not(.ro__add)::before {
      display: none;
    }
    .ro--stops .hours__row + .hours__row {
      border-block-start: 0;
    }
    .ro--stops .hours__at {
      justify-self: end;
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    /* An extra stop's line: the read row's columns, never a button. */
    .ro__xline {
      display: grid;
      grid-column: 1 / -1;
      grid-template-columns: subgrid;
      align-items: baseline;
      padding-block: var(--space-xs);
    }
    .ro--stops .hours__line > .hours__body,
    .ro--stops .ro__xline > .hours__body,
    .ro--stops .ro__hang {
      position: relative;
      padding-inline-start: 1.5rem;
    }
    .ro--stops .hours__line > .hours__body::before,
    .ro--stops .ro__xline > .hours__body::before {
      content: '';
      position: absolute;
      inset-inline-start: 0;
      inset-block-start: 0.34rem;
      inline-size: 0.625rem;
      block-size: 0.625rem;
      border: var(--line-hairline) solid var(--stop-ink);
      border-radius: var(--radius-50);
      background: var(--bg);
    }
    .ro--stops .ro__hang {
      grid-column: 2 / 3;
      display: grid;
      gap: var(--space-2xs);
      padding-block-end: var(--space-xs);
    }
    .ro--stops .ro__show .hours__at {
      font-weight: 600;
      color: var(--text-color);
    }
    .ro--stops .ro__show .hours__line > .hours__body::before,
    .ro--stops .ro__extra[data-stop='show'] .hours__body::before {
      inset-inline-start: -0.125rem;
      inset-block-start: 0.42rem;
      inline-size: 0.875rem;
      block-size: 0.875rem;
      border-color: var(--text-color);
      background: var(--text-color);
    }
    /* «Lo siguiente» (ADR-307 § 8): the hour in ink, the dot filled, the
       same size as the others; never the show's big dot. */
    .ro--stops .ro__next .hours__at {
      color: var(--text-color);
    }
    .ro--stops .ro__next .hours__line > .hours__body::before {
      border-color: var(--text-color);
      background: var(--text-color);
    }
    .ro--stops .ro__show .hours__w {
      font-family: var(--font-display);
      font-size: var(--text-l);
    }
    /* Top bar of the schedule: label or «Rellenar el día» on the start,
       quiet «+ Añadir» at the end so nothing hangs below the timeline. */
    .ro__bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-s);
      margin-block-end: var(--space-xs);
    }
    .ro__kicker {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-xl);
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .ro--focus .ro__kicker {
      color: var(--surface-focus-faint);
    }
    .ro__label {
      margin: 0;
    }
    .ro__add {
      display: inline-flex;
      margin: 0;
      margin-inline-start: auto;
    }
    .ro__add-open {
      appearance: none;
      display: inline-flex;
      align-items: center;
      min-block-size: var(--control-size-s);
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-size: var(--text-xs);
      color: var(--text-muted);
      white-space: nowrap;
      cursor: pointer;
      transition: color var(--transition);
    }
    .ro__add-open:hover {
      color: var(--text-color);
    }
    .ro__offer-no {
      appearance: none;
      display: inline-block;
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-size: var(--text-xs);
      color: var(--text-muted);
      cursor: pointer;
      transition: color var(--transition);
    }
    .ro__offer-no::first-letter {
      text-transform: uppercase;
    }
    .ro__offer-no:hover {
      color: var(--text-color);
    }
    .ro--focus .ro__offer-no {
      color: var(--surface-focus-muted);
    }
    .ro--focus .ro__offer-no:hover {
      color: var(--surface-focus-ink);
    }
    /* The night is a stop like the others (ADR-270): amber is the stub's, once, for what is missing. */

    /* The card that asks for the show's hour, and «Rellenar el día». */
    .ro__ask {
      display: grid;
      gap: var(--space-xs);
      margin-block: var(--space-s);
      padding: var(--space-m);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
    }
    .ro__ask-title {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--text-l);
      line-height: 1.2;
    }
    .ro__ask-body {
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .ro__ask-row {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-s) var(--space-m);
    }
    .ro__ask-go {
      min-block-size: var(--touch-target);
      padding: var(--space-xs) var(--space-m);
      border: var(--line-hairline) solid var(--text-color);
      border-radius: var(--btn-border-radius);
      background: var(--text-color);
      color: var(--bg);
      font: inherit;
      font-size: var(--text-s);
      font-weight: 500;
      cursor: pointer;
    }
    .ro__ask-go:disabled {
      opacity: 0.4;
      cursor: default;
    }
    .ro__ask-go--quiet {
      min-block-size: 0;
      padding: var(--space-2xs) var(--space-s);
      background: transparent;
      border-color: var(--border-color-dark);
      color: var(--text-color);
    }
    .ro__offer {
      display: inline-flex;
      align-items: center;
      gap: var(--space-s);
      margin: 0;
    }
    .ro__fill {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-s) var(--space-l);
    }
    .ro__fill-one {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-xs);
      font-size: var(--text-s);
    }
    .ro__fill-w {
      color: var(--text-muted);
    }

    /* DARK GROWN CARD SURFACE (`surface="focus"`): same Hoy v4 rail & 3-ink
       hierarchy inside `.ficha__card.on-focus`, with dark inline drawers. */
    .ro--focus {
      --stop-ink: var(--surface-focus-faint);
      --stop-line: var(--surface-focus-rule);
      gap: var(--space-xs);
      margin-block-start: var(--space-s);
      padding-block: var(--space-s) 0;
      padding-inline: 0;
      border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
      color: var(--surface-focus-ink);
    }
    .ro--focus .ro__bar {
      margin-block-end: var(--space-2xs);
    }
    .ro--focus .hours__row {
      border-block-end-color: transparent;
    }
    .ro--focus .hours__at {
      color: var(--surface-focus-muted);
    }
    .ro--focus .hours__w {
      color: var(--surface-focus-ink);
    }
    .ro--focus .hours__n,
    .ro--focus .ro__zone,
    .ro--focus .ro__ask-body,
    .ro--focus .ro__fill-w {
      color: var(--surface-focus-muted);
    }
    .ro--focus .hours__line:hover {
      background: var(--surface-focus-row-hover);
      border-radius: var(--btn-border-radius);
    }
    .ro--focus .hours__line > .hours__body::before,
    .ro--focus .ro__extra .hours__body::before {
      background: var(--surface-focus);
      border-color: var(--surface-focus-faint);
    }
    .ro--focus .ro__show .hours__at,
    .ro--focus .ro__next .hours__at {
      color: var(--surface-focus-ink);
    }
    .ro--focus .ro__show .hours__line > .hours__body::before,
    .ro--focus .ro__extra[data-stop='show'] .hours__body::before,
    .ro--focus .ro__next .hours__line > .hours__body::before {
      border-color: var(--surface-focus-ink);
      background: var(--surface-focus-ink);
    }
    /* Serene elevated dark card for the anchor show inside the dark Ficha spine. */
    .ro--focus .ro__show > .hours__line,
    .ro--focus .ro__extra[data-stop='show'] > .ro__xline {
      margin-block: var(--space-2xs);
      margin-inline: calc(-1 * var(--space-xs));
      padding-inline: var(--space-xs);
      border: var(--line-hairline) solid var(--surface-focus-rule);
      border-radius: var(--radius-m);
      background: color-mix(in oklch, var(--surface-focus-ink) 7%, transparent);
    }
    .ro--focus .ro__show .hours__line > .hours__body::before,
    .ro--focus .ro__extra[data-stop='show'] .hours__body::before {
      box-shadow: 0 0 0 var(--line) color-mix(in oklch, var(--surface-focus-ink) 14%, transparent);
    }
    /* THE STOP OF NOW (ADR-344), only in the ficha of a performance that is
       today. Gone by: the whole row in the faint ink, its links a step up so
       they still read as links (§ 2 asks for an underline too; the
       no-underline rule of 30-11 wins until Marco says otherwise). */
    .ro--focus .ro__past :is(.hours__at, .hours__end, .hours__w, .hours__n, .ro__alt),
    .ro--focus .ro__past :global(:is(.hours__body, .ro__hang) *) {
      color: var(--surface-focus-faint);
    }
    .ro--focus .ro__past :global(:is(.hours__body, .ro__hang) :is(a, button)) {
      color: var(--surface-focus-muted);
    }
    /* The word above a stop («Ahora», «en 20 min»): out of the flow, so the
       hour and the dot keep the name's line. */
    .ro--focus .ro__now,
    .ro--focus .ro__soon {
      --ro-cue: calc(var(--text-2xs) * 1.6 + var(--space-2xs));
    }
    .ro--focus .ro__now > .hours__line,
    .ro--focus .ro__soon > .hours__line {
      padding-block-start: calc(var(--space-s) + var(--ro-cue));
    }
    .ro__cue {
      position: absolute;
      inset-block-end: 100%;
      inset-inline-start: 1.5rem;
      margin-block-end: var(--space-2xs);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      line-height: 1.6;
      letter-spacing: var(--tracking-xl);
      text-transform: uppercase;
      white-space: nowrap;
      color: var(--surface-focus-muted);
    }
    .ro__cue--soon {
      letter-spacing: var(--mono-letter-spacing-loose);
    }
    .ro__cue--urgent {
      color: var(--signal-urgent);
      font-weight: var(--signal-urgent-weight);
    }
    /* Now, big: the name in the titles' letter a step under the ficha's
       title, the end of its range lit, the dot full and larger. */
    .ro--focus .ro__now > .hours__line {
      padding-block-end: var(--space-l);
    }
    .ro--focus .ro__now .hours__w {
      display: block;
      font-family: var(--font-display);
      font-size: var(--display-piece-now);
      line-height: 1.08;
      text-wrap: balance;
      color: var(--surface-focus-ink);
    }
    .ro--focus .ro__now .hours__at {
      color: var(--surface-focus-muted);
    }
    .ro--focus .ro__now .hours__end {
      color: var(--surface-focus-ink);
      font-weight: 600;
    }
    .ro--focus .ro__now .hours__line > .hours__body::before {
      z-index: 1;
      inset-inline-start: -0.125rem;
      inset-block-start: calc(var(--display-piece-now) * 0.54 - 0.4375rem);
      inline-size: 0.875rem;
      block-size: 0.875rem;
      border-color: var(--surface-focus-ink);
      background: var(--surface-focus-ink);
      box-shadow: 0 0 0 0.3rem color-mix(in oklch, var(--surface-focus-ink) 14%, transparent);
    }
    /* Its stretch of rail fills with the time gone by (`nowMark`). */
    .ro__fill {
      position: absolute;
      grid-column: 2 / 3;
      z-index: 1;
      inset-inline-start: calc(0.3125rem - var(--line) / 2);
      inset-block: calc(var(--space-s) + var(--ro-cue) + var(--display-piece-now) * 0.54 + 0.75rem) calc(-1 * var(--space-xs));
      inline-size: var(--line);
      border-radius: var(--line);
      background: linear-gradient(
        to bottom,
        var(--surface-focus-ink) 0 calc(var(--ro-fill, 0) * 100%),
        color-mix(in oklch, var(--surface-focus-ink) 22%, transparent) calc(var(--ro-fill, 0) * 100%) 100%
      );
    }
    /* Next: list size, bold, the dot a ring; no act beside it (ADR-344 § 4). */
    .ro--focus .ro__soon .hours__w,
    .ro--focus .ro__soon .hours__at {
      font-weight: 600;
      color: var(--surface-focus-ink);
    }
    .ro--focus .ro__soon .hours__line > .hours__body::before {
      border: var(--line) solid var(--surface-focus-ink);
      background: var(--surface-focus);
    }
    /* «+ Añadir» at the foot, at the end of the line of «+ Añadir vuelta». */
    .ro__foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-s);
      margin-block-start: var(--space-xs);
      padding-block-start: var(--space-xs);
      border-block-start: var(--line-hairline) solid color-mix(in oklch, var(--surface-focus-ink) 8%, transparent);
    }
    /* Ghost proposed schedule rows: whisper-quiet, neutral, never loud dashed boxes. */
    .ro--focus .ro__ghost::before {
      background: repeating-linear-gradient(to bottom, var(--surface-focus-rule) 0 2px, transparent 2px 5px);
    }
    .ro--focus .ro__ghost .hours__at,
    .ro--focus .ro__ghost .hours__w {
      color: var(--surface-focus-faint);
      opacity: 0.72;
    }
    .ro--focus .ro__ghost .hours__line > .hours__body::before {
      border-style: dotted;
      border-color: var(--surface-focus-faint);
      opacity: 0.65;
    }
    .ro--focus .ro__ghost-line:hover .hours__at,
    .ro--focus .ro__ghost-line:hover .hours__w {
      color: var(--surface-focus-muted);
      opacity: 1;
    }
    .ro__bar-acts {
      display: inline-flex;
      align-items: center;
      gap: var(--space-s);
      flex: none;
    }
    .ro__kind-picks {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2xs);
      margin-block-start: var(--space-2xs);
    }
    .ro__kind-pick {
      appearance: none;
      padding: var(--line) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-2xs);
      cursor: pointer;
      transition: background var(--transition), color var(--transition), border-color var(--transition);
    }
    .ro__kind-pick:hover:not(:disabled) {
      color: var(--heading-color);
      border-color: var(--border-color-dark);
    }
    .ro__kind-pick--on {
      background: var(--heading-color);
      border-color: var(--heading-color);
      color: var(--bg);
    }
    .ro--focus .ro__kind-pick {
      border-color: var(--surface-focus-rule);
      color: var(--surface-focus-muted);
    }
    .ro--focus .ro__kind-pick:hover:not(:disabled) {
      color: var(--surface-focus-ink);
      border-color: color-mix(in oklch, var(--surface-focus-ink) 28%, transparent);
    }
    .ro--focus .ro__kind-pick--on {
      background: var(--surface-focus-act-commit);
      border-color: var(--surface-focus-act-commit);
      color: var(--surface-focus-act-commit-ink);
    }
    /* Chronological travel & stay bookends above/below the timeline (no heavy boxes). */
    .ro__bookend {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-2xs);
      min-inline-size: 0;
      font-size: var(--text-xs);
      color: var(--surface-focus-faint);
    }
    .ro__bookend--top {
      padding-block-end: var(--space-2xs);
    }
    .ro__bookend--bottom {
      margin-block-start: var(--space-xs);
      padding-block-start: var(--space-xs);
      border-block-start: var(--line-hairline) solid color-mix(in oklch, var(--surface-focus-ink) 8%, transparent);
    }
    /* Hide vertical timeline rail on open edit/add form rows so it never cuts through inputs. */
    .ro--stops .hours__row--edit::before,
    .ro--stops .hours__row--add:not(.ro__add)::before {
      display: none;
    }
    .ro--focus .hours__row--edit,
    .ro--focus .hours__row--add:not(.ro__add) {
      display: block;
      grid-column: 1 / -1;
      margin-block: var(--space-xs);
      padding: var(--space-s) var(--space-m);
      border: var(--line-hairline) solid var(--surface-focus-rule);
      border-radius: var(--radius-m);
      background: var(--surface-focus-act);
    }
    .ro--focus .hours__row--edit .hours__form,
    .ro--focus .hours__row--add:not(.ro__add) .hours__form {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: var(--space-s) var(--space-m);
      align-items: baseline;
      padding: 0;
    }
    .ro--focus .hours__row--edit .hours__in--word,
    .ro--focus .hours__row--edit .hours__in--notes,
    .ro--focus .hours__row--add:not(.ro__add) .hours__in--word,
    .ro--focus .hours__row--add:not(.ro__add) .hours__in--notes {
      inline-size: 100%;
    }
    .ro--focus .hours__row--edit .hours__acts,
    .ro--focus .hours__row--add:not(.ro__add) .hours__acts {
      grid-column: 1 / -1;
      justify-content: flex-start;
      flex-wrap: wrap;
      gap: var(--space-s) var(--space-m);
      padding-block-start: var(--space-xs);
      border-block-start: var(--line-hairline) solid var(--surface-focus-rule);
    }
    .ro--focus .hours__in {
      color-scheme: dark;
      color: var(--surface-focus-ink);
      border-block-end-color: var(--surface-focus-rule);
    }
    .ro--focus .hours__in:focus {
      border-block-end-color: var(--surface-focus-ink);
    }
    .ro--focus .hours__in::placeholder {
      color: var(--surface-focus-faint);
    }
    .ro--focus .hours__act {
      color: var(--surface-focus-ink);
    }
    .ro--focus .hours__act--quiet {
      color: var(--surface-focus-muted);
    }
    .ro--focus .ro__add-open {
      color: var(--surface-focus-faint);
    }
    .ro--focus .ro__add-open:hover {
      color: var(--surface-focus-muted);
    }
    .ro--focus .ro__ask {
      border-color: var(--surface-focus-rule);
      background: var(--surface-focus-act);
    }
    .ro--focus .ro__ask-go {
      background: var(--surface-focus-act-commit);
      border-color: var(--surface-focus-act-commit);
      color: var(--surface-focus-act-commit-ink);
    }
    .ro--focus .ro__ask-go--quiet {
      background: transparent;
      border-color: var(--surface-focus-rule);
      color: var(--surface-focus-ink);
    }
    .ro__eat-btn {
      justify-self: start;
      margin-block-start: var(--space-2xs);
    }
  }
</style>
