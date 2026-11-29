<script lang="ts">
  /**
   * One invoice drawn as paper (ADR-162, ADR-271): emisor, pagador, líneas,
   * impuestos, total, vencimiento y número. The printable page and the
   * «Emitir» sheet draw the same thing, so what is seen before issuing is what
   * goes out.
   *
   * A factura or rectificativa adds what the law asks for: the date of the
   * operation when it is not the issue date, the invoice a rectificativa
   * corrects, both EU VAT IDs and the reverse-charge mention on an intra-EU
   * invoice, and, once issued, the Verifactu QR at the top of the page.
   *
   * Nothing is invented: a field that is not on record leaves a discreet gap
   * on screen that never prints.
   */

  import { formatDocDay } from '$lib/datetime';
  import { fmtDocMoney, invoiceStatusLabel, taxLineLabel } from '$lib/money';
  import { LOCALE_TAG, t, type Locale } from '$lib/i18n';
  import { qrModules, qrPath, qrUrl } from '$lib/einvoice/verifactu';
  import {
    isLegal,
    issuerFixHref,
    missingFields,
    orderedTaxes,
    partyLines,
    partyVatId,
    titleKey,
    type ProformaDocument,
    groupIban,
    type ProformaParty,
  } from '$lib/proforma';

  interface Props {
    doc: ProformaDocument;
    locale: Locale;
    /** The way to Ajustes beside a gap of the company's data. Off inside «Emitir»,
        which completes it in place (ADR-295). */
    fixLink?: boolean;
  }

  let { doc, locale, fixLink = true }: Props = $props();
  const tag = $derived(LOCALE_TAG[locale]);

  function money(n: number): string {
    return `${fmtDocMoney(n, locale)} ${doc.currency}`.trim();
  }

  /** «Faltan: NIF, dirección», or what stops the party from being read at all. */
  function gap(party: ProformaParty, role: 'issuer' | 'payer'): string | null {
    if (party.state === 'hidden') return t('proforma.party_hidden', locale);
    if (party.state === 'none') return t(`proforma.party_none_${role}`, locale);
    const missing = missingFields(party);
    if (missing.length === 0) return null;
    return t('proforma.missing', locale, {
      fields: missing.map((f) => t(`proforma.field_${f}`, locale)).join(', '),
    });
  }

  /**
   * The Verifactu QR: only on an issued legal invoice that has its record
   * (one issued before ADR-271 has none, and a QR would point at nothing).
   */
  let qr = $derived.by(() => {
    if (!isLegal(doc) || doc.status === 'draft' || !doc.has_record || !doc.number || !doc.issuer.fiscal?.tax_id) return null;
    const base = doc.subtotal + doc.tax_lines.filter((x) => x.kind === 'add').reduce((s, x) => s + x.amount, 0);
    const url = qrUrl({ nif: doc.issuer.fiscal.tax_id, number: doc.number, issuedOn: doc.issued_on, total: base });
    const modules = qrModules(url);
    return { url, size: modules.length, path: qrPath(modules) };
  });

  /** A credit note gives back: no due date to meet, no account to pay into. */
  let credit = $derived(isLegal(doc) && doc.total <= 0);

  /** A party's lines; on an intra-EU invoice its NIF line is the full VAT ID, once. */
  function lines(party: ProformaParty, vat: string | null): string[] {
    const out = partyLines(party);
    if (vat && party.fiscal?.tax_id && out[1]) out[1] = `${t('invoice_doc.vat_id', locale)} ${vat}`;
    return out;
  }
</script>

