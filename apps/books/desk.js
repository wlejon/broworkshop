// apps/books/desk.js: the open book without its page: its states one after another, the bank's
// file that is being read, and all that is done to either. The book's text is the truth: each
// change is made on a book read anew from it, so one that fails has changed nothing, and going
// back is going to the text before.
//
//     const desk = new Desk();
//     desk.open('shop.book'); desk.say('2026-014 is paid'); desk.drop('june.csv', bytes);
//     desk.answer(desk.bank.asks[0].id, 'Expenses:Tools'); desk.enter(); desk.undo();

import { LedgerError, accountFor, aging, audit, balance, budget, cashFlow, forecast, income, isCash, keyOf, loanEntry, monthEnd, nameOf, nextNumber, postings, readBank, readBook, reconcile, statusOf, taxes, yearOf } from '/lib/ledger/index.js';
import { count, listed, monthStart, addMonths, simple } from '/lib/ledger/money.js';
import { rootOf } from '/lib/ledger/book.js';
import { isSale } from '/lib/ledger/documents.js';
import { CLUB } from '/lib/ledger/examples/club.js';
import { shop } from '/lib/ledger/examples/shop.js';
import { heard, meaning } from '/lib/kit/plainly.js';
import { asked, ASKS } from './asks.js';
import { readied } from './wishes.js';
import { Unsure, understand } from './words.js';

/** The words a spelling is mended by, with the names in the book. */
const KNOWN = ['bought paid spent received earned sold invoice bill budget month transfer moved withdrew deposited customer category yesterday paint groceries lunch petrol electricity rent phone stamps wood nails travel cash card bank'];

const fail = (s) => { throw new LedgerError(s); };
const now = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** The currency of a region, where it is not the euro. */
export const CURRENCY_OF = { US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', NZ: 'NZD', CH: 'CHF', LI: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON', JP: 'JPY', CN: 'CNY', IN: 'INR', BR: 'BRL', MX: 'MXN', ZA: 'ZAR', SG: 'SGD', HK: 'HKD', KR: 'KRW', TR: 'TRY', IL: 'ILS' };
const here = () => CURRENCY_OF[(new Intl.NumberFormat().resolvedOptions().locale.match(/-([A-Z]{2})\b/) || [])[1]] || 'EUR';
const empty = (money) => `title My books\ncurrency ${money}\nnumbers {year}-###\n\naccount Assets:Bank  ${money}\naccount Assets:Cash  ${money}\naccount Assets:Receivable\n    for: invoices\naccount Liabilities:Payable\n    for: bills\naccount Equity:Start\naccount Income:Sales\n${['Materials', 'Supplies', 'Rent', 'Utilities', 'Phone and internet', 'Insurance', 'Travel', 'Food', 'Bank fees', 'Other'].map((s) => `account Expenses:${s}\n`).join('')}`;
/** The example books: { title, make } with make() as { text, today, offered }. */
export const EXAMPLE_BOOKS = {
    shop: { title: 'Bicycle repair shop', make() { const s = shop(); s.book.add(loanEntry(s.loan.rows[11], { payee: 'Harbour Bank', from: 'Assets:Bank', loan: 'Liabilities:Van loan', interest: 'Expenses:Interest' })); return { text: s.book.text(), today: '2026-12-31', offered: { name: 'december.csv', source: s.december } }; } },
    club: { title: 'Rowing club', make: () => ({ text: CLUB, today: '2026-12-31', offered: null }) },
    empty: { title: 'New book', make: () => ({ text: empty(here()), today: null, offered: null }) },
};
/** The reports there are, by the names report() takes. */
export const REPORTS = { income: 'Income and expenses', balance: 'Balance', cash: 'Cash flow', budget: 'Budget', owed: 'Owed to you', owing: 'You owe', taxes: 'Tax', forecast: 'Cash ahead' };

