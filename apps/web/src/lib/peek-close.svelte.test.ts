import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/navigation', () => ({ goto: vi.fn(), pushState: vi.fn(), replaceState: vi.fn() }));
vi.mock('$app/state', () => ({ page: { state: { peekDepth: 1 }, url: new URL('http://localhost/app/planner') } }));

import { closePeek } from './peek.svelte';

describe('closePeek: one close at a time', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    history.replaceState(null, '', '/');
  });

  it('a second close while the first is still leaving does not step back again (29-11: about:blank)', async () => {
    history.replaceState(null, '', '/app/planner?view=month&peek=date%2Fabc');
    const go = vi.spyOn(history, 'go').mockImplementation(() => {});
    const first = closePeek({ morph: false });
    const second = closePeek({ morph: false });
    expect(second).toBe(first);
    expect(go).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledWith(-1);
    window.dispatchEvent(new PopStateEvent('popstate'));
    await first;
    // Once it has left, a new close is a new close.
    history.replaceState(null, '', '/app/planner?view=month&peek=date%2Fdef');
    const third = closePeek({ morph: false });
    expect(third).not.toBe(first);
    expect(go).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new PopStateEvent('popstate'));
    await third;
  });
});
