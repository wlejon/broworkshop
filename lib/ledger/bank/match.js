// lib/ledger/bank/match.js: what a bank's lines are in the book. Each line is seen before,
// an entry that is there, the payment of a document, one half of a transfer, or new; new ones
// are sorted by the book's rules and by what was sorted before. Every answer has its reason,
// and what is not sure is a question, never an entry.
//
//     const plan = reconcile(book, readBank(bytes));
//     plan.text;                                   // what would be done, and why
//     plan.questions;                              // [{ id, question, options }]
//     plan.apply({ [plan.questions[0].id]: 'Expenses:Tools' });
//
// A booked line leaves its key in the entry's `bank:`, by which it is known the next time.

import { LedgerError, count, daysBetween, listed, plain, simple, sum } from '../money.js';
import { nameOf, rootOf, under } from '../book.js';
import { keyOf, isSale, openDocuments, payKey } from '../documents.js';

const NEAR = 5, TRANSFER = 4;
const bare = (s) => String(s || '').replace(/\s+/g, '').toUpperCase();
const fail = (s) => { throw new LedgerError(s); };

function hash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); }
/** Keys of a statement's lines: the bank's own reference, else a mark of the line and which of its equals it is. */
export function keysOf(statement, account) {
    const seen = new Map(), refs = new Map();
    for (const l of statement.lines) if (l.ref) refs.set(l.ref, (refs.get(l.ref) || 0) + 1);
    return statement.lines.map((l) => {
        // A reference that several lines share (a customer's number, 'NOTPROVIDED') tells none of them.
        const own = l.ref && refs.get(l.ref) === 1 ? `${l.date} ${l.amount} ${l.ref}` : `${l.date} ${l.amount} ${simple(l.payee)} ${simple(l.text)}`, n = (seen.get(own) || 0) + 1;
        seen.set(own, n);
        return hash(`${account} ${own} ${n}`);
    });
}
const bankOf = (e) => String((e.meta && e.meta.bank) || '').split(',').map((s) => s.trim()).filter(Boolean);

// ---- names --------------------------------------------------------------------------------

const EMPTY = new Set('the a an and of for to in at by van de het een en der die das und von zu le la les du des et payment betaling card pas pin pos sepa overboeking ideal transaction transactie ref nr no inv invoice factuur rechnung bv nv gmbh ltd inc llc co www com nl jan feb mar apr may jun jul aug sep oct nov dec'.split(' '));
const wordsOf = (s) => [...new Set(simple(s).split(' ').filter((w) => w.length > 2 && !/^\d+$/.test(w) && !EMPTY.has(w)))];
/** A payee without the numbers and days banks add to it. */
const known = (s) => simple(s).split(' ').filter((w) => !/\d/.test(w)).join(' ');
const alike = (a, b) => { const x = wordsOf(a), y = wordsOf(b), n = x.filter((w) => y.includes(w)).length; return x.length && y.length ? n / Math.min(x.length, y.length) : 0; };

/**
 * What was sorted before, on the accounts of banks: guess(line) gives { account, sure, reason,
 * options }. By payee first, then by the one word that always went to the same account.
 */
