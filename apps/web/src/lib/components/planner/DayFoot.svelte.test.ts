/**
 * EL PIE DEL DÍA ABIERTO (ADR-342, revisión 234 B1): unos pocos pasos y «N pasos
 * más», que trae el resto en su sitio; la nota nunca queda enterrada.
 */
import { cleanup, fireEvent, render } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import DayFoot from './DayFoot.svelte';
import type { StepVM } from './PlannerSteps.svelte';

const step = (i: number): StepVM => ({ id: `s${i}`, verb: 'responder', subject: `Sala ${i}`, late: null, href: `/x/${i}`, project: null });

function mount(n: number) {
  return render(DayFoot, {
    props: { row: true, notes: [], canWrite: true, onCreate: async () => true, onDelete: () => {}, next: [], steps: Array.from({ length: n }, (_, i) => step(i)), moreWord: (k: number) => `${k} pasos más` },
  });
}

describe('DayFoot row', () => {
  afterEach(cleanup);
  it('up to three steps, all; the writer stays at hand', () => {
    const { getAllByRole, queryByTestId, getByPlaceholderText } = mount(3);
    expect(getAllByRole('link')).toHaveLength(3);
    expect(queryByTestId('day-open-steps-more')).toBeNull();
    expect(getByPlaceholderText(/./)).toBeTruthy();
  });

  it('with seventeen, two and «15 pasos más», which brings the rest and goes', async () => {
    const { getAllByRole, getByTestId, queryByTestId } = mount(17);
    expect(getAllByRole('link')).toHaveLength(2);
    expect(getByTestId('day-open-steps-more').textContent).toBe('15 pasos más');
    await fireEvent.click(getByTestId('day-open-steps-more'));
    expect(getAllByRole('link')).toHaveLength(17);
    expect(queryByTestId('day-open-steps-more')).toBeNull();
    expect(document.activeElement?.getAttribute('href')).toBe('/x/2');
  });
});
