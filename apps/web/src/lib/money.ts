/**
 * Money formatting + invoice tones — the single source for every money
 * surface (Money lens, line Money module, line header stats). Formerly
 * three drifting local copies: the lens omitted maximumFractionDigits
 * (allowed 3 decimals) and the line header showed 0 decimals while the
 * module showed 2 for the same figure.
 */

import * as v from 'valibot';
import { Constants, type Enums } from './db-types';
import { localDayISO } from './datetime';
import { DEFAULT_SEASON_START_MONTH, seasonStartFor, seasonYearOf, type SeasonStarts } from './season-year';
import { appLocale, LOCALE_TAG, t, type Locale } from './i18n';
import type { ResolvedScope } from './nav';
import { performanceStatusTone, type StatusTone } from './performance';

export type PaymentMethod = Enums<'payment_method'>;
export const PAYMENT_METHODS = Constants.public.Enums.payment_method;

/**
 * Money v3 (ADR-086 + ADR-087): a payment attaches to an invoice OR a scope
 * anchor (bolo / line / project) and carries an optional counterparty +
 * category. invoice_id is nullable now — the v2 path still passes it, the anchor
 * path omits it. The RPC enforces "an invoice or exactly one anchor".
 */
export const PaymentCreateSchema = v.object({
	invoice_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
	amount: v.pipe(v.number(), v.minValue(0.01)),
	received_on: v.pipe(v.string(), v.isoDate()),
	method: v.picklist(PAYMENT_METHODS),
	reference: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(200)))),
	notes: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(2000)))),
	bolo_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
	line_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
	project_id: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
	counterparty: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(200)))),
	category: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(60)))),
	// Client-generated, stable per intended payment — create_payment dedups on
	// it so a double-submit / two-tab race records one payment, not two.
	idempotency_key: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
});

export interface PaymentItem {
	id: string;
	workspace_id: string;
	invoice_id: string;
	amount: number;
	received_on: string;
	method: PaymentMethod;
	reference: string | null;
	notes: string | null;
	created_at: string;
	deleted_at?: string | null;
}

/**
 * Who an invoice can go to: an organization of a conversation the caller sees
 * (ADR-102 decision 5, `list_money_payer_organizations`). `has_fiscal_identity`
 * says whether a factura can be issued to it.
 */
export interface MoneyPayer {
	id: string;
	workspace_id: string;
	slug: string;
	name: string;
	has_fiscal_identity: boolean;
}

/** An invoice's payer as the invoice feed embeds it: the organization. */
interface InvoicePayer {
	id: string;
	slug: string;
	name: string;
	fiscal_identity_id: string | null;
}

/**
 * A document's tax breakdown is a list of generic, country-agnostic lines
 * (money v3 · grill 2026-07-23). Each is a signed rate: `add` (+IVA/TVA),
 * `withhold` (−IRPF), or `exempt` (0 + a legal reason). Spain is just a preset
 * (esTaxLines); France (TVA) plugs in as another preset with no model change.
 */
type TaxLineKind = 'add' | 'withhold' | 'exempt';

interface TaxLineInput {
	label: string;
	kind: TaxLineKind;
	rate_pct: number;
	exempt_reason?: string | null;
}

export interface InvoiceTaxLine extends TaxLineInput {
	id: string;
	base_amount: number;
	amount: number;
	ordinal: number;
}

/**
 * Signed contribution of one rate line over a base. Mirrors the SQL
 * round(base * rate / 100, 2) exactly: it works in integer base cents, because
 * a plain float base*rate undershoots a half-cent (e.g. 4.1*15 = 61.4999…) and
 * would round a cent low on the withhold path, drifting from the stored invoice.
 */
function taxLineAmount(base: number, line: TaxLineInput): number {
	if (line.kind === 'exempt') return 0;
	const baseCents = Math.round(base * 100);
	const magnitude = Math.round((baseCents * line.rate_pct) / 100) / 100;
	return line.kind === 'withhold' ? -magnitude : magnitude;
}

/** total = subtotal + Σ(signed line), snapped to cents; the pre-issue preview. */
export function applyTaxLines(subtotal: number, lines: TaxLineInput[]): number {
	const total = lines.reduce((sum, line) => sum + taxLineAmount(subtotal, line), subtotal);
	return Math.round(total * 100) / 100;
}

/**
 * Spain preset: turn the familiar IVA% / IRPF% inputs into generic tax lines.
 * The model never stores "IVA"/"IRPF" as columns — only these signed lines, so
 * France (TVA) or an exempt cross-border line are the same shape. A null/blank
 * percentage drops that line.
 */
export function esTaxLines(vatPct: number | null, irpfPct: number | null): TaxLineInput[] {
	const lines: TaxLineInput[] = [];
	if (vatPct != null) lines.push({ label: 'IVA', kind: 'add', rate_pct: vatPct });
	if (irpfPct != null) lines.push({ label: 'IRPF', kind: 'withhold', rate_pct: irpfPct });
	return lines;
}

/** «IVA 21%»: a tax line's name with its rate, once — a typed label may already carry it. */
export function taxLineLabel(tax: { label: string; kind: string; rate_pct: number | null }): string {
	if (tax.kind === 'exempt' || tax.rate_pct == null) return tax.label;
	const rate = `${tax.rate_pct}%`;
	return tax.label.replace(/\s+/g, '').endsWith(rate) ? tax.label : `${tax.label} ${rate}`;
}

/**
 * The taxes of a document as one short note, «+21 % IVA −15 % IRPF» (K8,
 * ADR-258): the figures of the bank (invoices, payments) carry their taxes,
 * and this says which, next to them. An exempt line says its name. Empty when
 * the document has none.
 */
export function taxNote(
	lines: readonly { label: string; kind: string; rate_pct: number | null }[],
	locale: Locale = appLocale(),
): string {
	const pct = new Intl.NumberFormat(LOCALE_TAG[locale], { style: 'percent', maximumFractionDigits: 2 });
	return [...lines]
		.sort((a, b) => (a.kind === 'add' ? 0 : 1) - (b.kind === 'add' ? 0 : 1))
		.map((l) => {
			if (l.kind === 'exempt' || l.rate_pct == null) return l.label;
			const label = l.label.replace(/\s*\d+([.,]\d+)?\s*%\s*$/, '');
			return `${l.kind === 'withhold' ? '\u2212' : '+'}${pct.format(Number(l.rate_pct) / 100)} ${label}`;
		})
		.join(' ');
}

/**
 * One note for many documents: theirs when they all say the same, else null.
 * An empty string is an answer: they agree on carrying no taxes, and nothing
 * is said (review 5); null is «they differ», «con impuestos».
 */
export function sharedTaxNote(
	docs: readonly { tax_lines: readonly { label: string; kind: string; rate_pct: number | null }[] }[],
	locale: Locale = appLocale(),
): string | null {
	const notes = new Set(docs.map((d) => taxNote(d.tax_lines, locale)));
	return notes.size === 1 ? [...notes][0]! : null;
}