export function learn(book, banks) {
    const payees = new Map(), tokens = new Map(), split = new Map(), add = (m, k, account, e) => { if (!m.has(k)) m.set(k, new Map()); const o = m.get(k); if (!o.has(account)) o.set(account, []); o.get(account).push(e); };
    for (const e of book.entries) {
        if (e.from || e.flag === '!' || (e.meta.pays)) continue;
        const bank = e.postings.filter((p) => banks.includes(p.account)), other = e.postings.filter((p) => !banks.includes(p.account));
        if (!bank.length || !other.length) continue;
        const way = bank[0].amount < 0 ? 'out' : 'in';
        if (other.length > 1) { split.set(`${way} ${known(e.payee)}`, [...new Set(other.map((p) => p.account))]); continue; }
        if (known(e.payee)) add(payees, `${way} ${known(e.payee)}`, other[0].account, e);
        for (const w of wordsOf(`${e.payee} ${e.note}`)) add(tokens, `${way} ${w}`, other[0].account, e);
    }
    const rules = book.items.filter((i) => i.kind === 'rule' && !i.faults.length);
    return (line) => {
        const said = simple(`${line.payee} ${line.text}`), way = line.amount < 0 ? 'out' : 'in';
        // The longest rule is the most particular one.
        const rule = rules.filter((r) => ` ${said} `.includes(` ${simple(r.words)} `)).sort((a, b) => b.words.length - a.words.length)[0];
        if (rule) return { account: rule.account, sure: true, reason: `the book's rule says that '${rule.words}' goes to ${rule.account}`, options: [] };
        const ranked = (m) => [...(m || [])].map(([account, l]) => ({ account, n: l.length, last: l[l.length - 1] })).sort((a, b) => b.n - a.n), p = ranked(payees.get(`${way} ${known(line.payee)}`)), all = sum(p, (o) => o.n);
        if (p.length) {
            const [best] = p;
            if (p.length === 1 && best.n > 1) return { account: best.account, sure: true, reason: `all ${best.n} earlier ones of ${line.payee} went to ${best.account}`, options: [] };
            return { account: best.account, sure: false, reason: p.length === 1 ? `${line.payee} was there once, and went to ${best.account}` : `of ${all} earlier ones of ${line.payee}, ${listed(p.map((o) => `${o.n} went to ${o.account}`))}`, options: p.map((o) => o.account) };
        }
        const parts = split.get(`${way} ${known(line.payee)}`);
        if (parts) return { account: null, sure: false, reason: `earlier ones of ${line.payee} were divided over ${listed(parts)}; enter it by hand and it will be found, or give one account`, options: parts };
        const by = wordsOf(`${line.payee} ${line.text}`).map((w) => ({ w, l: ranked(tokens.get(`${way} ${w}`)) })).filter((o) => o.l.length).sort((a, b) => a.l.length - b.l.length || b.l[0].n - a.l[0].n), clear = by.filter((o) => o.l.length === 1 && o.l[0].n >= 3), to = new Set(clear.map((o) => o.l[0].account));
        if (to.size === 1) return { account: clear[0].l[0].account, sure: true, reason: `all ${clear[0].l[0].n} earlier entries with '${clear[0].w}' went to ${clear[0].l[0].account}`, options: [] };
        const options = [...new Set(by.flatMap((o) => o.l.map((x) => x.account)))].slice(0, 4);
        return { account: null, sure: false, reason: options.length ? `its words were with ${listed(options)} before` : `nobody of the name ${line.payee || '(none)'} was there before`, options };
    };
}

// ---- lines and the book ---------------------------------------------------------------------

/** The book's account a statement is of: by `iban:` or `number:` under the account, or as `accounts` says. */
export function accountFor(book, statement, accounts) {
    if (typeof accounts === 'string') return accounts;
    const id = bare(statement.account), told = Object.entries(accounts || {}).find(([k]) => bare(k) === id);
    if (told) return told[1];
    const a = id && book.accounts.find((x) => bare(x.meta.iban) === id || bare(x.meta.number) === id);
    return a ? a.name : fail(`The statement is of ${statement.account || 'an account it does not name'}, which no account of the book has as its "iban:" or "number:". Say which it is: { accounts: 'Assets:Bank' }.`);
}

/**
 * reconcile(book, statements, { accounts, near }) as a Plan. `accounts` is the book's account,
 * or { number: account }; `near` is how many days an entry may be from its line.
 */
