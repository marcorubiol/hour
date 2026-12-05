<script lang="ts">
  /**
   * LensSwitcher: Today · Planner · Conversations · Books (ADR-065/067/075),
   * mounted ONCE, in the shell's frame (ADR-140). The same object on every
   * page of /app, so it never moves: on a desktop it opens the top bar; on a
   * phone it is the bar at the foot of the screen, the four words.
   *
   * What it marks:
   *   - on a lens, that lens, filled: «you are here» (`aria-current="page"`);
   *   - anywhere else (a record, a project, Settings), none (ADR-167 § 2). The
   *     soft stroke on the lens you came from read as «you are here» on a page
   *     that is not that lens; the record's crumb says where the thing hangs.
   *
   * Links in a `nav`, not tabs: each one goes to another page, so it can open
   * in a new tab or be long-pressed on a phone (Desk review, móvil #7).
   *
   * Touching the lens on screen refreshes it (ADR-340 § 2): what is open over
   * its door closes, else it goes up, else it refreshes (`$lib/lens-refresh`).
   * The lens touched is the mark while it refreshes: a line runs under its
   * word, where the eye already is, over nothing of the page's.
   */
  import { onMount } from 'svelte';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { page } from '$app/state';
  import { afterNavigate, goto } from '$app/navigation';
  import { doorBack, lensTap, refreshActive, refreshMark, watchReturn } from '$lib/lens-refresh.svelte';
  import { useLens, type Lens } from '$lib/stores/lens.svelte';
  import { appLocale, t } from '$lib/i18n';
  import { moneyAccessAnyQueryOptions } from '$lib/bolo-queries';
  import { lensOn, routedLensOf } from '$lib/lenses.svelte';

  const lens = useLens();
  const locale = appLocale();

  // Desk is the home/digest, not a peer lens (grill 2026-07-23): it gets its own
  // pill; the segmented "view as" holds only the three concern lenses.
  // Cuentas only for whoever reads money in some project (ADR-117).
  // Conversations for everyone: without Converses (ADR-124) its Difusión view
  // is gone but its Equipo view stays, the team's threads (ADR-134). Cuentas
  // keeps its place but draws nothing until an explicit «yes»: it does not
  // blink in for those who have it, nor flash its name at those who do not.
  // And a lens shows only where the space uses it (ADR-132): on AND access.
  const moneyAccess = createQuery(moneyAccessAnyQueryOptions());
  let moneyPending = $derived($moneyAccess.isPending);
  let VIEW_AS = $derived<{ id: Lens; label: string }[]>(
    [
      { id: 'planner' as const, label: t('lens.planner', locale) },
      { id: 'conversations' as const, label: t('lens.conversations', locale) },
      ...($moneyAccess.data?.read_money === true || moneyPending
        ? [{ id: 'books' as const, label: t('lens.money', locale) }]
        : []),
    ].filter((v) => lensOn(v.id)),
  );

  /** The lens on screen, when the page is one. */
  let active = $derived(routedLensOf(page.url.pathname));

  const pick = (view: Lens) => lens.set(view);
  const again = t('lens.again', locale);

  /* THE LENS ON SCREEN, TOUCHED AGAIN (ADR-340 § 2). What is open over its
     door is read at the touch, from the address and the page (never kept
     from a navigation this frame may have mounted after: the first touch
     after opening the app is a touch like any other). */
  const queryClient = useQueryClient();
  let arrivedAt = 0;
  afterNavigate(({ to, from }) => {
    if ((to ? routedLensOf(to.url.pathname) : null) !== (from ? routedLensOf(from.url.pathname) : null)) arrivedAt = performance.now();
  });
  onMount(() => watchReturn(queryClient, locale));
  function touchedAgain(e: MouseEvent, id: Lens) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const back = doorBack(id, new URL(location.href), (href) => void goto(href));
    const act = lensTap({ atDoor: !back, scrollY: window.scrollY, sinceArrival: performance.now() - arrivedAt });
    if (act === 'door') back?.();
    else if (act === 'up') window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    else if (act === 'refresh') void refreshActive(queryClient, locale, true);
  }
  const onLens = (e: MouseEvent, id: Lens) => {
    if (active === id) touchedAgain(e, id);
    pick(id);
  };
