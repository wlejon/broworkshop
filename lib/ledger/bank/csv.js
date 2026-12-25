// lib/ledger/bank/csv.js: a bank's CSV of any shape. Columns are found by what they hold,
// their titles only decide between columns that hold the same. What the data leave open (is
// 03/04 in March or April?) is a question in `questions`, and no line is given until it is
// answered: readCsv(text, { answers: { days: 'dmy' } }).

import { LedgerError, digitsOf, fraction, isDay, isoOf, listed, power, simple, whole } from '../money.js';

const MONTHS = { jan: 1, feb: 2, mar: 3, mrt: 3, mrz: 3, apr: 4, may: 5, mai: 5, mei: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, dez: 12 };
const ORDERS = { dmy: 'the day first', mdy: 'the month first', ymd: 'the year first' };
const TITLES = {
    date: /\b(book|booking|posting|posted|transaction|datum|date|buchung|buchungstag|boekdatum|fecha|data)\b/, valued: /\b(value|valuta|rente|wert|wertstellung)/,
    amount: /\b(amount|bedrag|betrag|montant|importe|umsatz|importo|sum)\b/, balance: /\b(balance|saldo|solde|kontostand)\b/,
    out: /\b(debit|withdrawal|withdrawals|paid out|money out|soll|af|debet|debe|spent|out)\b/, in: /\b(credit|deposit|deposits|paid in|money in|haben|bij|haber|received|in)\b/,
    payee: /\b(payee|name|naam|counterparty|merchant|beneficiary|empfanger|auftraggeber|begunstigter|tegenpartij|contact)\b/, text: /\b(description|memo|details|omschrijving|mededelingen|verwendungszweck|narrative|reference text|purpose|libelle|concepto|buchungstext)\b/,
    ref: /\b(id|reference|ref|referentie|transaction number|volgnr|fitid|referenz|kundenreferenz)\b/, account: /\b(iban|account|rekening|konto|kontonummer|compte|cuenta)\b/, currency: /\b(currency|munt|muntsoort|wahrung|devise|valuta)\b/,
};

/** Rows of fields, quotes undone. */
function rowsOf(text, by) {
    const rows = [];
    let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) { if (c !== '"') f += c; else if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else if (c === '"' && !f.trim()) { q = true; f = ''; } else if (c === by) { row.push(f.trim()); f = ''; } else if (c === '\n') { row.push(f.trim()); rows.push(row); row = []; f = ''; } else if (c !== '\r') f += c;
    }
    if (f || row.length) { row.push(f.trim()); rows.push(row); }
    return rows.filter((r) => r.some(Boolean));
}

/** The delimiter that parts most rows into the same number of fields. */
function delimiterOf(text) {
    let best = null;
    for (const by of [';', '\t', ',', '|']) {
        const n = new Map(), rows = rowsOf(text.slice(0, 20000), by);
        for (const r of rows) n.set(r.length, (n.get(r.length) || 0) + 1);
        const [width, times] = [...n].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] || [1, 0];
        if (width > 1 && (!best || times * Math.min(width, 6) > best.score)) best = { by, score: times * Math.min(width, 6) };
    }
    return best && best.by;
}

/** The numbers a date is written by, and which orders they allow; null for no date. */
function dateParts(s) {
    let m = /^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})(?:[T ].*)?$/.exec(s);
    if (m && isDay(`${m[1]}-${m[2]}-${m[3]}`)) return { ymd: `${m[1]}-${m[2]}-${m[3]}` };
    m = /^(\d{1,2})[-/. ]+([A-Za-z]{3})[a-z]*\.?[-/. ,]+(\d{2}|\d{4})(?:[T ].*)?$/.exec(s) || null;
    if (m && MONTHS[m[2].toLowerCase()]) { const d = isoOf(yearIn(m[3]), MONTHS[m[2].toLowerCase()], +m[1]); return isDay(d) ? { ymd: d } : null; }
    m = /^([A-Za-z]{3})[a-z]*\.? +(\d{1,2}),? +(\d{4})$/.exec(s);
    if (m && MONTHS[m[1].toLowerCase()]) { const d = isoOf(+m[3], MONTHS[m[1].toLowerCase()], +m[2]); return isDay(d) ? { ymd: d } : null; }
    m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:[T ].*)?$/.exec(s);
    if (!m) return null;
    const out = {}, dmy = isoOf(yearIn(m[3]), +m[2], +m[1]), mdy = isoOf(yearIn(m[3]), +m[1], +m[2]);
    if (isDay(dmy)) out.dmy = dmy;
    if (isDay(mdy)) out.mdy = mdy;
    return out.dmy || out.mdy ? out : null;
}
const yearIn = (s) => (s.length === 2 ? 2000 + +s : +s);

