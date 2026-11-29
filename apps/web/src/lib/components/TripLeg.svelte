<script lang="ts">
  /**
   * ONE LEG, ONE SHAPE (S3, revisión de usabilidad 28-11): the hour it
   * leaves, the mode in a word, «sitio → sitio» and «llega 9h40». The same
   * line in Hoy, the performance's trips, the trip's pase and the day opened
   * in the Planner: a trip is learnt once.
   *
   * The places, not the cities (`legRoute`): «Poblenou → Sants», never
   * «Barcelona → Barcelona». Each hour in its end's clock (the stage's zone,
   * else the trip's), on the house register (`hourMark`).
   *
   * It draws inline and inherits the host's ink; the faint parts take
   * `--leg-faint` (the host's faint ink: a dark piece passes its own). A host
   * with its own hour column (Hoy, the trip's list) passes `time={false}`.
   */
  import { dualTime, hourMark } from '$lib/datetime';
  import { t, type Locale } from '$lib/i18n';
  import { arrivesDaysLater, legRoute, type TravelStageRow } from '$lib/travel-stage';

  type Leg = Pick<TravelStageRow, 'mode' | 'from_city' | 'from_place' | 'to_city' | 'to_place' | 'depart_at' | 'arrive_at'> & {
    depart_tz?: string | null;
    arrive_tz?: string | null;
    /** The arrival is the trip's estimate, not a written hour (ADR-296): «llega hacia las 12h40». */
    arrive_estimated?: boolean;
  };

  interface Props {
    leg: Leg;
    /** The trip's clock: what an end without a zone of its own means. */
    tz: string | null;
    viewerTz: string;
    locale: Locale;
    /** Draw the departure hour in front (false when the host has a column). */
    time?: boolean;
  }

  let { leg, tz, viewerTz, locale, time = true }: Props = $props();

  /** «9h40», never «09h40» (S4's register). */
  const hour = (iso: string, zone: string | null | undefined) => hourMark(dualTime(iso, zone || tz, viewerTz).primary).replace(/^0(\d)/, '$1');
  let route = $derived(legRoute(leg));
  let departs = $derived(leg.depart_at ? hour(leg.depart_at, leg.depart_tz) : null);
  let arrives = $derived(
    leg.arrive_at ? t(leg.arrive_estimated ? 'departure.arrives_about' : 'ahora.arrives', locale, { time: hour(leg.arrive_at, leg.arrive_tz) }) : null,
  );
  /** «llega 7h +1»: it lands another day (review 5). */
  let later = $derived(arrivesDaysLater(leg, tz || viewerTz));
</script>

<span class="leg" data-mode={leg.mode} data-testid="trip-leg"
  >{#if time && departs}<span class="leg__at">{departs}</span>{/if}<span class="leg__mode">{t(`planner.mode_${leg.mode}`, locale)}</span
  >{#if route}<span class="leg__route">{route}</span>{/if}{#if arrives}<span class="leg__arr">{arrives}{#if later > 0}<sup class="leg__plus" title={t('planner.ro_next_day', locale)}>+{later}</sup>{/if}</span>{/if}</span
>

<style>
  @layer components {
    .leg {
      display: inline;
      overflow-wrap: anywhere;
    }
    .leg > * + * {
      margin-inline-start: var(--space-xs);
    }
    .leg__at {
      font-variant-numeric: tabular-nums;
    }
    /* The mode is a word of the house register, the list's (`.hours__k`). */
    .leg__mode {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-xl);
      text-transform: uppercase;
      color: var(--leg-faint, var(--text-faint));
    }
    .leg__arr {
      color: var(--leg-faint, var(--text-faint));
      white-space: nowrap;
    }
    .leg__plus {
      margin-inline-start: var(--space-2xs);
    }
    .leg__arr::before {
      content: '· ';
    }
  }
</style>
