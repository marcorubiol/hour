import { describe, expect, it } from 'vitest';
import {
	agingState,
	applyTaxLines,
	boloStatusLabel,
	lastBoloFee,
	esTaxLines,
	fmtCurrency,
	fmtFee,
	taxLineLabel,
	fmtMoney,
	fmtMoneyCompact,
	invoiceStatusLabel,
	observedPayerTermsDays,
	payerFiscalState,
	paymentMethodLabel,
	type TermsPayment,
} from './money';

describe('payerFiscalState', () => {
	const payer = { id: 'o', slug: 'sala', name: 'Sala', fiscal_identity_id: null };

	it('is ready when the draft carries a receiver identity, whatever the organization has', () => {
		expect(payerFiscalState({ payer_fiscal_identity_id: 'fi', payer })).toBe('ready');
		expect(payerFiscalState({ payer_fiscal_identity_id: 'fi', payer: null })).toBe('ready');
	});

	it('is stale when only the organization has fiscal data', () => {
		expect(
			payerFiscalState({ payer_fiscal_identity_id: null, payer: { ...payer, fiscal_identity_id: 'fi' } }),
		).toBe('stale');
	});

	it('is missing when the organization has none, no_payer without organization', () => {
		expect(payerFiscalState({ payer_fiscal_identity_id: null, payer })).toBe('missing');
		expect(payerFiscalState({ payer_fiscal_identity_id: null, payer: null })).toBe('no_payer');
	});
});

describe('observedPayerTermsDays', () => {
	it('returns the median only after two fully paid samples', () => {
		const invoices = [
			{ id: 'i-30', payer_organization_id: 'payer-a', issued_on: '2026-01-01', total: 100 },
			{ id: 'i-60', payer_organization_id: 'payer-a', issued_on: '2026-02-01', total: 200 },
			{ id: 'i-one', payer_organization_id: 'payer-b', issued_on: '2026-01-01', total: 100 },
			{ id: 'i-partial', payer_organization_id: 'payer-a', issued_on: '2026-03-01', total: 500 },
		];
		const payments: TermsPayment[] = [
			{ invoice_id: 'i-30', amount: 100, received_on: '2026-01-31' },
			{ invoice_id: 'i-60', amount: 50, received_on: '2026-03-01' },
			{ invoice_id: 'i-60', amount: 150, received_on: '2026-04-02' },
			{ invoice_id: 'i-one', amount: 100, received_on: '2026-01-21' },
			{ invoice_id: 'i-partial', amount: 250, received_on: '2026-03-20' },
		];

		const result = observedPayerTermsDays(invoices, payments);

		expect(result.get('payer-a')).toEqual({ days: 45, samples: 2 });
		expect(result.has('payer-b')).toBe(false);
	});

	it('ignores soft-deleted payments', () => {
		const result = observedPayerTermsDays(
			[
				{ id: 'one', payer_organization_id: 'payer', issued_on: '2026-01-01', total: 10 },
				{ id: 'two', payer_organization_id: 'payer', issued_on: '2026-02-01', total: 10 },
			],
			[
				{ invoice_id: 'one', amount: 10, received_on: '2026-01-10', deleted_at: null },
				{ invoice_id: 'two', amount: 10, received_on: '2026-02-10', deleted_at: '2026-02-11' },
			],
		);

		expect(result.size).toBe(0);
	});
});

