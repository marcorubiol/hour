import { describe, expect, it } from 'vitest';
import { boloMoney, invoicesByBolo, matchesLedgerFilter, type MoneyBolo, type MoneyContext, type MoneyInvoiceItem } from './money';
import { actFits, expensesInScope, frontEmpty, moneyResult, owedRows, remindKey, settleAll, teamDebts, toInvoiceRows, type OtherIncome } from './books-front';
import type { ExpenseItem } from './expense';

// Saturday 28 November 2026, the day of the first Zaragoza function.
const TODAY = new Date('2026-11-28T10:00:00Z');

function bolo(over: Partial<MoneyBolo> & { id: string }): MoneyBolo {
	const first = over.first_performed_at === undefined ? '2026-10-24T19:00:00Z' : over.first_performed_at;
	return {
		project_id: 'vr',
		line_id: 'gira',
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
		project: { id: 'vr', slug: 'vol-ras', name: 'Vol Ras', accent: null, workspace_id: 'w' },
		...over,
	};
}

function invoice(over: Partial<MoneyInvoiceItem> & { id: string; bolo: string }): MoneyInvoiceItem {
	const { bolo: boloId, ...rest } = over;
	return {
		workspace_id: 'w', project_id: 'vr', payer_organization_id: null, payer_fiscal_identity_id: 'fi',
		doc_type: 'factura', number: `F-${over.id}`, status: 'issued', issued_on: '2026-10-25', due_on: null,
		expected_on: null, payment_condition: null, subtotal: 1000, total: 1000, currency: 'EUR', country: 'ES',
		tax_lines: [], notes: null, paid_amount: 0, project: null, payer: null, lines: [{ bolo_id: boloId }], payments: [],
		...rest,
	};
}

function expense(over: Partial<ExpenseItem> & { id: string }): ExpenseItem {
	return {
		workspace_id: 'w', bolo_id: null, line_id: null, category: 'other', description: over.id, amount: 100,
		currency: 'EUR', incurred_on: '2026-11-20', reimbursed: false, notes: null, counterparty: null,
		created_at: '2026-11-20T10:00:00Z', paid_by_person_id: null, reimbursed_on: null, ...over,
	};
}

const olot = bolo({ id: 'olot', fee_amount: 2400 });
const vic = bolo({ id: 'vic', fee_amount: 4600, first_performed_at: '2026-11-21T19:00:00Z' });
const zgz = bolo({
	id: 'zgz', status: 'confirmed', fee_amount: 5200, collected: 1560,
	first_performed_at: '2026-11-28T19:00:00Z', last_performed_at: '2026-11-29T19:00:00Z',
});
const vlc = bolo({ id: 'vlc', status: 'confirmed', fee_amount: 4800, first_performed_at: '2026-12-05T19:00:00Z', last_performed_at: '2026-12-06T19:00:00Z' });
const girona = bolo({ id: 'gir', status: 'confirmed', fee_amount: 3000, first_performed_at: '2026-12-13T19:00:00Z' });
const salt = bolo({ id: 'salt', fee_amount: 2800, first_performed_at: '2026-11-15T19:00:00Z', collected: 2968 });
const invoices = [
	invoice({ id: 'o', bolo: 'olot', subtotal: 2400, total: 2544, issued_on: '2026-10-25', expected_on: '2026-11-24' }),
	invoice({ id: 'v', bolo: 'vic', subtotal: 4600, total: 4876, issued_on: '2026-11-22', expected_on: '2026-12-23' }),
	invoice({ id: 'z', bolo: 'zgz', status: 'draft', number: null, subtotal: 5200, total: 5512 }),
	invoice({ id: 's', bolo: 'salt', status: 'paid', subtotal: 2800, total: 2968, payments: [{ id: 'p-s', workspace_id: 'w', invoice_id: 's', amount: 2968, received_on: '2026-11-15', method: 'transfer', reference: null, notes: null, created_at: '2026-11-15T10:00:00Z' }] }),
];
const ctx: MoneyContext = { invoicesByBolo: invoicesByBolo(invoices), termsByPayer: new Map(), modeOf: () => 'legal', today: TODAY };
const moneyOf = (b: MoneyBolo) => boloMoney(b, ctx);
const all = [olot, vic, zgz, vlc, girona, salt];

describe('Me deben', () => {
	it('lists what is owed with taxes, the late first', () => {
		const rows = owedRows(all, moneyOf);
		expect(rows.map((r) => r.bolo.id)).toEqual(['olot', 'vic']);
		expect(rows[0]!.amount).toBe(2544);
		expect(rows[0]!.money.overdue).toBe(true);
	});
});