/** Reads a bank's file against a book: { name, statements, asks, plan }. `asks` are { id, about: 'file' | 'line', question, options, said, step }. */
function look(text, b) {
    const book = readBook(text), rules = b.rules.map((r) => book._add({ kind: 'rule', ...r })), statements = readBank(b.source, { book, answers: b.columns }), asks = new Map(), held = book.accounts.map((a) => a.name).filter((a) => ['Assets', 'Liabilities'].includes(rootOf(a))).sort((x, y) => isCash(book, y) - isCash(book, x));
    for (const s of statements) {
        for (const q of s.questions) asks.set(q.id, { id: q.id, about: 'file', question: q.question, options: q.options.map((o) => ({ answer: o.answer, means: String(o.means ?? o.answer) })) });
        try { accountFor(book, s, b.accounts); } catch (e) { if (!(e instanceof LedgerError)) throw e; asks.set(`account ${s.account}`, { id: `account ${s.account}`, about: 'file', question: `The file is of ${s.account || 'an account it does not name'}. Which account of the book is that?`, options: held.map((a) => ({ answer: a, means: a })) }); }
    }
    const plan = asks.size ? null : reconcile(book, statements, { accounts: b.accounts });
    if (plan) for (const step of plan.steps) if (step.does === 'ask') asks.set(step.id, { id: step.id, about: 'line', question: step.question, options: step.options.map((o) => ({ answer: o.answer, means: o.answer })), said: b.answers[step.id], step });
    return { name: b.name, book, rules, statements, asks: [...asks.values()], plan };
}
/** A payee's words before the first number the bank adds, for a rule. */
const wordsOf = (payee) => { const w = simple(payee).split(' '), n = w.findIndex((x) => /\d/.test(x)); return (n < 0 ? w : w.slice(0, n)).join(' '); };

export class Desk {
    /** `onChange` is called after every step, with what it was: 'push', 'undo' or 'redo'. */
    constructor({ onChange = () => {} } = {}) { this.states = []; this.at = -1; this.saved = new Map(); this.onChange = onChange; this.made = new WeakMap(); }

    // ---- states -----------------------------------------------------------------------------

    /** { text, said, key, path, today, offered, bank }; `path` is null for an example. */
    get now() { return this.states[this.at] || fail('No book is open.'); }
    _of(what, make) { const s = this.now; if (!this.made.has(s)) this.made.set(s, {}); const o = this.made.get(s); if (!(what in o)) o[what] = make(s); return o[what]; }
    /** The book as it is now: to be read, not to be changed. */
    get book() { return this._of('book', (s) => readBook(s.text)); }
    get today() { return this.now.today || now(); }
    /** Whether something is not in the file yet. */
    get dirty() { return this.at >= 0 && this.saved.get(this.now.key) !== this.now.text; }
    /** What does not agree in the book, as lib/ledger's audit has it. */
    get faults() { return this._of('faults', () => audit(this.book, { on: this.today })); }

    push(state) { this.states.splice(this.at + 1); this.states.push(state); this.at = this.states.length - 1; this.onChange('push'); return state.said; }
    _step(by) { const to = this.at + by; if (to < 0 || to >= this.states.length) return false; const said = by < 0 ? this.now.said : null; this.at = to; this.onChange(by < 0 ? 'undo' : 'redo'); return said || this.now.said || 'done'; }
    /** Goes back a step, or on; gives what was taken back or done again, or false. */
    undo() { return this._step(-1); }
    redo() { return this._step(1); }

    /** Does something to the book: fn(book) changes it and gives the sentence that says so. */
    change(fn, more = {}) { const book = readBook(this.now.text), said = fn(book); return this.push({ ...this.now, text: book.text(), said, ...more }); }
    /** Puts another text in place of the whole, faults and all; they are in book.problems. */
    set(text, said = 'The text was changed.') { return text === this.now.text ? '' : this.push({ ...this.now, text, said }); }

    // ---- files ------------------------------------------------------------------------------

