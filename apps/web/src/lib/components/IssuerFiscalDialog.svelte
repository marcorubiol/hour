<script lang="ts">
  /**
   * The company's fiscal data in a sheet, over the screen that asked for it
   * (ADR-295): Cuentas' notice «Completar ahora» opens it, so completing them
   * never means leaving for Ajustes and finding the way back. Same block,
   * endpoint and cache key as Ajustes › Espacio (ADR-168): saving creates the
   * space's own issuer if there is none and points the space at it.
   */
  import { ISSUER_FISCAL_FIELDS } from '$lib/fiscal';
  import { appLocale, t } from '$lib/i18n';
  import { workspaceFiscalQueryOptions } from '$lib/issue-readiness';
  import { REQUIRED_FISCAL } from '$lib/proforma';
  import Button from './Button.svelte';
  import Dialog from './Dialog.svelte';
  import FiscalIdentity from './FiscalIdentity.svelte';

  interface Props {
    open?: boolean;
    workspaceId: string | null;
    /** The space's name, when the screen shows more than one. */
    spaceName?: string | null;
    /** Saved complete. Without it the sheet closes; Cuentas passes it to go
        on to the next space that lacks them, in the same sheet. */
    oncomplete?: () => void;
  }

  let { open = $bindable(false), workspaceId, spaceName = null, oncomplete }: Props = $props();
  const locale = appLocale();
  let options = $derived(workspaceFiscalQueryOptions(workspaceId));
</script>

<Dialog bind:open title={t('books.fiscal_sheet_title', locale)} description={spaceName ?? undefined}>
  {#if open && workspaceId}
    {#key workspaceId}
    <FiscalIdentity
      endpoint={`/api/workspaces/${workspaceId}/fiscal`}
      queryKey={options.queryKey}
      fields={ISSUER_FISCAL_FIELDS}
      hint={t('issue.issuer_hint', locale)}
      idPrefix="sheet-issuer"
      required={REQUIRED_FISCAL}
      startEditing
      embedded
      headless
      onsaved={(complete) => {
        if (!complete) return;
        if (oncomplete) oncomplete();
        else open = false;
      }}
    />
    {/key}
  {/if}
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (open = false)}>{t('create.cancel', locale)}</Button>
  {/snippet}
</Dialog>
