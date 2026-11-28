import { describe, expect, it } from 'vitest';
import {
	attentionItems,
	boloCertainty,
	boloStatusTone,
	fmtAmount,
	invoiceTone,
	baseRatio,
	sharedTaxNote,
	taxNote,
	boloCredits,
	boloMoney,
	collectTarget,
	contractDue,
	contractState,
	boloSeason,
	expectedInflow,
	invoicesByBolo,
	isQuietPosition,
	matchesLedgerFilter,
	moneyPosition,
	paymentProposal,
	seasonsOf,
	type MoneyBolo,
	type MoneyContext,
	type MoneyInvoiceItem,
	type ObservedPayerTerms,
} from './money';

const TODAY = new Date('2026-10-15T10:00:00Z');

/** A one-function bolo unless told otherwise: its last function is its first. */
function bolo(over: Partial<MoneyBolo> & { id: string }): MoneyBolo {
	const first = over.first_performed_at === undefined ? '2026-09-20T18:00:00Z' : over.first_performed_at;
	return {
		project_id: 'p',
		line_id: null,
		conversation_id: null,
		venue_name: `Sala ${over.id}`,
		city: null,
		country: 'ES',
		fee_amount: 1000,
		fee_currency: 'EUR',
		status: 'done',
		collected: 0,
		function_count: 1,
		first_performed_at: first,
		last_performed_at: first,
		project: { id: 'p', slug: 'obra', name: 'Obra', accent: null, workspace_id: 'w' },
		...over,
	};
}

function invoice(over: Partial<MoneyInvoiceItem> & { id: string; bolo: string }): MoneyInvoiceItem {
	const { bolo: boloId, ...rest } = over;
	return {
		workspace_id: 'w',
		project_id: 'p',
		payer_organization_id: null,
		payer_fiscal_identity_id: 'fi',
		doc_type: 'factura',
		number: `F-${over.id}`,
		status: 'issued',
		issued_on: '2026-09-01',
		due_on: null,
		expected_on: null,
		payment_condition: null,
		subtotal: 1000,
		total: 1000,
		currency: 'EUR',
		country: 'ES',
		tax_lines: [],
		notes: null,
		paid_amount: 0,
		project: null,
		payer: null,
		lines: [{ bolo_id: boloId }],
		payments: [],
		...rest,
	};
}

function ctx(
	invoices: MoneyInvoiceItem[] = [],
	over: Partial<MoneyContext> = {},
	terms: Map<string, ObservedPayerTerms> = new Map(),
): MoneyContext {
	return {
		invoicesByBolo: invoicesByBolo(invoices),
		termsByPayer: terms,
		modeOf: () => 'legal',
		today: TODAY,
		...over,
	};
}

describe('season (September to August, by function date)', () => {
	it('a bolo counts in the season of its own space', () => {
		const starts = new Map([['w-jan', 1]]);
		const b = { first_performed_at: '2026-07-10', project: { workspace_id: 'w-jan' } };
		expect(boloSeason(b, TODAY)).toBe(2025);
		expect(boloSeason(b, TODAY, starts)).toBe(2026);
		expect(seasonsOf([b], TODAY, starts, 1)).toEqual([2026]);
	});

	it('puts a bolo without functions in the season of today', () => {
		expect(boloSeason({ first_performed_at: null }, TODAY)).toBe(2026);
		expect(boloSeason({ first_performed_at: '2026-07-10' }, TODAY)).toBe(2025);
	});

	it('lists seasons newest first, today always there', () => {
		expect(seasonsOf([{ first_performed_at: '2025-03-01' }], TODAY)).toEqual([2026, 2024]);
	});
});

describe('invoicesByBolo', () => {
	it('puts the live document first, a fresh draft after the issued one', () => {
		const map = invoicesByBolo([
			invoice({ id: 'd', bolo: 'b', status: 'draft', issued_on: '2026-10-10' }),
			invoice({ id: 'c', bolo: 'b', status: 'cancelled' }),
			invoice({ id: 'i', bolo: 'b', status: 'issued', issued_on: '2026-09-01' }),
		]);
		expect(map.get('b')!.map((i) => i.id)).toEqual(['i', 'd', 'c']);
	});
});

