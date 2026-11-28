import { describe, expect, it } from 'vitest';
import { floorFive, iterateDeparture, leaveAlert, leaveRefresh, leaveTtl, leaveWritten, legEnd, nextRoadLeg, parseDuration } from './leave';

const H = 3_600_000;

describe('leave (G3)', () => {
  it('reads Google durations', () => {
    expect(parseDuration('165s')).toBe(165);
    expect(parseDuration('12.6s')).toBe(13);
    expect(parseDuration('PT3M')).toBeNull();
    expect(parseDuration(undefined)).toBeNull();
  });

  it('the written leg: a car or a taxi with both hours, never a train', () => {
    expect(leaveWritten({ mode: 'car', depart_at: '2026-11-28T06:30:00Z', arrive_at: '2026-11-28T08:30:00Z' })).toMatchObject({ seconds: 7200, traffic: false });
    expect(leaveWritten({ mode: 'train', depart_at: '2026-11-28T06:30:00Z', arrive_at: '2026-11-28T08:30:00Z' })).toBeNull();
    expect(leaveWritten({ mode: 'car', depart_at: null, arrive_at: '2026-11-28T08:30:00Z' })).toBeNull();
  });

  it('stops at the third call even if the answers keep moving', async () => {
    const answers = [3600, 4200, 4800, 5400];
    const r = await iterateDeparture(10 * H, 0, 3600, async () => answers.shift() ?? null);
    expect(r).toEqual({ departMs: 10 * H - 4800_000, seconds: 4800, calls: 3 });
  });

  it('settles in two calls when Google agrees within three minutes', async () => {
    const answers = [4000, 4100];
    const r = await iterateDeparture(10 * H, 0, 3600, async () => answers.shift() ?? null);
    expect(r?.calls).toBe(2);
    expect(r?.seconds).toBe(4100);
  });

  it('null when Google never answers', async () => {
    expect(await iterateDeparture(10 * H, 0, 3600, async () => null)).toBeNull();
  });

  it('asks again sooner as the departure nears', () => {
    expect(leaveTtl(3 * 24 * H, 0)).toBe(1800);
    expect(leaveTtl(10 * H, 0)).toBe(1800);
    expect(leaveTtl(2 * H, 0)).toBe(900);
    expect(leaveRefresh(10 * H, 0)).toBe(2 * H);
    expect(leaveRefresh(2 * H, 0)).toBe(15 * 60_000);
  });

  it('a refresh with Google\'s last answer costs one call when it agrees', async () => {
    const one = [4100];
    expect(await iterateDeparture(10 * H, 0, 4000, async () => one.shift() ?? null, 3, true)).toEqual({ departMs: 10 * H - 4100_000, seconds: 4100, calls: 1 });
    const moved = [5000, 5050];
    expect((await iterateDeparture(10 * H, 0, 4000, async () => moved.shift() ?? null, 3, true))?.calls).toBe(2);
    expect(await iterateDeparture(10 * H, 0, 4000, async () => null, 3, true)).toBeNull();
  });

  it('«sal en 15 min», «sal ya», nothing before or after', () => {
    const leave = 10 * H;
    const arrive = 12 * H;
    expect(leaveAlert(leave, arrive, leave - 45 * 60_000)).toBeNull();
    expect(leaveAlert(leave, arrive, leave - 15 * 60_000)).toEqual({ kind: 'soon', minutes: 15 });
    expect(leaveAlert(leave, arrive, leave + 60_000)).toEqual({ kind: 'now' });
    expect(leaveAlert(leave, arrive, leave + 25 * 60_000)).toBeNull();
    expect(leaveAlert(leave, arrive, arrive)).toBeNull();
  });

  it('floors to five minutes', () => {
    expect(new Date(floorFive(Date.parse('2026-11-28T06:07:59Z'))).toISOString()).toBe('2026-11-28T06:05:00.000Z');
  });

  it('the next road leg not yet arrived, with both ends', () => {
    const legs = [
      { mode: 'car' as const, from_city: 'Barcelona', from_place: null, to_city: 'Fraga', to_place: null, depart_at: '2026-11-28T06:30:00Z', arrive_at: '2026-11-28T08:30:00Z' },
      { mode: 'train' as const, from_city: 'A', from_place: null, to_city: 'B', to_place: null, depart_at: '2026-11-28T07:00:00Z', arrive_at: '2026-11-28T08:00:00Z' },
      { mode: 'car' as const, from_city: 'Fraga', from_place: null, to_city: 'Zaragoza', to_place: null, depart_at: '2026-11-28T08:50:00Z', arrive_at: '2026-11-28T10:15:00Z' },
    ];
    expect(nextRoadLeg(legs, Date.parse('2026-11-28T05:00:00Z'))?.to_city).toBe('Fraga');
    expect(nextRoadLeg(legs, Date.parse('2026-11-28T09:00:00Z'))?.to_city).toBe('Zaragoza');
    expect(nextRoadLeg(legs, Date.parse('2026-11-28T11:00:00Z'))).toBeNull();
    // A taxi from the station to the venue, in one city, is not a road leg to time.
    const taxi = { mode: 'taxi' as const, from_city: 'Zaragoza', from_place: 'Delicias', to_city: 'Zaragoza', to_place: 'Teatro', depart_at: '2026-11-28T10:25:00Z', arrive_at: '2026-11-28T10:40:00Z' };
    expect(nextRoadLeg([taxi], Date.parse('2026-11-28T10:00:00Z'))).toBeNull();
    expect(nextRoadLeg([{ ...taxi, to_city: 'Huesca' }], Date.parse('2026-11-28T10:00:00Z'))?.to_city).toBe('Huesca');
  });

  it('a leg end as an address: the venue first, the city once', () => {
    expect(legEnd('Poblenou', 'Barcelona', 'ES')).toBe('Poblenou, Barcelona, ES');
    expect(legEnd('Barcelona', 'Barcelona', null)).toBe('Barcelona');
    expect(legEnd('Teatro', 'Zaragoza', 'ES', { address: 'Calle Doctor Cerrada 1', city: 'Zaragoza' })).toBe('Calle Doctor Cerrada 1, Zaragoza, ES');
    expect(legEnd(null, null, null)).toBeNull();
  });
});