export interface MoneyInvoiceItem {
	id: string;
	workspace_id: string;
	project_id: string | null;
	payer_organization_id: string | null;
	payer_fiscal_identity_id: string | null;
	doc_type: 'factura' | 'proforma' | 'rectificativa';
	number: string | null;
	status: string;
	issued_on: string;
	due_on: string | null;
	expected_on: string | null;
	payment_condition: string | null;
	subtotal: number;
	total: number;
	currency: string;
	country: string | null;
	tax_lines: InvoiceTaxLine[];
	notes: string | null;
	paid_amount: number;
	project: { id: string; slug: string; name: string; workspace_id: string } | null;
	payer: InvoicePayer | null;
	lines: { bolo_id: string | null }[];
	payments: PaymentItem[];
	/** A rectificativa: the invoice it corrects (ADR-271). */
	rectifies_invoice_id?: string | null;
	rectification_mode?: 'difference' | 'substitution' | null;
	/**
	 * An invoice with rectificativas (`foldRectifications`): its figures as
	 * printed, while `subtotal`, `total` and `tax_lines` are what stands after
	 * the issued corrections; and the corrections themselves, oldest first.
	 */
	printed_subtotal?: number;
	printed_total?: number;
	rectifications?: MoneyInvoiceItem[];
}

interface TermsInvoice {
	id: string;
	payer_organization_id: string | null;
	issued_on: string;
	total: number;
}

export interface TermsPayment {
	invoice_id: string;
	amount: number;
	received_on: string;
	deleted_at?: string | null;
}

export interface ObservedPayerTerms {
	days: number;
	samples: number;
}

const DAY_MS = 86_400_000;

function dayMs(day: string): number {
	return Date.parse(`${day.slice(0, 10)}T00:00:00Z`);
}

function daysBetween(from: string, to: string): number {
	return Math.round((dayMs(to) - dayMs(from)) / DAY_MS);
}

function addDays(day: string, count: number): string {
	const result = new Date(dayMs(day));
	result.setUTCDate(result.getUTCDate() + count);
	return result.toISOString().slice(0, 10);
}

/**
 * Observed collection terms per payer. Only fully covered invoices count,
 * and at least two samples are required before Zerø Tour claims a pattern.
 */
export function observedPayerTermsDays(
	invoices: TermsInvoice[],
	payments: TermsPayment[],
): Map<string, ObservedPayerTerms> {
	const activeByInvoice = new Map<string, TermsPayment[]>();
	for (const payment of payments) {
		if (payment.deleted_at) continue;
		const bucket = activeByInvoice.get(payment.invoice_id) ?? [];
		bucket.push(payment);
		activeByInvoice.set(payment.invoice_id, bucket);
	}

	const samplesByPayer = new Map<string, number[]>();
	for (const invoice of invoices) {
		if (!invoice.payer_organization_id) continue;
		const invoicePayments = activeByInvoice.get(invoice.id) ?? [];
		const paid = invoicePayments.reduce((sum, payment) => sum + Number(payment.amount), 0);
		if (paid < Number(invoice.total) || invoicePayments.length === 0) continue;
		const finalReceivedOn = invoicePayments
			.map((payment) => payment.received_on.slice(0, 10))
			.sort()
			.at(-1);
		if (!finalReceivedOn) continue;
		const days = Math.max(0, daysBetween(invoice.issued_on, finalReceivedOn));
		const bucket = samplesByPayer.get(invoice.payer_organization_id) ?? [];
		bucket.push(days);
		samplesByPayer.set(invoice.payer_organization_id, bucket);
	}

	const result = new Map<string, ObservedPayerTerms>();
	for (const [payerId, samples] of samplesByPayer) {
		if (samples.length < 2) continue;
		const sorted = [...samples].sort((a, b) => a - b);
		const middle = Math.floor(sorted.length / 2);
		const median =
			sorted.length % 2 === 1
				? sorted[middle]!
				: (sorted[middle - 1]! + sorted[middle]!) / 2;
		result.set(payerId, { days: median, samples: sorted.length });
	}
	return result;
}

/**
 * Whether a draft carries its payer's fiscal data into `issue_invoice`, which
 * freezes `payer_fiscal_identity_id` and nothing else:
 *  - `ready`: the draft has a receiver identity;
 *  - `stale`: the organization has one the draft does not (added after the
 *    draft was made): setting the payer again picks it up;
 *  - `missing`: the organization has none yet;
 *  - `no_payer`: the draft has no payer organization.
 */
type PayerFiscalState = 'ready' | 'stale' | 'missing' | 'no_payer';

export function payerFiscalState(
	invoice: Pick<MoneyInvoiceItem, 'payer_fiscal_identity_id' | 'payer'>,
): PayerFiscalState {
	if (invoice.payer_fiscal_identity_id) return 'ready';
	if (!invoice.payer) return 'no_payer';
	return invoice.payer.fiscal_identity_id ? 'stale' : 'missing';
}

type AgingStateName = 'within' | 'approaching' | 'past-expected' | 'paid';
type AgingSource = 'explicit' | 'observed' | 'due' | 'default';

/**
 * An issued invoice with no expected date, no due date and no observed terms
 * of its payer is expected this many days after issue (ADR-123): without it,
 * the debt most likely to be forgotten never fell due.
 */
const DEFAULT_TERMS_DAYS = 60;

interface AgingInvoice extends TermsInvoice {
	status: string;
	due_on: string | null;
	expected_on: string | null;
	observed_terms_days?: number | null;
}

interface InvoiceAgingState {
	expectedOn: string | null;
	expectedDays: number | null;
	daysRunning: number;
	paidAmount: number;
	state: AgingStateName;
	source: AgingSource;
}

