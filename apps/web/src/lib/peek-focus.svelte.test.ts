import { describe, expect, it } from 'vitest';
import { focusBackTarget } from './peek';

describe('focusBackTarget: the sheet gives the focus back to a control', () => {
  it('what was touched, when it takes the focus itself', () => {
    const a = document.createElement('a');
    a.href = '/app/x/performance/y';
    expect(focusBackTarget(a)).toBe(a);
  });

  it('the first control inside the row it grew from (#107: the Agenda row is a box)', () => {
    const row = document.createElement('div');
    row.setAttribute('data-peek-from', '');
    row.innerHTML = '<span class="mark"></span><a class="what" href="/app/x/performance/y">Teatre</a><button>Confirm</button>';
    document.body.appendChild(row);
    const back = focusBackTarget(row);
    expect(back).toBe(row.querySelector('a.what'));
    back.focus();
    expect(document.activeElement).toBe(row.querySelector('a.what'));
    row.remove();
  });

  it('the box itself when nothing inside can be focused', () => {
    const row = document.createElement('div');
    row.innerHTML = '<span>no control</span>';
    expect(focusBackTarget(row)).toBe(row);
  });
});