    begin(text, { key, path = null, today = null, offered = null, said }) { this.saved.set(key, text); return this.push({ text, said, key, path, today, offered, bank: null }); }
    open(path) { const text = require('fs').readFileSync(path, 'utf8'); if (text.trim() && !/^(title|currency|account) /m.test(text)) fail(`${path} is no book: nothing in it is an account or a day.`); return this.begin(text, { key: path, path, said: `Opened ${path.split(/[\\/]/).pop()}.` }); }
    sample(name) { const e = EXAMPLE_BOOKS[name] || fail(`There is no example '${name}'; there are ${listed(Object.keys(EXAMPLE_BOOKS))}.`); const { text, ...rest } = e.make(); return this.begin(text, { ...rest, key: `example ${name}`, said: `${e.title}.` }); }
    /** Writes the book. A file that somebody else changed since it was read is not written over. */
    save(path = this.now.path) {
        const fs = require('fs'), s = this.now;
        if (!path) fail('Say where: save(path).');
        if (path === s.path && fs.existsSync(path) && fs.readFileSync(path, 'utf8') !== this.saved.get(s.key)) fail(`${path} was changed by somebody else since it was opened. Save under another name, or open it anew.`);
        fs.writeFileSync(path, s.text);
        this.saved.set(path, s.text);
        // The steps before and after are of the same file now.
        if (path !== s.path) this.states = this.states.map((x) => (x.key === s.key ? { ...x, path, key: path } : x));
        this.onChange('saved');
        return `Saved ${path}.`;
    }

    // ---- by a sentence, by hand -------------------------------------------------------------

    /** Does what a sentence says (words.js): { said, number }. */
    say(sentence) { const does = understand(sentence, this.book, this.today); let out = null; this.change((b) => { out = does(b); return out.said; }); return out; }
    /**
     * Does or answers what somebody says in words of their own (wishes.js): { said, number }, or { say, go } for a question. `took`
     * is what was taken for granted. Throws Unsure where it has to be asked.
     */
    hear(sentence) {
        const known = () => [...KNOWN, ...ASKS, ...this.book.accounts.map((a) => a.name.split(':').pop()), ...this.book.items.filter((i) => i.kind === 'party').map((i) => i.name), ...this.book.documents.map((d) => d.party)];
        // What is only to be asked back is understood: its spelling is left alone.
        const { got, took } = heard(sentence, (text) => {
            try {
                const found = this.ask(this.topic && /\b(?:paid|due|late|open)\b/i.test(text) ? meaning(text, this.topic) : text);
                if (found) return found;
                if (/^redo$/i.test(text)) { const s = this.redo(); return { said: s ? `Done again: ${s}` : 'There is nothing to do again.', step: true }; }
                const last = this.last && this.last.at === this.at && this.last.of === this.states.length ? this.last : null, r = readied(text, this.book, this.today, { topic: this.topic, last: last && last.text });
                if (r.undo) { const s = this.at > 0 && this.undo(); return { said: s ? `Undone: ${s}` : 'There is nothing to undo.', step: true }; }
                if (r.again) { this.undo(); try { return { ...this.told(r.again), step: false }; } catch (e) { this.redo(); throw e; } }
                const done = this.told(r.text);
                return r.took ? { ...done, said: `${done.said} ${r.took}` } : done;
            } catch (e) { if (e instanceof Unsure) return { unsure: e }; throw e; }
        }, { known });
        if (got.unsure) throw got.unsure;
        return { ...got, took };
    }
    /** What a sentence of words.js does, kept for "no, it was 54". */
    told(text) { const out = this.say(text); if (out.number) this.topic = out.number; this.last = { text, at: this.at, of: this.states.length }; return out; }
    /** The answer to a question (asks.js): { say, go }, or null where nothing is asked. */
    ask(sentence) { return asked(sentence, this.book, this.today); }
    /** The item that begins on a line of the text. */
    item(line, book = this.book) { return book.items.find((i) => i.line === line) || fail(`Nothing begins on line ${line}.`); }
    /** Whether an entry may still be changed, and if not why. */
    fixed(it) { return it.date && it.date <= this.book.closedTo ? `It is in a period that is closed (to ${this.book.closedTo}).` : ''; }
    /** Puts an entry's posting on another account. */
    move(line, from, to) {
        const why = this.fixed(this.item(line));
        if (why) fail(why);
        return this.change((b) => { const it = this.item(line, b), p = it.postings && it.postings.find((x) => x.account === from); if (!p) fail(`${nameOf(it)} has nothing on ${from}.`); p.account = to; const wrong = b._look(it); if (wrong.length) fail(wrong.join(' ')); b._touch(); return `${it.payee || it.date} is on ${to} now, not on ${from}.`; });
    }
    /** Settles what was in question, or puts it in question. */
    flag(line, flag) { return this.change((b) => { const it = this.item(line, b); it.flag = flag; b._touch(); return `${nameOf(it)} is ${flag === '!' ? 'in question' : 'settled'}.`; }); }
    remove(line) {
        return this.change((b) => {
            const it = this.item(line, b);
            if (it.number && isSale(it) && nextNumber(b, it.date).last !== it) fail(`${it.number} is not the last number; taken out it would leave a gap. Say "credit ${it.number}".`);
            if (it.number && it.lines && !it.faults.length && statusOf(b, it).by.length) fail(`${keyOf(it)} has payments or credits; take those out first.`);
            b.remove(it);
            return `${nameOf(it)} is taken out.`;
        });
    }

