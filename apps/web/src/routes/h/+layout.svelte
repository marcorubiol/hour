<script lang="ts">
  /**
   * App shell — Scope v2. Scope is PINS in a store, built from the frame's
   * one field (ADR-202 § 12: what is scoped is a tag inside it, the saved
   * scopes and the recents are the palette's first rows) and the ⌘K scope
   * builder — the manual pin UI (card chips, breadcrumb pin, ScopeStrip)
   * died 2026-07-17. Applying a scope from a non-lens surface lands on /h/today.
   * The top bar is the field · the sections (LensSwitcher, ADR-140, against
   * the right edge since the 20-10 amendment). The account menu and the
   * presence live at the foot of the rail. On a phone there is no rail: the
   * bar is one row, the clock with the date and calm (ADR-303); what you see,
   * the field with you at its end, and the «+» are the thumb's island over
   * the bar of sections at the foot (ADR-305, ADR-306). The clock is the way home: Hoy
   * (ADR-137, /h redirects).
   *
   * Settings stays a "mode" of the shell: when inside /settings a slim
   * <SettingsNav> aside returns, so the settings surface is unaffected.
   *
   * Creation lives here too (ADR-056): the three dialogs (line template
   * picker, project, space) are mounted once and opened via the creation
   * context from home cards, ⌘K actions and empty states.
   *
   * Preserved from the previous shell: auth gate, lens provider, realtime
   * + network presence, theme + DND account menu.
   * The selection store died with the sidebar (pins are the scope model).
   */

  import { page } from '$app/state';
  import { afterNavigate, goto, preloadCode, replaceState } from '$app/navigation';
  import { noteNavigation } from '$lib/back';
  import { env } from '$env/dynamic/public';
  import type { Snippet } from 'svelte';
  import { onDestroy, onMount, untrack } from 'svelte';
  import { ownedStore } from '$lib/owned-store.svelte';
  import SettingsNav from '$lib/components/SettingsNav.svelte';
  import PresenceBadge from '$lib/components/PresenceBadge.svelte';
  import BrandMark from '$lib/components/BrandMark.svelte';
  import AccountMenu from '$lib/components/shell/AccountMenu.svelte';
  import ShellField from '$lib/components/shell/ShellField.svelte';
  import ScopePicker from '$lib/components/shell/ScopePicker.svelte';
  import { companySpaces, defaultCreateSpace } from '$lib/scope-picker';
  import CalmMark from '$lib/components/shell/CalmMark.svelte';
  import HearMark from '$lib/components/shell/HearMark.svelte';
  import ClockFigures from '$lib/components/shell/ClockFigures.svelte';
  import PullRefresh from '$lib/components/shell/PullRefresh.svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { MOBILE_QUERY } from '$lib/breakpoints';
  import { isReservedWorkspaceSlug } from '$lib/reserved-slugs';
  import { appLocale, LOCALE_TAG, setTrade, setWorkspaceTrades, t, tradeOf } from '$lib/i18n';
  import { setSeasonStarts } from '$lib/season-start.svelte';
  import { provideLens, type Lens } from '$lib/stores/lens.svelte';
  import { lensesOnFor, lensHref, lensOn, routedLensOf, setLensesOn } from '$lib/lenses.svelte';
  import LensOff from '$lib/components/LensOff.svelte';
  import LensSwitcher from '$lib/components/LensSwitcher.svelte';
  import PeekHost from '$lib/components/peek/PeekHost.svelte';
  import { provideCalm } from '$lib/stores/calm.svelte';
  import { providePins, parsePin, type PinKind } from '$lib/stores/pins.svelte';
  import { provideScopeDoor, type ScopeDoor } from '$lib/scope-door';
  import { scopeUrlToWrite } from '$lib/scope-url';
  import { provideScopes, sameSet as scopesSameSet } from '$lib/stores/scopes.svelte';
  import { provideCreation } from '$lib/stores/creation.svelte';
  import { lazy } from '$lib/lazy.svelte';
  import { START_QUERY_KEY, startQueryOptions } from '$lib/first-day-query';
  import { bootDone } from '$lib/boot';
  import { SPACE_ASKED_KEY, signupSpace, spaceAsk, untouched } from '$lib/first-day';
  import { hasSeen } from '$lib/help';
  import { mutateJSON } from '$lib/api';
  import { addToast } from '$lib/components/Toast.svelte';
  import { toastCreated } from '$lib/created';
  import { noteFallback, noteFallbackBody } from '$lib/note';
  import { help, ensureHelp, markHelpSeen } from '$lib/help-seen.svelte';
  import { createEventType, scopeCreatePresets, scopeTaskTarget, type PaletteCreate } from '$lib/palette-create';
  import type { CreatedPerformance } from '$lib/plan-create';
  import {
    buildLineIndex,
    buildProjectIndex,
    resolveScope,
    workspacesOnScreen,
    type NavWorkspace,
    type RawLine,
  } from '$lib/nav';
  import { activeProjectsQueryOptions, allLinesQueryOptions, teamQueryOptions, workspacesQueryOptions } from '$lib/nav-queries';
  import { accentVarFor } from '$lib/utils/accent';
  import { spaceName } from '$lib/utils/identity';
  import { importSpaces, settingsWorkspace, spaceWriteWorkspaces, taskWorkspaces } from '$lib/workspace-role';
  import type { NetworkPresenceStore, RealtimeHandle } from '$lib/realtime';
  import { fetchJSON } from '$lib/api';
  import { hydrateFromBootstrap } from '$lib/bootstrap-client';
  import { useAhoraPreload } from '$lib/ahora-feeds.svelte';
  import { formatClock, localDayISO, localeMonthShort, localeWeekdayLong, viewerTimeZone } from '$lib/datetime';
  import { dayKeyInTz, plannerEntryView } from '$lib/planner';
  import { lensWarmReads, lineSparesData, warmLenses } from '$lib/lens-warm';
  import { moneyAccessAnyQueryOptions } from '$lib/bolo-queries';
  import {
    adoptCachedUser,
    clearSession,
    ensureSession,
    getAccessToken,
    probeOutcome,
    session,
  } from '$lib/session.svelte';
  import {
    flushWriteQueue,
    offlineQueue,
    queueableMutateJSON,
    recoverFromRestoredCrash,
    startQueryCache,
    startWriteQueueSync,
    wipeQueryCache,
  } from '$lib/offline';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';

  interface Props {
    children?: Snippet;
  }

  let { children }: Props = $props();

  const locale = appLocale();

  let workspaceSlug = $derived(page.params.workspace ?? '');
  let hasWorkspace = $derived(workspaceSlug.length > 0);
  let blocked = $derived(hasWorkspace && isReservedWorkspaceSlug(workspaceSlug));

  $effect(() => {
    if (blocked) goto('/', { replaceState: true });
  });

  const phone = new MediaQuery(MOBILE_QUERY, false);
  const scopeRail = lazy(() => import('$lib/components/shell/ScopeRail.svelte'));
  $effect(() => {
    if (!phone.current) void scopeRail.load();
  });

  // The device cache (ADR-144): hydrate the last-known answers before any
  // lens mounts, and keep writing them back while this frame lives. Started
  // here, at init, so the IndexedDB read runs alongside the session probe.
  const shellQueryClient = useQueryClient();
  const deviceCache = startQueryCache(shellQueryClient, () => session.user);
  onDestroy(deviceCache.stop);
  onDestroy(startWriteQueueSync(shellQueryClient));

  let authChecked = $state(false);
  onMount(async () => {
    // Session lives in httpOnly cookies (Phase 0.9) — only the server can
    // answer "am I signed in". ensureSession() also transparently refreshes
    // an expired access token, so a returning tab lands signed-in.
    const probe = ensureSession();
    // With a device cache the frame paints now, with its user and data; the
    // probe settles behind it. Without one, it waits for the probe as before.
    const cachedUser = await deviceCache.restored;
    if (cachedUser) {
      adoptCachedUser(cachedUser);
      authChecked = true;
    }
    const user = await probe;
    if (!user) {
      // No answer is not a refusal: offline, keep showing the last-known.
      if (cachedUser && probeOutcome() === 'unreachable') {
        adoptCachedUser(cachedUser);
        return;
      }
      authChecked = false;
      await clearSession();
      goto('/login', { replaceState: true });
      return;
    }
    // A cache written for someone else (cannot happen through the login,
    // which claims it): drop it and start this open again from the network.
    if (cachedUser && cachedUser.sub !== user.sub) {
      await wipeQueryCache();
      location.replace(location.href);
      return;
    }
    // Cold open or post-schema-bump on Hoy: resolve the initial reads in one
    // Worker round-trip (`/api/bootstrap`) before mounting the lens so it hits
    // warm TanStack cache instead of firing 11+ separate mobile requests.
    if (!cachedUser && page.url.pathname.startsWith('/h/today')) {
      const todayIso = dayKeyInTz(new Date().toISOString(), viewerTimeZone());
      const hydrated = await hydrateFromBootstrap(shellQueryClient, todayIso);
      if (hydrated) {
        // Persist the boot snapshot right away instead of waiting for the 1 s
        // write throttle: Hoy paints immediately from the bootstrap cache, so
        // a quick app switch or tab close would otherwise lose it.
        await Promise.race([deviceCache.flush(), new Promise<void>((r) => setTimeout(r, 150))]);
      }
    }
    authChecked = true;
  });

  const lens = provideLens('desk');
  const pins = providePins();
  const scopes = provideScopes();
  const creation = provideCreation();
  // Calm lives in the shell (its mark sits by the clock); each lens consumes it.
  const calm = provideCalm();
  let calmRestored = $state(false);
  let calmSeen: boolean | null = null;
  let calmAnnounce = $state('');
  $effect(() => {
    const on = calm.on;
    if (!calmRestored) return;
    if (calmSeen !== null && calmSeen !== on) calmAnnounce = t(on ? 'calm.announce_on' : 'calm.announce_off', locale);
    calmSeen = on;
  });

  onMount(() => {
    lens.restoreFromLocalStorage();
    pins.restoreFromLocalStorage();
    scopes.restoreFromLocalStorage();
    calm.restoreFromLocalStorage();
    // Master View se fue (ADR-165): lo que dejó en este navegador se borra.
    try {
      localStorage.removeItem('hour_master_view_path');
      localStorage.removeItem('hour_master_view_enabled');
    } catch {
      /* sin almacenamiento, nada que borrar */
    }
    // Keyboard `c` toggles calm globally (spec) — never while typing.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'c' || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable))
        return;
      calm.toggle();
    };
    // Announce the switch only once restored: a reload is not a change.
    calmRestored = true;
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  let rt = $state<RealtimeHandle | null>(null);
  let networkPresence = $state<NetworkPresenceStore | null>(null);

  // THE FRAME'S READS WAIT FOR THE SESSION (30-11, Neon): created here, at
  // init, they left before the session probe and before the device cache
  // was read, and came back 401 to be asked again alongside `/api/bootstrap`
  // (five reads twice on every cold open, competing with the one that fills
  // them). `authChecked` opens them: at once on a warm open (the device
  // cache answered), after the probe and the bootstrap on a cold one.
  const workspacesQuery = createQuery(ownedStore(() => ({ ...workspacesQueryOptions(), enabled: authChecked })));

  let defaultWorkspaceSlug = $derived($workspacesQuery.data?.items[0]?.slug ?? '');
  // The first-day panel (tarea 137): every section draws it instead of
  // itself with no space at all, or with only the untouched space the
  // signup left, which it names instead of creating another
  // (`$lib/first-day` § spaceAsk). Only on an answer: loading or failed,
  // nothing changes; while it is not known, neither the panel nor the section.
  let signup = $derived(
    $workspacesQuery.isSuccess ? signupSpace(($workspacesQuery.data?.items ?? []) as NavWorkspace[]) : null,
  );
  $effect(() => {
    if (signup) void ensureHelp();
  });
  let signupAsked = $derived(help.ready && hasSeen(help.seen, SPACE_ASKED_KEY));
  const signupStartQuery = createQuery(
    ownedStore(() => startQueryOptions(signup?.id, Boolean(signup) && help.ready && !signupAsked)),
  );
  // Once the section is on screen, a wait never takes it off: the spaces and
  // what was seen arrive in either order, and a remount loses its state.
  let painted = $state(false);
  let ask = $derived(
    spaceAsk({
      spaces: $workspacesQuery.isSuccess ? ($workspacesQuery.data?.items ?? []) as NavWorkspace[] : null,
      seen: help.seen,
      ready: help.ready,
      settled: help.settled ?? false,
      start: $signupStartQuery.isError ? null : $signupStartQuery.data,
      painted,
    }),
  );
  $effect(() => {
    if (authChecked && !blocked && ask === 'none') painted = true;
  });
  // The boot skeleton (app.html) stays until the frame has drawn: Hoy, the
  // open's landing, lets it go itself once its blocks have data; any other
  // page as soon as the frame is on screen.
  $effect(() => {
    if (authChecked && !blocked && !page.url.pathname.startsWith('/h/today')) bootDone();
  });
  // A signup space with something in it is a space in use: never asked again.
  $effect(() => {
    const start = $signupStartQuery.data;
    if (signup && help.ready && !signupAsked && start && !untouched(start)) markHelpSeen(SPACE_ASKED_KEY);
  });
  const newSpacePanel = lazy(() => import('$lib/components/NewSpacePanel.svelte'));
  $effect(() => {
    if (ask === 'create' || ask === 'name') void newSpacePanel.load();
  });

  // ── Scope model (pins → resolved scope) for the field's tag and the palette ──
  const projectsQuery = createQuery(ownedStore(() => ({ ...activeProjectsQueryOptions(), enabled: authChecked })));
  const linesQuery = createQuery(ownedStore(() => ({ ...allLinesQueryOptions(), enabled: authChecked })));
  let wsItems = $derived(($workspacesQuery.data?.items ?? []) as unknown as NavWorkspace[]);
  let projectIndex = $derived(buildProjectIndex(wsItems, $projectsQuery.data?.items ?? []));
  let lineIndex = $derived(
    buildLineIndex(wsItems, ($linesQuery.data?.items as RawLine[]) ?? []),
  );

  // ADR-128: the screen speaks the trade of the workspaces it shows. Set
  // here, once, for every lens and dialog; `t()` reads it.
  // ADR-132: and the lenses they use. Both read the same workspaces.
  // Tarea 78: and the month their season starts (`$lib/season-start.svelte`).
  let onScreen = $derived(workspacesOnScreen(workspaceSlug, pins.pins, wsItems, lineIndex, projectIndex));
  // The companies (S10): a team space or one with shows; the signup RPC
  // writes every space `personal`, so the kind alone misses them.
  let companyIds = $derived(new Set(companySpaces(wsItems, projectIndex).map((w) => w.id)));
  // Settings without a space in the URL (neon M6): the space in scope, else
  // the company space last worked in, never one they are a guest of.
  const LAST_TEAM = 'hour.settings.space';
  let lastTeamId = $state<string | null>(null);
  $effect(() => {
    const one = onScreen.length === 1 && companyIds.has(onScreen[0].id) ? onScreen[0].id : null;
    try {
      if (one) localStorage.setItem(LAST_TEAM, one);
      lastTeamId = one ?? localStorage.getItem(LAST_TEAM);
    } catch {
      lastTeamId = one;
    }
  });
  let menuWorkspaceSlug = $derived(workspaceSlug || settingsWorkspace(wsItems, onScreen, lastTeamId, companyIds)?.slug || '');
  $effect(() => {
    setTrade(tradeOf(onScreen));
    setWorkspaceTrades(wsItems);
    setLensesOn(lensesOnFor(onScreen));
    setSeasonStarts(onScreen, wsItems);
  });

  // A person pin is the one token whose label lives outside the nav caches —
  // it is a roster row, not a container — so the team feed is fetched ONLY
  // when a person is actually pinned. Same query key the planner and the
  // blackout dialog use, so on the planner this costs no request at all: the
  // cache is already warm. Without a name a chip would print a raw uuid.
  let hasPersonPin = $derived(pins.personIds().length > 0);
  const teamStore = ownedStore(() =>
    teamQueryOptions(
      wsItems.map((w) => w.id),
      { enabled: hasPersonPin },
    ),
  );
  const teamQuery = createQuery(teamStore);
  let personNameById = $derived(
    new Map(($teamQuery.data?.items ?? []).map((p) => [p.person_id, p.full_name])),
  );

  // A pinned person whose file was merged into another (plan 2026-10-22
  // § 6.2) would pin nobody: the pin lives in this browser, so it is
  // rewritten here, in the pins and in every saved or recent scope. Asked
  // once per set of pinned people; the rewrite changes the set, and the
  // second ask finds nothing to move.
  let askedPersonIds = '';
  $effect(() => {
    if (!authChecked) return;
    const ids = [...new Set([...pins.personIds(), ...scopes.personIds()])].sort().join(',');
    if (!ids || ids === askedPersonIds) return;
    askedPersonIds = ids;
    fetchJSON<{ into: Record<string, string> }>(`/api/person-merges/resolve?ids=${ids}`)
      .then(({ into }) => {
        const map = new Map(Object.entries(into ?? {}));
        if (map.size === 0) return;
        pins.rewritePersons(map);
        scopes.rewritePersons(map);
      })
      .catch(() => {
        // A pin that keeps pointing at a merged file is the state before
        // this existed: the chip says «persona», nothing breaks.
      });
  });

  function tokenLabel(tok: string): string {
    const { kind, key } = parsePin(tok);
    // The one chokepoint for a space name in the shell: the scope pill, its ×
    // aria-label and the auto-name of a saved scope all read from here.
    if (kind === 'space') return spaceName(wsItems.find((w) => w.slug === key)?.name ?? key);
    if (kind === 'project') return projectIndex.find((p) => p.id === key)?.name ?? t('picker.kind_project', locale);
    // Still loading, or a person who left the team: say the word, never the id.
    if (kind === 'person') return personNameById.get(key) ?? t('planner.board_person_one', locale);
    return lineIndex.find((l) => l.id === key)?.name ?? t('picker.kind_line', locale);
  }
  function tokenAccent(tok: string): string {
    const { kind, key } = parsePin(tok);
    if (kind === 'space') {
      const w = wsItems.find((x) => x.slug === key);
      return w ? accentVarFor(w) : 'var(--text-faint)';
    }
    if (kind === 'project')
      return projectIndex.find((p) => p.id === key)?.accent ?? 'var(--text-faint)';
    // A person has no accent of their own: hue is project identity (the glyph
    // ignores this value for `person`, and this keeps the pill honest too).
    if (kind === 'person') return 'var(--text-faint)';
    return lineIndex.find((l) => l.id === key)?.accent ?? 'var(--text-faint)';
  }
  function tokenKind(tok: string): PinKind {
    return parsePin(tok).kind;
  }
  function tokenLineKind(tok: string): string {
    const { kind, key } = parsePin(tok);
    if (kind !== 'line') return '';
    return lineIndex.find((l) => l.id === key)?.kind ?? '';
  }

  function scopeAutoName(tokens: string[]): string {
    return (
      tokens.map(tokenLabel).slice(0, 2).join(' + ') +
      (tokens.length > 2 ? ` +${tokens.length - 2}` : '')
    );
  }

  // Register-on-abandon: the combo you actually worked in enters Recent
  // when you LEAVE it — applying another scope, Clear, logout, tab close.
  // Never on intermediate chip edits (each × would flood Recent with
  // half-built states and evict the good ones). remember() self-guards
  // the empty combo and verbatim saved scopes.
  function rememberWorkingScope(incoming?: string[]) {
    const current = pins.pins;
    if (current.length === 0) return;
    if (incoming && scopesSameSet(current, incoming)) return;
    scopes.remember(scopeAutoName(current), current);
  }

  /** Off a lens route, a scope change goes to the lens you were working in
   *  (or Desk, the home). On a lens route it stays put: the lens refilters
   *  in place. */
  function landOnScopedLens() {
    if (!routedLens) void goto(lensHref(lensOn(lens.current) ? lens.current : 'desk'));
  }

  // THE SECTIONS LIVE IN THE FRAME (ADR-140, amending 2026-07-18, when they
  // went beside each lens's title): the LensSwitcher is mounted once, in the
  // top bar, the same on every page of /h, so it cannot move under the
  // cursor and is never gone. Off a lens it marks the lens you came from.

  // Realtime is cross-origin (wss to supabase.co) and only drives the online
  // presence indicator: load `@supabase/realtime-js` and open the socket after
  // the shell has painted so it neither bloats the initial chunk nor competes
  // with Hoy's startup data requests for `/api/auth/token` and bandwidth.
  let disposed = false;
  $effect(() => {
    const url = env.PUBLIC_SUPABASE_URL;
    const anonKey = env.PUBLIC_SUPABASE_ANON_KEY;
    if (!painted || rt || !url || !anonKey) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const { createRealtimeClient, NetworkPresenceStore } = await import('$lib/realtime');
        if (cancelled || disposed) return;
        const handle = createRealtimeClient(
          {
            PUBLIC_SUPABASE_URL: url,
            PUBLIC_SUPABASE_ANON_KEY: anonKey,
          },
          {
            getToken: getAccessToken,
            getUserId: () => session.user?.sub ?? null,
          },
        );
        rt = handle;
        networkPresence = new NetworkPresenceStore(handle);
      } catch (e) {
        console.warn('[realtime] init failed, continuing without presence:', e);
      }
    }, 1_500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  });

  $effect(() => {
    const slugs = $workspacesQuery.data?.items.map((h) => h.slug) ?? [];
    if (networkPresence && slugs.length > 0) {
      networkPresence.setWorkspaces(slugs);
    }
  });

  onDestroy(() => {
    disposed = true;
    networkPresence?.dispose();
    rt?.dispose();
  });

  let inSettings = $derived(/^\/h\/[^/]+\/settings(\b|\/|$)/.test(page.url.pathname));

  // Which routed lens (if any) the current URL is showing. ADR-067: lens
  // routes are space-less — the space segment appears only on entity URLs.
  let routedLens = $derived<Lens | null>(routedLensOf(page.url.pathname));
  // Surfaces that carry the scope in the URL: the four lenses, the Desk
  // (the home, ADR-137) among them.
  let scopeSurface = $derived(routedLens !== null);

  // The lens store holds the lens you are working in. A lens route sets it;
  // an entity page reached from a lens (a person or a conversation opened
  // from Conversations) KEEPS it, so a scope change there lands back on that
  // lens instead of on Desk (drop 11-10).
  $effect(() => {
    const current = untrack(() => lens.current);
    if (routedLens && current !== routedLens) lens.set(routedLens);
  });

  // ── Alias resolution, inbound only (ADR-067) ─────────────────────────
  // /h/<segment>/… may arrive with a workspace ALIAS; canonical is the slug
  // (machine short-id). If the segment matches no slug but matches an alias,
  // swap it and replace the URL — links keep working, address bar shows
  // canonical, and everything downstream (?ws= API filters) sees slugs only.
  $effect(() => {
    if (!hasWorkspace || wsItems.length === 0) return;
    const seg = workspaceSlug;
    if (wsItems.some((w) => w.slug === seg)) return;
    const byAlias = wsItems.find((w) => w.alias === seg);
    if (byAlias) {
      const target =
        page.url.pathname.replace(`/h/${seg}`, `/h/${byAlias.slug}`) + page.url.search;
      void goto(target, { replaceState: true });
    }
  });

  // ── Scope ⇄ URL query (ADR-067 + addendum) ───────────────────────────
  // On scope surfaces the URL carries ?scope= live: pins → query via
  // replaceState (no history spam), and an explicit ?scope= in the URL
  // (pasted link, back/forward) → pins. A URL with NO scope param leaves
  // pins alone — personal continuity (localStorage) wins over absence.
  //
  // The URL speaks QUALIFIED SLUGS (`p:muk-cia/mamemi`,
  // `l:muk-cia/mamemi/gira-26-27`) while the pins store keeps uuid
  // identity — so renames never rot localStorage, and the address bar
  // stays human-readable. This boundary translates both ways off the nav
  // caches. Legacy uuid tokens (old copied links) parse forever; a
  // qualified token that no longer resolves once the caches settle
  // (renamed/revoked target in a stale shared link) is dropped.
  function serializePins(p: string[]): string {
    return p.join(',');
  }
  let navCachesSettled = $derived(
    $workspacesQuery.isSuccess && $projectsQuery.isSuccess && $linesQuery.isSuccess,
  );
  /**
   * A person keeps the UUID form in the address, deliberately. The qualified
   * slug trick exists so renames cannot rot a link, and it needs a cache to
   * translate through — but the person cache is only fetched once somebody is
   * pinned, so on the way IN there would be nothing to resolve against.
   * A person's identity is portable across workspaces anyway, while the slug
   * belongs to one workspace's dossier: there is no single qualified path to
   * write. The token stays opaque and stable.
   */
  function pinToUrlToken(pin: string): string {
    const { kind, key } = parsePin(pin);
    if (kind === 'space' || kind === 'person') return pin;
    if (kind === 'project') {
      const p = projectIndex.find((x) => x.id === key);
      return p ? `p:${p.workspaceSlug}/${p.slug}` : pin;
    }
    const l = lineIndex.find((x) => x.id === key);
    return l ? `l:${l.workspaceSlug}/${l.projectSlug}/${l.slug}` : pin;
  }
  /**
   * The token grammar of the address bar. It is a GROUP, not a character
   * class: `[spl]` matched the `p` of `pe:` and then demanded a colon, so a
   * person token failed the test — and failing this test is not inert. The
   * inbound effect rewrites the pins from whatever survives the filter, so a
   * dropped token does not merely fail to apply: it DELETES the pin that
   * wrote it, one navigation after you set it.
   */
  const URL_TOKEN = /^(?:pe|[spl]):.+/;
  function urlTokenToPin(tok: string): string | null {
    const { kind, key } = parsePin(tok);
    if (kind === 'space' || kind === 'person' || !key.includes('/')) return tok; // uuid form
    if (kind === 'project') {
      const [ws, slug] = key.split('/');
      const p = projectIndex.find((x) => x.workspaceSlug === ws && x.slug === slug);
      return p ? `p:${p.id}` : null;
    }
    const [ws, pslug, lslug] = key.split('/');
    const l = lineIndex.find(
      (x) => x.workspaceSlug === ws && x.projectSlug === pslug && x.slug === lslug,
    );
    return l ? `l:${l.id}` : null;
  }
  // BOTH effects read the address from `location`, not `page.url`:
  // replaceState (shallow routing) updates the real address bar but NOT the
  // reactive page.url — comparing against page.url left `existing`
  // permanently stale after our own writes (clearing pins then found
  // ''===null and never cleaned the bar; a stale read could even resurrect
  // a cleared scope). `page.url` is still read as the navigation trigger.
  $effect(() => {
    if (!scopeSurface) return;
    void page.url; // dependency: re-run on real navigations
    const raw = new URL(location.href).searchParams.get('scope');
    if (raw === null) return;
    const toks = raw.split(',').filter((t) => URL_TOKEN.test(t));
    const mapped = toks.map(urlTokenToPin);
    // Qualified tokens can't resolve before the caches land — this effect
    // re-runs as they fill. Only once settled do unresolvable ones drop.
    if (mapped.some((t) => t === null) && !navCachesSettled) return;
    const next = mapped.filter((t): t is string => t !== null);
    if (serializePins(next) !== serializePins(untrack(() => pins.pins))) {
      pins.set(next);
    }
  });
  // The first afterNavigate fires once SvelteKit's root exists (on a client
  // load, after the first mount returns): from then on shallow routing works.
  let routerReady = $state(false);
  afterNavigate((nav) => {
    routerReady = true;
    noteNavigation(nav);
  });
  $effect(() => {
    if (!scopeSurface) return;
    void page.url; // dependency: lens→lens navigation must re-run this
    const url = new URL(location.href);
    const existing = url.searchParams.get('scope');
    // Hold while an inbound scope is still waiting for the caches — writing
    // now would clobber a pasted link before it ever applied.
    if (existing && !navCachesSettled) {
      const toks = existing.split(',').filter((t) => URL_TOKEN.test(t));
      if (toks.some((t) => urlTokenToPin(t) === null)) return;
    }
    const ser = pins.pins.map(pinToUrlToken).join(',');
    // Never before the router has its root: see `scopeUrlToWrite`.
    const next = scopeUrlToWrite(url.href, ser, routerReady);
    if (next) replaceState(next, {});
  });

  // THE OTHER SECTIONS' CODE IS ON THE DEVICE BEFORE THE FIRST TAP. A section's
  // code used to be asked for when its tab was pressed, and the frame stood
  // still until all of it arrived (25 files for the Planner): on a phone, the
  // first change of section after every open waited for the network. Now it
  // is fetched once the section on screen has painted and a moment has
  // passed, one section after another so it never crowds the open's own
  // requests. Code only, no data; the service worker keeps it for next time.
  $effect(() => {
    if (!painted) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      for (const id of ['desk', 'planner', 'conversations', 'books'] as const) {
        if (cancelled) return;
        if (id === untrack(() => routedLens) || !lensOn(id)) continue;
        // A failure here is only a tab that loads its code when pressed, as before.
        await preloadCode(lensHref(id)).catch(() => {});
      }
      // The search's too (30-11): its first open waited for its code, 0.8 to
      // 1.3 s on a slow line. Declared below; read when the timer fires.
      if (cancelled) return;
      await palette.load().catch(() => {});
      // Then their data ($lib/lens-warm), one read at a time: the first tap
      // on a section finds what it paints first. Only with the scope
      // resolved (the keys carry it), the page in view and a line that can
      // spare it.
      if (cancelled || !untrack(() => navCachesSettled) || document.visibilityState !== 'visible') return;
      if (!lineSparesData(navigator)) return;
      const on = untrack(() => routedLens);
      const scope = untrack(() => createScope);
      const now = new Date();
      await warmLenses(
        shellQueryClient,
        lensWarmReads({
          planner: on !== 'planner' && lensOn('planner'),
          conversations: on !== 'conversations' && lensOn('conversations'),
          books:
            on !== 'books' &&
            lensOn('books') &&
            shellQueryClient.getQueryData<{ read_money: boolean }>(moneyAccessAnyQueryOptions().queryKey)?.read_money === true,
          filterIds: { projectIds: scope.projectIds, workspaceIds: scope.workspaceIds },
          lineIds: scope.lines.map((l) => l.id),
          plannerView: plannerEntryView(untrack(() => onScreen)),
          now,
          todayIso: dayKeyInTz(now.toISOString(), viewerTimeZone()),
        }),
        () => cancelled,
      );
    }, 2_500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  });

  // ⌘K — one palette, two doors (ADR-178): the frame's field and ⌘K
  // SEARCH (a row opens its record, «acotar» is the aside; with nothing
  // typed, the saved scopes and the recents come first, ADR-203 § 6); the
  // scope tag's «+ añadir» FILTERS («Ver solo…», the builder, Apply sets
  // the pins).
  let paletteOpen = $state(false);
  let paletteMode = $state<'search' | 'filter' | 'add'>('search');
  // What the palette's BUILDING bar starts with. Opening from the scope tag
  // (+ add) seeds it with the current filters (you're adding to the scope);
  // opening from the field or ⌘K starts EMPTY — a fresh scope from zero. Reset on close so ⌘K is always
  // fresh regardless of the previous open.
  let paletteSeed = $state<string[]>([]);
  $effect(() => {
    if (!paletteOpen) paletteSeed = [];
  });
  function openPaletteFresh() {
    paletteSeed = [];
    paletteMode = 'search';
    paletteOpen = true;
  }
  function openPaletteFilter() {
    paletteSeed = [...pins.pins];
    paletteMode = 'filter';
    paletteOpen = true;
  }
  /** The frame's «+» and the `n` key (S5, ADR-282): the palette as «Añadir». */
  function openPaletteCreate() {
    paletteSeed = [];
    paletteMode = 'add';
    paletteOpen = true;
  }

  // ⌘K and the dialogs of adding are not needed to paint a lens: their code
  // arrives the first time each opens, and stays ($lib/lazy, ADR-157). The
  // ⌘K shortcut lives here, then, and not in the palette it opens.
  const palette = lazy(() => import('$lib/components/CommandPalette.svelte'));
  const dialogs = {
    workspace: lazy(() => import('$lib/components/create/CreateWorkspaceDialog.svelte')),
    project: lazy(() => import('$lib/components/create/CreateProjectDialog.svelte')),
    line: lazy(() => import('$lib/components/create/CreateLineDialog.svelte')),
    event: lazy(() => import('$lib/components/create/CreateEventDialog.svelte')),
    task: lazy(() => import('$lib/components/create/CreateTaskDialog.svelte')),
    conversation: lazy(() => import('$lib/components/create/CreateConversationDialog.svelte')),
    person: lazy(() => import('$lib/components/create/CreatePersonDialog.svelte')),
    organization: lazy(() => import('$lib/components/create/CreateOrganizationDialog.svelte')),
    import: lazy(() => import('$lib/components/ContactImportDialog.svelte')),
    expense: lazy(() => import('$lib/components/create/CreateExpenseDialog.svelte')),
    deal: lazy(() => import('$lib/components/create/CreateDealDialog.svelte')),
    call: lazy(() => import('$lib/components/CallLogDialog.svelte')),
    note: lazy(() => import('$lib/components/create/CreateNoteDialog.svelte')),
  };
  $effect(() => {
    if (paletteOpen) void palette.load();
    if (creation.workspaceOpen) void dialogs.workspace.load();
    if (creation.projectOpen) void dialogs.project.load();
    if (creation.lineOpen) void dialogs.line.load();
    if (creation.eventOpen) void dialogs.event.load();
    if (creation.taskOpen) void dialogs.task.load();
    if (creation.conversationOpen) void dialogs.conversation.load();
    if (creation.personOpen) void dialogs.person.load();
    if (creation.organizationOpen) void dialogs.organization.load();
    if (creation.importOpen) void dialogs.import.load();
    if (creation.expenseOpen) void dialogs.expense.load();
    if (creation.dealOpen) void dialogs.deal.load();
    if (creation.callOpen) void dialogs.call.load();
    if (creation.noteOpen) void dialogs.note.load();
  });
  // A dialog of adding closes, from any door: what a space has (Hoy's start
  // list, the empties of the Planner, tarea 137) is read again, so a step
  // crosses itself out wherever the thing was made.
  let adding = $derived(
    creation.projectOpen ||
      creation.conversationOpen ||
      creation.personOpen ||
      creation.organizationOpen ||
      creation.importOpen ||
      creation.eventOpen,
  );
  let wasAdding = false;
  $effect(() => {
    if (wasAdding && !adding) void shellQueryClient.invalidateQueries({ queryKey: [START_QUERY_KEY] });
    wasAdding = adding;
  });
  function onPaletteKey(e: KeyboardEvent) {
    // `n` anywhere opens «Añadir» (163, Marco 16-11): never while typing or
    // with a dialog open, and the Planner keeps its own `n` (a new date).
    if (e.key === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.defaultPrevented && authChecked && !blocked) {
      const el = document.activeElement as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
      // Nor inside an open menu (the selector at the top, review m3).
      const inMenu = !!el?.closest('[role="menu"], [role="listbox"]') || !!document.querySelector('[role="menu"]');
      if (!typing && !inMenu && !paletteOpen && routedLens !== 'planner' && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        openPaletteCreate();
      }
      return;
    }
    if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k' || !authChecked || blocked) return;
    e.preventDefault();
    if (paletteOpen) paletteOpen = false;
    else openPaletteFresh();
  }
  function onApplyScope(tokens: string[]) {
    rememberWorkingScope(tokens);
    pins.set(tokens);
    landOnScopedLens();
    if (tokens.length) scopes.remember(scopeAutoName(tokens), tokens);
  }
  function onPickAction(action: 'new-line' | 'new-project' | 'new-space') {
    if (action === 'new-line') creation.openLine();
    else if (action === 'new-project') creation.openProject();
    else creation.openWorkspace();
  }

  // ── What goes into the containers (ADR-139 «después»): ⌘K opens the
  //    shell's one quick add, task and conversation dialogs; whatever the
  //    door does not say comes from the pinned scope. ──
  let createScope = $derived(resolveScope(pins.pins, wsItems, lineIndex, projectIndex));
  // Where a new thing goes when the view does not say (S5): the company, never
  // the empty personal space a signup leaves (the team does not see it).
  const companyFirst = <W extends { id: string }>(list: readonly W[]): W[] => [
    ...list.filter((w) => companyIds.has(w.id)),
    ...list.filter((w) => !companyIds.has(w.id)),
  ];
  let createPresets = $derived.by(() => {
    const p = scopeCreatePresets(createScope, wsItems.map((w) => w.id));
    const writable = spaceWriteWorkspaces(wsItems);
    return { ...p, workspaceId: p.workspaceId ?? defaultCreateSpace([], writable, projectIndex) };
  });
  let taskTarget = $derived(scopeTaskTarget(createScope, companyFirst(taskWorkspaces(onScreen))));
  // What the spaces take from the person (`$lib/workspace-role`): a guest of a
  // bolo makes no task, project or line in the company's space.
  let canTask = $derived(taskWorkspaces(onScreen).length > 0);
  let canProject = $derived(spaceWriteWorkspaces(wsItems).length > 0);
  /** Where contacts can be imported (owner, admin, member), the scope's space first, else a team one (138; H4, 28-11). */
  let importWorkspaceIds = $derived(
    importSpaces(
      spaceWriteWorkspaces(wsItems),
      createPresets.workspaceId,
      new Set(($projectsQuery.data?.items ?? []).map((p) => p.workspace_id)),
    ),
  );
  let canLine = $derived(projectIndex.length > 0);
  function onCreate(c: PaletteCreate) {
    if (c.kind === 'task') creation.openTask({ title: c.title });
    else if (c.kind === 'conversation') creation.openConversation({ who: c.title });
    else if (c.kind === 'person') creation.openPerson({ name: c.title });
    else if (c.kind === 'organization') creation.openOrganization({ name: c.title });
    else if (c.kind === 'import') creation.openImport();
    else if (c.kind === 'expense') creation.openExpense({ description: c.title });
    else if (c.kind === 'deal') creation.openDeal({ projectId: createPresets.projectId, venue: c.title });
    else if (c.kind === 'call') creation.openCall({ search: c.title });
    else if (c.kind === 'note') creation.openNote({ body: c.title });
    else creation.openEvent({ type: createEventType(c.kind), title: c.title });
  }
  /** 163 fase 3: ⇧↵ in Añadir mode saves a loose note directly into «Sin colocar». */
  async function onJot(body: string) {
    const trimmed = body.trim();
    if (!trimmed) return;
    const first = wsItems.filter((w) => w.id === createPresets.workspaceId);
    const fb = noteFallback(createScope, [...first, ...wsItems.filter((w) => w.id !== createPresets.workspaceId)], locale);
    try {
      const { data: res, queued } = await queueableMutateJSON<{ note?: { id?: string } }>('POST', '/api/notes', {
        body: trimmed,
        on_day: null,
        ...noteFallbackBody(fb),
      });
      if (queued) {
        addToast({ tone: 'info', message: t('offline.queued_toast', locale) });
        return;
      }
      await shellQueryClient.invalidateQueries({ queryKey: ['notes', 'unplaced'] });
      const id = res?.note?.id;
      const away = page.url.pathname !== '/h/today';
      toastCreated({
        open: away ? () => void goto('/h/today') : undefined,
        locale,
        message: t('note.saved_unplaced', locale),
        undo: id
          ? async () => {
              await mutateJSON('DELETE', `/api/notes/${encodeURIComponent(id)}`);
              await shellQueryClient.invalidateQueries({ queryKey: ['notes', 'unplaced'] });
            }
          : undefined,
      });
    } catch (err) {
      addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('planner.note_save_error', locale) });
    }
  }
  /** Adding stays where you are (ADR-139 p3); the notice's «Abrir» goes to
      the new performance's page, only when asked. */
  async function openCreatedPerformance(perf: CreatedPerformance) {
    const ws = wsItems.find((w) => w.id === perf.workspace_id)?.slug ?? defaultWorkspaceSlug;
    if (perf.slug) await goto(`/h/${ws}/performance/${perf.slug}`);
  }

  // ── The shell's clock ───────────────────────────────────────────────
  // ONE timer for the whole shell: the rail draws it with the date and feeds
  // the pulse from it; on a phone, where there is no rail, the top bar draws
  // it with the date beside it (ADR-202 § 10). Re-renders exactly on the
  // minute (it shows HH:MM), which also rolls the date over at midnight.
  let clockNow = $state(new Date());
  $effect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(() => {
        clockNow = new Date();
        next();
      }, 60_000 - (Date.now() % 60_000));
    };
    next();
    return () => clearTimeout(timer);
  });
  // AHORA'S NEXT 48 HOURS ARE ON THE PHONE BEFORE ANYONE OPENS IT (ADR-146
  // § 3): the device cache keeps what was asked, so the frame asks.
  const shellTz = viewerTimeZone();
  useAhoraPreload(() => dayKeyInTz(clockNow.toISOString(), shellTz), () => painted, () => authChecked);
  let clockTime = $derived(formatClock(clockNow, LOCALE_TAG[locale]));

  // The phone's clock is a piece with the date (ADR-202 § 10, design-system
  // rule 5): the weekday over the day and month, in two lines beside it.
  let clockWeekday = $derived(localeWeekdayLong(localDayISO(clockNow), LOCALE_TAG[locale]));
  let clockDay = $derived(`${clockNow.getDate()} ${localeMonthShort(localDayISO(clockNow), LOCALE_TAG[locale])}`);

  /** Clear from the scope tag = abandoning the working combo too. */
  function clearScope() {
    rememberWorkingScope();
    pins.set([]);
  }

  // WHAT YOU SEE IS THE SELECTOR AT THE TOP (S10, ADR-281): it draws it, and
  // what it does lives here, beside the pins' companions.
  const scopeDoorValue: ScopeDoor = {
    openPalette: openPaletteFilter,
    tokenLabel,
    tokenAccent,
    tokenKind,
    tokenLineKind,
    clear: clearScope,
  };
  provideScopeDoor(scopeDoorValue);
