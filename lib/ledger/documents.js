// lib/ledger/documents.js: invoices, credit notes and bills: what they come to, how they are
// booked, what is still open, and numbers without gaps.
//
//     2026-02-03 invoice 2026-014 Jansen Cycling Club
//         due: 2026-03-05
//         to: Income:Repairs
//         - 2 x 45.00  Full service  tax high  less 10%
//         - 1 x 12.50  Brake cable  tax high  to Income:Parts
//
// `invoice` and `credit` are ours, with numbers in a row; `bill` and `bill-credit` a supplier's,
// with his number. Beside the lines a document may say: due, currency, to (the account of lines
// without one), less (a discount on the whole, '5%' or an amount), prices: with tax,
// rounding: line, account (what is owed on), for (what a credit note is for), order, and of a
// bill `total` and `tax`, as the paper has them, to be checked. A payment is an entry with
// `pays: 2026-014`, or `pays: 2026-014 = 50.00, 2026-015`.

import { LedgerError, addDays, allocate, amountOf, count, day, daysBetween, listed, percentOf, percentWithin, product, sum, whole } from './money.js';

const fail = (s) => { throw new LedgerError(s); };
export const isSale = (doc) => doc.kind === 'invoice' || doc.kind === 'credit';
export const isCredit = (doc) => doc.kind === 'credit' || doc.kind === 'bill-credit';
/** What a document is called where one is paid: its number, a bill's with its party before it. */
export const keyOf = (doc) => (isSale(doc) ? doc.number : `${doc.party}/${doc.number}`);
/** The same for a `pays:` line, where a comma parts one document from the next. */
export const payKey = (doc) => (/[,=]/.test(keyOf(doc)) ? doc.number : keyOf(doc));

/** '10%' or '5.00' of an amount. */
function lessOf(book, said, amount, currency) {
    if (!said) return 0;
    const m = /^([\d.]+)\s*%$/.exec(said);
    return m ? percentOf(amount, m[1]) : book.amount(said, currency);
}

/**
 * What a document comes to, in whole units of its currency:
 * { currency, lines: [{ full, less, amount, share, net, tax, rate, taxName }], discount,
 *   groups: [{ name, rate, base, tax, category, reason }], net, tax, total, rule }.
 * `amount` is a line after its own discount, `share` its part of the document's, `net` what is
 * booked. Quantity times price is rounded once a line; the tax as `rule` says.
 */
export function totalsOf(book, doc) {
    const currency = doc.meta.currency || book.currency, digits = book.digits(currency), within = doc.meta.prices === 'with tax', byLine = doc.meta.rounding === 'line';
    if (!doc.lines.length) fail('It has no lines.');
    if (doc.meta.prices && !within && doc.meta.prices !== 'without tax') fail(`Its prices are '${doc.meta.prices}'; there are "with tax" and "without tax".`);
    if (doc.meta.rounding && !byLine && doc.meta.rounding !== 'total') fail(`Its rounding is '${doc.meta.rounding}'; there are "line" and "total".`);
    const lines = doc.lines.map((l) => {
        const full = product(l.quantity, l.price, digits), less = lessOf(book, l.less, full, currency), t = l.tax ? book.tax(l.tax) : null;
        if (l.tax && !t) fail(`Its line '${l.text}' has the tax '${l.tax}', which the book does not know; write "tax ${l.tax} ...%" with the rate.`);
        return { text: l.text, quantity: l.quantity, unit: l.unit, price: l.price, said: l.less || '', full, less, amount: whole(full - less), taxName: t ? t.name : null, rate: t ? t.rate : '0', to: l.to || doc.meta.to || null };
    });
    const before = sum(lines, (l) => l.amount), discount = lessOf(book, doc.meta.less, before, currency), shares = allocate(discount, lines.map((l) => l.amount));
    lines.forEach((l, i) => { l.share = shares[i]; });
    const groups = new Map();
    for (const l of lines) { if (!groups.has(l.taxName)) groups.set(l.taxName, []); groups.get(l.taxName).push(l); }
    const out = [];
    for (const [name, mine] of groups) {
        const t = name ? book.tax(name) : null, rate = t ? t.rate : '0', after = mine.map((l) => l.amount - l.share), taxOf = within ? percentWithin : percentOf;
        const all = byLine ? null : taxOf(sum(after), rate), each = byLine ? after.map((a) => taxOf(a, rate)) : allocate(all, after);
        mine.forEach((l, i) => { l.tax = each[i]; l.net = within ? after[i] - each[i] : after[i]; });
        out.push({ name, rate, base: sum(mine, (l) => l.net), tax: sum(each), share: sum(mine, (l) => l.share), category: (t && t.meta.category) || (name ? 'S' : 'O'), reason: (t && t.meta.reason) || '' });
    }
    const net = sum(out, (g) => g.base), tax = sum(out, (g) => g.tax);
    const rule = `Tax is ${within ? 'taken out of prices that have it in them' : 'added'} ${byLine ? 'line by line, each rounded' : 'on the sum of each rate, rounded once'}, halves up.`;
    return { currency, within, byLine, lines, before, discount, groups: out, net, tax, total: whole(net + tax), rule };
}

