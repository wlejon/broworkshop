// lib/ledger/schedules.js: what is known ahead: loans paid back, things written off, and what
// cash will do.
//
//     loan({ principal: '10000.00', rate: '6', payments: 12, start: '2026-01-31' }).rows
//     writeOff(book, '2026-12-31');         // books each asset's depreciation up to a day
//     forecast(book, { months: 6 }).text;   // cash, with bands from the book's own past
//
// Loans and depreciation are exact: every row is whole cents and the rows add up to the sum.

import { LedgerError, addDays, addMonths, amountOf, count, day, daysBetween, dice, fraction, listed, money, monthEnd, monthStart, periods, plain, roundDiv, scaled, simple, sum, whole, yearOf } from './money.js';
import { openDocuments, isCredit, isSale, paysOf, statusOf } from './documents.js';
import { isCash } from './book.js';

const fail = (s) => { throw new LedgerError(s); };
const EACH = { month: 12, quarter: 4, year: 1 };

// ---- loans ----------------------------------------------------------------------------------

/**
 * A loan's rows: { payment, rows: [{ n, date, payment, interest, principal, left }], interest, total, says }.
 * `kind`: 'annuity' (payments alike), 'linear' (principal alike) or 'interest' (all of it at the
 * end). `rate` is percent a year; `days` says how interest is counted: 'periods' (a twelfth a
 * month), or 'actual/365', 'actual/360' by the days between payments. `start` is the day the
 * money comes, the first payment one period later. `payment` sets the payment oneself. Interest
 * is rounded once a row, halves up, and the last payment takes what is left.
 */
export function loan({ principal, rate, payments, start, every = 'month', kind = 'annuity', days = 'periods', payment = null, currency = 'EUR', units = {} }) {
    const P = amountOf(principal, currency, units), [rn, rd] = fraction(rate), per = EACH[every] || fail(`Payments are every month, quarter or year, not '${every}'.`), step = 12 / per, rows = [];
    if (!Number.isInteger(payments) || payments < 1) fail(`A loan has a whole number of payments, not ${payments}.`);
    if (P <= 0 || rn < 0n) fail('A loan has a sum above nothing and a rate that is not below it.');
    if (!['annuity', 'linear', 'interest'].includes(kind)) fail(`There is no loan of the kind '${kind}'; there are annuity, linear and interest.`);
    if (!['periods', 'actual/365', 'actual/360'].includes(days)) fail(`Interest is not counted by '${days}'; there are periods, actual/365 and actual/360.`);
    day(start);
    // P i / (1 - (1 + i)^-n) = P a (a + b)^n / (b ((a + b)^n - b^n)) for i = a / b, without a rounding on the way.
    const a = rn, b = rd * 100n * BigInt(per), n = BigInt(payments), grown = (a + b) ** n;
    const alike = payment !== null ? amountOf(payment, currency, units) : a === 0n ? whole(roundDiv(BigInt(P), n)) : whole(roundDiv(BigInt(P) * a * grown, b * (grown - b ** n))), part = whole(roundDiv(BigInt(P), n));
    let left = P, date = start;
    for (let k = 1; k <= payments && left > 0; k++) {
        const next = addMonths(start, k * step), span = BigInt(daysBetween(date, next)), interest = days === 'periods' ? scaled(left, a, b) : scaled(left, rn * span, rd * 100n * (days === 'actual/365' ? 365n : 360n)), last = k === payments;
        let back = last ? left : kind === 'interest' ? 0 : kind === 'linear' ? part : alike - interest;
        if (!last && kind === 'annuity' && back <= 0) fail(`A payment of ${money(alike, currency, units)} does not cover the interest of ${money(interest, currency, units)}; the loan would never end.`);
        if (back > left) back = left;
        left = whole(left - back); date = next;
        rows.push({ n: k, date, payment: whole(back + interest), interest, principal: back, left });
    }
    const interest = sum(rows, (r) => r.interest), lastRow = rows[rows.length - 1], m = (v) => money(v, currency, units);
    return { kind, principal: P, currency, live: { rate: String(rate), days, per }, payment: kind === 'annuity' ? alike : null, rows, interest, total: whole(P + interest), says: `${m(P)} at ${rate}% is paid back in ${count(rows.length, 'payment')}${kind === 'annuity' ? ` of ${m(alike)}, the last ${m(lastRow.payment)},` : ''} to ${lastRow.date}, with ${m(interest)} of interest.` };
}

