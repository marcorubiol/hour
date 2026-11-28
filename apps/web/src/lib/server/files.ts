/**
 * Ficheros privados de un espacio en R2 (ADR-262): la foto del ticket de un
 * gasto y, después, el billete de un tramo de viaje. La otra mitad de
 * `media.ts`, que guarda lo público (el logo, la imagen de un correo).
 *
 * Privado: vive bajo `private/ws/<espacio>/<uso>/` y solo lo sirve
 * `GET /api/files/ws/…` a quien es miembro de ese espacio (lo comprueba la
 * base con la sesión de quien pide, por RLS). Nunca se cachea fuera del
 * navegador de quien lo mira.
 *
 * El nombre es el hash del contenido (`<sha>.<ext>`): subir dos veces la
 * misma foto no duplica nada, y la ruta no dice nada del gasto ni del tramo.
 * La ruta de la app (`/api/files/ws/<espacio>/<uso>/<sha>.<ext>`) es lo que
 * se guarda en la fila (`expense.receipt_url`; el tramo guardará la suya).
 *
 * Solo JPEG, PNG y PDF, reconocidos por sus bytes. La pantalla reduce la foto
 * antes de subirla (`$lib/upload.ts`); aquí se pone el tope.
 *
 * Para usarla desde otro sitio: añadir el uso a `FileUse` y `FILE_LIMITS`,
 * subir con `POST /api/files/<espacio>/<uso>` (cuerpo: el fichero tal cual) y
 * guardar la `url` que devuelve. Nada más.
 */

import { sniffImage } from './media';

export const FILE_USES = ['receipt', 'ticket'] as const;
export type FileUse = (typeof FILE_USES)[number];

/** Tope de peso por uso: una foto reducida pesa poco; un billete en PDF, algo más. */
export const FILE_LIMITS: Record<FileUse, { bytes: number }> = {
  receipt: { bytes: 6_000_000 },
  ticket: { bytes: 6_000_000 },
};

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

/** La clave en R2 y el espacio de una ruta (`ws/…`); null si no es una ruta de fichero. */
export function privateFileKey(path: string): { key: string; workspaceId: string } | null {
  const m = PRIVATE_FILE_RE.exec(path);
  return m ? { key: `private/${path}`, workspaceId: m[1]! } : null;
}

async function sha(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Guarda un fichero ya validado y devuelve su ruta de la app. */
export async function putPrivateFile(
  bucket: R2Bucket,
  workspaceId: string,
  use: FileUse,
  bytes: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const file = sniffFile(bytes);
  if (!file) throw new Error('unsupported file');
  const path = `ws/${workspaceId.toLowerCase()}/${use}/${await sha(bytes)}.${file.ext}`;
  await bucket.put(`private/${path}`, bytes, { httpMetadata: { contentType: file.mime } });
  return `/api/files/${path}`;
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
  return sniffFile(bytes) ? bytes : 'unsupported';
}
