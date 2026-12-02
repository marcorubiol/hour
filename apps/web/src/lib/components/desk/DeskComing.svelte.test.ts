import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { dualTime } from '$lib/datetime';
import DeskComing from './DeskComing.svelte';

describe('DeskComing', () => {
  afterEach(cleanup);

  it('keeps the band visible with an alert and retry button when feeds fail', async () => {
    const onretry = vi.fn();
    render(DeskComing, {
      tiles: [],
      settled: true,
      errored: true,
      onretry,
      today: '2026-12-02',
      viewerTz: 'Europe/Madrid',
      slipCtx: {
        workspaceSlug: 'demo',
        workspaceSlugById: new Map(),
        workspaceTzById: new Map(),
        viewerTz: 'Europe/Madrid',
        dualTime,
        kindLabel: (k) => k,
      },
      locale: 'en',
    });

    expect(screen.getByRole('alert')).toBeTruthy();
    const retry = screen.getByRole('button', { name: /try again/i });
    await fireEvent.click(retry);
    expect(onretry).toHaveBeenCalledTimes(1);
  });
});
