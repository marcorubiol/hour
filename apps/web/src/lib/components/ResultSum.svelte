<script lang="ts">
  /**
   * «Ha quedado» written out (K3, ADR-259): collected, to collect and spent,
   * one per line, so the result is a subtraction anyone can check. Always in
   * base, without taxes (ADR-258). Cuentas' card and a tour's page draw it.
   */
  import type { ResultFigures } from '$lib/books-front';
  import { fmtAmount } from '$lib/money';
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
  <div><dt>{t('books.res_collected', locale)}</dt><dd>{fmtAmount(f.collected, f.currency)}</dd></div>
  {#if f.other > 0}<div class="rsum__sub"><dt>{t('books.res_other', locale)}</dt><dd>{fmtAmount(f.other, f.currency)}</dd></div>{/if}
  <div><dt>{t('books.res_pending', locale)}</dt><dd>+ {fmtAmount(f.pending, f.currency)}</dd></div>
  <div><dt>{t('books.res_spent', locale)}</dt><dd>− {fmtAmount(f.spent, f.currency)}</dd></div>
  {#if withLeft}<div class="rsum__left"><dt>{t('books.res_left', locale)}</dt><dd>{fmtAmount(f.left, f.currency)}</dd></div>{/if}
</dl>

<style>
  @layer components {
    /* A ledger's subtraction: one ruled line per term, the word to the left,
       the figure to the right in tabular figures (so the operators and the
       units line up down the column), and the result under a rule in ink. */
    .rsum { display: grid; margin: 0; font-size: var(--text-s); }
    .rsum div { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-s); padding-block: var(--space-xs); border-block-start: var(--line-hairline) solid var(--border-color-light); }
    .rsum div:last-child { border-block-end: var(--line-hairline) solid var(--border-color-light); }
    .rsum dt { color: var(--text-muted); }
    .rsum dd { margin: 0; color: var(--text-color); font-variant-numeric: tabular-nums; white-space: nowrap; }
    /* «of which, other income»: under its line, indented, without a rule of its own. */
    .rsum .rsum__sub { border-block-start: 0; padding-block-start: 0; font-size: var(--text-xs); }
    .rsum .rsum__sub dt { padding-inline-start: var(--space-s); }
    .rsum .rsum__sub dd { color: var(--text-muted); }
    .rsum .rsum__left { border-block-start-color: var(--text-color); font-weight: 500; }
    .rsum .rsum__left :is(dt, dd) { color: var(--heading-color); }
  }
</style>
