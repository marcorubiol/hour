<script lang="ts">
  /**
   * «Llego tarde» on the technician's own sheet (121 B, ADR-183). Only on a
   * personal link, and the button only on the day (the base says `open`). It
   * never changes a time: it warns production, who sees it on Hoy and in the
   * bolo group, and may move the time themselves.
   *
   * Three states, as the sketch: the button (with «Llamar» and «Cómo
   * llegar», a thumb's width); the form (minutes, «No sé» valid, an optional
   * line, who receives it by name, ADR-177 § 6); after, the notice stays on
   * top with its state («Núria lo ha visto») and «Cambiar», which sends again.
   *
   * IN THE APP TOO (H3, ADR-270): Hoy's piece mounts the same piece with the
   * performance instead of a token (`AppLate`). When production warns, it
   * goes to the rest of who goes. Neon: the new hour, no alarm («Llegas
   * hacia las 17:20»), and a way out besides the app, WhatsApp with the
   * words written and «Llamar», because nobody reads mail in the van.
   */

  import Button from '$lib/components/Button.svelte';
  import Pill from '$lib/components/Pill.svelte';
  import Textarea from '$lib/components/Textarea.svelte';
  import { dualTime, viewerTimeZone } from '$lib/datetime';
  import { t, type Locale } from '$lib/i18n';
  import { mutateJSON } from '$lib/api';
  import { queueableMutateJSON } from '$lib/offline';
  import { addToast } from '$lib/components/Toast.svelte';
  import { telHref } from '$lib/ahora';
  import {
    LATE_MINUTES,
    LATE_NOTE_MAX,
    lateEta,
    lateMomentWord,
    nextMilestone,
    whatsappHref,
    type AppLate,
    type LateMilestone,
    type PublicLate,
    type PublicLateNotice,
  } from '$lib/roadsheet-late';

  interface Props {
    /** The public sheet's personal link… */
    token?: string | null;
    /** …or, in the app, the performance (the session is the capability). */
    performanceId?: string | null;
    late: PublicLate | AppLate;
    /** The sheet's running order: the moment the notice is about is the next one. */
    moments: readonly LateMilestone[];
    venueTz: string | null;
    locale: Locale;
    /** After sending: read the sheet again (state, «visto»). */
    onsent: () => void;
    /** The screen's clock (Hoy's minute tick): the moment ahead is read on it. */
    now?: Date | null;
  }

  let { token = null, performanceId = null, late, moments, venueTz, locale, onsent, now = null }: Props = $props();

  let app = $derived('production' in late ? late : null);

  const viewerTz = viewerTimeZone();
  const clock = (iso: string) => dualTime(iso, venueTz, viewerTz).primary;

  let open = $state(false);
  let minutes = $state<number | null>(null);
  let note = $state('');
  let sending = $state(false);
  let withdrawing = $state(false);
  let failed = $state<string | null>(null);
  /** What this page just sent, before the sheet is read again. */
  let sent = $state<PublicLateNotice | null>(null);
  /** Optimistic hide right after withdrawing, until `late.last` refreshes to null. */
  let withdrawnId = $state<string | null>(null);

  let last = $derived.by(() => {
    const cur = sent ?? late.last;
    if (!cur) return null;
    const key = cur.id ?? cur.created_at;
    return withdrawnId !== null && withdrawnId === key ? null : cur;
  });
  let milestone = $derived(nextMilestone(moments, now ?? new Date()));
  let eta = $derived(lateEta(milestone?.at, minutes));

  function recipientsLine(): string {
    const names = late.recipients;
    const team = app?.production;
    if (names.length === 0) return t(team ? 'late.recipients_team_none' : 'late.recipients_none', locale);
    if (names.length === 1) return t(team ? 'late.recipients_team_one' : 'late.recipients_one', locale, { names: names[0]! });
    const list = `${names.slice(0, -1).join(', ')} ${t('late.and', locale)} ${names[names.length - 1]}`;
    return t(team ? 'late.recipients_team' : 'late.recipients', locale, { names: list });
  }

  /** What WhatsApp carries: the new hour of the moment the notice is about (its own, never the next one's), not an alarm. */
  function waText(m: number | null, ms: LateMilestone | null | undefined): string {
    const e = lateEta(ms?.at, m);
    if (ms && e)
      return t(m === 45 ? 'late.wa_eta_more' : 'late.wa_eta', locale, { time: clock(e), moment: lateMomentWord(ms, locale), at: clock(ms.at) });
    if (ms) return t('late.wa_moment', locale, { moment: lateMomentWord(ms, locale), at: clock(ms.at) });
    return t('late.wa_plain', locale);
  }
  const waHref = (m: number | null, ms: LateMilestone | null | undefined) => (app ? whatsappHref(app.call?.phone, waText(m, ms)) : null);

  function start() {
    open = true;
    failed = null;
    minutes = null;
    note = '';
  }

  async function send() {
    if (sending) return;
    sending = true;
    failed = null;
    try {
      const payload = { minutes, note: note.trim() || null };
      if (performanceId) {
        const res = await queueableMutateJSON<{ notice: PublicLateNotice }>(
          'POST',
          `/api/performances/${performanceId}/late`,
          payload,
        ).catch((err: unknown) => {
          const status = (err as { status?: number })?.status;
          failed = status === 429 ? 'late.error_limit' : status === 400 ? 'late.error_day' : 'late.error';
          return null;
        });
        if (!res) return;
        if (res.queued) {
          addToast({ tone: 'info', message: t('offline.queued_toast', locale) });
          open = false;
          return;
        }
        if (!res.data) return;
        sent = res.data.notice;
      } else {
        const res = await fetch(`/api/public/roadsheet/${encodeURIComponent(token ?? '')}/late`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          failed = res.status === 429 ? 'late.error_limit' : res.status === 400 ? 'late.error_day' : 'late.error';
          return;
        }
        const body = (await res.json()) as { notice: PublicLateNotice };
        sent = body.notice;
      }
      withdrawnId = null;
      open = false;
      onsent();
    } catch {
      failed = 'late.error';
    } finally {
      sending = false;
    }
  }

  async function withdraw() {
    if (withdrawing || !last) return;
    withdrawing = true;
    failed = null;
    const target = last;
    try {
      if (performanceId && target.id) {
        const ok = await mutateJSON('POST', `/api/late-notices/${encodeURIComponent(target.id)}/withdraw`, {})
          .then(() => true)
          .catch(() => false);
        if (!ok) {
          failed = 'late.withdraw_failed';
          return;
        }
      } else if (token) {
        const res = await fetch(`/api/public/roadsheet/${encodeURIComponent(token)}/late/withdraw`, {
          method: 'POST',
        });
        if (!res.ok) {
          failed = 'late.withdraw_failed';
          return;
        }
      } else {
        return;
      }
      withdrawnId = target.id ?? target.created_at;
      sent = null;
      onsent();
    } catch {
      failed = 'late.withdraw_failed';
    } finally {
      withdrawing = false;
    }
  }