describe('agingState', () => {
	const base = {
		id: 'invoice',
		payer_organization_id: 'payer',
		issued_on: '2026-01-01',
		due_on: '2026-02-15',
		expected_on: null,
		observed_terms_days: null,
		status: 'issued',
		total: 100,
	};

	it('uses explicit expectation before observed terms and due date', () => {
		const state = agingState(
			{ ...base, expected_on: '2026-03-02', observed_terms_days: 90 },
			[],
			new Date('2026-02-16T12:00:00Z'),
		);

		expect(state).toMatchObject({
			expectedOn: '2026-03-02',
			expectedDays: 60,
			daysRunning: 46,
			state: 'approaching',
			source: 'explicit',
		});
	});

	it('falls back to observed payer terms, then marks past expectation', () => {
		const state = agingState(
			{ ...base, observed_terms_days: 30 },
			[],
			new Date('2026-02-10T12:00:00Z'),
		);

		expect(state).toMatchObject({
			expectedOn: '2026-01-31',
			expectedDays: 30,
			state: 'past-expected',
			source: 'observed',
		});
	});

	it('falls back to due date when no better expectation exists', () => {
		const state = agingState(base, [], new Date('2026-01-10T12:00:00Z'));
		expect(state).toMatchObject({
			expectedOn: '2026-02-15',
			state: 'within',
			source: 'due',
		});
	});

	it('without any date, expects the invoice 60 days after issue: it can fall due (ADR-123)', () => {
		const undated = { ...base, due_on: null };
		expect(agingState(undated, [], new Date('2026-02-10T12:00:00Z'))).toMatchObject({
			expectedOn: '2026-03-02',
			expectedDays: 60,
			state: 'within',
			source: 'default',
		});
		expect(agingState(undated, [], new Date('2027-08-01T12:00:00Z'))).toMatchObject({ state: 'past-expected' });
	});

	it('derives paid from active payment coverage', () => {
		const state = agingState(
			base,
			[
				{ invoice_id: 'invoice', amount: 40, received_on: '2026-01-10' },
				{ invoice_id: 'invoice', amount: 60, received_on: '2026-01-20' },
			],
			new Date('2026-02-20T12:00:00Z'),
		);

		expect(state.state).toBe('paid');
		expect(state.paidAmount).toBe(100);
	});
});

describe('esTaxLines / applyTaxLines (generic country-agnostic tax)', () => {
	it('turns the Spain IVA/IRPF percentages into signed generic lines', () => {
		expect(esTaxLines(21, 15)).toEqual([
			{ label: 'IVA', kind: 'add', rate_pct: 21 },
			{ label: 'IRPF', kind: 'withhold', rate_pct: 15 },
		]);
	});

	it('drops a null/absent percentage', () => {
		expect(esTaxLines(10, null)).toEqual([{ label: 'IVA', kind: 'add', rate_pct: 10 }]);
		expect(esTaxLines(null, null)).toEqual([]);
	});

	it('applies add (+) and withhold (−) over the subtotal', () => {
		// 2500 + 21% IVA (525) − 15% IRPF (375) = 2650 (matches the SQL rounding)
		expect(applyTaxLines(2500, esTaxLines(21, 15))).toBe(2650);
	});

	it('a bare subtotal (no lines) is its own total', () => {
		expect(applyTaxLines(2500, [])).toBe(2500);
	});

	it('rounds each line half-away-from-zero to match the SQL (no 1-cent drift)', () => {
		// The float path base*rate undershoots these half-cents (4.1*15 = 61.4999…)
		// and would give 4.35 / 69.01 / 137.49; create_invoice_from_bolo stores the
		// values below, so the preview must too.
		expect(applyTaxLines(4.1, esTaxLines(21, 15))).toBe(4.34);
		expect(applyTaxLines(65.1, esTaxLines(21, 15))).toBe(69);
		expect(applyTaxLines(129.7, esTaxLines(21, 15))).toBe(137.48);
	});

	it('an exempt line contributes zero (cross-border reverse charge / export)', () => {
		expect(
			applyTaxLines(2500, [
				{ label: 'Exempt', kind: 'exempt', rate_pct: 0, exempt_reason: 'intra-EU' },
			]),
		).toBe(2500);
	});
});

describe('money labels', () => {
	it('reads a status the way the English screen always did', () => {
		// An option says its rank as the function does (tarea 134): «1st hold», «1.ª opción».
		expect(boloStatusLabel('hold_1', 'en')).toBe('1st hold');
		expect(boloStatusLabel('hold_1', 'es')).toBe('1.ª opción');
		expect(boloStatusLabel('confirmed', 'en')).toBe('confirmed');
		expect(invoiceStatusLabel('draft', 'en')).toBe('draft');
	});
	it('shows an unknown value as itself instead of a dictionary key', () => {
		expect(boloStatusLabel('on_tour', 'es')).toBe('on tour');
		expect(invoiceStatusLabel('void', 'ca')).toBe('void');
		expect(paymentMethodLabel('cheque', 'fr')).toBe('cheque');
	});
});

