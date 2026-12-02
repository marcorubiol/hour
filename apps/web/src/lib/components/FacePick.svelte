<script lang="ts">
  /**
   * FacePick — una cara y lo que se hace con ella (ADR-325): subir, cambiar,
   * quitar. La tuya en Ajustes › Perfil y la de un contacto en su ficha; las
   * dos con la misma pieza. Siempre a mano: nada propone ni pone una cara solo.
   *
   * `endpoint` es quien la guarda (`/api/me/face` o
   * `/api/persons/<id>/face?workspace_id=…`): POST con la foto, DELETE para
   * quitarla. `onchange` avisa a quien la aloja para que vuelva a leer.
   */
  import Avatar from '$lib/components/Avatar.svelte';
  import Button from '$lib/components/Button.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import { ApiError, mutateJSON } from '$lib/api';
  import { uploadFace } from '$lib/upload';
  import { appLocale, t } from '$lib/i18n';

  interface Props {
    src: string | null | undefined;
    name: string | null | undefined;
    endpoint: string;
    /** Someone of the house: the ring (ADR-324). */
    home?: boolean;
    /** Without the right to change it: the face alone. */
    canEdit?: boolean;
    onchange?: () => void;
  }
  let { src, name, endpoint, home = false, canEdit = true, onchange }: Props = $props();

  const locale = appLocale();
  let busy = $state(false);
  let input = $state<HTMLInputElement | null>(null);

  async function run(work: () => Promise<unknown>) {
    busy = true;
    try {
      await work();
      onchange?.();
    } catch (err) {
      const code = err instanceof ApiError ? String(err.body?.error ?? '') : '';
      const known = code && t(`media.err_${code}`, locale) !== `media.err_${code}` ? t(`media.err_${code}`, locale) : '';
      addToast({ tone: 'danger', title: t('edit.not_saved', locale), message: known || (err instanceof Error ? err.message : String(err)) });
    } finally {
      busy = false;
    }
  }

  function picked(e: Event) {
    const el = e.currentTarget as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (file) void run(() => uploadFace(endpoint, file));
  }
</script>

<div class="face-pick">
  <Avatar {src} {name} {home} size="l" />
  {#if canEdit}
    <input bind:this={input} class="face-pick__file" type="file" accept="image/*" onchange={picked} />
    <Button size="s" variant="secondary" loading={busy} disabled={busy} onclick={() => input?.click()}>
      {t(src ? 'face.replace' : 'face.upload', locale)}
    </Button>
    {#if src}
      <Button size="s" variant="quiet" tone="warn" disabled={busy} onclick={() => run(() => mutateJSON('DELETE', endpoint))}>
        {t('face.remove', locale)}
      </Button>
    {/if}
  {/if}
</div>

<style>
  @layer components {
    .face-pick {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-s);
    }
    .face-pick__file {
      display: none;
    }
  }
</style>
