/**
 * RLS regression: SIREN / Peppol EndpointID y códigos DIR3 en fiscal_identity
 * (tarea 180, ADR-271; migración 20261202140000_einvoice_siren_dir3.sql).
 *
 * Comprueba:
 *   - set_organization_fiscal_identity normaliza y guarda siren, peppol_endpoint y DIR3 (01/02/03);
 *   - rechaza formatos inválidos con 22023 (400);
 *   - omitir las claves e-invoice en una actualización posterior conserva lo guardado, y pasar null lo limpia;
 *   - issue_invoice (proforma) congela los 5 campos en `payer_snapshot` vía `fiscal_identity_snapshot`,
 *     mientras que `fiscal_identity_snapshot` sigue revocada a `authenticated` (403);
 *   - un usuario sin edit:money no puede escribirlos (403).
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { envReady, limitedEnvReady, login, pgGet, pgRpc, requireEnv, requireLimitedEnv } from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const one = <T>(d: T | T[] | null): T | undefined => (Array.isArray(d) ? d[0] : (d ?? undefined));

interface FiscalRow {
  id: string;
  legal_name: string;
  siren: string | null;
  peppol_endpoint: string | null;
  dir3_accounting_office: string | null;
  dir3_managing_body: string | null;
  dir3_processing_unit: string | null;
}

describe.skipIf(!envReady() || !limitedEnvReady())('RLS: e-invoice SIREN, Peppol EndpointID y DIR3 (ADR-271)', () => {
  let adminJwt: string;
  let limitedJwt: string;
  let workspaceId: string;
  let projectId: string;
  let orgId = '';
  let boloId = '';
  let fiscalId = '';
  let proformaId = '';

  beforeAll(async () => {
    const admin = requireEnv();
    adminJwt = await login(admin.email, admin.password);
    const limited = requireLimitedEnv();
    limitedJwt = await login(limited.email, limited.password);

    const ws = await pgGet<{ id: string }>('workspace', adminJwt, new URLSearchParams({ slug: 'eq.playwright', select: 'id' }));
    workspaceId = ws.rows[0]!.id;

    const proj = await pgGet<{ id: string }>(
      'project',
      adminJwt,
      new URLSearchParams({ slug: 'eq.zzz-rls-foreign-project', select: 'id' }),
    );
    projectId = proj.rows[0]!.id;

    const org = await pgRpc<{ id: string }>('create_workspace_organization', adminJwt, {
      p_workspace_id: workspaceId,
      p_name: `RLS eInvoice ${RUN}`,
    });
    expect(org.status, org.error).toBe(200);
    orgId = one(org.data)!.id;

    const bolo = await pgRpc<{ id: string }>('create_bolo', adminJwt, {
      p_project_id: projectId,
      p_venue_name: `RLS eInvoice Bolo ${RUN}`,
      p_fee_amount: 1000,
      p_status: 'proposed',
    });
    expect(bolo.status, bolo.error).toBe(200);
    boloId = one(bolo.data)!.id;
  });

  afterAll(async () => {
    if (proformaId) {
      await pgRpc('delete_invoice', adminJwt, { p_invoice_id: proformaId });
    }
    if (boloId) {
      await pgRpc('delete_bolo', adminJwt, { p_bolo_id: boloId });
    }
    if (fiscalId) {
      await pgRpc('retire_fiscal_identity', adminJwt, { p_fiscal_identity_id: fiscalId });
    }
    if (orgId) {
      await pgRpc('delete_workspace_organization', adminJwt, { p_organization_id: orgId });
    }
  });

  test('guarda, normaliza, congela en payer_snapshot, conserva si se omiten y limpia con null', async () => {
    const saved = await pgRpc<FiscalRow>('set_organization_fiscal_identity', adminJwt, {
      p_organization_id: orgId,
      p_fiscal: {
        legal_name: `Teatre Públic ${RUN}`,
        tax_id: 'P1708500B',
        address_line_1: 'Plaça del Vi 1',
        postal_code: '17004',
        city: 'Girona',
        country: 'ES',
        siren: '403 032 650-00018',
        peppol_endpoint: ' 0009:40303265000018 ',
        dir3_accounting_office: ' l01170792 ',
        dir3_managing_body: 'la0003121',
        dir3_processing_unit: 'LA0003122',
      },
    });
    expect(saved.status, saved.error).toBe(200);
    const fi = saved.data!;
    fiscalId = fi.id;
    expect(fi).toMatchObject({
      siren: '40303265000018',
      peppol_endpoint: '0009:40303265000018',
      dir3_accounting_office: 'L01170792',
      dir3_managing_body: 'LA0003121',
      dir3_processing_unit: 'LA0003122',
    });

    // Lectura por PostgREST devuelve las 5 columnas para quien lee dinero
    const readBack = await pgGet<FiscalRow>(
      'fiscal_identity',
      adminJwt,
      new URLSearchParams({
        id: `eq.${fiscalId}`,
        select: 'id,legal_name,siren,peppol_endpoint,dir3_accounting_office,dir3_managing_body,dir3_processing_unit',
      }),
    );
    expect(readBack.status).toBe(200);
    expect(readBack.rows[0]).toMatchObject({
      siren: '40303265000018',
      peppol_endpoint: '0009:40303265000018',
      dir3_accounting_office: 'L01170792',
      dir3_managing_body: 'LA0003121',
      dir3_processing_unit: 'LA0003122',
    });

    // fiscal_identity_snapshot sigue cerrada a authenticated; solo la usa issue_invoice por dentro
    const directSnap = await pgRpc('fiscal_identity_snapshot', adminJwt, { p_id: fiscalId });
    expect(directSnap.status).toBe(403);

    // Emitir una proforma congela los 5 campos en payer_snapshot
    const draft = await pgRpc<{ id: string }>('create_invoice_from_bolo', adminJwt, {
      p_bolo_id: boloId,
      p_doc_type: 'proforma',
      p_payer_organization_id: orgId,
    });
    expect(draft.status, draft.error).toBe(200);
    proformaId = one(draft.data)!.id;

    const issued = await pgRpc<{ payer_snapshot: Record<string, unknown> | null }>('issue_invoice', adminJwt, {
      p_invoice_id: proformaId,
    });
    expect(issued.status, issued.error).toBe(200);
    expect(one(issued.data)!.payer_snapshot).toMatchObject({
      siren: '40303265000018',
      peppol_endpoint: '0009:40303265000018',
      dir3_accounting_office: 'L01170792',
      dir3_managing_body: 'LA0003121',
      dir3_processing_unit: 'LA0003122',
    });

    // Actualizar sin mandar las claves e-invoice no las borra
    const kept = await pgRpc<FiscalRow>('set_organization_fiscal_identity', adminJwt, {
      p_organization_id: orgId,
      p_fiscal: {
        legal_name: `Teatre Públic ${RUN} v2`,
        tax_id: 'P1708500B',
        country: 'ES',
      },
    });
    expect(kept.status, kept.error).toBe(200);
    expect(kept.data).toMatchObject({
      siren: '40303265000018',
      peppol_endpoint: '0009:40303265000018',
      dir3_accounting_office: 'L01170792',
      dir3_managing_body: 'LA0003121',
      dir3_processing_unit: 'LA0003122',
    });

    // Mandarlas a null / vacío las limpia
    const cleared = await pgRpc<FiscalRow>('set_organization_fiscal_identity', adminJwt, {
      p_organization_id: orgId,
      p_fiscal: {
        legal_name: `Teatre Públic ${RUN} v2`,
        tax_id: 'P1708500B',
        country: 'ES',
        siren: null,
        peppol_endpoint: '',
        dir3_accounting_office: null,
        dir3_managing_body: null,
        dir3_processing_unit: null,
      },
    });
    expect(cleared.status, cleared.error).toBe(200);
    expect(cleared.data).toMatchObject({
      siren: null,
      peppol_endpoint: null,
      dir3_accounting_office: null,
      dir3_managing_body: null,
      dir3_processing_unit: null,
    });
  });

  test('rechaza formatos inválidos (400) y niega escritura sin edit:money (403)', async () => {
    const badSiren = await pgRpc('set_organization_fiscal_identity', adminJwt, {
      p_organization_id: orgId,
      p_fiscal: { legal_name: 'Bad', siren: '12345' },
    });
    expect(badSiren.status).toBe(400);

    const badPeppol = await pgRpc('set_organization_fiscal_identity', adminJwt, {
      p_organization_id: orgId,
      p_fiscal: { legal_name: 'Bad', peppol_endpoint: 'invalid' },
    });
    expect(badPeppol.status).toBe(400);

    const badDir3 = await pgRpc('set_organization_fiscal_identity', adminJwt, {
      p_organization_id: orgId,
      p_fiscal: { legal_name: 'Bad', dir3_accounting_office: 'L01-BAD!' },
    });
    expect(badDir3.status).toBe(400);

    const denied = await pgRpc('set_organization_fiscal_identity', limitedJwt, {
      p_organization_id: orgId,
      p_fiscal: { legal_name: 'Nope', siren: '403032650' },
    });
    expect(denied.status).toBe(403);
  });
});
