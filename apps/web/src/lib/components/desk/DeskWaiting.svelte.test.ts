import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import DeskWaiting from './DeskWaiting.svelte';
import type { DeskItem } from '$lib/desk-feed';

const item = (over: Partial<DeskItem> & Pick<DeskItem, 'id' | 'subject'>): DeskItem => ({
  concern: 'conversation',
  verbKey: 'reply',
  projectName: '—',
  lineName: null,
  projectId: null,
  overdue: false,
  conversationId: null,
  workspaceId: null,
  href: null,
  taskId: null,
  taskDone: false,
  surfacesDay: null,
  dueDay: null,
  dueLabel: null,
  isProposal: false,
  reason: null,
  amount: null,
  currency: null,
  day: '2026-11-20',
  repliedAt: null,
  tagName: null,
  option: null,
  ...over,
});

function setup(onaside = vi.fn()) {
  const here = item({ id: 'conv-here', subject: 'Teatro Arriaga' });
  const away = item({ id: 'conv-away', subject: 'Sala Beckett' });
  const old = item({ id: 'conv-old', subject: 'Festival de Otoño', day: '2026-09-01' });
  render(DeskWaiting, {
    waiting: { rows: [here], total: 1, asking: 1, overdue: 0 },
    rows: 3,
    today: '2026-11-20',
    feed: [],
    later: null,
    loading: false,
    errored: false,
    onretry: () => {},
    locale: 'en',
    contextPath: () => '',
    conversationHref: () => null,
    money: (n: number) => String(n),
    isGhost: () => false,
    ontoggle: () => {},
    onremove: () => {},
    onaccept: () => {},
    aside: [{ item: away, until: '2026-11-21' }],
    old: [old],
    onaside,
  });
  return { here, away, onaside };
}