</script>

<nav class="lensswitch-wrap" aria-label={t('lens.nav_aria', locale)} data-testid="lens-nav">
  <a
    href="/app/today"
    class="lensswitch__home"
    class:is-on={active === 'desk'}
    aria-current={active === 'desk' ? 'page' : undefined}
    aria-describedby={active === 'desk' ? 'lens-again' : undefined}
    title={active === 'desk' ? again : undefined}
    data-refreshing={active === 'desk' && refreshMark.on ? '' : undefined}
    onclick={(e) => onLens(e, 'desk')}
  >
    <span class="lensswitch__word">{t('lens.desk', locale)}</span>
  </a>
  <!-- Hoy is the portada and the digest (ADR-088), not a fourth lens: a
       hairline stands it apart. Drawing only; the nav keeps its four links. -->
  <span class="lensswitch__apart" aria-hidden="true"></span>
  <div class="lensswitch">
    {#each VIEW_AS as v (v.id)}
      <a
        href="/app/{v.id}"
        aria-current={active === v.id ? 'page' : undefined}
        aria-describedby={active === v.id ? 'lens-again' : undefined}
        title={active === v.id ? again : undefined}
        data-refreshing={active === v.id && refreshMark.on ? '' : undefined}
        class:is-on={active === v.id}
        class:is-reserved={v.id === 'books' && moneyPending}
        aria-hidden={v.id === 'books' && moneyPending ? 'true' : undefined}
        tabindex={v.id === 'books' && moneyPending ? -1 : undefined}
        onclick={(e) => onLens(e, v.id)}
      >
        <span class="lensswitch__word">{v.label}</span>
      </a>
    {/each}
  </div>
  <!-- What touching the lens on screen does, said to a screen reader (and,
       on a desk, the pointer's quiet title); and what the refresh did. -->
  <span id="lens-again" class="visually-hidden">{again}</span>
  <p class="visually-hidden" aria-live="polite" data-testid="refresh-said">{refreshMark.said}</p>
</nav>

<style>
  .is-reserved {
    visibility: hidden;
  }
  .lensswitch-wrap {
    display: inline-flex;
    align-items: center;
    gap: var(--lens-apart);
  }
  /* The rule between Hoy and the three lenses: a hairline the height of the
     word, centred in the air the wrap's gap gives it on each side. */
  .lensswitch__apart {
    flex: none;
    align-self: center;
    inline-size: var(--line-hairline);
    block-size: 1lh;
    font-size: var(--text-s);
    background: var(--lens-apart-rule);
  }
  .lensswitch__home,
  .lensswitch a {
    display: inline-flex;
    align-items: center;
    min-block-size: var(--touch-target);
    padding-block: var(--space-2xs);
    padding-inline: var(--space-m);
    border-radius: var(--radius-circle);
    font-family: var(--font-sans);
    font-size: var(--text-s);
    color: var(--text-muted);
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background var(--transition),
      color var(--transition),
      border-color var(--transition),
      box-shadow var(--transition);
  }
  .lensswitch__home {
    border: var(--line-hairline) solid var(--border-color-dark);
    background: var(--bg-ultra-light);
  }
  .lensswitch {
    display: inline-flex;
    background: var(--bg-ultra-light);
    border: var(--line-hairline) solid var(--border-color-dark);
    border-radius: var(--radius-circle);
    padding: var(--space-2xs);
  }
  .lensswitch a {
    border: 0;
    background: transparent;
  }
  .lensswitch__home:hover,
  .lensswitch a:hover {
    color: var(--text-color);
  }
  .lensswitch__home.is-on {
    border-color: var(--text-color);
  }
  .lensswitch__home.is-on,
  .lensswitch a.is-on {
    background: var(--text-color);
    color: var(--bg);
  }

  /* THE REFRESH'S MARK (ADR-340 § 2): while the lens touched asks again, a
     line runs under its word, in the word's own ink. It sits in the bar, so
     no header of a page covers it and it covers nothing of the page. */
  .lensswitch__word {
    position: relative;
  }
  [data-refreshing] .lensswitch__word::after {
    content: '';
    position: absolute;
    inset-inline: 0;
    inset-block-end: 0;
    block-size: var(--line);
    background: linear-gradient(currentColor, currentColor) no-repeat;
    background-size: var(--refresh-run) 100%;
    animation: lens-refresh var(--duration-spin) var(--ease-gentle) infinite alternate;
  }
  @keyframes lens-refresh {
    from {
      background-position: 0 0;
    }
    to {
      background-position: 100% 0;
    }
  }
  /* Reduced motion: the whole line, breathing, instead of running. */
  @keyframes lens-refresh-still {
    to {
      opacity: 0.3;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    [data-refreshing] .lensswitch__word::after {
      background-size: 100% 100%;
      animation-name: lens-refresh-still;
    }
  }

  /* Wide, the rail's cut (64rem, $lib/breakpoints). A tablet with the rail beside it: the bar is narrower than the four
     pills with their desktop air, so they give up half of it. */
  @media (min-width: 48rem) and (max-width: 63.999rem) {
    .lensswitch__home,
    .lensswitch a {
      padding-inline: var(--space-s);
    }
  }

  /* A phone: the bar at the foot of the screen (ADR-140). The four words,
     no icons, in the app's mono voice. Each link is a whole cell of the row
     (the target, 44px tall, invisible); the cells grow alike, so the air
     between the words is the same everywhere. The word is marked as the
     ledger's tabs mark theirs (Cuentas): ink and the rule that underlines a
     choice (--line), never a fill, which crowded its neighbours (Marco,
     24-10).
     The bar keeps its own air above and under the row (--lensbar-pad), and
     the home indicator's inset is added under that, never folded into it.
     No rule on top: the thumb's island sits on the bar (ADR-305) and the
     two are one foot, the island's fade the only edge. */
  @media (max-width: 47.999rem) {
    /* An open conversation is a chat at full screen (punto 110): the bar
       steps out, and the conversation's own head leads back to the list. */
    :global(:root:has([data-chat-open])) .lensswitch-wrap {
      display: none;
    }
    .lensswitch-wrap {
      position: fixed;
      inset-inline: 0;
      inset-block-end: 0;
      z-index: var(--z-sticky);
      display: flex;
      align-items: stretch;
      gap: 0;
      padding-block: var(--lensbar-pad) var(--lensbar-foot);
      padding-inline: max(var(--space-2xs), env(safe-area-inset-left)) max(var(--space-2xs), env(safe-area-inset-right));
      background: var(--bg);
    }
    .lensswitch {
      display: contents;
    }
    /* The same rule in the bar: between Hoy's cell and the three, the word's
       height, no air of its own (each cell already has it). */
    .lensswitch__apart {
      font-size: var(--text-xs);
    }
    .lensswitch__home,
    .lensswitch a,
    .lensswitch__home.is-on,
    .lensswitch a.is-on {
      flex: 1 1 auto;
      justify-content: center;
      block-size: var(--lensbar-height);
      min-block-size: 0;
      padding: 0;
      border: 0;
      border-radius: 0;
      background: transparent;
      box-shadow: none;
      color: var(--text-muted);
    }
    .lensswitch__word {
      padding-block: var(--space-2xs);
      border-block-end: var(--line) solid transparent;
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--mono-letter-spacing);
      text-transform: uppercase;
      transition:
        color var(--transition),
        border-color var(--transition);
    }
    .is-on .lensswitch__word {
      color: var(--text-color);
      border-block-end-color: var(--text-color);
    }
    /* Refreshing, the word's own rule is the line that runs. */
    .is-on[data-refreshing] .lensswitch__word {
      border-block-end-color: transparent;
    }
    [data-refreshing] .lensswitch__word::after {
      inset-block-end: calc(-1 * var(--line));
    }
  }
</style>
