import { describe, expect, test } from 'vitest';
import { publicRiderFileHref, riderDiffState, type RiderEvent } from './rider-version';

const ev = (id: string, kind: RiderEvent['kind'], version: number | null, at: string, note: string | null = null): RiderEvent => ({
  id,
  kind,
  version_number: version,
  note,
  created_at: at,
});

describe('riderDiffState', () => {
  test('no master rider is none, whatever the events say', () => {
    expect(riderDiffState(null, []).status).toBe('none');
    const d = riderDiffState(null, [ev('a', 'sent', 1, '2026-11-01T10:00:00Z')]);
    expect(d.status).toBe('none');
    expect(d.sentVersion).toBe(1);
  });

  test('a master with nothing sent is unsent', () => {
    const d = riderDiffState({ version: 2 }, [ev('a', 'adaptation', 2, '2026-11-01T10:00:00Z', 'trípodes')]);
    expect(d).toMatchObject({ status: 'unsent', latestVersion: 2, sentVersion: null, sentAt: null });
    expect(d.adaptations).toHaveLength(1);
  });

  test('the latest sent counts, not the highest', () => {
    const events = [
      ev('a', 'sent', 3, '2026-11-01T10:00:00Z'),
      ev('b', 'sent', 2, '2026-11-12T10:00:00Z'),
    ];
    expect(riderDiffState({ version: 3 }, events)).toMatchObject({
      status: 'outdated',
      sentVersion: 2,
      sentAt: '2026-11-12T10:00:00Z',
    });
  });

  test('sent the latest is current', () => {
    expect(riderDiffState({ version: 2 }, [ev('a', 'sent', 2, '2026-11-12T10:00:00Z')]).status).toBe('current');
  });

  test('a tie in time falls to the later id', () => {
    const at = '2026-11-12T10:00:00Z';
    expect(riderDiffState({ version: 3 }, [ev('0190-a', 'sent', 2, at), ev('0190-b', 'sent', 3, at)]).status).toBe('current');
  });

  test('adaptations come newest first and leave sent out', () => {
    const d = riderDiffState({ version: 1 }, [
      ev('a', 'adaptation', 1, '2026-11-01T10:00:00Z', 'uno'),
      ev('b', 'sent', 1, '2026-11-02T10:00:00Z'),
      ev('c', 'adaptation', 1, '2026-11-03T10:00:00Z', 'dos'),
    ]);
    expect(d.adaptations.map((a) => a.note)).toEqual(['dos', 'uno']);
  });
});

describe('publicRiderFileHref', () => {
  test('a private file goes through the token', () => {
    expect(publicRiderFileHref({ file_url: null, has_private_file: true }, 'tok_1')).toBe('/api/public/show/tok_1/file');
    expect(publicRiderFileHref({ file_url: null, has_private_file: true }, 'a/b')).toBe('/api/public/show/a%2Fb/file');
  });
  test('an http(s) link stays, anything else is nowhere', () => {
    expect(publicRiderFileHref({ file_url: 'https://drive.example/r.pdf', has_private_file: false }, 't')).toBe('https://drive.example/r.pdf');
    expect(publicRiderFileHref({ file_url: 'javascript:alert(1)', has_private_file: false }, 't')).toBeNull();
    expect(publicRiderFileHref({ file_url: null, has_private_file: false }, 't')).toBeNull();
    expect(publicRiderFileHref(null, 't')).toBeNull();
  });
  test('an internal path is never passed on', () => {
    expect(publicRiderFileHref({ file_url: '/api/files/ws/x/asset/abc.pdf', has_private_file: false }, 't')).toBeNull();
    expect(publicRiderFileHref({ file_url: '/api/files/ws/x/asset/abc.pdf' }, 't')).toBeNull();
  });
});
