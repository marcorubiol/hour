<script lang="ts">
  /**
   * SettingsSectionSelect: the settings sections as one dropdown at the top
   * of the page, under 1024px, where the nav column beside the rail would
   * leave the page too narrow (at 768 it left 208px). Same catalog and same
   * `?section=` URL as <SettingsNav />: the shell hides that nav below 64rem
   * and this select shows only there (one breakpoint, two sides).
   */
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { t, appLocale } from '$lib/i18n';
  import Select from './Select.svelte';
  import { createQuery } from '@tanstack/svelte-query';
  import { workspacesQueryOptions } from '$lib/nav-queries';
  import { offeredSections, sectionFrom } from './SettingsNav.svelte';

  const locale = appLocale();

  let workspaceSlug = $derived(page.params.workspace ?? '');
  const workspacesQuery = createQuery(workspacesQueryOptions());
  let offered = $derived(
    offeredSections($workspacesQuery.data?.items.find((w) => w.slug === workspaceSlug)),
  );
  let active = $derived(sectionFrom(page.url.searchParams.get('section'), offered));
  // A page of a split section says whose page it is: the select has no indent.
  let options = $derived(
    offered.map((s) => {
      const parent = s.parent ? offered.find((o) => o.id === s.parent) : undefined;
      const label = t(s.labelKey, locale);
      return { value: s.id, label: parent ? `${t(parent.labelKey, locale)} · ${label}` : label };
    }),
  );

  function choose(event: Event) {
    const id = (event.currentTarget as HTMLSelectElement).value;
    void goto(`/app/${workspaceSlug}/settings?section=${id}`);
  }
</script>

<div class="set-picker">
  <Select
    id="settings-section"
    label={t('settings.section_label', locale)}
    value={active}
    {options}
    onchange={choose}
  />
</div>

<style>
  @layer components {
    /* Wide, the rail's cut (64rem, $lib/breakpoints): from there Settings has its own nav beside the page. */
    @media (min-width: 64rem) {
      .set-picker {
        display: none;
      }
    }
  }
</style>
