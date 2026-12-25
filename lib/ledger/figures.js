// lib/ledger/figures.js: the book's figures, drawn by lib/figure.
//
//     figureOf(income(book, { by: 'month' })).save('income.svg');
//     cashFigure(book, { from: '2026-01-01' }); forecastFigure(forecast(book));

import { bar, figure, line, ribbon, rule } from '/lib/figure/index.js';
import { asNumber, sum } from './money.js';
import { isCash } from './book.js';

const SIZE = { width: 640, height: 300 }, GOOD = '#2f7d5b', BAD = '#b5493a', PLAIN = '#1f4e79', PALE = '#9db4c8';

/** The figure that goes with a report, or null where a table says it better. `under`: it stands under the report's heading, and does not say that again. */
export function figureOf(r, { under = false } = {}) {
    const v = (x) => asNumber(x, r.currency, r.book.units), money = (label, more = {}) => ({ label: `${label} (${r.currency})`, format: ',.0f', ...more });
    if (r.kind === 'income') {
        const n = r.columns.length - 1, [got, spent] = ['Income', 'Expenses'].map((k) => r.row(k));
        if (n < 2) return null;
        const rows = r.columns.slice(0, n).flatMap((c, i) => [{ period: c.label, what: 'Income', amount: v(got.values[i]) }, { period: c.label, what: 'Expenses', amount: v(spent.values[i]) }]);
        return figure(rows, { ...SIZE, x: { value: 'period', type: 'band', label: '' }, y: money('Amount', { value: 'amount' }), color: { value: 'what', label: '', scheme: { Income: GOOD, Expenses: BAD } }, marks: [bar({ layout: 'dodge' })], ...(under ? {} : { title: 'Income and expenses' }) });
    }
    if (r.kind === 'budget') {
        const rows = r.drivers.slice(0, 8).map((d) => ({ account: d.account || 'without a budget', effect: v(d.effect), way: d.effect < 0 ? 'worse' : 'better' }));
        if (!rows.length) return null;
        return figure(rows, { ...SIZE, height: 90 + 28 * rows.length, x: money('Effect on the result', { value: 'effect' }), y: { value: 'account', type: 'band', label: '' }, color: { value: 'way', label: '', scheme: { better: GOOD, worse: BAD } }, marks: [bar({}), rule({ x: 0 })], title: 'What drives the difference' });
    }
    if (r.kind === 'aging') {
        const end = r.rows[r.rows.length - 1], rows = r.columns.slice(0, -1).map((c, i) => ({ age: c.label, amount: v(end.values[i]) }));
        if (!end.values[end.values.length - 1]) return null;
        return figure(rows, { ...SIZE, height: 240, x: { value: 'age', type: 'band', label: '' }, y: money('Open', { value: 'amount' }), marks: [bar({ fill: PLAIN })], title: `${r.title}, by how long it is overdue` });
    }
    if (r.kind === 'cash') {
        const rows = r.rows.filter((x) => x.kind === 'account').map((x) => ({ account: x.label, amount: v(x.values[x.values.length - 1]) })).filter((x) => x.amount).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, 10).map((x) => ({ ...x, way: x.amount < 0 ? 'out' : 'in' }));
        if (rows.length < 2) return null;
        return figure(rows, { ...SIZE, height: 90 + 24 * rows.length, x: money('Cash', { value: 'amount' }), y: { value: 'account', type: 'band', label: '' }, color: { value: 'way', label: '', scheme: { in: GOOD, out: BAD } }, marks: [bar({}), rule({ x: 0 })], title: 'Where cash came from and went' });
    }
    return null;
}

/** Cash, or the accounts under `account`, day by day in the book's currency. */
export function cashFigure(book, { from = '', to = book.lastDay, account = null, title } = {}) {
    const mine = (a) => (account ? a === account || a.startsWith(`${account}:`) : isCash(book, a)), days = new Map();
    let have = 0;
    for (const e of book.entries) {
        if (e.date > to) break;
        const v = sum(e.postings.filter((p) => mine(p.account)), (p) => book.booked(p, e.date));
        have += v;
        if (v && e.date >= from) days.set(e.date, have);
    }
    if (from && !days.has(from)) days.set(from, sum(book.entries.filter((e) => e.date <= from), (e) => sum(e.postings.filter((p) => mine(p.account)), (p) => book.booked(p, e.date))));
    days.set(to, have);
    const rows = [...days].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, v]) => ({ date: new Date(`${date}T00:00:00Z`), amount: asNumber(v, book.currency, book.units) }));
    return figure(rows, { ...SIZE, x: { value: 'date', label: '', zone: 'UTC' }, y: { value: 'amount', label: `${account || 'Cash'} (${book.currency})`, format: ',.0f' }, marks: [line({ curve: 'step-after', width: 1.6 }), rule({ y: 0 })], title: title || `${account || 'Cash'} at the end of each day` });
}

/** A forecast's bands; `under` as in figureOf. */
export function forecastFigure(f, { under = false } = {}) {
    const v = (x) => asNumber(x, f.currency, f.units), at = (iso) => new Date(`${iso}T00:00:00Z`), rows = [{ date: at(f.on), low: v(f.start), middle: v(f.start), high: v(f.start) }, ...f.rows.map((r) => ({ date: at(r.to), low: v(r.low), middle: v(r.middle), high: v(r.high) }))];
    return figure(rows, { ...SIZE, x: { value: 'date', label: '', zone: 'UTC' }, y: { label: `Cash (${f.currency})`, format: ',.0f' }, marks: [ribbon({ y1: 'low', y2: 'high', fill: PALE }), line({ y: 'middle', width: 2 }), rule({ y: v(f.below) })], ...(under ? {} : { title: 'Cash ahead' }), caption: 'The band holds four runs of five.' });
}
