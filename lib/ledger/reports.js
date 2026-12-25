// lib/ledger/reports.js: what the book says: balance, income, cash flow, budget, aging, tax.
//
//     print(balance(book, { on: '2026-12-31', beside: ['2025-12-31'] }).text);
//     income(book, { from: '2026-01-01', to: '2026-12-31', by: 'quarter' }).save('income.xlsx');
//
// A report is rows of whole amounts in the book's currency, worked out from the entries alone,
// so the same text gives the same report. Each row knows how it came about (`sums`: accounts
// and days; `parts`: rows above it; `extra`: a revaluation), and by that a spreadsheet's
// formulas are written (sheets.js).

import { LedgerError, addDays, allocate, count, day, daysBetween, listed, monthEnd, monthStart, periods, plain, sum, whole, yearOf } from './money.js';
import { ROOTS, isCash, nameOf, rootOf, under } from './book.js';
import { isCredit, isSale, openDocuments, owedOn, totalsOf } from './documents.js';
import { reportElement, reportPdf } from './paper.js';
import { saveSheets } from './sheets.js';

const fail = (s) => { throw new LedgerError(s); };

/** { kind, title, period, currency, columns, rows, notes }; a row is { label, depth, kind, values, ... }. */
export class Report {
    constructor(book, kind, title, period, columns, rows, notes = []) {
        this.book = book; this.kind = kind; this.title = title; this.period = period; this.currency = book.currency; this.columns = columns; this.rows = rows;
        const left = book.problems.length;
        this.notes = [...notes, ...(left ? [`${count(left, 'line')} of the book cannot be used and ${left === 1 ? 'is' : 'are'} not in this; audit(book) says which.`] : [])];
    }
    row(label) { return this.rows.find((r) => r.label === label || r.account === label) || null; }
    say(v) { return v === null || v === undefined ? '' : typeof v === 'string' ? v : plain(v, this.currency, this.book.units); }
    get text() {
        const cells = [['', ...this.columns.map((c) => c.label)], ...this.rows.map((r) => [`${'  '.repeat(r.depth)}${r.label}`, ...this.columns.map((_, i) => this.say(r.values[i]))])], w = cells[0].map((_, j) => Math.max(...cells.map((r) => r[j].length)));
        return [`${this.title}, ${this.period}, in ${this.currency}`, ...cells.map((r) => r.map((s, j) => (j ? s.padStart(w[j]) : s.padEnd(w[j]))).join('  ').trimEnd()), ...this.notes].join('\n');
    }
    toJSON() { const { kind, title, period, currency, columns, notes } = this; return { kind, title, period, currency, columns, rows: this.rows.map(({ label, account, depth, kind: k, values }) => ({ label, account, depth, kind: k, values })), notes }; }
    get element() { return reportElement(this); }
    /** Writes .pdf or .xlsx (its amounts as formulas over the postings), or .txt. */
    save(path, options = {}) {
        const kind = path.split('.').pop().toLowerCase();
        if (kind === 'pdf') reportPdf([this], { ...options, path }); else if (kind === 'xlsx') saveSheets(this.book, [this], path); else if (kind === 'txt') require('fs').writeFileSync(path, `${this.text}\n`); else fail(`A report is saved as .pdf, .xlsx or .txt, not .${kind}.`);
        return path;
    }
}

// ---- rows ---------------------------------------------------------------------------------

/**
 * The accounts under a root as rows, a parent with the sum of what is under it above them.
 * `measure(account, column)` gives { v, extra }: what its postings come to, and what is added to
 * that; `span(column)` the days, for the formulas.
 */
