// lib/ledger/book.js: a book kept in double entry.
//
//     const book = readBook(fs.readFileSync('shop.book', 'utf8'));
//     book.add({ date: '2026-01-05', payee: 'City Properties', postings: [['Expenses:Rent', '850.00'], ['Assets:Bank']] });
//     book.balance('Assets:Bank');  book.text();
//
// What is had and spent is positive, what is owed and earned negative, so that every entry,
// and the whole book, adds up to nothing. Invoices and bills are booked by themselves:
// `entries` has an entry for each, worked out from its lines (documents.js).

import { LedgerError, amountOf, count, day, digitsOf, fraction, listed, money, percentOf, power, scaled, sum, times, whole } from './money.js';
import { DOCUMENTS, inOrder, itemLines, parseBook, postingLines, writeBook } from './text.js';
import { entryOf } from './documents.js';

export const ROOTS = ['Assets', 'Liabilities', 'Equity', 'Income', 'Expenses'];
const NAME = /^(Assets|Liabilities|Equity|Income|Expenses)(:[^\s:](?:[^\s:]| (?! ))*)*$/;
const fail = (s) => { throw new LedgerError(s); };
/** Whether an account is `top` or under it. */
export const under = (account, top) => account === top || account.startsWith(`${top}:`);
export const rootOf = (account) => account.split(':')[0];

/** An entry named in a sentence: '2026-01-05 City Properties (line 14)'. */
export const nameOf = (it) => (it.from ? nameOf(it.from) : it.kind === 'entry' ? `${it.date} ${it.payee || it.note || 'without a name'}${it.line ? ` (line ${it.line})` : ''}` : `${it.kind.replace('-', ' ')} ${it.number || it.name || it.account || ''} of ${it.date}${it.party ? ` (${it.party})` : ''}`);

/** Reads a book; what could not be read is in `book.problems`. */
export function readBook(text) {
    const { head, units, items, problems, after } = parseBook(text), book = new Book({ ...head, units });
    if (!head.currency) problems.push({ line: 1, what: 'The book does not say its currency; write "currency EUR".' });
    book.after = after;
    book.unread = problems;
    for (const it of items.filter((i) => i.kind === 'account')) book._put(it);
    for (const it of items.filter((i) => !i.date && i.kind !== 'account')) book._put(it);
    for (const it of items.filter((i) => i.date)) book._put(it);
    return book;
}

export class Book {
    constructor({ title = '', currency = '', year = '01-01', units = {}, ...rest } = {}) {
        if (!/^\d\d-\d\d$/.test(year)) fail(`The year begins on '${year}', which is not a day; write 04-01.`);
        this.head = { title, currency, year, ...rest };
        this.units = units; this.items = []; this.after = []; this.unread = [];
        this._touch();
    }
    get title() { return this.head.title; }
    /** The currency reports are in. */
    get currency() { return this.head.currency; }
    get year() { return this.head.year; }

    /** Forgets what was worked out; with `all`, the entries of documents too, which hang on accounts and taxes. */
    _touch(all = true) { if (all) this._made = new Map(); this._entries = null; this._rates = null; this._settled = null; this._sorted = null; }

    // ---- what is in it ----------------------------------------------------------------------

    _of(kind) { return this.items.filter((i) => i.kind === kind); }
    get accounts() { return this._of('account'); }
    account(name) { return this.items.find((i) => i.kind === 'account' && i.name === name) || null; }
    get taxes() { return this._of('tax'); }
    tax(name) { return this.items.find((i) => i.kind === 'tax' && i.name === name) || null; }
    party(name) { return this.items.find((i) => i.kind === 'party' && i.name === name) || null; }
    get owner() { return this._of('owner')[0] || null; }
    get documents() { return inOrder(this.items.filter((i) => DOCUMENTS.includes(i.kind))); }
    get closes() { return inOrder(this._of('close')); }
    /** The last day of what is closed, or ''. */
    get closedTo() { const c = this.closes; return c.length ? c[c.length - 1].date : ''; }

    /** Problems of reading and of what was read: [{ line, what, item }]. */
    get problems() { this.entries; return [...this.unread, ...this.items.flatMap((i) => (i.faults || []).map((what) => ({ line: i.line, what, item: i })))].sort((a, b) => (a.line || 0) - (b.line || 0)); }

