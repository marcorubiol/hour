<script lang="ts">
  /**
   * ⌘K — the palette, with two doors (ADR-178, amending ADR-152). From the
   * frame's field and ⌘K it SEARCHES (`mode="search"`): choosing a row
   * opens its record, and «acotar» beside a space, project, line or person
   * narrows to it alone; with nothing typed, its first rows are the saved
   * scopes and the recents, applied whole (ADR-203 § 6). From the scope
   * tag's «+ añadir» it FILTERS (`mode="filter"`, headed «Ver solo…»), the
   * scope builder below. What each gesture does per door is
   * `$lib/palette-mode`.
   *
   * The filter (Scope v2): browse the space → project → line tree
   * (→ drills in), or type to filter across all FOUR axes at once — the three
   * containers plus people, who are not a level of that tree but can be
   * narrowed by all the same; stage tokens into a "building" set and Apply
   * them as the active scope (pins). This
   * replaces the flat jump palette: with a visible VIEW AS + a saved-scopes
   * sidebar, ⌘K's job is composing scope, not switching views.
   *
   * Keys: ↵ / click add-or-remove a token (NOT space — real names contain
   * spaces, so space stays a normal filter character); ⌘↵ opens the highlighted
   * entity's page; ⇧↵ applies the built scope (advanced — the Apply button is
   * the discoverable path). Creation (new space/project/line) stays reachable
   * from the footer; what goes INTO them (a performance, a date, a task, a
   * conversation) is found by typing (`paletteCreates`, ADR-139 «después»):
   * its rows open the shell's dialogs, with the typed text as the title. The shell owns the global ⌘K shortcut (and loads this the
   * first time it opens); Escape closes it from here. The shell also
   * opens it from the top-bar search and the sidebar "browse & combine" button.
   */

  import { createQuery } from '@tanstack/svelte-query';
  import { tick, untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { ownedStore } from '$lib/owned-store.svelte';
  import {
    workspacesQueryOptions,
    activeProjectsQueryOptions,
    allLinesQueryOptions,
    teamQueryOptions,
  } from '$lib/nav-queries';
  import {
    buildLineIndex,
    buildProjectIndex,
    projectUrl,
    lineUrl,
    type NavWorkspace,
  } from '$lib/nav';
  import { parsePin, personPin, usePins } from '$lib/stores/pins.svelte';
  import { sameSet, useScopes } from '$lib/stores/scopes.svelte';
  import { parseDayQuery } from '$lib/day-query';
  import { dayKeyInTz, plannerDayHref } from '$lib/planner';
  import { lensOn } from '$lib/lenses.svelte';
  import { localeDayMonth, viewerTimeZone } from '$lib/datetime';
  import { openPeek } from '$lib/peek.svelte';
  import type { PeekTarget } from '$lib/peek';
  import { appLocale, LOCALE_TAG, t, tradeFor } from '$lib/i18n';
  import { spaceName } from '$lib/utils/identity';
  import { lineKindLabel } from '$lib/utils/line-kind';
  import ScopeGlyph from '$lib/components/ScopeGlyph.svelte';
  import { conversationAccessQueryOptions } from '$lib/conversation-access';
  import { planAccessQueryOptions } from '$lib/plan-create';
  import { moneyAccessAnyQueryOptions } from '$lib/bolo-queries';
  import { CREATE_LABEL_KEYS, addMenu, paletteCreates, type CreateKind, type PaletteCreate } from '$lib/palette-create';
  import { organizationCreateQueryOptions } from '$lib/directory-create';
  import { paletteFindRows, paletteSearchQueryOptions, paletteSearchTerm } from '$lib/palette-search';
  import { enterAct, rowAct, rowAside, type PaletteMode } from '$lib/palette-mode';
  import { MediaQuery } from 'svelte/reactivity';
  import { MOBILE_QUERY } from '$lib/breakpoints';

  // El mismo par que usa el Planner: el locale detectado y su etiqueta BCP-47.
  const locale = appLocale();
  const localeTag = LOCALE_TAG[locale];
  const viewerTz = viewerTimeZone();
  /** Hoy, en el huso del lector. `parseDayQuery` es puro y lo exige inyectado. */
  let todayIso = $derived(dayKeyInTz(new Date().toISOString(), viewerTz));

  type CreateAction = 'new-line' | 'new-project' | 'new-space';

  interface Props {
    open: boolean;
    /** Search (the field, ⌘K), filter (the selector's «Ver solo…»): ADR-178;
        or add (the frame's «+», S5). */
    mode?: PaletteMode;
    /** Add: the screen's path and query, for «Aquí» (`addMenu`). */
    herePath?: string;
    hereSearch?: string;
    /** the currently-applied scope — pre-staged when the palette opens */
    initialTokens?: string[];
    onApplyScope: (tokens: string[]) => void;
    onPickAction: (action: CreateAction) => void;
    /** A «crear» row: the shell opens its dialog. */
    onCreate: (create: PaletteCreate) => void;
    /** ⇧↵ in Añadir mode (163 fase 3): save typed text directly as an unplaced note. */
    onJot?: (body: string) => void;
    /** What the spaces on screen take from the person (`$lib/workspace-role`):
        a guest of a bolo makes no task, no project and no line there. */
    canTask?: boolean;
    canProject?: boolean;
    canLine?: boolean;
  }
  let {
    open = $bindable(),
    mode = 'search',
    herePath = '',
    hereSearch = '',
    initialTokens = [],
    onApplyScope,
    onPickAction,
    onCreate,
    onJot,
    canTask = true,
    canProject = true,
    canLine = true,
  }: Props = $props();

  /**
   * Who may make what. Asked when the palette opens, and only an explicit
   * «no» hides (as the lenses do): while it answers the rows are there, and
   * the write is gated by its RPC anyway.
   */
  const planAccessQuery = createQuery(ownedStore(() => ({ ...planAccessQueryOptions(), enabled: open })));
  const convAccessQuery = createQuery(ownedStore(() => ({ ...conversationAccessQueryOptions(), enabled: open })));
  const orgCreateQuery = createQuery(ownedStore(() => organizationCreateQueryOptions(open)));
  const moneyAccessQuery = createQuery(ownedStore(() => ({ ...moneyAccessAnyQueryOptions(), enabled: open })));
  let can = $derived({
    plan: lensOn('planner') && $planAccessQuery.data?.edit !== false,
    converse: lensOn('conversations') && $convAccessQuery.data?.edit !== false,
    task: canTask,
    // A person or an organization: where some space takes a project, it takes them too (owner, admin, member).
    directory: canProject,
    // Only once the database makes one alone (136); until then, no row that would fail.
    organization: $orgCreateQuery.data?.available === true,
    // Who does not read money sees neither an expense nor a deal (163).
    money: lensOn('books') && $moneyAccessQuery.data?.read_money !== false,
    // A private note is read in the Planner's margin (ADR-093).
    note: lensOn('planner'),
  });

  const workspacesQuery = createQuery(workspacesQueryOptions());
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  const linesQuery = createQuery(allLinesQueryOptions());

  let workspaces = $derived(($workspacesQuery.data?.items ?? []) as NavWorkspace[]);
  let projectIndex = $derived(buildProjectIndex(workspaces, $projectsQuery.data?.items ?? []));
  let lineIndex = $derived(buildLineIndex(workspaces, $linesQuery.data?.items ?? []));

  /**
   * The team — the fourth thing you can narrow by, and the only one that is
   * not a container. On the key the planner and the blackout dialog already
   * share, so it is usually warm before you ever open this.
   *
   * It is the TEAM (cast ∪ crew), never the contact book: a workspace's
   * person table holds hundreds of programmers who are not "us", and putting
   * them in this list would bury the eight people who carry the work. The
   * contact book is SEARCHED all the same, in its own group of rows that open
   * and never pin (`$lib/palette-search`): a space with contacts and no cast
   * used to answer «nobody yet», which read as the search being broken.
   *
   * NOT gated on `open`, and that was a real bug rather than a preference:
   * gating it meant the fetch STARTED when the palette opened, and this is a
   * surface you open and type into inside a second. The People group only
   * renders when it has rows, so an unresolved fetch looked exactly like a
   * workspace with nobody in it — the search appeared broken. It loads with
   * the other three nav queries now, and while it is in flight the group says
   * so (below) instead of being absent.
   */
  const teamStore = ownedStore(() => teamQueryOptions(workspaces.map((w) => w.id)));
  const teamQuery = createQuery(teamStore);

  type PersonEntry = {
    person_id: string;
    full_name: string;
    slug: string;
    workspaceSlug: string;
    workspaceName: string;
    projectIds: string[];
  };
  /** One entry per person even when they serve two workspaces: the identity is
   *  portable, so the first workspace wins the path and the projects merge. */
  let people = $derived.by<PersonEntry[]>(() => {
    const wsById = new Map(workspaces.map((w) => [w.id, w]));
    const byPerson = new Map<string, PersonEntry>();
    for (const item of $teamQuery.data?.items ?? []) {
      const ws = wsById.get(item.workspace_id);
      const found = byPerson.get(item.person_id);
      if (found) {
        for (const id of item.project_ids ?? []) {
          if (!found.projectIds.includes(id)) found.projectIds.push(id);
        }
        continue;
      }
      byPerson.set(item.person_id, {
        person_id: item.person_id,
        full_name: item.full_name,
        slug: item.slug,
        workspaceSlug: ws?.slug ?? '',
        workspaceName: ws?.name ?? '',
        projectIds: [...(item.project_ids ?? [])],
      });
    }
    return [...byPerson.values()].sort((a, b) => a.full_name.localeCompare(b.full_name));
  });

  let query = $state('');

  /**
   * Contactos, organizaciones y conversaciones (`$lib/palette-search`): se
   * buscan en el servidor con una pausa corta, y mientras llega la respuesta
   * se quedan las filas de la anterior en vez de parpadear a vacío.
   */
  let searchTerm = $state('');
  $effect(() => {
    const next = paletteSearchTerm(query);
    const timer = setTimeout(() => (searchTerm = next), 150);
    return () => clearTimeout(timer);
  });
  // A date written whole also finds that day's performances and bolos.
  let searchDay = $derived(
    searchTerm ? parseDayQuery(searchTerm.toLowerCase(), { today: todayIso, locales: [localeTag, 'es', 'ca', 'en'] }) : null,
  );
  const findQuery = createQuery(
    ownedStore(() => ({
      ...paletteSearchQueryOptions(searchTerm, workspaces.map((w) => w.id), searchDay),
      enabled: open && searchTerm.length >= 2 && workspaces.length > 0,
      placeholderData: (prev: unknown) => prev as never,
    })),
  );
  let finds = $derived(
    paletteFindRows(paletteSearchTerm(query) ? $findQuery.data : undefined, {
      teamPersonIds: new Set(people.map((p) => p.person_id)),
      workspaces,
      spaceLabel: spaceName,
      dayLabel: (iso: string) => localeDayMonth(iso, localeTag),
    }),
  );
  /** Aún buscando lo que se acaba de escribir: no es lo mismo que «nada». */
  let finding = $derived(
    !!paletteSearchTerm(query) && (searchTerm !== paletteSearchTerm(query) || $findQuery.isFetching),
  );
  /** null = top-level (spaces); `s:<slug>` = that space's projects;
      `p:<id>` = that project's lines. */
  let drill = $state<string | null>(null);
  let staged = $state<string[]>([]);
  let cur = $state(0);
  let inputEl = $state<HTMLInputElement | null>(null);

  /**
   * `day` NO ES UN CONTENEDOR, y por eso va el último y no se puede fijar.
   * Los otros cuatro son cosas que existen y se pueden apilar en el scope; un
   * día es un DESTINO. Comparte la lista porque comparte el gesto —escribes y
   * te lleva— y porque el ⌘K ya es la única puerta de navegación que esta app
   * tiene: inventarle otra ventana para escribir una fecha sería la segunda.
   */
  type Kind =
    | 'scope'
    | 'space'
    | 'project'
    | 'line'
    | 'person'
    | 'contact'
    | 'organization'
    | 'conversation'
    | 'venue'
    | 'performance'
    | 'bolo'
    | 'day'
    | 'create';
  /** Las filas que se abren y no se fijan: un día, un «crear» y lo que busca
      `palette-search`. Ninguna entra en el ámbito. */
  const GOES = new Set<Kind>(['scope', 'day', 'create', 'contact', 'organization', 'conversation', 'venue', 'performance', 'bolo']);
  /** The glyph of a found row: what it is, not a scope (`ScopeGlyph` draws scopes). */
  const FOUND_GLYPH: Record<'organization' | 'conversation' | 'venue' | 'performance' | 'bolo', string> = {
    organization: '⌂',
    conversation: '⇄',
    venue: '▭',
    performance: '◇',
    bolo: '¤',
  };
  interface Row {
    token: string;
    kind: Kind;
    name: string;
    path: string;
    drill: string | null;
    /** for lines: the raw kind (tour/season/…) driving its glyph + label */
    lineKind?: string;
    /** for a «crear» row: what it opens */
    create?: PaletteCreate;
    /** for a found row (contact, organization, conversation…): where it goes */
    href?: string;
    /** for a found row without a page (a bolo): the vistazo it opens */
    peek?: PeekTarget;
    /** for a project: its space, whose trade its kind word speaks (tarea 142) */
    workspaceId?: string;
    /** for a saved or recent scope: what it scopes, applied whole */
    tokens?: string[];
    /** for a saved scope: it is the scope on screen */
    current?: boolean;
  }
  interface Group {
    key: Kind;
    header: string;
    rows: Row[];
    /** Shown INSTEAD of rows when a group has none but still has something
     *  true to say — "still loading" is not the same fact as "nobody". */
    note?: string;
  }

  /** The row's small kind word, in the session's language. A «crear» row
      has none: its name already says «nueva …». */
  const KIND_KEY: Record<Exclude<Kind, 'create' | 'scope'>, string> = {
    space: 'picker.kind_space',
    project: 'picker.kind_project',
    line: 'picker.kind_line',
    person: 'planner.board_person_one',
    contact: 'palette.kind_contact',
    organization: 'palette.kind_organization',
    conversation: 'picker.kind_conversation',
    venue: 'peek.kind_venue',
    performance: 'peek.kind_performance',
    bolo: 'peek.kind_bolo',
    day: 'palette.kind_day',
  };

  function labelFor(token: string): string {
    const { kind, key } = parsePin(token);
    // Chokepoint: this label is the staged chip AND its "Unstage …" aria-label.
    if (kind === 'space') return spaceName(workspaces.find((w) => w.slug === key)?.name ?? key);
    if (kind === 'project') return projectIndex.find((p) => p.id === key)?.name ?? t('picker.kind_project', locale);
    if (kind === 'person')
      return people.find((p) => p.person_id === key)?.full_name ?? t('planner.board_person_one', locale);
    return lineIndex.find((l) => l.id === key)?.name ?? t('picker.kind_line', locale);
  }
  /**
   * What a scope's mark needs (ADR-324): a show in ITS hue and letters (a
   * line borrows its show's), a company by its name, a person by theirs —
   * the team, so with the house ring.
   */
  function markFor(token: string): { kind: 'space' | 'project' | 'line' | 'person'; accent: string | null; initials: string | null; name: string; lineKind: string } {
    const { kind, key } = parsePin(token);
    if (kind === 'project') {
      const p = projectIndex.find((x) => x.id === key);
      return { kind, accent: p?.mark?.accent ?? null, initials: p?.mark?.initials ?? null, name: p?.name ?? '', lineKind: '' };
    }
    if (kind === 'line') {
      const l = lineIndex.find((x) => x.id === key);
      const p = l ? projectIndex.find((x) => x.id === l.projectId) : undefined;
      return { kind, accent: p?.mark?.accent ?? null, initials: p?.mark?.initials ?? null, name: p?.name ?? l?.projectName ?? '', lineKind: l?.kind ?? '' };
    }
    return { kind, accent: null, initials: null, name: labelFor(token), lineKind: '' };
  }

  // Placeholder examples — pulled per-user from their OWN loaded nav data
  // (one space · project · line), never hardcoded: in a multi-tenant app a
  // fixed "muk/mamemi" would leak one tenant's names to everyone.
  /** Lowercased and stripped of diacritics \u2014 "Vill\u00e9" \u2192 "ville". */
  function fold(s: string): string {
    return s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }
  function hintWord(name: string): string {
    return fold(name).match(/[a-z0-9]{2,}/)?.[0] ?? '';
  }
  let examples = $derived(
    [workspaces[0]?.name, projectIndex[0]?.name, lineIndex[0]?.name]
      .filter((n): n is string => !!n)
      .map(hintWord)
      .filter(Boolean),
  );
  let placeholder = $derived(
    mode === 'add'
      ? t('palette.add_placeholder', locale)
      : mode === 'search'
      ? examples.length > 0
        ? t('palette.search_placeholder_try', locale, { examples: examples.map((e) => `“${e}”`).join(', ') })
        : t('palette.search_placeholder', locale)
      : examples.length > 0
        ? t('palette.placeholder_try', locale, { examples: examples.map((e) => `“${e}”`).join(', ') })
        : t('palette.placeholder', locale),
  );

  function spaceRow(w: NavWorkspace, canDrill: boolean): Row {
    // Chokepoint: `name` feeds both the row and its "Drill into …" aria-label.
    return { token: `s:${w.slug}`, kind: 'space', name: spaceName(w.name), path: '', drill: canDrill ? `s:${w.slug}` : null };
  }
  function projectRow(p: (typeof projectIndex)[number], canDrill: boolean, path: string): Row {
    return { token: `p:${p.id}`, kind: 'project', name: p.name, path, drill: canDrill ? `p:${p.id}` : null, workspaceId: p.workspaceId };
  }
  function lineRow(l: (typeof lineIndex)[number], path: string): Row {
    return { token: `l:${l.id}`, kind: 'line', name: l.name, path, drill: null, lineKind: l.kind };
  }
  /** A person never drills: they hold nothing to descend into. */
  function personRow(p: PersonEntry, path: string): Row {
    return { token: personPin(p.person_id), kind: 'person', name: p.full_name, path, drill: null };
  }

  /**
   * The saved scopes and the recents (ADR-203 § 6, from the scope pill's
   * dialog that is gone): the first rows of the search with nothing typed.
   * The scope on screen is marked among the saved and left out of the
   * recents (it is the tag in the field).
   */
  const pins = usePins();
  const scopes = useScopes();
  function scopeRow(sc: { name: string; tokens: string[] }, group: 'saved' | 'recent'): Row {
    return {
      token: `${group}:${sc.tokens.join(',')}`,
      kind: 'scope',
      name: sc.name,
      path: '',
      drill: null,
      tokens: [...sc.tokens],
      current: group === 'saved' && sameSet(sc.tokens, pins.pins),
    };
  }
  let scopeGroups = $derived<Group[]>(
    mode === 'search'
      ? ([
          // Saved scopes are no longer shown (review m2): since the selector at
          // the top (S10) nothing can rename or delete one. The recents renew themselves.
          {
            key: 'scope',
            header: t('shell.recent', locale),
            rows: scopes.recent.filter((r) => !sameSet(r.tokens, pins.pins)).map((r) => scopeRow(r, 'recent')),
          },
        ] as Group[]).filter((g) => g.rows.length > 0)
      : [],
  );

  // Results grouped under section headers (Spaces / Projects / Working lines).
  // Filter mode surfaces all three; browsing shows just the current level's.
  const createRow = (c: PaletteCreate): Row => ({
    token: `c:${c.kind}`,
    kind: 'create',
    name: t(CREATE_LABEL_KEYS[c.kind], locale),
    path: c.title ? `«${c.title}»` : '',
    drill: null,
    create: c,
  });
  const kindRows = (kinds: CreateKind[]) => kinds.map((kind) => createRow({ kind, title: '' }));
  let groups = $derived.by<Group[]>(() => {
    const q = query.trim().toLowerCase();
    // «Añadir» (S5): only what can be made. Typed, what the words name.
    if (mode === 'add') {
      if (q) return [{ key: 'create', header: t('palette.create', locale), rows: paletteCreates(query, can).map(createRow) }];
      const menu = addMenu(herePath, hereSearch, can);
      return (
        [
          { key: 'create', header: t('palette.add_here', locale), rows: kindRows(menu.here) },
          { key: 'create', header: t('palette.add_any', locale), rows: kindRows(menu.any) },
        ] as Group[]
      ).filter((g) => g.rows.length > 0);
    }
    if (q) {
      const spaces = workspaces
        .filter((w) => w.name.toLowerCase().includes(q) || w.slug.includes(q))
        .map((w) => spaceRow(w, false));
      const projects = projectIndex
        .filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.slug.includes(q) ||
            p.workspaceName.toLowerCase().includes(q),
        )
        .map((p) => projectRow(p, false, spaceName(p.workspaceName)));
      const lines = lineIndex
        .filter(
          (l) =>
            l.name.toLowerCase().includes(q) ||
            l.projectName.toLowerCase().includes(q) ||
            l.kind.includes(q),
        )
        .map((l) => lineRow(l, l.projectName));
      // Names are the one field where diacritics are unavoidable and nobody
      // types them: "ville" has to find "Anouk Villé". The other three match
      // on slugs and kinds, which are already ASCII, so only people normalise.
      const nq = fold(q);
      // Una fecha escrita es un destino, y solo aparece si se puede leer
      // ENTERA: `parseDayQuery` devuelve el día o nada, nunca una aproximación.
      const parsedDay = parseDayQuery(q, { today: todayIso, locales: [localeTag, 'es', 'ca', 'en'] });
      // A day lands in the Planner: none while the space does not use it (ADR-132).
      const dayRows: Row[] = parsedDay && lensOn('planner')
        ? [
            {
              token: `d:${parsedDay}`,
              kind: 'day',
              name: localeDayMonth(parsedDay, localeTag),
              path: parsedDay,
              // No se fija: un día no es un contenedor (ver `Kind`).
              drill: null,
            },
          ]
        : [];
      // Lo que se puede crear con lo escrito; una fecha escrita es un destino,
      // no un título.
      const createRows: Row[] = (parsedDay ? [] : paletteCreates(query, can)).map(createRow);
      const persons = people
        .filter((p) => fold(p.full_name).includes(nq) || p.slug.includes(q))
        .map((p) => personRow(p, spaceName(p.workspaceName)));
      // An empty People group has three different meanings and they must not
      // look alike: still fetching · the feed could not be read · nobody
      // matches. Only the last one is silence.
      const found = (rows: typeof finds.contacts): Row[] =>
        rows.map((f) => ({ token: f.token, kind: f.kind, name: f.name, path: f.path, drill: null, href: f.href, peek: f.peek }));
      const contacts = found(finds.contacts);
      // The team is empty but a contact matched: «nobody yet» would read as
      // the search failing, which is the bug this group exists to fix.
      const peopleNote =
        persons.length > 0 || contacts.length > 0
          ? undefined
          : $teamQuery.isLoading
            ? t('palette.team_loading', locale)
            : $teamQuery.data?.absent
              ? t('palette.team_absent', locale)
              : people.length === 0
                ? t('palette.team_empty', locale)
                : undefined;
      return (
        [
          { key: 'space', header: t('picker.spaces', locale), rows: spaces },
          { key: 'project', header: t('picker.projects', locale), rows: projects },
          { key: 'line', header: t('picker.lines', locale), rows: lines },
          // Last, because it is the axis that is not a level of the others.
          { key: 'person', header: t('palette.team', locale), rows: persons, note: peopleNote },
          // What is found and opened, never pinned (`$lib/palette-search`).
          {
            key: 'contact',
            header: t('palette.contacts', locale),
            rows: contacts,
            note: contacts.length === 0 && finding ? t('palette.searching', locale) : undefined,
          },
          { key: 'organization', header: t('palette.organizations', locale), rows: found(finds.organizations) },
          { key: 'conversation', header: t('palette.conversations', locale), rows: found(finds.conversations) },
          { key: 'venue', header: t('palette.venues', locale), rows: found(finds.venues) },
          { key: 'performance', header: t('palette.performances', locale), rows: found(finds.performances) },
          { key: 'bolo', header: t('conversations.bolos', locale), rows: found(finds.bolos) },
          { key: 'day', header: t('palette.day', locale), rows: dayRows },
          // The last: what you can make, after what already exists.
          { key: 'create', header: t('palette.create', locale), rows: createRows },
        ] as Group[]
      ).filter((g) => g.rows.length > 0 || g.note);
    }
    if (drill === null) {
      return [
        ...scopeGroups,
        { key: 'space', header: t('picker.spaces', locale), rows: workspaces.map((w) => spaceRow(w, true)) },
      ];
    }
    const { kind, key } = parsePin(drill);
    if (kind === 'space') {
      return [
        {
          key: 'project',
          header: t('picker.projects', locale),
          rows: projectIndex.filter((p) => p.workspaceSlug === key).map((p) => projectRow(p, true, '')),
        },
      ];
    }
    // Inside a project: its lines, and who is on it. The people are here
    // because this is the one place that knows the project — `project_ids` on
    // the team feed is what makes "who is on this show" answerable without a
    // second request.
    return (
      [
        {
          key: 'line',
          header: t('picker.lines', locale),
          rows: lineIndex.filter((l) => l.projectId === key).map((l) => lineRow(l, '')),
        },
        {
          key: 'person',
          header: t('palette.team', locale),
          rows: people.filter((p) => p.projectIds.includes(key)).map((p) => personRow(p, '')),
        },
      ] as Group[]
    ).filter((g) => g.rows.length > 0);
  });
  let flatRows = $derived(groups.flatMap((g) => g.rows));
  /**
   * Typed, and nothing that exists answers: the search says so, even when
   * the typed words can still be made («Crear» below). Not while it is still
   * searching or the team still loading: that is not «nada» (the audit of
   * 29-11: the title and «Crear» alone read as the search not working).
   */
  let nothingFound = $derived(
    mode !== 'add' &&
      !!query.trim() &&
      !finding &&
      !$findQuery.isError &&
      !$teamQuery.isLoading &&
      groups.every((g) => g.key === 'create' || g.rows.length === 0),
  );
  let groupOffsets = $derived.by(() => {
    let acc = 0;
    return groups.map((g) => {
      const o = acc;
      acc += g.rows.length;
      return o;
    });
  });

  /** A «crear» row does one thing, whatever the key: the palette gives way
      to the dialog. */
  function runCreate(r: Row) {
    if (!r.create) return;
    open = false;
    onCreate(r.create);
  }

  function openRow(r: Row) {
    if (r.kind === 'create') return runCreate(r);
    if (r.kind === 'scope') {
      onApplyScope(r.tokens ?? []);
      open = false;
      return;
    }
    if (r.peek) {
      open = false;
      openPeek(r.peek);
      return;
    }
    if (r.href) {
      void goto(r.href);
      open = false;
      return;
    }
    // Antes de `parsePin`: `d:` no es un pin y su gramática no lo conoce.
    if (r.kind === 'day') {
      void goto(plannerDayHref('day', r.path));
      open = false;
      return;
    }
    const { kind, key } = parsePin(r.token);
    if (kind === 'space') void goto(`/app/${key}/`);
    else if (kind === 'project') {
      const p = projectIndex.find((x) => x.id === key);
      if (p) void goto(projectUrl(p));
    } else if (kind === 'person') {
      // The dossier is per workspace, so the path needs one: the first
      // workspace this person was found in (see `people`).
      const p = people.find((x) => x.person_id === key);
      if (p?.workspaceSlug && p.slug) void goto(`/app/${p.workspaceSlug}/person/${p.slug}/`);
    } else {
      const l = lineIndex.find((x) => x.id === key);
      if (l) void goto(lineUrl(l));
    }
    open = false;
  }

  // Breadcrumb parts (label + optional up-target for the clickable crumbs).
  // `space: true` marks the one crumb that is a space name — it opts out of the
  // trail's uppercase (see .cmdk__crumb--space) so the norm is not fought by CSS.
  let crumb = $derived.by<{ label: string; up: string | null; here: boolean; space?: boolean }[]>(() => {
    if (query.trim())
      return [
        { label: t('picker.all', locale), up: '', here: false },
        { label: t('palette.results_for', locale, { query: query.trim() }), up: null, here: true },
      ];
    if (drill === null) return [{ label: t('picker.all', locale), up: null, here: true }];
    const { kind, key } = parsePin(drill);
    if (kind === 'space') {
      const w = workspaces.find((x) => x.slug === key);
      return [
        { label: t('picker.all', locale), up: '', here: false },
        { label: spaceName(w?.name ?? key), up: null, here: true, space: true },
      ];
    }
    const proj = projectIndex.find((p) => p.id === key);
    return [
      { label: t('picker.all', locale), up: '', here: false },
      {
        label: spaceName(proj?.workspaceName ?? ''),
        up: proj ? `s:${proj.workspaceSlug}` : '',
        here: false,
        space: true,
      },
      { label: proj?.name ?? key, up: null, here: true },
    ];
  });

  function goHome() {
    drill = null;
    query = '';
    cur = 0;
  }
  function drillTo(target: string) {
    drill = target;
    query = '';
    cur = 0;
    tick().then(() => inputEl?.focus());
  }
  /** Up one level: filter → tree, project's lines → its space, space → top. */
  function goBack() {
    if (query.trim()) {
      query = '';
      cur = 0;
      return;
    }
    if (drill === null) return;
    const { kind, key } = parsePin(drill);
    if (kind === 'space') {
      drill = null;
    } else {
      const proj = projectIndex.find((p) => p.id === key);
      drill = proj ? `s:${proj.workspaceSlug}` : null;
    }
    cur = 0;
    tick().then(() => inputEl?.focus());
  }
  function isStaged(token: string): boolean {
    return staged.includes(token);
  }
  function toggleStage(token: string) {
    staged = staged.includes(token) ? staged.filter((t) => t !== token) : [...staged, token];
  }
  function apply() {
    onApplyScope([...staged]);
    open = false;
  }
  /** «Acotar» from the search: this one thing alone, whatever was scoped. */
  function narrow(r: Row) {
    onApplyScope([r.token]);
    open = false;
  }
  /** The row's own gesture, by door (`rowAct`). */
  function actRow(r: Row) {
    if (rowAct(mode, !GOES.has(r.kind)) === 'stage') toggleStage(r.token);
    else openRow(r);
  }

  // ON A PHONE, THE ISLAND'S CAPSULE OPENS (ADR-305): the palette sits at
  // the foot, its field where the island was and over the keyboard when it
  // is up, results above it and a × where the «+» was. Safari on iPhone does
  // not move what is fixed when the keyboard opens: the visual viewport says
  // how much of the screen it took.
  const phone = new MediaQuery(MOBILE_QUERY, false);
  let keyboard = $state(0);
  $effect(() => {
    const vv = typeof window === 'undefined' ? null : window.visualViewport;
    if (!open || !phone.current || !vv) return;
    const measure = () => {
      keyboard = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    };
    measure();
    vv.addEventListener('resize', measure);
    vv.addEventListener('scroll', measure);
    return () => {
      vv.removeEventListener('resize', measure);
      vv.removeEventListener('scroll', measure);
      keyboard = 0;
    };
  });
  let panelEl: HTMLDivElement | undefined = $state();
  let layerEl: HTMLDialogElement | undefined = $state();
  // Closed without going anywhere (Esc, the scrim), the focus goes back to
  // what opened it, not to <body> (the audit of 29-11). A row that opens a
  // record, a page or a dialog moves the focus there itself: only a focus
  // left on nothing is given back. The opener is read HERE, before
  // `showModal`: the dialog's focusing steps move the focus inside, and read
  // after them the opener was the palette itself, so nothing came back.
  let opener: HTMLElement | null = null;
  $effect(() => {
    if (!layerEl || layerEl.open) return;
    const active = document.activeElement;
    opener = active instanceof HTMLElement && active !== document.body && !layerEl.contains(active) ? active : null;
    layerEl.showModal();
  });

  // Reset + pre-stage the active scope whenever the palette opens.
  // «Añadir» on a phone brings no keyboard until the field is touched: what
  // this screen makes is three taps away, not behind the keys.
  $effect(() => {
    if (open) {
      query = '';
      drill = null;
      staged = [...initialTokens];
      cur = 0;
      const typeFirst = !(untrack(() => phone.current) && untrack(() => mode) === 'add');
      tick().then(() => (typeFirst ? inputEl : panelEl)?.focus());
    }
  });

  $effect(() => {
    if (open) return;
    const back = opener;
    opener = null;
    if (!back) return;
    void tick().then(() => {
      const lost = !document.activeElement || document.activeElement === document.body;
      if (lost && back.isConnected) back.focus({ preventScroll: true });
    });
  });

  // Escape closes. ⌘K itself lives in the shell (/app/+layout), which loads
  // this palette the first time it opens. The key is spent here: over the
  // sheet (⌘K with a sheet open) the browser would otherwise pass the close request on to
  // the sheet once this dialog has left.
  $effect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape' || !open) return;
      e.preventDefault();
      open = false;
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function onInputKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      cur = Math.min(cur + 1, flatRows.length - 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      cur = Math.max(cur - 1, 0);
    } else if (e.key === 'ArrowRight') {
      const r = flatRows[cur];
      // Only drill when the caret is at the end (so → can still move within
      // the typed text); with an empty query the caret is always at the end.
      const atEnd = !inputEl || inputEl.selectionStart === query.length;
      if (r?.drill && atEnd) {
        e.preventDefault();
        drillTo(r.drill);
      }
    } else if (e.key === 'ArrowLeft') {
      // Go up a level only when the caret is at the start — otherwise ← moves
      // within the typed text as usual.
      const atStart = inputEl && inputEl.selectionStart === 0 && inputEl.selectionEnd === 0;
      if (atStart && (query.trim() || drill !== null)) {
        e.preventDefault();
        goBack();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (mode === 'add' && e.shiftKey && can.note && onJot && query.trim()) {
        const text = query.trim();
        open = false;
        onJot(text);
        return;
      }
      const r = flatRows[cur];
      // ↵ does what the click does; ⌘↵ opens; ⇧↵ narrows (search) or
      // applies the built scope (filter). See `enterAct`.
      const act = enterAct(mode, !!r && !GOES.has(r.kind), { meta: e.metaKey || e.ctrlKey, shift: e.shiftKey });
      if (act === 'apply') apply();
      else if (!r) return;
      else if (act === 'open') openRow(r);
      else if (act === 'narrow') narrow(r);
      else toggleStage(r.token);
    }
  }
