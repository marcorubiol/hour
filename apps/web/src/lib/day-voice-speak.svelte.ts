/**
 * OÍR EL DÍA, THE VOICE (tarea 215). Hoy's piece leaves here the sentences of
 * the day (`dayVoice`) and the mark beside Calm reads them with the
 * browser's `speechSynthesis`, in the app's language. Leaving Hoy clears
 * them, and the mark goes and stops speaking. No network, no AI: the voices
 * are the device's.
 */
import { LOCALE_TAG, type Locale } from '$lib/i18n';

class Heard {
  /** The sentences Hoy would say now; null outside Hoy. */
  lines = $state.raw<readonly string[] | null>(null);
  locale = $state<Locale>('es');
}
export const heard = new Heard();

/**
 * The voice of the app's language: its exact tag first («es-ES»), else the
 * same language («es-MX»), the device's own and default ones before others.
 * Null when the device has none of that language: the utterance still says
 * its `lang` and the browser picks.
 */
export function voiceFor<V extends Pick<SpeechSynthesisVoice, 'lang' | 'default' | 'localService'>>(voices: readonly V[], locale: Locale): V | null {
  const tag = LOCALE_TAG[locale].toLowerCase();
  const lang = (v: V) => v.lang.replace('_', '-').toLowerCase();
  const rank = (v: V) => (lang(v) === tag ? 0 : 2) + (v.localService ? 0 : 1) - (v.default ? 0.5 : 0);
  const same = voices.filter((v) => lang(v) === tag || lang(v).split('-')[0] === locale);
  return same.sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