/** The account a document is owed on. */
export function owedOn(book, doc) {
    if (doc.meta.account) return doc.meta.account;
    const kind = isSale(doc) ? 'invoices' : 'bills', a = book.accounts.find((x) => x.meta.for === kind), usual = isSale(doc) ? 'Assets:Receivable' : 'Liabilities:Payable';
    if (a) return a.name;
    return book.account(usual) ? usual : fail(`There is no account for ${kind}; declare "account ${usual}", or say "for: ${kind}" under the one that is.`);
}

/** The entry a document is booked by. A tax without an account to reclaim it on stays in the cost. */
export function entryOf(book, doc) {
    const t = totalsOf(book, doc), sale = isSale(doc), s = (sale ? 1 : -1) * (isCredit(doc) ? -1 : 1), to = new Map(), on = owedOn(book, doc);
    const put = (account, amount) => { if (!book.account(account)) fail(`The account ${account} is not declared; write "account ${account}".`); to.set(account, whole((to.get(account) || 0) + amount)); };
    put(on, s * t.total);
    for (const l of t.lines) {
        if (!l.to) fail(`Its line '${l.text}' does not say which account it goes to; write "to ${sale ? 'Income' : 'Expenses'}:..." on it, or "to: ..." for all lines.`);
        const tax = l.taxName && book.tax(l.taxName), account = tax && (sale ? tax.meta.sales : tax.meta.purchases);
        if (sale && l.tax && !account) fail(`The tax ${l.taxName} does not say where it is owed; write "sales: Liabilities:..." under it.`);
        put(l.to, -s * (l.net + (account ? 0 : l.tax)));
        if (account && l.tax) put(account, -s * l.tax);
    }
    const postings = [...to].filter(([a, v]) => v || a === on).map(([account, amount]) => ({ account, amount, currency: t.currency, price: null, note: '' }));
    return { kind: 'entry', from: doc, date: doc.date, flag: '*', payee: doc.party, note: `${doc.kind.replace('-', ' ')} ${doc.number}`, meta: {}, postings, line: doc.line, faults: [], totals: t };
}

// ---- what is open ---------------------------------------------------------------------------

/** The document a key means: a number, or 'Party/number'. Null when none or several have it. */
export function findDocument(book, key) {
    const k = String(key).trim(), all = book.documents, exact = all.filter((d) => keyOf(d) === k), some = exact.length ? exact : all.filter((d) => d.number === k);
    return some.length === 1 ? some[0] : null;
}

