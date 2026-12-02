/**
 * Reducir una imagen en el navegador antes de subirla (ADR-172): un correo
 * pesa poco, y un Worker no redimensiona. Sale PNG o JPEG, los que lee
 * cualquier cliente de correo; la entrada puede ser cualquier imagen que el
 * navegador sepa abrir (también WebP o HEIC en Safari).
 */

interface ShrinkOptions {
  /** Lado máximo del fichero, en px de imagen (el doble de lo que pinta el correo). */
  maxWidth: number;
  maxHeight: number;
  /** PNG guarda la transparencia (el logo); JPEG pesa menos (la foto). */
  type: 'image/png' | 'image/jpeg';
  /** Por encima de esto, se repite en JPEG (sobre blanco) y con menos calidad. */
  maxBytes: number;
  /** Recortar al cuadrado del centro antes de reducir (una cara, ADR-325). */
  square?: boolean;
}

/** Lo que el navegador sabe pintar. Un SVG no siempre pasa por
    `createImageBitmap` (Chrome lo rechaza): ese, por una `<img>`. */
async function decode(file: Blob): Promise<{ image: CanvasImageSource; width: number; height: number; close(): void }> {
  if (file.type !== 'image/svg+xml') {
    const bitmap = await createImageBitmap(file);
    return { image: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } finally {
    URL.revokeObjectURL(url);
  }
  // A symbol without its own size draws at the box it is asked for.
  const width = img.naturalWidth || 512;
  const height = img.naturalHeight || 512;
  return { image: img, width, height, close: () => {} };
}

/** El tamaño de destino: dentro de la caja, sin agrandar nunca. */
export function fitWithin(width: number, height: number, maxWidth: number, maxHeight: number): { width: number; height: number } {
  const scale = Math.min(maxWidth / width, maxHeight / height, 1);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function encode(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode_failed'))), type, quality),
  );
}

export async function shrinkImage(file: Blob, opts: ShrinkOptions): Promise<Blob> {
  const bitmap = await decode(file);
  // The square: the centre of the shorter side, both ways.
  const side = Math.min(bitmap.width, bitmap.height);
  const crop = opts.square
    ? { x: (bitmap.width - side) / 2, y: (bitmap.height - side) / 2, w: side, h: side }
    : { x: 0, y: 0, w: bitmap.width, h: bitmap.height };
  const size = fitWithin(crop.w, crop.h, opts.maxWidth, opts.maxHeight);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('canvas_unavailable');
  const draw = (background: boolean) => {
    g.clearRect(0, 0, size.width, size.height);
    if (background) {
      g.fillStyle = 'white';
      g.fillRect(0, 0, size.width, size.height);
    }
    g.drawImage(bitmap.image, crop.x, crop.y, crop.w, crop.h, 0, 0, size.width, size.height);
  };
  draw(opts.type === 'image/jpeg');
  let blob = await encode(canvas, opts.type, opts.type === 'image/jpeg' ? 0.82 : undefined);
  for (const quality of [0.82, 0.7, 0.6]) {
    if (blob.size <= opts.maxBytes) break;
    draw(true);
    blob = await encode(canvas, 'image/jpeg', quality);
  }
  bitmap.close();
  return blob;
}
