<script lang="ts">
  /**
   * PeekHost: where the sheet lives (ADR-300, over ADR-139 p1 A), mounted
   * once in the shell. It draws what the address bar has open (`?peek=`,
   * `$lib/peek`) in the one frame (`Peek`), with the record its page draws,
   * and it catches the links that should open a peek instead of leaving the
   * lens. A link opens the sheet growing from what was touched: the card or
   * row around the link (`[data-peek-from]`, else the link itself).
   *
   * THE LINKS STAY LINKS. Every lens already points at a performance, a
   * conversation or a person with a plain `<a href>` to its page, so the
   * vistazo is a reading of the click, not a new prop on forty components:
   * a plain click on such a link, from a lens or from inside the panel,
   * opens the peek; a ⌘-click, a middle click or «abrir completa» still
   * opens the page. A bolo's row in Cuentas and a date have no page, so
   * their links peek from anywhere. A link marked `data-peek="off"` is left
   * alone. The listener sits on <body>: after every component's own click
   * (Svelte delegates to the app root, inside it) and before SvelteKit's
   * router (on <html>), which steps aside on a prevented click.
   */
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { createQuery } from '@tanstack/svelte-query';
  import { activeProjectsQueryOptions, workspacesQueryOptions } from '$lib/nav-queries';
  import { usePins } from '$lib/stores/pins.svelte';
  import { fullHref, peekFromLink, peekOpensFrom, formatPeek, opensInSheet, type PeekTarget } from '$lib/peek';
  import { backInPeek, closePeek, currentPeek, openPeek, peekBack, peekClosed, peekSheet } from '$lib/peek.svelte';
  import { appLocale, LOCALE_TAG, t } from '$lib/i18n';
  import { formatDay } from '$lib/datetime';
  import Peek from './Peek.svelte';
  import { lazy } from '$lib/lazy.svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { MOBILE_QUERY } from '$lib/breakpoints';

  /** The frame's «Añadir», opened for what the sheet has open (ADR-305). */
  let { onadd }: { onadd?: (here: { path: string; search: string }) => void } = $props();

  const locale = appLocale();
  const phone = new MediaQuery(MOBILE_QUERY, false);

  let target = $derived(currentPeek());
  let key = $derived(target ? formatPeek(target) : '');
  // What the record was opened with, kept after the sheet closes. A record's
  // props are getters: closing makes `target` null BEFORE its branch is torn
  // down, and a record still loading (a query that answers mid-close, a
  // teardown) reads them once more. It reads the last thing it was, never null;
  // whether a record is drawn at all still asks `target`.
  let lastShown: PeekTarget | null = null;
  let shown = $derived.by(() => (target ? (lastShown = target) : lastShown));

  // The records are each a page of their own, and Hoy paints without any:
  // each kind's code arrives the first time a peek of it opens ($lib/lazy).
  const records = {
    day: lazy(() => import('$lib/components/record/DayRecord.svelte')),
    date: lazy(() => import('$lib/components/record/DateRecord.svelte')),
    bolo: lazy(() => import('$lib/components/record/BoloRecord.svelte')),
    performance: lazy(() => import('$lib/components/record/PerformanceRecord.svelte')),
    conversation: lazy(() => import('$lib/components/record/ConversationRecord.svelte')),
    person: lazy(() => import('$lib/components/record/PersonRecord.svelte')),
    organization: lazy(() => import('$lib/components/record/OrganizationRecord.svelte')),
    venue: lazy(() => import('$lib/components/record/VenueRecord.svelte')),
  };
  $effect(() => {
    if (target) void records[target.kind].load();
  });
  // An address that arrives with a peek of what needs the whole screen (a
  // conversation pasted from a desktop): on a phone that thing opens its
  // page, as a tap would (ADR-248 § 2). A performance stays in the sheet.
  $effect(() => {
    if (!target || !phone.current || opensInSheet(target)) return;
    const href = fullHref(target);
    if (href) void goto(href, { replaceState: true });
  });

  const KIND_WORD: Record<PeekTarget['kind'], string> = {
    day: 'peek.kind_day',
    date: 'peek.kind_date',
    bolo: 'peek.kind_bolo',
    performance: 'peek.kind_performance',
    conversation: 'peek.kind_conversation',
    person: 'peek.kind_person',
    organization: 'peek.kind_organization',
    venue: 'peek.kind_venue',
  };

  // A bolo's «Abrir en Cuentas» keeps your scope when it already shows the
  // project (`booksHref`): the shell has both caches warm.
  const pins = usePins();
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  const wsQuery = createQuery(workspacesQueryOptions());
  function spaceOfProject(projectId: string): string | null {
    const p = ($projectsQuery.data?.items ?? []).find((x) => x.id === projectId);
    return (p && ($wsQuery.data?.items ?? []).find((w) => w.id === p.workspace_id)?.slug) || null;
  }

  let label = $derived(target ? t('peek.label', locale, { kind: t(KIND_WORD[target.kind], locale) }) : '');

  // The lens under the sheet: the × says where it goes back to, and the head
  // says where you are, until the record says it better (`setPeekWhere`).
  const LENS_WORD: Record<string, string> = {
    today: 'lens.desk',
    planner: 'lens.planner',
    conversations: 'lens.conversations',
    books: 'lens.money',
  };
  let lens = $derived.by(() => {
    const m = /^\/h\/(today|planner|conversations|books)\/?$/.exec(page.url.pathname);
    return m ? t(LENS_WORD[m[1]!]!, locale) : null;
  });
  let closeLabel = $derived(lens ? t('peek.close_to', locale, { lens }) : t('peek.close', locale));
  /* THE HEAD SAYS WHERE YOU ARE, THE FICHA ITS TITLE (ADR-300 § 7, ADR-307):
     «Hoy · sáb 30 nov». What was touched names its day (`data-peek-day`, on
     Hoy's card and rows as in the Planner); a lens that knows better says it
     with `setPeekWhere` (the Planner's day view). Without a day, the lens and
     the kind of thing. */
  let touchedDay = $derived(peekSheet.from?.closest<HTMLElement>('[data-peek-day]')?.dataset.peekDay ?? null);
  let where = $derived.by(() => {
    if (!target) return '';
    if (peekSheet.where && peekSheet.where.key === key) return peekSheet.where.text;
    const day = target.kind === 'day' ? target.day : touchedDay;
    if (lens && day) return `${lens} · ${formatDay(day, { locale: LOCALE_TAG[locale] })}`;
    const kind = t(KIND_WORD[target.kind], locale);
    return lens ? t('peek.where', locale, { lens, kind }) : kind;
  });
  let back = $derived(target ? peekBack() : null);
  let depth = $derived(back ? 2 : 1);

  // Closed by any road (the system's Back too): what was touched is back in
  // its place, with the focus.
  let wasOpen = false;
  $effect(() => {
    const isOpen = Boolean(target);
    if (wasOpen && !isOpen) peekClosed();
    wasOpen = isOpen;
  });

  let full = $derived.by(() => {
    if (!target) return null;
    // On a phone the sheet is the record: its page stays for shared links
    // and the offline cache, not as a second door (ADR-300). A bolo's home
    // is another lens, and that door stays.
    if (phone.current && target.kind !== 'bolo') return null;
    // Over Cuentas a bolo is already at home (K7): no «Abrir en Cuentas».
    if (target.kind === 'bolo' && page.url.pathname.replace(/\/$/, '') === '/h/books') return null;
    const here = target.kind === 'bolo' ? { pins: pins.pins, workspaceSlug: spaceOfProject(target.projectId) } : undefined;
    const href = fullHref(target, here);
    if (!href) return null;
    return { href, label: t(target.kind === 'bolo' ? 'peek.open_books' : 'peek.open_full', locale) };
  });

  // THE SHEET'S OWN «+» (ADR-305): the sheet covers the frame's, so its head
  // carries one that adds where you are, as the frame's «+» does on that
  // thing's page: «Aquí» is what its page makes (`hereKinds`). A date has no
  // page: the lens under it says.
  let add = $derived.by(() => {
    if (!target || !onadd) return null;
    const href = fullHref(target);
    const url = href ? new URL(href, 'http://h') : null;
    const here = { path: url?.pathname ?? page.url.pathname, search: url?.search ?? page.url.search };
    return { label: t('peek.add_here', locale), onadd: () => onadd(here) };
  });

  /** A plain left click, on a link this page would otherwise follow. */
  function onBodyClick(event: MouseEvent) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const el = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!(el instanceof HTMLAnchorElement)) return;
    if (el.hasAttribute('download') || (el.target && el.target !== '_self')) return;
    if (el.closest('[data-peek="off"]')) return;
    const here = new URL(location.href);
    const next = peekFromLink(new URL(el.href, here), here);
    if (!next || !peekOpensFrom(next, here.pathname, Boolean(el.closest('.peek')), phone.current)) return;
    event.preventDefault();
    openPeek(next, { from: el.closest('[data-peek-from]') ?? el });
  }

  onMount(() => {
    document.body.addEventListener('click', onBodyClick);
    return () => document.body.removeEventListener('click', onBodyClick);
  });
