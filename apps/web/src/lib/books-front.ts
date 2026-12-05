/**
 * La portada de Cuentas (K1, ADR-259): cuatro preguntas, cuatro tarjetas.
 *
 *   Me deben            lo emitido y sin cobrar, con sus impuestos (el banco)
 *   Tengo que facturar  lo hecho, o a punto, y sin factura emitida, en base
 *   Debo                lo que se le debe a cada persona del equipo
 *   Ha quedado          cobrado + por cobrar − gastado, en base (K3)
 *
 * Puras y con el reloj inyectado, como `$lib/money`: cada tarjeta suma las
 * filas que enseña, así que una cifra y su lista no pueden contar distinto.
 * Las bases son las de ADR-258: el negocio sin impuestos, el banco con ellos.
 */

import { boloSeason, type BoloMoney, type InvoiceWhy, type MoneyBolo } from './money';
import { seasonStartFor, seasonYearOf, type SeasonStarts } from './season-year';
import type { ExpenseItem } from './expense';

// ── Me deben ────────────────────────────────────────────────────────────

export interface OwedRow {
	bolo: MoneyBolo;
	money: BoloMoney;
	/** Lo que falta de la factura emitida, con impuestos. */
	amount: number;
}

/** Lo que me deben, lo más vencido primero; después lo que se espera antes. */
export function owedRows(bolos: readonly MoneyBolo[], moneyOf: (b: MoneyBolo) => BoloMoney): OwedRow[] {
	return bolos
		.map((bolo) => ({ bolo, money: moneyOf(bolo) }))
		.filter((r) => r.money.owed > 0)
		.map((r) => ({ ...r, amount: r.money.owed }))
		.sort(
			(a, b) =>
				Number(b.money.overdue) - Number(a.money.overdue) ||
				b.money.daysLate - a.money.daysLate ||
				(a.money.aging?.expectedOn ?? '9999').localeCompare(b.money.aging?.expectedOn ?? '9999'),
		);
}

// ── Tengo que facturar ──────────────────────────────────────────────────

export { INVOICE_SOON_DAYS, type InvoiceWhy } from './money';

export interface ToInvoiceRow {
	bolo: MoneyBolo;
	money: BoloMoney;
	why: InvoiceWhy;
	/** El caché, sin impuestos: la factura aún no existe (o es un borrador). */
	amount: number;
	/** El día de su última función, si tiene. */
	lastDay: string | null;
}

/**
 * Lo que hay que facturar (K1): un trato confirmado o hecho, con caché, con la
 * facturación encendida y sin documento emitido, cuando ya está hecho, cuando
 * su borrador está listo o cuando su última función es esta semana. Así el
 * borrador de Zaragoza, listo para el lunes, cuenta el día de su función, y no
 * un «0 €» (M4). Lo hecho primero (lo más viejo arriba), después los
 * borradores, después lo de esta semana.
 */
export function toInvoiceRows(
	bolos: readonly MoneyBolo[],
	moneyOf: (b: MoneyBolo) => BoloMoney,
): ToInvoiceRow[] {
	const out: ToInvoiceRow[] = [];
	for (const bolo of bolos) {
		const money = moneyOf(bolo);
		if (!money.invoiceWhy) continue;
		const lastDay = bolo.last_performed_at?.slice(0, 10) ?? null;
		out.push({ bolo, money, why: money.invoiceWhy, amount: money.fee ?? 0, lastDay });
	}
	const rank: Record<InvoiceWhy, number> = { done: 0, draft: 1, soon: 2 };
	return out.sort(
		(a, b) => rank[a.why] - rank[b.why] || (a.lastDay ?? '9999').localeCompare(b.lastDay ?? '9999'),
	);
}

// ── Debo ────────────────────────────────────────────────────────────────

/**
 * Un caché por función de alguien del equipo (K5). Zerø Tour aún no lo sabe: no hay
 * caché por persona y espectáculo. El sitio está hecho para que, cuando lo
 * sepa (quién fue, de «Quién va», por su caché pactado), entre aquí sin tocar
 * la tarjeta. Hoy la lista va siempre vacía.
 */
export interface TeamFee {
	performanceId: string;
	day: string;
	amount: number;
	currency: string;
}

export interface TeamDebt {
	personId: string;
	name: string | null;
	/** Gastos que adelantó y nadie le ha devuelto (ADR-170). */
	advances: ExpenseItem[];
	/** Cachés por función, cuando Zerø Tour los sepa (hoy, vacío). */
	fees: TeamFee[];
	/** Por moneda, la mayor primero: nunca se suman monedas. */
	totals: Array<[string, number]>;
}

