<script lang="ts">
  /**
   * «CERRAR EL BOLO» (G6, ADR-259): the day after a bolo's last performance,
   * one card under the day: «Zaragoza terminado: ¿emitimos la factura de
   * 5.512 € y revisamos los 4 gastos?» and its button, to the bolo in
   * Cuentas (where the invoice is issued and the expenses reviewed). Neutral,
   * not amber: it is not late, it is the moment.
   */
  import { t, type Locale } from '$lib/i18n';

  interface Props {
    place: string;
    amount: string;
    /** The bolo's expenses, null while unknown. */
    expenses: number | null;
    href: string;
    locale: Locale;
  }

  let { place, amount, expenses, href, locale }: Props = $props();

  let text = $derived(
    expenses === null || expenses === 0
      ? t('desk.close_bolo_none', locale, { place, amount })
      : t(expenses === 1 ? 'desk.close_bolo_one' : 'desk.close_bolo', locale, { place, amount, n: expenses }),
  );
</script>

<section class="close" aria-label={t('desk.close_bolo_act', locale)} data-testid="desk-close-bolo">
  <p class="close__text">{text}</p>
  <a class="close__act" {href}>{t('desk.close_bolo_act', locale)}</a>
</section>

<style>
  .close {
    display: grid;
    justify-items: start;
    gap: var(--space-s);
    padding: var(--space-s) var(--space-m);
    border: var(--line-hairline) solid var(--border-color-dark);
    border-radius: var(--radius-xl);
  }
  .close__text {
    margin: 0;
    font-size: var(--text-m);
    color: var(--text-color);
  }
  .close__act {
    display: inline-flex;
    align-items: center;
    min-block-size: var(--touch-target);
    padding-block: var(--space-xs);
    padding-inline: var(--space-m);
    border-radius: var(--radius);
    background: var(--heading-color);
    color: var(--bg);
    font-size: var(--text-s);
    font-weight: 500;
    text-decoration: none;
  }
  .close__act:hover {
    text-decoration: none;
    background: var(--text-color);
  }
</style>
