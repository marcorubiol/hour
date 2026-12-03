<script lang="ts">
  /**
   * OÍR EL DÍA (tarea 215): beside Calm, in its two homes (the phone's top
   * bar, the desktop rail), only while Hoy has a day to say (`heard`). One
   * touch says the day's three sentences in the app's language; another
   * stops it. It stops too on leaving Hoy and when the page is hidden. A
   * browser without `speechSynthesis` or without any voice draws nothing.
   * Its box is Calm's (`--calm-size`, `--calm-radius`): a circle of its height.
   */
  import { LOCALE_TAG, t } from '$lib/i18n';
  import { voiceText } from '$lib/day-voice';
  import { heard, voiceFor } from '$lib/day-voice-speak.svelte';

  let synth = $state<SpeechSynthesis | null>(null);
  let voices = $state.raw<SpeechSynthesisVoice[]>([]);
  let speaking = $state(false);
  let current: SpeechSynthesisUtterance | null = null;

  function stop() {
    if (!current) return;
    current = null;
    speaking = false;
    synth?.cancel();
  }

  function toggle() {
    const lines = heard.lines;
    if (!synth || !lines?.length) return;
    if (current) return stop();
    const u = new SpeechSynthesisUtterance(voiceText(lines));
    u.lang = LOCALE_TAG[heard.locale];
    const v = voiceFor(voices, heard.locale);
    if (v) u.voice = v;
    u.onend = u.onerror = () => {
      if (current !== u) return;
      current = null;
      speaking = false;
    };
    synth.cancel();
    current = u;
    speaking = true;
    synth.speak(u);
  }

  $effect(() => {
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return;
    const s = window.speechSynthesis;
    synth = s;
    const load = () => (voices = s.getVoices());
    load();
    s.addEventListener?.('voiceschanged', load);
    const hidden = () => {
      if (document.visibilityState === 'hidden') stop();
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', stop);
    return () => {
      s.removeEventListener?.('voiceschanged', load);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', stop);
      stop();
    };
  });

  // Leaving Hoy: nothing to say, and what was being said stops.
  $effect(() => {
    if (!heard.lines) stop();
  });

  let label = $derived(t(speaking ? 'oir.stop' : 'oir.act', heard.locale));
</script>

{#if synth && voices.length > 0 && heard.lines?.length}
  <button type="button" class="hearmark" aria-pressed={speaking} aria-label={label} title={label} data-testid="hear-day" onclick={toggle}
    >{#if speaking}<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor" /></svg
      >{:else}<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
        ><path d="M2.5 6v4h2.5l3.5 3V3L5 6H2.5Z" /><path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.5a6.3 6.3 0 0 1 0 9" /></svg
      >{/if}</button
  >
{/if}

<style>
  .hearmark {
    position: relative;
    display: inline-grid;
    place-items: center;
    flex: none;
    block-size: var(--calm-size, var(--control-size-s));
    inline-size: var(--calm-size, var(--control-size-s));
    padding: 0;
    border: var(--line-hairline) solid var(--border-color-dark);
    border-radius: var(--radius-circle);
    background: none;
    color: var(--text-muted);
    cursor: pointer;
    transition:
      color var(--transition),
      background var(--transition),
      border-color var(--transition);
  }
  /* The finger's target grows past the drawn box, never the box (CalmMark). */
  .hearmark::before {
    content: '';
    position: absolute;
    inset: min(0px, calc((100% - var(--touch-target)) / 2));
  }
  @media (hover: hover) {
    .hearmark:hover {
      color: var(--text-color);
      border-color: var(--text-muted);
    }
  }
  .hearmark[aria-pressed='true'] {
    background: var(--heading-color);
    border-color: var(--heading-color);
    color: var(--bg);
  }
</style>