describe('Te espera: «Ahora no» and the old (ADR-232)', () => {
  afterEach(cleanup);
  it('a row is set aside for the span picked, counted from today', async () => {
    const { here, onaside } = setup();
    await fireEvent.click(screen.getByRole('button', { name: 'Not now: Teatro Arriaga' }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Three days' }));
    expect(onaside).toHaveBeenCalledWith(here, '2026-11-23');
  });

  it('what is set aside folds at the foot, says when it comes back, and comes back now', async () => {
    const { away, onaside } = setup();
    const fold = screen.getByTestId('desk-aside');
    expect(fold.textContent).toContain('Set aside · 1');
    expect(screen.queryByText('Sala Beckett')).toBeNull();
    await fireEvent.click(fold);
    expect(screen.getByText('back tomorrow')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Bring back: Sala Beckett' }));
    expect(onaside).toHaveBeenCalledWith(away, null);
  });

  it('the old fold is closed until opened', async () => {
    setup();
    const fold = screen.getByTestId('desk-old');
    expect(fold.textContent).toContain('Older (1) · show');
    expect(screen.queryByText('Festival de Otoño')).toBeNull();
    await fireEvent.click(fold);
    expect(screen.getByText('Festival de Otoño')).toBeTruthy();
    expect(fold.textContent).toContain('Older (1) · hide');
  });
});

describe('Te espera: «Voy / No puedo» (ADR-235)', () => {
  afterEach(cleanup);

  it('a convocation answers on the row', async () => {
    const call = item({ id: 'voy-p1', subject: 'Girona · Fri 24 Jul', verbKey: 'answer', concern: 'decision', convocation: 'p1' });
    const onanswer = vi.fn();
    render(DeskWaiting, {
      waiting: { rows: [call], total: 1, asking: 1, overdue: 0 },
      rows: 3,
      today: '2026-11-20',
      feed: [],
      later: null,
      loading: false,
      errored: false,
      onretry: () => {},
      locale: 'en',
      contextPath: () => '',
      conversationHref: () => null,
      money: (n: number) => String(n),
      isGhost: () => false,
      ontoggle: () => {},
      onremove: () => {},
      onaccept: () => {},
      onanswer,
    });
    expect(screen.getByText(/You're called/)).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: "I'm going" }));
    expect(onanswer).toHaveBeenCalledWith(call, 'going');
    await fireEvent.click(screen.getByRole('button', { name: "Can't make it" }));
    expect(onanswer).toHaveBeenCalledWith(call, 'not_going');
  });
});

describe('Te espera: in-place filter pills', () => {
  afterEach(cleanup);

  function setupMixed(rows = 3) {
    const reply1 = item({ id: 'r1', subject: 'Teatro Arriaga', concern: 'conversation', verbKey: 'reply' });
    const reply2 = item({ id: 'r2', subject: 'Sala Beckett', concern: 'conversation', verbKey: 'reply' });
    const task1 = item({ id: 't1', subject: 'Send rider', concern: 'task', verbKey: 'task', taskId: 't1' });
    const pay1 = item({ id: 'm1', subject: 'Factura Vic', concern: 'money', verbKey: 'collect', amount: 1200, currency: 'EUR' });
    render(DeskWaiting, {
      waiting: { rows: [reply1, reply2, task1, pay1], total: 4, asking: 4, overdue: 0 },
      rows,
      today: '2026-11-20',
      feed: [],
      later: null,
      loading: false,
      errored: false,
      onretry: () => {},
      locale: 'en',
      contextPath: () => '',
      conversationHref: () => null,
      money: (n: number) => `${n} €`,
      isGhost: () => false,
      ontoggle: () => {},
      onremove: () => {},
      onaccept: () => {},
    });
  }

  it('filters rows in place for every kind and exposes a lens link only while active', async () => {
    setupMixed(3);
    // Default ranked view shows first 3 items (pay1 is 4th).
    expect(screen.getByText('Teatro Arriaga')).toBeTruthy();
    expect(screen.getByText('Send rider')).toBeTruthy();
    expect(screen.queryByText('Factura Vic')).toBeNull();

    const moneyPill = screen.getByRole('button', { name: /1 payment/i });
    expect(moneyPill.getAttribute('aria-pressed')).toBe('false');
    await fireEvent.click(moneyPill);

    expect(moneyPill.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Factura Vic')).toBeTruthy();
    expect(screen.queryByText('Teatro Arriaga')).toBeNull();
    const lensLink = screen.getByTestId('desk-pill-lens');
    expect(lensLink.getAttribute('href')).toBe('/app/books');

    // Clicking the active pill again clears the filter and restores the ranked view.
    await fireEvent.click(moneyPill);
    expect(moneyPill.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('Teatro Arriaga')).toBeTruthy();
    expect(screen.queryByTestId('desk-pill-lens')).toBeNull();
  });

  it('peeks filtered rows when default rows are hidden in calm mode', async () => {
    setupMixed(0);
    expect(screen.queryByText('Teatro Arriaga')).toBeNull();

    const repliesPill = screen.getByRole('button', { name: /2 replies/i });
    await fireEvent.click(repliesPill);
    expect(screen.getByText('Teatro Arriaga')).toBeTruthy();
    expect(screen.getByText('Sala Beckett')).toBeTruthy();
    expect(screen.queryByText('Send rider')).toBeNull();
    expect(screen.getByTestId('desk-pill-lens').getAttribute('href')).toBe('/app/conversations?turno=nuestro');

    await fireEvent.click(screen.getByRole('button', { name: 'See less' }));
    expect(screen.queryByText('Teatro Arriaga')).toBeNull();
  });
});

describe('Te espera: each row opens with what it asks (186)', () => {
  afterEach(cleanup);

  function draw(rows: DeskItem[]) {
    render(DeskWaiting, {
      waiting: { rows, total: rows.length, asking: rows.length, overdue: rows.filter((r) => r.overdue).length },
      rows: 5,
      today: '2026-11-20',
      feed: [],
      later: null,
      loading: false,
      errored: false,
      onretry: () => {},
      locale: 'en',
      contextPath: () => '',
      conversationHref: () => null,
      money: (n: number) => String(n),
      isGhost: () => false,
      ontoggle: () => {},
      onremove: () => {},
      onaccept: () => {},
    });
    return [...document.querySelectorAll('[data-testid="desk-waiting-rows"] > li')];
  }

  it('the cue says the act; a late row says «overdue» there, once, and the rest stand apart', () => {
    const [late, reply, task] = draw([
      item({ id: 'pay', subject: 'Factura Vic', concern: 'money', verbKey: 'remind', overdue: true, day: '2026-11-10' }),
      item({ id: 'rep', subject: 'Teatro Arriaga', repliedAt: '2026-11-19T10:00:00Z' }),
      item({ id: 'tsk', subject: 'Send rider', concern: 'task', verbKey: null, dueDay: '2026-11-22' }),
    ]);
    expect(late!.querySelector('.row__cue')!.textContent).toBe('chase · overdue');
    expect(late!.querySelector('.row__meta')?.textContent ?? '').not.toContain('overdue');
    expect(late!.classList.contains('row--over')).toBe(true);
    expect(reply!.querySelector('.row__cue')!.textContent).toBe('reply');
    expect(reply!.classList.contains('row--split')).toBe(true);
    expect(task!.querySelector('.row__cue')!.textContent).toBe('task');
    expect(task!.classList.contains('row--split')).toBe(false);
  });
});
