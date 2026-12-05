import { describe, expect, test } from 'vitest';
import { gdprExportFilename, stripExportSecrets } from './gdpr-export';

describe('gdpr-export helpers', () => {
  test('strips nested secret/token/hash keys while keeping user data intact', () => {
    const cleaned = stripExportSecrets({
      user_id: 'u-1',
      full_name: 'Marco',
      public_token_hash: 'deadbeef',
      access_token: 'secret-tok',
      nested: [{ email: 'a@b.com', refresh_token_cipher: 'xyz', label: 'Work' }],
    });
    expect(cleaned).toEqual({
      user_id: 'u-1',
      full_name: 'Marco',
      nested: [{ email: 'a@b.com', label: 'Work' }],
    });
  });

  test('builds deterministic YYYY-MM-DD filename', () => {
    expect(gdprExportFilename(new Date('2026-12-02T10:30:00Z'))).toBe('zerotour-data-export-2026-12-02.json');
  });
});
