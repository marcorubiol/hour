<script lang="ts">
  /**
   * El logo de la compañía (ADR-172): la cabecera de la plantilla de los
   * correos de difusión. Se reduce en el navegador (PNG, a lo sumo 480×128,
   * el doble de lo que pinta el correo) y se guarda en R2; lo cambia un admin.
   * La pantalla del envío lo enseña en su vista previa.
   *
   * Con `use="mark"`, el símbolo de la compañía (ADR-327): un PNG o SVG con
   * transparencia, cuadrado o casi, que se pinta en tinta sobre su tarima en
   * lugar de sus letras. Sale PNG de 256 a lo sumo; un SVG se pinta antes.
   */
  import BlockHead from '$lib/components/BlockHead.svelte';
  import Button from '$lib/components/Button.svelte';
  import SavedMark from '$lib/components/SavedMark.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { ApiError, fetchJSON, mutateJSON, uploadBlob } from '$lib/api';
  import { appLocale, t } from '$lib/i18n';
  import { shrinkImage } from '$lib/image-shrink';
  import { SaveFlash } from '$lib/save-flash.svelte';

  interface Props {
    workspaceId: string;
    /** The mail's logo, or the company's symbol. */
    use?: 'logo' | 'mark';
  }
  let { workspaceId, use = 'logo' }: Props = $props();
  const BOX = { logo: { maxWidth: 480, maxHeight: 128, maxBytes: 200_000 }, mark: { maxWidth: 256, maxHeight: 256, maxBytes: 100_000 } };

  const locale = appLocale();
  const queryClient = useQueryClient();

  type Setting = { logo_url: string | null; mark_url?: string | null; name: string; can_edit: boolean };

  let endpoint = $derived(`/api/workspaces/${workspaceId}/logo`);
  const query = createQuery(
    ownedStore(() => ({
      queryKey: ['workspace-logo', workspaceId] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<Setting>(endpoint, signal),
    })),
  );

  const saved = new SaveFlash();
  function failed(err: unknown) {
    const code = err instanceof ApiError ? String(err.body?.error ?? '') : '';
    const known = code && t(`media.err_${code}`, locale) !== `media.err_${code}` ? t(`media.err_${code}`, locale) : '';
    addToast({ tone: 'danger', title: t('mail.action_failed', locale), message: known || (err instanceof Error ? err.message : String(err)) });
  }
  function settled() {
    void queryClient.invalidateQueries({ queryKey: ['workspace-logo', workspaceId] });
    // La pantalla del envío lee el logo con su detalle.
    void queryClient.invalidateQueries({ queryKey: ['mailout'] });
    // El símbolo viaja con la lista de espacios (la tarima lo pinta).
    if (use === 'mark') void queryClient.invalidateQueries({ queryKey: ['workspaces'] });
  }
  let write = $derived(use === 'mark' ? `${endpoint}?use=mark` : endpoint);

  const upload = createMutation({
    mutationFn: async (file: File) => {
      const blob = await shrinkImage(file, { ...BOX[use], type: 'image/png' });
      return uploadBlob(write, blob);
    },
    onSuccess: () => saved.show(),
    onError: failed,
    onSettled: settled,
  });
  const remove = createMutation({
    mutationFn: () => mutateJSON('DELETE', write),
    onSuccess: () => saved.show(),
    onError: failed,
    onSettled: settled,
  });

  let input = $state<HTMLInputElement | null>(null);
  function picked(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (file) $upload.mutate(file);
    (e.currentTarget as HTMLInputElement).value = '';
  }

  let logo = $derived((use === 'mark' ? $query.data?.mark_url : $query.data?.logo_url) ?? null);
  let canEdit = $derived($query.data?.can_edit ?? false);
  let busy = $derived($upload.isPending || $remove.isPending);
</script>

<section class="set-group" id={use}>
  <BlockHead title={t(`settings.${use}_kicker`, locale)} />
  <div class="set-group__body">
    <div class="set-row">
      <div class="set-row__lead">
        <div class="set-row__label">{t(`settings.${use}_label`, locale)}</div>
        <div class="set-row__hint">{t(`settings.${use}_hint`, locale)}</div>
      </div>
      <div class="set-row__ctrl logo">
        {#if logo && use === 'mark'}
          <!-- In ink, as the stage draws it: its shape, never its colours. -->
          <span
            class="logo__mark"
            role="img"
            aria-label={t('settings.mark_alt', locale, { name: $query.data?.name ?? '' })}
            style={`--mark-src: url("${logo}")`}
          ></span>
        {:else if logo}
          <img class="logo__img" src={logo} alt={t('settings.logo_alt', locale, { name: $query.data?.name ?? '' })} />
        {:else if $query.data}
          <span class="set-row__hint">{t(`settings.${use}_none`, locale)}</span>
        {/if}
        {#if canEdit}
          <input bind:this={input} class="logo__file" type="file" accept={use === 'mark' ? 'image/png,image/svg+xml,image/webp' : 'image/png,image/jpeg,image/webp'} onchange={picked} />
          <Button size="s" variant="secondary" loading={$upload.isPending} disabled={busy} onclick={() => input?.click()}>
            {t(logo ? 'settings.logo_replace' : `settings.${use}_upload`, locale)}
          </Button>
          {#if logo}
            <Button size="s" variant="quiet" tone="warn" loading={$remove.isPending} disabled={busy} onclick={() => $remove.mutate()}>
              {t('settings.logo_remove', locale)}
            </Button>
          {/if}
        {:else if $query.data}
          <span class="set-row__hint">{t('settings.trade_admin_only', locale)}</span>
        {/if}
        <SavedMark shown={saved.is()} />
      </div>
    </div>
  </div>
</section>

<style>
  @layer components {
    .logo {
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-s);
    }
    /* Como en el correo: sobre fondo claro, a la altura de la cabecera. */
    .logo__img {
      display: block;
      max-block-size: 4rem;
      max-inline-size: 15rem;
      padding: var(--space-xs);
      background: var(--bg-ultra-light);
      border: var(--border);
      border-radius: var(--radius-s);
    }
    .logo__mark {
      display: block;
      inline-size: 3rem;
      block-size: 3rem;
      background: var(--heading-color);
      mask: var(--mark-src) center / contain no-repeat;
    }
    .logo__file {
      display: none;
    }
  }
</style>