describe('money formatting follows the language (one formatter for Cuentas and Desk)', () => {
	it('groups thousands in Spanish, also four-digit amounts', () => {
		expect(fmtMoney(1200, 'es')).toBe('1.200');
		expect(fmtMoneyCompact(3710, 'es')).toBe('3.710');
		expect(fmtMoneyCompact(14430, 'ca')).toBe('14.430');
		expect(fmtMoney(1200, 'en')).toBe('1,200');
	});

	it('Desk and Cuentas write the same amount the same way', () => {
		expect(fmtCurrency(8070, 'EUR', 'es').replace(/\s/g, ' ')).toBe('8.070 €');
		expect(fmtFee(3500, 'CHF', 'es').replace(/\s/g, ' ')).toBe('3.500 CHF');
		expect(fmtFee(4876, 'EUR', 'es').replace(/\s/g, ' ')).toBe('4.876 €');
	});
});

describe('taxLineLabel', () => {
	it('says the rate once, also when the label already carries it', () => {
		expect(taxLineLabel({ label: 'IVA', kind: 'add', rate_pct: 21 })).toBe('IVA 21%');
		expect(taxLineLabel({ label: 'IVA 21%', kind: 'add', rate_pct: 21 })).toBe('IVA 21%');
		expect(taxLineLabel({ label: 'Exento', kind: 'exempt', rate_pct: 0 })).toBe('Exento');
	});
});

describe('lastBoloFee', () => {
	const b = (id: string, project_id: string, fee_amount: number | null, status = 'confirmed', fee_currency: string | null = 'EUR') => ({
		id,
		project_id,
		fee_amount,
		fee_currency,
		status,
	});

	it('takes the newest bolo of the project with a fee', () => {
		const bolos = [b('0190-a', 'p1', 1200), b('0190-c', 'p1', 1500, 'done', 'CHF'), b('0190-b', 'p1', 900), b('0190-d', 'p2', 9999)];
		expect(lastBoloFee(bolos, 'p1')).toEqual({ amount: 1500, currency: 'CHF' });
	});

	it('skips bolos without a fee and cancelled ones', () => {
		const bolos = [b('0190-a', 'p1', 1200), b('0190-b', 'p1', null), b('0190-c', 'p1', 3000, 'cancelled')];
		expect(lastBoloFee(bolos, 'p1')).toEqual({ amount: 1200, currency: 'EUR' });
	});

	it('is null for a project with nothing to propose', () => {
		expect(lastBoloFee([b('0190-a', 'p1', null)], 'p1')).toBeNull();
		expect(lastBoloFee([], 'p1')).toBeNull();
	});
});

describe('a document keeps its cents (review B2)', () => {
  it('two decimals always on an invoice', async () => {
    const { fmtDocMoney, fmtDocAmount } = await import('./money');
    expect(fmtDocMoney(1200, 'es')).toBe('1.200,00');
    expect(fmtDocAmount(148.35, 'EUR', 'es')).toMatch(/^148,35\s€$/);
  });
});

describe('a column of money aligns (review m4)', () => {
  it('a cent anywhere gives the whole column two decimals', async () => {
    const { moneyColumn } = await import('./money');
    const col = moneyColumn([1200, 148.35], 'es');
    expect([col(1200), col(148.35)].map((s) => s.replace(/\s/g, ' '))).toEqual(['1.200,00 €', '148,35 €']);
    expect(moneyColumn([1200, 300], 'es')(1200).replace(/\s/g, ' ')).toBe('1.200 €');
  });
  it('one minus for money: the sign and a space (Neon B6)', async () => {
    const { formatMoney } = await import('./money');
    expect(formatMoney(-620.5, 'EUR', 'es').replace(/\s/g, ' ')).toBe('− 620,50 €');
  });
});