describe('boloCredits (A2: the advance at signing belongs to the invoice)', () => {
	const pay = (invoice_id: string, amount: number) => ({
		id: `p-${invoice_id}`,
		workspace_id: 'w',
		invoice_id,
		amount,
		received_on: '2026-09-10',
		method: 'transfer' as const,
		reference: null,
		notes: null,
		created_at: '2026-09-10T10:00:00Z',
	});

	it('credits what the bolo collected outside its documents to its live one, draft or issued', () => {
		const draft = invoice({ id: 'd', bolo: 'z', status: 'draft', total: 5512 });
		expect(boloCredits([bolo({ id: 'z', collected: 1560 })], invoicesByBolo([draft])).get('d')).toBe(1560);
		const issued = invoice({ id: 'i', bolo: 'z', total: 5512, payments: [pay('i', 1000)] });
		expect(boloCredits([bolo({ id: 'z', collected: 2560 })], invoicesByBolo([issued])).get('i')).toBe(1560);
	});

	it('credits nothing when every payment went to a document, or there is no live one', () => {
		const paid = invoice({ id: 'i', bolo: 'z', total: 1000, payments: [pay('i', 1000)] });
		expect(boloCredits([bolo({ id: 'z', collected: 1000 })], invoicesByBolo([paid])).size).toBe(0);
		const cancelled = invoice({ id: 'c', bolo: 'z', status: 'cancelled' });
		expect(boloCredits([bolo({ id: 'z', collected: 500 })], invoicesByBolo([cancelled])).size).toBe(0);
	});

	it('the ledger and the invoice agree: the issued Zaragoza with its advance is not overdue for the full total', () => {
		const inv = invoice({ id: 'i', bolo: 'z', total: 5512, expected_on: '2026-10-01' });
		const m = boloMoney(bolo({ id: 'z', collected: 1560, fee_amount: 5200 }), ctx([inv]));
		expect(m.owed).toBe(3952);
		expect(m.aging?.paidAmount).toBe(1560);
		const covered = boloMoney(bolo({ id: 'z', collected: 5512, fee_amount: 5200 }), ctx([inv]));
		expect(covered.aging?.state).toBe('paid');
		expect(covered.overdue).toBe(false);
	});
});

describe('collectTarget (one base for «cobrado X / Y»)', () => {
	it('measures against the live document, draft included, else the fee', () => {
		const b = bolo({ id: 'z', fee_amount: 5200, collected: 1560 });
		expect(collectTarget(boloMoney(b, ctx()))).toBe(5200);
		const draft = invoice({ id: 'd', bolo: 'z', status: 'draft', total: 5512 });
		expect(collectTarget(boloMoney(b, ctx([draft])))).toBe(5512);
		expect(collectTarget(boloMoney(bolo({ id: 'n', fee_amount: null }), ctx()))).toBe(null);
	});
});

describe('boloMoney', () => {
	it('owes only what was invoiced: a contracted bolo without document owes nothing', () => {
		const m = boloMoney(bolo({ id: 'b', first_performed_at: '2026-11-20' }), ctx());
		expect(m.owed).toBe(0);
		expect(m.toInvoice).toBe(false);
	});

	it('owes the issued total less what the bolo collected', () => {
		const m = boloMoney(
			bolo({ id: 'b', collected: 400 }),
			ctx([invoice({ id: 'i', bolo: 'b', total: 1060 })]),
		);
		expect(m.owed).toBe(660);
		expect(m.collect).toBe('partial');
	});

	it('a document of a deal not yet confirmed is not owed (ADR-123)', () => {
		const pro = invoice({ id: 'p', bolo: 'b', doc_type: 'proforma', expected_on: '2026-10-01' });
		for (const status of ['proposed', 'hold_1']) {
			const m = boloMoney(bolo({ id: 'b', status, first_performed_at: '2031-05-01' }), ctx([pro]));
			expect(m.owed).toBe(0);
			expect(m.overdue).toBe(false);
			expect(m.docOpen).toBe(1000);
		}
		const confirmed = boloMoney(bolo({ id: 'b', status: 'confirmed' }), ctx([pro]));
		expect(confirmed.owed).toBe(1000);
	});

	it('two live invoices on one bolo: the issued one does not swallow the paid one', () => {
		const pay = (invoice_id: string, amount: number) => ({
			id: `p-${invoice_id}`,
			workspace_id: 'w',
			invoice_id,
			amount,
			received_on: '2026-09-10',
			method: 'transfer' as const,
			reference: null,
			notes: null,
			created_at: '2026-09-10T10:00:00Z',
		});
		const docs = [
			invoice({ id: 'first', bolo: 'b', status: 'paid', total: 1060, payments: [pay('first', 1060)] }),
			invoice({ id: 'second', bolo: 'b', total: 1060, expected_on: '2026-10-01' }),
		];
		const m = boloMoney(bolo({ id: 'b', collected: 1060 }), ctx(docs));
		expect(m.doc?.id).toBe('second');
		expect(m.owed).toBe(1060);
		expect(m.overdue).toBe(true);
	});

	it('reads today on the local clock, not UTC (00:30 on 1 Oct is already 1 Oct)', () => {
		const inv = invoice({ id: 'i', bolo: 'b', expected_on: '2026-09-30' });
		const justAfterMidnight = new Date(2026, 9, 1, 0, 30);
		expect(boloMoney(bolo({ id: 'b' }), ctx([inv], { today: justAfterMidnight })).overdue).toBe(true);
	});

	it('is overdue against the EXPECTED date, not due_on', () => {
		// due_on passed, but the payer observably pays at 60 days: not late yet.
		const inv = invoice({
			id: 'i',
			bolo: 'b',
			issued_on: '2026-09-01',
			due_on: '2026-10-01',
			payer_organization_id: 'payer',
		});
		const calm = boloMoney(bolo({ id: 'b' }), ctx([inv], {}, new Map([['payer', { days: 60, samples: 3 }]])));
		expect(calm.overdue).toBe(false);
		const late = boloMoney(bolo({ id: 'b' }), ctx([inv]));
		expect(late.overdue).toBe(true);
		expect(late.daysLate).toBe(14);
	});

	it('asks to invoice a past function with no live document, only when invoicing is on', () => {
		const b = bolo({ id: 'b', first_performed_at: '2026-10-03T19:00:00Z' });
		expect(boloMoney(b, ctx()).toInvoice).toBe(true);
		expect(boloMoney(b, ctx([], { modeOf: () => 'off' })).toInvoice).toBe(false);
		// a draft nobody issued still has to be invoiced
		expect(boloMoney(b, ctx([invoice({ id: 'd', bolo: 'b', status: 'draft' })])).toInvoice).toBe(true);
		expect(boloMoney(b, ctx([invoice({ id: 'i', bolo: 'b' })])).toInvoice).toBe(false);
		// a cancelled document is no document
		expect(boloMoney(b, ctx([invoice({ id: 'c', bolo: 'b', status: 'cancelled' })])).toInvoice).toBe(true);
		expect(boloMoney({ ...b, fee_amount: null }, ctx()).toInvoice).toBe(false);
		expect(boloMoney({ ...b, status: 'hold_1' }, ctx()).toInvoice).toBe(false);
		// tonight's function is not past yet
		expect(boloMoney({ ...b, last_performed_at: '2026-10-15T20:00:00Z' }, ctx()).toInvoice).toBe(false);
	});

	// ADR-131: a bolo is performed when its LAST live function is past.
	it('waits for the last function of a bolo of several before asking to invoice', () => {
		const one = bolo({ id: 'one', first_performed_at: '2026-10-03', last_performed_at: '2026-10-03' });
		expect(boloMoney(one, ctx()).toInvoice).toBe(true);
		// three functions, the last still ahead: not yet
		const ahead = bolo({ id: 'ahead', function_count: 3, first_performed_at: '2026-10-01', last_performed_at: '2026-10-20' });
		expect(boloMoney(ahead, ctx()).toInvoice).toBe(false);
		// three functions, the last one cancelled: the RPC hands the last LIVE one, already past
		const cancelledLast = bolo({ id: 'cl', function_count: 2, first_performed_at: '2026-10-01', last_performed_at: '2026-10-08' });
		expect(boloMoney(cancelledLast, ctx()).toInvoice).toBe(true);
	});

	it('keeps the season on the first function, whatever the last', () => {
		const b = bolo({ id: 'b', first_performed_at: '2026-08-28', last_performed_at: '2026-09-04' });
		expect(boloSeason(b, TODAY)).toBe(2025);
	});
});