function tree(book, root, columns, sign, measure, span, more = {}) {
    const nodes = new Map(), get = (name) => {
        if (!nodes.has(name)) { nodes.set(name, { name, kids: [], own: columns.map((_, i) => measure(name, i)) }); if (name !== root) get(name.split(':').slice(0, -1).join(':')).kids.push(name); }
        return nodes.get(name);
    };
    get(root);
    for (const a of book.accounts) if (under(a.name, root)) get(a.name);
    const rows = [], walk = (name, depth) => {
        const n = nodes.get(name), at = rows.length, row = { label: name === root ? root : name.split(':').pop(), account: name, depth, kind: depth ? 'account' : 'root', sign, values: null, sums: columns.map((_, i) => [{ account: name, ...span(i), ...more }]), extra: n.own.map((o) => sign * o.extra), parts: [] };
        rows.push(row);
        for (const k of n.kids) { const r = walk(k, depth + 1); if (r) row.parts.push([r, 1]); }
        row.values = columns.map((_, i) => whole(sign * (n.own[i].v + n.own[i].extra) + sum(row.parts, ([r]) => r.values[i])));
        if (!row.parts.length && n.own.every((o) => !o.v && !o.extra) && depth) { rows.splice(at, 1); return null; }
        return row;
    };
    walk(root, 0);
    return rows;
}
const total = (label, parts, n, kind = 'total') => ({ label, depth: 0, kind, values: Array.from({ length: n }, (_, i) => whole(sum(parts, ([r, s]) => s * r.values[i]))), parts });
const line = (label, depth, values, extra, sums = null, sign = 1) => ({ label, depth, kind: 'line', values, extra, sums, sign, parts: [] });

/** What income and expenses came to, a surplus positive, without exchange. */
export function resultOf(book, from, to) { return -sum([...book.standing(to, { from, valued: false })].filter(([a]) => under(a, 'Income') || under(a, 'Expenses')), ([, o]) => o.booked); }
/** Gains by exchange within some days. */
const exchangeIn = (book, from, to) => book.gains(to).total - (from ? book.gains(addDays(from, -1)).total : 0);
const spanOf = (book, { from, to, year } = {}) => { const y = yearOf(to || (year ? `${year}-12-31` : book.lastDay), book.year), a = from || (year ? `${year}-${book.year}` : y.from); return { from: day(a), to: day(to || yearOf(a, book.year).to) }; };

/** What there is and what is owed at a day's end; `beside` are other days next to it. */
export function balance(book, { on = book.lastDay, beside = [] } = {}) {
    const days = [on, ...beside].map(day), n = days.length, columns = days.map((d) => ({ label: d, to: d })), st = days.map((d) => book.standing(d)), span = (i) => ({ to: days[i] });
    const held = (a, i) => { const o = st[i].get(a); return o ? { v: o.booked, extra: o.value - o.booked } : { v: 0, extra: 0 }; };
    const assets = tree(book, 'Assets', columns, 1, held, span), debts = tree(book, 'Liabilities', columns, -1, held, span), equity = tree(book, 'Equity', columns, -1, held, span);
    const starts = days.map((d) => yearOf(d, book.year).from), both = (from, to) => ['Income', 'Expenses'].map((a) => ({ account: a, deep: true, ...(from ? { from } : {}), to }));
    const before = days.map((d, i) => resultOf(book, '', addDays(starts[i], -1))), now = days.map((d, i) => resultOf(book, starts[i], d)), gain = days.map((d) => book.gains(d).total);
    const more = [line('Result of earlier years', 1, before, null, days.map((d, i) => both('', addDays(starts[i], -1))), -1), line('Result of this year', 1, now, null, days.map((d, i) => both(starts[i], d)), -1), ...(gain.some(Boolean) ? [line('Gains by exchange', 1, gain, gain)] : [])];
    for (const r of more) { equity[0].parts.push([r, 1]); r.values.forEach((v, i) => { equity[0].values[i] = whole(equity[0].values[i] + v); }); }
    const end = total('Liabilities and equity', [[debts[0], 1], [equity[0], 1]], n), off = end.values.map((v, i) => v - assets[0].values[i]);
    if (off.some(Boolean)) fail(`The balance is off by ${listed(off.map((v) => book.money(v)))}; that is a fault of this library.`);
    const foreign = [...new Set(book.gains(on).rows.filter((r) => r.held).map((r) => r.currency))];
    return new Report(book, 'balance', 'Balance', `at the end of ${on}`, columns, [...assets, ...debts, ...equity, ...more, end], foreign.length ? [`${listed(foreign)} valued at the last rate known on the day: ${listed(foreign.map((c) => { const r = book.rateOn(on, c); return `${c} of ${r.date}`; }))}.`] : []);
}