/** Realistic invoice aging with an injected clock; no hidden wall-clock reads. */
export function agingState(
	invoice: AgingInvoice,
	payments: TermsPayment[],
	today: Date,
	/** Collected against the invoice's bolo before it existed (`boloCredits`). */
	credit = 0,
): InvoiceAgingState {
	const activePayments = payments.filter(
		(payment) => payment.invoice_id === invoice.id && !payment.deleted_at,
	);
	const paidAmount =
		activePayments.reduce((sum, payment) => sum + Number(payment.amount), 0) + credit;
	const observedDays = invoice.observed_terms_days;
	const expectedOn = invoice.expected_on
		? invoice.expected_on.slice(0, 10)
		: observedDays != null
			? addDays(invoice.issued_on, Math.round(observedDays))
			: invoice.due_on?.slice(0, 10) ?? addDays(invoice.issued_on, DEFAULT_TERMS_DAYS);
	const source: AgingSource = invoice.expected_on
		? 'explicit'
		: observedDays != null
			? 'observed'
			: invoice.due_on
				? 'due'
				: 'default';
	const todayDay = localDayISO(today);
	const daysRunning = Math.max(0, daysBetween(invoice.issued_on, todayDay));
	const expectedDays = expectedOn
		? Math.max(0, daysBetween(invoice.issued_on, expectedOn))
		: null;

	if (invoice.status === 'paid' || paidAmount >= Number(invoice.total)) {
		return { expectedOn, expectedDays, daysRunning, paidAmount, state: 'paid', source };
	}
	if (!expectedOn || expectedDays === null) {
		return { expectedOn, expectedDays, daysRunning, paidAmount, state: 'within', source };
	}
	if (todayDay > expectedOn) {
		return {
			expectedOn,
			expectedDays,
			daysRunning,
			paidAmount,
			state: 'past-expected',
			source,
		};
	}
	const daysLeft = daysBetween(todayDay, expectedOn);
	const approaching = daysLeft <= 14 || daysRunning >= expectedDays * 0.8;
	return {
		expectedOn,
		expectedDays,
		daysRunning,
		paidAmount,
		state: approaching ? 'approaching' : 'within',
		source,
	};
}

/**
 * Per-currency sums — never add EUR to USD. Sorted by currency code so
 * mixed-currency totals list in the same order on every surface.
 */
export function totalsByCurrency<T>(
	rows: readonly T[],
	currency: (row: T) => string,
	amount: (row: T) => number,
): [string, number][] {
	const map = new Map<string, number>();
	for (const row of rows) {
		const code = currency(row);
		map.set(code, (map.get(code) ?? 0) + amount(row));
	}
	return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
}

// One formatter per language and precision, made once. Grouping is forced:
// Spanish and Catalan leave four-digit numbers ungrouped by default («3710»),
// and the same money must read the same in Desk and in Cuentas.
const formatters = new Map<string, Intl.NumberFormat>();
function numberFormat(locale: Locale, digits: 0 | 2, currency?: string): Intl.NumberFormat {
	const key = `${locale}:${digits}:${currency ?? ''}`;
	let found = formatters.get(key);
	if (!found) {
		found = new Intl.NumberFormat(LOCALE_TAG[locale], {
			minimumFractionDigits: digits,
			maximumFractionDigits: digits,
			useGrouping: 'always',
			...(currency ? { style: 'currency', currency } : {}),
		});
		formatters.set(key, found);
	}
	return found;
}

const hasCents = (amount: number) => !Number.isInteger(Math.round(amount * 100) / 100);

/** "22.900" (and "148,35" with cents) in Spanish: the bare number, the caller renders the currency (S4). */
export function fmtMoney(amount: number, locale: Locale = appLocale()): string {
	return numberFormat(locale, hasCents(amount) ? 2 : 0).format(amount);
}

/** "3.200 €", "148,35 €" with cents (S4): the one money format; a missing amount is «—». */
export function fmtFee(amount: number | null, currency: string | null, locale: Locale = appLocale()): string {
	if (amount === null) return '—';
	return formatMoney(amount, currency, locale);
}

/** "22.900" — whole-number form for header stats where decimals are noise. */
export function fmtMoneyCompact(amount: number, locale: Locale = appLocale()): string {
	return numberFormat(locale, 0).format(amount);
}

/** "14.430 €": whole amount with the currency's symbol, for prose and doors (Desk). */
export function fmtCurrency(amount: number, currency: string | null, locale: Locale = appLocale()): string {
	return numberFormat(locale, 0, currency || 'EUR').format(amount);
}

/**
 * «148,35 €» when there are cents, «300 €» when there are none (S4, review
 * B7): what is paid to a person, or a sum that must add up, keeps its cents.
 */
export function fmtAmount(amount: number, currency: string | null, locale: Locale = appLocale()): string {
	return formatMoney(amount, currency, locale);
}

/**
 * A COLUMN OF MONEY (review m4): one precision for the whole column, so the
 * figures align. With a cent anywhere in it, every figure says two decimals;
 * without, none. Each figure carries its currency's sign (Neon B6).
 */
export function moneyColumn(
	amounts: readonly (number | null | undefined)[],
	locale: Locale = appLocale(),
): (n: number, currency?: string | null) => string {
	const digits = amounts.some((n) => typeof n === 'number' && hasCents(n)) ? 2 : 0;
	return (n, currency) => signed(n, (abs) => numberFormat(locale, digits, currency || 'EUR').format(abs));
}

/** One minus for money (Neon B6): «− 620,50 €», the sign and a space, never «-620,50 €». */
function signed(n: number, fmt: (abs: number) => string): string {
	return n < 0 && Math.abs(n) >= 0.005 ? `− ${fmt(Math.abs(n))}` : fmt(Math.abs(n) < 0.005 ? 0 : n);
}

/**
 * A DOCUMENT'S AMOUNT (review B2): two decimals always («1.200,00»), the bare
 * number. An invoice's columns add up and align; the app's «2.544 €» is not
 * for a legal document.
 */
export function fmtDocMoney(amount: number, locale: Locale = appLocale()): string {
	return numberFormat(locale, 2).format(amount);
}

/** The same with its currency's sign («1.200,00 €»): an invoice's figures inside the app. */
export function fmtDocAmount(amount: number, currency: string | null, locale: Locale = appLocale()): string {
	return numberFormat(locale, 2, currency || 'EUR').format(amount);
}

/**
 * THE ONE MONEY FORMAT (S4, ADR-288): «2.544 €», and the cents only when there
 * are any («148,35 €»). Grouped always, the currency's sign after.
 */
export function formatMoney(amount: number, currency: string | null, locale: Locale = appLocale()): string {
	return signed(amount, (abs) => numberFormat(locale, hasCents(abs) ? 2 : 0, currency || 'EUR').format(abs));
}

/** A dictionary word for `books.<prefix><value>`, or the raw value if none. */
function wordOr(key: string, locale: Locale, fallback: string): string {
	const out = t(key, locale);
	return out === key ? fallback : out;
}

/** A bolo's status in the session's language ("hold 1", "confirmed"…). */
export function boloStatusLabel(status: string, locale: Locale): string {
	// An option says its rank one way everywhere («1.ª opción», tarea 134):
	// the bolo reads the function's word, which already carries it.
	if (status === 'hold' || /^hold_[123]$/.test(status)) return t(`perf.status_${status}`, locale);
	return wordOr(`books.status_${status}`, locale, status.replace(/_/g, ' '));
}

/** An invoice's lifecycle word (draft · issued · paid · cancelled). */
export function invoiceStatusLabel(status: string, locale: Locale): string {
	return wordOr(`books.inv_status_${status}`, locale, status);
}

/** How a payment came in (Transfer · Card · Cash · Other). */
export function paymentMethodLabel(method: string, locale: Locale): string {
	return wordOr(`books.method_${method}`, locale, method);
}

