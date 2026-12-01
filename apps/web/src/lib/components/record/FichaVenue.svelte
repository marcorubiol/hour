<script lang="ts">
  /**
   * FichaVenue — «Sala» en la ficha abierta v5 (Task 196, Marco 01-12).
   *
   * Sustituye al cajón genérico vacío `Producción (Logística / Acogida / Técnica)`:
   *   - Solo dibuja los datos reales que existen (dirección, acceso de carga,
   *     parking, escenario/rigging, acogida, contactos con botón de llamar a 1 toque).
   *   - Nunca imprime bloques vacíos diciendo «Nada apuntado · + añadir línea».
   *   - Con permiso de edición, ofrece un único `+ Añadir dato de sala` discreto
   *     con accesos rápidos (Acceso de carga, Parking, Escenario / suelo, Camerinos).
   */
  import type { Json } from '$lib/db-types';
  import { telHref, venueCall } from '$lib/ahora';
  import { kvIsScalar, kvObject, kvText, type KVObject } from '$lib/kv-lines';
  import { t, type Locale } from '$lib/i18n';
  import Button from '$lib/components/Button.svelte';
  import { addToast } from '$lib/components/Toast.svelte';

  type JsonField = 'logistics' | 'hospitality' | 'technical';

  interface VenueInfo {
    name?: string | null;
    address?: string | null;
    city?: string | null;
    country?: string | null;
    capacity?: number | null;
    contacts?: Json;
  }

  interface Props {
    venue?: VenueInfo | null;
    logistics?: Json | null;
    hospitality?: Json | null;
    technical?: Json | null;
    canEdit?: boolean;
    saveJson?: ((field: JsonField, next: KVObject) => Promise<void>) | null;
    onChangeVenue?: (() => void) | null;
    locale: Locale;
  }

  let {
    venue = null,
    logistics = null,
    hospitality = null,
    technical = null,
    canEdit = false,
    saveJson = null,
    onChangeVenue = null,
    locale,
  }: Props = $props();

  const asObject = (raw: Json | null | undefined): KVObject =>
    raw && typeof raw === 'object' && !Array.isArray(raw) ? ({ ...(raw as KVObject) }) : {};

  interface VenueRow {
    id: string;
    field: JsonField;
    key: string;
    label: string;
    value: string;
  }

  const PRESETS: ReadonlyArray<{ field: JsonField; key: string; labelKey: string; placeholderKey: string }> = [
    { field: 'logistics', key: 'load_access', labelKey: 'ficha.venue_load_access', placeholderKey: 'ficha.venue_load_access_ph' },
    { field: 'logistics', key: 'parking', labelKey: 'ficha.venue_parking', placeholderKey: 'ficha.venue_parking_ph' },
    { field: 'technical', key: 'stage', labelKey: 'ficha.venue_stage', placeholderKey: 'ficha.venue_stage_ph' },
    { field: 'hospitality', key: 'dressing_rooms', labelKey: 'ficha.venue_dressing', placeholderKey: 'ficha.venue_dressing_ph' },
  ];

  function labelForKey(k: string): string {
    const preset = PRESETS.find((p) => p.key === k);
    if (preset) return t(preset.labelKey, locale);
    return k.replace(/_/g, ' ');
  }

  let rows = $derived.by<VenueRow[]>(() => {
    const out: VenueRow[] = [];
    const pairs: Array<[JsonField, Json | null | undefined]> = [
      ['logistics', logistics],
      ['technical', technical],
      ['hospitality', hospitality],
    ];
    for (const [field, raw] of pairs) {
      const obj = kvObject(raw);
      if (!obj) continue;
      for (const [key, val] of Object.entries(obj)) {
        if (!kvIsScalar(val)) continue;
        const text = kvText(val).trim();
        if (!text) continue;
        out.push({
          id: `${field}:${key}`,
          field,
          key,
          label: labelForKey(key),
          value: text,
        });
      }
    }
    return out;
  });

  let call = $derived(venueCall(venue?.contacts));
  let hasContent = $derived(Boolean(venue?.address || venue?.capacity || call || rows.length > 0));

  let adding = $state(false);
  let selectedPreset = $state<number>(0);
  let customKey = $state('');
  let customValue = $state('');
  let saving = $state(false);

  const currentMap = (field: JsonField): KVObject =>
    asObject(field === 'logistics' ? logistics : field === 'technical' ? technical : hospitality);

  function selectPreset(idx: number) {
    selectedPreset = idx;
    if (idx >= 0) {
      const p = PRESETS[idx]!;
      const existing = currentMap(p.field)[p.key];
      customValue = existing !== undefined && existing !== null ? kvText(existing) : '';
    } else {
      customValue = '';
    }
  }

  function openAdd() {
    const firstEmpty = PRESETS.findIndex((p) => !kvText(currentMap(p.field)[p.key] ?? null).trim());
    selectPreset(firstEmpty >= 0 ? firstEmpty : -1);
    customKey = '';
    adding = true;
  }

  async function submitRow(e: SubmitEvent) {
    e.preventDefault();
    if (!saveJson || saving) return;
    const val = customValue.trim();
    if (!val) return;
    const preset = selectedPreset >= 0 ? PRESETS[selectedPreset] : null;
    const field: JsonField = preset ? preset.field : 'logistics';
    const key = preset ? preset.key : customKey.trim().toLowerCase().replace(/\s+/g, '_');
    if (!key) return;
    saving = true;
    try {
      const next = { ...currentMap(field), [key]: val };
      await saveJson(field, next);
      customValue = '';
      customKey = '';
      adding = false;
    } catch (err) {
      addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) });
    } finally {
      saving = false;
    }
  }

  async function removeRow(row: VenueRow) {
    if (!saveJson || saving) return;
    saving = true;
    try {
      const next = { ...currentMap(row.field) };
      delete next[row.key];
      await saveJson(row.field, next);
    } catch (err) {
      addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) });
    } finally {
      saving = false;
    }
  }
