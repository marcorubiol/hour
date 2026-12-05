import { describe, expect, it } from 'vitest';
import { firstName, hangTickets, legKey, legTakesTicket, pocketDrops, pocketWants, ticketKind, ticketsShown, visibleTickets, type PocketEntry } from './tickets';

const t = (id: string, person_id: string | null, file = id) => ({
  id,
  person_id,
  file_url: `/api/files/ws/w/ticket/${file}.pdf`,
  created_by: null,
});

describe('legKey', () => {
  it('matches the same leg written two ways', () => {
    expect(legKey({ mode: 'train', depart_at: '2026-11-28T08:00:00+00:00', arrive_at: '2026-11-28T09:30:00Z' })).toBe(
      legKey({ mode: 'train', depart_at: '2026-11-28T08:00:00Z', arrive_at: '2026-11-28T09:30:00.000Z' }),
    );
  });
  it('tells two modes apart', () => {
    expect(legKey({ mode: 'train', depart_at: null, arrive_at: null })).not.toBe(legKey({ mode: 'bus', depart_at: null, arrive_at: null }));
  });
});

describe('ticketsShown', () => {
  const names = new Map([
    ['pau', 'Pau Serra'],
    ['anouk', 'Anouk Vidal'],
    ['julia', 'Júlia Mas'],
  ]);
  it('puts yours first, the group next, the others by name', () => {
    const shown = ticketsShown([t('1', 'pau'), t('2', null), t('3', 'julia'), t('4', 'anouk')], 'anouk', names);
    expect(shown.map((s) => s.id)).toEqual(['4', '2', '3', '1']);
    expect(shown[0]).toMatchObject({ mine: true, group: false, name: 'Anouk Vidal' });
    expect(shown[1]).toMatchObject({ mine: false, group: true, name: null });
  });
  it('marks nothing as yours without a person', () => {
    expect(ticketsShown([t('1', 'pau')], null, names)[0].mine).toBe(false);
  });
  it('takes no tickets', () => {
    expect(ticketsShown(undefined, 'pau', names)).toEqual([]);
  });
});

describe('small words', () => {
  it('ticketKind', () => {
    expect(ticketKind('/x/a.pdf')).toBe('pdf');
    expect(ticketKind('/x/a.jpg')).toBe('image');
  });
  it('legTakesTicket', () => {
    expect(legTakesTicket('train')).toBe(true);
    expect(legTakesTicket('taxi')).toBe(false);
  });
  it('firstName', () => {
    expect(firstName('Pau Serra')).toBe('Pau');
    expect(firstName(null)).toBeNull();
  });
});

describe('pocketDrops', () => {
  const now = Date.parse('2026-11-28T10:00:00Z');
  const e = (url: string, day: string, hoursAgo: number, bytes = 1000): PocketEntry => ({ url, day, at: now - hoursAgo * 3_600_000, bytes });
  it('keeps today, tomorrow and yesterday; drops older days', () => {
    const drops = pocketDrops([e('a', '2026-11-28', 1), e('b', '2026-11-29', 1), e('c', '2026-11-27', 30), e('d', '2026-11-26', 50)], '2026-11-28', now);
    expect(drops).toEqual(['d']);
  });
  it('drops a file without a day after two days', () => {
    expect(pocketDrops([e('a', '', 47), e('b', '', 49)], '2026-11-28', now)).toEqual(['b']);
  });
  it('drops the oldest until it fits', () => {
    const drops = pocketDrops([e('a', '2026-11-28', 5, 30), e('b', '2026-11-28', 3, 30), e('c', '2026-11-28', 1, 30)], '2026-11-28', now, 70);
    expect(drops).toEqual(['a']);
  });
});

describe('pocketWants', () => {
  const trips = [
    { day: '2026-11-28', goingIds: ['anouk', 'pau'], stages: [{ tickets: [t('1', 'anouk', 'a'), t('2', 'pau', 'b'), t('3', null, 'c')] }] },
    { day: '2026-11-28', goingIds: ['bernat'], stages: [{ tickets: [t('4', null, 'd')] }] },
    { day: '2026-12-04', goingIds: ['anouk'], stages: [{ tickets: [t('5', 'anouk', 'e')] }] },
  ];
  it('keeps yours and your group\'s, on the days asked', () => {
    expect(pocketWants(trips, 'anouk', ['2026-11-28', '2026-11-29']).map((w) => w.url)).toEqual([
      '/api/files/ws/w/ticket/a.pdf',
      '/api/files/ws/w/ticket/c.pdf',
    ]);
  });
  it('keeps nothing without a person', () => {
    expect(pocketWants(trips, null, ['2026-11-28'])).toEqual([]);
  });
});

describe('pocketDrops with what is visible', () => {
  const now = Date.parse('2026-11-28T10:00:00Z');
  const e = (url: string, day: string): PocketEntry => ({ url: `https://zerotour.test${url}`, day, at: now - 3_600_000, bytes: 10 });
  it('drops a ticket up to tomorrow that is no longer visible; keeps later days', () => {
    const visible = new Set(['/a']);
    expect(pocketDrops([e('/a', '2026-11-28'), e('/b', '2026-11-29'), e('/c', '2026-12-04'), e('/d', '')], '2026-11-28', now, 1e9, visible)).toEqual([
      'https://zerotour.test/b',
      'https://zerotour.test/d',
    ]);
  });
  it('visibleTickets gathers the paths', () => {
    expect([...visibleTickets([{ stages: [{ tickets: [t('1', null, 'x')] }, {}] }])]).toEqual(['/api/files/ws/w/ticket/x.pdf']);
  });
});

describe('hangTickets', () => {
  const leg = (mode: string, d: string) => ({ mode, depart_at: d, arrive_at: null });
  it('hangs each leg its own', () => {
    const out = hangTickets([leg('train', '2026-11-28T08:55:00Z')], [{ id: 's1', ...leg('train', '2026-11-28T08:55:00+00:00'), tickets: [t('1', null)] }]);
    expect(out[0]).toMatchObject({ id: 's1', tickets: [{ id: '1' }] });
  });
  it('hangs nothing on two legs that look the same', () => {
    const same = leg('train', '2026-11-28T08:55:00Z');
    const out = hangTickets([same, same], [{ id: 's1', ...same, tickets: [] }, { id: 's2', ...same, tickets: [t('2', null)] }]);
    expect(out.every((l) => !('id' in l))).toBe(true);
  });
});