/**
 * Invoice lifecycle → StateBadge tone. In ink (S1, review B4): the amber of
 * a money screen is what is late, said once, and red is a clash, never a
 * document. Issued is the normal state of an invoice.
 */
export function invoiceTone(status: string): 'neutral' | 'faint' {
	if (status === 'paid' || status === 'cancelled') return 'faint';
	return 'neutral';
}

/**
 * What a bolo's status says in the book (review M2): only how certain the deal
 * is. «facturado» and «cobrado» are old words of the same column; billing and
 * collecting live in their own columns (document, collect), so here they read
 * «hecho».
 */
export function boloCertainty(status: string): string {
	return status === 'invoiced' || status === 'paid' ? 'done' : status;
}

/**
 * A bolo's status → StateBadge tone on the money screens (Cuentas, a tour's
 * money, the bolo's sheet): the function's tones, but «facturado» in ink and
 * «cancelado» faint (S1, review B4). The Planner keeps its own.
 */
export function boloStatusTone(status: string): StatusTone {
	return performanceStatusTone(status);
}

/**
 * EL EMBUDO DE UN TRATO (ADR-087) — dónde puede nacer y adónde puede moverse.
 *
 * `bolo.status` comparte enum con `performance`, y ahí dentro hay dos palabras
 * que NO son suyas: `invoiced` y `paid`. Money v3 deriva lo cobrado de los
 * pagos contra el caché, no de esta columna, así que dejar que alguien las
 * escriba a mano crearía un segundo sitio donde vive la verdad del dinero.
 *
 * Y `cancelled`/`done` no son estados de nacimiento: un trato no se abre
 * muerto ni acabado.
 *
 * Estas dos listas son el ESPEJO de `bolo_status_can_open` /
 * `bolo_status_can_move` en la base (`20260829140000`). La base es la
 * autoridad —la API no es la única puerta— y esto está aquí para dar un 400
 * honesto antes de cruzar la red, y para que el desplegable de una pantalla no
 * tenga que inventarse la lista.
 */
export const BOLO_OPEN_STATUSES = [
  'proposed',
  'hold',
  'hold_1',
  'hold_2',
  'hold_3',
  'confirmed',
] as const;

export const BOLO_MOVE_STATUSES = [...BOLO_OPEN_STATUSES, 'cancelled', 'done'] as const;

// ── El radar de cobro de Cuentas (ADR-117) ──────────────────────────────────
//
// Todo lo que la lente cuenta sale de aquí, puro y con el reloj inyectado: la
// posición por moneda (las cuatro cifras), la cola de lo que pide atención, la
// previsión de entradas por mes y el estado de cada bolo que filtra el libro.
// Un bolo se mira una vez (`boloMoney`) y las cifras son sumas de esa mirada,
// para que una cifra y su filtro no puedan contar cosas distintas.

/** A bolo as `list_money_bolos` returns it (ADR-087). */
export interface MoneyBolo {
	id: string;
	project_id: string;
	line_id: string | null;
	conversation_id: string | null;
	venue_name: string | null;
	city: string | null;
	country: string | null;
	fee_amount: number | null;
	fee_currency: string | null;
	status: string;
	collected: number;
	function_count: number;
	/** La primera función viva: decide la temporada (ADR-117). */
	first_performed_at: string | null;
	/** La última función viva: el trato está hecho, y se puede facturar, cuando pasa (ADR-131). */
	last_performed_at: string | null;
	/** El contrato salió hacia la sala (ADR-163). Null: sin enviar. */
	contract_sent_at?: string | null;
	/** El contrato volvió firmado (ADR-163). Null: sin firmar. */
	contract_signed_at?: string | null;
	/** Cuándo se abrió el trato (tarea 120): el primer día de su historia. */
	created_at?: string | null;
	/** Cuándo pasó a contratado por última vez (tarea 120, trigger `bolo_confirmed_at`). Null: aún no, o no se sabe. */
	confirmed_at?: string | null;
	project: {
		id: string;
		slug: string;
		name: string;
		accent: string | null;
		workspace_id: string;
	} | null;
}

/**
 * The fee a new bolo of this project starts from (ADR-168): the one of its
 * last bolo with a fee. «Last» is the last created: a bolo's id is a UUIDv7,
 * time-ordered, so the greatest id is the newest. A cancelled bolo does not
 * count (its fee was not agreed). Null when the project has none.
 */
export function lastBoloFee(
	bolos: readonly Pick<MoneyBolo, 'id' | 'project_id' | 'fee_amount' | 'fee_currency' | 'status'>[],
	projectId: string,
): { amount: number; currency: string } | null {
	let last: (typeof bolos)[number] | null = null;
	for (const b of bolos) {
		if (b.project_id !== projectId || b.fee_amount === null || b.status === 'cancelled') continue;
		if (!last || b.id > last.id) last = b;
	}
	return last ? { amount: Number(last.fee_amount), currency: last.fee_currency ?? 'EUR' } : null;
}

export type InvoicingMode = 'off' | 'interno' | 'legal';

/** Statuses that count as sold (ADR-087); holds and proposed are pipeline. */
const CONTRACTED_STATUSES = ['confirmed', 'done', 'invoiced', 'paid'] as const;

export function isContracted(status: string): boolean {
	return (CONTRACTED_STATUSES as readonly string[]).includes(status);
}

/** Pipeline: not yet a deal (proposed, any hold). */
function isInProgress(status: string): boolean {
	return status === 'proposed' || status.startsWith('hold');
}

// ── Temporada: la de `$lib/season-year` (ADR-117 § 3, tarea 78) ──

/**
 * Which season a bolo lives in, as its starting year: the season of its first
 * function, by the start month of its space. A bolo with no function yet is a
 * live deal, so it lives in the season of today.
 */
export function boloSeason(
	bolo: Pick<MoneyBolo, 'first_performed_at'> & { project?: { workspace_id: string } | null },
	today: Date,
	starts?: SeasonStarts,
): number {
	return seasonYearOf(bolo.first_performed_at ?? localDayISO(today), seasonStartFor(starts, bolo.project?.workspace_id));
}

/**
 * The seasons there is anything to show for, newest first; today's always
 * included, by the screen's start month (`seasonStartOf`).
 */
export function seasonsOf(
	bolos: readonly (Pick<MoneyBolo, 'first_performed_at'> & { project?: { workspace_id: string } | null })[],
	today: Date,
	starts?: SeasonStarts,
	startMonth: number = DEFAULT_SEASON_START_MONTH,
): number[] {
	const set = new Set<number>([seasonYearOf(localDayISO(today), startMonth)]);
	for (const b of bolos) set.add(boloSeason(b, today, starts));
	return [...set].sort((a, b) => b - a);
}

// ── Documentos por bolo ──

const DOC_RANK: Record<string, number> = { issued: 0, paid: 1, draft: 2 };