/** One payment of a loan as an entry for book.add(): { payee, from (bank), loan, interest } are names. */
export const loanEntry = (row, { payee, from, loan: debt, interest }) => ({ date: row.date, payee, note: `payment ${row.n}`, postings: [[debt, row.principal], ...(row.interest ? [[interest, row.interest]] : []), [from, -row.payment]] });

// ---- depreciation -----------------------------------------------------------------------------

/**
 * What a thing loses by the month: { rows: [{ date, amount, total, left }], says }. `method`
 * 'straight' spreads cost less `rest` evenly over `months`; 'declining' takes `rate` percent a
 * year of what is left at each year's start, down to `rest`. The month it was bought in counts
 * whole when `from` is on or before its 15th, else the next is the first.
 */
export function depreciation({ cost, rest = '0', months, from, method = 'straight', rate = null, currency = 'EUR', units = {} }) {
    const C = amountOf(cost, currency, units), R = amountOf(rest, currency, units), rows = [], first = +day(from).slice(8, 10) <= 15 ? monthStart(from) : addMonths(monthStart(from), 1);
    if (!Number.isInteger(months) || months < 1) fail(`A thing lasts a whole number of months, not ${months}.`);
    if (R > C || R < 0) fail('What is left at the end is between nothing and the cost.');
    if (method !== 'straight' && method !== 'declining') fail(`There is no depreciation '${method}'; there are straight and declining.`);
    if (method === 'declining' && !rate) fail('Declining depreciation asks for a rate, percent a year.');
    const all = C - R;
    let gone = 0, base = C, year = 0;
    for (let k = 1; k <= months; k++) {
        if (k % 12 === 1) { base = C - gone; year = method === 'declining' ? Math.min(scaled(base, fraction(rate)[0], fraction(rate)[1] * 100n), base - R) : 0; }
        // Reckoned from the start each time, so that no cent is lost in between.
        const inYear = ((k - 1) % 12) + 1, upTo = method === 'straight' ? scaled(all, BigInt(k), BigInt(months)) : C - base + scaled(year, BigInt(inYear), 12n), amount = upTo - gone;
        gone = upTo;
        rows.push({ date: monthEnd(addMonths(first, k - 1)), amount, total: gone, left: whole(C - gone) });
    }
    return { cost: C, rest: R, currency, rows, says: `${money(C, currency, units)} is written off to ${money(rows[rows.length - 1].left, currency, units)} by ${rows[rows.length - 1].date}, ${method === 'straight' ? `${money(rows[0].amount, currency, units)} a month` : `${rate}% a year of what is left`}.` };
}

/** The schedule of an `asset` line of the book: cost, rest, months, method, rate under it. */
export function assetSchedule(book, item) {
    const m = item.meta;
    if (!m.cost || !m.months) fail(`The asset ${item.name} does not say its cost and months.`);
    return depreciation({ cost: m.cost, rest: m.rest || '0', months: +m.months, from: item.date, method: m.method || 'straight', rate: m.rate || null, currency: book.currency, units: book.units });
}

/**
 * Books the depreciation of the book's assets that is due and not booked up to a day, month by
 * month or `every` 'year'. An asset says `expense:` and `less:` (the account it is taken off on).
 * Gives the entries; each says `asset: name 2026-01`, by which it is known.
 */