    /** All entries that hold, by day, those of invoices and bills among them. One that does not is in `problems` and counts nowhere. */
    get entries() {
        if (!this._entries) {
            const list = [];
            for (const it of this.items) {
                if (it.kind === 'entry') { if (!it.faults.length) list.push(it); } else if (DOCUMENTS.includes(it.kind)) {
                    it.faults = [];
                    try { if (!this._made.has(it)) this._made.set(it, entryOf(this, it)); list.push(this._made.get(it)); } catch (e) { if (!(e instanceof LedgerError)) throw e; it.faults = [e.message]; }
                }
            }
            this._entries = list.map((e, i) => [e, i]).sort(([a, i], [b, j]) => (a.date < b.date ? -1 : a.date > b.date ? 1 : i - j)).map(([e]) => e);
        }
        return this._entries;
    }

    // ---- putting in -------------------------------------------------------------------------

    /** Takes an item as it is, noting what is wrong with it. */
    _put(it) {
        it.faults = this._look(it);
        this.items.push(it); this._touch(!it.date);
        return it;
    }
    _look(it) {
        const out = [], known = (a) => { if (!NAME.test(a)) out.push(`'${a}' is no account: it begins with ${listed(ROOTS).replace(' and ', ' or ')}, its parts joined by colons.`); else if (!this.account(a)) out.push(`The account ${a} is not declared; write "account ${a}".`); };
        if (it.kind === 'account') {
            if (!NAME.test(it.name)) known(it.name);
            else if (this.account(it.name)) out.push(`The account ${it.name} is declared twice.`);
        } else if (it.kind === 'entry') {
            for (const a of new Set(it.postings.map((p) => p.account))) known(a);
            if (it.postings.length < 2) out.push('An entry has two postings or more.');
            else { try { out.push(...this._level(it)); } catch (e) { if (!(e instanceof LedgerError)) throw e; out.push(e.message); } }
            for (const p of it.postings) {
                const a = this.account(p.account);
                if (a && p.currency && a.currencies.length && !a.currencies.includes(p.currency)) out.push(`${p.account} holds ${listed(a.currencies)}, not ${p.currency}.`);
            }
        } else if (it.kind === 'budget' || it.kind === 'balance' || it.kind === 'rule') known(it.account);
        else if (it.kind === 'party' && this.party(it.name)) out.push(`The party ${it.name} is written down twice.`);
        else if (it.kind === 'tax' && this.tax(it.name)) out.push(`The tax ${it.name} is written down twice.`);
        return out;
    }
    /** Fills in the one amount left out and says by how much an entry does not balance. */
    _level(entry) {
        const left = {}, open = entry.postings.filter((p) => p.amount === null);
        for (const p of entry.postings) if (p.amount !== null) { const w = this.weight(p); left[w.currency] = whole((left[w.currency] || 0) + w.amount); }
        const off = Object.entries(left).filter(([, v]) => v);
        if (open.length > 1) return ['Two amounts are left out; only one can be worked out.'];
        if (open.length) {
            if (off.length > 1) return [`The amount left out would have to be in ${listed(off.map(([c]) => c))}.`];
            open[0].amount = off.length ? -off[0][1] : 0;
            open[0].currency = off.length ? off[0][0] : Object.keys(left)[0] || this.currency;
            return [];
        }
        return off.length ? [`It does not balance: ${listed(off.map(([c, v]) => `${money(Math.abs(v), c, this.units)} too much is ${v > 0 ? 'added' : 'taken'}`))}.`] : [];
    }
    /** What a posting counts in its entry: by its price where it has one. */
    weight(p) {
        if (!p.price) return { amount: p.amount, currency: p.currency };
        const { currency } = p.price;
        if (p.price.total !== undefined) return { amount: p.amount < 0 ? -p.price.total : p.price.total, currency };
        return { amount: this._convert(p.amount, p.currency, currency, fraction(p.price.rate)), currency };
    }
    _convert(amount, from, to, [n, d]) {
        const a = this.digits(from), b = this.digits(to);
        return scaled(amount, n * power(b), d * power(a));
    }
    digits(currency) { return digitsOf(currency, this.units); }
    money(amount, currency = this.currency) { return money(amount, currency, this.units); }
    amount(text, currency = this.currency) { return amountOf(text, currency, this.units); }

