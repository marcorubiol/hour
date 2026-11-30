<script lang="ts">
  import type { Snippet } from 'svelte';
  import { appLocale, t } from '$lib/i18n';

  export interface MenuAction {
    label: string;
    onclick?: () => void;
    href?: string;
    disabled?: boolean;
    danger?: boolean;
  }

  interface Props {
    items?: MenuAction[];
    align?: 'start' | 'end';
    /** Direction the panel opens relative to the trigger. Default 'down'.
        Use 'up' when the trigger sits near the viewport bottom (footers,
        bottom-anchored toolbars). */
    direction?: 'up' | 'down';
    label?: string;
    triggerClass?: string;
    /** Extra attributes for the trigger button. Explicit attributes below
        still win. */
    triggerAttrs?: Record<string, string | undefined>;
    trigger?: Snippet;
    children?: Snippet<[{ close: (returnFocus?: boolean) => void }]>;
    onopen?: () => void;
    onclose?: () => void;
  }

  let {
    items,
    align = 'start',
    direction = 'down',
    label = t('ui.open_menu', appLocale()),
    triggerClass = 'btn--secondary btn--s',
    triggerAttrs = {},
    trigger,
    children,
    onopen,
    onclose,
  }: Props = $props();

  /** The rows a key moves through: actions, and the choices of a menu that
      says which one is on (`menuitemradio` with `aria-checked`). */
  const ITEMS = ':is([role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]):not([aria-disabled="true"])';

  let open = $state(false);
  let wrapperEl: HTMLElement | undefined = $state();
  let triggerEl: HTMLButtonElement | undefined = $state();
  let menuEl: HTMLUListElement | undefined = $state();
  let focusedIndex = $state(0);

  function openMenu() {
    if (open) return;
    open = true;
    // Unknown until the rows are drawn: the chosen one, else the first.
    focusedIndex = -1;
    onopen?.();
  }

  function close(returnFocus = true) {
    if (!open) return;
    open = false;
    onclose?.();
    if (returnFocus) triggerEl?.focus();
  }

  function toggle() {
    open ? close() : openMenu();
  }

  $effect(() => {
    if (!open || !wrapperEl) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (!wrapperEl?.contains(event.target as Node)) close(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  });

  $effect(() => {
    if (!open || !menuEl) return;
    const itemEls = [...menuEl.querySelectorAll<HTMLElement>(ITEMS)];
    if (focusedIndex < 0) {
      // OPENING (ADR-313): the focus on what is chosen, and the view on its
      // group, from the rule above it, so what is around it is seen too.
      const at = itemEls.findIndex((el) => el.getAttribute('aria-checked') === 'true');
      focusedIndex = Math.max(0, at);
      const el = itemEls[focusedIndex];
      el?.focus({ preventScroll: true });
      if (el && at >= 0) showGroup(menuEl, el);
      return;
    }
    itemEls[focusedIndex]?.focus();
  });

  /** Scrolls the menu so the group of `el` starts at its top: the row after
      the nearest rule above it, or the list's start. Never past `el`. */
  function showGroup(menu: HTMLElement, el: HTMLElement) {
    if (menu.scrollHeight <= menu.clientHeight) return;
    let li = el.closest('li');
    let first = li;
    while (li?.previousElementSibling && li.previousElementSibling.getAttribute('role') !== 'separator') {
      li = li.previousElementSibling as HTMLLIElement;
      first = li;
    }
    const pad = parseFloat(getComputedStyle(menu).paddingBlockStart) || 0;
    const top = (first?.offsetTop ?? 0) - pad;
    const bottom = el.offsetTop + el.offsetHeight - menu.clientHeight + pad;
    menu.scrollTop = Math.max(bottom, top);
  }

  function handleTriggerKeydown(event: KeyboardEvent) {
    if (open) return;
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openMenu();
    }
  }

  function handleMenuKeydown(event: KeyboardEvent) {
    if (!open || !menuEl) return;
    const itemEls = menuEl.querySelectorAll<HTMLElement>(ITEMS);
    const max = itemEls.length - 1;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        focusedIndex = focusedIndex >= max ? 0 : focusedIndex + 1;
        break;
      case 'ArrowUp':
        event.preventDefault();
        focusedIndex = focusedIndex <= 0 ? max : focusedIndex - 1;
        break;
      case 'Home':
        event.preventDefault();
        focusedIndex = 0;
        break;
      case 'End':
        event.preventDefault();
        focusedIndex = max;
        break;
      case 'Escape':
        event.preventDefault();
        close();
        break;
      case 'Tab':
        close(false);
        break;
    }
  }

  function handleItemClick(item: MenuAction) {
    if (item.disabled) return;
    item.onclick?.();
    close();
  }

  let menuClasses = $derived(`menu menu--${align} menu--${direction}`);
</script>

<div class="menu-wrapper" bind:this={wrapperEl}>
  <button
    bind:this={triggerEl}
    {...triggerAttrs}
    type="button"
    class={triggerClass}
    aria-haspopup="menu"
    aria-expanded={open}
    aria-label={label}
    onclick={toggle}
    onkeydown={handleTriggerKeydown}
  >
    {#if trigger}
      {@render trigger()}
    {:else}
      <span aria-hidden="true">⋮</span>
    {/if}
  </button>

  {#if open}
    <ul
      bind:this={menuEl}
      class={menuClasses}
      role="menu"
      onkeydown={handleMenuKeydown}
    >
      {#if items}
        {#each items as item, i (i)}
          <li role="none">
            {#if item.href && !item.disabled}
              <a
                role="menuitem"
                href={item.href}
                class={`menu__item${item.danger ? ' menu__item--danger' : ''}`}
                tabindex={focusedIndex === i ? 0 : -1}
                onclick={() => close(false)}
              >
                {item.label}
              </a>
            {:else}
              <button
                role="menuitem"
                type="button"
                class={`menu__item${item.danger ? ' menu__item--danger' : ''}`}
                aria-disabled={item.disabled || undefined}
                disabled={item.disabled}
                tabindex={focusedIndex === i ? 0 : -1}
                onclick={() => handleItemClick(item)}
              >
                {item.label}
              </button>
            {/if}
          </li>
        {/each}
      {:else if children}
        {@render children({ close })}
      {/if}
    </ul>
  {/if}
</div>