export function writeOff(book, to, { every = 'month' } = {}) {
    const added = [], had = new Map();
    for (const e of book.entries) for (const k of [e.meta.asset].filter(Boolean)) { const at = k.lastIndexOf(' '), name = k.slice(0, at); if (!had.has(name) || had.get(name) < k.slice(at + 1)) had.set(name, k.slice(at + 1)); }
    for (const item of book.items.filter((i) => i.kind === 'asset')) {
        if (!item.meta.expense || !item.meta.less) fail(`The asset ${item.name} does not say "expense: Expenses:..." and "less: Assets:...".`);
        const due = assetSchedule(book, item).rows.filter((r) => r.date <= to && r.date.slice(0, 7) > (had.get(item.name) || '') && r.amount), groups = new Map();
        for (const r of due) { const k = every === 'year' ? yearOf(r.date, book.year).to : r.date; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
        for (const l of groups.values()) {
            const last = l[l.length - 1], amount = sum(l, (r) => r.amount);
            // A year is booked once it is over, or once the thing is written off.
            if (every === 'year' && yearOf(last.date, book.year).to > to && last.left !== assetSchedule(book, item).rest) continue;
            added.push(book.add({ date: last.date, payee: item.name, note: 'depreciation', meta: { asset: `${item.name} ${last.date.slice(0, 7)}` }, postings: [[item.meta.expense, amount], [item.meta.less, -amount]] }));
        }
    }
    return added;
}

// ---- what cash will do ------------------------------------------------------------------------

const middle = (l) => { const s = l.slice().sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]; };

/** Payments that come back each month with nearly the same sum: [{ payee, amount, day, last, times }]. */
export function recurring(book, on = book.lastDay) {
    const by = new Map(), out = [];
    for (const m of cashMoves(book, on)) { if (m.entry.meta.pays) continue; const k = `${m.v < 0 ? 'out' : 'in'} ${simple(m.entry.payee)}`; if (!by.has(k)) by.set(k, []); by.get(k).push(m); }
    for (const l of by.values()) {
        if (l.length < 3) continue;
        const gaps = l.slice(1).map((m, i) => daysBetween(l[i].entry.date, m.entry.date)), tail = l.slice(-6), amount = middle(tail.map((m) => m.v)), last = l[l.length - 1].entry.date;
        // Every month, give or take the days a weekend moves it; and still going on.
        if (!gaps.every((g) => g >= 24 && g <= 37) || !tail.every((m) => Math.abs(m.v - amount) * 10 <= Math.abs(amount)) || daysBetween(last, on) > 40) continue;
        out.push({ payee: l[l.length - 1].entry.payee, amount, day: middle(tail.map((m) => +m.entry.date.slice(8, 10))), last, times: l.length, entries: l.map((m) => m.entry) });
    }
    return out;
}
/** Every entry that moves cash, with by how much in the book's currency. */
function cashMoves(book, on) {
    return book.entries.filter((e) => e.date <= on).map((entry) => ({ entry, v: sum(entry.postings.filter((p) => isCash(book, p.account)), (p) => book.booked(p, entry.date)) })).filter((m) => m.v);
}

/**
 * Cash at the end of each month ahead: { columns, rows: [{ to, low, middle, high, known }], notes,
 * text }. What is known is laid down: what comes back each month, and what is open, paid as late
 * as others were. The rest is drawn from the book's own past, `runs` times: for a month so far
 * ahead, a past month seen from as far before. `low` and `high` hold four runs of five between them.
 */
