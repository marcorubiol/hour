/**
 * Crear desde la celda del Mes (ADR-139, después). Cada gesto llega a la
 * MISMA puerta, `onDayCreate(iso)`, con el día de la celda: el doble clic en
 * el hueco libre, la pulsación larga con el dedo, y el foco del teclado lleva
 * el día que `N` abrirá. La celda no lleva «+» (ADR-299): un clic suelto en
 * cualquier sitio de ella abre el día, nunca el alta.
 */
import { QueryClient } from '@tanstack/svelte-query';
import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MonthGrid from './MonthGrid.svelte';
import { focusedDay, LONG_PRESS_MS } from '$lib/cell-create';
import { monthSpanWeeks } from '$lib/planner';

const DAY = '2026-11-14';

function mount(over: Record<string, unknown> = {}) {
  const onDayCreate = vi.fn();
  const onDayOpen = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  const r = render(MonthGrid, {
    props: {
      rows: monthSpanWeeks({ year: 2026, month: 11 }, { year: 2026, month: 12 }),
      shownMonth: { year: 2026, month: 11 },
      performances: [],
      dates: [],
      workspaceSlug: 'muk-cia',
      locale: 'es-ES',
      onDayCreate,
      onDayOpen,
      openDayLabel: (iso: string) => `Abrir ${iso}`,
      ...over,
    },
    context: new Map([['$$_queryClient', client]]),
  });
  const cellOf = (iso: string) => r.container.querySelector<HTMLElement>(`.cal__day[data-day="${iso}"]`)!;
  const headOf = (iso: string) => r.container.querySelector<HTMLElement>(`.cal__num[data-day="${iso}"]`)!;
  return { ...r, onDayCreate, onDayOpen, cellOf, headOf };
}

