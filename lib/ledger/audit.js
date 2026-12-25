// lib/ledger/audit.js: what does not agree in a book, or looks odd, each in a sentence that
// names the entry.
//
//     const a = audit(book, { on: '2026-12-31' });
//     a.ok; a.text;            // errors first; ok while there is none
//     a[0];                    // { fault, severity, what, line, item }
//
// An `error` is wrong whatever was meant, a `warning` is probably wrong, a `note` is worth a look.

import { LedgerError, addDays, amountOf, count, daysBetween, listed, percentOf, plain, simple, sum } from './money.js';
import { isCash, isHeld, nameOf, rootOf } from './book.js';
import { findDocument, isCredit, isSale, keyOf, openDocuments, owedOn, paysOf, seriesOf, settlements, statusOf, totalsOf } from './documents.js';

const RANK = { error: 0, warning: 1, note: 2 };

/** All faults, worst first. `on` is today for the checks that ask for it: the last day of the book where left out. */
export function audit(book, { on = book.lastDay } = {}) {
    const out = [], say = (fault, severity, what, item = null) => out.push({ fault, severity, what, line: (item && (item.line || (item.from && item.from.line))) || null, item }), entries = book.entries, cash = (v, c) => book.money(v, c);

    for (const p of book.problems) { const what = p.item ? `${nameOf(p.item)}: ${p.what}` : `Line ${p.line}: ${p.what}`; say(/does not balance/.test(p.what) ? 'unbalanced' : p.unread ? 'unread' : 'unusable', 'error', what, p.item || { line: p.line }); }
    for (const a of book.assertions()) if (!a.ok) say('balance', 'error', `${a.item.account} should hold ${cash(a.said, a.item.currency)} at the end of ${a.item.date} and holds ${cash(a.have, a.item.currency)}, ${cash(Math.abs(a.have - a.said), a.item.currency)} too ${a.have > a.said ? 'much' : 'little'}${sinceWhen(book, a)}.`, a.item);
    closedPeriods(book, entries, say);
    numbers(book, say);
    documents(book, say, on, cash);
    twins(book, entries, say, cash);
    taxSums(book, entries, say, cash);
    round(book, entries, say, cash);

    for (const e of entries) {
        if (e.flag === '!') say('in-question', 'warning', `${nameOf(e)} is still in question (it is marked with !).`, e);
        if (e.date > on) say('future', 'note', `${nameOf(e)} is dated after ${on}.`, e);
    }
    below(book, entries, say, cash);
    rates(book, entries, say, on, cash);
    out.sort((a, b) => RANK[a.severity] - RANK[b.severity] || (a.line || 0) - (b.line || 0));
    out.ok = !out.some((f) => f.severity === 'error');
    Object.defineProperty(out, 'text', { get: () => (out.length ? out.map((f) => `${f.severity}: ${f.what}`).join('\n') : `Nothing was found in ${count(entries.length, 'entry', 'entries')}.`) });
    return out;
}

/** For a balance that is off: whether one entry since the last good one is just the difference. */
function sinceWhen(book, a) {
    const good = book.assertions().filter((b) => b.ok && b.item.account === a.item.account && b.item.currency === a.item.currency && b.item.date < a.item.date).pop(), off = a.have - a.said;
    const mine = book.entries.filter((e) => e.date <= a.item.date && (!good || e.date > good.item.date)).map((e) => ({ e, v: sum(e.postings.filter((p) => p.account === a.item.account && p.currency === a.item.currency), (p) => p.amount) })).filter((x) => x.v), one = mine.filter((x) => x.v === off || x.v * 2 === off);
    return `${good ? `; it was right on ${good.item.date}` : ''}${one.length === 1 ? `. ${nameOf(one[0].e)} is ${one[0].v === off ? 'just that much: is it there twice, or not of this account?' : 'half of that: does it go the other way?'}` : ''}`.replace(/\?$/, '? Look there');
}