    /** Puts an item in, or throws what is wrong with it. */
    _add(it, late) {
        if (it.date && it.kind !== 'rate' && it.kind !== 'budget' && it.date <= this.closedTo && !late) fail(`${nameOf(it)} is on or before ${this.closedTo}, and the book is closed to that day. Book it on a later day.`);
        const faults = this._look(it);
        if (faults.length) fail(`${nameOf(it)}: ${faults.join(' ')}`);
        return this._put(it);
    }
    declare(name, currencies = [], meta = {}) { return this._add({ kind: 'account', name, currencies: [].concat(currencies), meta }); }
    /**
     * { date, payee, note, flag, meta, postings }. A posting is [account, amount, currency] or
     * { account, amount, currency, price: { rate | total, currency }, note }; amounts are text
     * ('850.00') or whole numbers of the smallest unit, and one may be left out.
     */
    add({ date, payee = '', note = '', flag = '*', meta = {}, postings }, { late = false } = {}) {
        const list = postings.map((p) => {
            const q = Array.isArray(p) ? { account: p[0], amount: p[1], currency: p[2] } : p, a = this.account(q.account);
            if (q.amount === undefined || q.amount === null) return { account: q.account, amount: null, currency: null, price: null, note: q.note || '' };
            const currency = q.currency || (a && a.currencies.length === 1 ? a.currencies[0] : this.currency), price = q.price && { ...q.price };
            if (price && price.total !== undefined) price.total = amountOf(price.total, price.currency, this.units);
            else if (price) { price.rate = String(price.rate); fraction(price.rate); }
            return { account: q.account, amount: amountOf(q.amount, currency, this.units), currency, price: price || null, note: q.note || '' };
        });
        const line = (s) => String(s).replace(/\s+/g, ' ').trim();
        return this._add({ kind: 'entry', date: day(date), flag, payee: line(payee).replace(/\|/g, '/'), note: line(note), meta: { ...meta }, postings: list }, late);
    }
    rate(date, from, value, to = this.currency) { fraction(value); return this._add({ kind: 'rate', date: day(date), from, value: String(value), to }); }
    budget(date, account, amount, every = 'monthly', currency = this.currency) { return this._add({ kind: 'budget', date: day(date), account, amount: this.amount(amount, currency), currency, every }); }
    /** Says what an account holds at a day's end; `assertions()` holds the book to it. */
    assert(date, account, amount, currency = this._own(account)) { return this._add({ kind: 'balance', date: day(date), account, amount: this.amount(amount, currency), currency }, true); }
    /** Takes an item out. What is closed stays. */
    remove(it) {
        if (it.date && it.date <= this.closedTo) fail(`${nameOf(it)} is in a closed period and stays; book its opposite on a later day.`);
        this.items = this.items.filter((i) => i !== it); this._touch();
    }

    // ---- balances ---------------------------------------------------------------------------

    _own(account) { const a = this.account(account); return a && a.currencies.length === 1 ? a.currencies[0] : this.currency; }

    /** What moved from one day to another, both within: Map(account -> { currency: amount }). */
    balances({ from = '', to = '9999' } = {}) {
        const out = new Map();
        for (const e of this.entries) {
            if (e.date < from || e.date > to) continue;
            for (const p of e.postings) {
                if (!out.has(p.account)) out.set(p.account, {});
                const o = out.get(p.account);
                o[p.currency] = whole((o[p.currency] || 0) + p.amount);
            }
        }
        return out;
    }
    /** An account's balance with all under it, in one currency, at a day's end. */
    balance(account, { from, to, currency = this._own(account) } = {}) {
        return sum([...this.balances({ from, to })].filter(([a]) => under(a, account)), ([, o]) => o[currency] || 0);
    }
    /** What was said of balances, and whether it is so: [{ item, said, have, ok }]. */
    assertions() {
        return inOrder(this._of('balance')).filter((i) => !i.faults.length).map((item) => {
            const have = this.balance(item.account, { to: item.date, currency: item.currency });
            return { item, said: item.amount, have, ok: have === item.amount };
        });
    }

