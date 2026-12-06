/**
 * Caras sugeridas (ADR-330, tarea 204 segunda parte). Zerø Tour propone, Marco
 * elige; nada se guarda solo y nada de Brave se guarda.
 *
 * GET  …/face/suggest?workspace_id= → { available } (¿hay clave de Brave?).
 * POST …/face/suggest?workspace_id= {} → { candidates: [{ thumb, url, exp, sig, source }] }:
 *      busca «nombre "organización" ciudad» del dossier; las miniaturas van
 *      dentro (data:), firmadas para el paso siguiente. Cuenta contra el
 *      límite diario del espacio y de la persona.
 * POST … { url, exp, sig } → { image } (data:): descarga ESA imagen, con la
 *      firma de la búsqueda. La pantalla la recorta a 256 px y la guarda por
 *      `POST /api/persons/<id>/face`, el camino de la subida a mano.
 *
 * Las dos POST pasan antes la puerta de escribir la cara (ADR-327).
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { pgGet } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';
import { recordFailure, underLimit } from '$lib/server/rate-limit';
import { BRAVE_THUMB_HOST, MAX_CANDIDATES, SEARCH_LIMITS, dataUri, faceQuery, fetchImage, searchBrave, sign } from '$lib/server/face-suggest';
import { FACE_ERRORS, currentFace, faceGuard, writeFace } from '$lib/server/workspace-person-face';

const PICK_TTL_MS = 15 * 60_000;
const Pick = v.object({ url: v.pipe(v.string(), v.maxLength(2048)), exp: v.number(), sig: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)) });

export const GET: RequestHandler = async (event) => {
  const g = faceGuard(event);
  if (g instanceof Response) return g;
  return jsonNoStore({ available: Boolean(event.platform?.env?.BRAVE_SEARCH_API_KEY) });
};

export const POST: RequestHandler = async (event) => {
  const g = faceGuard(event);
  if (g instanceof Response) return g;
  const key = event.platform?.env?.BRAVE_SEARCH_API_KEY;
  if (!key) return jsonNoStore({ error: 'unavailable' }, 404);
  const body = await event.request.json().catch(() => ({}));
  try {
    // The gate first, writing the face it already has (as the upload does).
    await writeFace(g, await currentFace(g));

    if (body && typeof body === 'object' && 'url' in body) {
      if (!v.is(Pick, body)) return jsonNoStore({ error: 'invalid' }, 400);
      const fresh = body.exp > Date.now() && body.exp < Date.now() + PICK_TTL_MS + 60_000;
      if (!fresh || (await sign(key, [g.ws, g.person, body.url, String(body.exp)])) !== body.sig) {
        return jsonNoStore({ error: 'expired' }, 410);
      }
      const img = await fetchImage(body.url, { maxBytes: 3_000_000, timeoutMs: 8000 });
      if (!img) return jsonNoStore({ error: 'unreachable' }, 502);
      return jsonNoStore({ image: dataUri(img) });
    }

    const kv = event.platform?.env?.RATE_LIMIT;
    const keys = [`face-suggest:ws:${g.ws}`, `face-suggest:p:${g.ws}:${g.person}`] as const;
    const rules = [SEARCH_LIMITS.workspace, SEARCH_LIMITS.person] as const;
    if (!(await underLimit(kv, keys[0], rules[0])) || !(await underLimit(kv, keys[1], rules[1]))) {
      return jsonNoStore({ error: 'rate_limited' }, 429);
    }

    const { data } = await pgGet<{ full_name: string; city: string | null; organization: { name: string } | null }>(
      g.env,
      'workspace_person',
      g.jwt,
      {
        search: {
          workspace_id: `eq.${g.ws}`,
          person_id: `eq.${g.person}`,
          deleted_at: 'is.null',
          select: 'full_name,city,organization:workspace_organization!workspace_person_organization_fkey(name)',
        },
      },
    );
    const who = data[0];
    if (!who?.full_name) return jsonNoStore({ error: 'not_found' }, 404);

    let found;
    try {
      found = await searchBrave(key, faceQuery(who.full_name, who.organization?.name, who.city));
    } catch {
      return jsonNoStore({ error: 'unavailable' }, 503);
    }
    await Promise.all(keys.map((k, i) => recordFailure(kv, k, rules[i]!)));

    const exp = Date.now() + PICK_TTL_MS;
    const thumbs = await Promise.all(
      found.slice(0, MAX_CANDIDATES + 2).map((c) => fetchImage(c.thumb, { maxBytes: 250_000, timeoutMs: 5000, host: BRAVE_THUMB_HOST })),
    );
    const candidates = [];
    for (const [i, c] of found.slice(0, MAX_CANDIDATES + 2).entries()) {
      const img = thumbs[i];
      if (!img || candidates.length >= MAX_CANDIDATES) continue;
      candidates.push({ thumb: dataUri(img), url: c.url, exp, sig: await sign(key, [g.ws, g.person, c.url, String(exp)]), source: c.source });
    }
    return jsonNoStore({ candidates });
  } catch (err) {
    return pgErrorResponse(err, { route: 'POST /api/persons/[key]/face/suggest', requestId: event.locals.requestId }, FACE_ERRORS);
  }
};