/**
 * Each bolo's documents, the LIVE one first (issued > paid > draft > cancelled),
 * newest first within a status: a bolo's chip and its owed figure read
 * `docs[0]`, never raw API order (which floats a fresh draft first).
 */
export function invoicesByBolo(invoices: readonly MoneyInvoiceItem[]): Map<string, MoneyInvoiceItem[]> {
	const map = new Map<string, MoneyInvoiceItem[]>();
	for (const inv of invoices) {
		for (const id of new Set(inv.lines.map((l) => l.bolo_id).filter((x): x is string => !!x))) {
			const bucket = map.get(id) ?? [];
			bucket.push(inv);
			map.set(id, bucket);
		}
	}
	for (const bucket of map.values()) {
		bucket.sort(
			(a, b) =>
				(DOC_RANK[a.status] ?? 3) - (DOC_RANK[b.status] ?? 3) ||
				(b.issued_on ?? '').localeCompare(a.issued_on ?? ''),
		);
	}
	return map;
}

/**
 * `agingState` with the payer's observed terms filled in: the one way every
 * money surface decides whether an invoice is late. **Desk must use this**
 * (`.state === 'past-expected'`) instead of `due_on`, so «vencido» means the
 * same thing everywhere (ADR-117 § 4).
 */
export function invoiceAging(
	invoice: MoneyInvoiceItem,
	termsByPayer: ReadonlyMap<string, ObservedPayerTerms>,
	today: Date,
	credit = 0,
): InvoiceAgingState {
	return agingState(
		{
			...invoice,
			observed_terms_days: invoice.payer_organization_id
				? termsByPayer.get(invoice.payer_organization_id)?.days ?? null
				: null,
		},
		invoice.payments,
		today,
		credit,
	);
}

function livePaid(doc: MoneyInvoiceItem): number {
	return doc.payments.filter((p) => !p.deleted_at).reduce((sum, p) => sum + Number(p.amount), 0);
}

/**
 * What each live document carries from before it existed: an advance at
 * signing goes against the bolo (there was no invoice yet), and it is the
 * bolo's live document that it pays. Per invoice id, the bolo's `collected`
 * less what went to its documents (only the ones wholly of that bolo count in
 * `collected`, as in `list_money_bolos`). Documentos and Hoy add it to the
 * invoice's own payments, so they read what the ledger reads (`boloMoney`).
 */
export function boloCredits(
	bolos: readonly Pick<MoneyBolo, 'id' | 'collected'>[],
	byBolo: ReadonlyMap<string, readonly MoneyInvoiceItem[]>,
): Map<string, number> {
	const credits = new Map<string, number>();
	for (const b of bolos) {
		const docs = byBolo.get(b.id) ?? [];
		const doc = docs.find((d) => d.status !== 'cancelled');
		if (!doc) continue;
		const onDocs = docs
			.filter((d) => d.lines.every((l) => !l.bolo_id || l.bolo_id === b.id))
			.reduce((sum, d) => sum + livePaid(d), 0);
		const anchored = Number(b.collected ?? 0) - onDocs;
		if (anchored > 0) credits.set(doc.id, (credits.get(doc.id) ?? 0) + anchored);
	}
	return credits;
}

// ── Un bolo, mirado una vez ──

type CollectState = 'full' | 'partial' | 'unpaid' | 'none';

export interface BoloMoney {
	currency: string;
	fee: number | null;
	collected: number;
	contracted: boolean;
	inProgress: boolean;
	/** The live document: issued, else paid, else draft. Cancelled never. */
	doc: MoneyInvoiceItem | null;
	/**
	 * What the issued document still lacks: its total less what the bolo
	 * collected, leaving out what was paid against the bolo's other documents.
	 */
	docOpen: number;
	/** Por cobrar: `docOpen`, once the deal is contracted (ADR-117 § 6, ADR-123). */
	owed: number;
	/** The issued document's aging, when there is one. */
	aging: InvoiceAgingState | null;
	overdue: boolean;
	/** Days past the expected date (0 when not overdue). */
	daysLate: number;
	/**
	 * Contracted, with a fee, invoicing on, first function already past, and
	 * nothing issued: no document, or only a draft (a draft nobody issues is
	 * the easiest way never to bill a function).
	 */
	toInvoice: boolean;
	/**
	 * The same deal BEFORE it is done: contracted, with a fee, invoicing on,
	 * nothing issued, and its last function still ahead or no function at all.
	 * «Por facturar» waits for the function (ADR-131); this is what it waits for,
	 * so the figure can say why it reads 0 with confirmed fees on screen.
	 */
	toInvoiceLater: boolean;
	/**
	 * Why the bolo is in «Tengo que facturar» (K1, review B2), the ONE rule the
	 * card and the book's «Por facturar» filter read: `done` (last function
	 * past, nothing issued), `draft` (a draft is ready), `soon` (its last
	 * function within `INVOICE_SOON_DAYS`). Null: it does not ask yet.
	 */
	invoiceWhy: InvoiceWhy | null;
	/** Contracted and no fee yet. */
	noFee: boolean;
	collect: CollectState;
	/**
	 * What came in, in the business's base (K8, ADR-258). A payment against a
	 * document is cash, taxes in; it is brought to base at that document's own
	 * ratio (subtotal / total), so a 2.544 € transfer for a 2.400 € fee is
	 * 2.400 € collected. A payment against the bolo (an advance on the fee) is
	 * base already.
	 */
	collectedBase: number;
	/** Still to come in, in base: the contracted fee less `collectedBase`, never below 0. */
	pendingBase: number;
}

/** Days before the last function when a bolo already asks for its invoice (M4: «esta semana se factura»). */
export const INVOICE_SOON_DAYS = 7;

export type InvoiceWhy = 'draft' | 'done' | 'soon';

export interface MoneyContext {
	invoicesByBolo: ReadonlyMap<string, readonly MoneyInvoiceItem[]>;
	termsByPayer: ReadonlyMap<string, ObservedPayerTerms>;
	modeOf: (bolo: MoneyBolo) => InvoicingMode;
	today: Date;
	/** Each space's season start month (`$lib/season-year`); absent, September. */
	seasonStarts?: SeasonStarts;
}

/** Today on the reader's wall clock: at 00:30 in Madrid it is already tomorrow's date, not UTC's. */
function todayDay(today: Date): string {
	return localDayISO(today);
}