/** Entries that are not what they were when their period was closed. */
function closedPeriods(book, entries, say) {
    let last = '';
    for (const c of book.closes) {
        const left = new Map();
        for (const m of c.marks) left.set(m, (left.get(m) || 0) + 1);
        for (const e of entries.filter((x) => x.date > last && x.date <= c.date)) {
            const m = book.mark(e), n = left.get(m) || 0;
            if (n) left.set(m, n - 1); else say('closed', 'error', `${nameOf(e)} was added or changed after the book was closed to ${c.date}.`, e);
        }
        const gone = sum([...left.values()]);
        if (gone) say('closed', 'error', `${count(gone, 'entry', 'entries')} there when the book was closed to ${c.date} ${gone === 1 ? 'is' : 'are'} gone or changed.`, c);
        last = c.date;
    }
}

/** Our numbers: gaps, doubles, and days that go back. */
function numbers(book, say) {
    for (const [series, list] of seriesOf(book)) {
        list.forEach((x, i) => {
            const b = list[i - 1];
            if (!b) return;
            const name = (n) => series + String(n).padStart(b.width, '0');
            if (x.n === b.n) say('number-twice', 'error', `Two documents have the number ${x.doc.number}: ${nameOf(b.doc)} and ${nameOf(x.doc)}.`, x.doc);
            else if (x.n > b.n + 1) say('number-gap', 'error', `${x.n === b.n + 2 ? `Number ${name(b.n + 1)} is` : `Numbers ${name(b.n + 1)} to ${name(x.n - 1)} are`} missing between ${b.doc.number} of ${b.doc.date} and ${x.doc.number} of ${x.doc.date}.`, x.doc);
            if (x.n > b.n && x.doc.date < b.doc.date) say('number-order', 'warning', `${x.doc.number} is dated ${x.doc.date}, before ${b.doc.number} of ${b.doc.date}.`, x.doc);
        });
        if (list[0].n > 1) say('number-gap', 'note', `The numbers ${series ? `beginning with ${series}` : 'of invoices'} start at ${list[0].doc.number}; if there were earlier ones, they are not in this book.`, list[0].doc);
    }
}

