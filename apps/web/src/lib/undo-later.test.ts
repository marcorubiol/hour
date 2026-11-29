import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { undoLater } from './undo-later';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('undoLater (Neon B1)', () => {
  test('taken off after the moment', () => {
    const run = vi.fn();
    const u = undoLater(6000, run);
    u.schedule('a');
    vi.advanceTimersByTime(5999);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledWith('a');
    expect(u.pending('a')).toBe(false);
  });

  test('«Deshacer» keeps it', () => {
    const run = vi.fn();
    const u = undoLater(6000, run);
    u.schedule('a');
    vi.advanceTimersByTime(500);
    u.undo('a');
    vi.advanceTimersByTime(10_000);
    expect(run).not.toHaveBeenCalled();
  });

  test('Quitar, Deshacer, Quitar, Deshacer within the moment: never removed', () => {
    const run = vi.fn();
    const u = undoLater(6000, run);
    u.schedule('a');
    vi.advanceTimersByTime(500);
    u.undo('a');
    vi.advanceTimersByTime(500);
    u.schedule('a');
    vi.advanceTimersByTime(500);
    u.undo('a');
    vi.advanceTimersByTime(20_000);
    expect(run).not.toHaveBeenCalled();
  });

  test('Quitar, Deshacer, Quitar: removed once, a whole moment after the last «Quitar»', () => {
    const run = vi.fn();
    const u = undoLater(6000, run);
    u.schedule('a');
    vi.advanceTimersByTime(500);
    u.undo('a');
    vi.advanceTimersByTime(500);
    u.schedule('a');
    vi.advanceTimersByTime(5500);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(run).toHaveBeenCalledTimes(1);
  });

  test('two things, each its own moment', () => {
    const run = vi.fn();
    const u = undoLater(6000, run);
    u.schedule('a');
    u.schedule('b');
    u.undo('a');
    vi.advanceTimersByTime(6000);
    expect(run.mock.calls).toEqual([['b']]);
  });
});