export function boloMoney(b: MoneyBolo, ctx: MoneyContext): BoloMoney {
	const currency = b.fee_currency ?? 'EUR';
	const fee = b.fee_amount === null ? null : Number(b.fee_amount);
	const collected = Number(b.collected ?? 0);
	const contracted = isContracted(b.status);
	const docs = ctx.invoicesByBolo.get(b.id) ?? [];
	const doc = docs.find((d) => d.status !== 'cancelled') ?? null;
	const issued = doc?.status === 'issued' ? doc : null;
	// What went to the bolo's OTHER documents is theirs: a second live invoice
	// must not swallow the first one's payments (the RPC does not forbid two).
	const elsewhere = issued
		? docs
				.filter((d) => d.id !== issued.id)
				.flatMap((d) => d.payments)
				.filter((p) => !p.deleted_at)
				.reduce((sum, p) => sum + Number(p.amount), 0)
		: 0;
	const docOpen = issued ? Math.max(0, Number(issued.total) - (collected - elsewhere)) : 0;
	// A document of a deal not yet confirmed is a quote, not a debt (ADR-123).
	const owed = contracted ? docOpen : 0;
	// An advance against the bolo pays the issued document too (A2, 28-11).
	const credit = issued ? Math.max(0, collected - elsewhere - livePaid(issued)) : 0;
	const aging = issued ? invoiceAging(issued, ctx.termsByPayer, ctx.today, credit) : null;
	const overdue = owed > 0 && aging?.state === 'past-expected';
	const daysLate =
		overdue && aging?.expectedOn ? Math.max(0, daysBetween(aging.expectedOn, todayDay(ctx.today))) : 0;
	// Performed once the LAST function is past: a bolo of three is not
	// «por facturar» after its first night (ADR-131).
	const performed = b.last_performed_at ? b.last_performed_at.slice(0, 10) < todayDay(ctx.today) : false;
	const billable =
		(b.status === 'confirmed' || b.status === 'done') &&
		fee !== null &&
		fee > 0 &&
		ctx.modeOf(b) !== 'off' &&
		(doc === null || doc.status === 'draft');
	const toInvoice = billable && performed;
	const toInvoiceLater = billable && !performed;
	const lastDay = b.last_performed_at?.slice(0, 10) ?? null;
	const invoiceWhy: InvoiceWhy | null = !billable
		? null
		: doc?.status === 'draft'
			? 'draft'
			: performed
				? 'done'
				: lastDay && lastDay <= addDays(todayDay(ctx.today), INVOICE_SOON_DAYS)
					? 'soon'
					: null;
	// In base (K8): what was paid against a document, at that document's own
	// ratio; what was paid against the bolo itself (an advance on the fee,
	// ADR-086 D3), as it is: it was agreed on the fee, without taxes.
	// Only the documents wholly of this bolo count, as in `collected` and
	// `boloCredits`: a two-bolo invoice is not paid twice. And never more than
	// the fee: an advance (base) and the rest of the invoice (total less the
	// advance, taxes in) would count the advance's taxes twice; the fee is what
	// was sold, so once everything is in, collected is the fee (ADR-258 § 3).
	const onDocs = docs
		.filter((d) => d.lines.every((l) => !l.bolo_id || l.bolo_id === b.id))
		.map((d) => ({ paid: livePaid(d), ratio: baseRatio(d) }));
	const anchored = Math.max(0, collected - onDocs.reduce((sum, d) => sum + d.paid, 0));
	const rawBase = cents(anchored + onDocs.reduce((sum, d) => sum + d.paid * d.ratio, 0));
	// What was sold, in base: the fee, or, once an invoice wholly of this bolo
	// has been rectified (ADR-271), what stands of it (`foldRectifications`):
	// a fee corrected from 4.600 to 4.000 leaves 4.000 to collect, not 4.600.
	const rectified =
		doc && doc.printed_subtotal !== undefined && doc.lines.every((l) => !l.bolo_id || l.bolo_id === b.id)
			? Number(doc.subtotal)
			: null;
	const sold = rectified ?? fee;
	const collectedBase = sold !== null ? Math.min(Math.max(0, sold), rawBase) : rawBase;
	const target = issued ? Number(issued.total) : fee ?? 0;
	const collect: CollectState =
		fee === null && !issued
			? 'none'
			: collected <= 0
				? 'unpaid'
				: collected >= target
					? 'full'
					: 'partial';
	return {
		currency,
		fee,
		collected,
		contracted,
		inProgress: isInProgress(b.status),
		doc,
		docOpen,
		owed,
		aging,
		overdue,
		daysLate,
		toInvoice,
		toInvoiceLater,
		invoiceWhy,
		noFee: contracted && fee === null,
		collect,
		collectedBase,
		pendingBase: contracted && sold !== null ? Math.max(0, cents(sold - collectedBase)) : 0,
	};
}

function cents(n: number): number {
	return Math.round(n * 100) / 100;
}

/** subtotal / total of a document: what one euro of it is worth in base. 1 without taxes. */
export function baseRatio(doc: Pick<MoneyInvoiceItem, 'subtotal' | 'total'> | null): number {
	const total = Number(doc?.total ?? 0);
	const subtotal = Number(doc?.subtotal ?? 0);
	return doc && total > 0 && subtotal > 0 ? subtotal / total : 1;
}

/**
 * What «collected» is measured against, in one base: the live document's
 * total (taxes in) when there is one, draft included; else the fee. «cobrado
 * 1.560 / 5.200» on an invoice of 5.512 mixed the two (M1, 28-11).
 */
export function collectTarget(m: Pick<BoloMoney, 'doc' | 'fee'>): number | null {
	return m.doc ? Number(m.doc.total) : m.fee;
}

// ── Registrar un cobro (ADR-123) ──

interface PaymentProposal {
	/** The issued document the payment goes against; null = anchored to the bolo. */
	invoiceId: string | null;
	/** What is still owed: the document's open amount WITH taxes, else the fee less collected. */
	amount: number;
	/** Who pays: the document's payer, else the venue. */
	counterparty: string;
}

/**
 * A payment recorded from Cuentas goes against the bolo's issued document
 * when there is one (that is the path that marks the invoice paid, feeds the
 * payer's observed terms and keeps Documentos and Desk in step); without a
 * document it anchors to the bolo, against the fee.
 */
export function paymentProposal(b: MoneyBolo, m: BoloMoney): PaymentProposal {
	if (m.doc?.status === 'issued') {
		return {
			invoiceId: m.doc.id,
			amount: m.docOpen,
			counterparty: m.doc.payer?.name ?? b.venue_name ?? '',
		};
	}
	return {
		invoiceId: null,
		amount: Math.max(0, (m.fee ?? 0) - m.collected),
		counterparty: b.venue_name ?? '',
	};
}

// ── Las cuatro cifras, por moneda ──