describe('Tengo que facturar', () => {
	it('counts the ready draft of Zaragoza on the day of its function, in base', () => {
		const rows = toInvoiceRows(all, moneyOf);
		expect(rows.map((r) => [r.bolo.id, r.why, r.amount])).toEqual([['zgz', 'draft', 5200]]);
	});
	it('a function done with nothing comes first; one this week is «soon»; a later one waits', () => {
		const done = bolo({ id: 'done', status: 'done', fee_amount: 900, first_performed_at: '2026-11-10T19:00:00Z' });
		const c30: MoneyContext = { ...ctx, today: new Date('2026-11-30T10:00:00Z') };
		const rows = toInvoiceRows([...all, done], (b) => boloMoney(b, c30));
		expect(rows.map((r) => [r.bolo.id, r.why])).toEqual([['done', 'done'], ['zgz', 'draft'], ['vlc', 'soon']]);
	});
	it('an issued invoice leaves it', () => {
		const issued = invoices.map((i) => (i.id === 'z' ? { ...i, status: 'issued' } : i));
		const c2 = { ...ctx, invoicesByBolo: invoicesByBolo(issued) };
		expect(toInvoiceRows(all, (b) => boloMoney(b, c2))).toEqual([]);
	});
});

describe('Debo', () => {
	it('groups the unreturned advances per person, most owed first, with room for fees', () => {
		const debts = teamDebts([
			expense({ id: 'a', paid_by_person_id: 'laia', paid_by_name: 'Laia', amount: 300 }),
			expense({ id: 'b', paid_by_person_id: 'bernat', paid_by_name: 'Bernat', amount: 148.35 }),
			expense({ id: 'c', paid_by_person_id: 'bernat', paid_by_name: 'Bernat', amount: 10, reimbursed: true }),
			expense({ id: 'd', amount: 50 }),
		]);
		expect(debts.map((d) => [d.name, d.totals])).toEqual([['Laia', [['EUR', 300]]], ['Bernat', [['EUR', 148.35]]]]);
		expect(debts[0]!.fees).toEqual([]);
		const withFee = teamDebts([], [{ personId: 'ona', performanceId: 'p', day: '2026-11-28', amount: 180, currency: 'EUR' }]);
		expect(withFee[0]!.totals).toEqual([['EUR', 180]]);
	});
});

describe('Ha quedado', () => {
	const grant: OtherIncome = {
		id: 'icec', workspace_id: 'w', project_id: 'fp', line_id: null, amount: 6000, received_on: '2026-11-08',
		category: 'grant', counterparty: 'ICEC', notes: null,
	};
	const result = moneyResult({
		bolos: all,
		moneyOf,
		expenses: [
			expense({ id: 'gas', bolo_id: 'zgz', amount: 120 }),
			expense({ id: 'van', line_id: 'gira', amount: 400 }),
			expense({ id: 'creacio', line_id: 'creacio', amount: 250 }),
			expense({ id: 'old', line_id: 'gira', amount: 999, incurred_on: '2026-03-01' }),
		],
		incomes: [grant],
		lines: new Map([
			['gira', { name: "Gira d'hivern", projectId: 'vr' }],
			['creacio', { name: 'Creació', projectId: 'fp' }],
		]),
		projects: new Map([['vr', { name: 'Vol Ras' }], ['fp', { name: 'Fil de Pluja' }]]),
		season: 2026,
		today: TODAY,
	});
	it('is collected + pending − spent, in base, with other income inside collected', () => {
		const [eur] = result.total;
		// Salt 2.800 collected in base; Zaragoza's 1.560 advance; the 6.000 grant.
		expect(eur!.collected).toBe(2800 + 1560 + 6000);
		expect(eur!.other).toBe(6000);
		// Olot 2.400 + Vic 4.600 + Zaragoza 3.640 + València 4.800 + Girona 3.000.
		expect(eur!.pending).toBe(2400 + 4600 + 3640 + 4800 + 3000);
		expect(eur!.spent).toBe(120 + 400 + 250);
		expect(eur!.left).toBe(eur!.collected + eur!.pending - eur!.spent);
	});
	it('a tour counts the expenses of its bolos and its own; a show adds its lines', () => {
		const gira = result.lines.find((l) => l.id === 'gira')!;
		expect(gira.figures[0]!.spent).toBe(520);
		const fp = result.projects.find((p) => p.id === 'fp')!;
		expect(fp.name).toBe('Fil de Pluja');
		expect(fp.figures[0]).toMatchObject({ collected: 6000, other: 6000, spent: 250, left: 5750 });
	});
});