const SIGNS = /[€$£¥]|\b[A-Z]{3}\b|\b(CR|DR)\b/g;
/** '1.204,50-', '(12.00)', 'EUR 5' as { neg, digits, marks }; null for no amount. */
function numberParts(s) {
    const t = s.replace(/[\u2212\u2013]/g, '-').trim(), dr = /\bDR\b/.test(t), body = t.replace(SIGNS, '').replace(/[\s\u00a0\u202f']/g, ''), m = /^([+-]?)(\(?)([\d.,]*\d)(\)?)([+-]?)$/.exec(body);
    if (!m || /^\d{10,}$/.test(m[3])) return null;
    return { neg: dr || m[1] === '-' || m[2] === '(' || m[5] === '-', body: m[3] };
}
/** What stands before the cents in a list of numbers: '.', ',' or null where nothing says. */
function pointOf(bodies) {
    const votes = { '.': 0, ',': 0 };
    let unsure = false;
    for (const b of bodies) {
        const dot = b.lastIndexOf('.'), comma = b.lastIndexOf(',');
        if (dot >= 0 && comma >= 0) votes[dot > comma ? '.' : ',']++;
        else if (dot >= 0 || comma >= 0) { const c = dot >= 0 ? '.' : ',', n = b.split(c).length - 1, tail = b.length - b.lastIndexOf(c) - 1; if (n > 1) votes[c === '.' ? ',' : '.']++; else if (tail !== 3) votes[c]++; else unsure = true; }
    }
    if (votes['.'] && votes[',']) return { mixed: true };
    return { point: votes['.'] ? '.' : votes[','] ? ',' : null, unsure };
}
function valueOf(p, point, currency, declared) {
    if (!p) return null;
    const s = point === ',' ? p.body.replace(/\./g, '').replace(',', '.') : p.body.replace(/,/g, ''), [n, d] = fraction(s), up = n * power(digitsOf(currency, declared));
    if (up % d !== 0n) throw new LedgerError(`${p.body} has more digits after the point than ${currency} has.`);
    return whole(p.neg ? -(up / d) : up / d);
}

/** Whether a number is an IBAN by its check digits. */
export function isIban(s) {
    const t = String(s || '').replace(/\s/g, '').toUpperCase();
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(t)) return false;
    let r = 0;
    for (const c of t.slice(4) + t.slice(0, 4)) for (const d of String(parseInt(c, 36))) r = (r * 10 + +d) % 97;
    return r === 1;
}

const IN = /^(c|cr|credit|bij|haben|h|in|\+|deposit|cre)$/i, OUT = /^(d|dr|debit|debet|af|soll|s|out|-|withdrawal|deb)$/i;

/**
 * readCsv(text, { currency, units, account, answers }) as { ..., columns, how, questions }.
 * `answers` may have: days ('dmy' or 'mdy'), point ('.' or ','), amount, balance, date, payee
 * (each a column's title or its place from 1), sign ('in' or 'out': what amounts without a sign are),
 * currency. `instead` is a currency { currency, why } for a file that names none, or several to ask
 * about, { among: ['EUR', 'CHF'] }.
 */
export function readCsv(text, { currency, instead = null, units, account: mine, answers = {} } = {}) {
    const told = currency || answers.currency, by = delimiterOf(text), how = [], questions = [], st = { format: 'CSV', account: mine || '', currency: told || '', from: null, to: null, opening: null, closing: null, lines: [], problems: [], questions, how };
    if (!by) throw new LedgerError('This is no table: no character parts its lines into the same columns.');
    const all = rowsOf(text, by), isDate = (s) => !!dateParts(s), isRow = (r) => r.some(isDate) && r.some((s) => !isDate(s) && numberParts(s));
    const widths = new Map();
    for (const r of all.filter(isRow)) widths.set(r.length, (widths.get(r.length) || 0) + 1);
    if (!widths.size) throw new LedgerError('No line of this table has both a day and an amount.');
    const width = [...widths].sort((a, b) => b[1] - a[1])[0][0], first = all.findIndex((r) => r.length === width && isRow(r)), rows = all.filter((r, i) => i >= first && isRow(r) && Math.abs(r.length - width) <= 1), left = all.length - first - rows.length;
    let titles = first > 0 && all[first - 1].length >= width - 1 && !all[first - 1].some((s) => isDate(s) || (numberParts(s) && /\d/.test(s))) ? all[first - 1] : [];
    if (left > 0) how.push(`${left} rows below the title have no day or no amount and were left out.`);
    titles = Array.from({ length: width }, (_, i) => titles[i] || '');
    const said = (i) => (titles[i] ? `'${titles[i]}'` : `column ${i + 1}`), says = (i, k) => TITLES[k].test(simple(titles[i])), cells = (i) => rows.map((r) => r[i] || ''), places = titles.map((_, i) => i);
    const chosen = (k) => { const v = answers[k]; if (v === undefined) return -1; const i = typeof v === 'number' ? v - 1 : titles.findIndex((t) => simple(t) === simple(v)); if (i < 0 || i >= width) throw new LedgerError(`There is no column '${v}'; there are ${listed(places.map(said), 30)}.`); return i; };
    const ask = (id, question, options) => questions.push({ id, question, options });

    // ---- what each column holds
    const filled = (i) => cells(i).filter(Boolean), dates = places.filter((i) => filled(i).length >= rows.length * 0.9 && filled(i).every(isDate));
    const numeric = places.filter((i) => !dates.includes(i) && filled(i).length && filled(i).every((s) => numberParts(s) !== null)), texts = places.filter((i) => !dates.includes(i) && !numeric.includes(i) && filled(i).length);
    if (!dates.length || !numeric.length) throw new LedgerError(`No column holds ${dates.length ? 'amounts' : 'days'} all the way down; there are ${listed(places.map(said), 30)}.`);

    // ---- days
    let dateAt = chosen('date');
    if (dateAt < 0) { dateAt = dates.find((i) => says(i, 'date') && !says(i, 'valued')) ?? dates.find((i) => !says(i, 'valued')) ?? dates[0]; if (dates.length > 1) how.push(`The day is ${said(dateAt)}, not ${listed(dates.filter((i) => i !== dateAt).map(said))}, which ${dates.length > 2 ? 'are' : 'is'} also of days.`); else how.push(`The day is ${said(dateAt)}.`); }
    const dp = cells(dateAt).map((s) => dateParts(s) || {}), can = (k) => dp.every((p) => p.ymd || p[k]);
    let order = answers.days || null;
    if (!order) {
        if (dp.every((p) => p.ymd)) order = 'ymd';
        else if (can('dmy') !== can('mdy')) { order = can('dmy') ? 'dmy' : 'mdy'; how.push(`Its days are written ${ORDERS[order]}: ${filled(dateAt).find((s) => { const p = dateParts(s); return !p[order === 'dmy' ? 'mdy' : 'dmy']; })} can be no other.`); } else if (!can('dmy')) st.problems.push(`The days in ${said(dateAt)} are written in two orders.`);
        else {
            // Statements go by the days; an order in which they jump about is the wrong one.
            const turns = (k) => { let up = 0, down = 0; for (let j = 1; j < dp.length; j++) { const a = dp[j - 1][k] || dp[j - 1].ymd, b = dp[j][k] || dp[j].ymd; if (b > a) up++; if (b < a) down++; } return Math.min(up, down); }, a = turns('dmy'), b = turns('mdy');
            if (dp.every((p) => (p.dmy || p.ymd) === (p.mdy || p.ymd))) order = 'dmy';
            else if (!a !== !b && dp.length > 3) { order = a ? 'mdy' : 'dmy'; how.push(`Its days are taken with ${ORDERS[order]}: so read they follow one another, and otherwise not.`); } else ask('days', `Is ${filled(dateAt)[0]} in ${said(dateAt)} ${dp[0].dmy} or ${dp[0].mdy}? Nothing in the file says.`, [{ answer: 'dmy', means: dp[0].dmy }, { answer: 'mdy', means: dp[0].mdy }]);
        }
    }

    // ---- currency and decimal point
    const cur = texts.find((i) => filled(i).every((s) => /^[A-Z]{3}$/.test(s)) && (says(i, 'currency') || new Set(filled(i)).size === 1));
    if (cur !== undefined && !told) { const n = new Set(filled(cur)); if (n.size === 1) { st.currency = [...n][0]; how.push(`The currency is ${st.currency}, by ${said(cur)}.`); } }
    if (!st.currency && cur === undefined && instead && instead.among) { ask('currency', `The file does not say its currency, and the book has cash in ${listed(instead.among)}. Which is it?`, instead.among.map((c) => ({ answer: c, means: c }))); return st; }
    if (!st.currency && cur === undefined && instead) { st.currency = instead.currency; how.push(`The file does not say its currency; it is ${instead.currency}, ${instead.why}.`); }
    if (!st.currency && cur === undefined) throw new LedgerError('The file does not say its currency; give it as { currency: "EUR" }.');
    const parsed = numeric.map((i) => cells(i).map((s) => (s ? numberParts(s) : null))), bodies = parsed.flatMap((l) => l.filter(Boolean).map((p) => p.body)), p = pointOf(bodies);
    let point = answers.point || p.point;
    if (p.mixed && !answers.point) ask('point', 'Some numbers have a point before the cents and some a comma. Which is it?', [{ answer: '.', means: '1,204.50' }, { answer: ',', means: '1.204,50' }]);
    else if (!point) { if (p.unsure) { const b = bodies.find((x) => /[.,]\d{3}$/.test(x)); ask('point', `Is ${b} more than a thousand, or a number with three digits after the point?`, [{ answer: b.includes('.') ? ',' : '.', means: 'more than a thousand' }, { answer: b.includes('.') ? '.' : ',', means: 'three digits after the point' }]); } else point = '.'; }
    if (questions.some((q) => q.id === 'point')) return st;
    const currencyAt = (j) => (cur !== undefined && rows[j][cur]) || st.currency, V = parsed.map((l) => l.map((x, j) => valueOf(x, point, currencyAt(j), units))), num = (i) => V[numeric.indexOf(i)];

    // ---- which numbers are the amounts
    const signAt = texts.find((i) => filled(i).length === rows.length && filled(i).every((s) => IN.test(s) || OUT.test(s)));
    let amountAt = chosen('amount'), balanceAt = chosen('balance'), outAt = -1, inAt = -1, amounts = null, proven = false;
    const signed = (v, j) => (signAt === undefined ? v : OUT.test(rows[j][signAt]) ? -Math.abs(v) : Math.abs(v));
    // A balance proves an amount: every row's balance is the one before it and the row's amount.
    const leads = (a, b) => { let down = 0, up = 0; for (let j = 1; j < a.length; j++) { if (b[j] === null || b[j - 1] === null) return 0; if (b[j] - b[j - 1] === a[j]) down++; if (b[j - 1] - b[j] === a[j - 1]) up++; } const n = a.length - 1; return n < 2 ? 0 : down === n ? 1 : up === n ? -1 : 0; };
    let direction = 0;
    const single = (i) => num(i).map((v, j) => (v === null ? null : signed(v, j)));
    const pairs = numeric.flatMap((a) => numeric.filter((b) => b > a && num(a).every((v, j) => !v !== !num(b)[j] || (!v && !num(b)[j]))).map((b) => [a, b])).filter(([a, b]) => num(a).some(Boolean) && num(b).some(Boolean));
    const joined = (o, i) => num(o).map((v, j) => Math.abs(num(i)[j] || 0) - Math.abs(v || 0));
    const tryProof = (list, i) => { for (const b of balanceAt >= 0 ? [balanceAt] : numeric) { if (i.includes(b)) continue; const d = leads(list, num(b)); if (d) { direction = d; balanceAt = b; amounts = list; proven = true; return true; } } return false; };
    if (amountAt < 0) for (const i of numeric) if (tryProof(single(i), [i])) { amountAt = i; break; }
    if (amountAt < 0 && !proven) for (const [a, b] of pairs) { if (tryProof(joined(a, b), [a, b])) { outAt = a; inAt = b; break; } if (tryProof(joined(b, a), [a, b])) { outAt = b; inAt = a; break; } }
    if (proven) how.push(`${outAt >= 0 ? `Money out is ${said(outAt)} and money in ${said(inAt)}` : `The amount is ${said(amountAt)}`}, and the balance ${said(balanceAt)}: each balance is the one before it and the amount.`);
    else {
        if (balanceAt < 0) balanceAt = numeric.find((i) => says(i, 'balance') && i !== amountAt) ?? -1;
        const rest = numeric.filter((i) => i !== balanceAt && !says(i, 'ref')), pair = pairs.find(([a, b]) => rest.includes(a) && rest.includes(b) && ((says(a, 'out') && says(b, 'in')) || (says(a, 'in') && says(b, 'out'))));
        if (amountAt < 0 && pair) { [outAt, inAt] = says(pair[0], 'out') ? pair : [pair[1], pair[0]]; amounts = joined(outAt, inAt); how.push(`Money out is ${said(outAt)} and money in ${said(inAt)}, by their titles; each row has one of them.`); } else {
            if (amountAt < 0) { const named = rest.filter((i) => says(i, 'amount')); if (rest.length === 1) { [amountAt] = rest; how.push(`The amount is ${said(amountAt)}, the only numbers there are${balanceAt >= 0 ? ' beside the balance' : ''}.`); } else if (named.length === 1) { [amountAt] = named; how.push(`The amount is ${said(amountAt)}, by its title.`); } else ask('amount', `Which column has the amounts: ${listed((rest.length ? rest : numeric).map(said))}?`, (rest.length ? rest : numeric).map((i) => ({ answer: titles[i] || i + 1, means: `such as ${filled(i)[0]}` }))); }
            if (amountAt >= 0) amounts = single(amountAt);
        }
    }
    if (amounts && outAt < 0 && signAt !== undefined) how.push(`Whether money comes or goes is in ${said(signAt)}.`);
    if (amounts && !proven && outAt < 0 && signAt === undefined && amounts.every((v) => v === null || v >= 0)) {
        if (answers.sign) { if (answers.sign === 'out') amounts = amounts.map((v) => (v === null ? null : -v)); } else ask('sign', `All amounts in ${said(amountAt)} are without a sign. Did this money come in or go out?`, [{ answer: 'out', means: 'it was spent' }, { answer: 'in', means: 'it was received' }]);
    } else if (answers.sign === 'out' && amounts && !proven && outAt < 0 && signAt === undefined) amounts = amounts.map((v) => (v === null ? null : -v)); // a card's statement, on which spending is positive

    // ---- who and what for
    const free = texts.filter((i) => i !== cur && i !== signAt), ibans = free.filter((i) => filled(i).length && filled(i).every(isIban)), own = ibans.find((i) => new Set(filled(i)).size === 1 && filled(i).length === rows.length && rows.length > 1), other = ibans.find((i) => i !== own);
    if (own !== undefined && !mine) { st.account = filled(own)[0].replace(/\s/g, ''); how.push(`The account is ${st.account}, the same in every row of ${said(own)}.`); }
    const kinds = (i) => new Set(filled(i)).size, size = (i) => filled(i).reduce((s, x) => s + x.length, 0) / filled(i).length, words = free.filter((i) => !ibans.includes(i));
    const ref = [...words, ...numeric.filter((i) => i !== amountAt && i !== balanceAt && i !== outAt && i !== inAt)].find((i) => says(i, 'ref') && !says(i, 'text') && !says(i, 'payee') && kinds(i) === rows.length && filled(i).every((s) => !/\s/.test(s)));
    const wordy = words.filter((i) => i !== ref && !says(i, 'ref')), payeeAt = chosen('payee') >= 0 ? chosen('payee') : wordy.find((i) => says(i, 'payee')) ?? wordy.find((i) => says(i, 'text')) ?? wordy.slice().sort((a, b) => kinds(b) * size(b) - kinds(a) * size(a))[0], textAt = wordy.find((i) => i !== payeeAt && says(i, 'text')) ?? wordy.filter((i) => i !== payeeAt).sort((a, b) => kinds(b) * size(b) - kinds(a) * size(a))[0];
    if (payeeAt !== undefined) how.push(`Who it is with is ${said(payeeAt)}${says(payeeAt, 'payee') || says(payeeAt, 'text') ? '' : ', the column with the most to say'}${textAt !== undefined ? `, what for ${said(textAt)}` : ''}.`);
    st.columns = { date: dateAt, amount: amountAt, out: outAt, in: inAt, balance: balanceAt, payee: payeeAt ?? -1, text: textAt ?? -1, ref: ref ?? -1, other: other ?? -1 };
    if (questions.length || !amounts || !order) return st;

    rows.forEach((r, j) => {
        if (amounts[j] === null) { st.problems.push(`The row of ${r[dateAt]} has no amount and was left out.`); return; }
        st.lines.push({ date: dp[j].ymd || dp[j][order], amount: amounts[j], currency: currencyAt(j), payee: (payeeAt !== undefined && r[payeeAt]) || (textAt !== undefined && r[textAt]) || '', text: (textAt !== undefined && r[textAt]) || '', ref: (ref !== undefined && r[ref]) || '', other: other !== undefined ? (r[other] || '').replace(/\s/g, '') : '' });
    });
    if (st.lines.some((l) => l.currency !== st.currency) && !st.currency) st.currency = st.lines[0].currency;
    if (balanceAt >= 0 && proven) { const b = num(balanceAt), n = b.length - 1; [st.opening, st.closing] = direction > 0 ? [b[0] - amounts[0], b[n]] : [b[n] - amounts[n], b[0]]; }
    // Always the oldest first.
    const newest = proven ? direction < 0 : st.lines.length > 1 && st.lines[0].date > st.lines[st.lines.length - 1].date;
    if (newest) st.lines.reverse();
    return st;
}
