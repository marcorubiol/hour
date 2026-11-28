import { describe, expect, it } from 'vitest';
import { qrModules, qrUrl, recordHash, recordHashInput, verifactuNif } from './verifactu';

// The two examples of the AEAT's «Especificaciones técnicas para la generación
// de la huella o hash de los registros de facturación» (registro de alta).
describe('verifactu record hash', () => {
  const first = {
    nif: '89890001K',
    number: '12345678/G33',
    issuedOn: '2024-01-01',
    type: 'F1' as const,
    totalTax: 12.35,
    total: 123.45,
    previousHash: null,
    generatedAt: '2024-01-01T19:20:30+01:00',
  };

  it('builds the exact text of the first record', () => {
    expect(recordHashInput(first)).toBe(
      'IDEmisorFactura=89890001K&NumSerieFactura=12345678/G33&FechaExpedicionFactura=01-01-2024&TipoFactura=F1&CuotaTotal=12.35&ImporteTotal=123.45&Huella=&FechaHoraHusoGenRegistro=2024-01-01T19:20:30+01:00',
    );
  });

  it('matches the AEAT hashes, chained', async () => {
    const h1 = await recordHash(recordHashInput(first));
    expect(h1).toBe('3C464DAF61ACB827C65FDA19F352A4E3BDC2C640E9E9FC4CC058073F38F12F60');
    const h2 = await recordHash(
      recordHashInput({ ...first, number: '12345679/G34', previousHash: h1, generatedAt: '2024-01-01T19:20:35+01:00' }),
    );
    expect(h2).toBe('F7B94CFD8924EDFF273501B01EE5153E4CE8F259766F88CF6ACB8935802A2B97');
  });

  it('formats amounts with two decimals, negatives included', () => {
    expect(recordHashInput({ ...first, totalTax: -126, total: -726 })).toContain('CuotaTotal=-126.00&ImporteTotal=-726.00');
  });
});

describe('verifactu nif and qr', () => {
  it('drops the ES prefix and separators of a Spanish NIF', () => {
    expect(verifactuNif('ES B-12345678')).toBe('B12345678');
    expect(verifactuNif('b12345678')).toBe('B12345678');
    expect(verifactuNif('FR12345678901')).toBe('FR12345678901');
  });

  it('points to the no-Verifactu check while records are not sent', () => {
    const url = qrUrl({ nif: 'ESB12345678', number: 'FAC 2026-0001', issuedOn: '2026-11-28', total: 2544 });
    expect(url).toBe(
      'https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT/ValidarQRNoVerifactu?nif=B12345678&numserie=FAC%202026-0001&fecha=28-11-2026&importe=2544.00',
    );
    expect(qrUrl({ nif: 'B12345678', number: 'X', issuedOn: '2026-11-28', total: 1, sent: true })).toContain('/ValidarQR?');
  });

  it('encodes the url as a square matrix', () => {
    const m = qrModules('https://example.org');
    expect(m.length).toBeGreaterThan(20);
    expect(m.every((row) => row.length === m.length)).toBe(true);
  });
});
