/**
 * The master rider of a show and what each venue has of it (tarea 199,
 * `20261201210000_master_rider_versions`).
 *
 * The master is a list of immutable versions (`project_rider_version`); each
 * performance keeps its own history (`performance_rider_event`): which version
 * was sent (`sent`) and the venue's adaptations (`adaptation`). One question
 * here: does this venue have the latest? `riderDiffState` answers it for the
 * ficha's «Papeles» and the API alike.
 */

export interface RiderVersion {
  id: string;
  version: number;
  title: string;
  summary: string | null;
  file_url: string | null;
  change_note: string | null;
  created_at: string;
}

export interface RiderEvent {
  id: string;
  kind: 'sent' | 'adaptation';
  version_number: number | null;
  note: string | null;
  created_at: string;
}

/** none: the show has no master rider · unsent: it has one, this venue got none · current / outdated. */
export type RiderStatus = 'none' | 'unsent' | 'current' | 'outdated';

export interface RiderDiff {
  status: RiderStatus;
  latestVersion: number | null;
  sentVersion: number | null;
  sentAt: string | null;
  /** The venue's adaptations, newest first. */
  adaptations: RiderEvent[];
}

/** Newest first: by time, then by id (uuid v7 grows with time) for a tie. */
function newestFirst(a: RiderEvent, b: RiderEvent): number {
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

export function riderDiffState(latestMaster: Pick<RiderVersion, 'version'> | null, events: readonly RiderEvent[]): RiderDiff {
  const sorted = [...events].sort(newestFirst);
  const sent = sorted.find((e) => e.kind === 'sent' && e.version_number != null) ?? null;
  const adaptations = sorted.filter((e) => e.kind === 'adaptation');
  const latestVersion = latestMaster?.version ?? null;
  const sentVersion = sent?.version_number ?? null;
  const status: RiderStatus =
    latestVersion == null
      ? 'none'
      : sentVersion == null
        ? 'unsent'
        : sentVersion < latestVersion
          ? 'outdated'
          : 'current';
  return { status, latestVersion, sentVersion, sentAt: sent?.created_at ?? null, adaptations };
}

/**
 * Where the public sheet links a rider's file: a private file of the space
 * through the token's own door (`/api/public/show/<token>/file`; the RPC only
 * says `has_private_file`, never the internal path), an http(s) link as it
 * is, anything else nowhere. An internal `/api/files/` path is never passed
 * on, whoever sent it.
 */
export function publicRiderFileHref(
  rider: { file_url: string | null; has_private_file?: boolean | null } | null | undefined,
  token: string,
): string | null {
  if (!rider) return null;
  if (rider.has_private_file === true) return `/api/public/show/${encodeURIComponent(token)}/file`;
  const url = rider.file_url;
  return url && /^https?:\/\/\S+$/i.test(url) ? url : null;
}

/** What `get_public_show` answers for a token: only what is public. */
export interface PublicShow {
  project_name: string;
  workspace_name: string;
  headline: string | null;
  public_notes: string | null;
  contact_email: string | null;
  current_rider: {
    version: number;
    title: string;
    summary: string | null;
    /** An http(s) link; never a private file's path (see `has_private_file`). */
    file_url: string | null;
    /** The current rider is a private file of the space, served by `./file`. */
    has_private_file: boolean;
    change_note: string | null;
    created_at: string;
  } | null;
  history: Array<{ version: number; title: string; change_note: string | null; created_at: string }>;
}
