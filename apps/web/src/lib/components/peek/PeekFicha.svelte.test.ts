import { cleanup, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import PeekFichaHarness from '../test/PeekFichaHarness.svelte';

afterEach(() => cleanup());

beforeAll(() => {
  const proto = HTMLDialogElement.prototype as HTMLDialogElement & Record<string, unknown>;
  proto.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
  proto.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') {
    (globalThis as unknown as { CSS: { supports: () => boolean } }).CSS = { supports: () => false };
  }
  if (typeof window.matchMedia !== 'function') {
    window.matchMedia = () => ({ matches: false, media: '', onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false }) as MediaQueryList;
  }
});

describe('Peek + Ficha · focus-only sheet without paper', () => {
  it('omits .ficha__paper and marks the sheet focus-only when dossier is absent', async () => {
    const { container, rerender } = render(PeekFichaHarness, { withPaper: false });
    await tick();

    const sheet = container.querySelector('[data-testid="peek-sheet"]')!;
    const ficha = container.querySelector('[data-testid="ficha"]')!;
    expect(sheet.classList.contains('peek__sheet--sticky')).toBe(true);
    expect(sheet.classList.contains('peek__sheet--focus-only')).toBe(true);
    expect(ficha.classList.contains('ficha--focus-only')).toBe(true);
    expect(container.querySelector('.ficha__paper')).toBeNull();
    expect(container.querySelector('[data-testid="peek-foot"]')).not.toBeNull();

    await rerender({ withPaper: true });
    await tick();
    expect(sheet.classList.contains('peek__sheet--focus-only')).toBe(false);
    expect(ficha.classList.contains('ficha--focus-only')).toBe(false);
    expect(container.querySelector('.ficha__paper')).not.toBeNull();
  });
});
