/**
 * THE POCKET (G5, ADR-292): the files of a day of travel, kept on the phone
 * so they open in a basement or on the road without a signal.
 *
 * The answers of the app (the day's sheet, the trip, the hotel) already live
 * on the device (ADR-144, `offline/query-cache.ts`); this keeps the files they
 * point at, which the server never lets a cache hold (`no-store`): the
 * tickets of the legs (ADR-291). In the Cache Storage `zerotour-pocket`, under
 * the file's own address, so the service worker can answer that address
 * without a network (`vite.config.ts`), and the page can draw it itself where
 * there is no worker.
 *
 * What goes in: a ticket once opened, and the viewer's own tickets of today
 * and tomorrow, asked for when Hoy opens with a network (`$lib/tickets`
 * `pocketWants`). Each file says the day it is for; `prunePocket` drops what
 * is older than yesterday and, past `POCKET_MAX_BYTES`, the oldest saved.
 * A logout or another user's login wipes it with the answers
 * (`wipeQueryCache`). Off under an automated browser unless the page opts in,
 * like the device cache.
 */

import { SvelteSet } from 'svelte/reactivity';
import { automatedWithoutOptIn, cacheEpoch } from '$lib/offline/query-cache';
import { pocketDrops, type PocketEntry } from '$lib/tickets';

export const POCKET_CACHE = 'zerotour-pocket';
const DAY_HEADER = 'x-pocket-day';
const AT_HEADER = 'x-pocket-at';

/** What is in the pocket now (the files' addresses), for the «guardado» marks. */
export const pocketSaved = new SvelteSet<string>();

let loaded: Promise<void> | null = null;

export function pocketOn(): boolean {
  return typeof caches !== 'undefined' && !automatedWithoutOptIn();
}

const pathOf = (url: string) => new URL(url, location.origin).pathname;

/** Read once what the pocket holds, for the marks. Idempotent. */
export function loadPocket(): Promise<void> {
  if (!pocketOn()) return Promise.resolve();
  loaded ??= (async () => {
    try {
      const cache = await caches.open(POCKET_CACHE);
      for (const req of await cache.keys()) pocketSaved.add(pathOf(req.url));
    } catch {
      // A store that does not open is an empty pocket.
    }
  })();
  return loaded;
}

async function entries(cache: Cache): Promise<PocketEntry[]> {
  const out: PocketEntry[] = [];
  for (const req of await cache.keys()) {
    const res = await cache.match(req);
    if (!res) continue;
    out.push({
      url: req.url,
      day: res.headers.get(DAY_HEADER) ?? '',
      at: Number(res.headers.get(AT_HEADER) ?? '0'),
      bytes: Number(res.headers.get('content-length') ?? '0'),
    });
  }
  return out;
}

/** Downloads on their way (one per file) and recent refusals (not asked again for a while, Neon M7). */
const inflight = new Map<string, Promise<boolean>>();
const refused = new Map<string, number>();
const REFUSED_MS = 10 * 60_000;

/**
 * Keep a file in the pocket, for `day` ('' when opened outside a trip).
 * Already there for the same day, nothing is asked. Never throws: a full or
 * private store only means the file needs the network.
 */
export function savePocket(url: string, day = ''): Promise<boolean> {
  if (!pocketOn()) return Promise.resolve(false);
  const at = refused.get(url);
  if (at && Date.now() - at < REFUSED_MS) return Promise.resolve(false);
  const going = inflight.get(url);
  if (going) return going;
  const p = keep(url, day).finally(() => inflight.delete(url));
  inflight.set(url, p);
  return p;
}

async function keep(url: string, day: string): Promise<boolean> {
  // A logout while the file travels must not bring the pocket back (review M1).
  const startedAt = cacheEpoch();
  try {
    const cache = await caches.open(POCKET_CACHE);
    const had = await cache.match(url);
    if (had && (had.headers.get(DAY_HEADER) ?? '') >= day) {
      pocketSaved.add(pathOf(url));
      return true;
    }
    const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) {
      refused.set(url, Date.now());
      return false;
    }
    const blob = await r.blob();
    if (cacheEpoch() !== startedAt) return false;
    await cache.put(
      url,
      new Response(blob, {
        headers: {
          'content-type': r.headers.get('content-type') ?? blob.type,
          'content-length': String(blob.size),
          [DAY_HEADER]: day,
          [AT_HEADER]: String(Date.now()),
        },
      }),
    );
    pocketSaved.add(pathOf(url));
    return true;
  } catch {
    return false;
  }
}

/** Drop what is old, over the limit, or no longer visible (`pocketDrops`). */
export async function prunePocket(today: string, visible: ReadonlySet<string> | null = null): Promise<void> {
  if (!pocketOn()) return;
  try {
    const cache = await caches.open(POCKET_CACHE);
    for (const url of pocketDrops(await entries(cache), today, Date.now(), undefined, visible)) {
      await cache.delete(url);
      pocketSaved.delete(pathOf(url));
    }
  } catch {
    // Pruning is housekeeping: a failure waits for the next open.
  }
}

/** Take one file out (a ticket removed). */
export async function dropPocket(url: string): Promise<void> {
  pocketSaved.delete(pathOf(url));
  if (typeof caches === 'undefined') return;
  try {
    await (await caches.open(POCKET_CACHE)).delete(url);
  } catch {
    // Pruning catches it later.
  }
}

/** The file as a `data:` address (the CSP has no `blob:`), or null if not kept. */
export async function pocketDataUrl(url: string): Promise<string | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const res = await (await caches.open(POCKET_CACHE)).match(url);
    if (!res) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Forget every file (logout, another user). */
export async function clearPocket(): Promise<void> {
  pocketSaved.clear();
  refused.clear();
  loaded = null;
  if (typeof caches === 'undefined') return;
  try {
    await caches.delete(POCKET_CACHE);
  } catch {
    // Nothing to forget.
  }
}

/** Without a network, can the browser itself open the file's address? Only with a worker in charge. */
export function workerServes(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.serviceWorker?.controller);
}