</script>

{#if open}
  <!-- A modal <dialog> in the top layer, so it also opens over the sheet
       (⌘K with a sheet open), which is a modal itself. Esc is the
       browser's close request, and this one keeps it. -->
  <dialog
    bind:this={layerEl}
    class="cmdk__layer"
    aria-label={t(mode === 'filter' ? 'palette.filter_head' : mode === 'add' ? 'palette.add_head' : 'palette.search_aria', locale)}
    oncancel={(e) => {
      e.preventDefault();
      open = false;
    }}
  >
    <div class="cmdk__scrim" role="presentation" style:--keyboard="{keyboard}px" onmousedown={() => (open = false)}>
      <!-- The press inside the panel is not the scrim's (which closes). -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        bind:this={panelEl}
        class="cmdk"
        role="group"
        tabindex="-1"
        onmousedown={(e) => e.stopPropagation()}
      >
        {#if mode === 'filter'}
          <!-- The pill's door: what it does is narrow, and it says so first. -->
          <p class="cmdk__head">{t('palette.filter_head', locale)}</p>
        {:else if mode === 'add'}
          <!-- The frame's «+» (S5): what it does is make, and it says so first. -->
          <p class="cmdk__head">{t('palette.add_head', locale)}</p>
        {/if}
        <div class="cmdk__search">
          <span class="cmdk__field">
          <svg viewBox="0 0 14 14" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
            <circle cx="6.2" cy="6.2" r="4.2" />
            <path d="M9.4 9.4 12 12" />
          </svg>
          <input
            bind:this={inputEl}
            bind:value={query}
            type="text"
            {placeholder}
            aria-label={t(mode === 'filter' ? 'palette.filter_aria' : mode === 'add' ? 'palette.add_head' : 'palette.search_aria', locale)}
            oninput={() => {
              drill = null;
              cur = 0;
            }}
            onkeydown={onInputKey}
          />
          <span class="cmdk__esc keys">{t('palette.esc', locale)}</span>
          </span>
          <!-- A phone's way out, where the island's «+» was (ADR-305). -->
          <button
            type="button"
            class="cmdk__close hit"
            aria-label={t('palette.close_aria', locale, {
              what: t(mode === 'filter' ? 'palette.filter_head' : mode === 'add' ? 'palette.add_head' : 'palette.search_aria', locale),
            })}
            onclick={() => (open = false)}
            ><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 3.5l7 7M10.5 3.5l-7 7" /></svg></button
          >
        </div>

        <div class="cmdk__list" role="listbox" aria-label={t('palette.results', locale)}>
          {#if mode !== 'add'}
          <p class="cmdk__crumb">
            {#each crumb as c, i (i)}
              {#if i > 0}<span class="cmdk__crumb-sep" aria-hidden="true">›</span>{/if}
              {#if c.here}
                <span class:cmdk__crumb--space={c.space}>{c.label}</span>
              {:else if c.up === ''}
                <button type="button" class="cmdk__crumb-link" class:cmdk__crumb--space={c.space} onclick={goHome}>{c.label}</button>
              {:else if c.up}
                <button type="button" class="cmdk__crumb-link" class:cmdk__crumb--space={c.space} onclick={() => c.up && drillTo(c.up)}>{c.label}</button>
              {:else}
                <span class:cmdk__crumb--space={c.space}>{c.label}</span>
              {/if}
            {/each}
          </p>
          {/if}

          {#if nothingFound || (flatRows.length === 0 && !groups.some((g) => g.note))}
            <p class="cmdk__empty" role="status">{t('picker.no_match', locale)}</p>
          {/if}

          {#each groups as g, gIdx (`${g.key}:${g.header}`)}
            <p class="cmdk__group">{g.header}</p>
            {#if g.rows.length === 0 && g.note}
              <p class="cmdk__note">{g.note}</p>
            {/if}
            {#each g.rows as r, i (r.token)}
              {@const gi = groupOffsets[gIdx] + i}
              {@const aside = rowAside(mode, !GOES.has(r.kind))}
              <div class="cmdk__row" class:cmdk__row--on={gi === cur} class:cmdk__row--staged={mode === 'filter' && isStaged(r.token)}>
                <!-- UN DÍA NO SE FIJA, SE ABRE. La fila principal apila un
                     contenedor en el scope, y eso solo tiene sentido para algo
                     que existe y filtra. Un día es un destino: su fila entera
                     hace lo que hace el botón `open` de las demás, así que no
                     hay dos gestos donde solo hay uno. -->
                <button
                  type="button"
                  class="cmdk__main"
                  role="option"
                  aria-selected={gi === cur}
                  aria-current={r.current ? 'true' : undefined}
                  onmouseenter={() => (cur = gi)}
                  onclick={() => actRow(r)}
                >
                  {#if r.kind === 'create'}
                    <span class="cmdk__dayglyph" aria-hidden="true">+</span>
                  {:else if r.kind === 'scope'}
                    <!-- A scope: the glyph of the first thing it scopes. -->
                    {@const first = r.tokens?.[0] ?? ''}
                    {@const g = markFor(first)}
                    <ScopeGlyph kind={g.kind} accent={g.accent} initials={g.initials} name={g.name} lineKind={g.lineKind} home />
                  {:else if r.kind === 'day'}
                    <!-- No es `ScopeGlyph`: eso dibuja SCOPES, y un día no lo es
                         (ver `Kind`). Añadirle un caso sería estirar su
                         significado para un solo llamador. -->
                    <span class="cmdk__dayglyph" aria-hidden="true">◷</span>
                  {:else if r.kind === 'organization' || r.kind === 'conversation' || r.kind === 'venue' || r.kind === 'performance' || r.kind === 'bolo'}
                    <span class="cmdk__dayglyph" aria-hidden="true">{FOUND_GLYPH[r.kind]}</span>
                  {:else}
                    {#if r.kind === 'contact'}
                      <!-- A contact from the book: a face from outside, no ring. -->
                      <ScopeGlyph kind="person" name={r.name} />
                    {:else}
                      {@const g = markFor(r.token)}
                      <ScopeGlyph kind={g.kind} accent={g.accent} initials={g.initials} name={g.name} lineKind={g.lineKind} home />
                    {/if}
                  {/if}
                  {#if r.kind !== 'create' && r.kind !== 'scope'}
                    <span class="cmdk__kind">{r.kind === 'line' ? lineKindLabel(r.lineKind ?? '', locale) : t(KIND_KEY[r.kind], locale, undefined, r.workspaceId ? tradeFor(r.workspaceId) : undefined)}</span>
                  {/if}
                  <span class="cmdk__name">
                    {r.name}{#if r.kind === 'create' && r.path}<span class="cmdk__path">&nbsp;{r.path}</span>{:else if r.path}<span class="cmdk__path">{' · '}{r.path}</span>{/if}
                  </span>
                  {#if mode === 'filter' && isStaged(r.token)}<span class="cmdk__added">✓ {t('palette.added', locale)}</span>{/if}
                </button>
                {#if aside === 'open'}
                  <button type="button" class="cmdk__aside" onclick={() => openRow(r)}>
                    {t('palette.open', locale)} <span aria-hidden="true">↗</span>
                  </button>
                {:else if aside === 'narrow'}
                  <button
                    type="button"
                    class="cmdk__aside"
                    aria-label={t('palette.narrow_aria', locale, { name: r.name })}
                    onclick={() => narrow(r)}>{t('palette.narrow', locale)}</button
                  >
                {/if}
                {#if r.drill}
                  <button
                    type="button"
                    class="cmdk__chev"
                    aria-label={t('palette.drill_into', locale, { name: r.name })}
                    onclick={() => r.drill && drillTo(r.drill)}>›</button
                  >
                {/if}
              </div>
            {/each}
          {/each}
        </div>

        {#if mode === 'filter'}
        <div class="cmdk__staged">
          <span class="cmdk__staged-lead">{t('palette.building', locale)}</span>
          {#if staged.length === 0}
            <span class="cmdk__staged-all">{t('palette.everything_none', locale)}</span>
          {:else}
            {#each staged as tok (tok)}
              {@const g = markFor(tok)}
              <span class="cmdk__tok">
                <ScopeGlyph kind={g.kind} accent={g.accent} initials={g.initials} name={g.name} lineKind={g.lineKind} home dense />
                <span class="cmdk__tok-label">{labelFor(tok)}</span>
                <button type="button" class="cmdk__tok-x" aria-label={t('palette.unstage', locale, { name: labelFor(tok) })} onclick={() => toggleStage(tok)}>×</button>
              </span>
            {/each}
          {/if}
          <button type="button" class="cmdk__apply" onclick={apply}>
            {staged.length === 0
              ? t('palette.apply', locale)
              : t(staged.length > 1 ? 'palette.apply_n_other' : 'palette.apply_n_one', locale, { n: staged.length })}
          </button>
        </div>
        {/if}

        <div class="cmdk__foot">
          <span class="keys"><b>↑↓</b> {t('picker.hint_move', locale)}</span>
          {#if mode !== 'add'}
            <span class="keys"><b>→</b> {t('palette.hint_drill', locale)}</span>
            <span class="keys"><b>←</b> {t('picker.hint_back', locale)}</span>
          {/if}
          {#if mode === 'filter'}
            <span class="keys"><b>↵</b> {t('palette.hint_toggle', locale)}</span>
            <span class="keys"><b>⌘↵</b> {t('palette.open', locale)}</span>
            <span class="keys"><b>⇧↵</b> {t('palette.hint_apply', locale)}</span>
          {:else if mode === 'add'}
            <span class="keys"><b>↵</b> {t('palette.add_hint', locale)}</span>
            {#if can.note && onJot && query.trim()}
              <button
                type="button"
                class="cmdk__jot"
                onclick={() => {
                  const text = query.trim();
                  open = false;
                  onJot(text);
                }}
                data-testid="palette-jot"
              >
                <b>⇧↵</b> {t('palette.jot_hint', locale)}
              </button>
            {:else if can.note && onJot}
              <span class="keys"><b>⇧↵</b> {t('palette.jot_hint', locale)}</span>
            {/if}
          {:else}
            <span class="keys"><b>↵</b> {t('palette.open', locale)}</span>
            <span class="keys"><b>⇧↵</b> {t('palette.narrow', locale)}</span>
          {/if}
          <span class="cmdk__foot-new">
            {t('palette.new', locale)}
            <button type="button" onclick={() => onPickAction('new-space')}>{t('picker.kind_space', locale)}</button>
            {#if canProject}<button type="button" onclick={() => onPickAction('new-project')}>{t('picker.kind_project', locale)}</button>{/if}
            {#if canLine}<button type="button" onclick={() => onPickAction('new-line')}>{t('picker.kind_line', locale)}</button>{/if}
          </span>
        </div>
      </div>
    </div>
  </dialog>
{/if}

<style>
  /* El glifo del día (y el «+» de crear): mismo hueco y mismo peso que
     `ScopeGlyph`, para que la fila no se descuadre; distinto símbolo, porque
     no es un scope. */
  .cmdk__dayglyph {
    display: inline-grid;
    place-items: center;
    inline-size: 1rem;
    block-size: 1rem;
    font-size: var(--text-s);
    color: var(--text-faint);
  }
  .cmdk__jot {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2xs);
    padding-block: var(--line-hairline);
    padding-inline: var(--space-xs);
    border: var(--line-hairline) solid var(--border-color-dark);
    border-radius: var(--btn-border-radius);
    background: none;
    color: var(--text-color);
    font: inherit;
    cursor: pointer;
  }
  .cmdk__jot:hover {
    background: var(--bg-hover);
  }

  /* The top layer's box, and nothing of its own: the scrim draws. */
  .cmdk__layer {
    position: fixed;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    max-inline-size: none;
    max-block-size: none;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    overflow: visible;
  }
  .cmdk__layer::backdrop {
    background: transparent;
  }
  .cmdk__scrim {
    position: fixed;
    inset: 0;
    z-index: var(--z-modal);
    background: color-mix(in oklch, var(--text-color) 28%, transparent);
    backdrop-filter: blur(2px);
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding-block-start: 12vh;
  }

  .cmdk {
    inline-size: min(40rem, 94vw);
    background: var(--bg-ultra-light);
    border: var(--line-hairline) solid var(--border-color-dark);
    border-radius: var(--radius-xl);
    box-shadow: var(--box-shadow-3);
    overflow: hidden;
  }

  /* «Ver solo…»: the filter's name, in the voice of the scope dialog's
     «Ámbito» (a label, not a block head). */
  .cmdk__head {
    margin: 0;
    padding-block: var(--space-s) 0;
    padding-inline: var(--space-m);
    font-size: var(--text-xs);
    color: var(--text-faint);
  }

  .cmdk__search {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    padding-block: var(--space-s);
    padding-inline: var(--space-m);
    border-block-end: var(--line-hairline) solid var(--border-color-light);
    color: var(--text-muted);
  }
  .cmdk__search input {
    flex: 1;
    min-inline-size: 0;
    border: 0;
    outline: none;
    background: none;
    font-family: var(--font-sans);
    font-size: var(--text-m);
    color: var(--text-color);
  }
  .cmdk__search input::placeholder {
    font-size: var(--text-s);
    color: color-mix(in oklch, var(--text-faint) 55%, transparent);
  }
  /* The field's own cell: nothing of its own beside a phone (below). */
  .cmdk__field {
    display: contents;
  }
  .cmdk__close {
    display: none;
  }
  .cmdk__esc {
    flex: none;
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    letter-spacing: var(--tracking-s);
    color: var(--text-faint);
  }

  .cmdk__list {
    max-block-size: 52vh;
    overflow: auto;
    padding: var(--space-xs);
  }
  .cmdk__crumb {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    margin: 0;
    padding-block: var(--space-s) var(--space-xs);
    padding-inline: var(--space-s);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    letter-spacing: var(--tracking-xl);
    text-transform: uppercase;
    color: var(--text-faint);
  }
  .cmdk__crumb-link {
    background: none;
    border: 0;
    padding: 0;
    font: inherit;
    letter-spacing: inherit;
    text-transform: inherit;
    color: var(--text-muted);
    cursor: pointer;
  }
  .cmdk__crumb-link:hover {
    color: var(--text-color);
    text-decoration: none;
  }
  /* Only the space crumb drops the trail's uppercase — the rest keeps its caps
     and every crumb keeps the mono letter-spacing. */
  .cmdk__crumb--space {
    text-transform: none;
  }
  .cmdk__group {
    margin: 0;
    padding-block: var(--space-s) var(--space-2xs);
    padding-inline: var(--space-s);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    letter-spacing: var(--tracking-xl);
    text-transform: uppercase;
    color: var(--text-faint);
  }
  .cmdk__row {
    display: flex;
    align-items: center;
    border-radius: var(--radius-l);
  }
  .cmdk__row--on {
    background: var(--bg-light);
  }
  .cmdk__main {
    flex: 1;
    min-inline-size: 0;
    display: flex;
    align-items: center;
    gap: var(--space-s);
    padding-block: var(--space-s);
    padding-inline: var(--space-s);
    border: 0;
    background: none;
    text-align: start;
    cursor: pointer;
    font-family: inherit;
    color: var(--text-color);
  }
  /* The saved scope on screen: its name in ink's weight, as the tag says it. */
  .cmdk__main[aria-current='true'] .cmdk__name {
    font-weight: 500;
  }
  .cmdk__kind {
    flex: none;
    /* «organización» / «organisation» is the longest word the column says. */
    inline-size: 5.75rem;
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    letter-spacing: var(--tracking-m);
    text-transform: uppercase;
    color: var(--text-faint);
  }
  .cmdk__name {
    flex: 1;
    min-inline-size: 0;
    font-size: var(--text-s);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .cmdk__path {
    color: var(--text-faint);
    font-size: var(--text-s);
  }
  .cmdk__added {
    flex: none;
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    color: var(--signal-done);
  }
  .cmdk__aside {
    flex: none;
    border: 0;
    background: none;
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    letter-spacing: var(--tracking-s);
    color: var(--text-faint);
    cursor: pointer;
    padding-block: var(--space-xs);
    padding-inline: var(--space-s);
    border-radius: var(--radius-s);
    white-space: nowrap;
  }
  .cmdk__aside:hover {
    color: var(--text-color);
    background: color-mix(in oklch, var(--text-color) 8%, transparent);
  }
  .cmdk__chev {
    flex: none;
    inline-size: 2rem;
    align-self: stretch;
    border: 0;
    background: none;
    color: var(--text-faint);
    font-size: var(--text-l);
    cursor: pointer;
    border-radius: var(--radius-l);
  }
  .cmdk__chev:hover {
    background: color-mix(in oklch, var(--text-color) 10%, transparent);
    color: var(--text-color);
  }
  .cmdk__empty {
    margin: 0;
    padding: var(--space-l);
    text-align: center;
    color: var(--text-muted);
    font-style: italic;
    font-family: var(--font-display);
  }
  /* A group with nothing to list but something to say. Quieter than a row
     and quieter than the global empty state: it is a status, not a result. */
  .cmdk__note {
    margin: 0;
    padding: var(--space-2xs) var(--space-m) var(--space-s);
    color: var(--text-faint);
    font-size: var(--text-xs);
    font-style: italic;
  }

  .cmdk__staged {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-xs);
    padding-block: var(--space-s);
    padding-inline: var(--space-m);
    border-block-start: var(--line-hairline) solid var(--border-color-light);
    background: var(--bg-light);
  }
  .cmdk__staged-lead {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    letter-spacing: var(--mono-letter-spacing-loose);
    text-transform: uppercase;
    color: var(--text-faint);
  }
  .cmdk__staged-all {
    font-family: var(--font-display);
    font-style: italic;
    font-size: var(--text-s);
    color: var(--text-muted);
  }
  .cmdk__tok {
    --glyph: 0.6875rem; /* smaller glyph inside the compact building pills */
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    padding-block: var(--space-2xs);
    padding-inline: var(--space-xs) var(--space-xs);
    border-radius: var(--radius-circle);
    border: var(--line-hairline) solid var(--border-color-dark);
    background: var(--bg-ultra-light);
    font-size: var(--text-s);
    line-height: 1;
  }
  .cmdk__tok-label {
    line-height: 1;
  }
  .cmdk__tok-x {
    border: 0;
    background: none;
    color: var(--text-faint);
    cursor: pointer;
    font-size: var(--text-s);
    padding: 0;
  }
  .cmdk__tok-x:hover {
    color: var(--text-color);
  }
  .cmdk__apply {
    margin-inline-start: auto;
    border: 0;
    border-radius: var(--btn-border-radius);
    background: var(--text-color);
    color: var(--bg);
    padding-block: var(--space-xs);
    padding-inline: var(--space-m);
    font-family: var(--font-sans);
    font-size: var(--text-s);
    cursor: pointer;
  }
  .cmdk__apply:hover {
    background: var(--fill-ink-hover);
  }

  .cmdk__foot {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-xs) var(--space-s);
    padding-block: var(--space-s);
    padding-inline: var(--space-m);
    border-block-start: var(--line-hairline) solid var(--border-color-light);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    letter-spacing: var(--tracking-s);
    color: var(--text-faint);
  }
  .cmdk__foot > span {
    white-space: nowrap;
  }
  .cmdk__foot b {
    color: var(--text-muted);
    font-weight: 500;
  }
  .cmdk__foot-new {
    margin-inline-start: auto;
    display: inline-flex;
    align-items: center;
    gap: var(--space-xs);
  }
  .cmdk__foot-new button {
    border: var(--line-hairline) dashed var(--border-color-dark);
    border-radius: var(--btn-border-radius);
    background: none;
    color: var(--text-faint);
    font-family: inherit;
    font-size: var(--text-xs);
    padding-block: var(--line-hairline);
    padding-inline: var(--space-xs);
    cursor: pointer;
  }
  .cmdk__foot-new button:hover {
    color: var(--text-color);
    border-color: var(--text-muted);
  }

  /* ON A PHONE, AT THE FOOT (ADR-305): the island's capsule opens into the
     field. The panel rests on the keyboard when it is up, else where the
     island was (over the bar of sections); the field is its last row, a
     capsule with the × beside it at the island's measures, and the results
     read upward from it. The keyboard hints go: there are no keys. */
  @media (max-width: 47.999rem) {
    .cmdk__scrim {
      align-items: flex-end;
      padding: 0;
      padding-block-end: max(var(--keyboard), var(--lensbar-block));
    }
    .cmdk {
      display: flex;
      flex-direction: column;
      inline-size: 100%;
      max-block-size: calc(100dvh - var(--keyboard) - var(--sheet-top));
      border-inline: 0;
      border-block-end: 0;
      border-end-start-radius: 0;
      border-end-end-radius: 0;
    }
    .cmdk__list {
      order: 1;
      flex: 1 1 auto;
      min-block-size: 0;
      max-block-size: none;
    }
    .cmdk__staged {
      order: 2;
    }
    .cmdk__foot {
      order: 3;
    }
    .cmdk__foot > .keys {
      display: none;
    }
    .cmdk__search {
      order: 4;
      gap: var(--space-s);
      block-size: var(--isle-row);
      box-sizing: content-box;
      padding-block: var(--space-xs);
      padding-inline: var(--space-l);
      border-block-end: 0;
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .cmdk__field {
      display: flex;
      flex: 1 1 auto;
      align-items: center;
      gap: var(--space-s);
      min-inline-size: 0;
      block-size: var(--control-size-m);
      padding-inline: var(--space-m);
      border: var(--line-hairline) solid var(--text-muted);
      border-radius: var(--radius-circle);
      background: var(--bg);
    }
    /* A field on a touch screen is never under 16 px (Safari zooms in). */
    .cmdk__search input,
    .cmdk__search input::placeholder {
      font-size: var(--text-field-min);
    }
    .cmdk__esc {
      display: none;
    }
    .cmdk__close {
      position: relative;
      flex: none;
      display: inline-grid;
      place-items: center;
      inline-size: var(--control-size-m);
      block-size: var(--control-size-m);
      padding: 0;
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-circle);
      background: var(--bg);
      color: var(--heading-color);
      cursor: pointer;
    }
    .cmdk__close svg {
      inline-size: 0.875rem;
      block-size: 0.875rem;
      fill: none;
      stroke: currentColor;
      stroke-width: var(--mark-stroke);
      stroke-linecap: round;
    }
    .cmdk__close:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
  }
  @media (max-width: 47.999rem) and (prefers-reduced-motion: no-preference) {
    .cmdk {
      animation: cmdk-rise var(--morph-duration) var(--ease-snappy);
    }
  }
  @keyframes cmdk-rise {
    from {
      transform: translateY(var(--sheet-slide));
      opacity: 0;
    }
  }
</style>
