/**
 * The company's stage (ADR-324, after ADR-306): the company's letters alone,
 * a word on the stage, two shows standing on it, a line's kind cell, and the
 * mark kept from the screen reader inside a control that already names it.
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
  it('the space alone in `full`: the word stands on the stage («mc Todo»)', () => {
    const { container } = render(IdentityMark, { space: { name: 'MüK Cia' }, variant: 'full', name: 'Todo' });
    expect(cells(container)).toEqual(['mc']);
    expect(container.querySelector('.mark__stage .mark__name')?.textContent).toBe('Todo');
  });
  it('a show on the stage: both inside it, the name beside the pack', () => {
    const { container } = render(IdentityMark, { space: { name: 'MüK Cia' }, accent: 'var(--accent-3)', initials: 'VR', name: 'Vol Ras', variant: 'full' });
    const stage = container.querySelector('.mark__stage')!;
    expect([...stage.querySelectorAll('.mark__space, .mark__chip')].map((el) => el.textContent)).toEqual(['mc', 'VR']);
    expect(stage.querySelector('.mark__name')).toBeNull();
    expect(container.querySelector('.mark__name')?.textContent).toBe('Vol Ras');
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
  it('a line: the kind cell hung off the show, only with one show', () => {
    const { container } = render(IdentityMark, { accent: 'var(--accent-3)', initials: 'VR', name: 'Vol Ras', kind: 'tour' });
    expect(container.querySelector('.mark__kind')?.textContent).toBe('→');
    const two = render(IdentityMark, { accent: 'var(--accent-3)', name: 'Vol Ras', kind: 'tour', also: [{ accent: 'var(--accent-7)', name: 'MaMeMi' }] });
    expect(two.container.querySelector('.mark__kind')).toBeNull();
  });
  it('decorative: hidden from assistive tech', () => {
    const { container } = render(IdentityMark, { accent: 'var(--accent-3)', name: 'Mar de fons', decorative: true });
    expect(container.querySelector('.mark')!.getAttribute('aria-hidden')).toBe('true');
  });
  it('without decorative the cells keep their names', () => {
    const { container } = render(IdentityMark, { accent: 'var(--accent-3)', name: 'Mar de fons' });
    expect(container.querySelector('.mark')!.hasAttribute('aria-hidden')).toBe(false);
    expect(container.querySelector('.mark__chip')!.getAttribute('aria-label')).toBe('Mar de fons');
  });
});
