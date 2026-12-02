/**
 * Subir un fichero privado del espacio (ADR-272): la foto del ticket de un
 * gasto, el billete de un tramo. Una foto se reduce en el navegador (un
 * Worker no redimensiona, y desde la sala la red es la que es); un PDF va tal
 * cual. Devuelve la ruta que se guarda en la fila (`expense.receipt_url`).
 */

import { ApiError, uploadBlob } from '$lib/api';
import { shrinkImage } from '$lib/image-shrink';

export type PrivateFileUse = 'receipt' | 'ticket' | 'asset';

/** Lo que el campo de fichero acepta: la cámara o una foto, o un PDF. */
export const PRIVATE_FILE_ACCEPT = 'image/*,application/pdf';

/** A ticket names its leg (`stage`): the server asks whether you may hang it there (ADR-291). */
export async function uploadPrivateFile(workspaceId: string, use: PrivateFileUse, file: File, opts: { stage?: string } = {}): Promise<string> {
  // Neither a PDF nor a photo the browser can read: said as the server would (415).
  if (file.type !== 'application/pdf' && !file.type.startsWith('image/')) throw new ApiError(415, 'unsupported');
  const blob =
    file.type === 'application/pdf'
      ? file
      : await shrinkImage(file, { maxWidth: 1600, maxHeight: 1600, type: 'image/jpeg', maxBytes: 900_000 }).catch(() => {
          throw new ApiError(415, 'unsupported');
        });
  const q = opts.stage ? `?stage=${encodeURIComponent(opts.stage)}` : '';
  const r = await uploadBlob<{ url?: string }>(`/api/files/ws/${encodeURIComponent(workspaceId)}/${use}${q}`, blob);
  if (!r?.url) throw new Error('upload_failed');
  return r.url;
}

/**
 * Una cara (ADR-325): la tuya (`/api/me/face`) o la de un contacto
 * (`/api/persons/<id>/face?workspace_id=…`). Recortada al cuadrado del centro
 * y reducida a 256 px en JPEG: un avatar nunca se pinta a más de 48.
 */
export async function uploadFace(endpoint: string, file: File): Promise<void> {
  if (!file.type.startsWith('image/')) throw new ApiError(415, 'unsupported', { error: 'unsupported' });
  const blob = await shrinkImage(file, { maxWidth: 256, maxHeight: 256, type: 'image/jpeg', maxBytes: 180_000, square: true }).catch(() => {
    throw new ApiError(415, 'unsupported', { error: 'unsupported' });
  });
  await uploadBlob(endpoint, blob);
}