/**
 * Lo que debo a cada persona (K5): sus adelantos sin devolver y, cuando
 * existan, sus cachés por función. Quien más se le debe, primero.
 */
export function teamDebts(expenses: readonly ExpenseItem[], fees: readonly (TeamFee & { personId: string })[] = []): TeamDebt[] {
	const byPerson = new Map<string, TeamDebt>();
	const row = (personId: string, name: string | null) => {
		let r = byPerson.get(personId);
		if (!r) {
			r = { personId, name, advances: [], fees: [], totals: [] };
			byPerson.set(personId, r);
		}
		if (!r.name && name) r.name = name;
		return r;
	};
	for (const e of expenses) {
		if (!e.paid_by_person_id || e.reimbursed) continue;
		row(e.paid_by_person_id, e.paid_by_name ?? null).advances.push(e);
	}
	for (const f of fees) row(f.personId, null).fees.push(f);
	const out = [...byPerson.values()];
	for (const r of out) {
		r.advances.sort((a, b) => (a.incurred_on ?? '').localeCompare(b.incurred_on ?? ''));
		const sums = new Map<string, number>();
		for (const e of r.advances) sums.set(e.currency, (sums.get(e.currency) ?? 0) + Number(e.amount));
		for (const f of r.fees) sums.set(f.currency, (sums.get(f.currency) ?? 0) + f.amount);
		r.totals = [...sums.entries()]
			.map(([c, n]): [string, number] => [c, Math.round(n * 100) / 100])
			.sort((a, b) => b[1] - a[1]);
	}
	const top = (r: TeamDebt) => r.totals[0]?.[1] ?? 0;
	return out.sort((a, b) => top(b) - top(a) || (a.name ?? '').localeCompare(b.name ?? ''));
}

// ── El ámbito de los gastos ─────────────────────────────────────────────

/**
 * The expenses a scope sees. The feed is read by project, so a pinned line
 * brings every expense of its project, the other tours' included. A line
 * narrows to its own (as `boloInScope` does for bolos): with nothing pinned,
 * or a space or a project pinned, all; otherwise only the expenses of a bolo
 * on screen or of a pinned line.
 */
export function expensesInScope<E extends Pick<ExpenseItem, 'workspace_id' | 'bolo_id' | 'line_id'>>(
	expenses: readonly E[],
	scope: { isEmpty: boolean; workspaceIds: readonly string[]; lineIds: readonly string[]; projects: readonly { id: string }[] },
	boloIds: ReadonlySet<string>,
	lineProject: ReadonlyMap<string, { projectId: string }>,
): E[] {
	if (scope.isEmpty) return [...expenses];
	return expenses.filter((e) => {
		if (scope.workspaceIds.includes(e.workspace_id)) return true;
		if (e.bolo_id) return boloIds.has(e.bolo_id);
		if (!e.line_id) return false;
		if (scope.lineIds.includes(e.line_id)) return true;
		const projectId = lineProject.get(e.line_id)?.projectId;
		return Boolean(projectId && scope.projects.some((p) => p.id === projectId));
	});
}

/**
 * Run one write per id and say which went through (review 3): «Pagado» marks
 * each advance on its own, and one can fail (no `edit:money` in its project)
 * while the others are saved. Never throws; the caller refreshes either way
 * and offers «Deshacer» over `saved` only.
 */
export async function settleAll(
	ids: readonly string[],
	run: (id: string) => Promise<unknown>,
): Promise<{ saved: string[]; failed: string[] }> {
	const results = await Promise.allSettled(ids.map((id) => run(id)));
	const saved: string[] = [];
	const failed: string[] = [];
	results.forEach((r, i) => (r.status === 'fulfilled' ? saved : failed).push(ids[i]!));
	return { saved, failed };
}

/**
 * Whether the portada has nothing to say (review 4): no bolo, no expense and
 * no other income. A creation with a grant, expenses and advances and no bolo
 * yet still has «Debo» and «Ha quedado».
 */
export function frontEmpty(input: { bolos: readonly unknown[]; expenses: readonly unknown[]; incomes: readonly unknown[] }): boolean {
	return input.bolos.length === 0 && input.expenses.length === 0 && input.incomes.length === 0;
}

