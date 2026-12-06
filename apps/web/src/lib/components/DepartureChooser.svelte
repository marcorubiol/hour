<script lang="ts">
  /**
   * DEPARTURE TIME CHOOSER (`DepartureChooser`):
   * Zerø Tour's editorial time selector, shared between `TripDeparture`'s popover
   * and `/dev/cards`. Never invents hours:
   * - Without route + arrival deadline: one serene hairline time entry in
   *   Newsreader display serif with live parsed confirmation (`Poner 9h30`).
   * - With route + arrival deadline: one 1-tap `Proposal` (ADR-326, ADR-347: `SystemMark`,
   *   no verb) with the proposed hour as the single display figure, followed
   *   by a quiet «Otra hora» field below.
   */
  import { countdownParts } from '$lib/ahora';
  import { dualTime, hourMark } from '$lib/datetime';
  import { typedHour, type RecommendedDeparture } from '$lib/departure';
  import { t, type Locale } from '$lib/i18n';
  import Proposal from '$lib/components/Proposal.svelte';

  interface Props {
    day: string;
    zone: string;
    viewerTz: string;
    locale: Locale;
    /** Honest calculated proposal (only when route duration + arrival deadline exist). */
    rec?: RecommendedDeparture | null;
    /** ISO arrival deadline that justifies `rec`. */
    arriveBy?: string | null;
    busy?: boolean;
    /** Inside a popover opened from «+ hora de salida»: hide the redundant visible label when solo. */
    hideLabel?: boolean;
    /** Inside a popover: let the browser focus the solo input synchronously in the tap gesture (iOS keyboard). */
    autoFocus?: boolean;
    onpick: (iso: string) => void;
  }

  let { day, zone, viewerTz, locale, rec = null, arriveBy = null, busy = false, hideLabel = false, autoFocus = false, onpick }: Props = $props();

  const uid = $props.id();
  const inputId = `${uid}-time`;
  const hintId = `${uid}-hint`;

  let value = $state('');
  let invalid = $state(false);
  let inputEl = $state<HTMLInputElement | undefined>();

  const fmtHour = (iso: string) => hourMark(dualTime(iso, zone, viewerTz).primary).replace(/^0(\d)/, '$1');

  function durLabel(minutes: number): string {
    const { h, m } = countdownParts(minutes);
    return h === 0 ? t('desk.dur_min', locale, { m }) : m === 0 ? t('desk.dur_h', locale, { h }) : t('desk.dur_hm', locale, { h, m });
  }

  let hasRec = $derived(Boolean(rec && arriveBy));
  let parsed = $derived(typedHour(day, value, zone));
  let parsedLabel = $derived(parsed ? fmtHour(parsed) : '');

  export function reset() {
    value = '';
    invalid = false;
  }

  function handleInput() {
    if (invalid) invalid = false;
  }

  function handleBlur() {
    if (value.trim() && !parsed) invalid = true;
  }

  function handleSubmit(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    if (!value.trim()) {
      inputEl?.focus();
      return;
    }
    if (!parsed) {
      invalid = true;
      inputEl?.focus();
      return;
    }
    const chosen = parsed;
    value = '';
    invalid = false;
    onpick(chosen);
  }
</script>

