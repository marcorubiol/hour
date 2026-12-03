/**
 * La cara de una persona de fuera (ADR-327, tarea 204, primera parte): una
 * foto subida A MANO desde su ficha. Va al dossier del espacio
 * (`workspace_person.face_url`), nunca a la persona portable (`person`).
 *
 * POST /api/persons/<person_id>/face?workspace_id=<espacio> (cuerpo: un JPEG
 *     cuadrado, ya recortado y reducido por la pantalla) → { face_url }.
 * DELETE (la misma ruta) → { face_url: null }; el fichero se borra si ningún
 *     otro dossier del espacio lo lleva.
 *
 * La puerta es `set_workspace_person_face` (la del resto del dossier: quien
 * escribe personas en el espacio y lee esta). Se pregunta ANTES de escribir en
 * R2, dejando la cara que tenía: nadie llena la carpeta de un espacio ajeno.
 */

import type { RequestHandler } from './$types';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';
import { putPrivateFile, readFileUpload } from '$lib/server/files';
import { FACE_ERRORS as ERRORS, currentFace as current, dropOldFace as dropOld, faceGuard as guard, writeFace as write } from '$lib/server/workspace-person-face';

export const POST: RequestHandler = async (event) => {
  const g = guard(event);
  if (g instanceof Response) return g;
  try {
    // The gate first, writing the face it already has: refused here, nothing reaches R2.
    const old = await current(g);
    await write(g, old);
    const bytes = await readFileUpload(event.request, 'face');
    if (bytes === 'too_large') return jsonNoStore({ error: 'too_large' }, 413);
    if (bytes === 'unsupported') return jsonNoStore({ error: 'unsupported' }, 415);
    const url = await putPrivateFile(g.bucket, g.ws, 'face', bytes, g.sub);
    await write(g, url);
    await dropOld(g, old, url);
    return jsonNoStore({ face_url: url });
  } catch (err) {
    return pgErrorResponse(err, { route: 'POST /api/persons/[key]/face', requestId: event.locals.requestId }, ERRORS);
  }
};

export const DELETE: RequestHandler = async (event) => {
  const g = guard(event);
  if (g instanceof Response) return g;
  try {
    const old = await current(g);
    await write(g, null);
    await dropOld(g, old, null);
    return jsonNoStore({ face_url: null });
  } catch (err) {
    return pgErrorResponse(err, { route: 'DELETE /api/persons/[key]/face', requestId: event.locals.requestId }, ERRORS);
  }
};
