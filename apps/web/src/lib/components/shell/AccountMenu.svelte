<script lang="ts">
  /**
   * The account menu at the foot of the desktop rail: your monogram, and
   * your rows (`AccountItems`). On a phone you live in what-you-see's menu
   * in the thumb's island instead (ADR-305), with the same rows.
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
  }

  let { workspaceSlug, menuWorkspaceSlug, inSettings, rememberWorkingScope, direction = 'down', align = 'end' }: Props =
    $props();

  const locale = appLocale();

  const meQuery = createQuery(meQueryOptions());
  let userDisplayName = $derived(
    displayNameFor($meQuery.data?.full_name, session.user?.name, session.user?.email),
  );
</script>

<Menu
  {direction}
  {align}
  label={t('shell.account_menu', locale)}
  triggerClass="kebab"
  triggerAttrs={{ 'data-help-return': '' }}
>
  {#snippet trigger()}
    <Avatar size="xs" name={userDisplayName || session.user?.email || workspaceSlug} />
  {/snippet}
  {#snippet children({ close })}
    <AccountItems {workspaceSlug} {menuWorkspaceSlug} {inSettings} {rememberWorkingScope} {close} />
  {/snippet}
</Menu>