/** What came in and what was spent. `by`: 'month', 'quarter' or 'year' gives a column each, and one for all. */
export function income(book, { from, to, year, by } = {}) {
    const s = spanOf(book, { from, to, year }), cols = by ? periods(s.from, s.to, by, book.year) : [];
    if (cols.length !== 1) cols.push({ ...s, label: cols.length ? 'All' : `${s.from} to ${s.to}` });
    const st = cols.map((c) => book.standing(c.to, { from: c.from, valued: false })), span = (i) => ({ from: cols[i].from, to: cols[i].to }), moved = (a, i) => ({ v: st[i].has(a) ? st[i].get(a).booked : 0, extra: 0 });
    const got = tree(book, 'Income', cols, -1, moved, span), spent = tree(book, 'Expenses', cols, 1, moved, span), gain = cols.map((c) => exchangeIn(book, c.from, c.to)), x = gain.some(Boolean) ? [line('Gains by exchange', 0, gain, gain)] : [];
    const end = total('Result', [[got[0], 1], [spent[0], -1], ...x.map((r) => [r, 1])], cols.length);
    return new Report(book, 'income', 'Income and expenses', `${s.from} to ${s.to}`, cols, [...got, ...spent, ...x, end]);
}

// ---- cash ---------------------------------------------------------------------------------

const FLOWS = { operating: 'From what is done every day', investing: 'From things bought and sold to keep', financing: 'From loans and owners' };
/** Which part of the cash flow an account belongs to: as its `flow:` says, else by its kind. */
export function flowOf(book, name) {
    const a = book.account(name);
    if (a && a.meta.flow) return FLOWS[a.meta.flow] ? a.meta.flow : fail(`${name} says "flow: ${a.meta.flow}"; there are ${Object.keys(FLOWS).join(', ')}.`);
    const root = rootOf(name);
    if (root === 'Income' || root === 'Expenses' || (a && a.meta.for) || /^(Assets:Receivable|Liabilities:Payable)/.test(name) || book.taxes.some((t) => t.meta.sales === name || t.meta.purchases === name)) return 'operating';
    return root === 'Assets' ? 'investing' : 'financing';
}

/** Where the money came from and went to: every movement of cash by the account on its other side. */
export function cashFlow(book, { from, to, year, by } = {}) {
    const s = spanOf(book, { from, to, year }), cols = by ? periods(s.from, s.to, by, book.year) : [];
    if (cols.length !== 1) cols.push({ ...s, label: cols.length ? 'All' : `${s.from} to ${s.to}` });
    const moved = new Map(), n = cols.length;
    for (const e of book.entries) {
        if (e.date < s.from || e.date > s.to || !e.postings.some((p) => isCash(book, p.account))) continue;
        for (const p of e.postings) {
            if (isCash(book, p.account)) continue;
            if (!moved.has(p.account)) moved.set(p.account, new Array(n).fill(0));
            const v = moved.get(p.account), b = -book.booked(p, e.date);
            cols.forEach((c, i) => { if (e.date >= c.from && e.date <= c.to) v[i] = whole(v[i] + b); });
        }
    }
    const rows = [], ends = [], at = (d) => sum([...book.standing(d)].filter(([a]) => isCash(book, a)), ([, o]) => o.value);
    for (const [kind, label] of Object.entries(FLOWS)) {
        const mine = [...moved].filter(([a, v]) => flowOf(book, a) === kind && v.some(Boolean)).sort(([a], [b]) => ROOTS.indexOf(rootOf(b)) - ROOTS.indexOf(rootOf(a)) || (a < b ? -1 : 1));
        if (!mine.length) continue;
        const head = { label, depth: 0, kind: 'root', values: null, parts: [] };
        rows.push(head);
        for (const [a, values] of mine) { const r = { label: a, account: a, depth: 1, kind: 'account', sign: -1, values, extra: null, sums: cols.map((c) => [{ account: a, from: c.from, to: c.to, cash: true }]), parts: [] }; rows.push(r); head.parts.push([r, 1]); }
        head.values = total('', head.parts, n).values;
        ends.push([head, 1]);
    }
    const first = cols.map((c) => at(addDays(c.from, -1))), last = cols.map((c) => at(c.to)), change = total('Change', ends, n), other = last.map((v, i) => v - first[i] - change.values[i]), open = line('Cash at the start', 0, first, first), x = other.some(Boolean) ? [line('Rates of other currencies', 0, other, other)] : [];
    const end = total('Cash at the end', [[open, 1], [change, 1], ...x.map((r) => [r, 1])], n), names = book.accounts.filter((a) => isCash(book, a.name)).map((a) => a.name);
    return new Report(book, 'cash', 'Cash flow', `${s.from} to ${s.to}`, cols, [...rows, change, open, ...x, end], [names.length ? `Cash is ${listed(names)}.` : 'No account is of cash; write "cash: yes" under those that are.']);
}