/** `pays:` as [{ key, amount | null }]. */
export const paysOf = (entry) => String((entry.meta && entry.meta.pays) || '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => { const m = /^(.*?)\s*=\s*([\d.,]+)$/.exec(s); return m ? { key: m[1], amount: m[2] } : { key: s, amount: null }; });

/** Map(document -> [{ date, amount, by }]) of all payments and credits, and `loose`: payments that name no document there is. */
export function settlements(book) {
    if (book._settled) return book._settled;
    const by = new Map(book.documents.map((d) => [d, []])), loose = [], whole_ = new Map();
    const total = (d) => { if (!whole_.has(d)) whole_.set(d, d.faults && d.faults.length ? 0 : totalsOf(book, d).total); return whole_.get(d); };
    const left = (d) => total(d) - sum(by.get(d), (x) => x.amount);
    book.entries; // finds the documents that cannot be worked out
    for (const d of book.documents) {
        if (!isCredit(d) || !d.meta.for || (d.faults && d.faults.length)) continue;
        const of = findDocument(book, isSale(d) ? d.meta.for : `${d.party}/${d.meta.for}`) || findDocument(book, d.meta.for);
        if (!of || isCredit(of)) { loose.push({ key: d.meta.for, by: d }); continue; }
        const amount = Math.min(total(d), left(of));
        by.get(of).push({ date: d.date, amount, by: d }); by.get(d).push({ date: d.date, amount, by: of });
    }
    for (const e of book.entries) {
        const said = paysOf(e);
        if (!said.length) continue;
        const docs = said.map((s) => ({ ...s, doc: findDocument(book, s.key) }));
        for (const s of docs) if (!s.doc) loose.push({ key: s.key, by: e });
        // Each account's money goes to its documents in the order they are named; the last takes what is over.
        const rest = new Map(), good = docs.filter((s) => s.doc && !(s.doc.faults && s.doc.faults.length));
        good.forEach((s) => {
            const on = owedOn(book, s.doc), cur = s.doc.meta.currency || book.currency, k = `${on} ${cur}`, sign = (isSale(s.doc) ? -1 : 1) * (isCredit(s.doc) ? -1 : 1);
            if (!rest.has(k)) rest.set(k, sum(e.postings.filter((p) => p.account === on && p.currency === cur), (p) => p.amount));
            s.k = k; s.sign = sign; s.cur = cur;
        });
        good.forEach((s, i) => {
            const have = rest.get(s.k) * s.sign, last = !good.slice(i + 1).some((o) => o.k === s.k), amount = s.amount ? amountOf(s.amount, s.cur, book.units) : last ? have : Math.min(have, left(s.doc));
            rest.set(s.k, rest.get(s.k) - amount * s.sign);
            by.get(s.doc).push({ date: e.date, amount, by: e });
        });
    }
    return (book._settled = { by, loose });
}

/** How a document stands at a day's end: { doc, total, paid, open, due, days, state, sentence }. `days` is how long it is overdue. */
export function statusOf(book, doc, on = '9999') {
    const t = totalsOf(book, doc), said = settlements(book).by.get(doc).filter((s) => s.date <= on), paid = sum(said, (s) => s.amount), open = t.total - paid, due = doc.meta.due || doc.date, days = on === '9999' ? 0 : daysBetween(due, on);
    const state = open === 0 ? 'settled' : open < 0 ? 'overpaid' : days > 0 ? 'overdue' : paid ? 'part paid' : 'open', m = (v) => book.money(v, t.currency);
    const sentence = `${keyOf(doc)} of ${m(t.total)} is ${state === 'settled' ? 'settled' : state === 'overpaid' ? `paid ${m(-open)} too much` : `open for ${m(open)}${paid ? ` after ${m(paid)}` : ''}, due ${due}${days > 0 ? `, ${count(days, 'day')} ago` : ''}`}.`;
    return { doc, currency: t.currency, total: t.total, paid, open, due, days: Math.max(0, days), state, by: said, sentence };
}

/** Documents still open at a day's end, `side` 'sales' or 'purchases', the longest due first. */
export function openDocuments(book, { on = '9999', side } = {}) {
    book.entries;
    return book.documents.filter((d) => d.date <= on && !(d.faults && d.faults.length) && (!side || isSale(d) === (side === 'sales'))).map((d) => statusOf(book, d, on)).filter((s) => s.open).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
}

// ---- numbers --------------------------------------------------------------------------------

/** '2026-014' as { series: '2026-', n: 14, width: 3 }; null where it does not end in digits. */
export function numberOf(text) { const m = /^(.*?)(\d+)$/.exec(text); return m ? { series: m[1], n: +m[2], width: m[2].length } : null; }

/** Our invoices and credit notes by series: Map(series -> [{ doc, n, width }]), in the order of their numbers. */
export function seriesOf(book) {
    const out = new Map();
    for (const d of book.documents.filter(isSale)) { const k = numberOf(d.number); if (!k) continue; if (!out.has(k.series)) out.set(k.series, []); out.get(k.series).push({ doc: d, ...k }); }
    for (const l of out.values()) l.sort((a, b) => a.n - b.n);
    return out;
}

/** The next number for a day, as the book's `numbers {year}-###` says; without that line, as '2026-001'. */
export function nextNumber(book, date) {
    const said = (book.head.numbers || '{year}-###').replace('{year}', date.slice(0, 4)).replace('{month}', date.slice(5, 7)), m = /^([^#]*)(#+)$/.exec(said);
    if (!m) fail(`The book's numbers are '${book.head.numbers}'; write "numbers {year}-###", the places of the number last.`);
    const had = seriesOf(book).get(m[1]) || [], last = had[had.length - 1];
    return { number: m[1] + String((last ? last.n : 0) + 1).padStart(m[2].length, '0'), last: last ? last.doc : null };
}

/**
 * Writes an invoice, or with `credit: true` a credit note, under the next number:
 * issue(book, { date, party, days: 30, meta, lines: [{ quantity, unit, price, text, tax, less, to }] }).
 * It may not be dated before the one with the number before it.
 */
export function issue(book, { date, party, days = null, credit = false, meta = {}, lines }) {
    const { number, last } = nextNumber(book, day(date));
    if (last && last.date > date) fail(`Number ${number} would be dated ${date}, before ${last.number} of ${last.date}. Numbers follow the days.`);
    return putDocument(book, { kind: credit ? 'credit' : 'invoice', date, number, party, meta: { ...(days === null ? {} : { due: addDays(date, days) }), ...meta }, lines });
}

/** A credit note for all of an invoice, or for the lines given. */
export function creditFor(book, invoice, date, lines = invoice.lines) {
    const { due, total, ...meta } = invoice.meta;
    return issue(book, { date, party: invoice.party, credit: true, meta: { ...meta, for: invoice.number }, lines });
}

/** Puts in a document that has its number: a supplier's bill, or one of ours made elsewhere. */
export function putDocument(book, { kind, date, number, party, meta = {}, lines }) {
    day(date);
    if (/\s/.test(number)) fail(`The number '${number}' has a space in it; write it without.`);
    if (date <= book.closedTo) fail(`${number} is dated ${date}, and the book is closed to ${book.closedTo}.`);
    const twin = book.documents.find((d) => isSale(d) === (kind === 'invoice' || kind === 'credit') && d.number === number && (kind === 'invoice' || kind === 'credit' || d.party === party));
    if (twin) fail(`${keyOf(twin)} is in the book already, dated ${twin.date}.`);
    const doc = { kind, date, number: String(number), party, meta: { ...meta }, lines: lines.map((l) => ({ unit: '', ...l, quantity: String(l.quantity ?? 1), price: String(l.price) })) };
    entryOf(book, doc); // throws what is wrong with it before it is in
    return book._put(doc);
}

/** Books a payment of one or more documents: pay(book, { date, account, amount, documents: ['2026-014'] }). */
export function pay(book, { date, account, amount, documents, note = '', meta = {} }) {
    const docs = documents.map((k) => findDocument(book, k) || fail(`There is no one document '${k}'.`)), first = docs[0], currency = first.meta.currency || book.currency, on = owedOn(book, first);
    if (docs.some((d) => owedOn(book, d) !== on || (d.meta.currency || book.currency) !== currency)) fail(`${listed(docs.map(keyOf))} are not owed on one account in one currency; book them one by one.`);
    const open = sum(docs, (d) => statusOf(book, d).open * (isCredit(d) ? -1 : 1)), v = amount === undefined ? open : book.amount(amount, currency), s = isSale(first) ? 1 : -1;
    return book.add({ date, payee: first.party, note, meta: { pays: docs.map(payKey).join(', '), ...meta }, postings: [[account, s * v, currency], [on, -s * v, currency]] });
}