/**
 * Whether a verb that arrives by the address (`act=`, from the bolo's sheet)
 * still fits the bolo (review 7): an invoice only with no document, a
 * reminder only while something is owed. A payment can always be recorded.
 */
export function actFits(kind: 'pay' | 'remind' | 'invoice' | string, m: Pick<BoloMoney, 'doc' | 'owed'>): boolean {
	if (kind === 'invoice') return m.doc === null;
	if (kind === 'remind') return m.owed > 0;
	return true;
}

// ── Otros ingresos (K4) ─────────────────────────────────────────────────

/** Las clases de ingreso que no son un bolo (K4, ADR-259). `payment.category`. */
export const INCOME_KINDS = ['grant', 'sponsorship', 'coproduction', 'other'] as const;
export type IncomeKind = (typeof INCOME_KINDS)[number];

/** Un cobro que no es de un bolo ni de una factura: colgado de un proyecto o de una línea. */
export interface OtherIncome {
	id: string;
	workspace_id: string;
	project_id: string | null;
	line_id: string | null;
	amount: number;
	received_on: string;
	category: string | null;
	counterparty: string | null;
	notes: string | null;
}

/** Las monedas de un otro ingreso: el cobro no tiene moneda propia; el de la compañía (ADR-258 § 6). */
export const INCOME_CURRENCY = 'EUR';

// ── Ha quedado (K3) ─────────────────────────────────────────────────────

export interface ResultFigures {
	currency: string;
	/** Cobrado en base: bolos (sin impuestos) y otros ingresos. */
	collected: number;
	/** De lo cobrado, lo que son otros ingresos. */
	other: number;
	/** Por cobrar en base: lo que falta de los cachés contratados. */
	pending: number;
	/** Gastado, por el importe apuntado. */
	spent: number;
	/** cobrado + por cobrar − gastado. */
	left: number;
}

export interface ResultScope {
	kind: 'project' | 'line';
	id: string;
	name: string;
	/** El proyecto de una línea; el propio, de un proyecto. */
	projectId: string;
	figures: ResultFigures[];
}

export interface ResultInput {
	bolos: readonly MoneyBolo[];
	moneyOf: (b: MoneyBolo) => BoloMoney;
	expenses: readonly ExpenseItem[];
	incomes: readonly OtherIncome[];
	/** Las líneas que se ven: nombre y proyecto. */
	lines: ReadonlyMap<string, { name: string; projectId: string }>;
	/** Los nombres de los proyectos que se ven. */
	projects: ReadonlyMap<string, { name: string }>;
	/** The season to count, as its starting year; null counts everything (a tour's own page). */
	season: number | null;
	today: Date;
	seasonStarts?: SeasonStarts;
}

export interface MoneyResult {
	total: ResultFigures[];
	projects: ResultScope[];
	lines: ResultScope[];
}

function cents(n: number): number {
	return Math.round(n * 100) / 100;
}

/**
 * Lo que ha quedado en la temporada, en base (K3, ADR-258): por espectáculo
 * (proyecto), por gira (línea) y en total. Cada bolo cuenta en la temporada de
 * su primera función; un gasto de un bolo, con su bolo; un gasto de una línea y
 * un otro ingreso, por su fecha. Un proyecto suma sus líneas.
 */
