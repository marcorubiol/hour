import { describe, expect, test } from 'vitest';
import { scrubPoints, scrubSentryEvent, scrubTransaction } from './sentry-scrub';

describe('a transaction carries timings, not who or what (ADR-157)', () => {
  test('the page URL becomes the route; span URLs lose queries, ids and slugs', () => {
    const event = scrubTransaction({
      transaction: '/h/[workspace]/project/[slug]',
      request: { url: 'https://hour.zerosense.studio/h/muk-cia/project/obra?x=1', query_string: 'x=1' },
      contexts: { trace: { data: { 'url.full': 'https://hour.zerosense.studio/h/muk-cia', 'lcp.url': '/u/x.png', 'sentry.op': 'pageload' } } },
      spans: [
        { op: 'http.client', description: 'GET /api/team?workspace_ids=019e0bb1-8541', data: { url: '/api/team?workspace_ids=019e0bb1', 'http.query': '?workspace_ids=019e' } },
        { op: 'http.client', description: 'GET https://hour.zerosense.studio/api/persons/anouk-xyz/notes/7' },
        { op: 'http.client', description: 'GET /api/conversations/overview' },
        { op: 'resource.script', description: 'https://hour.zerosense.studio/_app/immutable/chunks/Ab12.js' },
        { op: 'resource.link', description: 'https://fonts.googleapis.com/css2?family=Inter' },
        { op: 'navigation', description: '/h/muk-cia/project/obra' },
        { op: 'mark', description: 'sentry-tracing-init' },
      ],
    });
    expect(event.request).toEqual({ url: '/h/[workspace]/project/[slug]' });
    expect(event.spans!.map((s) => s.description)).toEqual([
      'GET /api/team',
      'GET /api/persons/*',
      'GET /api/conversations/*',
      '/_app/immutable/chunks/Ab12.js',
      '/*',
      '/h/[workspace]/project/[slug]',
      'sentry-tracing-init',
    ]);
    expect(event.spans![0].data).toEqual({});
    expect(event.contexts!.trace!.data).toEqual({ 'sentry.op': 'pageload' });
  });
});

describe('capability tokens in URLs never reach an event', () => {
  test('the audience confirmation (/c/) and the unsubscribe page (/u/) lose their token', () => {
    const event = scrubSentryEvent({
      request: { url: `https://hour.zerosense.studio/c/${'b'.repeat(64)}` },
      breadcrumbs: [{ data: { url: `/u/${'a'.repeat(48)}` } }],
    });
    expect(event.request!.url).toBe('https://hour.zerosense.studio/c/[token]');
    expect(event.breadcrumbs![0].data!.url).toBe('/u/[token]');
  });
});

describe('the phone point never reaches Sentry (ADR-296)', () => {
  test('drops a maps provider query and any lat,lng pair', () => {
    const e = scrubSentryEvent({
      breadcrumbs: [
        { data: { url: 'https://api.tomtom.com/routing/1/calculateRoute/41.64880,-0.88910:41.39000,2.17000/json?key=abc&traffic=true' } },
        { data: { url: 'https://api.geoapify.com/v2/places?filter=circle:-0.8891,41.6488,1500&apiKey=x' } },
      ],
      exception: { values: [{ value: 'geoapify 400: bad bias 41.6488,-0.8891' }] },
    } as Parameters<typeof scrubSentryEvent>[0] & { exception: unknown });
    const all = JSON.stringify(e);
    expect(all).not.toMatch(/41\.64|0\.889/);
    expect(scrubPoints('at 41.6488, -0.8891 now')).toBe('at [point] now');
  });
});
