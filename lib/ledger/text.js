// lib/ledger/text.js: the book as a plain text file, read and written.
//
// A line that starts at the margin begins something; the lines set in under it belong to it.
// Parts that may have spaces in them (an account, a description) are parted by two spaces.
// Comments start with `;` and stay with what follows them.
//
//     title Rosewood Cycles
//     currency EUR
//     tax high 21%
//         sales: Liabilities:VAT
//     account Assets:Bank  EUR
//         iban: NL91ABNA0417164300
//
//     2026-01-05 * City Properties | Rent for January
//         Expenses:Rent    850.00 EUR
//         Assets:Bank     -850.00 EUR
//     2026-01-31 balance Assets:Bank  1,204.50 EUR
//
// What is written is always in one form and in the order of the days, so two versions of a
// book differ only where the books do.

import { LedgerError, amountOf, fraction, isDay, plain } from './money.js';

export const DOCUMENTS = ['invoice', 'credit', 'bill', 'bill-credit'];
const HEADS = ['title', 'currency', 'year', 'numbers'];
const EVERY = ['monthly', 'quarterly', 'yearly', 'once'];
const RANK = { rate: 0, budget: 1, asset: 2, invoice: 3, credit: 3, bill: 3, 'bill-credit': 3, entry: 3, balance: 8, close: 9 };
const parts = (s) => s.trim().split(/\s{2,}|\t+/).filter(Boolean);
const words = (s) => s.trim().split(/\s+/).filter(Boolean);
const bad = (s) => { throw new LedgerError(s); };

// ---- reading ------------------------------------------------------------------------------

/** Lines gathered to blocks: { line, head, rows: [{ line, text }], before }. */
function blocksOf(text) {
    const blocks = [], after = [];
    let notes = [], now = null;
    String(text).replace(/^\ufeff/, '').split(/\r?\n/).forEach((raw, i) => {
        const line = i + 1, s = raw.trimEnd();
        if (!s.trim()) return;
        if (/^\s*;/.test(s)) { (/^\s/.test(s) && now ? now.before : notes).push(s.trim()); return; }
        if (/^\s/.test(s) && now) { now.rows.push({ line, text: s.trim() }); return; }
        now = { line, head: s.trim(), rows: [], before: notes };
        notes = [];
        blocks.push(now);
    });
    after.push(...notes);
    return { blocks, after };
}

/** { head, units, items, problems: [{ line, what }], after }. Lines that cannot be read are problems, never dropped in silence. */
export function parseBook(text) {
    const { blocks, after } = blocksOf(text), out = { head: {}, units: {}, items: [], problems: [], after };
    const trying = (line, f) => { try { return f(); } catch (e) { if (!(e instanceof LedgerError)) throw e; out.problems.push({ line, what: e.message, unread: true }); return null; } };
    // Units and the book's own currency are known before any amount is read.
    for (const b of blocks) {
        const [k, ...rest] = words(b.head);
        if (k === 'unit') after.unshift(...b.before);
        if (k === 'unit') trying(b.line, () => { if (!/^\d$/.test(rest[1] || '')) bad(`'${b.head}' is not a unit; write "unit KG 3".`); out.units[rest[0]] = +rest[1]; });
        else if (k === 'currency') out.head.currency = rest[0];
    }
    const cx = { units: out.units, base: out.head.currency, accounts: new Map() };
    for (const b of blocks) if (/^account\s/.test(b.head)) trying(b.line, () => { const a = accountOf(b); cx.accounts.set(a.name, a); });
    for (const b of blocks) {
        const m = /^(\d{4}-\d{2}-\d{2})\s+(\S+)\s*(.*)$/.exec(b.head), k = words(b.head)[0];
        if (!m && HEADS.includes(k)) { out.head[k] = b.head.slice(k.length).trim(); out.head[`${k}Notes`] = b.before; continue; }
        if (!m && k === 'unit') continue;
        const item = trying(b.line, () => (m ? datedOf(b, m, cx) : plainOf(b, k)));
        if (item) out.items.push({ ...item, line: b.line, before: b.before });
    }
    return out;
}

/** `key: value` lines; others go to `else`. */
function metaOf(rows, other) {
    const meta = {};
    for (const r of rows) {
        const m = /^([a-z][a-z0-9-]*):\s*(.*)$/.exec(r.text);
        if (m) { if (meta[m[1]] !== undefined) bad(`Line ${r.line} says '${m[1]}' a second time.`); meta[m[1]] = m[2]; } else if (other) other(r); else bad(`Line ${r.line}, '${r.text}', is not read here; write "name: value".`);
    }
    return meta;
}

function accountOf(b) {
    const [name, currencies = ''] = parts(b.head.replace(/^account\s+/, ''));
    return { kind: 'account', name, currencies: words(currencies), meta: metaOf(b.rows) };
}

