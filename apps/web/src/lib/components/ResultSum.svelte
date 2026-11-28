<script lang="ts">
  /**
   * «Ha quedado» written out (K3, ADR-259): collected, to collect and spent,
   * one per line, so the result is a subtraction anyone can check. Always in
   * base, without taxes (ADR-258). Cuentas' card and a tour's page draw it.
   */
  import type { ResultFigures } from '$lib/books-front';
  import { fmtCurrency } from '$lib/money';
  import { appLocale, t } from '$lib/i18n';

  interface Props {
    figures: ResultFigures;
    /** Also «Queda» at the end, when the figure is not said above it. */
    withLeft?: boolean;
  }

  let { figures: f, withLeft = false }: Props = $props();
  const locale = appLocale();
</script>

<dl class="rsum" data-testid="result-sum">
  <div><dt>{t('books.res_collected', locale)}</dt><dd>{fmtCurrency(f.collected, f.currency)}</dd></div>
  {#if f.other > 0}<div class="rsum__sub"><dt>{t('books.res_other', locale)}</dt><dd>{fmtCurrency(f.other, f.currency)}</dd></div>{/if}
  <div><dt>{t('books.res_pending', locale)}</dt><dd>+ {fmtCurrency(f.pending, f.currency)}</dd></div>
  <div><dt>{t('books.res_spent', locale)}</dt><dd>− {fmtCurrency(f.spent, f.currency)}</dd></div>
  {#if withLeft}<div class="rsum__left"><dt>{t('books.res_left', locale)}</dt><dd>{fmtCurrency(f.left, f.currency)}</dd></div>{/if}
</dl>

<style>
  @layer components {
    .rsum { display: grid; gap: var(--space-2xs); margin: 0; font-size: var(--text-s); }
    .rsum div { display: flex; justify-content: space-between; gap: var(--space-s); padding-block-start: var(--space-2xs); border-block-start: var(--line-hairline) solid var(--border-color-light); }
    .rsum dt { color: var(--text-muted); }
    .rsum dd { margin: 0; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .rsum .rsum__sub { border: 0; padding: 0; font-size: var(--text-xs); }
    .rsum .rsum__sub dt { padding-inline-start: var(--space-s); }
    .rsum .rsum__left { border-block-start-color: var(--text-color); font-weight: 500; }
    .rsum .rsum__left dt { color: var(--text-color); }
  }
</style>
