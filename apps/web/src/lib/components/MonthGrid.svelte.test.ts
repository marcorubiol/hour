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

  it('a ficha draws over its column and lets the press through: the day opens (ADR-299)', async () => {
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
        city: 'Girona',
        project: { id: 'p1', name: 'Gota', slug: 'gota', initials: 'GO', accent: null, workspace_id: 'w1' },
        venue: null,
      },
    ];
    const { container, cellOf, onDayOpen, onDayCreate } = mount({ dates });
    const stop = container.querySelector<HTMLElement>('[data-testid="month-stop"]')!;
    expect(stop.textContent).toMatch(/Girona/);
    expect(stop.style.gridColumn.replace(/\s/g, '')).toBe('6/span1');
    // The lane does not take the pointer: the column under it is the door.
    expect(stop.closest('.cal__lane')).not.toBeNull();
    await fireEvent.click(cellOf(DAY));
    expect(onDayOpen).toHaveBeenLastCalledWith(DAY);
    expect(onDayCreate).not.toHaveBeenCalled();
    // A double click over a ficha is no hole: it never opens «Añadir al plan» (revisión 219 § 6).
    await fireEvent.dblClick(cellOf(DAY));
    expect(onDayCreate).not.toHaveBeenCalled();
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
  });

  it('a hole is named where it starts, «hasta» its end when it leaves the week (ADR-332 § 3)', () => {
    const { container } = mount({
      gaps: [
        { from: '2026-11-24', to: '2026-11-26', nights: 3 },
        { from: '2026-11-27', to: '2026-12-04', nights: 8 },
      ],
      gapLabel: (n: number, until: string | null) => `${n} días libres${until ? ` hasta el ${until}` : ''}`,
    });
    const free = [...container.querySelectorAll<HTMLElement>('[data-testid="month-free"]')];
    expect(free.map((f) => f.querySelector('.cal__free-l')?.textContent)).toEqual(['3 días libres', '8 días libres hasta el 2026-12-05']);
    // Said once, in the week it starts; the hole is not hatched (the hatch is the closure's).
    expect(free[0].style.gridColumn.replace(/\s/g, '')).toBe('2/span3');
    expect(container.querySelector('.cal__closed')).toBeNull();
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

  it('without a door there is no gesture: a double click does nothing', async () => {
    const { container, cellOf } = mount({ onDayCreate: undefined });
    expect(container.querySelector('.cal__new')).toBeNull();
    await fireEvent.dblClick(cellOf(DAY));
  });

  it('has no earlier-months door: the line is empty until there is nothing before, and opening asks for nothing', async () => {
    const onReachStart = vi.fn();
    const { container } = mount({ onReachStart, noEarlierLabel: 'nada más atrás' });
    expect(container.querySelector('button.cal__earlier, [data-testid="month-earlier"]')).toBeNull();
    const line = container.querySelector('[data-testid="month-past"]');
    expect(line?.textContent?.trim()).toBe('');
    expect(onReachStart).not.toHaveBeenCalled();
  });

  it('says there is nothing before as a fact once the page stops offering the past', () => {
    const { container } = mount({ onReachStart: undefined, noEarlierLabel: 'nada más atrás' });
    expect(container.querySelector('[data-testid="month-past"]')?.textContent?.trim()).toBe('nada más atrás');
  });
});