describe('Ha quedado, a tour on its own page', () => {
	it('with no season counts everything of the line', () => {
		const r = moneyResult({
			bolos: [salt],
			moneyOf,
			expenses: [expense({ id: 'old', line_id: 'gira', amount: 999, incurred_on: '2026-03-01' })],
			incomes: [],
			lines: new Map([['gira', { name: "Gira d'hivern", projectId: 'vr' }]]),
			projects: new Map(),
			season: null,
			today: TODAY,
		});
		expect(r.total[0]).toMatchObject({ collected: 2800, spent: 999, left: 1801 });
	});
});

describe('Zaragoza: advance at signing, invoice of the total, the rest paid (review 1)', () => {
	const pay = (id: string, amount: number) => ({
		id: `p-${id}`, workspace_id: 'w', invoice_id: 'zi', amount, received_on: '2026-12-20', method: 'transfer' as const,
		reference: null, notes: null, created_at: '2026-12-20T10:00:00Z',
	});
	const base = { id: 'zgz', status: 'done', fee_amount: 5200, first_performed_at: '2026-11-28T19:00:00Z', last_performed_at: '2026-11-29T19:00:00Z' };
	const doc = invoice({ id: 'zi', bolo: 'zgz', status: 'issued', subtotal: 5200, total: 5512, issued_on: '2026-11-30' });
	const step = (collected: number, docs: MoneyInvoiceItem[]) => {
		const b = bolo({ ...base, collected });
		const c: MoneyContext = { invoicesByBolo: invoicesByBolo(docs), termsByPayer: new Map(), modeOf: () => 'legal', today: new Date('2026-12-21T10:00:00Z') };
		const m = boloMoney(b, c);
		const r = moneyResult({ bolos: [b], moneyOf: (x) => boloMoney(x, c), expenses: [], incomes: [], lines: new Map(), projects: new Map(), season: null, today: TODAY });
		return { m, left: r.total[0]!.left };
	};
	it('collected + pending stays the fee from the advance to the last payment', () => {
		const advance = step(1560, [doc]);
		expect(advance.m.owed).toBe(3952);
		expect(advance.m.collectedBase).toBe(1560);
		expect(advance.m.collectedBase + advance.m.pendingBase).toBe(5200);
		const paid = step(1560 + 3952, [{ ...doc, status: 'paid', payments: [pay('rest', 3952)] }]);
		expect(paid.m.owed).toBe(0);
		expect(paid.m.collectedBase).toBe(5200);
		expect(paid.m.pendingBase).toBe(0);
		expect(paid.left).toBe(advance.left);
	});
	it('a two-bolo invoice is not counted whole in each bolo (review 8)', () => {
		const two = invoice({ id: 'two', bolo: 'a', status: 'paid', subtotal: 2000, total: 2120, lines: [{ bolo_id: 'a' }, { bolo_id: 'b' }], payments: [{ ...pay('two', 2120), invoice_id: 'two' }] });
		const c: MoneyContext = { invoicesByBolo: invoicesByBolo([two]), termsByPayer: new Map(), modeOf: () => 'legal', today: TODAY };
		const a = boloMoney(bolo({ id: 'a', fee_amount: 1000 }), c);
		const b2 = boloMoney(bolo({ id: 'b', fee_amount: 1000 }), c);
		expect(a.collectedBase + b2.collectedBase).toBeLessThanOrEqual(2000);
	});
});

describe('a pinned tour (review 2)', () => {
	const lines = new Map([
		['gira', { name: "Gira d'hivern", projectId: 'vr' }],
		['creacio', { name: 'Creació', projectId: 'vr' }],
	]);
	const feed = [
		expense({ id: 'gas', bolo_id: 'zgz', amount: 120 }),
		expense({ id: 'van', line_id: 'gira', amount: 400 }),
		expense({ id: 'other', line_id: 'creacio', amount: 250 }),
		expense({ id: 'elsewhere', bolo_id: 'not-on-screen', amount: 77 }),
	];
	const pinnedTour = { isEmpty: false, workspaceIds: [], lineIds: ['gira'], projects: [] };
	it('sees its own expenses and its bolos\', not the other tours of its show', () => {
		const seen = expensesInScope(feed, pinnedTour, new Set(['zgz']), lines);
		expect(seen.map((e) => e.id)).toEqual(['gas', 'van']);
		const r = moneyResult({ bolos: [zgz], moneyOf, expenses: seen, incomes: [], lines, projects: new Map(), season: 2026, today: TODAY });
		expect(r.total[0]!.spent).toBe(520);
		expect(r.lines.map((l) => l.id)).toEqual(['gira']);
	});
	it('a pinned show, a pinned space or nothing pinned sees all of it', () => {
		expect(expensesInScope(feed, { ...pinnedTour, lineIds: [], projects: [{ id: 'vr' }] }, new Set(['zgz']), lines).map((e) => e.id)).toEqual(['gas', 'van', 'other']);
		expect(expensesInScope(feed, { ...pinnedTour, lineIds: [], workspaceIds: ['w'] }, new Set(), lines)).toHaveLength(4);
		expect(expensesInScope(feed, { isEmpty: true, workspaceIds: [], lineIds: [], projects: [] }, new Set(), lines)).toHaveLength(4);
	});
});

