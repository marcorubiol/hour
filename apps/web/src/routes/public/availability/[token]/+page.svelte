<script lang="ts">
  /**
   * Disponibilidad compartida (tarea 200): la página detrás del enlace
   * personal. Sin cuenta ni shell: el token es el permiso y la RPC ya ha
   * quitado todo lo que no sea «ocupado» o «libre» (y la ciudad, si el dueño
   * la comparte). Un mes cada vez, con flechas dentro de la ventana, y los
   * próximos tramos libres arriba, que es lo que viene a buscar quien abre.
   *
   * Ocupado no se dice solo con color: el día lleva una trama, una palabra
   * (o su ciudad) y su nombre accesible entero («5 de diciembre: ocupado ·
   * Sevilla»).
   */

  import { page } from '$app/state';
  import { createQuery } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import RecordState from '$lib/components/RecordState.svelte';
  import Button from '$lib/components/Button.svelte';
  import { ApiError } from '$lib/api';
  import { loadFailKind } from '$lib/load-fail';
  import { docTitle } from '$lib/doc-title';
  import { appLocale, LOCALE_TAG, t } from '$lib/i18n';
  import { dayMonth, dayMonthLong, dayMonthYear, weekdayLabels } from '$lib/datetime';
  import { formatMonthLabel } from '$lib/month-events';
  import {
    canShift,
    clampMonth,
    formatRange,
    freeStretches,
    initialMonth,
    monthGrid,
    statusLabel,
    type DayCell,
    type PublicAvailability,
    type YearMonth,
  } from '$lib/availability-share';

  type Response = { availability: PublicAvailability };

  /** An anonymous reader: the browser's language if Zerø Tour speaks it. */
  const locale = appLocale();
  const tag = LOCALE_TAG[locale];

  let token = $derived(page.params.token ?? '');

  async function fetchPublic(url: string, signal: AbortSignal): Promise<Response> {
    const res = await fetch(url, { signal, referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new ApiError(res.status, `Error ${res.status}`);
    return (await res.json()) as Response;
  }

  const queryOptions = ownedStore(() => {
    const k = token;
    return {
      queryKey: ['public-availability', k] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchPublic(`/api/public/availability/${encodeURIComponent(k)}`, signal),
      retry: false,
    };
  });
  const query = createQuery(queryOptions);

  let data = $derived($query.data?.availability ?? null);
  let loading = $derived($query.isPending);
  let gone = $derived($query.isError && !data && loadFailKind($query.error) === 'missing');

  /** The reader's today, as a calendar day. */
  const today = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  let picked = $state<YearMonth | null>(null);
  // Otro enlace, otra ventana: el mes elegido en el anterior no vale aquí.
  $effect(() => {
    void token;
    picked = null;
  });
  // Y aunque quede uno, nunca fuera de [from, to].
  let shown = $derived<YearMonth | null>(
    data
      ? clampMonth(picked ?? initialMonth(data.from, data.to, today), 0, data.from, data.to)
      : null,
  );
  let weeks = $derived(data && shown ? monthGrid(shown, data, today) : []);
  let stretches = $derived(data ? freeStretches(data, today, 1).slice(0, 3) : []);
  const weekdays = weekdayLabels(tag);

  const words = () => ({
    busy: t('availability_share.busy', locale),
    free: t('availability_share.free', locale),
    out: t('availability_share.unknown', locale),
  });

  function go(delta: number) {
    if (!data || !shown) return;
    picked = clampMonth(shown, delta, data.from, data.to);
  }

  function cellName(c: DayCell): string {
    return `${dayMonthLong(c.date, tag)}: ${statusLabel(c.status, c.city, words())}`;
  }

  function stretchDays(n: number): string {
    return n === 1
      ? t('availability_share.days_one', locale)
      : t('availability_share.days_many', locale, { n });
  }

  let title = $derived(
    data?.owner_name
      ? t('availability_share.public_title', locale, { name: data.owner_name })
      : t('availability_share.public_title_anon', locale),
  );
</script>

<svelte:head>
  <title>{docTitle(data ? title : t('availability_share.public_title_anon', locale))}</title>
  <meta name="robots" content="noindex" />
  <meta name="referrer" content="no-referrer" />
</svelte:head>

<main class="pav" data-testid="public-availability">
  {#if gone}
    <div class="pav__gone">
      <h1>{t('availability_share.gone_title', locale)}</h1>
      <p>{t('availability_share.gone_body', locale)}</p>
    </div>
  {:else if loading || ($query.isError && !data)}
    <RecordState
      {loading}
      error={$query.error}
      missingText={t('availability_share.gone_title', locale)}
      failedText={t('availability_share.load_error', locale)}
      onretry={() => void $query.refetch()}
      {locale}
    />
  {:else if data && shown}
    <header class="pav__head">
      <p class="eyebrow">{t('availability_share.eyebrow', locale)}</p>
      <h1 class="pav__title">{title}</h1>
      <p class="pav__lead">
        {t('availability_share.public_lead', locale, { date: dayMonthYear(data.to, tag) })}
      </p>
    </header>

    <section class="pav__free" aria-labelledby="pav-free">
      <h2 id="pav-free" class="pav__kicker">{t('availability_share.next_free', locale)}</h2>
      {#if stretches.length > 0}
        <ul class="pav__stretches">
          {#each stretches as s (s.start)}
            <li>
              <span class="pav__range">{formatRange(s.start, s.end, (iso) => dayMonth(iso, tag))}</span>
              <span class="pav__count">{stretchDays(s.days)}</span>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="pav__none">{t('availability_share.no_free', locale)}</p>
      {/if}
    </section>

    <section class="pav__month" aria-labelledby="pav-month">
      <div class="pav__nav">
        <Button
          variant="quiet"
          size="xs"
          label={t('availability_share.prev_month', locale)}
          disabled={!canShift(shown, -1, data.from, data.to)}
          onclick={() => go(-1)}
        >
          ‹
        </Button>
        <h2 id="pav-month" class="pav__month-name" aria-live="polite">
          {formatMonthLabel(shown.year, shown.month, tag)}
        </h2>
        <Button
          variant="quiet"
          size="xs"
          label={t('availability_share.next_month', locale)}
          disabled={!canShift(shown, 1, data.from, data.to)}
          onclick={() => go(1)}
        >
          ›
        </Button>
      </div>

      <table class="pav__grid">
        <thead>
          <tr>
            {#each weekdays as w (w)}
              <th scope="col" abbr={w}>{w}</th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each weeks as week (week[0]!.date)}
            <tr>
              {#each week as c (c.date)}
                {#if c.inMonth}
                  <td
                    class="pav__day"
                    class:is-busy={c.status === 'busy'}
                    class:is-out={c.status === 'out'}
                    class:is-past={c.past}
                    class:is-today={c.date === today}
                    aria-label={cellName(c)}
                    data-status={c.status}
                  >
                    <span class="pav__num" aria-hidden="true">{c.day}</span>
                    {#if c.status === 'busy'}
                      <span class="pav__word" aria-hidden="true">{c.city ?? t('availability_share.busy_short', locale)}</span>
                    {/if}
                  </td>
                {:else}
                  <td class="pav__day is-pad" aria-hidden="true"></td>
                {/if}
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>

      <ul class="pav__legend" aria-label={t('availability_share.legend', locale)}>
        <li><span class="pav__swatch is-busy" aria-hidden="true"></span>{t('availability_share.busy', locale)}</li>
        <li><span class="pav__swatch" aria-hidden="true"></span>{t('availability_share.free', locale)}</li>
      </ul>
    </section>

    <p class="pav__foot">
      {data.show_city ? t('availability_share.privacy_city', locale) : t('availability_share.privacy', locale)}
    </p>
  {/if}
</main>

<style>
  @layer components {
    .pav {
      display: flex;
      flex-direction: column;
      gap: var(--space-l);
      max-inline-size: 34rem;
      margin-inline: auto;
      padding: var(--space-l) var(--space-m) var(--space-xxl);
    }

    .pav__gone {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      padding-block: var(--space-xxl);
      text-align: center;
    }
    .pav__gone h1,
    .pav__title {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--text-xxl);
      font-weight: 400;
      color: var(--text-color);
      text-wrap: balance;
    }
    .pav__gone p,
    .pav__lead {
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }

    .pav__head {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }

    .pav__kicker {
      margin: 0 0 var(--space-xs);
      font-size: var(--text-s);
      font-weight: 500;
      color: var(--text-color);
    }

    .pav__stretches {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .pav__stretches li {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-s);
      padding-block: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      font-size: var(--text-m);
      color: var(--text-color);
    }
    .pav__count,
    .pav__none {
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }

    .pav__nav {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      margin-block-end: var(--space-s);
    }
    .pav__month-name {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--text-l);
      font-weight: 400;
      color: var(--text-color);
      text-transform: capitalize;
    }

    .pav__grid {
      /* El hueco exterior del border-spacing sale por los dos lados: el
         ancho lo compensa entero y la tabla queda centrada, con las celdas
         de los bordes alineadas con el texto. */
      inline-size: calc(100% + var(--space-xs) * 2);
      table-layout: fixed;
      border-collapse: separate;
      border-spacing: var(--space-xs);
      margin-inline: calc(var(--space-xs) * -1);
    }
    .pav__grid th {
      padding-block-end: var(--space-xs);
      font-size: var(--text-xs);
      font-weight: 500;
      letter-spacing: var(--tracking-s);
      text-transform: uppercase;
      color: var(--text-faint);
      text-align: center;
    }

    .pav__day {
      block-size: 3.25rem;
      padding: var(--space-xs);
      vertical-align: top;
      border-radius: var(--radius-s);
      border: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-ultra-light);
      overflow: hidden;
    }
    .pav__day.is-pad {
      border-color: transparent;
      background: transparent;
    }
    .pav__day.is-busy {
      border-color: var(--border-color-dark);
      background:
        repeating-linear-gradient(-45deg, var(--gap-hatch) 0 1px, transparent 1px 6px) /* material */,
        var(--bg-box-hover);
    }
    .pav__day.is-out {
      border-style: dashed;
      background: transparent;
    }
    .pav__day.is-past {
      opacity: 0.45;
    }
    .pav__day.is-today .pav__num {
      font-weight: var(--today-weight);
      color: var(--today-ink);
    }

    .pav__num {
      display: block;
      font-size: var(--text-s);
      color: var(--text-color);
      font-variant-numeric: tabular-nums;
    }
    .pav__day.is-out .pav__num {
      color: var(--text-faint);
    }
    .pav__word {
      display: block;
      margin-block-start: var(--space-xs);
      font-size: var(--text-xs);
      color: var(--text-color);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .pav__legend {
      display: flex;
      gap: var(--space-m);
      margin: var(--space-s) 0 0;
      padding: 0;
      list-style: none;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .pav__legend li {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
    }
    .pav__swatch {
      inline-size: 1rem;
      block-size: 1rem;
      border-radius: var(--radius-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-ultra-light);
    }
    .pav__swatch.is-busy {
      border-color: var(--border-color-dark);
      background:
        repeating-linear-gradient(-45deg, var(--gap-hatch) 0 1px, transparent 1px 6px) /* material */,
        var(--bg-box-hover);
    }

    .pav__foot {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--text-faint);
      line-height: 1.5;
    }

    @media (min-width: 48rem) {
      .pav__day {
        block-size: 4.25rem;
      }
    }
  }
</style>
