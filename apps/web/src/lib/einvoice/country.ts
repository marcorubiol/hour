/**
 * El país de una parte fiscal como código ISO 3166-1 alfa-2. Zerø Tour guarda el
 * país de una identidad fiscal como texto libre («Espanya», «France», «ES»):
 * la factura electrónica (Facturae, UBL) y la regla del IVA europeo piden el
 * código. Lo que no se reconoce vuelve null; nunca se inventa.
 */

/** Los 27 de la UE, con «EL» para Grecia como lo escribe el NIF-IVA. */
export const EU = new Set([
  'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE', 'IT',
  'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK',
]);

const NAMES: Record<string, string> = {
  espana: 'ES', espanya: 'ES', spain: 'ES', espagne: 'ES', spanien: 'ES', spagna: 'ES', 'reino de espana': 'ES',
  francia: 'FR', franca: 'FR', france: 'FR', frankreich: 'FR',
  portugal: 'PT', italia: 'IT', italy: 'IT', italie: 'IT', alemania: 'DE', alemanya: 'DE', germany: 'DE',
  allemagne: 'DE', deutschland: 'DE', belgica: 'BE', belgium: 'BE', belgique: 'BE', 'paises bajos': 'NL',
  holanda: 'NL', netherlands: 'NL', 'pays-bas': 'NL', 'pays bas': 'NL', andorra: 'AD', suiza: 'CH', suissa: 'CH',
  switzerland: 'CH', suisse: 'CH', 'reino unido': 'GB', 'regne unit': 'GB', 'united kingdom': 'GB', uk: 'GB',
  irlanda: 'IE', ireland: 'IE', austria: 'AT', suecia: 'SE', sweden: 'SE', dinamarca: 'DK', denmark: 'DK',
  grecia: 'GR', greece: 'GR', polonia: 'PL', poland: 'PL', luxemburgo: 'LU', luxembourg: 'LU',
  marruecos: 'MA', morocco: 'MA', maroc: 'MA', mexico: 'MX', argentina: 'AR', chile: 'CL', colombia: 'CO',
};

export function countryCode(text: string | null | undefined): string | null {
  const raw = (text ?? '').trim();
  if (!raw) return null;
  if (/^[A-Za-z]{2}$/.test(raw)) {
    const code = raw.toUpperCase();
    return code === 'EL' ? 'GR' : code === 'UK' ? 'GB' : code;
  }
  const key = raw.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return NAMES[key] ?? null;
}

/** El prefijo del NIF-IVA europeo de un país (Grecia usa «EL»). */
export function vatPrefix(code: string): string {
  return code === 'GR' ? 'EL' : code;
}

/**
 * El NIF-IVA europeo de una parte: su NIF tal cual si ya lleva el prefijo de
 * dos letras de un país de la UE; si no, con el prefijo de su país. Null fuera
 * de la UE o sin NIF.
 */
export function euVatId(taxId: string | null | undefined, country: string | null): string | null {
  const clean = (taxId ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!clean) return null;
  const head = clean.slice(0, 2);
  if (EU.has(head === 'EL' ? 'GR' : head) && /^[A-Z]{2}[0-9A-Z]{2,13}$/.test(clean)) {
    return clean;
  }
  if (!country || !EU.has(country)) return null;
  return `${vatPrefix(country)}${clean}`;
}