interface MoneyPosition {
	currency: string;
	/** Por cobrar (all seasons: a debt does not expire with the season). */
	owed: number;
	overdue: number;
	owedCount: number;
	overdueCount: number;
	/** Por facturar (all seasons). */
	toInvoice: number;
	toInvoiceCount: number;
	/**
	 * Contracted fees that will be «por facturar» once their functions are
	 * done (all seasons, like `toInvoice`); `undatedCount` of them have no live
	 * function at all, and never get there until one is added.
	 */
	toInvoiceLater: number;
	toInvoiceLaterCount: number;
	undatedCount: number;
	/** Expected in the next 30 days (issued, unpaid, expected date in [today, today+30]). */
	inflow30: number;
	inflow30Count: number;
	/**
	 * Season figures: only bolos of the chosen season, all in base (K8,
	 * ADR-258): `sold` is the contracted fees, `collected` what came in without
	 * taxes. Issuing an invoice changes none of them.
	 */
	sold: number;
	collected: number;
	/** Invoiced and not yet collected, inside the season. */
	invoicedOpen: number;
	/** Contracted and not yet invoiced nor collected, inside the season. */
	uninvoiced: number;
	holds: number;
	holdsCount: number;
	seasonCount: number;
}

function emptyPosition(currency: string): MoneyPosition {
	return {
		currency,
		owed: 0,
		overdue: 0,
		owedCount: 0,
		overdueCount: 0,
		toInvoice: 0,
		toInvoiceCount: 0,
		toInvoiceLater: 0,
		toInvoiceLaterCount: 0,
		undatedCount: 0,
		inflow30: 0,
		inflow30Count: 0,
		sold: 0,
		collected: 0,
		invoicedOpen: 0,
		uninvoiced: 0,
		holds: 0,
		holdsCount: 0,
		seasonCount: 0,
	};
}

/**
 * The four figures per currency, never EUR plus USD, the currency that
 * moves most first. Por cobrar, por facturar
 * and the 30-day inflow ignore the season (a July invoice of last season is
 * still owed); only the season figure is clipped to `season`.
 */
export function moneyPosition(
	bolos: readonly MoneyBolo[],
	ctx: MoneyContext,
	season: number,
): MoneyPosition[] {
	const map = new Map<string, MoneyPosition>();
	const ensure = (currency: string) => {
		const found = map.get(currency);
		if (found) return found;
		const created = emptyPosition(currency);
		map.set(currency, created);
		return created;
	};
	const today = todayDay(ctx.today);
	const horizon = addDays(today, 30);
	for (const b of bolos) {
		const m = boloMoney(b, ctx);
		const pos = ensure(m.currency);
		if (m.owed > 0) {
			pos.owed += m.owed;
			pos.owedCount += 1;
			if (m.overdue) {
				pos.overdue += m.owed;
				pos.overdueCount += 1;
			} else if (m.aging?.expectedOn && m.aging.expectedOn >= today && m.aging.expectedOn <= horizon) {
				pos.inflow30 += m.owed;
				pos.inflow30Count += 1;
			}
		}
		if (m.toInvoice) {
			pos.toInvoice += m.fee ?? 0;
			pos.toInvoiceCount += 1;
		}
		if (m.toInvoiceLater) {
			pos.toInvoiceLater += m.fee ?? 0;
			pos.toInvoiceLaterCount += 1;
			if (!b.last_performed_at) pos.undatedCount += 1;
		}
		if (boloSeason(b, ctx.today, ctx.seasonStarts) !== season) continue;
		pos.seasonCount += 1;
		if (m.fee === null) continue;
		if (m.contracted) {
			// The business in base (K8, ADR-258; supersedes ADR-125 § 3): sold is
			// the fee, collected is what came in without its taxes. Issuing an
			// invoice moves nothing here; a bolo collected in full is 100 %.
			const collected = Math.min(m.collectedBase, m.fee);
			const invoicedOpen = Math.min(cents(m.owed * baseRatio(m.doc)), m.fee - collected);
			pos.sold += m.fee;
			pos.collected += collected;
			pos.invoicedOpen += invoicedOpen;
			pos.uninvoiced += Math.max(0, m.fee - collected - invoicedOpen);
		} else if (m.inProgress) {
			pos.holds += m.fee;
			pos.holdsCount += 1;
		}
	}
	return [...map.values()].sort(
		(a, b) => positionWeight(b) - positionWeight(a) || a.currency.localeCompare(b.currency),
	);
}

/** How much a currency moves: the main one goes first, not the first in the alphabet. */
function positionWeight(p: MoneyPosition): number {
	return p.owed + p.toInvoice + p.sold + p.holds;
}

/** A currency with nothing owed, to invoice or coming in: one line, not four cards of zeros. */
export function isQuietPosition(p: MoneyPosition): boolean {
	return p.owed === 0 && p.toInvoice === 0 && p.inflow30 === 0;
}

// ── Pide atención ──

type AttentionKind = 'overdue' | 'to_invoice' | 'draft' | 'fiscal' | 'contract' | 'no_fee';

/** Days before a confirmed deal's function when an unsigned contract asks for a hand (ADR-163). */
export const CONTRACT_DUE_DAYS = 14;

export type ContractState = 'unsent' | 'sent' | 'signed';

/** Where a bolo's contract stands (ADR-163): unsent, sent, signed. */
export function contractState(b: Pick<MoneyBolo, 'contract_sent_at' | 'contract_signed_at'>): ContractState {
	if (b.contract_signed_at) return 'signed';
	if (b.contract_sent_at) return 'sent';
	return 'unsent';
}

/**
 * A confirmed deal with a function from today to `CONTRACT_DUE_DAYS` ahead
 * and no signed contract (ADR-163). «A function in the window» is read from
 * the first and last live functions: the deal has not ended and its first
 * date is inside the window or already behind (a tour under way still has
 * no signed contract, and that asks too).
 */
export function contractDue(
	b: Pick<MoneyBolo, 'status' | 'first_performed_at' | 'last_performed_at' | 'contract_signed_at'>,
	today: Date,
): boolean {
	if (b.status !== 'confirmed' || b.contract_signed_at) return false;
	if (!b.first_performed_at || !b.last_performed_at) return false;
	const day = todayDay(today);
	const first = b.first_performed_at.slice(0, 10);
	const last = b.last_performed_at.slice(0, 10);
	return last >= day && first <= addDays(day, CONTRACT_DUE_DAYS);
}

export interface AttentionItem {
	kind: AttentionKind;
	bolo: MoneyBolo;
	/** The document the item is about (overdue, draft, fiscal). */
	doc: MoneyInvoiceItem | null;
	amount: number | null;
	currency: string;
	/** Overdue: days past the expected date. */
	daysLate: number;
	/** Overdue: the expected date, where it came from and the payer's observed terms. */
	aging: InvoiceAgingState | null;
	observedDays: number | null;
}

const KIND_ORDER: Record<AttentionKind, number> = { overdue: 0, to_invoice: 1, draft: 2, fiscal: 3, contract: 4, no_fee: 5 };

/**
 * What asks for a hand, worst first: overdue (most days late first), functions
 * done without a document (oldest first), done with a draft nobody issued,
 * factura drafts the payer's missing fiscal data blocks, confirmed deals with
 * a function within two weeks and no signed contract (ADR-163), contracted
 * deals with no fee. One row per bolo, each
 * with ONE action (the screen maps kind → action).
 */