<div class="dch" class:dch--rec={hasRec}>
  {#if rec && arriveBy}
    <div class="dch__rec">
      <span class="dch__eye dch__eye--when">{t('departure.rec_arrive', locale, { time: fmtHour(arriveBy) })}</span>
      <Proposal
        what={fmtHour(rec.at)}
        {locale}
        shape="block"
        class="dch__pick"
        disabled={busy}
        onclick={() => onpick(rec.at)}
        data-testid="trip-departure-chip"
      >
        <span class="dch__pick-hour">{fmtHour(rec.at)}</span>
        <span class="dch__pick-why"
          >{t(rec.withStops ? 'departure.rec_stops' : 'departure.rec_margin', locale, { dur: durLabel(rec.durationMin) })}</span
        >
      </Proposal>
    </div>
  {/if}

  <form class="dch__form" class:dch__form--secondary={hasRec} onsubmit={handleSubmit} novalidate>
    <label for={inputId} class="dch__label" class:visually-hidden={hideLabel && !hasRec}>
      {t(hasRec ? 'departure.other_app' : 'departure.label', locale)}
    </label>
    <div class="dch__row" class:dch__row--invalid={invalid}>
      <!-- svelte-ignore a11y_autofocus -->
      <input
        id={inputId}
        name="departure_time"
        class="dch__time"
        class:dch__time--lead={!hasRec}
        type="text"
        inputmode="decimal"
        enterkeyhint="done"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="none"
        spellcheck="false"
        autofocus={autoFocus && !hasRec}
        aria-invalid={invalid ? 'true' : undefined}
        aria-describedby={invalid ? hintId : undefined}
        bind:this={inputEl}
        bind:value
        oninput={handleInput}
        onblur={handleBlur}
        data-testid="trip-departure-input"
      />
      <button
        type="submit"
        class="dch__submit hit"
        class:dch__submit--ready={Boolean(parsed)}
        disabled={busy}
        data-testid="trip-departure-submit"
      >
        {parsedLabel ? t('departure.other_set_at', locale, { time: parsedLabel }) : t('departure.other_set', locale)}
      </button>
    </div>
    {#if invalid}
      <p id={hintId} class="dch__hint" role="alert">{t('departure.format_hint', locale)}</p>
    {/if}
  </form>
</div>

<style>
  @layer components {
    .dch {
      display: grid;
      gap: var(--space-m);
      inline-size: var(--dch-inline, 100%);
      padding: var(--space-m);
      border: var(--line-hairline) solid var(--dialog-edge);
      border-radius: var(--radius-xl);
      background: var(--dialog-paper);
      color: var(--text-color);
      box-shadow: var(--box-shadow-3);
      color-scheme: normal;
    }

    .dch__rec {
      display: grid;
      gap: var(--space-s);
    }

    /* Data metadata eyebrows stay in Zerø Tour's margin voice (Rule 11). */
    .dch__eye {
      display: block;
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      font-weight: 500;
      letter-spacing: var(--mono-letter-spacing-loose);
      text-transform: uppercase;
      color: var(--text-muted);
      line-height: 1.3;
    }

    .dch__eye--when {
      font-variant-numeric: tabular-nums;
      color: var(--text-muted);
      white-space: nowrap;
    }

    /* Form field labels speak in sans (Rule 11, matching `.field__label`). */
    .dch__label {
      display: block;
      font-family: var(--font-sans);
      font-size: var(--text-xs);
      font-weight: 400;
      color: var(--text-muted);
      line-height: 1.35;
    }

    /* The proposal keeps its text on the same left axis as the eyebrow and
       field: a negative inline margin the size of its padding. */
    .dch__rec :global(.dch__pick) {
      inline-size: calc(100% + 2 * var(--space-s));
      margin-inline: calc(-1 * var(--space-s));
    }

    .dch__pick-hour {
      font-family: var(--font-display);
      font-size: var(--text-xl);
      font-weight: var(--phrase-place-weight);
      line-height: 1.1;
      letter-spacing: var(--heading-letter-spacing);
      font-variant-numeric: tabular-nums;
    }

    .dch__pick-why {
      font-size: var(--text-s);
      line-height: 1.35;
      color: var(--text-muted);
    }

    /* Editorial hairline time entry (ADR-139 p4). */
    .dch__form {
      display: grid;
      gap: var(--space-xs);
    }

    .dch__form--secondary {
      padding-block-start: var(--space-m);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }

    .dch__row {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      padding-block-end: var(--space-xs);
      border-block-end: var(--field-line-width) solid var(--field-line);
      transition:
        border-color var(--transition),
        box-shadow var(--transition);
    }

    .dch__row:hover {
      border-block-end-color: var(--field-line-hover);
    }

    .dch__row:focus-within {
      border-block-end-color: var(--field-line-focus);
      box-shadow: 0 var(--field-line-width) 0 var(--field-line-focus);
    }

    .dch__row--invalid,
    .dch__row--invalid:focus-within {
      border-block-end-color: var(--signal-error);
    }

    .dch__row--invalid:focus-within {
      box-shadow: 0 var(--field-line-width) 0 var(--signal-error);
    }

    /* Secondary input stays at body size (`--text-m`, floored to `--text-field-min`
       on touch to prevent iOS zoom) so the proposed hour is the sole headline. */
    .dch__time {
      flex: 1 1 0;
      min-inline-size: 0;
      min-block-size: var(--field-size);
      padding: 0;
      border: 0;
      border-radius: 0;
      background: transparent;
      color: var(--heading-color);
      font-family: var(--font-sans);
      font-size: max(var(--text-field-min), var(--text-m));
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      line-height: 1.25;
      color-scheme: normal;
    }

    /* Solo mode (no proposal): the time input itself takes Zerø Tour's serif voice. */
    .dch__time--lead {
      font-family: var(--font-display);
      font-size: var(--text-xl);
      font-weight: var(--phrase-place-weight);
      letter-spacing: var(--heading-letter-spacing);
      line-height: 1.15;
    }

    .dch__time:is(:hover, :focus, :focus-visible) {
      border: 0;
      outline: none;
      background: transparent;
    }

    /* Confirm button: transparent & quiet when empty (no dark hole in dark mode),
       solid ink the instant an hour parses. */
    .dch__submit {
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: var(--control-size-s);
      padding-block: var(--space-xs);
      padding-inline: 0;
      border: 0;
      border-radius: var(--btn-border-radius);
      background: transparent;
      color: var(--text-faint);
      font-family: inherit;
      font-size: var(--text-s);
      font-weight: var(--piece-act-weight);
      font-variant-numeric: tabular-nums;
      line-height: 1.25;
      white-space: nowrap;
      text-decoration: none;
      cursor: pointer;
      transition:
        background var(--transition),
        color var(--transition),
        padding var(--transition);
    }

    .dch__submit:hover:not(:disabled) {
      color: var(--text-muted);
    }

    .dch__submit--ready {
      padding-inline: var(--space-m);
      background: var(--fill-ink);
      color: var(--bg);
    }

    .dch__submit--ready:hover:not(:disabled) {
      background: var(--fill-ink-hover);
      color: var(--bg);
    }

    .dch__submit:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }

    .dch__submit:disabled {
      opacity: var(--disabled-opacity);
      cursor: default;
    }

    .dch__hint {
      margin: 0;
      font-size: var(--text-xs);
      line-height: 1.4;
      color: var(--signal-error);
    }
  }
</style>
