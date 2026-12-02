<script lang="ts">
  /**
   * «QUÉ ENSEÑA ESTA TARJETA» (tarea 183; patrón de ADR-221: una lista que se
   * apaga). Un interruptor por bloque real de la tarjeta plegada y para quién
   * vale: «Solo este bolo» (encima del estándar) o el estándar de la compañía.
   * Se guarda solo lo que difiere de lo que hereda, así una casilla que vuelve
   * a su sitio no deja ajuste; «Usar el estándar» borra el del bolo.
   */
  import { useQueryClient } from '@tanstack/svelte-query';
  import Dialog from '$lib/components/Dialog.svelte';
  import Button from '$lib/components/Button.svelte';
  import Switch from '$lib/components/Switch.svelte';
  import Segmented from '$lib/components/Segmented.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import { mutateJSON } from '$lib/api';
  import { t, type Locale } from '$lib/i18n';
  import {
    CARD_DISPLAY_DEFAULTS,
    CARD_DISPLAY_FIELDS,
    prefsDiff,
    resolveCardPrefs,
    type CardDisplayField,
    type CardPrefsResponse,
    type ResolvedCardPrefs,
  } from '$lib/card-prefs';

  type Scope = 'bolo' | 'workspace';

  interface Props {
    open?: boolean;
    prefs: CardPrefsResponse;
    /** The company, for «Estándar de MüK». */
    workspaceName: string;
    locale: Locale;
  }

  let { open = $bindable(false), prefs, workspaceName, locale }: Props = $props();

  const queryClient = useQueryClient();

  /** What each scope inherits: the app's default for the company, the company's for the bolo. */
  const baseOf = (s: Scope): ResolvedCardPrefs => (s === 'workspace' ? { ...CARD_DISPLAY_DEFAULTS } : resolveCardPrefs(prefs.workspacePrefs));
  /** What each scope shows now. */
  const shownOf = (s: Scope): ResolvedCardPrefs => (s === 'workspace' ? resolveCardPrefs(prefs.workspacePrefs) : prefs.effective);

  let scopes = $derived<Scope[]>([...(prefs.canEditBolo && prefs.boloId ? (['bolo'] as const) : []), ...(prefs.canEditWorkspace ? (['workspace'] as const) : [])]);
  let scope = $state<Scope>('workspace');
  let drafts = $state<Record<Scope, ResolvedCardPrefs>>({
    bolo: { ...CARD_DISPLAY_DEFAULTS },
    workspace: { ...CARD_DISPLAY_DEFAULTS },
  });
  let chosen = $derived(drafts[scope]);
  let busy = $state(false);

  /* On open: seed both scope drafts so switching tabs preserves unsaved toggles. */
  let wasOpen = false;
  $effect(() => {
    if (open && !wasOpen) {
      drafts = {
        bolo: { ...shownOf('bolo') },
        workspace: { ...shownOf('workspace') },
      };
      scope = prefs.boloPrefs && scopes.includes('bolo') ? 'bolo' : (scopes.includes('workspace') ? 'workspace' : 'bolo');
    }
    wasOpen = open;
  });

  function pick(s: Scope) {
    scope = s;
  }

  function setField(f: CardDisplayField, next: boolean) {
    drafts = { ...drafts, [scope]: { ...drafts[scope], [f]: next } };
  }

  /* Literal calls, so the key guard (`i18n/keys.test.ts`) sees every label. */
  const FIELD_LABEL: Record<CardDisplayField, () => string> = {
    hotel: () => t('card_prefs.field_hotel', locale),
    notes: () => t('card_prefs.field_notes', locale),
    travel: () => t('card_prefs.field_travel', locale),
    venue: () => t('card_prefs.field_venue', locale),
    crew: () => t('card_prefs.field_crew', locale),
  };
  const fieldLabel = (f: CardDisplayField) => FIELD_LABEL[f]();

  let dirty = $derived(CARD_DISPLAY_FIELDS.some((f) => chosen[f] !== shownOf(scope)[f]));
  let anyDirty = $derived(scopes.some((s) => CARD_DISPLAY_FIELDS.some((f) => drafts[s][f] !== shownOf(s)[f])));

  async function write(s: Scope, next: ResolvedCardPrefs | null) {
    busy = true;
    try {
      const body =
        s === 'workspace'
          ? { scope: s, workspaceId: prefs.workspaceId, prefs: next ? prefsDiff(baseOf(s), next) : null }
          : { scope: s, boloId: prefs.boloId, prefs: next ? prefsDiff(baseOf(s), next) : null };
      await mutateJSON('PATCH', '/api/card-prefs', body);
      await queryClient.invalidateQueries({ queryKey: ['card-prefs'] });
      addToast({ tone: 'success', message: t('card_prefs.saved', locale) });
      open = false;
    } catch (err) {
      addToast({ tone: 'danger', title: t('card_prefs.save_failed', locale), message: err instanceof Error ? err.message : t('perf.unexpected', locale) });
    } finally {
      busy = false;
    }
  }
</script>

<Dialog bind:open title={t('card_prefs.title', locale)} size="s" dirty={anyDirty}>
  <div class="cprefs" data-testid="card-prefs">
    {#if scopes.length > 1}
      <Segmented
        ariaLabel={t('card_prefs.scope_label', locale)}
        options={scopes.map((s) => ({
          value: s,
          label: s === 'bolo' ? t('card_prefs.scope_bolo', locale) : t('card_prefs.scope_workspace', locale, { name: workspaceName }),
        }))}
        value={scope}
        disabled={busy}
        onchange={pick}
        optionTestid={(s) => `card-prefs-scope-${s}`}
      />
    {:else}
      <p class="cprefs__scope">{scope === 'bolo' ? t('card_prefs.scope_bolo', locale) : t('card_prefs.scope_workspace', locale, { name: workspaceName })}</p>
    {/if}
    {#if scope === 'workspace' && prefs.boloPrefs}
      <p class="cprefs__hint" data-testid="card-prefs-override-note">{t('card_prefs.bolo_override_note', locale)}</p>
    {/if}
    <ul class="cprefs__list">
      {#each CARD_DISPLAY_FIELDS as f (f)}
        <li class="cprefs__row">
          <span class="cprefs__name">{fieldLabel(f)}</span>
          <Switch
            checked={chosen[f]}
            label={fieldLabel(f)}
            disabled={busy}
            testid={`card-prefs-${f}`}
            onchange={(next) => setField(f, next)}
          />
        </li>
      {/each}
    </ul>
    <p class="cprefs__hint">{t('card_prefs.hint', locale)}</p>
  </div>
  {#snippet lead()}
    {#if scope === 'bolo' && prefs.boloPrefs}
      <Button variant="quiet" disabled={busy} onclick={() => void write('bolo', null)}>{t('card_prefs.use_standard', locale)}</Button>
    {/if}
  {/snippet}
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (open = false)}>{t('create.cancel', locale)}</Button>
    <Button disabled={!dirty} loading={busy} onclick={() => void write(scope, chosen)}>{t('ui.save', locale)}</Button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    .cprefs {
      display: grid;
      gap: var(--space-s);
    }
    .cprefs__scope {
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .cprefs__list {
      display: grid;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .cprefs__row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      min-block-size: var(--touch-target);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .cprefs__row:last-child {
      border-block-end: 0;
    }
    .cprefs__name {
      color: var(--text-color);
    }
    .cprefs__hint {
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
  }
</style>