// ---- budget -------------------------------------------------------------------------------

/** The budget of whole months for each account that has one: Map(account -> [a month's amount, ...]), as written, so income is positive too. */
export function budgetsOf(book, months) {
    const out = new Map(), lines = book.items.filter((i) => i.kind === 'budget' && !i.faults.length), share = { monthly: 1, quarterly: 3, yearly: 12 };
    for (const account of new Set(lines.map((l) => l.account))) {
        const mine = lines.filter((l) => l.account === account).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
        out.set(account, months.map((m) => {
            const running = mine.filter((l) => l.every !== 'once' && l.date <= m.to).pop(), once = mine.filter((l) => l.every === 'once' && l.date >= m.from && l.date <= m.to), at = (Math.round(daysBetween(yearOf(m.from, book.year).from, m.from) / 30.44)) % 12;
            let v = sum(once, (l) => book.exchange(l.amount, l.currency, book.currency, m.to));
            // A quarter's or a year's amount is spread over its months so that they add up to it.
            if (running) { const k = share[running.every]; v += allocate(book.exchange(running.amount, running.currency, book.currency, m.to), new Array(k).fill(1))[at % k]; }
            return v;
        }));
    }
    return out;
}

/** Budget beside what came about, over whole months, with what makes the difference in `drivers` and in the notes. */
export function budget(book, { from, to, year } = {}) {
    const s = spanOf(book, { from, to, year });
    if (s.from !== monthStart(s.from) || s.to !== monthEnd(s.to)) fail(`A budget is of whole months; ${s.from} to ${s.to} is not.`);
    const months = periods(s.from, s.to, 'month'), plans = budgetsOf(book, months), names = [...plans.keys()].filter((a) => plans.get(a).some(Boolean)), rows = [], drivers = [], cash = (v) => book.money(v);
    if (!names.length) fail(`There is no budget for ${s.from} to ${s.to}; write "${s.from} budget Expenses:Rent  850.00 ${book.currency} monthly".`);
    const home = (a) => names.filter((n) => under(a, n)).sort((x, y) => y.length - x.length)[0] || null, actual = new Map(), left = { Income: 0, Expenses: 0 }, leftBy = new Map();
    for (const e of book.entries) for (const p of e.postings) {
        const root = rootOf(p.account), k = home(p.account);
        if (e.date < s.from || e.date > s.to || (!k && root !== 'Income' && root !== 'Expenses')) continue;
        const v = book.booked(p, e.date) * (root === 'Income' || root === 'Liabilities' || root === 'Equity' ? -1 : 1);
        if (!k) { left[root] += v; leftBy.set(p.account, (leftBy.get(p.account) || 0) + v); continue; }
        if (!actual.has(k)) actual.set(k, []);
        actual.get(k).push({ e, v, month: e.date.slice(0, 7) });
    }
    const ends = [];
    for (const root of ROOTS) {
        const mine = names.filter((a) => rootOf(a) === root).sort(), over = left[root] || 0;
        if (!mine.length && !over) continue;
        const head = { label: root, depth: 0, kind: 'root', values: null, parts: [] };
        rows.push(head);
        // For the formulas: an account with all under it, less what has a budget of its own.
        const sign = root === 'Assets' || root === 'Expenses' ? 1 : -1, inner = (a) => names.filter((x) => x !== a && under(x, a) && !names.some((y) => y !== a && y !== x && under(y, a) && under(x, y))), sums = (a) => [null, [{ account: a, deep: true, ...s }, ...inner(a).map((x) => ({ account: x, deep: true, minus: true, ...s }))], null, null];
        for (const a of mine) {
            const plan = sum(plans.get(a)), l = actual.get(a) || [], had = sum(l, (x) => x.v), diff = had - plan, r = { label: a.slice(root.length + 1) || a, account: a, depth: 1, kind: 'account', values: [plan, had, diff, plan ? `${Math.round(100 * had / plan)}%` : ''], sign, sums: sums(a), parts: [] };
            rows.push(r); head.parts.push([r, 1]);
            if (diff) drivers.push({ account: a, budget: plan, actual: had, difference: diff, effect: root === 'Income' ? diff : -diff, ...causeOf(book, a, plans.get(a), months, l, diff) });
        }
        if (over) { const r = { label: 'without a budget', depth: 1, kind: 'line', values: [0, over, over, ''], sign, sums: sums(root), parts: [] }; rows.push(r); head.parts.push([r, 1]); drivers.push({ account: null, budget: 0, actual: over, difference: over, effect: root === 'Income' ? over : -over, sentence: `${root} without a budget came to ${cash(over)}: ${listed([...leftBy].filter(([a]) => under(a, root)).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([a, v]) => `${a} ${cash(v)}`), 4)}.` }); }
        head.values = [...[0, 1, 2].map((i) => sum(head.parts, ([r]) => r.values[i])), ''];
        if (root === 'Income' || root === 'Expenses') ends.push([head, root === 'Income' ? 1 : -1]);
    }
    const end = { ...total('Result', ends.map(([r, k]) => [{ ...r, values: r.values.slice(0, 3) }, k]), 3), parts: ends };
    end.values.push('');
    drivers.sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
    const all = end.values[2], first = `The result is ${all ? `${cash(Math.abs(all))} ${all > 0 ? 'better' : 'worse'} than the budget` : 'as the budget has it'}.`, columns = [{ label: 'Budget' }, { label: 'Actual' }, { label: 'Difference', less: [1, 0] }, { label: 'of budget', share: [1, 0] }];
    const rep = new Report(book, 'budget', 'Budget and actual', `${s.from} to ${s.to}`, columns, [...rows, end], [first, ...drivers.slice(0, 5).map((d) => d.sentence)]);
    rep.drivers = drivers;
    return rep;
}