export function reconcile(book, statements, { accounts, near = NEAR } = {}) {
    const plan = new Plan(book), seen = new Set(book.entries.flatMap(bankOf)), used = new Map(), lines = [];
    const open = statements.find((s) => s.questions.length);
    if (open) fail(`A statement has a question of its own that comes first: ${open.questions[0].question}`);
    const own = book.accounts.filter((a) => a.meta.iban || a.meta.number || a.meta.cash === 'yes');
    for (const s of statements) {
        const account = accountFor(book, s, accounts), keys = keysOf(s, account);
        if (!book.account(account)) fail(`The account ${account} is not declared.`);
        s.lines.forEach((l, i) => lines.push({ ...l, account, key: keys[i] }));
        if (s.closing !== null && s.to) plan.closing.push({ account, date: s.to, amount: s.closing, currency: s.currency });
    }
    const banks = [...new Set([...own.map((a) => a.name), ...lines.map((l) => l.account)])], guess = learn(book, banks), steps = new Map();
    const say = (l, step) => steps.set(l, { line: l, ...step }), cash = (l) => book.money(l.amount, l.currency);
    lines.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

    for (const l of lines) {
        if (seen.has(l.key)) say(l, { does: 'seen', reason: 'it was read before' });
        seen.add(l.key);
    }
    // Entries that are there: the same amount on the same account, some days apart at most.
    const candidates = (l) => book.entries.filter((e) => !e.from && !(used.get(e) || []).includes(l.account) && Math.abs(daysBetween(e.date, l.date)) <= near && l.amount && sum(e.postings.filter((p) => p.account === l.account && p.currency === l.currency), (p) => p.amount) === l.amount && !taken(e, l.account));
    const taken = (e, account) => { const n = bankOf(e).length; return n > 0 && n >= e.postings.filter((p) => banks.includes(p.account)).length && e.postings.some((p) => p.account === account); };
    for (const l of lines) {
        if (steps.has(l)) continue;
        const c = candidates(l).map((entry) => ({ entry, same: alike(`${entry.payee} ${entry.note}`, `${l.payee} ${l.text}`), off: Math.abs(daysBetween(entry.date, l.date)) })).sort((a, b) => b.same - a.same || a.off - b.off);
        if (!c.length) continue;
        const [a, b] = c;
        if (a.same > 0 || c.length === 1 && !wordsOf(a.entry.payee).length) {
            if (!b || a.same > b.same || a.off < b.off) { used.set(a.entry, [...(used.get(a.entry) || []), l.account]); say(l, { does: 'match', entry: a.entry, reason: `${nameOf(a.entry)} has the same amount${a.same ? ' and name' : ''}, ${a.off ? `${count(a.off, 'day')} apart` : 'on the same day'}` }); continue; }
        }
        say(l, { does: 'ask', reason: c.length > 1 ? `${c.length} entries have this amount` : `${nameOf(a.entry)} has this amount but another name`, options: [...c.slice(0, 4).map((x) => ({ answer: nameOf(x.entry), entry: x.entry })), { answer: 'new' }] });
    }
    // Two of one's own accounts, the same sum out of one and into the other.
    const named = (l, account) => { const a = book.account(account), id = a && bare(a.meta.iban || a.meta.number); return !!id && (bare(l.other) === id || bare(l.text).includes(id)); };
    for (const l of lines) {
        if (steps.has(l) || l.amount >= 0) continue;
        const c = lines.filter((m) => !steps.has(m) && m.account !== l.account && m.amount === -l.amount && m.currency === l.currency && Math.abs(daysBetween(l.date, m.date)) <= TRANSFER), sure = c.filter((m) => named(l, m.account) || named(m, l.account));
        if (sure.length) { const m = sure[0]; say(l, { does: 'transfer', other: m, account: m.account, reason: `the statement of ${m.account} has the same sum coming in on ${m.date}, and names this account or is named here` }); say(m, { does: 'half', other: l, reason: `it is the other side of the line of ${l.date} on ${l.account}` }); } else if (c.length) {
            const m = c[0];
            say(l, { does: 'ask', other: m, reason: `${m.account} has the same sum coming in on ${m.date}, but neither line names the other account`, options: [{ answer: 'transfer', other: m }, { answer: 'new' }] });
        }
    }
    for (const l of lines) if (!steps.has(l)) { const a = own.find((x) => x.name !== l.account && named(l, x.name)); if (a) say(l, { does: 'new', account: a.name, reason: `it names ${a.name}, an account of one's own` }); }

    // Payments of invoices and bills.
    const docs = openDocuments(book), paid = new Map();
    for (const l of lines) {
        if (steps.has(l)) continue;
        const words = ` ${simple(`${l.payee} ${l.text}`)} `, squeezed = words.replace(/ /g, ''), mine = docs.filter((s) => s.currency === l.currency && (isSale(s.doc) === (s.doc.kind === 'credit' || s.doc.kind === 'bill-credit' ? l.amount < 0 : l.amount > 0))).map((s) => ({ s, open: s.open - (paid.get(s.doc) || 0) })).filter((x) => x.open > 0);
        const has = (n) => { const k = simple(n); return k.length > 2 && (words.includes(` ${k} `) || (k.replace(/ /g, '').length > 5 && squeezed.includes(k.replace(/ /g, '')))); };
        const by = mine.filter((x) => has(x.s.doc.number)), v = Math.abs(l.amount), all = sum(by, (x) => x.open), settle = (list, sum_, reason) => { for (const x of list) paid.set(x.s.doc, (paid.get(x.s.doc) || 0) + Math.min(x.open, sum_)); say(l, { does: 'pay', documents: list.map((x) => x.s.doc), reason }); };
        if (by.length && v === all) settle(by, v, `it names ${listed(by.map((x) => keyOf(x.s.doc)))} and is just what is open`);
        else if (by.length === 1 && v < all) settle(by, v, `it names ${keyOf(by[0].s.doc)}, of which ${book.money(all - v, l.currency)} stays open`);
        else if (by.length) say(l, { does: 'ask', reason: `it names ${listed(by.map((x) => keyOf(x.s.doc)))}, for which ${book.money(all, l.currency)} is open, not ${book.money(v, l.currency)}`, options: [{ answer: `pays ${by.map((x) => payKey(x.s.doc)).join(', ')}`, documents: by.map((x) => x.s.doc) }, { answer: 'new' }] });
        else {
            const same = mine.filter((x) => x.open === v), who = same.filter((x) => alike(x.s.doc.party, `${l.payee} ${l.text}`) >= 0.5);
            if (who.length === 1) settle(who, v, `it is just what is open of ${keyOf(who[0].s.doc)}, and from the same name`);
            else if (same.length) say(l, { does: 'ask', reason: `it is as much as is open of ${listed(same.map((x) => keyOf(x.s.doc)))}, but does not name ${same.length > 1 ? 'one of them' : 'it'}`, options: [...same.slice(0, 4).map((x) => ({ answer: `pays ${payKey(x.s.doc)}`, documents: [x.s.doc] })), { answer: 'new' }] });
        }
    }
    for (const l of lines) {
        if (steps.has(l)) continue;
        const g = guess(l);
        if (g.sure) say(l, { does: 'new', account: g.account, reason: g.reason });
        else say(l, { does: 'ask', reason: g.reason, options: g.options.map((a) => ({ answer: a, account: a })) });
    }
    plan.steps = lines.map((l) => steps.get(l));
    plan.steps.forEach((s) => { if (s.does === 'ask') { s.id = s.line.key; s.question = `${s.line.date}, ${cash(s.line)}, ${[s.line.payee, s.line.text].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(': ') || 'without a name'}: what is it? ${s.reason[0].toUpperCase()}${s.reason.slice(1)}.`; } });
    return plan;
}

