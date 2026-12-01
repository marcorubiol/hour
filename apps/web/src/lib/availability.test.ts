import { describe, expect, it } from 'vitest';
import { buildAvailabilityPatch } from './availability';

const BASE = {
  starts_on: '2026-12-10',
  ends_on: '2026-12-12',
  certainty: 'unavailable' as const,
  note: 'Boda',
};

describe('buildAvailabilityPatch', () => {
  it('returns null when nothing changed (ignoring surrounding whitespace in note)', () => {
    expect(
      buildAvailabilityPatch(BASE, {
        starts_on: '2026-12-10',
        ends_on: '2026-12-12',
        certainty: 'unavailable',
        note: '  Boda  ',
      }),
    ).toBeNull();
  });

  it('returns only the changed fields and normalizes blank note to null', () => {
    expect(
      buildAvailabilityPatch(BASE, {
        starts_on: '2026-12-10',
        ends_on: '2026-12-14',
        certainty: 'tentative',
        note: '   ',
      }),
    ).toEqual({
      ends_on: '2026-12-14',
      certainty: 'tentative',
      note: null,
    });
  });

  it('treats null and empty string notes as identical', () => {
    expect(
      buildAvailabilityPatch(
        { ...BASE, note: null },
        { starts_on: '2026-12-10', ends_on: '2026-12-12', certainty: 'unavailable', note: '' },
      ),
    ).toBeNull();
  });
});
