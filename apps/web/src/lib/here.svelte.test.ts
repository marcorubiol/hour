import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('$app/environment', () => ({ browser: true }));

import { Here } from './here.svelte';

/** A Permissions API stand-in whose state the test changes. */
function fakePerms(state: string) {
  const status = { state, onchange: null as (() => void) | null };
  return {
    perms: { query: vi.fn(async () => status) },
    change(next: string) {
      status.state = next;
      status.onchange?.();
    },
  };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('Here follows the browser permission (ADR-314)', () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      clear: () => kept.clear(),
    });
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition: vi.fn() } });
  });

  test('granted: no question, watching as if they said yes', async () => {
    const { perms } = fakePerms('granted');
    const h = new Here(perms);
    await settle();
    expect(h.askable).toBe(false);
    expect(h.on).toBe(true);
    expect(localStorage.getItem('zerotour.location')).toBeNull();
  });

  test('denied: no question and not on', async () => {
    const { perms } = fakePerms('denied');
    const h = new Here(perms);
    await settle();
    expect(h.askable).toBe(false);
    expect(h.on).toBe(false);
    expect(h.denied).toBe(true);
  });

  test('prompt: Zerø Tour asks its question, once the browser has said so', async () => {
    const { perms } = fakePerms('prompt');
    const h = new Here(perms);
    expect(h.askable).toBe(false);
    await settle();
    expect(h.askable).toBe(true);
    expect(h.on).toBe(false);
  });

  test('a change while open is followed: granted in the settings turns it on', async () => {
    const p = fakePerms('denied');
    const h = new Here(p.perms);
    await settle();
    expect(h.on).toBe(false);
    p.change('granted');
    expect(h.denied).toBe(false);
    expect(h.on).toBe(true);
    p.change('prompt');
    expect(h.askable).toBe(true);
  });

  test('an explicit «No» in Zerø Tour stays, even with the browser granting', async () => {
    localStorage.setItem('zerotour.location', 'no');
    const { perms } = fakePerms('granted');
    const h = new Here(perms);
    await settle();
    expect(h.on).toBe(false);
    expect(h.askable).toBe(false);
  });

  test('without the Permissions API, or when it throws: as before', async () => {
    const none = new Here(null);
    const broken = new Here({ query: async () => Promise.reject(new TypeError('geolocation')) });
    await settle();
    for (const h of [none, broken]) {
      expect(h.perm).toBeNull();
      expect(h.askable).toBe(true);
      expect(h.on).toBe(false);
    }
  });
});