</script>

<Peek
  open={Boolean(target)}
  {label}
  {where}
  {back}
  {closeLabel}
  {full}
  {depth}
  phone={phone.current}
  {add}
  contentKey={key}
  onclose={(opts) => void closePeek(opts)}
  onback={backInPeek}
>
  {#key key}
    {#if target}
      {#if shown?.kind === 'day' && records.day.component}
        <records.day.component day={shown.day} />
      {:else if shown?.kind === 'date' && records.date.component}
        <records.date.component id={shown.id} />
      {:else if shown?.kind === 'bolo' && records.bolo.component}
        <records.bolo.component projectId={shown.projectId} id={shown.id} />
      {:else if shown?.kind === 'performance' && records.performance.component}
        <records.performance.component workspaceSlug={shown.ws} slug={shown.slug} inPeek />
      {:else if shown?.kind === 'conversation' && records.conversation.component}
        <records.conversation.component workspaceSlug={shown.ws} slug={shown.slug} inPeek />
      {:else if shown?.kind === 'person' && records.person.component}
        <records.person.component workspaceSlug={shown.ws} slug={shown.slug} inPeek />
      {:else if shown?.kind === 'organization' && records.organization.component}
        <records.organization.component workspaceSlug={shown.ws} slug={shown.slug} inPeek />
      {:else if shown?.kind === 'venue' && records.venue.component}
        <records.venue.component workspaceSlug={shown.ws} slug={shown.slug} inPeek />
      {/if}
    {/if}
  {/key}
</Peek>