describe('«Pagado» that half fails (review 3)', () => {
	it('says which writes went through and never throws', async () => {
		const run = (id: string) => (id === 'b' ? Promise.reject(new Error('forbidden')) : Promise.resolve(id));
		await expect(settleAll(['a', 'b', 'c'], run)).resolves.toEqual({ saved: ['a', 'c'], failed: ['b'] });
	});
});

describe('a show with no bolos yet (review 4)', () => {
	it('is not an empty portada when it has expenses or other income', () => {
		expect(frontEmpty({ bolos: [], expenses: [], incomes: [] })).toBe(true);
		expect(frontEmpty({ bolos: [], expenses: [expense({ id: 'creacio', line_id: 'creacio' })], incomes: [] })).toBe(false);
		expect(frontEmpty({ bolos: [], expenses: [], incomes: [{ id: 'icec' }] })).toBe(false);
	});
});

describe('a cancelled bolo (review 6)', () => {
	it('keeps what came in against its expenses, with nothing left to collect', () => {
		const off = bolo({ id: 'off', status: 'cancelled', fee_amount: 3000, collected: 900 });
		const r = moneyResult({
			bolos: [off], moneyOf, expenses: [expense({ id: 'hotel', bolo_id: 'off', amount: 200 })], incomes: [],
			lines: new Map(), projects: new Map(), season: null, today: TODAY,
		});
		expect(r.total[0]).toMatchObject({ collected: 900, pending: 0, spent: 200, left: 700 });
	});
});

describe('a verb by the address (review 7)', () => {
	it('opens «make invoice» only without a document, «remind» only while owed', () => {
		const zi = moneyOf(zgz);
		expect(zi.doc).not.toBeNull();
		expect(actFits('invoice', zi)).toBe(false);
		expect(actFits('invoice', moneyOf(vlc))).toBe(true);
		expect(actFits('remind', moneyOf(olot))).toBe(true);
		expect(actFits('remind', moneyOf(salt))).toBe(false);
		expect(actFits('pay', moneyOf(salt))).toBe(true);
	});
});

describe('one rule for «Tengo que facturar» and the book\'s filter (review B2)', () => {
	it('the card and the «to invoice» filter count the same bolos', () => {
		for (const day of ['2026-11-28T10:00:00Z', '2026-11-30T10:00:00Z', '2026-12-08T10:00:00Z']) {
			const c: MoneyContext = { ...ctx, today: new Date(day) };
			const of = (b: MoneyBolo) => boloMoney(b, c);
			const card = toInvoiceRows(all, of).map((r) => r.bolo.id).sort();
			const filter = all.filter((b) => matchesLedgerFilter(of(b), 'to_invoice')).map((b) => b.id).sort();
			expect(filter).toEqual(card);
		}
		// Zaragoza's ready draft is in both on the day of its function.
		expect(all.filter((b) => matchesLedgerFilter(moneyOf(b), 'to_invoice')).map((b) => b.id)).toEqual(['zgz']);
	});
});

describe('«Recordar» says it right (review B3)', () => {
	it('late or in time, whole invoice or its rest after an advance', () => {
		// Vic: issued, expected 23 dic, not late on 28 nov: «vence», not «la esperábamos».
		expect(remindKey(moneyOf(vic))).toBe('books.remind_due');
		// Olot: late (expected 24 nov).
		expect(remindKey(moneyOf(olot))).toBe('books.remind_late');
		// Zaragoza issued with its 1.560 advance: the rest, not the rest as the invoice.
		const issued = invoices.map((i) => (i.id === 'z' ? { ...i, status: 'issued', number: 'FAC-Z', expected_on: '2026-12-30' } : i));
		const c2: MoneyContext = { ...ctx, invoicesByBolo: invoicesByBolo(issued) };
		const z = boloMoney(zgz, c2);
		expect(z.owed).toBe(3952);
		expect(remindKey(z)).toBe('books.remind_due_rest');
		expect(remindKey({ ...z, overdue: true })).toBe('books.remind_late_rest');
		expect(remindKey({ ...z, aging: null })).toBe('books.remind_due_rest_nodate');
	});
});