    // ---- currencies -------------------------------------------------------------------------

    /** The last rate known on a day: { n, d, date }; by its opposite, or by way of the book's currency, where it is not written itself. */
    rateOn(date, from, to = this.currency) {
        if (from === to) return { n: 1n, d: 1n, date };
        if (!this._rates) {
            this._rates = new Map();
            for (const r of inOrder(this._of('rate'))) {
                const [n, d] = fraction(r.value);
                for (const [k, v] of [[`${r.from} ${r.to}`, { n, d, date: r.date }], [`${r.to} ${r.from}`, { n: d, d: n, date: r.date }]]) { if (!this._rates.has(k)) this._rates.set(k, []); this._rates.get(k).push(v); }
            }
        }
        const last = (a, b) => { let got = null; for (const r of this._rates.get(`${a} ${b}`) || []) { if (r.date > date) break; got = r; } return got; };
        const r = last(from, to);
        if (r) return r;
        const a = last(from, this.currency), b = last(this.currency, to);
        if (a && b) return { n: a.n * b.n, d: a.d * b.d, date: a.date < b.date ? a.date : b.date };
        return fail(`There is no rate from ${from} to ${to} on or before ${date}; write "${date} rate ${from} ... ${to}".`);
    }
    /** An amount in another currency at a day's rate. */
    exchange(amount, from, to, date) { if (from === to || !amount) return amount; const r = this.rateOn(date, from, to); return this._convert(amount, from, to, [r.n, r.d]); }
    /** What a posting is in the book's currency: by its own price, else at its day's rate. */
    booked(p, date) { const w = this.weight(p); return this.exchange(w.amount, w.currency, this.currency, date); }

    /**
     * Every account at a day's end in the book's currency: Map(account -> { booked, value,
     * currencies }). `booked` is what its postings were worth on their days, `value` what is
     * there now; only assets and liabilities are valued anew, and with `valued: false` nothing.
     */
    standing(to = '9999', { from = '', valued = true } = {}) {
        const out = new Map(), at = to === '9999' ? this.lastDay : to;
        for (const e of this.entries) {
            if (e.date < from || e.date > to) continue;
            for (const p of e.postings) {
                if (!out.has(p.account)) out.set(p.account, { booked: 0, value: 0, currencies: {} });
                const o = out.get(p.account);
                o.booked = whole(o.booked + this.booked(p, e.date));
                o.currencies[p.currency] = whole((o.currencies[p.currency] || 0) + p.amount);
            }
        }
        for (const [a, o] of out) o.value = valued && isHeld(a) ? sum(Object.entries(o.currencies), ([c, v]) => this.exchange(v, c, this.currency, at)) : o.booked;
        return out;
    }
    get lastDay() { const e = this.entries; return e.length ? e[e.length - 1].date : '1970-01-01'; }

    /**
     * Gains (positive) and losses by exchange up to a day, by the average cost of what is held:
     * { rows: [{ side, currency, held, cost, value, realised, unrealised }], realised, unrealised, rounding, total }.
     * Moving money between one's own accounts realises nothing.
     */
    gains(to = '9999') {
        const pools = new Map(), base = this.currency, at = to === '9999' ? this.lastDay : to;
        let residue = 0;
        for (const e of this.entries) {
            if (e.date > to) break;
            const net = new Map();
            for (const p of e.postings) {
                const b = this.booked(p, e.date);
                residue += b;
                if (!isHeld(p.account) || p.currency === base) continue;
                const k = `${rootOf(p.account)} ${p.currency}`, o = net.get(k) || { q: 0, b: 0 };
                o.q += p.amount; o.b += b; net.set(k, o);
            }
            for (const [k, { q, b }] of net) {
                if (!pools.has(k)) pools.set(k, { held: 0, cost: 0, realised: 0 });
                const o = pools.get(k);
                if (!q || !o.held || (q > 0) === (o.held > 0)) { o.held = whole(o.held + q); if (q) o.cost = whole(o.cost + b); else o.realised -= b; continue; }
                // What is given up takes its share of the cost along; beyond nothing a new holding begins.
                const part = Math.min(Math.abs(q), Math.abs(o.held)), taken = scaled(o.cost, BigInt(part), BigInt(Math.abs(o.held))), mine = scaled(b, BigInt(part), BigInt(Math.abs(q)));
                o.realised = whole(o.realised - mine - taken); o.cost += b - mine - taken; o.held = whole(o.held + q);
            }
        }
        const rows = [...pools].map(([k, o]) => { const [side, currency] = k.split(' '), value = this.exchange(o.held, currency, base, at); return { side, currency, ...o, value, unrealised: value - o.cost }; });
        const realised = sum(rows, (r) => r.realised), unrealised = sum(rows, (r) => r.unrealised), total = sum([...this.standing(to)], ([, o]) => o.value - o.booked) + residue;
        return { rows, realised, unrealised, rounding: total - realised - unrealised, total };
    }