describe('por facturar waits for the function (tarea 131)', () => {
	// The test space of 2026-11-11: two confirmed bolos with a fee, no
	// function and no document read «Por facturar 0 €». That is the rule, not
	// a bug: what the figure waits for is now counted beside it.
	const confirmedUndated = [
		bolo({ id: 'a', status: 'confirmed', fee_amount: 2400, first_performed_at: null, function_count: 0 }),
		bolo({ id: 'b', status: 'confirmed', fee_amount: 1000, first_performed_at: null, function_count: 0 }),
	];

	it('a confirmed bolo with no function is not por facturar, it waits', () => {
		const m = boloMoney(confirmedUndated[0]!, ctx());
		expect(m.toInvoice).toBe(false);
		expect(m.toInvoiceLater).toBe(true);
		expect(matchesLedgerFilter(m, 'to_invoice')).toBe(false);
	});

	it('counts what waits, and how much of it has no date at all', () => {
		const future = bolo({ id: 'f', status: 'confirmed', fee_amount: 600, first_performed_at: '2027-01-10T20:00:00Z' });
		const done = bolo({ id: 'd', status: 'done', fee_amount: 300, first_performed_at: '2026-10-01T20:00:00Z' });
		const [eur] = moneyPosition([...confirmedUndated, future, done], ctx(), 2026);
		expect(eur).toMatchObject({
			toInvoice: 300,
			toInvoiceCount: 1,
			toInvoiceLater: 4000,
			toInvoiceLaterCount: 3,
			undatedCount: 2,
			sold: 4300,
			collected: 0,
		});
	});

	it('a function today is still ahead: por facturar starts the day after', () => {
		const tonight = bolo({ id: 't', status: 'confirmed', first_performed_at: '2026-10-15T20:00:00Z' });
		const m = boloMoney(tonight, ctx());
		expect(m.toInvoice).toBe(false);
		expect(m.toInvoiceLater).toBe(true);
	});

	it('neither waits nor counts: holds, no fee, invoicing off, an issued document', () => {
		const hold = bolo({ id: 'h', status: 'hold_1', first_performed_at: null });
		const noFee = bolo({ id: 'n', status: 'confirmed', fee_amount: null, first_performed_at: null });
		const off = bolo({ id: 'o', status: 'confirmed', first_performed_at: null });
		const issued = bolo({ id: 'i', status: 'confirmed', first_performed_at: '2027-01-10T20:00:00Z' });
		const c = ctx([invoice({ id: 'x', bolo: 'i' })], { modeOf: (b) => (b.id === 'o' ? 'off' : 'legal') });
		for (const b of [hold, noFee, off, issued]) expect(boloMoney(b, c).toInvoiceLater).toBe(false);
		const [eur] = moneyPosition([hold, noFee, off, issued], c, 2026);
		expect(eur).toMatchObject({ toInvoiceLater: 0, toInvoiceLaterCount: 0, undatedCount: 0 });
	});

	it('a draft does not stop it waiting (a draft is not an invoice, ADR-125 § 4)', () => {
		const future = bolo({ id: 'f', status: 'confirmed', first_performed_at: '2027-01-10T20:00:00Z' });
		expect(boloMoney(future, ctx([invoice({ id: 'dr', bolo: 'f', status: 'draft' })])).toInvoiceLater).toBe(true);
	});
});