/** What would be done with a bank's lines. */
export class Plan {
    constructor(book) { this.book = book; this.steps = []; this.closing = []; this.done = false; }
    get questions() { return this.steps.filter((s) => s.does === 'ask').map(({ id, question, options }) => ({ id, question, options: options.map((o) => o.answer) })); }
    count(does) { return this.steps.filter((s) => s.does === does).length; }
    get text() {
        const say = { seen: 'known', match: 'found', transfer: 'moved', half: 'moved', pay: 'pays', new: 'new', ask: 'ASK' };
        return this.steps.map((s) => `${s.line.date} ${plain(s.line.amount, s.line.currency, this.book.units).padStart(12)} ${say[s.does].padEnd(5)} ${s.line.payee || s.line.text}${s.account ? ` -> ${s.account}` : ''}: ${s.reason}.`).join('\n');
    }
    /**
     * Books it. `answers` has for a question's id one of its options, an account, 'transfer',
     * 'new Expenses:Tools' where 'new' was an option, or 'leave'. Lines asked about and not
     * answered are not booked. Gives { added, matched, left, says }.
     */
    apply(answers = {}) {
        if (this.done) fail('This was booked already.');
        const { book } = this, out = { added: [], matched: [], left: [], says: '' }, wrong = Object.keys(answers).filter((k) => !this.steps.some((s) => s.id === k));
        if (wrong.length) fail(`There is no question '${wrong[0]}'.`);
        const work = this.steps.map((s) => (s.does === 'ask' ? this._answered(s, answers[s.id]) : s));
        for (const { does, line } of work) if (!['seen', 'match', 'left'].includes(does) && line.date <= book.closedTo) fail(`The line of ${line.date}, ${line.payee}, is in a period that is closed.`);
        this.done = true;
        // The other half of a transfer is booked with the first.
        const halves = new Set(work.filter((s) => s.does === 'transfer').map((s) => s.other));
        for (const s of work) {
            const l = s.line;
            if (halves.has(l)) continue;
            if (s.does === 'left') out.left.push(l);
            else if (s.does === 'match') { s.entry.meta.bank = [...bankOf(s.entry), l.key].join(', '); out.matched.push(s.entry); } else if (s.does === 'transfer') out.added.push(book.add({ date: l.date, payee: 'Transfer', note: l.text || l.payee, meta: { bank: `${l.key}, ${s.other.key}` }, postings: [[l.account, l.amount, l.currency], [s.other.account, -l.amount, l.currency]] })); else if (s.does === 'pay') {
                const on = s.documents.map((d) => book.entries.find((e) => e.from === d).postings[0].account)[0];
                out.added.push(book.add({ date: l.date, payee: s.documents[0].party, note: l.text === s.documents[0].party ? '' : l.text, meta: { pays: s.documents.map(payKey).join(', '), bank: l.key }, postings: [[l.account, l.amount, l.currency], [on, -l.amount, l.currency]] }));
            } else if (s.does === 'new') out.added.push(book.add({ date: l.date, payee: l.payee, note: l.text === l.payee ? '' : l.text, meta: { bank: l.key }, postings: [[l.account, l.amount, l.currency], [s.account, -l.amount, l.currency]] }));
        }
        book._touch();
        const off = this.closing.map((c) => ({ ...c, have: book.balance(c.account, { to: c.date, currency: c.currency }) })).filter((c) => c.have !== c.amount);
        out.says = [`${count(out.added.length, 'entry', 'entries')} added, ${out.matched.length} found, ${this.count('seen')} read before, ${count(out.left.length, 'line')} left to be asked.`, ...off.map((c) => `The bank has ${book.money(c.amount, c.currency)} on ${c.account} at the end of ${c.date}; the book has ${book.money(c.have, c.currency)}.`)].join(' ');
        return out;
    }
    _answered(s, said) {
        if (said === undefined || said === 'leave') return { ...s, does: 'left' };
        const o = s.options.find((x) => x.answer === said), to = String(said).replace(/^new\s+/, '');
        if (o && o.entry) return { ...s, does: 'match', entry: o.entry };
        if (o && o.other) return { ...s, does: 'transfer', other: o.other };
        if (o && o.documents) return { ...s, does: 'pay', documents: o.documents };
        if (this.book.account(to) && !under(to, s.line.account)) return { ...s, does: 'new', account: to };
        return fail(`'${said}' does not answer "${s.question}" Give ${listed([...s.options.map((x) => x.answer), 'an account', "'leave'"], 9)}.`);
    }
}

/** Accounts a statement's lines most often go to, for a list to choose from. */
export const categories = (book) => book.accounts.filter((a) => ['Income', 'Expenses'].includes(rootOf(a.name))).map((a) => a.name);
