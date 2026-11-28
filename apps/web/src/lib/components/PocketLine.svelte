<script lang="ts">
  /**
   * THE POCKET'S QUIET WORD (G5, ADR-292) on a record: with a network and the
   * device keeping answers, «Guardado para sin red»; without one, «Sin red ·
   * lo guardado a las 8h30» (when the record's answer arrived). Never amber:
   * without a network nothing is wrong, the page is what was kept.
   */
  import { dualTime, hourMark, localeDayMonth, viewerTimeZone } from '$lib/datetime';
  import { t, type Locale } from '$lib/i18n';
  import { deviceCacheActive } from '$lib/offline/query-cache';
  import { dayKeyInTz } from '$lib/planner';

  interface Props {
    /** When the record's answer arrived (ms), 0 when never. */
    updatedAt: number;
    locale: Locale;
    testid?: string;
  }

  let { updatedAt, locale, testid = 'record-pocket' }: Props = $props();
  const viewerTz = viewerTimeZone();

  let online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);
  $effect(() => {
    const on = () => (online = true);
    const off = () => (online = false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  });

  let line = $derived.by(() => {
    if (!updatedAt) return '';
    if (online) return deviceCacheActive() ? t('pocket.saved', locale) : '';
    const iso = new Date(updatedAt).toISOString();
    const time = hourMark(dualTime(iso, null, viewerTz).primary).replace(/^0(\d)/, '$1');
    const d = dayKeyInTz(iso, viewerTz);
    const today = dayKeyInTz(new Date().toISOString(), viewerTz);
    return d === today ? t('pocket.offline', locale, { time }) : t('pocket.offline_day', locale, { day: localeDayMonth(d, locale), time });
  });
</script>

{#if line}<p class="pocket-line" data-testid={testid}>{line}</p>{/if}

<style>
  @layer components {
    .pocket-line {
      margin: 0 0 var(--space-xs);
      font-size: var(--text-xs);
      color: var(--text-faint);
    }
  }
</style>