describe('moneyPosition', () => {
	const bolos = [
		// last season, invoiced, unpaid, late: still owed this season
		bolo({ id: 'old', first_performed_at: '2026-07-10', fee_amount: 500 }),
		// this season, invoiced, expected in 10 days
		bolo({ id: 'soon', first_performed_at: '2026-09-25', fee_amount: 1200 }),
		// this season, done, no document → por facturar
		bolo({ id: 'todo', first_performed_at: '2026-10-03', fee_amount: 2200 }),
		// this season, collected in full
		bolo({ id: 'paid', first_performed_at: '2026-09-12', fee_amount: 2400, collected: 2400 }),
		// this season, future, confirmed
		bolo({ id: 'future', first_performed_at: '2027-02-14', status: 'confirmed', fee_amount: 3000 }),
		// a hold
		bolo({ id: 'hold', first_performed_at: '2027-03-07', status: 'hold_1', fee_amount: 3200 }),
		// another currency
		bolo({ id: 'chf', first_performed_at: '2026-11-01', status: 'confirmed', fee_amount: 900, fee_currency: 'CHF' }),
	];
	const invoices = [
		invoice({ id: 'i-old', bolo: 'old', subtotal: 500, total: 500, issued_on: '2026-07-15', expected_on: '2026-08-15' }),
		invoice({ id: 'i-soon', bolo: 'soon', subtotal: 1200, total: 1200, issued_on: '2026-09-26', expected_on: '2026-10-25' }),
		invoice({ id: 'i-paid', bolo: 'paid', subtotal: 2400, total: 2400, status: 'paid' }),
	];

	it('keeps currencies apart, the one that moves most first', () => {
		const pos = moneyPosition(bolos, ctx(invoices), 2026);
		expect(pos.map((p) => p.currency)).toEqual(['EUR', 'CHF']);
		expect(pos[1]).toMatchObject({ sold: 900, owed: 0, toInvoice: 0 });
		expect(isQuietPosition(pos[1]!)).toBe(true);
		expect(isQuietPosition(pos[0]!)).toBe(false);
	});

	it('does not clip debts and invoicing to the season; the season figure is clipped', () => {
		const eur = moneyPosition(bolos, ctx(invoices), 2026).find((p) => p.currency === 'EUR')!;
		expect(eur).toMatchObject({
			owed: 1700,
			owedCount: 2,
			overdue: 500,
			overdueCount: 1,
			inflow30: 1200,
			inflow30Count: 1,
			toInvoice: 2200,
			toInvoiceCount: 1,
			// season 26/27: soon + todo + paid + future (old is 25/26)
			sold: 1200 + 2200 + 2400 + 3000,
			collected: 2400,
			invoicedOpen: 1200,
			uninvoiced: 2200 + 3000,
			holds: 3200,
			holdsCount: 1,
			seasonCount: 5,
		});
	});

	it('keeps the season bar honest: collected + invoiced open + uninvoiced = sold', () => {
		for (const p of moneyPosition(bolos, ctx(invoices), 2026)) {
			expect(p.collected + p.invoicedOpen + p.uninvoiced).toBeCloseTo(p.sold);
		}
	});

	it('measures the season in base: the fee, and what came in without its taxes (K8, ADR-258)', () => {
		const season = [
			// Palma: fee 4.000, invoiced 4.840 with IVA, collected in full
			bolo({ id: 'palma', first_performed_at: '2026-09-12', fee_amount: 4000, collected: 4840 }),
			// Vitoria: fee 3.500, invoiced 3.710, 2.000 collected
			bolo({ id: 'vit', first_performed_at: '2026-09-20', fee_amount: 3500, collected: 2000 }),
			// Beckett: fee 2.000, no document yet
			bolo({ id: 'beckett', first_performed_at: '2026-10-24', status: 'confirmed', fee_amount: 2000 }),
		];
		const docs = [
			invoice({ id: 'ip', bolo: 'palma', status: 'paid', subtotal: 4000, total: 4840, payments: [{ id: 'p-ip', workspace_id: 'w', invoice_id: 'ip', amount: 4840, received_on: '2026-11-15', method: 'transfer', reference: null, notes: null, created_at: '2026-11-15T10:00:00Z' }] }),
			invoice({ id: 'iv', bolo: 'vit', subtotal: 3500, total: 3710, payments: [{ id: 'p-iv', workspace_id: 'w', invoice_id: 'iv', amount: 2000, received_on: '2026-11-15', method: 'transfer', reference: null, notes: null, created_at: '2026-11-15T10:00:00Z' }] }),
		];
		const [eur] = moneyPosition(season, ctx(docs), 2026);
		// Sold is the fees; Palma's 4.840 is 4.000 in base; Vitoria's 2.000 is 1.886,79.
		expect(eur!.sold).toBe(4000 + 3500 + 2000);
		expect(eur!.collected).toBeCloseTo(4000 + 1886.79, 2);
		expect(eur!.uninvoiced).toBeCloseTo(2000, 2);
		expect(eur!.owed).toBe(1710);
		expect(eur!.collected + eur!.invoicedOpen + eur!.uninvoiced).toBeCloseTo(eur!.sold);
	});

	it('issuing an invoice moves no season figure (K8)', () => {
		const zgz = bolo({ id: 'zgz', first_performed_at: '2026-10-10', fee_amount: 5200, collected: 1560 });
		const draft = invoice({ id: 'd', bolo: 'zgz', status: 'draft', number: null, subtotal: 5200, total: 5512 });
		const [before] = moneyPosition([zgz], ctx([draft]), 2026);
		const [after] = moneyPosition([zgz], ctx([{ ...draft, status: 'issued' }]), 2026);
		expect(after!.sold).toBe(before!.sold);
		expect(after!.collected).toBeCloseTo(before!.collected, 2);
		expect(after!.sold).toBe(5200);
	});

	it('a past season shows only its own bolos in the season figure', () => {
		const eur = moneyPosition(bolos, ctx(invoices), 2025).find((p) => p.currency === 'EUR')!;
		expect(eur.sold).toBe(500);
		expect(eur.owed).toBe(1700);
	});
});