/** Why one account is off its budget: the months it happened in, and with whom. */
function causeOf(book, account, plan, months, list, diff) {
    const cash = (v) => book.money(Math.abs(v)), by = (f) => { const m = new Map(); for (const x of list) m.set(f(x), (m.get(f(x)) || 0) + x.v); return m; }, had = by((x) => x.month);
    const each = months.map((m, i) => ({ month: m.label, off: (had.get(m.label) || 0) - plan[i] })).filter((m) => Math.sign(m.off) === Math.sign(diff)).sort((a, b) => Math.abs(b.off) - Math.abs(a.off)), who = [...by((x) => x.e.payee || 'no name')].sort((a, b) => b[1] - a[1]), big = list.slice().sort((a, b) => b.v - a.v)[0];
    const out = [`${account} is ${cash(diff)} ${diff > 0 ? 'over' : 'under'} its budget of ${book.money(sum(plan))}`], most = each[0];
    if (!list.length) out.push('nothing was booked on it');
    else {
        const few = each.length < months.length && most ? each.slice(0, 2) : [];
        if (few.length && Math.abs(sum(few, (m) => m.off)) * 2 >= Math.abs(diff)) out.push(`mostly in ${listed(few.map((m) => `${m.month} (${cash(m.off)})`))}`); else if (months.length > 1) out.push('spread over the months');
        if (diff > 0 && big.v * 2 >= diff && list.length > 1) out.push(`the largest is ${nameOf(big.e)} with ${cash(big.v)}`); else out.push(`${count(list.length, 'entry', 'entries')}, the most with ${listed(who.slice(0, 2).map(([n, v]) => `${n} (${cash(v)})`))}`);
    }
    return { months: each, payees: who, sentence: `${out[0]}: ${out.slice(1).join('; ')}.` };
}

// ---- documents ----------------------------------------------------------------------------

const AGES = [['Not yet due', -Infinity, 0], ['1 to 30 days', 1, 30], ['31 to 60', 31, 60], ['61 to 90', 61, 90], ['Over 90', 91, Infinity]];