</script>

{#if hasContent || (canEdit && (saveJson || onChangeVenue))}
  <section class="ficha-section fvenue" aria-label={t('ficha.venue_title', locale)} data-testid="ficha-venue">
    <div class="ficha-section__head">
      <h2 class="block-title block-title--s fvenue__heading">{t('ficha.venue_title', locale)}</h2>
      {#if canEdit && onChangeVenue}
        <button type="button" class="fact-act hit" onclick={onChangeVenue}>{t('pass.change_venue', locale)}</button>
      {/if}
    </div>

    {#if venue?.address}
      <p class="ficha-row">
        <span class="ficha-row__label">{t('stay.address', locale)}</span>
        <span class="fvenue__val">{venue.address}{#if venue.city && !venue.address.includes(venue.city)}{', '}{venue.city}{/if}</span>
      </p>
    {/if}

    {#if venue?.capacity}
      <p class="ficha-row">
        <span class="ficha-row__label">{t('ficha.venue_capacity', locale)}</span>
        <span class="fvenue__val">{venue.capacity}</span>
      </p>
    {/if}

    {#each rows as row (row.id)}
      <p class="ficha-row" data-testid="ficha-venue-row">
        <span class="ficha-row__label">{row.label}</span>
        <span class="fvenue__val">{row.value}</span>
        {#if canEdit && saveJson}
          <span class="ficha-row__act">
            <button
              type="button"
              class="fvenue__rm hit"
              disabled={saving}
              aria-label={t('planner.ro_remove', locale)}
              onclick={() => void removeRow(row)}>×</button
            >
          </span>
        {/if}
      </p>
    {/each}

    {#if call}
      <div class="ficha-contact" data-testid="ficha-venue-contact">
        <div class="ficha-contact__who">
          <span class="ficha-avatar" aria-hidden="true">{call.name.slice(0, 2).toUpperCase()}</span>
          <div class="ficha-contact__info">
            <span class="ficha-contact__name">{call.name}</span>
            {#if call.role}<span class="ficha-contact__role">{call.role}</span>{/if}
          </div>
        </div>
        {#if call.phone}
          <a class="ficha-call hit" href={telHref(call.phone)}>{t('stay.call', locale)}</a>
        {/if}
      </div>
    {/if}

    {#if canEdit && saveJson}
      {#if adding}
        <form class="fvenue__form" onsubmit={submitRow} data-testid="ficha-venue-form">
          <div class="fvenue__presets" role="group" aria-label={t('ficha.venue_add', locale)}>
            {#each PRESETS as p, idx (p.key)}
              <button
                type="button"
                class="fvenue__preset"
                class:fvenue__preset--on={selectedPreset === idx}
                onclick={() => selectPreset(idx)}
              >{t(p.labelKey, locale)}</button>
            {/each}
            <button
              type="button"
              class="fvenue__preset"
              class:fvenue__preset--on={selectedPreset === -1}
              onclick={() => selectPreset(-1)}
            >{t('ficha.venue_other_field', locale)}</button>
          </div>
          {#if selectedPreset === -1}
            <input
              type="text"
              class="fvenue__in"
              placeholder={t('ficha.venue_other_key_ph', locale)}
              bind:value={customKey}
              maxlength="60"
              required
            />
          {/if}
          <input
            type="text"
            class="fvenue__in"
            placeholder={selectedPreset >= 0 ? t(PRESETS[selectedPreset]!.placeholderKey, locale) : t('ficha.venue_other_val_ph', locale)}
            bind:value={customValue}
            maxlength="300"
            required
          />
          <div class="fvenue__acts">
            <Button type="submit" size="xs" disabled={!customValue.trim() || (selectedPreset === -1 && !customKey.trim())} loading={saving}>{t('ui.save', locale)}</Button>
            <button type="button" class="fvenue__cancel" onclick={() => (adding = false)}>{t('create.cancel', locale)}</button>
          </div>
        </form>
      {:else}
        <button type="button" class="ficha-add hit" data-testid="ficha-venue-add" onclick={openAdd}>
          {t('ficha.venue_add', locale)}
        </button>
      {/if}
    {/if}
  </section>
{/if}

<style>
  @layer components {
    .fvenue {
      gap: var(--space-xs);
    }
    .fvenue__heading {
      margin: 0;
    }
    .fvenue__val {
      min-inline-size: 0;
      color: var(--heading-color);
      overflow-wrap: anywhere;
    }
    .fvenue__rm {
      appearance: none;
      padding: 0 var(--space-2xs);
      border: 0;
      background: none;
      color: var(--text-faint);
      font: inherit;
      font-size: var(--text-m);
      cursor: pointer;
    }
    .fvenue__rm:hover {
      color: var(--text-color);
    }
    .fvenue__form {
      display: grid;
      gap: var(--space-xs);
      padding: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
    }
    .fvenue__presets {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2xs);
    }
    .fvenue__preset {
      appearance: none;
      padding: var(--space-2xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      cursor: pointer;
    }
    .fvenue__preset--on {
      border-color: var(--fill-ink);
      background: var(--fill-ink);
      color: var(--bg);
    }
    .fvenue__in {
      box-sizing: border-box;
      inline-size: 100%;
      min-block-size: var(--field-size);
      padding: 0 var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-s);
      background: var(--bg);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
    }
    .fvenue__acts {
      display: flex;
      align-items: center;
      gap: var(--space-s);
    }
    .fvenue__cancel {
      appearance: none;
      padding: var(--space-2xs) var(--space-xs);
      border: 0;
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      cursor: pointer;
    }
    .fvenue__cancel:hover {
      color: var(--text-color);
    }
  }
</style>
