/**
 * Verifactu, preparado sin enviar (ADR-271). Lo que la base escribe al emitir
 * (`invoice_record`, migración 20261128172000) y lo que la factura imprime:
 *
 *   · `recordHashInput` / `recordHash`: la huella del registro de alta, con
 *     el mismo texto que firma la base. La prueba con los dos ejemplos de la
 *     especificación de la AEAT está en `verifactu.test.ts`.
 *   · `qrUrl`: la URL del código QR que toda factura de un sistema de
 *     facturación lleva arriba en su primera página (Orden HAC/1177/2024).
 *     Mientras Zerø Tour no envía los registros, la de la modalidad «No
 *     VERI*FACTU» y sin la leyenda «VERI*FACTU», que solo puede llevar una
 *     factura cuyo registro se ha enviado.
 *   · `qrModules`: la matriz del QR (corrección de errores M), para dibujarla
 *     en SVG con el color del texto.
 */

import { encode } from 'uqr';

export type VerifactuInvoiceType = 'F1' | 'F2' | 'R1' | 'R2' | 'R3' | 'R4' | 'R5';

export interface RecordHashFields {
  /** NIF del emisor, sin «ES» delante. */
  nif: string;
  number: string;
  /** aaaa-mm-dd */
  issuedOn: string;
  type: VerifactuInvoiceType;
  /** Cuota de IVA. */
  totalTax: number;
  /** Base más IVA. */
  total: number;
  /** Huella del registro anterior de la misma cadena; vacío en el primero. */
  previousHash: string | null;
  /** aaaa-mm-ddThh:mm:ss+hh:mm */
  generatedAt: string;
}

/** dd-mm-aaaa, como lo piden la huella y el QR. */
export function verifactuDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}-${m}-${y}`;
}

function amount(n: number): string {
  return (Math.round(n * 100) / 100).toFixed(2);
}

/** El NIF como lo quiere Verifactu: sin espacios ni guiones ni prefijo «ES». */
export function verifactuNif(taxId: string | null | undefined): string {
  const clean = (taxId ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  return /^ES[0-9A-Z]{9}$/.test(clean) ? clean.slice(2) : clean;
}

export function recordHashInput(f: RecordHashFields): string {
  return [
    `IDEmisorFactura=${f.nif}`,
    `NumSerieFactura=${f.number}`,
    `FechaExpedicionFactura=${verifactuDate(f.issuedOn)}`,
    `TipoFactura=${f.type}`,
    `CuotaTotal=${amount(f.totalTax)}`,
    `ImporteTotal=${amount(f.total)}`,
    `Huella=${f.previousHash ?? ''}`,
    `FechaHoraHusoGenRegistro=${f.generatedAt}`,
  ].join('&');
}

/** SHA-256 del texto, en hexadecimal y mayúsculas. */
export async function recordHash(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

const QR_BASE = 'https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT/';

export interface QrFields {
  nif: string;
  number: string;
  issuedOn: string;
  total: number;
  /** true cuando Zerø Tour envíe los registros a la AEAT. */
  sent?: boolean;
}

export function qrUrl(f: QrFields): string {
  // Percent-encoded (a space is %20, not «+»): the AEAT reads the query as a URI.
  const query = [
    ['nif', verifactuNif(f.nif)],
    ['numserie', f.number],
    ['fecha', verifactuDate(f.issuedOn)],
    ['importe', amount(f.total)],
  ]
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
  return `${QR_BASE}${f.sent ? 'ValidarQR' : 'ValidarQRNoVerifactu'}?${query}`;
}

/** La matriz del QR, fila a fila (true = módulo oscuro), con su zona muda de 4 módulos (ISO/IEC 18004). */
export function qrModules(text: string): boolean[][] {
  return encode(text, { ecc: 'M', border: 4 }).data;
}

/** Los módulos oscuros como un solo trazado SVG, un cuadrado por módulo. */
export function qrPath(modules: boolean[][]): string {
  let d = '';
  modules.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) d += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return d;
}
