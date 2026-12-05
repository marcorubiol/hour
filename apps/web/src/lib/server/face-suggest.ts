/**
 * Caras sugeridas (ADR-330, tarea 204 segunda parte): Zerø Tour busca la cara de
 * una persona de fuera en Brave Search y Marco elige una, o ninguna.
 *
 * Nada de aquí se guarda: los términos de Brave no dejan guardar resultados
 * más allá de lo transitorio. Se busca en cada gesto, las miniaturas viajan
 * dentro de la respuesta (la CSP de la app solo deja `img-src 'self' data:`)
 * y la imagen elegida solo se descarga cuando se toca, con su firma (`sign`)
 * para que el endpoint no sea un proxy abierto.
 */

const BRAVE_IMAGES = 'https://api.search.brave.com/res/v1/images/search';
/** Brave serves its thumbnails from here: the only host a search downloads. */
export const BRAVE_THUMB_HOST = 'imgs.search.brave.com';
export const MAX_CANDIDATES = 6;
/** Search budget (KV, fixed daily window): per space and per person. */
export const SEARCH_LIMITS = {
  workspace: { limit: 20, windowSec: 86_400 },
  person: { limit: 3, windowSec: 86_400 },
};
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export interface Candidate {
  /** The original image: downloaded only when picked. */
  url: string;
  thumb: string;
  source: string;
}

/** Name + organisation (+ city): what tells one homonym from another. */
export function faceQuery(name: string, org?: string | null, city?: string | null): string {
  return [name, org, city]
    .map((s) => (s ?? '').trim())
    .filter(Boolean)
    .map((s) => (/\s/.test(s) ? `"${s.replaceAll('"', '')}"` : s))
    .join(' ')
    .slice(0, 400);
}

/** Brave's image response → candidates with a usable original and a Brave thumbnail. */
export function parseBraveImages(body: unknown, max = MAX_CANDIDATES * 2): Candidate[] {
  const results = (body as { results?: unknown })?.results;
  if (!Array.isArray(results)) return [];
  const out: Candidate[] = [];
  for (const r of results as Array<Record<string, unknown>>) {
    const url = (r?.properties as { url?: unknown } | undefined)?.url;
    const thumb = (r?.thumbnail as { src?: unknown } | undefined)?.src;
    if (typeof url !== 'string' || typeof thumb !== 'string') continue;
    if (!safeImageUrl(url) || safeImageUrl(thumb)?.hostname !== BRAVE_THUMB_HOST) continue;
    out.push({ url, thumb, source: typeof r.source === 'string' ? r.source : '' });
    if (out.length >= max) break;
  }
  return out;
}

function privateIPv4(host: string): boolean {
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || (b === 0 && Number(m[3]) === 0))) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

/**
 * SSRF guard: only http(s) to a public name or address on the default port,
 * without credentials. IPv6 literals are refused outright (a face never lives
 * at one), and the WHATWG parser has already turned `2130706433` or `0x7f.1`
 * into dotted IPv4. A Worker resolves names itself and cannot reach a private
 * network; this keeps it from even asking.
 */
export function safeImageUrl(raw: string): URL | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase();
  if (!host.includes('.') || host.startsWith('[')) return null;
  if (/(^|\.)(localhost|local|internal|lan|home|arpa)$/.test(host)) return null;
  if (privateIPv4(host)) return null;
  return u;
}

/**
 * Download one image: guarded on every redirect hop, image types only,
 * capped in size and time. Null for anything else.
 */
export async function fetchImage(
  raw: string,
  opts: { maxBytes: number; timeoutMs: number; fetchFn?: typeof fetch; host?: string },
): Promise<{ bytes: Uint8Array; type: string } | null> {
  const fetchFn = opts.fetchFn ?? fetch;
  const signal = AbortSignal.timeout(opts.timeoutMs);
  let next = raw;
  try {
    for (let hop = 0; hop < 4; hop++) {
      const u = safeImageUrl(next);
      if (!u || (opts.host && u.hostname !== opts.host)) return null;
      const res = await fetchFn(u.toString(), { redirect: 'manual', signal, headers: { accept: 'image/*' } });
      if (res.status >= 300 && res.status < 400) {
        const to = res.headers.get('location');
        if (!to) return null;
        next = new URL(to, u).toString();
        continue;
      }
      const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
      if (!res.ok || !IMAGE_TYPES.has(type) || !res.body) return null;
      if (Number(res.headers.get('content-length') ?? 0) > opts.maxBytes) return null;
      const reader = res.body.getReader();
      const parts: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > opts.maxBytes) {
          await reader.cancel();
          return null;
        }
        parts.push(value);
      }
      const bytes = new Uint8Array(size);
      let at = 0;
      for (const p of parts) {
        bytes.set(p, at);
        at += p.byteLength;
      }
      return { bytes, type };
    }
    return null;
  } catch {
    return null;
  }
}

export function dataUri(img: { bytes: Uint8Array; type: string }): string {
  let s = '';
  for (let i = 0; i < img.bytes.length; i += 0x8000) s += String.fromCharCode(...img.bytes.subarray(i, i + 0x8000));
  return `data:${img.type};base64,${btoa(s)}`;
}

/** Ask Brave. Throws on a non-2xx answer; the caller says «unavailable». */
export async function searchBrave(key: string, q: string, fetchFn: typeof fetch = fetch): Promise<Candidate[]> {
  const url = `${BRAVE_IMAGES}?${new URLSearchParams({ q, count: String(MAX_CANDIDATES * 3), safesearch: 'strict', spellcheck: 'false' })}`;
  const res = await fetchFn(url, {
    headers: { accept: 'application/json', 'X-Subscription-Token': key },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`brave_${res.status}`);
  return parseBraveImages(await res.json());
}

/**
 * The pick's signature: HMAC over space, person, image and expiry, keyed with
 * the Brave key itself (a secret only the Worker holds). Without it the pick
 * would download any URL a client sends.
 */
export async function sign(key: string, parts: string[]): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(parts.join('\n')));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
