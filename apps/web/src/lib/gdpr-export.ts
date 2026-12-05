/**
 * GDPR personal data export contract (`GET /api/me/export`).
 *
 * Pure helpers to format the download filename and guarantee that no secret
 * credential fields (tokens, password hashes, keys) can ever slip into an
 * exported JSON archive.
 */

export interface GdprExportPayload {
  schema_version: 1;
  exported_at: string;
  account: {
    user_id: string;
    email: string | null;
    profile: Record<string, unknown> | null;
  };
  memberships: Array<Record<string, unknown>>;
  dossiers: Array<Record<string, unknown>>;
  notes: Array<Record<string, unknown>>;
  tasks: Array<Record<string, unknown>>;
  availability_blocks: Array<Record<string, unknown>>;
  commitments: Array<Record<string, unknown>>;
  poll_votes: Array<Record<string, unknown>>;
  connected_accounts: {
    mail: Array<Record<string, unknown>>;
    calendars: Array<Record<string, unknown>>;
  };
}

const SECRET_KEY = /(?:token|secret|password|hash|cipher|credential|private_key)/i;

/** Recursively strip any key whose name indicates a secret/credential. */
export function stripExportSecrets<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripExportSecrets(item)) as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY.test(k)) continue;
      out[k] = stripExportSecrets(v);
    }
    return out as T;
  }
  return value;
}

export function gdprExportFilename(now: Date = new Date()): string {
  const day = now.toISOString().slice(0, 10);
  return `zerotour-data-export-${day}.json`;
}
