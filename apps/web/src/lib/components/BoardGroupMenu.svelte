<script lang="ts">
  /**
   * THE GROUP'S HEAD ON THE BOARD (ADR-338 § 3 and 4): a pill with how many
   * share the line and the group's word under it, no face (a group is not a
   * person). Touched, a menu anchored to it says who they are and lets one
   * out to a line of their own, or all of them («por separado»). View state:
   * the page keeps it, never stored, never data.
   *
   * The browser's `popover` (as `ConceptHint`): the top layer, so no cell of
   * the stuck heads clips it; light dismiss and Escape come with it. Here:
   * the panel set under the band of heads (never over a name of the second
   * height), from the pill, inside the screen; the keys of a menu (arrows,
   * Home, End; Tab leaves); the focus back on the pill, or, when the pill is
   * gone with its group, on the head of who was taken out, else on the
   * Board's way back. Never a scroll: the reader stays where they read.
   *
   * The word: with marks («VR FP», two groups or more) the marks and the ▾
   * are always seen; «reparto» goes before them only when it fits whole
   * (else it wraps out of sight and stays in the pill's name and the menu's
   * title). Alone, «reparto» fades at its end and the ▾ stays.
   */
  import { tick } from 'svelte';
  import Avatar from '$lib/components/Avatar.svelte';

  interface Props {
    count: number;
    word: string;
    /** «VR FP»: what tells this group from another (two groups or more). */
    marks?: string;
    members: readonly { id: string; name: string }[];
    /** The pill's name: «reparto: 4 personas, Anouk Vidal, …». */
    label: string;
    /** The menu's title: «4 hacen lo mismo». */
    title: string;
    /** A row's verb, seen («Separar»). */
    pullWord: string;
    /** A row's whole name, heard («Separar a Anouk Vidal en su propia línea»). */
    pullLabel: (name: string) => string;
    /** «Ver por separado». */
    apartWord: string;
    onPull: (id: string) => void;
    onApart: () => void;
  }
  let { count, word, marks, members, label, title, pullWord, pullLabel, apartWord, onPull, onApart }: Props = $props();

  const id = $props.id();
  let open = $state(false);
  let trigger = $state<HTMLButtonElement>();
  let panel = $state<HTMLElement>();

  const items = () => [...(panel?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];

  /** Under the band of heads, from the pill's start; above it if it does not fit; never off the screen. */
  function place() {
    if (!trigger || !panel) return;
    const t = trigger.getBoundingClientRect();
    const band = trigger.closest('[data-board-band]')?.getBoundingClientRect();
    const b = { left: t.left, top: band?.top ?? t.top, bottom: band?.bottom ?? t.bottom };
    const gap = parseFloat(getComputedStyle(document.documentElement).fontSize) / 2;
    const w = panel.offsetWidth;
    const h = panel.offsetHeight;
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const left = Math.max(gap, Math.min(b.left, vw - w - gap));
    const below = b.bottom + gap;
    const top = below + h <= vh - gap ? below : b.top - gap - h >= gap ? b.top - gap - h : Math.max(gap, vh - gap - h);
    panel.style.setProperty('--bgm-x', `${left}px`);
    panel.style.setProperty('--bgm-y', `${top}px`);
  }

  function ontoggle(e: ToggleEvent) {
    open = e.newState === 'open';
    if (open) {
      place();
      items()[0]?.focus({ preventScroll: true });
      // Escape: back on the pill. A touch outside leaves the focus where it went.
    } else if (document.activeElement === document.body || panel?.contains(document.activeElement)) back();
  }

  /** The focus back on the pill; with its group gone, on who was taken out; else on the Board's way back. */
  function back(out?: string) {
    const to =
      (trigger?.isConnected ? trigger : null) ??
      (out ? document.querySelector<HTMLElement>(`[data-board-line="person:${CSS.escape(out)}"]`) : null) ??
      document.querySelector<HTMLElement>('[data-board-return]');
    to?.focus({ preventScroll: true });
  }

  async function act(run: () => void, out?: string) {
    panel?.hidePopover();
    run();
    await tick();
    back(out);
  }

  function onkeydown(e: KeyboardEvent) {
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => {
      e.preventDefault();
      list[(i + list.length) % list.length]?.focus({ preventScroll: true });
    };
    if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(list.length - 1);
    else if (e.key === 'Tab') panel?.hidePopover();
  }

  $effect(() => {
    if (!open) return;
    const follow = () => place();
    window.addEventListener('scroll', follow, { capture: true, passive: true });
    window.addEventListener('resize', follow, { passive: true });
    return () => {
      window.removeEventListener('scroll', follow, { capture: true });
      window.removeEventListener('resize', follow);
    };
  });
</script>

<button
  type="button"
  class="bgm hit avatar--2xs"
  bind:this={trigger}
  popovertarget={id}
  aria-haspopup="menu"
  aria-expanded={open}
  aria-label={label}
  data-testid="board-group"
>
  <span class="bgm__pill" aria-hidden="true">{count}</span>
  <!-- In the DOM the marks first: drawn after «reparto» (row-reverse), and «reparto» is what wraps out when they do not fit together. -->
  <span class="bgm__word" class:bgm__word--marks={Boolean(marks)} aria-hidden="true"
    ><span class="bgm__tail">{#if marks}{marks}{/if}<span class="bgm__caret">▾</span></span><span class="bgm__label" class:fade-end={!marks}>{word}</span></span
  >
</button>
<div {id} class="bgm__panel" popover="auto" role="menu" tabindex="-1" aria-label={title} bind:this={panel} {ontoggle} {onkeydown} data-testid="board-group-menu">
  <p class="bgm__title" aria-hidden="true">{title}</p>
  {#each members as m (m.id)}
    <button type="button" role="menuitem" tabindex="-1" class="bgm__row" aria-label={pullLabel(m.name)} onclick={() => act(() => onPull(m.id), m.id)} data-testid="board-group-pull">
      <!-- The house's face, as everywhere a person of the company is (rule 7); the team list carries no photo. -->
      <Avatar size="xs" name={m.name} home decorative />
      <span class="bgm__name fade-end">{m.name}</span>
      <span class="bgm__verb">{pullWord}</span>
    </button>
  {/each}
  <button type="button" role="menuitem" tabindex="-1" class="bgm__row bgm__row--all" onclick={() => act(onApart)} data-testid="board-group-apart">{apartWord}</button>
</div>

<style>
  @layer components {
    /* The head: the pill where a face would be, the word where a name would be. */
    .bgm {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-2xs);
      min-inline-size: 0;
      margin: 0;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    .bgm__pill {
      display: grid;
      place-items: center;
      /* A face's measure (the button's `avatar--2xs`): two neighbours never touch, as two faces do not; two figures still fit. */
      block-size: var(--avatar-size);
      min-inline-size: var(--avatar-size);
      box-sizing: border-box;
      padding-inline: var(--line-hairline);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-circle);
      background: var(--body-bg-color);
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      font-variant-numeric: tabular-nums;
      line-height: 1;
      color: var(--text-color);
    }
    .bgm[aria-expanded='true'] .bgm__pill {
      border-color: var(--surface-focus);
      background: var(--surface-focus);
      color: var(--surface-focus-ink);
    }
    /* The room a name has (`--bgm-room`, the heads say it), centred on the
       pill, without widening the button: its margins give back what it takes
       past the pill. `--bgm-lead` 0 (the first head): from the pill's start,
       and only as far as the centred word would reach, so it neither hangs
       over the days' numbers nor runs into the head two lines on. */
    .bgm__word {
      --_lead: var(--bgm-lead, 0.5);
      --_room: calc(var(--bgm-room, 3rem) - (var(--bgm-room, 3rem) - var(--avatar-size)) * (0.5 - var(--_lead)));
      --_over: calc(var(--avatar-size) - var(--_room));
      display: flex;
      flex-direction: row-reverse;
      /* Marks wider than the room spill by halves: a hair each side, never as far as the next head. */
      justify-content: center;
      column-gap: 0.25em;
      box-sizing: border-box;
      inline-size: var(--_room);
      margin-inline: calc(var(--_over) * var(--_lead)) calc(var(--_over) * (1 - var(--_lead)));
      font-size: var(--text-2xs);
      line-height: 1.2;
      white-space: nowrap;
      color: var(--text-color);
    }
    /* The marks are always seen: what wraps out of sight is «reparto», never them. */
    .bgm__word--marks {
      flex-wrap: wrap;
      block-size: 1.2em;
      overflow-x: visible;
      overflow-y: clip;
    }
    .bgm__tail {
      flex: none;
    }
    /* Alone, «reparto» fades past a name's room. In the first head
       (`--bgm-label-shrink` 0) it keeps its width up to that room and spills
       by halves, as the marks do: whole, a hair off its box each side. */
    .bgm__label {
      flex: 0 var(--bgm-label-shrink, 1) auto;
      min-inline-size: 0;
      max-inline-size: calc(var(--bgm-room, 3rem) - 1.25em);
    }
    /* ▾ as a letter of the word, not a speck: the word's size, its ink. */
    .bgm__caret {
      margin-inline-start: 0.1em;
      color: var(--text-color);
    }
    /* On a phone, alone, «reparto» takes the whole of a name's room: the ▾
       beside it cut it to «repart» (Neon F3, 233). The pill, a figure where a
       face would be, is what says it opens. */
    @media (max-width: 47.999rem) {
      .bgm__word:not(.bgm__word--marks) .bgm__caret {
        display: none;
      }
      .bgm__word:not(.bgm__word--marks) .bgm__label {
        max-inline-size: var(--bgm-room, 3rem);
      }
    }
    /* A finger's reach, but never over the next group's pill (`--bgm-reach`: the line's step, set by the heads). */
    @media (pointer: coarse) {
      .bgm.hit::after {
        inset-inline: min(0px, calc((100% - var(--bgm-reach, var(--touch-target))) / 2));
      }
    }
    .bgm:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
      border-radius: var(--radius-s);
    }

    /* The menu: the browser's popover, set under the pill by the script. */
    .bgm__panel {
      position: fixed;
      inset: auto;
      inset-block-start: var(--bgm-y, 0);
      inset-inline-start: var(--bgm-x, 0);
      margin: 0;
      box-sizing: border-box;
      inline-size: max-content;
      min-inline-size: min(16rem, calc(100vw - 1rem));
      max-inline-size: min(22rem, calc(100vw - 1rem));
      max-block-size: calc(100vh - 1rem);
      overflow-y: auto;
      padding: var(--space-xs);
      border: var(--border);
      border-radius: var(--radius-m);
      background: var(--bg);
      box-shadow: var(--box-shadow-2);
      color: var(--text-color);
      font-family: var(--font-sans);
      font-size: var(--text-s);
    }
    .bgm__panel:not(:popover-open) {
      display: none;
    }
    .bgm__title {
      margin: 0;
      padding: var(--space-2xs) var(--space-s) var(--space-xs);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-m);
      text-transform: uppercase;
      color: var(--text-muted);
    }
    /* A row a finger takes whole: the system's 44 on a coarse pointer. */
    .bgm__row {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      inline-size: 100%;
      min-block-size: max(var(--control-size-m), var(--touch-target));
      padding-inline: var(--space-s);
      border: 0;
      border-radius: var(--radius-s);
      background: none;
      color: var(--text-color);
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .bgm__row:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: calc(-1 * var(--focus-width));
    }
    @media (hover: hover) {
      .bgm__row:hover {
        background: var(--bg-ultra-light);
      }
    }
    .bgm__name {
      flex: 1;
      min-inline-size: 0;
      white-space: nowrap;
    }
    .bgm__verb {
      flex: none;
      padding: var(--space-2xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--btn-border-radius);
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .bgm__row--all {
      margin-block-start: var(--space-2xs);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      border-radius: 0 0 var(--radius-s) var(--radius-s);
    }
  }
</style>