function plainOf(b, k) {
    const rest = b.head.slice(k.length).trim();
    if (k === 'account') return accountOf(b);
    if (k === 'party' || k === 'owner') return { kind: k, name: rest, meta: metaOf(b.rows) };
    if (k === 'tax') {
        const m = /^(\S+)\s+([\d.]+)\s*%$/.exec(rest);
        if (!m) bad(`'${b.head}' is not a tax; write "tax high 21%".`);
        return { kind: 'tax', name: m[1], rate: m[2], meta: metaOf(b.rows) };
    }
    if (k === 'rule') {
        const [account, said] = parts(rest);
        if (!said) bad(`'${b.head}' is not a rule; write the account, two spaces, and the words it is known by.`);
        return { kind: 'rule', account, words: said };
    }
    return bad(`'${b.head}' begins with neither a day nor a word known here.`);
}

/** '850.00 EUR' as { amount, currency }; without a currency it is `instead`. */
function sumOf(text, cx, instead) {
    const m = /^([+-]?[\d.,]+)(?:\s+([A-Z][A-Z0-9]*))?$/.exec(text || '');
    if (!m) bad(`'${text || ''}' is not an amount; write "850.00 EUR".`);
    const currency = m[2] || instead || bad(`'${text}' has no currency, and the book names none.`);
    return { amount: amountOf(m[1], currency, cx.units), currency };
}
/** An account's own currency where it has just one, else the book's. */
const currencyOf = (cx, account) => { const a = cx.accounts.get(account); return a && a.currencies.length === 1 ? a.currencies[0] : cx.base; };

function datedOf(b, [, date, kind, rest], cx) {
    if (!isDay(date)) bad(`${date} is not a day there is.`);
    if (kind === '*' || kind === '!') {
        const [payee, ...note] = rest.split('|'), postings = [], meta = metaOf(b.rows, (r) => postings.push(postingOf(r, cx)));
        return { kind: 'entry', date, flag: kind, payee: payee.trim(), note: note.join('|').trim(), meta, postings };
    }
    if (DOCUMENTS.includes(kind)) {
        const m = /^(\S+)\s+(.+)$/.exec(rest), lines = [];
        if (!m) bad(`'${b.head}' has no number and name; write "${date} ${kind} 2026-014 Name".`);
        const meta = metaOf(b.rows, (r) => lines.push(lineOf(r)));
        return { kind, date, number: m[1], party: m[2].trim(), meta, lines };
    }
    if (kind === 'rate') {
        const [from, value, to] = words(rest);
        if (!to || fraction(value)[0] <= 0n) bad(`'${b.head}' is not a rate; write "${date} rate USD 0.9213 EUR".`);
        return { kind, date, from, value, to };
    }
    if (kind === 'budget') {
        const [account, said = ''] = parts(rest), m = /^(.*?)\s+(\w+)$/.exec(said);
        if (!m || !EVERY.includes(m[2])) bad(`'${b.head}' is not a budget; write "${date} budget Expenses:Rent  850.00 EUR monthly" (or ${EVERY.slice(1).join(', ')}).`);
        return { kind, date, account, ...sumOf(m[1], cx, currencyOf(cx, account)), every: m[2] };
    }
    if (kind === 'balance') { const [account, said] = parts(rest); return { kind, date, account, ...sumOf(said, cx, currencyOf(cx, account)) }; }
    if (kind === 'close') return { kind, date, marks: b.rows.flatMap((r) => words(r.text)) };
    if (kind === 'asset') return { kind, date, name: rest, meta: metaOf(b.rows) };
    return bad(`'${kind}' is not read after a day; an entry has * or ! there.`);
}

function postingOf({ line, text }, cx) {
    const at = text.search(/\s;/), note = at < 0 ? '' : text.slice(at + 2).trim(), [account, said, more] = parts(at < 0 ? text : text.slice(0, at));
    if (!/^[A-Z]/.test(account) || more) bad(`Line ${line}, '${text}', is neither "name: value" nor an account, two spaces and an amount.`);
    if (!said) return { account, amount: null, currency: null, price: null, note };
    const m = /^(.*?)(?:\s+(@@?)\s+([\d.,]+)\s+([A-Z][A-Z0-9]*))?$/.exec(said), s = sumOf(m[1], cx, currencyOf(cx, account));
    const price = !m[2] ? null : m[2] === '@@' ? { total: amountOf(m[3], m[4], cx.units), currency: m[4] } : { rate: m[3].replace(/,/g, ''), currency: m[4] };
    if (price && price.rate) fraction(price.rate);
    return { account, ...s, price, note };
}

