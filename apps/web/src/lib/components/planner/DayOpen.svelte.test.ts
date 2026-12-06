/**
 * EL DÍA ABIERTO (ADR-342): la ficha dibuja lo que `$lib/day-open` decide; se
 * cierra con su flecha; el choque lleva su raya y, con las ausencias a la
 * vista, la cara que abre la ausencia.
 */
import { cleanup, fireEvent, render } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DayOpen from './DayOpen.svelte';
import type { DayAbsenceIn, DayOpenRow, DayOpenVM } from '$lib/day-open';

const row = (over: Partial<DayOpenRow> = {}): DayOpenRow => ({
  key: 'r1',
  refId: 'p19',
  at: '20h30',
  atWord: null,
  step: false,
  phrase: { kind: 'Función en', place: 'La Grainerie' },
  sub: null,
  leans: false,
  project: null,
  href: null,
  clash: null,
  ...over,
});
const pau: DayAbsenceIn = {
  key: 'b-pau',
  from: '2026-12-19',
  to: '2026-12-19',
  who: 'Pau Serra · no disponible',
  rest: 'hasta sáb 19 dic',
  tentative: false,
  company: false,
  personId: 'pe-pau',
  blackoutId: 'b-pau',
  subject: 'Pau Serra',
};

function mount(vm: DayOpenVM, over: Record<string, unknown> = {}) {
  const onClose = vi.fn();
  const onAway = vi.fn();
  const r = render(DayOpen, {
    props: {
      iso: '2026-12-19',
      vm,
      locale: 'es-ES',
      marks: false,
      faces: false,
      absenceOf: () => pau,
      emptyWord: 'Nada en este día.',
      closeLabel: 'Cerrar el sáb 19 dic',
      onClose,
      onAway,
      ...over,
    },
  });
  return { ...r, onClose, onAway };
}

describe('DayOpen', () => {
  afterEach(cleanup);
  it('says the day as the paper does: the number, the weekday and the month', () => {
    const { getByTestId } = mount({ rows: [row()], doors: [], aways: [] });
    const head = getByTestId('day-open').querySelector('header')!.textContent!.toLowerCase();
    expect(head).toContain('19');
    expect(head).toContain('sábado');
    expect(head).toContain('diciembre');
  });

  it('the arrow closes it', async () => {
    const { getByRole, onClose } = mount({ rows: [row()], doors: [], aways: [] });
    await fireEvent.click(getByRole('button', { name: 'Cerrar el sáb 19 dic' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('the clash rules its row and says who; with the absences in view, the face opens the absence', async () => {
    const clash = { key: 'x', text: 'falta Pau Serra', personIds: ['pe-pau'], fixes: [{ href: '/app/cia/performance/balma-1#who-goes', label: 'quién va' }] };
    const off = mount({ rows: [row({ clash })], doors: [], aways: [] });
    expect(off.getByTestId('day-open-row').classList.contains('do__row--clash')).toBe(true);
    expect(off.getByTestId('day-open-clash').textContent).toContain('falta Pau Serra');
    expect(off.getByRole('link', { name: 'quién va ›' }).getAttribute('href')).toBe('/app/cia/performance/balma-1#who-goes');
    expect(off.queryByRole('button', { name: /falta Pau Serra/ })).toBeNull();
    off.unmount();

    const on = mount({ rows: [row({ clash })], doors: [], aways: [] }, { faces: true });
    await fireEvent.click(on.getByRole('button', { name: /falta Pau Serra/ }));
    expect(on.onAway).toHaveBeenCalledWith(pau);
  });

  it('an empty day says so; the doors carry «›»', () => {
    const { getByTestId, getAllByTestId } = mount({
      rows: [],
      doors: [{ key: 'rs', label: 'Hoja de ruta', sub: null, href: '/x' }],
      aways: [],
    });
    expect(getByTestId('day-open-empty').textContent).toBe('Nada en este día.');
    expect(getAllByTestId('day-open-door')[0].textContent).toContain('›');
  });

  it('an absence reads in the voice of content, one space before its «hasta» (revisión 234, C1)', () => {
    const { getByTestId } = mount({ rows: [], doors: [], aways: [pau] });
    const away = getByTestId('day-away-edit');
    expect(away.querySelector('.away-line')).toBeNull();
    expect(away.textContent).toBe('Pau Serra · no disponible hasta sáb 19 dic›');
  });

  it('a day with nothing in its hour column (a day off alone) draws no column (revisión 234, F2)', () => {
    const off = row({ at: null, atWord: null, phrase: { kind: 'Día libre', place: null } });
    expect(mount({ rows: [off], doors: [], aways: [] }).container.querySelector('.do__at')).toBeNull();
    cleanup();
    expect(mount({ rows: [off, row({ key: 'r2' })], doors: [], aways: [] }).container.querySelectorAll('.do__at')).toHaveLength(2);
  });
});
