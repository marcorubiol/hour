import { describe, expect, test, vi } from 'vitest';

const setAuthSpy = vi.fn().mockResolvedValue(undefined);
const connectSpy = vi.fn();
const disconnectSpy = vi.fn();

vi.mock('@supabase/realtime-js', () => ({
  RealtimeClient: vi.fn().mockImplementation(function (this: Record<string, unknown>, _url: string, opts: Record<string, unknown>) {
    this.opts = opts;
    this.connect = connectSpy;
    this.disconnect = disconnectSpy;
    this.setAuth = setAuthSpy;
    this.channel = vi.fn();
    this.removeChannel = vi.fn();
  }),
}));

import { createRealtimeClient } from './client';

describe('createRealtimeClient auth mode', () => {
  test('calls setAuth() without explicit token so realtime-js keeps callback mode across 1h JWT refresh', async () => {
    setAuthSpy.mockClear();
    connectSpy.mockClear();

    const handle = createRealtimeClient(
      { PUBLIC_SUPABASE_URL: 'https://example.supabase.co', PUBLIC_SUPABASE_ANON_KEY: 'anon-key' },
      { getToken: async () => 'fresh-jwt', getUserId: () => 'user-1' },
    );

    expect(connectSpy).toHaveBeenCalledTimes(1);
    expect(setAuthSpy).toHaveBeenCalledTimes(1);
    expect(setAuthSpy).toHaveBeenCalledWith();

    handle.dispose();
  });
});