/** '- 1.5 h x 40.00  Wheel trued  tax high  less 10%  to Income:Repairs' */
function lineOf({ line, text }) {
    const [first, said, ...rest] = parts(text.replace(/^-\s*/, '')), m = /^(-?[\d.]+)(?:\s+(\S+))?\s+x\s+(-?[\d.,]+)$/.exec(first || '');
    if (text[0] !== '-' || !m || !said) bad(`Line ${line}, '${text}', is not a line of an invoice; write "- 2 x 45.00  What it is  tax high  to Income:Repairs".`);
    const l = { quantity: m[1], unit: m[2] || '', price: m[3].replace(/,/g, ''), text: said };
    fraction(l.quantity); fraction(l.price);
    for (const s of rest) {
        const [, k, v] = /^(tax|less|to)\s+(.+)$/.exec(s) || bad(`Line ${line} has '${s}', which is not read; there are tax, less and to.`);
        l[k] = v;
    }
    return l;
}

// ---- writing ------------------------------------------------------------------------------

const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const metaLines = (meta) => Object.entries(meta || {}).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `    ${k}: ${oneLine(v)}`);

const priceText = (p, units) => (!p ? '' : p.total !== undefined ? ` @@ ${plain(p.total, p.currency, units)} ${p.currency}` : ` @ ${p.rate} ${p.currency}`);
/** An entry's postings, their amounts under each other. */
export function postingLines(postings, units) {
    const said = postings.map((p) => (p.amount === null ? '' : plain(p.amount, p.currency, units))), a = Math.max(36, ...postings.map((p) => p.account.length)), n = Math.max(12, ...said.map((s) => s.length));
    return postings.map((p, i) => `    ${p.account.padEnd(a)}  ${p.amount === null ? '' : `${said[i].padStart(n)} ${p.currency}${priceText(p.price, units)}`}${p.note ? `  ; ${oneLine(p.note)}` : ''}`.trimEnd());
}

export function itemLines(it, units) {
    const cash = () => `${plain(it.amount, it.currency, units)} ${it.currency}`;
    switch (it.kind) {
    case 'account': return [`account ${it.name}${it.currencies.length ? `  ${it.currencies.join(' ')}` : ''}`, ...metaLines(it.meta)];
    case 'party': case 'owner': return [`${it.kind} ${it.name}`, ...metaLines(it.meta)];
    case 'tax': return [`tax ${it.name} ${it.rate}%`, ...metaLines(it.meta)];
    case 'rule': return [`rule ${it.account}  ${oneLine(it.words)}`];
    case 'rate': return [`${it.date} rate ${it.from} ${it.value} ${it.to}`];
    case 'budget': return [`${it.date} budget ${it.account}  ${cash()} ${it.every}`];
    case 'balance': return [`${it.date} balance ${it.account}  ${cash()}`];
    case 'asset': return [`${it.date} asset ${it.name}`, ...metaLines(it.meta)];
    case 'close': { const rows = []; for (let i = 0; i < it.marks.length; i += 16) rows.push(`    ${it.marks.slice(i, i + 16).join(' ')}`); return [`${it.date} close`, ...rows]; }
    case 'entry': return [`${it.date} ${it.flag} ${oneLine(it.payee).replace(/\|/g, '/')}${it.note ? ` | ${oneLine(it.note)}` : ''}`, ...metaLines(it.meta), ...postingLines(it.postings, units)];
    default: return [`${it.date} ${it.kind} ${it.number} ${oneLine(it.party)}`, ...metaLines(it.meta), ...it.lines.map((l) => `    - ${l.quantity}${l.unit ? ` ${l.unit}` : ''} x ${l.price}  ${oneLine(l.text)}${['tax', 'less', 'to'].map((k) => (l[k] ? `  ${k} ${l[k]}` : '')).join('')}`)];
    }
}

/** Items in the order they are written: by day; what is stated of a day's end after its entries. */
export function inOrder(items) {
    return items.map((it, i) => [it, i]).sort(([a, i], [b, j]) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (RANK[a.kind] - RANK[b.kind]) || i - j)).map(([it]) => it);
}

/** The whole file. */
export function writeBook({ head, units, items, after = [] }) {
    const out = [], single = ['rate', 'budget', 'rule', 'unit'];
    let last = null;
    const put = (kind, lines, before = []) => {
        if (last && !(last.kind === kind && (single.includes(kind) || (kind === 'account' && last.size === 1 && lines.length === 1)))) out.push('');
        out.push(...before, ...lines);
        last = { kind, size: lines.length };
    };
    const heads = HEADS.filter((k) => head[k]).flatMap((k) => [...(head[`${k}Notes`] || []), `${k} ${head[k]}`]);
    if (heads.length) put('head', heads);
    for (const u in units) put('unit', [`unit ${u} ${units[u]}`]);
    for (const it of items.filter((i) => !i.date)) put(it.kind, itemLines(it, units), it.before);
    for (const it of inOrder(items.filter((i) => i.date))) put(it.kind, itemLines(it, units), it.before);
    if (after.length) put('after', after);
    return `${out.join('\n')}\n`;
}
