<script lang="ts">
  /**
   * The account menu: your monogram, and your rows (`AccountItems`). At the
   * foot of the desktop rail, and on a phone at the end of the island's
   * capsule (`isle`, ADR-306): drawn at --control-size-xs with the finger's
   * 44px, the presence dot back on it, its menu up and against its edge.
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
    /** Shared with the shell's scope model (see the /h layout). */
    rememberWorkingScope: () => void;
    /** Where the menu opens from its monogram: up from the foot of the rail
        (ADR-140, enmienda del 20-10). */
    direction?: 'up' | 'down';
    align?: 'start' | 'end';
    /** The network presence count, the island only (ADR-204): with someone
        else on, a dot on the monogram, the figure in the trigger's name and
        a line in the menu. The rail does not pass it: its foot keeps the
        words (ADR-193 § 2). */
    presence?: number | null;
    /** The island's face: inside the search capsule (ADR-306). */
    isle?: boolean;
  }

  let {
    workspaceSlug,
    menuWorkspaceSlug,
    inSettings,
    rememberWorkingScope,
    direction = 'down',
    align = 'end',
    presence = null,
    isle = false,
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
  {align}
  label={triggerLabel}
  triggerClass={isle ? 'kebab account--isle hit' : 'kebab'}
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
  /* THE ISLAND'S FACE (ADR-306): your monogram fills a --control-size-xs
     circle at the capsule's end; the dot is cut out of the capsule's paper.
     Open, it turns over like the chip at the other end. */
  :global(.kebab.account--isle) {
    inline-size: var(--control-size-xs);
    block-size: var(--control-size-xs);
  }
  :global(.kebab.account--isle .avatar) {
    --avatar-size: var(--control-size-xs);
    --avatar-bg: var(--bg-light);
    --avatar-color: var(--text-muted);
  }
  :global(.kebab.account--isle .avatar-signal) {
    --avatar-signal-ring: var(--bg-ultra-light);
  }
  :global(.kebab.account--isle[aria-expanded='true'] .avatar) {
    --avatar-bg: var(--heading-color);
    --avatar-color: var(--bg);
  }
</style>
