<script lang="ts">
  import RecordHead from '$lib/components/RecordHead.svelte';
  import BlockHead from '$lib/components/BlockHead.svelte';
  import { onMount } from 'svelte';
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import Avatar from '$lib/components/Avatar.svelte';
  import { spaceName } from '$lib/utils/identity';
  import { session } from '$lib/session.svelte';
  import { ApiError, fetchJSON, mutateJSON } from '$lib/api';
  import { gdprExportFilename, type GdprExportPayload } from '$lib/gdpr-export';
  import { meQueryOptions, workspacesQueryOptions } from '$lib/nav-queries';
  import { addToast } from '$lib/components/Toast.svelte';
  import Field from '$lib/components/Field.svelte';
  import { t, appLocale } from '$lib/i18n';
  import { resetHelp } from '$lib/help-seen.svelte';
  import { SaveFlash } from '$lib/save-flash.svelte';
  import ViewScopeSetting from './ViewScopeSetting.svelte';
  import MapsAppSetting from './MapsAppSetting.svelte';
  import AppearanceSetting from './AppearanceSetting.svelte';

  const locale = appLocale();

  let { workspaceSlug }: { workspaceSlug: string } = $props();

  // ─── identity from session ────────────────────────────────────────────
  let userEmail = $derived(session.user?.email ?? '');
  let userName = $state('');

  onMount(() => {
    const name = session.user?.name;
    if (name) userName = name;
  });


  // ─── where I exist as a person ────────────────────────────────────────
  // A login and a person are two different things. Being a PERSON in a
  // workspace is what lets you be cast in a production, appear on a road
  // sheet, carry an absence and be found on the person axis — roster rows
  // point at your dossier there through a composite key, so without one you
  // are simply not selectable. Sharing is what creates it, and it stays an
  // explicit act per workspace: it writes your name into somebody else's
  // company, which is not something an invitation should do on your behalf.
  const queryClient = useQueryClient();
  const workspacesQuery = createQuery(workspacesQueryOptions());
  const meQuery = createQuery(meQueryOptions());

  // The stored name wins over the JWT's display name: it is the one that gets
  // copied into every dossier, so it is the one you are editing here. Seeded
  // once, when it lands — re-seeding on every read would fight the keyboard.
  let nameSeeded = $state(false);
  $effect(() => {
    const stored = $meQuery.data?.full_name;
    if (!nameSeeded && typeof stored === 'string' && stored.length > 0) {
      userName = stored;
      nameSeeded = true;
    }
  });

  /**
   * Save the name. This input has looked editable since the section was
   * drawn and saved nothing — a fabricated control, which is the one thing
   * this codebase keeps killing on sight. Now it writes, and it writes the
   * field the whole roster chain reads.
   */
  const saved = new SaveFlash();

  const saveName = createMutation({
    mutationFn: (full_name: string) => mutateJSON('PATCH', '/api/me', { full_name }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['me'] });
      // In place (ADR-139 p7): «guardado» at the row's end, not a toast.
      saved.show('name');
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('edit.not_saved', locale),
        message:
          err instanceof ApiError || err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });

  // «Volver a ver las ayudas»: the welcome cards and first-time notes come
  // back, everywhere, for this login (help_seen is per person).
  let resettingHelp = $state(false);
  async function showTipsAgain() {
    resettingHelp = true;
    try {
      await resetHelp();
      addToast({ tone: 'success', message: t('help.reset_done', locale) });
    } catch (err) {
      addToast({
        tone: 'danger',
        title: t('edit.not_saved', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    } finally {
      resettingHelp = false;
    }
  }

  let exportingData = $state(false);
  async function downloadMyData() {
    if (exportingData) return;
    exportingData = true;
    try {
      const payload = await fetchJSON<GdprExportPayload>('/api/me/export');
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = gdprExportFilename();
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(href);
      addToast({ tone: 'success', message: t('settings.export_data_done', locale) });
    } catch (err) {
      addToast({
        tone: 'danger',
        title: t('settings.export_data', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    } finally {
      exportingData = false;
    }
  }

  function commitName() {
    const next = userName.trim();
    // Nothing typed, or nothing changed — never a write for a focus event.
    if (!next || next === ($meQuery.data?.full_name ?? '')) return;
    $saveName.mutate(next);
  }

  let myWorkspaces = $derived($workspacesQuery.data?.items ?? []);
  let sharedByWorkspace = $derived(
    new Map(($meQuery.data?.dossiers ?? []).map((d) => [d.workspace_id, d])),
  );
  let pendingWorkspace = $state<string | null>(null);

  const shareProfile = createMutation({
    mutationFn: async (input: { workspaceId: string; on: boolean }) => {
      pendingWorkspace = input.workspaceId;
      if (input.on) {
        // Name only. Everything else on this page is yours until you say
        // otherwise, one field at a time — never as a side effect of joining.
        return await mutateJSON('POST', '/api/me/profile-share', {
          workspace_id: input.workspaceId,
          fields: ['full_name'],
        });
      }
      return await mutateJSON('DELETE', '/api/me/profile-share', {
        workspace_id: input.workspaceId,
      });
    },
    onSuccess: (_data, input) => {
      // `['me']` holds the link and the dossiers; the team feed holds the
      // names every person-facing surface reads.
      void queryClient.invalidateQueries({ queryKey: ['me'] });
      void queryClient.invalidateQueries({ queryKey: ['planner-team'] });
      addToast({
        tone: 'success',
        message: input.on
          ? t('settings.profile_share_on', locale)
          : t('settings.profile_share_off', locale),
      });
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('edit.not_saved', locale),
        message:
          err instanceof ApiError || err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
    onSettled: () => {
      pendingWorkspace = null;
    },
  });
</script>

<RecordHead crumbs={[{ label: t('settings.title', locale) }]} title={t('settings.nav_profile', locale)}>
  {#snippet facts()}<span>{t('settings.profile_sub', locale)}</span>{/snippet}
</RecordHead>

<section class="set-group">
  <div class="set-group__body">
    <div class="set-row">
      <div class="set-row__lead">
        <div class="set-row__label">{t('settings.profile_avatar', locale)}</div>
        <div class="set-row__hint">{t('settings.profile_avatar_hint', locale)}</div>
      </div>
      <div class="set-row__ctrl">
        <div class="set-avatar-pick">
          <!-- You in the one grey of the people (S7, ADR-286): the same piece
               as the rail's and every outsider's initials, bigger. -->
          <Avatar home size="l" name={userName || 'MR'} />
          <!-- No «Upload image»: there is no endpoint that stores an avatar yet
               (`user_profile.avatar_url` has no writer). The hint says it is a
               monogram for now; the button comes back with the upload. -->
        </div>
      </div>
    </div>

    <div class="set-row">
      <div class="set-row__lead">
        <div class="set-row__label">{t('settings.profile_name', locale)}</div>
        <div class="set-row__hint">{t('settings.profile_name_hint', locale)}</div>
      </div>
      <div class="set-row__ctrl">
        <Field id="profile-name" saved={saved.is('name')}>
          <input
            id="profile-name"
            type="text"
            bind:value={userName}
            disabled={$saveName.isPending}
            onblur={commitName}
            onkeydown={(e) => {
              if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
            }}
          />
        </Field>
      </div>
    </div>

    <div class="set-row">
      <div class="set-row__lead">
        <div class="set-row__label">{t('settings.email', locale)}</div>
        <div class="set-row__hint">{t('settings.profile_email_hint', locale)}</div>
      </div>
      <div class="set-row__ctrl">
        <!-- Not editable here, so it reads as text, not as a field. -->
        <span class="set-row__value">{userEmail}</span>
      </div>
    </div>

    <div class="set-row">
      <div class="set-row__lead">
        <div class="set-row__label">{t('help.reset', locale)}</div>
        <div class="set-row__hint">{t('help.reset_hint', locale)}</div>
      </div>
      <div class="set-row__ctrl">
        <button type="button" class="btn--secondary btn--s" disabled={resettingHelp} onclick={showTipsAgain}
          >{t('help.reset', locale)}</button
        >
      </div>
    </div>

    <div class="set-row">
      <div class="set-row__lead">
        <div class="set-row__label">{t('settings.export_data', locale)}</div>
        <div class="set-row__hint">{t('settings.export_data_hint', locale)}</div>
      </div>
      <div class="set-row__ctrl">
        <button type="button" class="btn--secondary btn--s" disabled={exportingData} onclick={downloadMyData}
          >{exportingData ? t('poll.loading', locale) : t('settings.export_data_btn', locale)}</button
        >
      </div>
    </div>
  </div>
</section>

<section class="set-group">
  <BlockHead title={t('settings.profile_identity_kicker', locale)} count={t('settings.profile_identity_title', locale)} />
  <div class="set-group__body">
    <p class="set-row__hint set-person__lead">
      {t('settings.profile_identity_lead_a', locale)}
      <em>{t('settings.profile_identity_lead_person', locale)}</em>
      {t('settings.profile_identity_lead_b', locale)}
    </p>

    {#if $meQuery.isSuccess && $workspacesQuery.isSuccess}
      {#each myWorkspaces as w (w.id)}
        {@const dossier = sharedByWorkspace.get(w.id)}
        {@const on = Boolean(dossier?.profile_sync_enabled)}
        <div class="set-row">
          <div class="set-row__lead">
            <div class="set-row__label">{spaceName(w.name)}</div>
            <div class="set-row__hint">
              {#if on}
                {t('settings.profile_known_as', locale)} <b>{dossier?.full_name}</b>
              {:else if dossier}
                {t('settings.profile_name_stale', locale)}
              {:else}
                {t('settings.profile_not_person', locale)}
              {/if}
            </div>
          </div>
          <div class="set-row__ctrl">
            <button
              type="button"
              class={on ? 'btn--secondary btn--s' : 'btn--primary btn--s'}
              disabled={pendingWorkspace === w.id}
              onclick={() => $shareProfile.mutate({ workspaceId: w.id, on: !on })}
            >
              {pendingWorkspace === w.id
                ? '…'
                : on
                  ? t('settings.profile_stop_sharing', locale)
                  : t('settings.profile_share_name', locale)}
            </button>
          </div>
        </div>
      {/each}
      {#if myWorkspaces.length === 0}
        <p class="set-row__hint">{t('settings.profile_no_spaces', locale)}</p>
      {/if}
    {:else}
      <p class="set-row__hint">{t('desk.loading', locale)}</p>
    {/if}
  </div>
</section>

<AppearanceSetting />

<ViewScopeSetting />

<MapsAppSetting />

<!-- LOCATION & TIMEZONE group killed: timezone derives from
     browser automatically, week-starts-on default to Monday is
     fine for Phase 0, location adds nothing operational.
     Pronouns and Display name killed too (Phase 0 reality:
     solo Marco; pronouns opens a debate we don't need to host). -->

<style>
  .set-avatar-pick {
    display: inline-flex;
    align-items: center;
    gap: var(--space-m);
    flex-wrap: wrap;
  }
  .set-person__lead {
    max-inline-size: 60ch;
    margin-block-end: var(--space-s);
    line-height: 1.5;
  }
  .set-person__lead em {
    font-style: italic;
  }
</style>