<article class="inv-sheet">
  {#if qr}
    <a class="inv-sheet__qr" href={qr.url} target="_blank" rel="noopener" aria-label={t('invoice_doc.qr_label', locale)}>
      <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-hidden="true" shape-rendering="crispEdges">
        <path d={qr.path} />
      </svg>
    </a>
  {/if}
  <header class="inv-sheet__head">
    <div>
      <h1 class="inv-sheet__title">{t(titleKey(doc), locale)}</h1>
      {#if doc.doc_type === 'proforma'}<p class="inv-sheet__faint">{t('proforma.not_invoice', locale)}</p>{/if}
    </div>
    <dl class="inv-sheet__meta">
      <div>
        <dt>{t('proforma.number', locale)}</dt>
        <dd>
          {#if doc.number}{doc.number}{:else if doc.status === 'draft' && isLegal(doc)}<span class="inv-sheet__soft">{t('invoice_doc.number_on_issue', locale)}</span>{:else}{t('books.no_number', locale)} · {invoiceStatusLabel(doc.status, locale)}{/if}
        </dd>
      </div>
      <div><dt>{t('proforma.date', locale)}</dt><dd>{formatDocDay(doc.issued_on, tag)}</dd></div>
      {#if doc.operation_date && doc.operation_date !== doc.issued_on}
        <div><dt>{t('invoice_doc.operation_date', locale)}</dt><dd>{formatDocDay(doc.operation_date, tag)}</dd></div>
      {/if}
      {#if !credit}
        <div>
          <dt>{t('proforma.due', locale)}</dt>
          <dd>
            {#if doc.due_on}{formatDocDay(doc.due_on, tag)}{:else}<span class="inv-sheet__gap">{t('books.not_set', locale)}</span>{/if}
          </dd>
        </div>
      {/if}
    </dl>
  </header>

  {#if doc.rectifies}
    <div class="inv-sheet__rect">
      <p>
        {t('invoice_doc.rectifies', locale, {
          number: doc.rectifies.number ?? '',
          date: formatDocDay(doc.rectifies.issued_on, tag),
        })}
        · {t(`invoice_doc.mode_${doc.rectifies.mode}`, locale)}
      </p>
      <p>{t('invoice_doc.reason', locale)}: {doc.rectifies.reason} ({doc.rectifies.code})</p>
    </div>
  {/if}

  <div class="inv-sheet__parties">
    {#each [['issuer', doc.issuer], ['payer', doc.payer]] as const as [role, party] (role)}
      {@const hole = gap(party, role)}
      {@const fix = role === 'issuer' && fixLink ? issuerFixHref(doc) : null}
      {@const vat = partyVatId(doc, role)}
      {@const printed = lines(party, vat)}
      <div class="inv-sheet__party">
        <h2 class="inv-sheet__label">{t(isLegal(doc) && role === 'payer' ? 'invoice_doc.client' : `proforma.${role}`, locale)}</h2>
        {#each printed as line, i (i)}
          <p class:inv-sheet__name={i === 0}>{line}</p>
        {/each}
        {#if hole}
          <p class="inv-sheet__gap">
            {hole}{#if fix}{' '}<a href={fix}>{t('proforma.fix_in_settings', locale)}</a>{/if}
          </p>
        {/if}
      </div>
    {/each}
  </div>

  {#if doc.project}<p class="inv-sheet__faint">{doc.project.name}</p>{/if}

  <!-- On a phone the table stacks (a container query); on paper it is a table. -->
  <div class="inv-sheet__lines-box">
  <table class="inv-sheet__lines">
    <thead>
      <tr>
        <th scope="col">{t('proforma.concept', locale)}</th>
        <th scope="col" class="inv-sheet__num">{t('proforma.quantity', locale)}</th>
        <th scope="col" class="inv-sheet__num">{t('proforma.unit_price', locale)}</th>
        <th scope="col" class="inv-sheet__num">{t('proforma.amount', locale)}</th>
      </tr>
    </thead>
    <tbody>
      {#each doc.lines as line, i (i)}
        <tr>
          <td class="inv-sheet__concept">{line.description}</td>
          <td class="inv-sheet__num" data-label={t('proforma.quantity', locale)}>{line.quantity}</td>
          <td class="inv-sheet__num" data-label={t('proforma.unit_price', locale)}>{money(line.unit_amount)}</td>
          <td class="inv-sheet__num" data-label={t('proforma.amount', locale)}>{money(line.line_total)}</td>
        </tr>
      {/each}
    </tbody>
  </table>
  </div>

  <dl class="inv-sheet__totals">
    <div><dt>{t(isLegal(doc) ? 'invoice_doc.base' : 'books.subtotal', locale)}</dt><dd>{money(doc.subtotal)}</dd></div>
    {#each orderedTaxes(doc.tax_lines) as tax (tax.id)}
      <div>
        <dt>{taxLineLabel(tax)}</dt>
        <dd>
          {#if tax.kind === 'exempt'}
            <!-- No VAT charged; the reason prints under the totals. -->
            {money(0)}
          {:else}
            {tax.amount < 0 ? '−' : '+'} {money(Math.abs(tax.amount))}
          {/if}
        </dd>
      </div>
    {/each}
    <div class="inv-sheet__total"><dt>{t('books.total', locale)}</dt><dd>{money(doc.total)}</dd></div>
  </dl>

  {#each orderedTaxes(doc.tax_lines).filter((x) => x.kind === 'exempt' && x.exempt_reason) as tax (tax.id)}
    <p class="inv-sheet__mention">{tax.exempt_reason}</p>
  {/each}

  {#if !credit && (doc.payment_condition || doc.issuer.fiscal?.iban)}
    <div class="inv-sheet__foot">
      <h2 class="inv-sheet__label">{t('proforma.payment', locale)}</h2>
      {#if doc.payment_condition}<p>{doc.payment_condition}</p>{/if}
      {#if doc.issuer.fiscal?.iban}
        <p>IBAN {groupIban(doc.issuer.fiscal.iban)}{#if doc.issuer.fiscal.swift_bic}{` · BIC ${doc.issuer.fiscal.swift_bic}`}{/if}</p>
      {/if}
    </div>
  {/if}

  {#if doc.notes}
    <div class="inv-sheet__foot">
      <h2 class="inv-sheet__label">{t('proforma.notes', locale)}</h2>
      <p>{doc.notes}</p>
    </div>
  {/if}
</article>

<style>
  @layer components {
    .inv-sheet {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: var(--space-l);
    }

    /* Verifactu: 30 to 40 mm, at the top of the first page. */
    .inv-sheet__qr {
      align-self: flex-start;
      display: block;
      inline-size: var(--invoice-qr-size);
      block-size: var(--invoice-qr-size);
      color: var(--text-color);
    }

    .inv-sheet__qr svg {
      inline-size: 100%;
      block-size: 100%;
      fill: currentColor;
    }

    .inv-sheet__head {
      display: flex;
      justify-content: space-between;
      align-items: start;
      gap: var(--space-l);
      flex-wrap: wrap;
    }

    .inv-sheet__title {
      font-family: var(--font-display);
      font-size: var(--text-xxl);
      font-weight: 400;
    }

    .inv-sheet__faint {
      font-size: var(--text-xs);
      color: var(--text-faint);
    }

    .inv-sheet__soft {
      color: var(--text-muted);
    }

    .inv-sheet__meta,
    .inv-sheet__totals {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      margin: 0;
      font-size: var(--text-s);
    }

    .inv-sheet__meta div,
    .inv-sheet__totals div {
      display: flex;
      justify-content: space-between;
      gap: var(--space-m);
    }

    .inv-sheet__meta dt,
    .inv-sheet__totals dt {
      color: var(--text-faint);
    }

    .inv-sheet__meta dd,
    .inv-sheet__totals dd {
      margin: 0;
      font-variant-numeric: tabular-nums;
    }

    .inv-sheet__rect {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      font-size: var(--text-s);
    }

    .inv-sheet__parties {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
      gap: var(--space-l);
    }

    .inv-sheet__party {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      font-size: var(--text-s);
    }

    .inv-sheet__name {
      font-weight: 500;
    }

    .inv-sheet__label {
      margin-block-end: var(--space-xs);
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      font-weight: 400;
      letter-spacing: var(--tracking-m);
      text-transform: uppercase;
      color: var(--text-faint);
    }

    /* The hole where a field would go: on screen, faint; never on paper. */
    .inv-sheet__gap {
      font-size: var(--text-xs);
      font-style: italic;
      color: var(--text-faint);
    }

    .inv-sheet__lines-box {
      container-type: inline-size;
    }

    .inv-sheet__concept {
      overflow-wrap: anywhere;
    }

    .inv-sheet__lines {
      inline-size: 100%;
      border-collapse: collapse;
      font-size: var(--text-s);
    }

    .inv-sheet__lines th {
      text-align: start;
      font-weight: 400;
      font-size: var(--text-xs);
      color: var(--text-faint);
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }

    .inv-sheet__lines td {
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      vertical-align: top;
    }

    .inv-sheet__lines .inv-sheet__num {
      text-align: end;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      padding-inline-start: var(--space-m);
    }

    .inv-sheet__totals {
      align-self: flex-end;
      min-inline-size: 16rem;
    }

    .inv-sheet__total {
      padding-block-start: var(--space-xs);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      font-weight: 500;
    }

    .inv-sheet__total dt {
      color: var(--text-color);
    }

    .inv-sheet__mention,
    .inv-sheet__foot {
      font-size: var(--text-s);
    }

    /* Narrow (a phone), after the table rules so it wins: each line is a small card, the concept on top and
       quantity, price and amount under it with their own word. */
    @container (inline-size < 32rem) {
      .inv-sheet__lines thead {
        position: absolute;
        inline-size: 0;
        block-size: 0;
        overflow: hidden;
        clip-path: inset(50%);
      }

      .inv-sheet__lines,
      .inv-sheet__lines tbody {
        display: block;
      }

      .inv-sheet__lines tr {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: var(--space-2xs) var(--space-s);
        padding-block: var(--space-xs);
        border-block-end: var(--line-hairline) solid var(--border-color-light);
      }

      .inv-sheet__lines td {
        border: 0;
        padding: 0;
      }

      .inv-sheet__lines .inv-sheet__concept {
        grid-column: 1 / -1;
      }

      .inv-sheet__lines .inv-sheet__num {
        padding-inline-start: 0;
        white-space: normal;
      }

      .inv-sheet__lines .inv-sheet__num::before {
        content: attr(data-label);
        display: block;
        font-size: var(--text-xs);
        color: var(--text-faint);
      }
    }

    @media print {
      .inv-sheet__gap {
        display: none;
      }
    }
  }
</style>
