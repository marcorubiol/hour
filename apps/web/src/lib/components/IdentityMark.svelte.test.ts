/**
 * The mark's address (ADR-306): the company's cell alone, the second show
 * touching the first, and the mark kept from the screen reader inside a
 * control that already names it.
 */
import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import IdentityMark from './IdentityMark.svelte';

const cells = (c: HTMLElement) => [...c.querySelectorAll('.mark__space, .mark__chip')].map((el) => el.textContent);

describe('IdentityMark, the address', () => {
  it('the space alone: its cell in lowercase and no project cell', () => {
    const { container } = render(IdentityMark, { space: { name: 'MüK Cia' } });
    expect(cells(container)).toEqual(['mc']);
  });
  it('the space alone in `full`: the name beside its cell', () => {
    const { container } = render(IdentityMark, { space: { name: 'MüK Cia' }, variant: 'full', name: 'Todo' });
    expect(cells(container)).toEqual(['mc']);
    expect(container.querySelector('.mark__name')?.textContent).toBe('Todo');
  });
  it('two shows: the company, then both cells, each with its own hue', () => {
    const { container } = render(IdentityMark, {
      space: { name: 'MüK Cia' },
      accent: 'var(--accent-3)',
      initials: 'MdF',
      name: 'Mar de fons',
      also: [{ accent: 'var(--accent-7)', initials: 'VR', name: 'Vol Ras' }],
    });
    expect(cells(container)).toEqual(['mc', 'MdF', 'VR']);
    const chips = container.querySelectorAll<HTMLElement>('.mark__chip');
    expect(chips[1].style.getPropertyValue('--c')).toBe('var(--accent-7)');
  });
  it('round and decorative: the round-ended form, hidden from assistive tech', () => {
    const { container } = render(IdentityMark, { accent: 'var(--accent-3)', name: 'Mar de fons', round: true, decorative: true });
    const mark = container.querySelector('.mark')!;
    expect(mark.classList.contains('mark--round')).toBe(true);
    expect(mark.getAttribute('aria-hidden')).toBe('true');
  });
  it('without decorative the cells keep their names', () => {
    const { container } = render(IdentityMark, { accent: 'var(--accent-3)', name: 'Mar de fons' });
    expect(container.querySelector('.mark')!.hasAttribute('aria-hidden')).toBe(false);
    expect(container.querySelector('.mark__chip')!.getAttribute('aria-label')).toBe('Mar de fons');
  });
});