    // ---- closing ----------------------------------------------------------------------------

    /** What an entry says in four letters: its day, accounts, amounts and what it settles; not its words. */
    mark(entry) {
        const m = entry.meta || {}, said = [entry.date, m.pays || '', entry.from ? `${entry.from.kind} ${entry.from.number} ${entry.from.party}` : '', ...postingLines(entry.postings.map((p) => ({ ...p, note: '' })), this.units).map((s) => s.trim().replace(/\s+/g, ' ')).sort()].join('\n');
        let h = 0x811c9dc5;
        for (let i = 0; i < said.length; i++) h = Math.imul(h ^ said.charCodeAt(i), 0x01000193);
        return ((h >>> 0) % 1679616).toString(36).padStart(4, '0');
    }
    /** Closes the book to a day: each entry since the last close leaves its mark, by which `audit` finds later changes. */
    close(date) {
        day(date);
        if (date <= this.closedTo) fail(`The book is closed to ${this.closedTo} already.`);
        const last = this.closedTo, mine = this.entries.filter((e) => e.date > last && e.date <= date), open = mine.filter((e) => e.flag === '!'), wrong = this.assertions().filter((a) => !a.ok && a.item.date <= date), faulty = this.problems;
        if (faulty.length) fail(`The book is not closed: ${count(faulty.length, 'line')} cannot be used, the first being line ${faulty[0].line}. ${faulty[0].what}`);
        if (open.length) fail(`The book is not closed to ${date}: ${count(open.length, 'entry is', 'entries are')} still in question, the first being ${nameOf(open[0])}.`);
        if (wrong.length) { const w = wrong[0]; fail(`The book is not closed to ${date}: ${w.item.account} should hold ${this.money(w.said, w.item.currency)} on ${w.item.date} and holds ${this.money(w.have, w.item.currency)}.`); }
        const it = { kind: 'close', date, marks: mine.map((e) => this.mark(e)), faults: [] };
        this.items.push(it); this._touch();
        return it;
    }

    // ---- as text ----------------------------------------------------------------------------

    /** The file. Refuses while there are lines that could not be read, since they would be lost. */
    text() {
        const lost = this.unread.filter((p) => p.unread);
        if (lost.length) fail(`The book is not written, as line ${lost[0].line} was not understood and would be lost: ${lost[0].what}`);
        return writeBook({ head: this.head, units: this.units, items: this.items, after: this.after });
    }
    /** One item as the file has it. */
    say(it) { return itemLines(it.from ? { ...it, kind: 'entry' } : it, this.units).join('\n'); }

    /** Percentages and quantities of amounts, for who writes entries. */
    percent(amount, rate) { return percentOf(amount, rate); }
    times(amount, factor) { return times(amount, factor); }
}

/** Accounts of money at hand: those that say `cash: yes`, and what is under Assets:Bank and Assets:Cash unless it says no. */
export const isCash = (book, name) => { const a = book.account(name), said = a && a.meta.cash; return said ? said === 'yes' : under(name, 'Assets:Bank') || under(name, 'Assets:Cash'); };

/** Accounts of what is held or owed, valued at each day's rate. */
export const isHeld = (account) => under(account, 'Assets') || under(account, 'Liabilities');
