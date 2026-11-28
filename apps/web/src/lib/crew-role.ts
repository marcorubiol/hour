/**
 * A crew or cast role in words (usabilidad 28-11, H13): the role is free
 * text, and the fixtures and many companies write English slugs
 * («stage_manager», «lighting»). A known slug speaks the locale; anything
 * else is shown as typed, its underscores as spaces.
 */
import { t, type Locale } from './i18n';

export function crewRoleWord(role: string | null | undefined, locale: Locale): string {
  const raw = (role ?? '').trim();
  if (!raw) return '';
  const key = `crew.role_${raw.toLowerCase().replace(/[\s-]+/g, '_')}`;
  const word = t(key, locale);
  return word === key ? raw.replace(/_/g, ' ') : word;
}