describe('attentionItems', () => {
	it('orders by gravity, each problem once, overdue by days late', () => {
		const bolos = [
			bolo({ id: 'noFee', status: 'confirmed', fee_amount: null, first_performed_at: '2027-02-14' }),
			bolo({ id: 'todo', first_performed_at: '2026-10-03' }),
			bolo({ id: 'late23', first_performed_at: '2026-09-20' }),
			bolo({ id: 'late68', first_performed_at: '2026-07-24' }),
			bolo({ id: 'draft', status: 'confirmed', first_performed_at: '2026-10-25' }),
			bolo({ id: 'fine', collected: 1000 }),
		];
		const invoices = [
			invoice({ id: 'a', bolo: 'late23', expected_on: '2026-09-22' }),
			invoice({ id: 'b', bolo: 'late68', expected_on: '2026-08-08' }),
			invoice({
				id: 'c',
				bolo: 'draft',
				status: 'draft',
				payer_fiscal_identity_id: null,
				payer: { id: 'o', slug: 'o', name: 'Teatro', fiscal_identity_id: null },
			}),
			invoice({ id: 'd', bolo: 'fine', status: 'paid' }),
		];
		const items = attentionItems(bolos, ctx(invoices));
		expect(items.map((i) => [i.kind, i.bolo.id])).toEqual([
			['overdue', 'late68'],
			['overdue', 'late23'],
			['to_invoice', 'todo'],
			['fiscal', 'draft'],
			['no_fee', 'noFee'],
		]);
		expect(items[0]).toMatchObject({ daysLate: 68, amount: 1000 });
	});

	it('a done function with a draft nobody issued asks to issue it, and counts as por facturar', () => {
		const bolos = [bolo({ id: 'reus', first_performed_at: '2026-09-05' })];
		const invoices = [invoice({ id: 'd', bolo: 'reus', status: 'draft', total: 1060 })];
		const items = attentionItems(bolos, ctx(invoices));
		expect(items.map((i) => [i.kind, i.doc?.id, i.amount])).toEqual([['draft', 'd', 1060]]);
		const [eur] = moneyPosition(bolos, ctx(invoices), 2026);
		expect(eur).toMatchObject({ toInvoice: 1000, toInvoiceCount: 1, owed: 0 });
		// the fiscal block wins: issuing is impossible until the payer has data
		const blocked = invoice({
			id: 'd',
			bolo: 'reus',
			status: 'draft',
			payer_fiscal_identity_id: null,
			payer: { id: 'o', slug: 'o', name: 'Girona', fiscal_identity_id: null },
		});
		expect(attentionItems(bolos, ctx([blocked])).map((i) => i.kind)).toEqual(['fiscal']);
	});

	it('a function done without a fee asks for one, before the confirmed ones', () => {
		const bolos = [
			bolo({ id: 'future', status: 'confirmed', fee_amount: null, first_performed_at: '2026-11-01' }),
			bolo({ id: 'granollers', status: 'done', fee_amount: null, first_performed_at: '2026-09-20' }),
		];
		expect(attentionItems(bolos, ctx()).map((i) => [i.kind, i.bolo.id])).toEqual([
			['no_fee', 'granollers'],
			['no_fee', 'future'],
		]);
	});

	it('a confirmed deal within two weeks and no signed contract asks for it (ADR-163)', () => {
		const bolos = [
			bolo({ id: 'soon', status: 'confirmed', first_performed_at: '2026-10-25' }),
			bolo({ id: 'sent', status: 'confirmed', first_performed_at: '2026-10-29', contract_sent_at: '2026-10-01T10:00:00Z' }),
			bolo({ id: 'signed', status: 'confirmed', first_performed_at: '2026-10-20', contract_sent_at: '2026-10-01T10:00:00Z', contract_signed_at: '2026-10-05T10:00:00Z' }),
			bolo({ id: 'far', status: 'confirmed', first_performed_at: '2026-10-30' }),
			bolo({ id: 'hold', status: 'hold', first_performed_at: '2026-10-20' }),
			bolo({ id: 'nofee', status: 'confirmed', fee_amount: null, first_performed_at: '2026-10-20' }),
		];
		expect(attentionItems(bolos, ctx()).map((i) => [i.kind, i.bolo.id])).toEqual([
			// The soonest first; a deal with no fee still asks for its contract first.
			['contract', 'nofee'],
			['contract', 'soon'],
			['contract', 'sent'],
		]);
	});

	it('contractDue: the window is today to fourteen days ahead, a tour under way included', () => {
		const c = { status: 'confirmed', contract_signed_at: null };
		expect(contractDue({ ...c, first_performed_at: '2026-10-15', last_performed_at: '2026-10-15' }, TODAY)).toBe(true);
		expect(contractDue({ ...c, first_performed_at: '2026-10-29', last_performed_at: '2026-10-29' }, TODAY)).toBe(true);
		expect(contractDue({ ...c, first_performed_at: '2026-10-30', last_performed_at: '2026-10-30' }, TODAY)).toBe(false);
		expect(contractDue({ ...c, first_performed_at: '2026-10-10', last_performed_at: '2026-10-20' }, TODAY)).toBe(true);
		expect(contractDue({ ...c, first_performed_at: '2026-10-10', last_performed_at: '2026-10-14' }, TODAY)).toBe(false);
		expect(contractDue({ ...c, first_performed_at: null, last_performed_at: null }, TODAY)).toBe(false);
		expect(contractDue({ ...c, status: 'done', first_performed_at: '2026-10-20', last_performed_at: '2026-10-20' }, TODAY)).toBe(false);
	});

	it('contractState reads the two dates', () => {
		expect(contractState({})).toBe('unsent');
		expect(contractState({ contract_sent_at: 'x', contract_signed_at: null })).toBe('sent');
		expect(contractState({ contract_sent_at: 'x', contract_signed_at: 'y' })).toBe('signed');
	});

	it('a proforma draft is never blocked by fiscal data', () => {
		const items = attentionItems(
			[bolo({ id: 'b', status: 'confirmed', first_performed_at: '2026-11-01' })],
			ctx([invoice({ id: 'p', bolo: 'b', status: 'draft', doc_type: 'proforma', payer_fiscal_identity_id: null })]),
		);
		expect(items).toEqual([]);
	});
});