    // ---- the bank's file ----------------------------------------------------------------------

    /** What was read of the bank's file and what it asks, or null; `error` where it cannot be read. */
    get bank() { return this._of('bank', (s) => { if (!s.bank) return null; try { return look(s.text, s.bank); } catch (e) { if (!(e instanceof LedgerError)) throw e; return { name: s.bank.name, statements: [], asks: [], plan: null, error: e.message }; } }); }
    /** Reads a bank's file; nothing is booked by it. `source` is its text or its bytes. */
    drop(name, source) {
        const bank = { name, source, columns: {}, accounts: {}, answers: {}, rules: [] };
        look(this.now.text, bank); // throws what is wrong with it before it is there
        return this.push({ ...this.now, bank, said: `Read ${name}.` });
    }
    leave() { return this.now.bank ? this.push({ ...this.now, bank: null, said: `${this.now.bank.name} is put away.` }) : ''; }
    /** Answers a question of `bank.asks`; '' takes the answer back. With `always` its account is that of the payee from now on. */
    answer(id, value, { always = false } = {}) {
        const { bank: b } = this.now, read = this.bank, q = (read && read.asks.find((a) => a.id === id)) || fail(`There is no question '${id}'.`), next = { ...b };
        if (q.about === 'file') {
            if (!q.options.some((o) => o.answer === value)) fail(`'${value}' is no answer; there are ${listed(q.options.map((o) => String(o.answer)), 20)}.`);
            if (id.startsWith('account ')) next.accounts = { ...b.accounts, [id.slice(8)]: value }; else next.columns = { ...b.columns, [id]: value };
        } else {
            const { [id]: _, ...rest } = b.answers;
            next.answers = value ? { ...rest, [id]: value } : rest;
            if (value && value !== 'leave' && !q.options.some((o) => o.answer === value) && !this.book.account(String(value).replace(/^new\s+/, ''))) fail(`There is no account '${value}'.`);
            if (always && value) {
                const account = String(value).replace(/^new\s+/, ''), words = wordsOf(q.step.line.payee);
                if (!this.book.account(account)) fail(`Only an account can be for always, not '${value}'.`);
                if (words.length < 3) fail(`'${q.step.line.payee}' has no words a rule could go by.`);
                next.rules = [...b.rules.filter((r) => r.words !== words), { account, words }];
            }
        }
        return this.push({ ...this.now, bank: next, said: `${q.about === 'file' ? 'The file' : q.step.line.payee || 'It'}: ${value || 'not answered'}${always ? ', from now on' : ''}.` });
    }
    /** Books what is sure and what was answered. What was not stays asked. */
    enter() {
        const { bank: b } = this.now, read = this.bank;
        if (!read) fail('No file of a bank was read.');
        if (read.error) fail(read.error);
        if (!read.plan) fail(`The file has a question that comes first: ${read.asks[0].question}`);
        const open = new Set(read.asks.map((a) => a.id)), answers = Object.fromEntries(Object.entries(b.answers).filter(([k]) => open.has(k)));
        if (!read.plan.steps.some((s) => !['seen', 'ask'].includes(s.does)) && !Object.values(answers).some((v) => v !== 'leave')) fail(open.size ? 'Nothing is left that is sure; answer a question first.' : 'All of this file is in the book already.');
        const accounts = Object.entries(b.accounts).filter(([number]) => number);
        return this.change((book) => {
            for (const r of b.rules) book._add({ kind: 'rule', ...r });
            const said = reconcile(book, read.statements, { accounts: b.accounts }).apply(answers).says;
            // The account that was named for a number keeps it, so the next file is known.
            for (const [number, name] of accounts) { const { meta } = book.account(name); if (!meta.iban && !meta.number) meta[/^[A-Z]{2}\d{2}/.test(number) ? 'iban' : 'number'] = number; }
            return said;
        }, { bank: { ...b, answers: {}, rules: [] } });
    }

