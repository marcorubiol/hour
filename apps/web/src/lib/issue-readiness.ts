/**
 * What a draft still needs before it can be issued, said where the draft is
 * listed (ADR-295): Cuentas' «Tengo que facturar», Documentos, the bolo's
 * record. One word for what is missing and one verb that fixes it, in the
 * order «Emitir» asks for it: the company first, then the client.
 *
 * The company's data is the space's issuer (ADR-168, `/api/workspaces/:id/
 * fiscal`); the client's, the draft's payer (`payerFiscalState`). A
 * proforma is no legal invoice and asks for nothing.
 */

import { fetchJSON } from '$lib/api';
import type { WorkspaceFiscalResponse } from '$lib/fiscal';
import { payerFiscalState, type MoneyInvoiceItem } from '$lib/money';
import { missingFields, type FiscalPrint } from '$lib/proforma';

/** Where the space's issuer stands for this reader. */
export interface IssuerReadiness {
  /** Complete, or set up and not readable here (then issue_invoice decides). */
  ready: boolean;
  /** Owner or admin of the space: may complete it. */
  canEdit: boolean;
  /** May complete a client's fiscal data (edits the space's money). */
  canEditClients: boolean;
  /** The required fields it lacks, when readable (all of them with no record). */
  missing: (keyof FiscalPrint)[];
}

/** The space's issuer, read once and shared (Ajustes › Espacio reads the same key). */
export function workspaceFiscalQueryOptions(workspaceId: string | null | undefined) {
  const id = workspaceId ?? '';
  return {
    queryKey: ['workspace-fiscal', id] as const,
    enabled: Boolean(workspaceId),
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<WorkspaceFiscalResponse>(`/api/workspaces/${encodeURIComponent(id)}/fiscal`, signal),
  };
}

/** Null while unknown: nothing is said about what has not been read. */
export function issuerReadiness(
  res: Pick<WorkspaceFiscalResponse, 'fiscal' | 'can_edit' | 'hidden' | 'can_edit_clients'> | null | undefined,
): IssuerReadiness | null {
  if (!res) return null;
  const missing = res.hidden ? [] : missingFields({ fiscal: res.fiscal ?? null });
  return { ready: missing.length === 0, canEdit: res.can_edit, canEditClients: res.can_edit_clients ?? res.can_edit, missing };
}

export type DraftNeed = 'issuer' | 'no_payer' | 'payer' | 'ready';

/**
 * The first thing a draft lacks, in the sheet's order: the company, then who
 * pays, then the client's data. Null for what is not a draft. A payer whose
 * data is on file but not yet on the draft (`stale`) is ready: «Emitir»
 * takes it on opening.
 */
export function draftNeed(
  invoice: Pick<MoneyInvoiceItem, 'status' | 'doc_type' | 'payer_fiscal_identity_id' | 'payer'>,
  issuer: IssuerReadiness | null,
): DraftNeed | null {
  if (invoice.status !== 'draft') return null;
  if (invoice.doc_type === 'proforma') return 'ready';
  if (issuer && !issuer.ready) return 'issuer';
  if (invoice.doc_type !== 'factura') return 'ready';
  const payer = payerFiscalState(invoice);
  if (payer === 'no_payer') return 'no_payer';
  if (payer === 'missing') return 'payer';
  return 'ready';
}

/**
 * The i18n keys of a need: what is missing (none when ready) and the verb.
 * Unknown permissions (`issuer` null) read as allowed: the sheet says who can.
 */
export function draftNeedKeys(need: DraftNeed, issuer: Pick<IssuerReadiness, 'canEdit' | 'canEditClients'> | null): { what: string | null; verb: string } {
  const canEditIssuer = issuer?.canEdit ?? false;
  const canEditClients = issuer?.canEditClients ?? true;
  switch (need) {
    case 'issuer':
      return { what: canEditIssuer ? 'issue.need_issuer' : 'issue.need_issuer_admin', verb: canEditIssuer ? 'issue.act_complete' : 'issue.act_see' };
    case 'no_payer':
      return { what: 'issue.need_no_payer', verb: 'issue.act_choose' };
    case 'payer':
      return { what: canEditClients ? 'issue.need_payer' : 'issue.need_payer_money', verb: canEditClients ? 'issue.act_complete' : 'issue.act_see' };
    default:
      return { what: null, verb: 'issue.verb' };
  }
}

/** One space whose company data is missing, for the notice on top of Cuentas. */
export interface IssuerNotice {
  id: string;
  name: string;
  canEdit: boolean;
  /** Something of it waits to be invoiced. */
  urgent: boolean;
  missing: (keyof FiscalPrint)[];
}

/**
 * The spaces whose company data is missing and that bill legally, for the
 * one notice at the top of Cuentas. `urgent` when one of them has something
 * to invoice: then it is the screen's amber, else it is said in ink. A space
 * this reader set aside («Ahora no», `dismissed`) stays out: its drafts still
 * say what they lack.
 */
export function issuerNotices(
  spaces: readonly { id: string; name: string; mode: 'off' | 'interno' | 'legal' }[],
  readiness: ReadonlyMap<string, IssuerReadiness | null>,
  toInvoice: ReadonlySet<string>,
  dismissed: (workspaceId: string) => boolean = () => false,
): IssuerNotice[] {
  const out: IssuerNotice[] = [];
  for (const s of spaces) {
    if (s.mode !== 'legal' || dismissed(s.id)) continue;
    const r = readiness.get(s.id);
    if (!r || r.ready) continue;
    out.push({ id: s.id, name: s.name, canEdit: r.canEdit, urgent: toInvoice.has(s.id), missing: r.missing });
  }
  return out;
}

/**
 * Where «Ahora no» on the notice is kept: the reader's own `help_seen` row
 * (`/api/me/help`), one key per space, so it holds on every device and comes
 * back with «Volver a ver las ayudas». A uuid without its dashes fits the
 * key's shape.
 */
export function issuerNoticeKey(workspaceId: string): string {
  return `event:fiscal_${workspaceId.replace(/-/g, '').toLowerCase()}`;
}