export function forecast(book, { on = book.lastDay, months = 6, runs = 2000, seed = 1, below = 0 } = {}) {
    const moves = cashMoves(book, on), regular = recurring(book, on), skip = new Set(regular.flatMap((r) => r.entries)), ahead = periods(addDays(on, 1), monthEnd(addMonths(monthStart(addDays(on, 1)), months - 1)), 'month'), first = moves.length ? moves[0].entry.date : on;
    const past = periods(first, on, 'month').filter((p) => p.to === monthEnd(p.to) && p.from === monthStart(p.from)), start = sum([...book.standing(on)].filter(([a]) => isCash(book, a)), ([, o]) => o.value), roll = dice(seed);
    if (past.length < 3) fail(`A forecast looks back on three whole months at least; the book has ${past.length} up to ${on}.`);

    // How late documents were paid, sales and purchases apart.
    const late = { sales: [], purchases: [] }, issued = new Map(book.documents.map((d) => [d, d.date]));
    for (const d of book.documents) { if (d.date > on || (d.faults && d.faults.length)) continue; const s = statusOf(book, d, on); for (const p of s.by) if (p.by.kind === 'entry') late[isSale(d) ? 'sales' : 'purchases'].push(daysBetween(s.due, p.date)); }
    const open = openDocuments(book, { on }).map((s) => ({ s, v: book.exchange(s.open, s.currency, book.currency, on) * (isSale(s.doc) === !isCredit(s.doc) ? 1 : -1), late: late[isSale(s.doc) ? 'sales' : 'purchases'] }));

    // news[o][k]: what month o + k moved that was not yet known at the end of month o - 1.
    const months_ = new Map(past.map((p, i) => [p.label, i])), news = past.map((p, o) => {
        const row = new Array(Math.min(months, past.length - o)).fill(0);
        for (const { entry, v } of moves) {
            const k = months_.has(entry.date.slice(0, 7)) ? months_.get(entry.date.slice(0, 7)) - o : -1;
            if (k < 0 || k >= row.length || skip.has(entry)) continue;
            const docs = paysOf(entry).map((s) => [...issued].find(([d]) => d.number === s.key || `${d.party}/${d.number}` === s.key)).filter(Boolean);
            if (docs.length && docs.every(([, date]) => date < p.from)) continue; // it was open then, as what is open now is laid down
            row[k] = whole(row[k] + v);
        }
        return row;
    });
    const fixed = ahead.map((p) => sum(regular, (r) => { const y = +p.label.slice(0, 4), m = p.label.slice(5, 7), end = +monthEnd(`${p.label}-01`).slice(8, 10), at = `${y}-${m}-${String(Math.min(r.day, end)).padStart(2, '0')}`; return at >= p.from && at.slice(0, 7) > r.last.slice(0, 7) ? r.amount : 0; }));
    const ends = ahead.map(() => []), sunk = ahead.map(() => 0);
    for (let r = 0; r < runs; r++) {
        const known = new Array(ahead.length).fill(0);
        for (const d of open) {
            const by = addDays(d.s.due, d.late.length ? d.late[Math.floor(roll() * d.late.length)] : 0), when = by <= on ? addDays(on, 1 + Math.floor(roll() * 30)) : by, k = ahead.findIndex((p) => when >= p.from && when <= p.to);
            if (k >= 0) known[k] += d.v;
        }
        let have = start, low = false;
        ahead.forEach((p, k) => {
            const can = news.filter((row) => row.length > k), row = can.length ? can[Math.floor(roll() * can.length)] : news[0];
            // A first month already begun has only its rest before it.
            const share = k === 0 ? (daysBetween(p.from, p.to) + 1) / +monthEnd(p.from).slice(8, 10) : 1;
            have += fixed[k] + known[k] + Math.round(row[Math.min(k, row.length - 1)] * share);
            ends[k].push(have);
            if (have < below) low = true;
            if (low) sunk[k]++;
        });
    }
    const rows = ahead.map((p, k) => { const s = ends[k].sort((a, b) => a - b), at = (q) => s[Math.min(s.length - 1, Math.floor(q * s.length))]; return { month: p.label, to: p.to, low: at(0.1), middle: at(0.5), high: at(0.9), known: fixed[k], sunk: sunk[k] / runs }; });
    const m = (v) => money(v, book.currency, book.units), risk = rows.find((r) => r.sunk >= 0.05), notes = [
        `Cash is ${m(start)} on ${on}. By ${rows[rows.length - 1].to} it is most likely about ${m(rows[rows.length - 1].middle)}, in four runs of five between ${m(rows[rows.length - 1].low)} and ${m(rows[rows.length - 1].high)}.`,
        risk ? `In ${Math.round(100 * rows[rows.length - 1].sunk)} of 100 runs it falls below ${m(below)} at a month's end, from ${risk.month} on in more than 5.` : `In fewer than 5 runs of 100 it falls below ${m(below)} at a month's end.`,
        regular.length ? `Every month: ${listed(regular.map((r) => `${r.payee} ${m(r.amount)}`), 8)}.` : 'Nothing was found that comes back every month.',
        `It rests on ${count(past.length, 'month')} of the past${past.length < 12 ? ', less than a year, so seasons are not in it' : ''}, and holds as far as the months to come are like those.`,
    ];
    return { on, start, currency: book.currency, units: book.units, below, rows, regular, open: open.map((o) => o.s), notes, get text() { const say = (v) => plain(v, book.currency, book.units).padStart(14); return [`Cash ahead, in ${book.currency}`,`month    ${['low', 'middle', 'high'].map((s) => s.padStart(14)).join('')}`, ...rows.map((r) => `${r.month}  ${say(r.low)}${say(r.middle)}${say(r.high)}`), ...notes].join('\n'); } };
}
