<script lang="ts">
  /**
   * FacePick — una cara y lo que se hace con ella (ADR-327): subir, cambiar,
   * quitar. La tuya en Ajustes › Perfil y la de un contacto en su ficha; las
   * dos con la misma pieza. Nada pone una cara solo.
   *
   * `suggest` (solo un contacto sin cara, ADR-330): «Buscar su cara» pide
   * candidatas a Zerø Tour y las enseña como propuestas (`Proposal`); tocar una la
   * guarda por el mismo `endpoint`. Sin clave de Brave en el servidor, el
   * gesto no aparece.
   *
   * `endpoint` es quien la guarda (`/api/me/face` o
   * `/api/persons/<id>/face?workspace_id=…`): POST con la foto, DELETE para
   * quitarla. `onchange` avisa a quien la aloja para que vuelva a leer.
   */
  import Avatar from '$lib/components/Avatar.svelte';
  import Button from '$lib/components/Button.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import Proposal from '$lib/components/Proposal.svelte';
  import { ApiError, fetchJSON, mutateJSON } from '$lib/api';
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
    /** `/api/persons/<id>/face/suggest?workspace_id=…` (ADR-330). */
    suggest?: string;
  }
  let { src, name, endpoint, home = false, canEdit = true, onchange, suggest }: Props = $props();

  const locale = appLocale();
  let busy = $state(false);
  let input = $state<HTMLInputElement | null>(null);

  async function run(work: () => Promise<unknown>, changes = true) {
    busy = true;
    try {
      await work();
      if (changes) onchange?.();
    } catch (err) {
      const code = err instanceof ApiError ? String(err.body?.error ?? '') : '';
      const key = ['rate_limited', 'unavailable'].includes(code) ? `face.suggest_${code}` : `media.err_${code}`;
      const known = code && t(key, locale) !== key ? t(key, locale) : '';
      addToast({ tone: 'danger', title: t('edit.not_saved', locale), message: known || (err instanceof Error ? err.message : String(err)) });
    } finally {
      busy = false;
    }
  }

  interface Candidate {
    thumb: string;
    url: string;
    exp: number;
    sig: string;
    source: string;
  }
  let canSuggest = $state(false);
  let candidates = $state<Candidate[] | null>(null);

  $effect(() => {
    if (!suggest || !canEdit || src) return;
    fetchJSON<{ available: boolean }>(suggest)
      .then((r) => (canSuggest = r.available))
      .catch(() => (canSuggest = false));
  });

  function fromDataUri(uri: string): File {
    const [head = '', b64 = ''] = uri.split(',');
    const type = head.slice(5).split(';')[0] ?? 'image/jpeg';
    return new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'face', { type });
  }

  function search() {
    if (!suggest) return;
    void run(async () => {
      candidates = (await mutateJSON<{ candidates: Candidate[] }>('POST', suggest, {}))?.candidates ?? [];
    }, false);
  }

  // The original, fetched by the server only now; if it will not come, the thumbnail.
  function choose(c: Candidate) {
    if (!suggest) return;
    void run(async () => {
      const r = await mutateJSON<{ image: string }>('POST', suggest, { url: c.url, exp: c.exp, sig: c.sig }).catch(() => null);
      await uploadFace(endpoint, fromDataUri(r?.image ?? c.thumb));
      candidates = null;
    });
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
    {:else if canSuggest}
      <Button size="s" variant="quiet" disabled={busy} onclick={search}>{t('face.suggest', locale)}</Button>
    {/if}
  {/if}
</div>
{#if candidates && !src}
  <div class="face-pick__found">
    {#if candidates.length}
      <p class="face-pick__note">{t('face.suggest_note', locale)}</p>
      <div class="face-pick__row">
        {#each candidates as c, i (c.url)}
          <Proposal
            {locale}
            shape="block"
            class="face-pick__candidate"
            disabled={busy}
            what={t('face.suggest_what', locale, { n: i + 1, source: c.source })}
            onclick={() => choose(c)}
          >
            <Avatar src={c.thumb} {name} size="l" decorative />
          </Proposal>
        {/each}
      </div>
    {:else}
      <p class="face-pick__note">{t('face.suggest_none', locale)}</p>
    {/if}
  </div>
{/if}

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
    .face-pick__found {
      display: grid;
      gap: var(--space-xs);
      margin-block-start: var(--space-s);
    }
    .face-pick__note {
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-s);
    }
    .face-pick__row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
    }
  }
</style>