export function attentionItems(bolos: readonly MoneyBolo[], ctx: MoneyContext): AttentionItem[] {
	const out: AttentionItem[] = [];
	for (const b of bolos) {
		const m = boloMoney(b, ctx);
		const base = { bolo: b, currency: m.currency, daysLate: 0, aging: null, observedDays: null };
		if (m.overdue && m.doc) {
			out.push({
				...base,
				kind: 'overdue',
				doc: m.doc,
				amount: m.owed,
				daysLate: m.daysLate,
				aging: m.aging,
				observedDays: m.doc.payer_organization_id
					? ctx.termsByPayer.get(m.doc.payer_organization_id)?.days ?? null
					: null,
			});
		} else if (m.toInvoice && !m.doc) {
			out.push({ ...base, kind: 'to_invoice', doc: null, amount: m.fee });
		} else if (
			m.doc?.status === 'draft' &&
			m.doc.doc_type === 'factura' &&
			payerFiscalState(m.doc) !== 'ready'
		) {
			out.push({ ...base, kind: 'fiscal', doc: m.doc, amount: Number(m.doc.total) });
		} else if (m.toInvoice && m.doc) {
			out.push({ ...base, kind: 'draft', doc: m.doc, amount: Number(m.doc.total) });
		} else if (contractDue(b, ctx.today)) {
			out.push({ ...base, kind: 'contract', doc: null, amount: m.fee });
		} else if (m.noFee && (b.status === 'confirmed' || b.status === 'done')) {
			// A function done without a fee is one nobody will ever invoice.
			out.push({ ...base, kind: 'no_fee', doc: null, amount: null });
		}
	}
	const doneFirst = (i: AttentionItem) => (i.kind === 'no_fee' && i.bolo.status === 'done' ? 0 : 1);
	return out.sort(
		(a, b) =>
			KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
			doneFirst(a) - doneFirst(b) ||
			b.daysLate - a.daysLate ||
			(a.bolo.first_performed_at ?? '9999').localeCompare(b.bolo.first_performed_at ?? '9999'),
	);
}

// ── Lo que entra ──

interface InflowMonth {
	/** "2026-10". */
	month: string;
	/** Issued, unpaid, expected that month (from today on). */
	expected: number;
	/** Contracted without a document, first function that month (from today on). */
	contracted: number;
}

interface InflowForecast {
	currency: string;
	months: InflowMonth[];
	/** Issued and unpaid with no expected date, no due date and no observed terms: placed at DEFAULT_TERMS_DAYS. */
	undated: number;
}

function monthKey(day: string): string {
	return day.slice(0, 7);
}

function nextMonths(today: string, count: number): string[] {
	const year = Number(today.slice(0, 4));
	const month = Number(today.slice(5, 7)) - 1;
	return Array.from({ length: count }, (_, i) => {
		const d = new Date(Date.UTC(year, month + i, 1));
		return d.toISOString().slice(0, 7);
	});
}

/**
 * The next `count` months of incoming money per currency, starting this month.
 * Overdue money is not forecast (it already sits in «vencido»); a function
 * already past without a document is «por facturar», not future.
 */
export function expectedInflow(
	bolos: readonly MoneyBolo[],
	ctx: MoneyContext,
	count = 4,
): InflowForecast[] {
	const today = todayDay(ctx.today);
	const keys = nextMonths(today, count);
	const map = new Map<string, InflowForecast>();
	const ensure = (currency: string) => {
		const found = map.get(currency);
		if (found) return found;
		const created: InflowForecast = {
			currency,
			months: keys.map((month) => ({ month, expected: 0, contracted: 0 })),
			undated: 0,
		};
		map.set(currency, created);
		return created;
	};
	for (const b of bolos) {
		const m = boloMoney(b, ctx);
		if (m.owed > 0 && !m.overdue) {
			const f = ensure(m.currency);
			const on = m.aging?.expectedOn;
			if (m.aging?.source === 'default') f.undated += 1;
			if (on && on >= today) {
				const slot = f.months.find((x) => x.month === monthKey(on));
				if (slot) slot.expected += m.owed;
			}
		}
		// A draft is not an invoice yet: the deal still comes in as «contracted».
		// It comes in after the last function, when it can be invoiced (ADR-131).
		// A draft already says how much (with taxes) and, if set, when: what
		// will come in is its total less the advance, on its expected day.
		if (m.contracted && (m.doc === null || m.doc.status === 'draft') && m.fee && b.last_performed_at) {
			const draft = m.doc?.status === 'draft' ? m.doc : null;
			const last = b.last_performed_at.slice(0, 10);
			const expected = draft?.expected_on?.slice(0, 10);
			const day = expected && expected > last ? expected : last;
			if (day < today) continue;
			const slot = ensure(m.currency).months.find((x) => x.month === monthKey(day));
			if (slot) slot.contracted += Math.max(0, Number(draft?.total ?? m.fee) - m.collected);
		}
	}
	const weight = (f: InflowForecast) => f.months.reduce((sum, m) => sum + m.expected + m.contracted, 0);
	// A currency with nothing coming in these months is not drawn: four zero bars say nothing.
	return [...map.values()]
		.filter((f) => weight(f) > 0 || f.undated > 0)
		.sort((a, b) => weight(b) - weight(a) || a.currency.localeCompare(b.currency));
}

// ── El libro: los filtros son las cifras ──

export const LEDGER_FILTERS = ['all', 'owed', 'overdue', 'to_invoice', 'in_progress'] as const;
export type LedgerFilter = (typeof LEDGER_FILTERS)[number];

export function matchesLedgerFilter(m: BoloMoney, filter: LedgerFilter): boolean {
	switch (filter) {
		case 'owed':
			return m.owed > 0;
		case 'overdue':
			return m.overdue;
		case 'to_invoice':
			// The same bolos as «Tengo que facturar» (review B2).
			return m.invoiceWhy !== null;
		case 'in_progress':
			return m.inProgress;
		default:
			return true;
	}
}

/**
 * A bolo is in the scope when its space, its project or its line is pinned.
 * A pinned line narrows to its own bolos, not its project's (unlike `inScope`,
 * which reaches a line's project): Cuentas and the expense's anchors read this.
 */
export function boloInScope(
  scope: Pick<ResolvedScope, 'isEmpty' | 'workspaceIds' | 'projects' | 'lineIds'>,
  b: Pick<MoneyBolo, 'line_id' | 'project'>,
): boolean {
  if (scope.isEmpty) return true;
  const ws = b.project?.workspace_id;
  if (ws && scope.workspaceIds.includes(ws)) return true;
  if (b.project && scope.projects.some((p) => p.id === b.project!.id)) return true;
  return Boolean(b.line_id && scope.lineIds.includes(b.line_id));
}
