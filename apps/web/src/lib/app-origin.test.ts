import { describe, expect, it } from 'vitest';
import { appOrigin, DEFAULT_APP_ORIGIN } from './app-origin';
import { mailoutLinkOrigin } from './server/mailout';

describe('public links across the domain cutover', () => {
  it('uses the configured origin and normalizes its trailing slash', () => {
    expect(appOrigin({ PUBLIC_APP_ORIGIN: ' https://appzerotour.zerosense.studio/ ' }))
      .toBe('https://appzerotour.zerosense.studio');
    expect(appOrigin()).toBe(DEFAULT_APP_ORIGIN);
    expect(appOrigin({ PUBLIC_APP_ORIGIN: '' })).toBe(DEFAULT_APP_ORIGIN);
  });

  it('lets mailout override the public origin, then falls back to it', () => {
    const env = { PUBLIC_APP_ORIGIN: 'https://appzerotour.zerosense.studio/' };
    expect(mailoutLinkOrigin({ ...env, MAILOUT_LINK_ORIGIN: 'http://localhost:4173/' }))
      .toBe('http://localhost:4173');
    expect(mailoutLinkOrigin(env)).toBe('https://appzerotour.zerosense.studio');
    expect(mailoutLinkOrigin({})).toBe(DEFAULT_APP_ORIGIN);
  });
});
