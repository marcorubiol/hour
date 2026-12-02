/**
 * Candidate dates poll (Doodle/When2meet integrated + revocable public link).
 *
 * Shared schemas, types, tally/ranking logic, and Planner conflict cross-check
 * used by internal API routes, the Planner poll dialog, and `/public/poll/[token]`.
 */

import * as v from 'valibot';
import { realIsoInstant, dayInTz } from './datetime';

export const POLL_RESPONSES = ['yes', 'maybe', 'no'] as const;
export type PollResponse = (typeof POLL_RESPONSES)[number];

export const POLL_STATUSES = ['open', 'closed', 'cancelled'] as const;
export type PollStatus = (typeof POLL_STATUSES)[number];

export const POLL_KINDS = ['rehearsal', 'residency', 'press', 'other', 'travel_day', 'day_off'] as const;
export type PollKind = (typeof POLL_KINDS)[number];

export interface DatePollOption {
  id: string;
  poll_id?: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  label: string | null;
  position: number;
}

export interface DatePollVote {
  id?: string;
  poll_id?: string;
  option_id: string;
  voter_user_id?: string | null;
  voter_name: string;
  voter_key?: string;
  voter_kind?: 'member' | 'guest';
  response: PollResponse;
  note?: string | null;
  updated_at: string;
}

export interface DatePoll {
  id: string;
  workspace_id: string;
  project_id: string;
  line_id: string | null;
  kind: PollKind;
  title: string;
  notes: string | null;
  status: PollStatus;
  chosen_option_id: string | null;
  created_date_id: string | null;
  has_public_link: boolean;
  public_token_expires_at: string | null;
  public_token_revoked_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  project?: { id: string; name: string; accent: string | null; initials: string | null } | null;
  options: DatePollOption[];
  votes: DatePollVote[];
}

export interface PublicDatePoll {
  title: string;
  kind: PollKind;
  status: PollStatus;
  project_name: string | null;
  chosen_option_id: string | null;
  options: DatePollOption[];
  votes: Array<{
    option_id: string;
    voter_name: string;
    voter_kind: 'member' | 'guest';
    response: PollResponse;
    updated_at: string;
  }>;
}

export const POLL_TOKEN_RE = /^[0-9a-f]{64}$/i;

export function publicPollPath(token: string): string {
  return `/public/poll/${encodeURIComponent(token)}`;
}

// ── Valibot schemas ─────────────────────────────────────────────────────────
const OptionInputSchema = v.object({
  starts_at: realIsoInstant,
  ends_at: v.optional(v.nullable(realIsoInstant)),
  all_day: v.optional(v.boolean()),
  label: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(120)))),
});

export const DatePollCreateSchema = v.object({
  project_id: v.pipe(v.string(), v.uuid()),
  kind: v.optional(v.picklist(POLL_KINDS)),
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(200)),
  notes: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(2000)))),
  line_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
  with_public_link: v.optional(v.boolean()),
  options: v.pipe(v.array(OptionInputSchema), v.minLength(2), v.maxLength(20)),
});

const VoteEntrySchema = v.object({
  option_id: v.pipe(v.string(), v.uuid()),
  response: v.picklist(POLL_RESPONSES),
  note: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(200)))),
});

export const DatePollVoteSchema = v.object({
  votes: v.pipe(v.array(VoteEntrySchema), v.minLength(1), v.maxLength(20)),
});

export const PublicDatePollVoteSchema = v.object({
  voter_name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80)),
  votes: v.pipe(v.array(VoteEntrySchema), v.minLength(1), v.maxLength(20)),
});

export const DatePollCloseSchema = v.object({
  option_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
});

// ── Tallies & ranking ───────────────────────────────────────────────────────
export interface OptionTally {
  optionId: string;
  yes: number;
  maybe: number;
  no: number;
  /** Number of distinct respondents across the whole poll. */
  totalVoters: number;
  /** Every respondent answered `yes` (and at least 1 person answered). */
  worksForAll: boolean;
  /** No respondent answered `no`, everyone answered `yes` or `maybe`, with at least 1 `maybe`. */
  partialFit: boolean;
  /** Whether this option ties for the best available score (with >= 1 yes). */
  recommended: boolean;
  score: number;
}

export interface PollVoterSummary {
  key: string;
  name: string;
  kind: 'member' | 'guest';
  byOption: Record<string, PollResponse>;
}

/** Group votes into distinct respondents (members first, then guests, alphabetically). */
export function groupPollVoters(votes: DatePollVote[]): PollVoterSummary[] {
  const byKey = new Map<string, PollVoterSummary>();
  for (const vote of votes) {
    const kind: 'member' | 'guest' =
      vote.voter_kind ?? (vote.voter_user_id ? 'member' : 'guest');
    const key = vote.voter_key ?? `${kind === 'member' ? 'm' : 'g'}:${vote.voter_name.trim().toLowerCase()}`;
    let row = byKey.get(key);
    if (!row) {
      row = { key, name: vote.voter_name, kind, byOption: {} };
      byKey.set(key, row);
    }
    row.byOption[vote.option_id] = vote.response;
  }
  return [...byKey.values()].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'member' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

/** Tally each option and mark which ones work for everyone, partially fit, or lead. */
export function tallyPollOptions(
  options: readonly Pick<DatePollOption, 'id'>[],
  votes: readonly DatePollVote[],
): Map<string, OptionTally> {
  const voters = groupPollVoters([...votes]);
  const totalVoters = voters.length;
  const map = new Map<string, OptionTally>();

  for (const opt of options) {
    let yes = 0;
    let maybe = 0;
    let no = 0;
    for (const voter of voters) {
      const r = voter.byOption[opt.id];
      if (r === 'yes') yes += 1;
      else if (r === 'maybe') maybe += 1;
      else if (r === 'no') no += 1;
    }
    const worksForAll = totalVoters > 0 && yes === totalVoters && no === 0;
    const partialFit =
      totalVoters > 0 && !worksForAll && no === 0 && yes + maybe === totalVoters && maybe > 0;
    const score = yes * 2 + maybe - no * 3;
    map.set(opt.id, {
      optionId: opt.id,
      yes,
      maybe,
      no,
      totalVoters,
      worksForAll,
      partialFit,
      recommended: false,
      score,
    });
  }

  if (totalVoters > 0) {
    let bestScore = -Infinity;
    for (const tally of map.values()) {
      if (tally.yes > 0 && tally.score > bestScore) bestScore = tally.score;
    }
    if (bestScore > -Infinity) {
      for (const tally of map.values()) {
        if (tally.yes > 0 && tally.score === bestScore) tally.recommended = true;
      }
    }
  }

  return map;
}

/** Return the calendar day (`YYYY-MM-DD`) of a poll option in the viewer's timezone. */
export function pollOptionDayKey(
  opt: Pick<DatePollOption, 'starts_at' | 'all_day'>,
  viewerTz: string,
): string {
  if (opt.all_day) return opt.starts_at.slice(0, 10);
  return dayInTz(opt.starts_at, viewerTz);
}

/** Check if an option's calendar day overlaps a set of busy `YYYY-MM-DD` days in Planner. */
export function pollOptionHasConflict(
  opt: Pick<DatePollOption, 'starts_at' | 'all_day'>,
  busyDays: ReadonlySet<string>,
  viewerTz: string,
): boolean {
  return busyDays.has(pollOptionDayKey(opt, viewerTz));
}