/** Bills there twice, sums that are not the paper's, payments that fit nothing, what is long overdue. */
function documents(book, say, on, cash) {
    const good = book.documents.filter((d) => !(d.faults && d.faults.length)), T = new Map(good.map((d) => [d, totalsOf(book, d)])), bills = good.filter((d) => !isSale(d)), plainNumber = (n) => simple(n).replace(/ /g, '').replace(/^0+/, '');
    bills.forEach((b, j) => {
        for (const a of bills.slice(0, j)) {
            if (a.kind !== b.kind || simple(a.party) !== simple(b.party)) continue;
            const same = T.get(a).total === T.get(b).total && T.get(a).currency === T.get(b).currency, sum_ = cash(T.get(b).total, T.get(b).currency);
            if (plainNumber(a.number) === plainNumber(b.number)) say('bill-twice', 'error', `${nameOf(b)} has the number of ${nameOf(a)}${same ? ` and the same sum of ${sum_}` : ''}; it is probably the same bill.`, b);
            else if (same && Math.abs(daysBetween(a.date, b.date)) <= 10) say('bill-twice', 'warning', `${nameOf(b)} is for ${sum_}, as is ${nameOf(a)}, ${count(Math.abs(daysBetween(a.date, b.date)), 'day')} apart; are they one bill?`, b);
        }
    });
    for (const d of good) {
        const t = T.get(d), said = (k) => { try { return d.meta[k] === undefined ? null : amountOf(d.meta[k], t.currency, book.units); } catch (e) { if (!(e instanceof LedgerError)) throw e; say('unusable', 'warning', `${nameOf(d)} says "${k}: ${d.meta[k]}", which is not an amount.`, d); return null; } };
        const total = said('total'), tax = said('tax');
        if (total !== null && total !== t.total) say('document-sum', 'error', `${nameOf(d)} is for ${cash(total, t.currency)} on paper, and its lines come to ${cash(t.total, t.currency)}.`, d);
        if (tax !== null && tax !== t.tax) say('tax-sum', 'error', `${nameOf(d)} has ${cash(tax, t.currency)} of tax on paper, and ${listed(t.groups.filter((g) => g.name).map((g) => `${g.rate}% of ${plain(g.base, t.currency, book.units)}`)) || 'no tax'} makes ${cash(t.tax, t.currency)}${t.byLine ? '' : byLine(book, d, tax) ? '. Rounded line by line it agrees; write "rounding: line"' : ''}.`, d);
        if (d.meta.due && d.meta.due < d.date) say('due', 'warning', `${nameOf(d)} is due on ${d.meta.due}, before its own day.`, d);
        const s = statusOf(book, d);
        if (s.open < 0) say('overpaid', 'warning', `${nameOf(d)} is paid ${cash(-s.open, t.currency)} too much.`, d);
        if (isCredit(d) && !d.meta.for) say('credit', 'note', `${nameOf(d)} does not say which document it is for.`, d);
    }
    for (const l of settlements(book).loose) say('payment', 'error', `${nameOf(l.by)} ${l.by.kind === 'entry' ? 'pays' : 'is for'} '${l.key}', and ${book.documents.some((d) => d.number === l.key) ? 'more than one document has that number; put the name and a / before it' : 'there is no such document'}.`, l.by);
    for (const s of openDocuments(book, { on })) if (s.days > 90 && s.open > 0) say('overdue', 'note', s.sentence, s.doc);
    // What moves an account of open documents without saying what it settles.
    const accounts = new Set(good.map((d) => owedOn(book, d)));
    for (const e of book.entries) if (!e.from && !paysOf(e).length) { const p = e.postings.find((x) => accounts.has(x.account)); if (p && !e.postings.some((x) => rootOf(x.account) === 'Equity')) say('payment', 'warning', `${nameOf(e)} books ${cash(p.amount, p.currency)} on ${p.account} and does not say what it pays; write "pays: " and the number.`, e); }
}
const byLine = (book, d, tax) => totalsOf(book, { ...d, meta: { ...d.meta, rounding: 'line' } }).tax === tax;

/** The same payment twice within three days, when it is not one of a kind that comes often. */
function twins(book, entries, say, cash) {
    const by = new Map();
    for (const e of entries) {
        if (e.from) continue;
        const k = `${simple(e.payee)}|${e.postings.map((p) => `${p.account} ${p.amount} ${p.currency}`).sort().join('|')}`, l = by.get(k) || [], b = l[l.length - 1];
        // Two lines of the bank are two payments, however alike.
        if (b && e.payee && daysBetween(b.date, e.date) <= 3 && !(e.meta.bank && b.meta.bank) && l.length < 6) say('entry-twice', 'warning', `${nameOf(e)} is the same as ${nameOf(b)}, for ${cash(Math.max(...e.postings.map((p) => p.amount)), e.postings[0].currency)}; was it booked twice?`, e);
        by.set(k, [...l, e]);
    }
}

/** What is booked on the accounts of tax beside documents: entries whose tax is not a rate's of their own cost. */
function taxSums(book, entries, say, cash) {
    const rates = new Map();
    for (const t of book.taxes) for (const a of [t.meta.sales, t.meta.purchases]) if (a) rates.set(a, [...(rates.get(a) || []), t]);
    for (const e of entries) {
        if (e.from) continue;
        const tax = e.postings.filter((p) => rates.has(p.account)), base = e.postings.filter((p) => ['Income', 'Expenses'].includes(rootOf(p.account)));
        // A payment to the tax office has no cost beside it.
        if (!tax.length || !base.length) continue;
        const net = sum(base, (p) => book.booked(p, e.date)), v = sum(tax, (p) => book.booked(p, e.date)), known = [...new Set(tax.flatMap((p) => rates.get(p.account)))], each = known.map((t) => percentOf(net, t.rate));
        // One unit off is a matter of rounding; several rates in one entry lie between the least and the most.
        const alone = each.some((x) => Math.abs(x - v) <= 1), between = base.length > 1 && Math.abs(v) <= Math.max(...each.map(Math.abs)) && Math.sign(v) === Math.sign(net);
        if (!alone && !between) say('tax-sum', 'error', `${nameOf(e)} has ${cash(Math.abs(v))} of tax on ${cash(Math.abs(net))}; ${listed(known.map((t, i) => `${t.rate}% is ${cash(Math.abs(each[i]))}`))}.`, e);
    }
}

