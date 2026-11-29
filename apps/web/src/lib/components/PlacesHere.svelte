<script lang="ts">
  /**
   * «VUESTROS SITIOS EN ZARAGOZA» (G2, ADR-276): when you return to a venue
   * or a city, what the company knows of it comes back on its own in the
   * performance's record: the favourites, the recommended, and what to
   * avoid, with who said it and the note.
   *
   *   VUESTROS SITIOS EN ZARAGOZA
   *   La Bodeguilla           Favorito · Bernat · «abre hasta la 1»   [Mapa]
   *   Bar Nogal               Evitar · Laia
   *
   * Nothing at all when there is nothing (a guest of a bolo never reads
   * them: RLS). Saving lives in «Comer» (Hoy): one touch, no form here.
   */
  import { createQuery } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import BlockHead from './BlockHead.svelte';
  import { t, type Locale } from '$lib/i18n';
  import { fromOsm, placeHref, placeName, placesFor, type CompanyPlace } from '$lib/company-place';
  import { companyPlacesQuery } from '$lib/company-place-feed';
  import { mapsPref } from '$lib/maps-app.svelte';
  import { seenNames } from '$lib/place-names.svelte';
  import MapLink from './MapLink.svelte';

  interface Props {
    workspaceId: string;
    venueId?: string | null;
    city?: string | null;
    locale: Locale;
  }

  let { workspaceId, venueId = null, city = null, locale }: Props = $props();

  let ctx = $derived({ venueIds: [venueId], cities: [city] });
  const query = createQuery(ownedStore(() => companyPlacesQuery([workspaceId], locale, ctx)));
  let here = $derived(placesFor(($query.data?.items ?? []) as CompanyPlace[], ctx));

  const said = (p: CompanyPlace) => {
    const kind = t(`places.kind_${p.kind}`, locale);
    const who = p.said?.full_name?.split(' ')[0];
    return who ? t('places.said', locale, { kind, name: who }) : kind;
  };
</script>

{#if here.length > 0}
  <section class="perf__section places" data-slot="notes" data-testid="places-here">
    <BlockHead title={city ? t('places.ours_in', locale, { city }) : t('places.ours_here', locale)} />
    <ul class="places__list" role="list">
      {#each here as p (p.id)}
        <li class="places__row">
          <span class="places__name">{placeName(p, seenNames.map) ?? t('places.google_place', locale)}</span>
          <span class="places__said" data-kind={p.kind}>{said(p)}{#if p.note}{' · '}{p.note}{/if}</span>
          <!-- No map to a place to avoid (review M3); yours open in the app this device prefers (M2). -->
          {#if p.kind !== 'avoid'}
            {#if p.google_place_id}<a class="places__map" href={placeHref(p, mapsPref.app ?? 'apple')} target="_blank" rel="noopener noreferrer">{t('eat.map', locale)}</a
              >{:else}<MapLink class="places__map" parts={[p.name, p.address ?? p.city]} build={(app) => placeHref(p, app)} fallback="google" changeIn="settings">{t('eat.map', locale)}</MapLink>{/if}
          {/if}
        </li>
      {/each}
    </ul>
    {#if here.some(fromOsm)}<p class="places__attr">{t('stops.osm_credit', locale)}</p>{/if}
  </section>
{/if}

<style>
  @layer components {
    .places {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }
    .places__list {
      display: grid;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .places__row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: baseline;
      gap: var(--space-2xs) var(--space-s);
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .places__row:last-child {
      border-block-end: 0;
    }
    .places__name {
      font-weight: 500;
      color: var(--heading-color);
    }
    .places__attr {
      margin: 0;
      font-size: var(--text-2xs);
      color: var(--text-faint);
    }
    .places__said {
      grid-column: 1;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    /* Said, not alarmed: no red outside a clash (review B4). */
    .places__said[data-kind='avoid'] {
      text-decoration: underline dotted;
    }
    .places :global(.places__map) {
      grid-column: 2;
      grid-row: 1 / span 2;
      align-self: center;
      display: inline-flex;
      align-items: center;
      min-block-size: var(--field-size);
      padding-inline: var(--space-s);
      font-size: var(--text-s);
    }
  }
</style>
