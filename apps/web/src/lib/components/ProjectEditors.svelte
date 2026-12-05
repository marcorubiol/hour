<script lang="ts">
  /**
   * «Quién lo edita» (229, ADR-334): en la ficha del espectáculo, quién tiene
   * Coordinació o Direcció en él y quién lo edita por administrar el espacio.
   * Cada permiso se dice con lo que deja hacer («edita», «edita y da
   * permiso»), para que no se lea como el rol en la compañía del reparto.
   * Quien puede (admin, o Direcció aquí) da el derecho a un miembro del espacio,
   * cambia su paquete o lo quita (baja a Equip: sigue viéndolo). Lo que no
   * puedes no se pinta; quien sólo lee, lee la lista sin aviso.
   *
   * El patrón es el del acceso al bolo (`BoloAccess`): filas de nombre y
   * término, un menú por fila y un diálogo para añadir.
   */

  import BlockHead from '$lib/components/BlockHead.svelte';
  import Button from '$lib/components/Button.svelte';
  import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import Menu, { type MenuAction } from '$lib/components/Menu.svelte';
  import Radio from '$lib/components/Radio.svelte';
  import Select from '$lib/components/Select.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import { useQueryClient } from '@tanstack/svelte-query';
  import { ApiError, mutateJSON } from '$lib/api';
  import { moneyAccessAnyQueryOptions } from '$lib/bolo-queries';
  import { conversationAccessQueryOptions } from '$lib/conversation-access';
  import { type Locale, tHere } from '$lib/i18n';
  import {
    editorActions,
    editorAllows,
    editorsFoot,
    editorTerm,
    touchesMe,
    type EditorPreset,
    type ProjectEditor,
    type ProjectEditors,
    type SetEditorPreset,
  } from '$lib/project-editors';

  interface Props {
    projectId: string;
    projectName: string;
    /** Where to invite someone into the space (Ajustes, Espacios y roles). */
    workspaceSlug: string;
    data: ProjectEditors;
    locale: Locale;
  }

  let { projectId, projectName, workspaceSlug, data, locale }: Props = $props();
  const t = tHere();
  const queryClient = useQueryClient();

  const nameOf = (e: { name: string | null }) => e.name?.trim() || t('threads.someone', locale);
  const presetLabel = (p: EditorPreset) => t(`settings.facets_preset_${p}`, locale);

  /** The permission and what it lets do: «Coordinación · edita», never a bare word that reads as a role. */
  function termOf(e: ProjectEditor): string {
    const term = editorTerm(e);
    const name =
      term.kind === 'space'
        ? t('project_editors.by_space', locale, { role: t(`settings.role_${term.role}`, locale) })
        : term.preset
          ? presetLabel(term.preset)
          : t('project_editors.by_hand', locale);
    return `${name} · ${t(`project_editors.allows_${editorAllows(e)}`, locale)}`;
  }
  /** The name of a package with what it lets do, for the dialog's choice. */
  const presetWithAllows = (p: EditorPreset) =>
    `${presetLabel(p)} · ${t(`project_editors.allows_${p === 'direccio' ? 'edits_grants' : 'edits'}`, locale)}`;

  let busy = $state(false);

  async function setEditor(userId: string, preset: SetEditorPreset): Promise<boolean> {
    if (busy) return false;
    busy = true;
    try {
      await mutateJSON('POST', `/api/projects/${projectId}/editors`, { user_id: userId, preset });
      void queryClient.invalidateQueries({ queryKey: ['project-editors', projectId] });
      // Bajarse uno mismo cambia lo que dicen la lista de espectáculos (`can_edit`) y los accesos.
      if (touchesMe(data, userId)) {
        void queryClient.invalidateQueries({ queryKey: ['projects'] });
        void queryClient.invalidateQueries({ queryKey: moneyAccessAnyQueryOptions().queryKey });
        void queryClient.invalidateQueries({ queryKey: conversationAccessQueryOptions().queryKey });
      }
      return true;
    } catch (err) {
      addToast({
        tone: 'danger',
        title: t('project_editors.not_saved', locale),
        message:
          err instanceof ApiError && err.status === 403
            ? t('project_editors.forbidden', locale)
            : t('perf.unexpected', locale),
      });
      return false;
    } finally {
      busy = false;
    }
  }

  // ── quitar ─────────────────────────────────────────────────────────────
  let removing = $state<ProjectEditor | null>(null);
  let removeOpen = $state(false);
  async function confirmRemove() {
    if (!removing) return;
    if (await setEditor(removing.user_id, 'equip')) removeOpen = false;
  }

  function rowActions(e: ProjectEditor): MenuAction[] {
    return editorActions(e).map((a) =>
      a.kind === 'set'
        ? {
            label: t('project_editors.to_preset', locale, { preset: presetLabel(a.preset) }),
            onclick: () => void setEditor(e.user_id, a.preset),
          }
        : {
            label: t('project_editors.remove', locale),
            danger: true,
            onclick: () => {
              removing = e;
              removeOpen = true;
            },
          },
    );
  }

  // ── añadir ─────────────────────────────────────────────────────────────
  let addOpen = $state(false);
  let aUser = $state('');
  let aPreset = $state<EditorPreset>('coordinacio');
  let candidateOptions = $derived(data.candidates.map((c) => ({ value: c.user_id, label: nameOf(c) })));
  let foot = $derived(editorsFoot(data));

  function openAdd() {
    aUser = data.candidates[0]?.user_id ?? '';
    aPreset = 'coordinacio';
    addOpen = true;
  }

  async function saveAdd() {
    if (!aUser) return;
    if (await setEditor(aUser, aPreset)) addOpen = false;
  }