/** What is open by how long it is overdue, a row for each party. `side`: 'sales' or 'purchases'. */
export function aging(book, { on = book.lastDay, side = 'sales' } = {}) {
    const open = openDocuments(book, { on, side }), by = new Map();
    for (const s of open) {
        const v = book.exchange(s.open, s.currency, book.currency, on) * (isCredit(s.doc) ? -1 : 1), k = AGES.findIndex(([, a, b]) => s.days >= a && s.days <= b);
        if (!by.has(s.doc.party)) by.set(s.doc.party, new Array(AGES.length).fill(0));
        by.get(s.doc.party)[k] += v;
    }
    const rows = [...by].map(([label, v]) => ({ label, depth: 0, kind: 'line', values: [...v, sum(v)], parts: [] })).sort((a, b) => b.values[AGES.length] - a.values[AGES.length]), end = total('All', rows.map((r) => [r, 1]), AGES.length + 1), late = open.filter((s) => s.days > 0);
    // Held against the account: what is on it beside the documents is said.
    const on_ = new Set(book.documents.filter((d) => isSale(d) === (side === 'sales')).map((d) => owedOn(book, d))), st = book.standing(on), booked = sum([...on_], (a) => (st.has(a) ? st.get(a).value : 0)) * (side === 'sales' ? 1 : -1), off = booked - end.values[AGES.length];
    const r = new Report(book, 'aging', side === 'sales' ? 'Owed to us' : 'Owed by us', `at the end of ${on}`, [...AGES.map(([label]) => ({ label })), { label: 'All', all: AGES.length }], [...rows, end], [late.length ? `${count(late.length, 'document is', 'documents are')} overdue, the longest ${late[0].sentence}` : 'Nothing is overdue.', ...(off ? [`${listed([...on_])} has ${book.money(off)} that belongs to no open document.`] : [])]);
    r.open = open;
    return r;
}

/** Tax on invoices and bills by rate, and what else was booked on the tax accounts. Figures for whoever fills in the return, not a return. */
export function taxes(book, { from, to } = {}) {
    const s = spanOf(book, { from, to }), rows = [], ends = [];
    for (const [label, sale] of [['On what was sold', true], ['On what was bought', false]]) {
        const by = new Map();
        for (const e of book.entries) {
            if (!e.from || isSale(e.from) !== sale || e.date < s.from || e.date > s.to) continue;
            const k = isCredit(e.from) ? -1 : 1, t = totalsOf(book, e.from);
            for (const g of t.groups) if (g.name && (sale || book.tax(g.name).meta.purchases)) { const o = by.get(g.name) || [0, 0]; by.set(g.name, [o[0] + k * book.exchange(g.base, t.currency, book.currency, e.date), o[1] + k * book.exchange(g.tax, t.currency, book.currency, e.date)]); }
        }
        const mine = [...by].map(([name, values]) => ({ label: `${name}, ${book.tax(name).rate}%`, depth: 1, kind: 'line', values, parts: [] })), head = { ...total(label, mine.map((r) => [r, 1]), 2, 'root') };
        rows.push(head, ...mine); ends.push([head, sale ? 1 : -1]);
    }
    const end = total('Owed on balance', ends, 2), accounts = new Set(book.taxes.flatMap((t) => [t.meta.sales, t.meta.purchases]).filter(Boolean)), beside = sum(book.entries.filter((e) => !e.from && e.date >= s.from && e.date <= s.to), (e) => sum(e.postings.filter((p) => accounts.has(p.account)), (p) => -book.booked(p, e.date)));
    end.values[0] = null;
    return new Report(book, 'taxes', 'Tax', `${s.from} to ${s.to}`, [{ label: 'Without tax' }, { label: 'Tax' }], [...rows, end], [...(beside ? [`Beside invoices and bills ${book.money(beside)} was booked on ${listed([...accounts])}, payments to the tax office among them.`] : []), 'Rates are those the book gives.']);
}

/** An account's postings, with the balance after each. */
export function postings(book, account, { from = '', to = '9999', currency } = {}) {
    let run = from ? book.balance(account, { to: addDays(from, -1), currency }) : 0;
    const cur = currency || (book.account(account) && book.account(account).currencies[0]) || book.currency;
    return book.entries.filter((e) => e.date >= from && e.date <= to).flatMap((entry) => entry.postings.filter((p) => under(p.account, account) && p.currency === cur).map((p) => { run = whole(run + p.amount); return { date: entry.date, payee: entry.payee, note: entry.note, account: p.account, amount: p.amount, balance: run, entry }; }));
}
