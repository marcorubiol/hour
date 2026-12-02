import { describe, expect, test } from 'vitest';
import {
  groupPollVoters,
  pollOptionDayKey,
  pollOptionHasConflict,
  publicPollPath,
  tallyPollOptions,
  type DatePollOption,
  type DatePollVote,
} from './date-poll';

const OPTS: DatePollOption[] = [
  { id: 'opt-1', starts_at: '2026-12-10T00:00:00Z', ends_at: null, all_day: true, label: null, position: 0 },
  { id: 'opt-2', starts_at: '2026-12-11T00:00:00Z', ends_at: null, all_day: true, label: null, position: 1 },
  { id: 'opt-3', starts_at: '2026-12-12T10:00:00Z', ends_at: '2026-12-12T13:00:00Z', all_day: false, label: 'Mañana', position: 2 },
];

describe('date-poll tallies and conflicts', () => {
  test('marks unanimous yes as worksForAll & recommended, and yes+maybe as partialFit', () => {
    const votes: DatePollVote[] = [
      { option_id: 'opt-1', voter_user_id: 'u1', voter_key: 'u:u1', voter_name: 'Anna', response: 'yes', updated_at: '2026-12-02T10:00:00Z' },
      { option_id: 'opt-2', voter_user_id: 'u1', voter_key: 'u:u1', voter_name: 'Anna', response: 'yes', updated_at: '2026-12-02T10:00:00Z' },
      { option_id: 'opt-3', voter_user_id: 'u1', voter_key: 'u:u1', voter_name: 'Anna', response: 'no', updated_at: '2026-12-02T10:00:00Z' },
      { option_id: 'opt-1', voter_user_id: null, voter_key: 'e:marc', voter_name: 'Marc', response: 'yes', updated_at: '2026-12-02T10:05:00Z' },
      { option_id: 'opt-2', voter_user_id: null, voter_key: 'e:marc', voter_name: 'Marc', response: 'maybe', updated_at: '2026-12-02T10:05:00Z' },
      { option_id: 'opt-3', voter_user_id: null, voter_key: 'e:marc', voter_name: 'Marc', response: 'yes', updated_at: '2026-12-02T10:05:00Z' },
    ];

    const tallies = tallyPollOptions(OPTS, votes);
    expect(tallies.get('opt-1')).toMatchObject({
      yes: 2,
      maybe: 0,
      no: 0,
      totalVoters: 2,
      worksForAll: true,
      partialFit: false,
      recommended: true,
    });
    expect(tallies.get('opt-2')).toMatchObject({
      yes: 1,
      maybe: 1,
      no: 0,
      totalVoters: 2,
      worksForAll: false,
      partialFit: true,
      recommended: false,
    });
    expect(tallies.get('opt-3')).toMatchObject({
      yes: 1,
      maybe: 0,
      no: 1,
      worksForAll: false,
      partialFit: false,
      recommended: false,
    });
  });

  test('orders internal members before external guests in groupPollVoters', () => {
    const voters = groupPollVoters([
      { option_id: 'opt-1', voter_user_id: null, voter_key: 'e:ana', voter_name: 'Ana', response: 'yes', updated_at: '2026-12-02T10:00:00Z' },
      { option_id: 'opt-1', voter_user_id: 'u1', voter_key: 'u:u1', voter_name: 'Zoe', response: 'yes', updated_at: '2026-12-02T10:01:00Z' },
    ]);
    expect(voters.map((v) => `${v.kind}:${v.name}`)).toEqual(['member:Zoe', 'guest:Ana']);
  });

  test('detects busy-day conflicts in viewer timezone and formats public path', () => {
    const busy = new Set(['2026-12-10', '2026-12-12']);
    expect(pollOptionDayKey(OPTS[0]!, 'Europe/Madrid')).toBe('2026-12-10');
    expect(pollOptionHasConflict(OPTS[0]!, busy, 'Europe/Madrid')).toBe(true);
    expect(pollOptionHasConflict(OPTS[1]!, busy, 'Europe/Madrid')).toBe(false);
    expect(pollOptionHasConflict(OPTS[2]!, busy, 'Europe/Madrid')).toBe(true);
    expect(publicPollPath('abc123')).toBe('/public/poll/abc123');
  });
});
