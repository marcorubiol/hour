import { describe, expect, it } from 'vitest';
import { draftNeed, draftNeedKeys, issuerNoticeKey, issuerNotices, issuerReadiness } from './issue-readiness';

const FULL = {
  id: 'fi-1',
  legal_name: 'Cia Demo SL',
  tax_id: 'B12345678',
  address_line_1: 'C/ Gran 1',
  address_line_2: null,
  postal_code: '08001',
  city: 'Barcelona',
  region: null,
  country: 'ES',
  iban: null,
  swift_bic: null,
  siren: null,
  peppol_endpoint: null,
};

describe('issuerReadiness', () => {
  it('is unknown until read', () => {
    expect(issuerReadiness(null)).toBeNull();
  });
  it('none on file is not ready (Marco, 29-11)', () => {
    expect(issuerReadiness({ fiscal: null, can_edit: true, hidden: false })).toEqual({
      ready: false,
      canEdit: true,
      canEditClients: true,
      missing: ['legal_name', 'tax_id', 'address_line_1', 'postal_code', 'city'],
    });
    expect(issuerReadiness({ fiscal: null, can_edit: false, can_edit_clients: true })?.canEditClients).toBe(true);
  });
  it('a record without a required field is not ready', () => {
    expect(issuerReadiness({ fiscal: { ...FULL, tax_id: ' ' }, can_edit: false })).toMatchObject({ ready: false, missing: ['tax_id'] });
  });
  it('complete, or set up and hidden from this reader, is ready', () => {
    expect(issuerReadiness({ fiscal: FULL, can_edit: true })?.ready).toBe(true);
    expect(issuerReadiness({ fiscal: null, can_edit: false, hidden: true })?.ready).toBe(true);
  });
});

describe('draftNeed', () => {
  const payer = { id: 'o1', slug: 'o', name: 'Teatre', fiscal_identity_id: null as string | null };
  const draft = { status: 'draft', doc_type: 'factura' as const, payer_fiscal_identity_id: 'pf', payer: { ...payer, fiscal_identity_id: 'pf' } };
  const ok = { ready: true, canEdit: true, canEditClients: true, missing: [] };
  const missing = { ready: false, canEdit: true, canEditClients: true, missing: ['tax_id' as const] };

  it('says nothing of what is no draft', () => {
    expect(draftNeed({ ...draft, status: 'issued' }, missing)).toBeNull();
  });
  it('the company first, then who pays, then the client', () => {
    const noPayer = { ...draft, payer: null, payer_fiscal_identity_id: null };
    expect(draftNeed(noPayer, missing)).toBe('issuer');
    expect(draftNeed(noPayer, ok)).toBe('no_payer');
    expect(draftNeed({ ...draft, payer_fiscal_identity_id: null, payer }, ok)).toBe('payer');
    expect(draftNeed(draft, ok)).toBe('ready');
  });
  it('a payer with data on file not yet on the draft is ready: «Emitir» takes it', () => {
    expect(draftNeed({ ...draft, payer_fiscal_identity_id: null }, ok)).toBe('ready');
  });
  it('a proforma asks for nothing; a rectificativa only for the company', () => {
    expect(draftNeed({ ...draft, doc_type: 'proforma', payer: null }, missing)).toBe('ready');
    expect(draftNeed({ ...draft, doc_type: 'rectificativa', payer: null }, ok)).toBe('ready');
    expect(draftNeed({ ...draft, doc_type: 'rectificativa' }, missing)).toBe('issuer');
  });
  it('while the company is unknown, goes on to the client', () => {
    expect(draftNeed({ ...draft, payer: null, payer_fiscal_identity_id: null }, null)).toBe('no_payer');
  });
});

describe('draftNeedKeys', () => {
  it('one word for what is missing and the verb that fixes it', () => {
    const all = { canEdit: true, canEditClients: true };
    const none = { canEdit: false, canEditClients: false };
    expect(draftNeedKeys('issuer', all)).toEqual({ what: 'issue.need_issuer', verb: 'issue.act_complete' });
    expect(draftNeedKeys('issuer', none)).toEqual({ what: 'issue.need_issuer_admin', verb: 'issue.act_see' });
    expect(draftNeedKeys('no_payer', all)).toEqual({ what: 'issue.need_no_payer', verb: 'issue.act_choose' });
    expect(draftNeedKeys('payer', all)).toEqual({ what: 'issue.need_payer', verb: 'issue.act_complete' });
    expect(draftNeedKeys('ready', all)).toEqual({ what: null, verb: 'issue.verb' });
  });
  it('a client someone else completes: who, and «Ver» (review m1)', () => {
    expect(draftNeedKeys('payer', { canEdit: false, canEditClients: false })).toEqual({ what: 'issue.need_payer_money', verb: 'issue.act_see' });
    expect(draftNeedKeys('payer', null)).toEqual({ what: 'issue.need_payer', verb: 'issue.act_complete' });
  });
});

describe('issuerNotices', () => {
  const spaces = [
    { id: 'a', name: 'Cia Demo', mode: 'legal' as const },
    { id: 'b', name: 'Interna', mode: 'interno' as const },
    { id: 'c', name: 'Otra', mode: 'legal' as const },
  ];
  const readiness = new Map([
    ['a', { ready: false, canEdit: true, canEditClients: true, missing: ['tax_id' as const] }],
    ['b', { ready: false, canEdit: true, canEditClients: true, missing: ['tax_id' as const] }],
    ['c', { ready: false, canEdit: false, canEditClients: false, missing: ['tax_id' as const, 'city' as const] }],
  ]);
  it('the legal spaces whose company data is missing, with what; amber when something waits to be invoiced', () => {
    expect(issuerNotices(spaces, readiness, new Set(['a']))).toEqual([
      { id: 'a', name: 'Cia Demo', canEdit: true, urgent: true, missing: ['tax_id'] },
      { id: 'c', name: 'Otra', canEdit: false, urgent: false, missing: ['tax_id', 'city'] },
    ]);
  });
  it('nothing while unread or complete', () => {
    expect(
      issuerNotices(spaces, new Map([['a', null], ['c', { ready: true, canEdit: true, canEditClients: true, missing: [] }]]), new Set(['a'])),
    ).toEqual([]);
  });
  it('a space set aside with «Ahora no» stays out; the others still show', () => {
    expect(issuerNotices(spaces, readiness, new Set(), (id) => id === 'a').map((n) => n.id)).toEqual(['c']);
  });
});

describe('issuerNoticeKey', () => {
  it('fits the help key shape, one per space', () => {
    const key = issuerNoticeKey('950352B3-1234-4abc-9def-0123456789ab');
    expect(key).toBe('event:fiscal_950352b312344abc9def0123456789ab');
    expect(key).toMatch(/^(card|event):[a-z][a-z0-9_]{0,47}$/);
  });
});