export function moneyResult(input: ResultInput): MoneyResult {
	const { season, today, seasonStarts } = input;
	const total = new Map<string, ResultFigures>();
	const byProject = new Map<string, Map<string, ResultFigures>>();
	const byLine = new Map<string, Map<string, ResultFigures>>();
	const fig = (map: Map<string, ResultFigures>, currency: string) => {
		let f = map.get(currency);
		if (!f) {
			f = { currency, collected: 0, other: 0, pending: 0, spent: 0, left: 0 };
			map.set(currency, f);
		}
		return f;
	};
	const bucket = (outer: Map<string, Map<string, ResultFigures>>, id: string) => {
		let m = outer.get(id);
		if (!m) {
			m = new Map();
			outer.set(id, m);
		}
		return m;
	};
	const add = (
		projectId: string | null,
		lineId: string | null,
		currency: string,
		apply: (f: ResultFigures) => void,
	) => {
		apply(fig(total, currency));
		if (projectId) apply(fig(bucket(byProject, projectId), currency));
		if (lineId) apply(fig(bucket(byLine, lineId), currency));
	};
	const lineProject = (lineId: string | null) => (lineId ? input.lines.get(lineId)?.projectId ?? null : null);
	const inSeasonDay = (day: string, workspaceId: string | undefined) =>
		season === null || seasonYearOf(day.slice(0, 10), seasonStartFor(seasonStarts, workspaceId)) === season;
	const inSeasonBolo = (b: MoneyBolo) => season === null || boloSeason(b, today, seasonStarts) === season;

	const boloById = new Map(input.bolos.map((b) => [b.id, b]));
	for (const b of input.bolos) {
		// A cancelled bolo keeps what came in (an advance kept, a compensation)
		// against the expenses it had; it has nothing left to collect (review 6).
		if (!inSeasonBolo(b)) continue;
		const m = input.moneyOf(b);
		if (m.collectedBase <= 0 && m.pendingBase <= 0) continue;
		add(b.project_id, b.line_id, m.currency, (f) => {
			f.collected += m.collectedBase;
			f.pending += m.pendingBase;
		});
	}
	for (const e of input.expenses) {
		const b = e.bolo_id ? boloById.get(e.bolo_id) : null;
		if (e.bolo_id && !b) continue;
		if (!(b ? inSeasonBolo(b) : inSeasonDay(e.incurred_on, e.workspace_id))) continue;
		const lineId = b ? b.line_id : e.line_id;
		const projectId = b ? b.project_id : lineProject(e.line_id);
		add(projectId, lineId, e.currency, (f) => (f.spent += Number(e.amount)));
	}
	for (const i of input.incomes) {
		if (!inSeasonDay(i.received_on, i.workspace_id)) continue;
		const projectId = i.project_id ?? lineProject(i.line_id);
		add(projectId, i.line_id, INCOME_CURRENCY, (f) => {
			f.collected += Number(i.amount);
			f.other += Number(i.amount);
		});
	}

	const finish = (map: Map<string, ResultFigures>): ResultFigures[] =>
		[...map.values()]
			.map((f) => {
				const collected = cents(f.collected);
				const pending = cents(f.pending);
				const spent = cents(f.spent);
				return { ...f, collected, pending, spent, other: cents(f.other), left: cents(collected + pending - spent) };
			})
			.sort((a, b) => b.collected + b.pending + b.spent - (a.collected + a.pending + a.spent) || a.currency.localeCompare(b.currency));
	const projects: ResultScope[] = [...byProject.entries()].map(([id, m]) => ({
		kind: 'project',
		id,
		projectId: id,
		name: input.projects.get(id)?.name ?? input.bolos.find((b) => b.project_id === id)?.project?.name ?? '',
		figures: finish(m),
	}));
	const lines: ResultScope[] = [...byLine.entries()].map(([id, m]) => ({
		kind: 'line',
		id,
		projectId: input.lines.get(id)?.projectId ?? input.bolos.find((b) => b.line_id === id)?.project_id ?? '',
		name: input.lines.get(id)?.name ?? '',
		figures: finish(m),
	}));
	const weight = (s: ResultScope) => s.figures[0] ? s.figures[0].collected + s.figures[0].pending + s.figures[0].spent : 0;
	return {
		total: finish(total),
		projects: projects.sort((a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name)),
		lines: lines.sort((a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name)),
	};
}

// ── Recordar (K7, review B3) ────────────────────────────────────────────

/** The text a reminder says, by where the debt stands. Literal keys: the dictionaries' guard reads them. */
const REMIND_KEYS = {
	late: 'books.remind_late',
	late_rest: 'books.remind_late_rest',
	due: 'books.remind_due',
	due_rest: 'books.remind_due_rest',
	due_nodate: 'books.remind_due_nodate',
	due_rest_nodate: 'books.remind_due_rest_nodate',
} as const;

/**
 * Which reminder fits: late («la esperábamos el…») or still in time («vence
 * el…», never a past tense for a date to come), and the whole invoice or its
 * rest after an advance («queda pendiente…», never the rest as if it were the
 * invoice).
 */
export function remindKey(m: Pick<BoloMoney, 'overdue' | 'owed' | 'doc' | 'aging'>): (typeof REMIND_KEYS)[keyof typeof REMIND_KEYS] {
	const rest = m.doc !== null && m.owed < Number(m.doc.total) - 0.005;
	if (m.overdue) return rest ? REMIND_KEYS.late_rest : REMIND_KEYS.late;
	const dated = Boolean(m.aging?.expectedOn);
	if (rest) return dated ? REMIND_KEYS.due_rest : REMIND_KEYS.due_rest_nodate;
	return dated ? REMIND_KEYS.due : REMIND_KEYS.due_nodate;
}