    // ---- looking ------------------------------------------------------------------------------

    /** The months from the first entry to the last, or to today. */
    get months() { return this._of('months', () => { const e = this.book.entries, last = [this.book.lastDay, this.today].sort().pop(), out = []; if (!e.length) return [this.today.slice(0, 7)]; for (let m = monthStart(e[0].date); m <= last && out.length < 1200; m = addMonths(m, 1)) out.push(m.slice(0, 7)); return out; }); }
    /** Accounts with what is on them at a month's end, or for income and expenses what moved in it: [{ name, root, moved, say }]. Owed and earned are shown positive. */
    accounts(month) {
        const { book } = this, from = `${month}-01`, to = monthEnd(from), end = book.balances({ to }), within = book.balances({ from, to });
        return book.accounts.map(({ name }) => { const root = rootOf(name), flow = root === 'Income' || root === 'Expenses', sign = root === 'Assets' || root === 'Expenses' ? 1 : -1, sums = Object.entries((flow ? within : end).get(name) || {}).filter(([, v]) => v).map(([c, v]) => [c, v * sign]); return { name, root, sums, say: sums.map(([c, v]) => book.money(v, c)).join(', ') }; });
    }
    /** A month's entries, or with `account` its postings with the balance after each. */
    month(month, account = null) {
        const { book } = this, from = `${month}-01`, to = monthEnd(from);
        if (!account) return book.entries.filter((e) => e.date >= from && e.date <= to).map((entry) => ({ date: entry.date, payee: entry.payee, note: entry.note, entry }));
        const currencies = new Set(book.entries.flatMap((e) => e.postings.filter((p) => p.account === account || p.account.startsWith(`${account}:`)).map((p) => p.currency)));
        return [...currencies].flatMap((currency) => postings(book, account, { from, to, currency }).map((p) => ({ ...p, currency })));
    }
    get years() { return [...new Set(this.months.map((m) => yearOf(`${m}-01`, this.book.year).from.slice(0, 4)))]; }
    /**
     * A report by its name in REPORTS: report('income', { year: 2026, by: 'quarter' }). This year's
     * goes to the end of this month. 'forecast' is not a Report but lib/ledger's forecast.
     */
    report(kind, { year = yearOf(this.today, this.book.year).from.slice(0, 4), by } = {}) {
        const { book, today } = this, y = yearOf(`${year}-${book.year}`, book.year), going = today >= y.from && today <= y.to, span = { from: y.from, to: going ? monthEnd(today) : y.to }, on = going ? today : y.to;
        switch (kind) {
        case 'income': return income(book, { ...span, by });
        case 'balance': return balance(book, { on, beside: book.entries.some((e) => e.date < y.from) ? [monthEnd(addMonths(y.from, -1))] : [] });
        case 'cash': return cashFlow(book, { ...span, by });
        case 'budget': return budget(book, span);
        case 'owed': return aging(book, { on });
        case 'owing': return aging(book, { on, side: 'purchases' });
        case 'taxes': return taxes(book, span);
        case 'forecast': return forecast(book, { on });
        default: return fail(`There is no report '${kind}'; there are ${listed(Object.keys(REPORTS), 20)}.`);
        }
    }
    /** What there is to know at once, for a line of the page and for agents. */
    get summary() { const { book, faults, bank } = this, bad = faults.filter((f) => f.severity !== 'note').length; return `${book.title || 'A book'}: ${count(book.entries.length, 'entry', 'entries')} up to ${book.lastDay}${book.closedTo ? `, closed to ${book.closedTo}` : ''}. ${bad ? `${count(bad, 'thing')} to look into.` : 'Nothing is amiss.'}${bank && bank.asks.length ? ` ${count(bank.asks.length, 'question')} about ${bank.name}.` : ''}`; }
}