describe('expectedInflow', () => {
	it('places expected collections and uninvoiced future functions by month', () => {
		const bolos = [
			bolo({ id: 'a', first_performed_at: '2026-09-20' }),
			bolo({ id: 'b', first_performed_at: '2026-11-08', status: 'confirmed', fee_amount: 2100 }),
			bolo({ id: 'late', first_performed_at: '2026-09-01' }),
			bolo({ id: 'nodate', first_performed_at: '2026-09-02' }),
			bolo({ id: 'past', first_performed_at: '2026-10-03', fee_amount: 2200 }),
			bolo({ id: 'far', first_performed_at: '2027-05-01', status: 'confirmed' }),
		];
		const invoices = [
			invoice({ id: 'ia', bolo: 'a', total: 1590, expected_on: '2026-11-15' }),
			invoice({ id: 'il', bolo: 'late', expected_on: '2026-10-01' }),
			invoice({ id: 'in', bolo: 'nodate' }),
		];
		const [eur] = expectedInflow(bolos, ctx(invoices));
		expect(eur!.months).toEqual([
			// «nodate» has no date at all: expected 60 days after issue, 31 oct
			{ month: '2026-10', expected: 1000, contracted: 0 },
			{ month: '2026-11', expected: 1590, contracted: 2100 },
			{ month: '2026-12', expected: 0, contracted: 0 },
			{ month: '2027-01', expected: 0, contracted: 0 },
		]);
		expect(eur!.undated).toBe(1);
	});

	it('a future function with only a draft still comes in as contracted', () => {
		const [eur] = expectedInflow(
			[bolo({ id: 'b', status: 'confirmed', first_performed_at: '2026-11-20', fee_amount: 1200 })],
			ctx([invoice({ id: 'd', bolo: 'b', status: 'draft', total: 1272 })]),
		);
		// The draft says how much will come in: its total, taxes included.
		expect(eur!.months[1]).toEqual({ month: '2026-11', expected: 0, contracted: 1272 });
	});

	it('a draft comes in at its total less the advance, on its expected day (B1, Zaragoza)', () => {
		const [eur] = expectedInflow(
			[bolo({ id: 'z', status: 'confirmed', first_performed_at: '2026-11-20', fee_amount: 5200, collected: 1560 })],
			ctx([invoice({ id: 'd', bolo: 'z', status: 'draft', total: 5512, expected_on: '2026-12-30' })]),
		);
		expect(eur!.months[1]).toEqual({ month: '2026-11', expected: 0, contracted: 0 });
		expect(eur!.months[2]).toEqual({ month: '2026-12', expected: 0, contracted: 3952 });
	});

	it('leaves out a currency with nothing coming in, and puts the biggest first', () => {
		const out = expectedInflow(
			[
				bolo({ id: 'eur', status: 'confirmed', first_performed_at: '2026-11-08', fee_amount: 2100 }),
				bolo({ id: 'chf', status: 'confirmed', first_performed_at: '2027-02-10', fee_currency: 'CHF', fee_amount: 4000 }),
			],
			ctx(),
		);
		expect(out.map((f) => f.currency)).toEqual(['EUR']);
	});

	// ADR-131: a bolo begun but not finished comes in after its last function.
	it('a bolo whose first function is past and last ahead comes in at the last', () => {
		const [eur] = expectedInflow(
			[bolo({ id: 'b', status: 'confirmed', function_count: 3, first_performed_at: '2026-10-10', last_performed_at: '2026-11-04', fee_amount: 1500 })],
			ctx(),
		);
		expect(eur!.months[1]).toEqual({ month: '2026-11', expected: 0, contracted: 1500 });
	});

	it('crosses the year end', () => {
		const [f] = expectedInflow(
			[bolo({ id: 'x', status: 'confirmed', first_performed_at: '2027-01-10' })],
			ctx([], { today: new Date('2026-12-20T09:00:00Z') }),
		);
		expect(f!.months.map((m) => m.month)).toEqual(['2026-12', '2027-01', '2027-02', '2027-03']);
		expect(f!.months[1]!.contracted).toBe(1000);
	});
});