describe('MonthGrid — crear en el día de la celda', () => {
  it('no «+» in the cell; a click anywhere in it opens the day (ADR-299)', async () => {
    const { container, cellOf, headOf, onDayCreate, onDayOpen } = mount();
    expect(container.querySelector('.cal__new')).toBeNull();
    await fireEvent.click(cellOf(DAY));
    expect(onDayOpen).toHaveBeenLastCalledWith(DAY);
    await fireEvent.click(headOf('2026-11-20'));
    expect(onDayOpen).toHaveBeenLastCalledWith('2026-11-20');
    expect(onDayCreate).not.toHaveBeenCalled();
    // One focusable control a day: the number.
    expect(headOf(DAY).querySelectorAll('button')).toHaveLength(1);
  });

  it('a card in the cell keeps its own door; the day does not open under it', async () => {
    const dates = [
      {
        id: 'd1',
        kind: 'rehearsal',
        status: 'confirmed',
        title: 'Ensayo',
        starts_at: `${DAY}T10:00:00Z`,
        ends_at: `${DAY}T11:00:00Z`,
        all_day: false,
        venue_name: null,
        city: null,
        project: null,
        venue: null,
      },
    ];
    const onDateOpen = vi.fn();
    const { cellOf, onDayOpen } = mount({ dates, onDateOpen });
    const slip = cellOf(DAY).querySelector<HTMLElement>('.slip')!;
    await fireEvent.click(slip.querySelector('button, a') ?? slip);
    expect(onDayOpen).not.toHaveBeenCalled();
    // The date opens growing from its slip (ADR-300).
    expect(onDateOpen).toHaveBeenCalledWith(expect.objectContaining({ kind: dates[0]!.kind }), slip);
  });

  it('a double click on the free space creates on that day; a single one does not', async () => {
    const { cellOf, headOf, onDayCreate } = mount();
    await fireEvent.click(cellOf(DAY));
    expect(onDayCreate).not.toHaveBeenCalled();
    await fireEvent.dblClick(cellOf(DAY));
    expect(onDayCreate).toHaveBeenLastCalledWith(DAY);
    // The number row is the same day: its blank is the cell's blank too.
    await fireEvent.dblClick(headOf('2026-11-20'));
    expect(onDayCreate).toHaveBeenLastCalledWith('2026-11-20');
  });

  it('a double click on the day number is the number’s (it opens the Day)', async () => {
    const { headOf, onDayCreate, onDayOpen } = mount();
    const num = headOf(DAY).querySelector('button.cal__day-num')!;
    await fireEvent.dblClick(num);
    expect(onDayCreate).not.toHaveBeenCalled();
    await fireEvent.click(num);
    expect(onDayOpen).toHaveBeenCalledWith(DAY);
  });

  it('the paper runs on: every day is a door, and the 1st carries its month (ADR-209)', async () => {
    const { headOf, cellOf, onDayCreate } = mount();
    // November 2026 starts on a Sunday: the paper opens with 26–31 October,
    // days like any other, and December follows without a break.
    await fireEvent.dblClick(cellOf('2026-10-27'));
    expect(onDayCreate).toHaveBeenLastCalledWith('2026-10-27');
    expect(headOf('2026-12-01').dataset.monthStart).toBe('2026-12');
    expect(headOf('2026-12-01').textContent).toMatch(/Diciembre/);
    expect(headOf('2026-12-01').classList.contains('cal__day--alt')).toBe(true);
    expect(headOf('2026-11-30').classList.contains('cal__day--alt')).toBe(false);
  });

  it('a hole is named on its first night and not hatched (tarea 165)', () => {
    const { cellOf } = mount({ gaps: [{ from: '2026-11-24', to: '2026-11-27', nights: 4 }], gapLabel: (n: number) => `${n} noches libres` });
    expect(cellOf('2026-11-24').textContent).toMatch(/4 noches libres/);
    expect(cellOf('2026-11-26').textContent).not.toMatch(/libres/);
    expect(cellOf('2026-11-26').className).not.toMatch(/gap/);
  });

  it('the keyboard: a focused day carries the day `N` opens', () => {
    const { headOf } = mount();
    headOf(DAY).querySelector<HTMLButtonElement>('button.cal__day-num')!.focus();
    expect(focusedDay(document.activeElement)).toBe(DAY);
  });

  describe('a finger', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('a long press on the free space creates on that day', () => {
      const { cellOf, onDayCreate } = mount();
      const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true });
      Object.defineProperty(down, 'pointerType', { value: 'touch' });
      Object.defineProperty(down, 'isPrimary', { value: true });
      cellOf(DAY).dispatchEvent(down);
      vi.advanceTimersByTime(LONG_PRESS_MS);
      expect(onDayCreate).toHaveBeenCalledExactlyOnceWith(DAY);
    });
  });

  it('«+N más» on a full cell opens the Day, not the quick add', async () => {
    const dates = [1, 2, 3, 4, 5].map((i) => ({
      id: `d${i}`,
      kind: 'rehearsal',
      status: 'confirmed',
      title: `Ensayo ${i}`,
      starts_at: `${DAY}T0${i}:00:00Z`,
      ends_at: `${DAY}T0${i}:30:00Z`,
      all_day: false,
      venue_name: null,
      city: null,
      project: null,
      venue: null,
    }));
    const { container, onDayCreate, onDayOpen } = mount({ dates });
    const more = container.querySelector<HTMLButtonElement>('.cal__day[data-day="' + DAY + '"] [data-testid="month-more"]')!;
    expect(more.textContent).toMatch(/^\+\d+ /);
    await fireEvent.click(more);
    expect(onDayOpen).toHaveBeenCalledExactlyOnceWith(DAY);
    expect(onDayCreate).not.toHaveBeenCalled();
  });

  it('without a door there is no gesture: a double click does nothing', async () => {
    const { container, cellOf } = mount({ onDayCreate: undefined });
    expect(container.querySelector('.cal__new')).toBeNull();
    await fireEvent.dblClick(cellOf(DAY));
  });

  it('shows the earlier-months door when onReachStart is provided and fires it on click', async () => {
    const onReachStart = vi.fn();
    const { container } = mount({ onReachStart, earlierLabel: '↑ meses anteriores' });
    const btn = container.querySelector<HTMLButtonElement>('[data-testid="month-earlier"]');
    expect(btn).not.toBeNull();
    expect(btn!.textContent?.trim()).toBe('↑ meses anteriores');
    await fireEvent.click(btn!);
    expect(onReachStart).toHaveBeenCalledTimes(1);
  });
});