</script>

<section class="editors" aria-label={t('project_editors.title', locale)} data-testid="project-editors">
  <BlockHead title={t('project_editors.title', locale)} />
  <ul class="editors__list" role="list">
    {#each data.editors as e (e.user_id)}
      {@const actions = rowActions(e)}
      <li class="editors__row" data-testid="project-editor">
        <span class="editors__name"
          >{nameOf(e)}{#if e.is_me}<span class="editors__you">&nbsp;· {t('project_editors.you', locale)}</span>{/if}</span
        >
        <span class="editors__term">{termOf(e)}</span>
        {#if actions.length > 0}
          <Menu
            items={actions}
            align="end"
            label={t('project_editors.member_menu', locale, { name: nameOf(e) })}
            triggerClass="btn--quiet btn--s"
          />
        {/if}
      </li>
    {/each}
  </ul>
  <p class="editors__hint">{t('project_editors.rule', locale)} {t('project_editors.not_role', locale)}</p>
  {#if foot === 'add'}
    <div class="editors__add">
      <Button variant="secondary" size="s" onclick={openAdd}>{t('project_editors.add', locale)}</Button>
    </div>
  {:else if foot === 'nobody'}
    <p class="editors__hint" data-testid="project-editors-nobody">
      {t('project_editors.nobody', locale)}
      <a class="link-arrow" href={`/app/${workspaceSlug}/settings?section=workspaces`}
        >{t('project_editors.nobody_link', locale)}</a
      >
    </p>
  {:else if foot === 'ask'}
    <p class="editors__hint" data-testid="project-editors-nobody">{t('project_editors.nobody_ask', locale)}</p>
  {/if}
</section>

<Dialog bind:open={addOpen} title={t('project_editors.add_title', locale, { name: projectName })} size="s">
  <div class="editors__fields">
    <Select label={t('project_editors.field_person', locale)} options={candidateOptions} bind:value={aUser} required />
    <!-- One choice per line, with what it lets do: a two-segment switch broke in two at this width (Neon 13). -->
    <fieldset class="editors__choice">
      <legend>{t('project_editors.field_preset', locale)}</legend>
      {#each ['coordinacio', 'direccio'] as const as p (p)}
        <div class="editors__option" data-testid={`project-editor-preset-${p}`}>
          <Radio name="project-editor-preset" value={p} bind:group={aPreset} label={presetWithAllows(p)} />
          <p class="editors__option-hint">{t(`project_editors.preset_${p}`, locale)}</p>
        </div>
      {/each}
    </fieldset>
  </div>
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (addOpen = false)}>{t('threads.cancel', locale)}</Button>
    <Button onclick={saveAdd} loading={busy} disabled={!aUser}>{t('project_editors.add_ok', locale)}</Button>
  {/snippet}
</Dialog>

<ConfirmDialog
  bind:open={removeOpen}
  title={removing ? t('project_editors.remove_title', locale, { name: nameOf(removing) }) : ''}
  body={t('project_editors.remove_confirm', locale, { name: removing ? nameOf(removing) : '' })}
  confirm={t('project_editors.remove_ok', locale)}
  {busy}
  {locale}
  onconfirm={confirmRemove}
/>

<style>
  @layer components {
    .editors {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }
    .editors__list {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .editors__row {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-xs) var(--space-s);
      font-size: var(--text-s);
    }
    .editors__name {
      color: var(--text-color);
    }
    .editors__you,
    .editors__term {
      color: var(--text-muted);
    }
    .editors__term {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
    }
    .editors__hint {
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-s);
      line-height: var(--text-line-height);
    }
    .editors__add {
      display: flex;
    }
    .editors__choice {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      margin: 0;
      padding: 0;
      border: 0;
    }
    .editors__choice legend {
      margin-block-end: var(--space-xs);
      font-size: var(--text-s);
      font-weight: 500;
    }
    .editors__option-hint {
      margin: 0;
      padding-inline-start: calc(var(--check-size) + var(--space-s));
      color: var(--text-muted);
      font-size: var(--text-xs);
      line-height: var(--text-line-height);
    }
    .editors__fields {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
    }
  }
</style>