describe('matchesLedgerFilter', () => {
	it('the filters are the figures', () => {
		const c = ctx([invoice({ id: 'i', bolo: 'b', expected_on: '2026-10-01' })]);
		const m = boloMoney(bolo({ id: 'b' }), c);
		expect(matchesLedgerFilter(m, 'all')).toBe(true);
		expect(matchesLedgerFilter(m, 'owed')).toBe(true);
		expect(matchesLedgerFilter(m, 'overdue')).toBe(true);
		expect(matchesLedgerFilter(m, 'to_invoice')).toBe(false);
		expect(matchesLedgerFilter(boloMoney(bolo({ id: 'h', status: 'hold' }), c), 'in_progress')).toBe(true);
	});
});

describe('paymentProposal (ADR-123)', () => {
	it('goes against the issued invoice for what it still lacks WITH taxes, from its payer', () => {
		const b = bolo({ id: 'b', fee_amount: 3500, collected: 2000, venue_name: 'Teatro Principal' });
		const inv = invoice({
			id: 'i',
			bolo: 'b',
			subtotal: 3500,
			total: 3710,
			payer: { id: 'o', slug: 'o', name: 'Ayuntamiento de Vitoria-Gasteiz', fiscal_identity_id: 'f' },
		});
		const p = paymentProposal(b, boloMoney(b, ctx([inv])));
		expect(p).toEqual({ invoiceId: 'i', amount: 1710, counterparty: 'Ayuntamiento de Vitoria-Gasteiz' });
	});

	it('without an issued document anchors to the bolo, against the fee', () => {
		const b = bolo({ id: 'b', fee_amount: 1000, collected: 300 });
		expect(paymentProposal(b, boloMoney(b, ctx()))).toEqual({ invoiceId: null, amount: 700, counterparty: 'Sala b' });
		// a draft is not a document you can be paid against
		const draft = invoice({ id: 'd', bolo: 'b', status: 'draft', total: 1060 });
		expect(paymentProposal(b, boloMoney(b, ctx([draft]))).invoiceId).toBeNull();
	});

	it('accepting the proposal leaves nothing owed (no false overdue residue)', () => {
		const inv = invoice({ id: 'i', bolo: 'b', total: 1060, expected_on: '2026-10-01' });
		const before = bolo({ id: 'b', fee_amount: 1000 });
		const p = paymentProposal(before, boloMoney(before, ctx([inv])));
		const after = boloMoney({ ...before, collected: p.amount }, ctx([inv]));
		expect(after.owed).toBe(0);
		expect(after.overdue).toBe(false);
	});
});

