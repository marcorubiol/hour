/**
 * Ficheros privados de un espacio en R2 (ADR-272): la foto del ticket de un
 * gasto y, después, el billete de un tramo de viaje. La otra mitad de
 * `media.ts`, que guarda lo público (el logo, la imagen de un correo).
 *
 * Privado: vive bajo `private/ws/<espacio>/<uso>/`. Un ticket lo sube quien
 * edita dinero en el espacio; un billete, quien puede colgarlo del tramo. Lo sirve `GET /api/files/ws/…`: un ticket (`receipt`), a quien
 * lee el gasto que lo lleva (RLS de `expense`: `read:money`) o a quien lo
 * subió; un billete (`ticket`), a quien lee el tramo que lo lleva (RLS de
 * `travel_ticket`, ADR-291) o a quien lo subió. Nunca en la caché HTTP. Al
 * borrar el gasto o quitar el billete, se borra el objeto (`deletePrivateFile`).
 *
 * El nombre es el hash del contenido (`<sha>.<ext>`): subir dos veces la
 * misma foto no duplica nada, y la ruta no dice nada del gasto ni del tramo.
 * La ruta de la app (`/api/files/ws/<espacio>/<uso>/<sha>.<ext>`) es lo que
 * se guarda en la fila (`expense.receipt_url`; el tramo guardará la suya).
 *
 * Solo JPEG, PNG y PDF, reconocidos por sus bytes. La pantalla reduce la foto
 * antes de subirla (`$lib/upload.ts`); aquí se pone el tope.
 *
 * Una cara (`face`, ADR-327) es la foto de una persona: la de un contacto vive
 * en la carpeta del espacio (`workspace_person.face_url`); la tuya, en la tuya
 * (`private/u/<tu id>/face/`, `user_profile.avatar_url`), porque tu perfil no
 * es de ningún espacio. Solo JPEG cuadrado y pequeño: la pantalla la recorta
 * y la reduce.
 *
 * Para usarla desde otro sitio: añadir el uso a `FileUse` y `FILE_LIMITS`,
 * subir con `POST /api/files/<espacio>/<uso>` (cuerpo: el fichero tal cual) y
 * guardar la `url` que devuelve. Nada más.
 */

import { sniffImage } from './media';

export const FILE_USES = ['receipt', 'ticket', 'asset', 'face'] as const;
export type FileUse = (typeof FILE_USES)[number];

/** Tope de peso por uso: una foto reducida pesa poco; un billete o ficha técnica en PDF, algo más. */
export const FILE_LIMITS: Record<FileUse, { bytes: number }> = {
  receipt: { bytes: 6_000_000 },
  ticket: { bytes: 6_000_000 },
  asset: { bytes: 15_000_000 },
  face: { bytes: 200_000 },
};

/** A face: a JPEG no bigger than this on a side (the screen sends 256). */
const FACE_SIDE = 1024;

export interface SniffedFile {
  mime: 'image/png' | 'image/jpeg' | 'application/pdf';
  ext: 'png' | 'jpg' | 'pdf';
}

/** JPEG, PNG o PDF por sus bytes; null si no es ninguno. */
export function sniffFile(bytes: Uint8Array): SniffedFile | null {
  const img = sniffImage(bytes);
  if (img) return { mime: img.mime, ext: img.ext };
  // %PDF-
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) {
    return { mime: 'application/pdf', ext: 'pdf' };
  }
  return null;
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** Lo que `GET /api/files/` sirve: `ws/<espacio>/<uso>/<sha>.<ext>`. */
export const PRIVATE_FILE_RE = new RegExp(`^ws/(${UUID})/(${FILE_USES.join('|')})/[0-9a-f]{32}\\.(jpg|png|pdf)$`);

/** Lo que `GET /api/files/u/` sirve: tu cara, `u/<tu id>/face/<sha>.jpg`. */
export const USER_FACE_RE = new RegExp(`^u/(${UUID})/face/[0-9a-f]{32}\\.jpg$`);

/** La clave en R2 y el espacio de una ruta (`ws/…`); null si no es una ruta de fichero. */
export function privateFileKey(path: string): { key: string; workspaceId: string } | null {
  const m = PRIVATE_FILE_RE.exec(path);
  return m ? { key: `private/${path}`, workspaceId: m[1]! } : null;
}

async function sha(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Guarda un fichero ya validado y devuelve su ruta de la app; recuerda quién lo subió. */
export async function putPrivateFile(
  bucket: R2Bucket,
  workspaceId: string,
  use: FileUse,
  bytes: Uint8Array<ArrayBuffer>,
  uploadedBy: string,
  /** `u`: the folder of a user (`workspaceId` is then the user's id): your face. */
  folder: 'ws' | 'u' = 'ws',
): Promise<string> {
  const file = sniffFile(bytes);
  if (!file) throw new Error('unsupported file');
  const path = `${folder}/${workspaceId.toLowerCase()}/${use}/${await sha(bytes)}.${file.ext}`;
  await bucket.put(`private/${path}`, bytes, {
    httpMetadata: { contentType: file.mime },
    customMetadata: { uploaded_by: uploadedBy },
  });
  return `/api/files/${path}`;
}

/** La ruta de la app (`/api/files/ws/…`) de un fichero privado, como clave de R2; null si no lo es. */
export function privateFileFromUrl(url: string | null | undefined): { key: string; workspaceId: string; use: FileUse } | null {
  if (!url?.startsWith('/api/files/')) return null;
  const path = url.slice('/api/files/'.length);
  const hit = privateFileKey(path);
  return hit ? { ...hit, use: path.split('/')[2] as FileUse } : null;
}

/** Borra el objeto; si falla, no rompe a quien llama (queda huérfano, nada más). */
export async function deletePrivateFile(bucket: R2Bucket | undefined, url: string | null | undefined): Promise<void> {
  const file = privateFileFromUrl(url);
  if (!bucket || !file) return;
  try {
    await bucket.delete(file.key);
  } catch {
    // An orphan in R2 is not worth failing the delete of the expense.
  }
}

/** El cuerpo de una subida, con el tope del uso, o por qué no vale. */
export async function readFileUpload(
  request: Request,
  use: FileUse,
): Promise<Uint8Array<ArrayBuffer> | 'too_large' | 'unsupported'> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > FILE_LIMITS[use].bytes) return 'too_large';
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > FILE_LIMITS[use].bytes) return 'too_large';
  if (use === 'face') {
    const img = sniffImage(bytes);
    return img?.ext === 'jpg' && Math.max(img.width, img.height) <= FACE_SIDE ? bytes : 'unsupported';
  }
  return sniffFile(bytes) ? bytes : 'unsupported';
}