</script>

<!-- Out of the app (Neon): WhatsApp with the words written, and a call. -->
{#snippet outs(m: number | null, ms: LateMilestone | null | undefined)}
  {#if app}
    <p class="late__outs">
      <a class="late__out" href={waHref(m, ms)} target="_blank" rel="noopener" data-testid="late-whatsapp">{t('late.whatsapp', locale)}</a>
      {#if app.call?.phone}<a class="late__out" href={telHref(app.call.phone)}
          >{app.call.name ? t('ahora.call_aria', locale, { name: app.call.name.split(' ')[0] }) : t('late.call', locale)}</a
        >{/if}
    </p>
  {/if}
{/snippet}

<section class="late" aria-label={t('late.button', locale)} data-testid="roadsheet-late">
  {#if open}
    <form
      class="late__form"
      onsubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <fieldset class="late__minutes">
        <legend>{t('late.how_late', locale)}</legend>
        <div class="late__chips">
          {#each LATE_MINUTES as m (m)}
            <Pill size="sm" active={minutes === m} ariaPressed={minutes === m} onclick={() => (minutes = m)}>
              {m === 45 ? t('late.minutes_45_short', locale) : String(m)}
            </Pill>
          {/each}
          <Pill size="sm" active={minutes === null} ariaPressed={minutes === null} onclick={() => (minutes = null)}>
            {t('late.dont_know', locale)}
          </Pill>
        </div>
      </fieldset>
      {#if milestone}
        <p class="late__eta" data-testid="roadsheet-late-eta">
          {eta
            ? t(minutes === 45 ? 'late.eta_more' : 'late.eta', locale, { time: clock(eta), moment: lateMomentWord(milestone, locale), at: clock(milestone.at) })
            : t('late.to_moment', locale, { moment: lateMomentWord(milestone, locale), at: clock(milestone.at) })}
        </p>
      {/if}
      <Textarea
        label={t('late.note_label', locale)}
        bind:value={note}
        rows={2}
        maxlength={LATE_NOTE_MAX}
        counter
      />
      <p class="late__who">{recipientsLine()} {t('late.no_time_change', locale)}</p>
      {#if failed}<p class="late__fail" role="alert">{t(failed, locale)}</p>{/if}
      <div class="late__acts">
        <Button type="submit" loading={sending}>{t(app?.production ? 'late.send_team' : 'late.send', locale)}</Button>
        <Button variant="quiet" onclick={() => (open = false)}>{t('create.cancel', locale)}</Button>
      </div>
      {@render outs(minutes, milestone)}
    </form>
  {:else if last}
    <div class="late__state" role="status" data-testid="roadsheet-late-state">
      <p>
        <strong>{t('late.sent', locale, { time: clock(last.created_at) })}</strong>
        {#if lateEta(last.milestone?.at, last.minutes)}
          {t(last.minutes === 45 ? 'late.sent_eta_more' : 'late.sent_eta', locale, { time: clock(lateEta(last.milestone?.at, last.minutes)!) })}
        {/if}
      </p>
      <p class="late__seen">
        {last.seen_at
          ? last.seen_by
            ? t('late.seen', locale, { name: last.seen_by })
            : t('late.seen_someone', locale)
          : t('late.not_seen', locale)}
      </p>
      {#if failed}<p class="late__fail" role="alert">{t(failed, locale)}</p>{/if}
      {#if late.open}
        <div class="late__acts" data-testid="roadsheet-late-acts">
          <Button size="xs" variant="secondary" onclick={start}>{t('late.change', locale)}</Button>
          {#if token || (performanceId && last.id)}
            <Button size="xs" variant="quiet" loading={withdrawing} onclick={withdraw}>
              {t('late.withdraw', locale)}
            </Button>
          {/if}
        </div>
      {/if}
      {@render outs(last.minutes, last.milestone)}
    </div>
  {:else if late.open}
    <button type="button" class="late__go" onclick={start} data-testid="roadsheet-late-button">
      {t('late.button', locale)}
    </button>
  {/if}
</section>

<style>
  @layer components {
    .late {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      padding: 0;
    }

    /* The thumb's act, neutral (ADR-224: amber is for what is urgent, and
       the read pass has nothing urgent on it): a line, at the radius of buttons. */
    .late__go {
      min-block-size: var(--touch-target);
      padding: var(--space-xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--btn-border-radius);
      background: none;
      /* The ink it sits on: the sheet's, or Hoy's filled piece (H3). */
      color: inherit;
      border-color: color-mix(in oklch, currentColor 40%, transparent);
      font-size: var(--text-m);
      font-weight: 500;
      cursor: pointer;
    }

    .late__go:hover {
      border-color: currentColor;
    }

    /* The minutes at the thumb in the van (44 px on a touch screen). */
    .late__chips :global(.pill) {
      min-block-size: var(--touch-target);
      min-inline-size: var(--touch-target);
      justify-content: center;
    }

    .late__outs {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-s);
      margin: 0;
    }
    .late__out {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--touch-target);
      padding: var(--space-2xs) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius);
      color: var(--text-color);
      text-decoration: none;
    }
    .late__out:hover {
      background: var(--bg-hover);
      text-decoration: none;
    }

    .late__form,
    .late__state {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      padding: var(--space-m);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
      background: var(--bg-ultra-light);
      color: var(--text-color);
      font-size: var(--text-s);
    }

    /* The note is a box you can see on the white form (review M8). */
    .late__form :global(.field__control) {
      padding-inline: var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-m);
      background: var(--bg);
    }

    .late__minutes {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      border: 0;
      padding: 0;
      margin: 0;
    }

    .late__minutes legend {
      padding: 0;
      margin-block-end: var(--space-xs);
      font-weight: var(--today-weight);
    }

    .late__chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
    }

    .late__who,
    .late__seen {
      font-size: var(--text-xs);
    }

    .late__fail {
      font-size: var(--text-xs);
      color: var(--signal-error-strong);
    }

    .late__acts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-s);
      align-items: center;
    }

    .late__state :global(.btn--xs) {
      align-self: flex-start;
    }

    @media print {
      .late {
        display: none;
      }
    }
  }
</style>