describe('K8: the business in base, the bank with its taxes', () => {
	const lines = [
		{ id: 'a', label: 'IVA', kind: 'add' as const, rate_pct: 21, base_amount: 2400, amount: 504, ordinal: 1 },
		{ id: 'b', label: 'IRPF', kind: 'withhold' as const, rate_pct: 15, base_amount: 2400, amount: -360, ordinal: 2 },
	];
	it('says the taxes of a document in one note', () => {
		expect(taxNote(lines, 'es')).toBe('+21 % IVA −15 % IRPF');
		expect(taxNote([lines[1]!, lines[0]!], 'es')).toBe('+21 % IVA −15 % IRPF');
		expect(taxNote([{ label: 'IVA 21%', kind: 'add', rate_pct: 21 }], 'en')).toBe('+21% IVA');
		expect(taxNote([], 'es')).toBe('');
	});
	it('one note for many documents only when they all agree', () => {
		expect(sharedTaxNote([{ tax_lines: lines }, { tax_lines: lines }], 'es')).toBe('+21 % IVA −15 % IRPF');
		expect(sharedTaxNote([{ tax_lines: lines }, { tax_lines: [] }], 'es')).toBeNull();
		// They agree on no taxes: nothing to say, not «con impuestos» (review 5).
		expect(sharedTaxNote([{ tax_lines: [] }, { tax_lines: [] }], 'es')).toBe('');
	});
	it('a payment with taxes is collected in base at its document ratio', () => {
		const olot = bolo({ id: 'olot', fee_amount: 2400, collected: 2544 });
		const doc = invoice({ id: 'o', bolo: 'olot', status: 'paid', subtotal: 2400, total: 2544, payments: [{ id: 'p-o', workspace_id: 'w', invoice_id: 'o', amount: 2544, received_on: '2026-11-15', method: 'transfer', reference: null, notes: null, created_at: '2026-11-15T10:00:00Z' }] });
		const m = boloMoney(olot, ctx([doc]));
		expect(m.collectedBase).toBe(2400);
		expect(m.pendingBase).toBe(0);
	});
	it('a rectified invoice leaves what stands to collect, not the fee (ADR-271)', () => {
		const vic = bolo({ id: 'vic', status: 'confirmed', fee_amount: 4600, collected: 0 });
		const doc = { ...invoice({ id: 'v', bolo: 'vic', subtotal: 4000, total: 4240 }), printed_subtotal: 4600, printed_total: 4876 };
		const m = boloMoney(vic, ctx([doc]));
		expect(m.pendingBase).toBe(4000);
		expect(m.docOpen).toBe(4240);
	});
	it('an advance with no document is base already', () => {
		const zgz = bolo({ id: 'zgz', status: 'confirmed', fee_amount: 5200, collected: 1560 });
		const m = boloMoney(zgz, ctx());
		expect(m.collectedBase).toBe(1560);
		expect(m.pendingBase).toBe(3640);
		expect(baseRatio(null)).toBe(1);
	});
});

describe('one amber per money screen, red only for a clash (review B4)', () => {
	it('an issued invoice and an invoiced bolo read in ink; cancelled is faint, never red', () => {
		expect(invoiceTone('issued')).toBe('neutral');
		expect(invoiceTone('cancelled')).toBe('faint');
		expect(boloStatusTone('invoiced')).toBe('neutral');
		expect(boloStatusTone('cancelled')).toBe('faint');
		expect(boloStatusTone('confirmed')).toBe('neutral');
		for (const s of ['draft', 'issued', 'paid', 'cancelled']) expect(['warning', 'danger']).not.toContain(invoiceTone(s));
	});
});

describe('cents when there are any (review B7, M1)', () => {
	it('«148,35 €» to give back, «300 €» when whole', () => {
		expect(fmtAmount(148.35, 'EUR', 'es')).toBe('148,35 €');
		expect(fmtAmount(300, 'EUR', 'es')).toBe('300 €');
		expect(fmtAmount(4532.05, 'EUR', 'es')).toBe('4.532,05 €');
		expect(fmtAmount(5379.999999, 'EUR', 'es')).toBe('5.380 €');
	});
});

describe('the book\'s status is the deal\'s certainty (review M2)', () => {
	it('«facturado» and «cobrado» read as done; the rest as they are', () => {
		expect(boloCertainty('invoiced')).toBe('done');
		expect(boloCertainty('paid')).toBe('done');
		expect(boloCertainty('confirmed')).toBe('confirmed');
		expect(boloCertainty('hold_1')).toBe('hold_1');
	});
});