/** Whole hundreds where sums are otherwise never round: estimates, or money moved for another reason. */
function round(book, entries, say, cash) {
    const unit = 100 * 10 ** book.digits(book.currency), list = [];
    for (const e of entries) if (!e.from && !(e.meta.pays)) for (const p of e.postings) if (rootOf(p.account) === 'Expenses' && p.currency === book.currency && p.amount > 0) list.push({ e, p, round: p.amount % unit === 0 });
    const by = new Map();
    for (const x of list) { if (!by.has(x.p.account)) by.set(x.p.account, []); by.get(x.p.account).push(x); }
    for (const [account, l] of by) {
        const odd = l.filter((x) => x.round), big = sum(l, (x) => x.p.amount) / l.length;
        // Rent is round every month and says nothing; one round sum among ten that are not does.
        if (l.length < 6 || odd.length * 5 > l.length) continue;
        for (const x of odd) if (x.p.amount >= 5 * unit || x.p.amount > 3 * big) say('round', 'note', `${nameOf(x.e)} books just ${cash(x.p.amount)} on ${account}, where ${l.length - odd.length} of ${l.length} sums are not round. Is there a receipt?`, x.e);
    }
}

/** Cash and stock that would have been less than nothing. */
function below(book, entries, say, cash) {
    const have = new Map(), told = new Set();
    let day = '';
    const look = () => {
        for (const [k, o] of have) {
            const bad = o.v < 0;
            if (bad && !told.has(k)) { told.add(k); const till = /^Assets:Cash/.test(o.account); say('below-nothing', till ? 'error' : 'warning', `${o.account} is at ${cash(o.v, o.currency)} at the end of ${day}, after ${nameOf(o.last)}${till ? '; a till cannot hold less than nothing' : ''}.`, o.last); } else if (!bad) told.delete(k);
        }
    };
    for (const e of entries) {
        if (e.date !== day) { if (day) look(); day = e.date; }
        for (const p of e.postings) {
            const a = book.account(p.account);
            // Written-off value stands on accounts below nothing by its nature, as an overdraft agreed on does.
            if (rootOf(p.account) !== 'Assets' || (a && a.meta.below === 'yes') || !(isCash(book, p.account))) continue;
            const k = `${p.account} ${p.currency}`, o = have.get(k) || { account: p.account, currency: p.currency, v: 0, last: null };
            o.v += p.amount; o.last = e; have.set(k, o);
        }
    }
    if (day) look();
}

/** Other currencies valued by rates that are old. */
function rates(book, entries, say, on, cash) {
    const held = new Map();
    for (const e of entries) for (const p of e.postings) if (p.currency !== book.currency && isHeld(p.account) && e.date <= on) held.set(p.currency, (held.get(p.currency) || 0) + p.amount);
    for (const [c, v] of held) {
        if (!v) continue;
        try { const r = book.rateOn(on, c); if (r.date < addDays(on, -31)) say('old-rate', 'warning', `${cash(v, c)} is valued on ${on} at the rate of ${r.date}, ${count(daysBetween(r.date, on), 'day')} old.`); } catch (err) { if (!(err instanceof LedgerError)) throw err; say('no-rate', 'error', err.message); }
    }
}

/** What a payment names, for lists: the documents of an entry. */
export const paidBy = (book, entry) => paysOf(entry).map((s) => findDocument(book, s.key)).filter(Boolean).map(keyOf);
