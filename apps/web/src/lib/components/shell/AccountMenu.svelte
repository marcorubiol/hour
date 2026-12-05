<script lang="ts">
  /**
   * YOUR FACE: your monogram at the end of the search field, and your rows
   * (`AccountItems`). One piece at every width (tarea 227): on a phone at
   * the end of the island's capsule, its menu up (ADR-306); beside the rail
   * at the end of the bar's field, its menu down. Drawn at
   * --control-size-xs with the finger's 44px, the presence dot on it, its
   * menu against its end edge, so it never covers the «+» after the field.
   */
  import Avatar from '$lib/components/Avatar.svelte';
  import Menu from '$lib/components/Menu.svelte';
  import AccountItems from '$lib/components/shell/AccountItems.svelte';
  import { session } from '$lib/session.svelte';
  import { appLocale, t } from '$lib/i18n';
  import { createQuery } from '@tanstack/svelte-query';
  import { meQueryOptions } from '$lib/nav-queries';
  import { userDisplayName as displayNameFor } from '$lib/utils/identity';

  interface Props {
    /** Current URL's workspace segment — Avatar-name fallback of last resort. */
    workspaceSlug: string;
    /** Workspace the settings link points at (URL's, else the
        user's first workspace). */
    menuWorkspaceSlug: string;
    inSettings: boolean;
    /** Shared with the shell's scope model (see the /app layout). */
    rememberWorkingScope: () => void;
    /** Where the menu opens: up from the island at a phone's foot, down
        from the bar's field. */
    direction?: 'up' | 'down';
    /** The network presence count (ADR-204): with someone else on, a dot on
        the monogram, the figure in the trigger's name and a line in the menu. */
    presence?: number | null;
  }

  let {
    workspaceSlug,
    menuWorkspaceSlug,
    inSettings,
    rememberWorkingScope,
    direction = 'down',
    presence = null,
  }: Props = $props();

  const locale = appLocale();

  // Alone is not news (ADR-154): the count includes you. The dot is colour
  // only, so the trigger says it in words too.
  let someoneElse = $derived(presence !== null && presence > 1);
  let triggerLabel = $derived(
    someoneElse
      ? `${t('shell.account_menu', locale)}, ${t('perf.presence_online_other', locale, { n: presence ?? 0 })}`
      : t('shell.account_menu', locale),
  );

  const meQuery = createQuery(meQueryOptions());
  let userDisplayName = $derived(
    displayNameFor($meQuery.data?.full_name, session.user?.name, session.user?.email),
  );
</script>

<Menu
  {direction}
  align="end"
  label={triggerLabel}
  triggerClass="kebab account hit"
  triggerAttrs={{ 'data-help-return': '' }}
>
  {#snippet trigger()}
    <Avatar home size="xs" src={$meQuery.data?.avatar_url} name={userDisplayName || session.user?.email || workspaceSlug} signal={someoneElse} />
  {/snippet}
  {#snippet children({ close })}
    <AccountItems {workspaceSlug} {menuWorkspaceSlug} {inSettings} {rememberWorkingScope} {presence} {close} />
  {/snippet}
</Menu>

<style>
  /* YOUR FACE (ADR-306, tarea 227): your monogram fills a --control-size-xs
     circle at the field's end; the dot is cut out of the field's paper.
     Open, it turns over like the chip at the island's other end. */
  :global(.kebab.account) {
    inline-size: var(--control-size-xs);
    block-size: var(--control-size-xs);
  }
  :global(.kebab.account .avatar) {
    --avatar-size: var(--control-size-xs);
    --avatar-bg: var(--bg-light);
    --avatar-color: var(--text-muted);
  }
  :global(.kebab.account .avatar-signal) {
    --avatar-signal-ring: var(--bg-ultra-light);
  }
  :global(.kebab.account[aria-expanded='true'] .avatar) {
    --avatar-bg: var(--heading-color);
    --avatar-color: var(--bg);
  }
</style>