</script>

<!-- ADD FROM ONE PLACE (S5, ADR-282): the app's one filled button. It opens
     «Añadir» with what this screen makes first; `n` too. In the bar beside
     the field on a desktop, alone at the end of the island on a phone. -->
{#snippet addButton()}
  <button
    type="button"
    class="shell__add hit"
    aria-label={t('shell.add_aria', locale)}
    aria-keyshortcuts="N"
    title="{t('shell.add_aria', locale)} (N)"
    onclick={() => openPaletteCreate()}
    ><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 2.5v9M2.5 7h9" /></svg></button
  >
{/snippet}

<!-- Tab close / hard navigation away: the working combo registers before
     the page dies (remember() persists synchronously to localStorage). -->
<svelte:window onpagehide={() => rememberWorkingScope()} onkeydown={onPaletteKey} />

<!-- ADR-158: a crash while painting data restored from the device (a shape
     CACHE_SCHEMA should have caught) wipes it and reloads once. Any other
     crash goes on as it would without the net. -->
<svelte:boundary
  onerror={(error) => {
    if (!recoverFromRestoredCrash()) throw error;
  }}
>
{#if authChecked && !blocked}
  <div class="shell" class:shell--settings={inSettings}>
    <!-- THE FIRST STOP SKIPS THE CHROME (móvil #8, WCAG 2.4.1): twenty stops of
         search, account, rail and scope stood before the first day. Unseen
         until focused. -->
    <a class="shell__skip" href="#main">{t('shell.skip_to_main', locale)}</a>
    <header class="shell__top">
      <!-- THE WORDMARK IS GONE FROM THE BAR (Marco, 2026-07-31). A product
           tells you its name on the way in — the login and the invitation
           still carry it — and after that it is the one thing on screen that
           can never change and can never be acted on. The door it was is not
           lost: the CLOCK is the way home now, which is the object at the top
           of the rail that already says «here, now». -->
      <!-- THE CLOCK, ON A PHONE (ADR-202 § 10): the time big, the weekday
           and the date beside it as one piece, and no word «Hoy». It opens
           nothing; pressing it goes to Hoy. Beside the rail it is the rail's. -->
      <a class="shell__now" href="/h/today" aria-label={t('lens.desk', locale)}>
        <time class="shell__clock" datetime={clockTime}><ClockFigures time={clockTime} /></time>
        <span class="shell__date" aria-hidden="true"><b>{clockWeekday}</b><span>{clockDay}</span></span>
      </a>

      <!-- WHAT YOU SEE, THEN SEARCH (S10, ADR-281): «cia demo · Todo ▾» opens
           the bar on the left, the field beside it, then the «+». On a phone
           the three leave the bar for the thumb's island (below, ADR-305). -->
      {#if !phone.current}
        <div class="shell__lead">
          <span class="shell__pick">
            <ScopePicker
              door={scopeDoorValue}
              workspaces={wsItems}
              projects={projectIndex}
              lines={lineIndex}
              onpick={onApplyScope}
            />
          </span>
          <div class="shell__search">
            <ShellField onopen={openPaletteFresh} />
          </div>
          {@render addButton()}
        </div>
      {/if}

      <!-- The sections (ADR-140), against the right edge of the page since
           the 20-10 amendment. On a phone the same nav leaves the bar and is
           fixed at the foot of the screen. -->
      <div class="shell__lenses">
        <LensSwitcher />
      </div>

      <!-- Calm, in the top bar only on a phone, alone beside the clock it
           blanks (ADR-208): beside the rail it lives in it. Never both on
           screen. -->
      <div class="shell__calm">
        <!-- «Oír el día» (tarea 215), only while Hoy has a day to say. -->
        <HearMark />
        <CalmMark />
      </div>
    </header>

    {#if !phone.current && scopeRail.component}
      <scopeRail.component {clockNow} {clockTime} {inSettings}>
        {#snippet me()}
          <AccountMenu
            {workspaceSlug}
            {menuWorkspaceSlug}
            {inSettings}
            {rememberWorkingScope}
            direction="up"
            align="start"
          />
          <PresenceBadge count={networkPresence?.count ?? null} />
        {/snippet}
      </scopeRail.component>
    {/if}

    {#if inSettings}
      <aside class="shell__settings-nav">
        <SettingsNav />
      </aside>
    {/if}

    <main class="shell__main" id="main" tabindex="-1">
      <!-- Pull to refresh on a phone: every lens, from the frame. -->
      <PullRefresh {locale} />

      <!-- CALM IS A COMPOSITION, NOT A GREY (ADR-139 § 5): each lens folds
           its own blocks ($lib/calm); the content keeps its contrast, and
           no control ever looks disabled. A screen reader hears the switch. -->
      <p class="visually-hidden" aria-live="polite">{calmAnnounce}</p>
      <div class="shell__content">
        {#if offlineQueue.pending > 0}
          <div class="shell__queue" role="status" aria-live="polite">
            <span>
              {offlineQueue.pending === 1
                ? t('offline.queue_one', locale)
                : t('offline.queue_many', locale, { n: offlineQueue.pending })}
            </span>
            <button
              type="button"
              class="shell__queue-btn"
              disabled={offlineQueue.syncing}
              onclick={() => void flushWriteQueue(shellQueryClient)}
            >
              {offlineQueue.syncing ? t('offline.queue_syncing', locale) : t('offline.queue_retry', locale)}
            </button>
          </div>
        {/if}
        {#if ask === 'create' || ask === 'name'}
          {#if newSpacePanel.component}<newSpacePanel.component
              workspace={ask === 'name' ? signup : null}
            />{/if}
        {:else if ask === 'wait'}
          <!-- Not known yet whether the signup space is untouched: nothing, then one thing. -->
        {:else if routedLens && routedLens !== 'desk' && !lensOn(routedLens)}
          <!-- ADR-132: a lens off in every space on screen, reached by URL. -->
          <LensOff lens={routedLens} workspaces={onScreen} />
        {:else if children}{@render children()}{/if}
        <!-- ADR-139 p1: the vistazo, over whatever is routed. Inside the
             content so it wears the same voice (calm included). -->
        <PeekHost />
      </div>
    </main>

    <!-- THE THUMB'S ISLAND (ADR-305, ADR-306), a phone's only: over the
         sections, two pieces. The search capsule, with what you see at its
         start, its word in the middle and you at its end (your monogram, its
         menu, the presence dot); and the «+», alone. After `main`, so the
         skip link and the content come first. -->
    {#if phone.current}
      <div class="shell__isle" role="group" aria-label={t('shell.isle_aria', locale)}>
        <ShellField onopen={openPaletteFresh} label={t('shell.search', locale)}>
          {#snippet lead()}
            <ScopePicker
              door={scopeDoorValue}
              workspaces={wsItems}
              projects={projectIndex}
              lines={lineIndex}
              onpick={onApplyScope}
              isle
            />
          {/snippet}
          {#snippet trail()}
            <AccountMenu
              {workspaceSlug}
              {menuWorkspaceSlug}
              {inSettings}
              {rememberWorkingScope}
              direction="up"
              align="end"
              presence={networkPresence?.count ?? null}
              isle
            />
          {/snippet}
        </ShellField>
        {@render addButton()}
      </div>
    {/if}
  </div>

  {#if palette.component}
    <palette.component
      bind:open={paletteOpen}
      mode={paletteMode}
      herePath={page.url.pathname}
      hereSearch={page.url.search}
      initialTokens={paletteSeed}
      {onApplyScope}
      {onPickAction}
      {onCreate}
      {onJot}
      {canTask}
      {canProject}
      {canLine}
    />
  {/if}

  {#if dialogs.workspace.component}
    <dialogs.workspace.component bind:open={creation.workspaceOpen} />
  {/if}
  {#if dialogs.project.component}
    <dialogs.project.component
      bind:open={creation.projectOpen}
      workspaceId={creation.projectWorkspaceId}
      stay={creation.projectStay}
    />
  {/if}
  {#if dialogs.line.component}
    <dialogs.line.component
      bind:open={creation.lineOpen}
      workspaceId={creation.lineWorkspaceId}
      projectId={creation.lineProjectId}
    />
  {/if}
  {#if dialogs.event.component}
    <dialogs.event.component
      bind:open={creation.eventOpen}
      presetProjectId={creation.event.projectId ?? createPresets.projectId}
      presetLineId={creation.event.lineId !== undefined
        ? creation.event.lineId
        : creation.event.projectId && creation.event.projectId !== createPresets.projectId
          ? null
          : createPresets.lineId}
      presetBoloId={creation.event.boloId ?? null}
      presetTravelDirection={creation.event.travelDirection ?? null}
      presetOriginCity={creation.event.originCity ?? null}
      presetDestinationCity={creation.event.destinationCity ?? null}
      presetDate={creation.event.date ?? null}
      presetType={creation.event.type ?? null}
      presetTitle={creation.event.title ?? null}
      presetWorkspaceId={createPresets.workspaceId}
      canUnavailable={creation.eventHost?.canUnavailable ?? true}
      onOpenPerformance={openCreatedPerformance}
    />
  {/if}
  {#if dialogs.task.component}
    <dialogs.task.component bind:open={creation.taskOpen} target={taskTarget} title={creation.taskTitle} />
  {/if}
  {#if dialogs.conversation.component}
    <dialogs.conversation.component
      bind:open={creation.conversationOpen}
      who={creation.conversationWho}
      tag={creation.conversationTag}
      projectId={creation.conversationProjectId}
      lineId={creation.conversationLineId}
    />
  {/if}
  {#if dialogs.person.component}
    <dialogs.person.component bind:open={creation.personOpen} name={creation.personName} />
  {/if}
  {#if dialogs.organization.component}
    <dialogs.organization.component bind:open={creation.organizationOpen} name={creation.organizationName} />
  {/if}
  {#if dialogs.import.component}
    <!-- Contactos de una hoja (138): donde se dan de alta contactos, el espacio del ámbito primero. -->
    <dialogs.import.component bind:open={creation.importOpen} workspaceIds={importWorkspaceIds} {locale} />
  {/if}
  {#if dialogs.expense.component}
    <dialogs.expense.component
      bind:open={creation.expenseOpen}
      scope={createScope}
      lines={lineIndex}
      anchor={creation.expense.anchor}
      currency={creation.expense.currency}
      description={creation.expense.description}
    />
  {/if}
  {#if dialogs.deal.component}
    <dialogs.deal.component
      bind:open={creation.dealOpen}
      projectId={creation.deal.projectId}
      currency={creation.deal.currency}
      venue={creation.deal.venue}
    />
  {/if}
  {#if dialogs.call.component}
    <!-- Una llamada (163): los espacios en pantalla, como el «+» de Conversaciones. -->
    <dialogs.call.component
      bind:open={creation.callOpen}
      workspaceIds={companyFirst(onScreen).map((w) => w.id)}
      search={creation.callSearch}
      {locale}
    />
  {/if}
  {#if dialogs.note.component}
    <dialogs.note.component
      bind:open={creation.noteOpen}
      scope={createScope}
      body={creation.note.body}
      day={creation.note.day}
      workspaceId={createPresets.workspaceId}
    />
  {/if}
{/if}
</svelte:boundary>

<style>
  .shell__skip {
    position: absolute;
    inset-block-start: var(--space-xs);
    inset-inline-start: var(--space-xs);
    z-index: calc(var(--z-sticky) + 10);
    padding: var(--space-2xs) var(--space-s);
    background: var(--bg);
    color: var(--text-color);
    border: var(--line-hairline) solid var(--text-color);
    border-radius: var(--radius);
    transform: translateY(-200%);
  }
  .shell__skip:focus-visible {
    transform: none;
  }
  .shell__main:focus {
    outline: none;
  }
  .shell__queue {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-s);
    margin-block-end: var(--space-s);
    padding: var(--space-xs) var(--space-s);
    border: var(--line-hairline) solid var(--border-color);
    border-radius: var(--radius-m);
    background: var(--bg-ultra-light);
    font-size: var(--text-xs);
    color: var(--text-muted);
  }
  .shell__queue-btn {
    border: 0;
    background: none;
    padding: 0;
    color: var(--text-color);
    font-size: var(--text-xs);
    cursor: pointer;
  }
  .shell {
    /* Real top-bar height, true by construction (min-block-size below).
       Sticky offsets and anchor scroll-margins consume this instead of
       hardcoding approximations. */
    --header-height: 3.6rem;
    /* The page's side gutter, ONE value for every band that has to land on
       the same left edge: the top bar, the scope bar, the address bar and
       the content. A phone redeclares it (below); nobody else does. */
    --shell-gutter: var(--space-l);

    /* The rail owns the full block axis (top to bottom, wordmark first);
       the top bar covers only the remaining columns. The header is a
       sibling of the aside (not nested in <main>), so grid can place both
       freely. */
    display: grid;
    grid-template-columns: auto 1fr;
    grid-template-rows: auto 1fr;
    min-block-size: 100vh;
    background: var(--bg);
  }
  /* Wide, the rail's cut (64rem, $lib/breakpoints). Settings mode slots its own rail between the scopes rail and main, from
     1024 up. Under it the rail and that nav left the page a narrow column
     (208px at 768): the sections become a dropdown at the top of the page
     instead (SettingsSectionSelect), and the shell keeps its two columns. */
  @media (min-width: 64rem) {
    .shell--settings {
      grid-template-columns: auto auto 1fr;
    }
  }
  /* Wide, the other side of the rule above. */
  @media (max-width: 63.999rem) {
    .shell__settings-nav {
      display: none;
    }
  }

  .shell__settings-nav {
    inline-size: var(--sidebar-width);
    border-inline-end: var(--line-hairline) solid var(--border-color-dark);
    position: sticky;
    inset-block-start: var(--header-height);
    block-size: calc(100vh - var(--header-height));
    align-self: start;
    overflow-y: auto;
    padding-block: var(--space-s);
  }

  .shell__main {
    /* The pull's mark (PullRefresh) hangs from main's top edge, under the bar. */
    position: relative;
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
  }

  .shell__top {
    /* Everything right of the rail — also under settings mode, where the
       settings nav takes the middle column. */
    grid-column: 2 / -1;
    position: sticky;
    inset-block-start: 0;
    z-index: var(--z-sticky);
    min-block-size: var(--header-height);
    display: grid;
    /* Search · sections (ADR-140, enmienda del 20-10). The search opens the
       bar on the page's left edge and gives way first; the sections keep
       their whole width against the right edge, so their box is the same on
       every page. You live at the foot of the rail. */
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'lead lenses';
    align-items: center;
    gap: var(--space-m);
    padding-block: var(--space-s);
    padding-inline: var(--shell-gutter);
    border-block-end: var(--line-hairline) solid var(--border-color-light);
  }
  /* Beside the rail the bar's height is --header-height alone, the controls
     centred in it: the sections with 44px targets (a coarse pointer) still
     fit inside it, so every sticky offset that reads it stays true. */
  @media (min-width: 48rem) {
    .shell__top {
      padding-block: 0;
    }
  }
  /* The bar's frosted paper lives on a layer of its own: a backdrop-filter
     on the bar itself would make it the box that `position: fixed` measures
     from, and on a phone the sections inside it are fixed to the SCREEN's
     foot, not the bar's. */
  .shell__top::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    background: color-mix(in oklch, var(--bg) 88%, transparent);
    backdrop-filter: blur(8px); /* material */
  }
  /* A page that pins an opaque head flush under the bar (`data-pinned-head`:
     the Planner's title strip) gets solid paper here: what scrolls past that
     head goes on under the bar, and through the frost it showed as a band of
     rows between the field and the head (Marco, 17-11). */
  .shell:has(:global([data-pinned-head])) .shell__top::before {
    background: var(--bg);
    backdrop-filter: none;
  }

  /* The clock and calm: a phone's only (see the media query below). */
  .shell__now,
  .shell__calm {
    display: none;
  }
  .shell__calm {
    grid-area: calm;
    justify-self: end;
    align-items: center;
  }
  .shell__lenses {
    grid-area: lenses;
    justify-self: end;
    display: flex;
    min-inline-size: 0;
  }

  /* What you see and the field: the bar's left on a desktop, the selector
     at its own width (it gives way first), the field never wider than a
     search wants to be. */
  .shell__lead {
    grid-area: lead;
    display: flex;
    align-items: center;
    gap: var(--space-s);
    min-inline-size: 0;
  }
  .shell__pick {
    display: flex;
    flex: 0 1 auto;
    min-inline-size: 0;
  }
  .shell__pick :global(.menu-wrapper) {
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  .shell__search {
    display: grid;
    flex: 1 1 auto;
    max-inline-size: 24rem;
    min-inline-size: 0;
  }
  /* The one filled button of the app (S5): a circle the field's height, ink
     on paper inverted, the plus drawn. */
  .shell__add {
    position: relative;
    flex: none;
    display: inline-grid;
    place-items: center;
    inline-size: var(--shell-field-size, var(--control-size-m));
    block-size: var(--shell-field-size, var(--control-size-m));
    padding: 0;
    border: 0;
    border-radius: var(--radius-circle);
    background: var(--heading-color);
    color: var(--bg);
    cursor: pointer;
    transition: background var(--transition);
  }
  .shell__add svg {
    inline-size: 0.875rem;
    block-size: 0.875rem;
    fill: none;
    stroke: currentColor;
    stroke-width: var(--mark-stroke);
    stroke-linecap: round;
  }
  @media (hover: hover) {
    .shell__add:hover {
      background: var(--text-muted);
    }
  }
  .shell__add:focus-visible {
    outline: var(--focus-width) solid var(--focus-color);
    outline-offset: var(--focus-offset);
  }
  /* Wide, the rail's cut (64rem, $lib/breakpoints). A tablet with the rail beside it (48–64rem): the sections take most of
     the bar, so the field keeps what is left, never less than its lens. */
  @media (min-width: 48rem) and (max-width: 63.999rem) {
    .shell__top {
      gap: var(--space-s);
    }
    .shell__search {
      max-inline-size: var(--field-size);
    }
  }

  .shell__content {
    flex: 1;
    color: var(--text-color);
    /* One shared header→content distance for every route — pages used to
       borrow the (now neutralized) global <section> padding unevenly. */
    /* At the foot, what the frame takes there too (the phone's bar of
       sections, ADR-140), so the last line is never under it. */
    padding-block: var(--space-l) calc(var(--space-xxl) + var(--shell-foot));
    padding-inline: var(--shell-gutter);
    /* One measure for every route. Lives here so no page re-declares it.
       border-box puts the padding inside the cap, so the body itself lands
       on --page-width. */
    inline-size: 100%;
    max-inline-size: calc(var(--page-width) + var(--shell-gutter) * 2);
    margin-inline: auto;
  }

  /* Print: the cap is a screen-reading concern. Documents meant for paper
     (roadsheet) take the full sheet. */
  @media print {
    .shell__content {
      max-inline-size: none;
    }
  }

  @media (max-width: 47.999rem) {
    /* One column, and no rail: on a phone the frame is this bar, the
       thumb's island and the sections at the foot (ADR-202 § 10; ADR-305).
       The bar is one row, the now: the clock with the date, and calm. Its
       height is true by construction, so every sticky offset that reads it
       stays true. */
    /* The gutter stays the desktop's --space-l, fluid down to 20px: the
       phone's own 14px (--space-m) left the page pressed against the glass
       while its controls were 44px slabs (Marco, 24-10). */
    /* ONE SCALE (ADR-303): calm is drawn at the icon control's size; the
       finger's 44px is the reach it grows past its box (ADR-287). */
    .shell {
      --shell-field-size: var(--control-size-s);
      --calm-size: var(--shell-field-size);
      --calm-radius: var(--radius-circle);
      --calm-pad: var(--space-m);
      --header-height: calc(var(--display-clock) + 2 * var(--space-s));
      grid-template-columns: minmax(0, 1fr);
    }
    /* Installed to the home screen with viewport-fit=cover, the status
       bar's inset is the bar's (zero under the default status bar style). */
    .shell__top {
      padding-block: max(var(--space-s), env(safe-area-inset-top)) var(--space-s);
      grid-column: 1 / -1;
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-rows: var(--display-clock);
      grid-template-areas: 'now calm';
      gap: var(--space-s);
    }
    .shell__now {
      grid-area: now;
      justify-self: start;
      display: inline-flex;
      align-items: center;
      gap: var(--space-s);
      min-inline-size: 0;
      color: inherit;
      text-decoration: none;
    }
    .shell__calm {
      display: inline-flex;
      gap: var(--space-xs);
    }
    /* The sections are fixed to the foot of the screen (LensSwitcher): no
       cell of their own in the bar. */
    .shell__lenses {
      display: contents;
    }

    /* THE THUMB'S ISLAND (ADR-305): fixed on the bar of sections, one row
       of the finger's reach, the capsule and the «+» drawn at
       --control-size-m inside it. The paper is the page's, as the bar's:
       no rule over it, a short fade above that keeps no room and only quiets
       what scrolls under (the last line still clears it, --shell-foot). */
    .shell__isle {
      --shell-field-size: var(--control-size-m);
      position: fixed;
      inset-inline: 0;
      inset-block-end: var(--lensbar-block);
      z-index: var(--z-sticky);
      display: flex;
      align-items: center;
      gap: var(--space-s);
      block-size: var(--isle-row);
      padding-inline: max(var(--shell-gutter), env(safe-area-inset-left)) max(var(--shell-gutter), env(safe-area-inset-right));
      background: var(--bg);
    }
    .shell__isle::before {
      content: '';
      position: absolute;
      inset-inline: 0;
      inset-block-end: 100%;
      block-size: var(--isle-fade);
      pointer-events: none;
      background: linear-gradient(to top, var(--bg), transparent);
    }
    /* An open conversation is a chat at full screen (punto 110): the island
       steps out with the sections. */
    :global(:root:has([data-chat-open])) .shell__isle {
      display: none;
    }
  }
  /* The time, the frame's largest display figure outside the filled piece
     (design-system rule 5), and the weekday over the date in the margin's
     voice, one line each: a long weekday («miércoles») never folds. */
  .shell__clock {
    font-family: var(--font-display);
    font-size: var(--display-clock);
    font-variant-numeric: tabular-nums;
    line-height: 1;
    color: var(--heading-color);
  }
  .shell__date {
    display: grid;
    font-family: var(--font-mono);
    font-size: var(--text-2xs);
    letter-spacing: var(--mono-letter-spacing-loose);
    line-height: var(--display-line-height);
    text-transform: uppercase;
    white-space: nowrap;
    color: var(--text-faint);
  }
  /* THE DAY HAS A VOICE (ADR-303): the weekday in the clock's own face, so
     hour and day read as one piece (rule 5), upright (a slant is a doubt,
     rule 18); the day and month stay in the margin's voice under it. */
  .shell__date {
    gap: var(--space-2xs);
  }
  .shell__date b {
    font-family: var(--font-display);
    font-size: var(--text-l);
    font-weight: 400;
    letter-spacing: normal;
    line-height: 1;
    text-transform: none;
    color: var(--heading-color);
  }
</style>
