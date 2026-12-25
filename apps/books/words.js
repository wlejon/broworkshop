// apps/books/words.js: a sentence turned into something done to the book. It is a small set of
// plain forms, matched one after another. What fits none is refused with examples. What a
// sentence leaves open (which account, which tax) is taken from what the book did before with the
// same thing, and is otherwise asked: an Unsure has the sentences that would each answer it.
//
//     const does = understand('invoice Mill Bakery 12 hours at 60, 14 days', book, '2026-03-02');
//     does(book);      // { said: 'Invoice 2026-014 to Mill Bakery ...', number: '2026-014' }

import { LedgerError, addDays, creditFor, findDocument, isCash, issue, keyOf, pay, putDocument, statusOf, totalsOf } from '/lib/ledger/index.js';
import { Lost } from '/lib/kit/plainly.js';
import { daysBetween, isDay, listed, simple } from '/lib/ledger/money.js';
import { ROOTS, rootOf } from '/lib/ledger/book.js';
import { isCredit, isSale } from '/lib/ledger/documents.js';

export const EXAMPLES = [
    'invoice Mill Bakery 12 hours at 60 and 3 loaves at 4.50, 14 days', '2026-014 is paid', 'credit 2026-014', 'spent 45.20 at Hammer House on tools', 'received 50 from Aunt Mary for fees',
    'party Mill Bakery, address 3 Mill Lane, postcode 1011 AB, city Merrowan', 'fuel goes to Expenses:Van', 'account Expenses:Garden', 'budget 200 a month for rent', 'Cash holds 232.50 on 30 June', 'close to 2026-03-31',
];

/** Something a sentence leaves open. `options` are [{ label, sentence }], each a sentence that says it. */
export class Unsure extends Error {
    constructor(question, options = []) { super(question); this.name = 'Unsure'; this.options = options; }
}
const fail = (s) => { throw new LedgerError(s); };

const DATE = String.raw`\d{4}-\d{2}-\d{2}|\d{1,2}(?:st|nd|rd|th)? [a-z]{3,9}(?: \d{4})?|today|yesterday`, SUM = String.raw`\d[\d.,]*`, ACCOUNT = `(?:${ROOTS.join('|')})(?::[^,:]+)+`;
/** A form: %D a day, %W the day at its end that may be left out, %S a sum, %A an account written in full. */
const form = (text) => new RegExp(`^${text.replaceAll('%W', `(?:,? (?:on )?(${DATE}))?`).replaceAll('%D', `(${DATE})`).replaceAll('%S', `(${SUM})`).replaceAll('%A', `(${ACCOUNT})`)}$`, 'i');
export const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const capital = (s) => s[0].toUpperCase() + s.slice(1);

/** '2026-03-05' of '5 March': of the years it may be in, the one nearest to today, or with `past` the last one that has been. */
export function dayOf(text, today, { past = false } = {}) {
    const s = text.trim().toLowerCase();
    if (s === 'today') return today;
    if (s === 'yesterday') return addDays(today, -1);
    if (isDay(s)) return s;
    const m = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]+)(?: (\d{4}))?$/.exec(s), at = m ? MONTHS.indexOf(m[2].slice(0, 3)) : -1, y = +today.slice(0, 4), years = m && m[3] ? [+m[3]] : [y - 1, y, y + 1];
    const days = at < 0 ? [] : years.map((k) => `${k}-${String(at + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`).filter((d) => isDay(d) && (!past || m[3] || d <= today));
    if (!days.length) fail(`'${text}' is not a day; write 2026-03-31 or 31 March.`);
    return days.sort((a, b) => Math.abs(daysBetween(today, a)) - Math.abs(daysBetween(today, b)))[0];
}
/** '4,50' and '1,204.50' as a decimal with a point. */
function decimalOf(text) {
    const s = text.replace(/[.,]$/, '');
    if (/^\d+,\d{1,2}$/.test(s)) return s.replace(',', '.');
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) || /^\d+(\.\d+)?$/.test(s)) return s.replace(/,/g, '');
    return fail(`'${text}' is not a sum; write 1204.50.`);
}

// ---- what is meant ------------------------------------------------------------------------

/** An account without its heading, as it is said: 'Tools' of 'Expenses:Tools'. */
const named = (account) => account.split(':').slice(1).join(' › ');
/** Has an account begin with what was on it. */
export function begins(book, date, account, sum) {
    if (!book.account('Equity:Start')) book.declare('Equity:Start', []);
    return book.add({ date, payee: 'Opening balance', postings: [[account, sum], ['Equity:Start']] });
}
/** An answer that makes a category of its own: 'new Expenses:Tools', where a name can be one. */
const fresh = (root, words, again) => (/^[^:;,\d][^:;,]*$/.test(words) ? [{ label: `+ ${capital(words)}`, sentence: again(`new ${root}:${capital(words)}`) }] : []);
/** The account some words mean: its name, its last part, or a part only one has. `again(name)` is the sentence with the account in it. With `make`, 'new Expenses:Tools' is one that is not there yet. */
function accountOf(book, words, roots, again, make = false) {
    const own = make && new RegExp(`^new (${ACCOUNT})$`, 'i').exec(words);
    if (own) return own[1];
    const w = simple(words), mine = book.accounts.map((a) => a.name).filter((a) => roots.includes(rootOf(a))), full = mine.filter((a) => a.toLowerCase() === words.trim().toLowerCase()), last = full.length ? full : mine.filter((a) => simple(a.split(':').pop()) === w), some = last.length ? last : mine.filter((a) => ` ${simple(a)} `.includes(` ${w} `));
    if (some.length === 1) return some[0];
    throw new Unsure(some.length ? `'${words}' may be ${listed(some)}. Which is it?` : `No account is called '${words}'. Where does it go?`, [...(some.length || !make ? [] : fresh(roots[0], words, again)), ...(some.length ? some : make ? mine.filter((a) => rootOf(a) === roots[0]) : mine).map((a) => ({ label: a, sentence: again(a) }))]);
}
/** The account money comes from or goes to where a sentence does not say: the only one of cash, or the only one with a number at a bank. */
function cashOf(book, words, again) {
    if (words) return accountOf(book, words, ['Assets', 'Liabilities'], again);
    const all = book.accounts.filter((a) => isCash(book, a.name)), banks = all.filter((a) => a.meta.iban || a.meta.number), one = all.length === 1 ? all : banks;
    if (one.length === 1) return one[0].name;
    // Where all that was ever entered went through one of them, this does too; the reply names it.
    const used = new Set(book.entries.flatMap((e) => e.postings.map((p) => p.account)).filter((a) => all.some((x) => x.name === a)));
    if (used.size === 1) return [...used][0];
    throw new Unsure('Which account does the money go through?', (all.length ? all : book.accounts.filter((a) => rootOf(a.name) === 'Assets')).map((a) => ({ label: a.name, sentence: again(a.name) })));
}
/** A document by its number, or by 'Party number' or 'Party/number'. */
function documentOf(book, words) {
    const s = words.trim().replace(/^(?:invoice|bill|credit note)\s+/i, ''), at = s.lastIndexOf(' '), d = findDocument(book, s) || (at > 0 && findDocument(book, `${s.slice(0, at)}/${s.slice(at + 1)}`));
    return d || fail(`There is no one invoice or bill '${s}'.`);
}

/** The party a sentence begins with: { name, rest, known }. One that is not known ends at a colon, or where the first number begins. */
function partyIn(book, text, again) {
    const names = [...new Set([...book.items.filter((i) => i.kind === 'party').map((i) => i.name), ...book.documents.filter(isSale).map((d) => d.party)])].sort((a, b) => b.length - a.length), low = text.toLowerCase();
    const exact = names.find((n) => low.startsWith(n.toLowerCase()) && /^(?:$|[\s:,])/.test(low.slice(n.length)));
    if (exact) return { name: exact, rest: text.slice(exact.length).replace(/^[\s:,]+/, ''), known: true };
    const m = /^([^:]+?):\s+(.+)$/.exec(text) || /^(.+?),?\s+(\d.*)$/.exec(text);
    if (!m) fail(`'${text}' does not say for whom and what; write "${EXAMPLES[0]}".`);
    const words = simple(m[1]).split(' '), near = names.filter((n) => { const own = simple(n).split(' '); return words.every((w) => own.includes(w)); });
    if (near.length === 1) return { name: near[0], rest: m[2], known: true };
    if (near.length) throw new Unsure(`'${m[1]}' may be ${listed(near)}. Who is it?`, near.map((n) => ({ label: n, sentence: again(`${n}: ${m[2]}`) })));
    return { name: m[1], rest: m[2], known: false };
}

// ---- an invoice ---------------------------------------------------------------------------

/** What may stand at the end of an invoice's sentence. What could be meant of the last line alone needs a comma before it to be of all. */
const ENDS = [
    ['days', '\\s+', String.raw`(?:due |within |in )*(\d{1,3}) days?(?: to pay)?`], ['due', '\\s+', `(?:due|by|due on|due by) (${DATE})`], ['on', '\\s+', `(?:on|dated) (${DATE})`],
    ['tax', ',\\s*', String.raw`(no tax|without tax|tax \S+)`], ['within', ',\\s*', '(prices with tax)'], ['less', ',\\s*', String.raw`less (\d+(?:\.\d+)?\s*%|${SUM})`], ['order', ',\\s*', 'order ([^,]+)'], ['note', ',\\s*', 'note ([^,]+)'], ['to', ',\\s*', `to (${ACCOUNT})`],
].map(([k, before, said]) => [k, new RegExp(`(?:,\\s*|${before})${said}$`, 'i')]);
const UNITS = { hour: 'h', hours: 'h', h: 'h', day: 'day', days: 'days', week: 'week', month: 'month', months: 'months', kg: 'kg', g: 'g', km: 'km', m2: 'm2', litre: 'l', litres: 'l', l: 'l' };
const ITEM = new RegExp(String.raw`^(?:(\d+(?:[.,]\d+)?)\s*(?:x\s+)?)?(.+?)\s+(?:at|for|@)\s+(${SUM})(?:\s+(?:each|per \S+|an? \S+))?(?:\s+less\s+(\d+(?:\.\d+)?)\s*%)?(?:\s+(no tax|without tax|tax \S+))?(?:\s+to\s+(${ACCOUNT}))?$`, 'i');

/** An 'and' after a price begins the next line. */
const AND = new RegExp(String.raw`(\s(?:at|for|@)\s+${SUM}(?:\s+(?:each|per \S+|less \S+|no tax|tax \S+|to \S+))*)\s+and\s+`, 'gi');

/** '12 hours of baking at 60' as a line of an invoice. */
function itemOf(text) {
    const m = ITEM.exec(text.trim()) || fail(`'${text}' is not something at a price; write "12 hours at 60" or "3 loaves at 4.50".`), [, n = '1', what, price, less, tax, to] = m, u = /^(\S+)(?:\s+(?:of\s+)?(.+))?$/.exec(what), unit = UNITS[u[1].toLowerCase()];
    return { quantity: decimalOf(n), unit: unit || '', price: decimalOf(price), text: capital(unit && u[2] ? u[2] : what), ...(less ? { less: `${less}%` } : {}), tax, to };
}
const taxOf = (book, said) => { if (/^(?:no|without) tax$/i.test(said)) return null; const name = said.replace(/^tax\s+/i, ''), t = book.taxes.find((x) => x.name.toLowerCase() === name.toLowerCase()); return t ? t.name : fail(`The book has no tax '${name}'; it has ${listed(book.taxes.map((x) => x.name)) || 'none'}.`); };

function invoice(sentence, text, book, today) {
    const again = (rest) => `invoice ${rest}`, who = partyIn(book, text, again), end = {}, notes = [];
    let rest = who.rest;
    for (let found = true; found;) {
        found = false;
        for (const [k, re] of ENDS) { const m = re.exec(rest); if (m && end[k] === undefined) { end[k] = m[1].trim(); rest = rest.slice(0, m.index); found = true; break; } }
    }
    const items = rest.replace(AND, '$1, ').split(/\s*,\s+(?:and\s+)?/).filter(Boolean).map(itemOf), before = book.documents.filter((d) => isSale(d) && !isCredit(d)).reverse(), old = before.flatMap((d) => d.lines.map((l) => ({ text: simple(l.text), to: l.to || d.meta.to, tax: l.tax || null })));
    if (!items.length) fail(`The sentence does not say what is invoiced; write "${EXAMPLES[0]}".`);
    const income = book.accounts.filter((a) => rootOf(a.name) === 'Income').map((a) => a.name), taxes = book.taxes.filter((t) => t.meta.sales), all = end.tax === undefined ? undefined : taxOf(book, end.tax);
    const lines = items.map((it) => {
        const was = old.find((o) => o.text === simple(it.text)), named = it.to || end.to, to = named ? accountOf(book, named, ROOTS, (a) => sentence.replace(named, a)) : was ? was.to : income.length === 1 ? income[0] : null;
        if (!to) throw new Unsure(`Which income is '${it.text}'?`, income.map((a) => ({ label: a, sentence: `${sentence}, to ${a}` })));
        let tax = it.tax ? taxOf(book, it.tax) : all;
        if (tax === undefined) {
            const others = new Set(old.filter((o) => o.to === to).map((o) => o.tax));
            if (was) ({ tax } = was); else if (!taxes.length) tax = null; else if (others.size === 1) [tax] = others;
            else throw new Unsure(`Which tax is on '${it.text}'?`, [...taxes.map((t) => ({ label: `${t.name}, ${t.rate}%`, sentence: `${sentence}, tax ${t.name}` })), { label: 'No tax', sentence: `${sentence}, no tax` }]);
            if (taxes.length) notes.push(`${it.text} has ${tax ? `the tax ${tax}` : 'no tax'}, as before.`);
        }
        if (!named && income.length > 1) notes.push(`${it.text} goes to ${to}, as before.`);
        const { quantity, unit, price, less } = it;
        return { quantity, unit, price, text: it.text, ...(less ? { less } : {}), ...(tax ? { tax } : {}), to };
    });
    const date = end.on ? dayOf(end.on, today) : today, last = before.find((d) => d.meta.due), days = end.due ? null : end.days !== undefined ? +end.days : last ? daysBetween(last.date, last.meta.due) : null;
    if (end.days === undefined && !end.due && days !== null) notes.push(`It is due in ${days} days, as ${last.number} was.`);
    if (!book.party(who.name)) notes.push(`${who.name} has no address yet.`);
    const meta = { ...(end.due ? { due: dayOf(end.due, today) } : {}), ...(end.less ? { less: /%/.test(end.less) ? end.less.replace(/\s/g, '') : decimalOf(end.less) } : {}), ...(end.within ? { prices: 'with tax' } : {}), ...(end.order ? { order: end.order } : {}), ...(end.note ? { note: end.note } : {}) };
    return (b) => { const d = issue(b, { date, party: who.name, days, meta, lines }), t = totalsOf(b, d); return { said: [`Invoice ${d.number} to ${d.party} for ${b.money(t.total, t.currency)}.`, ...notes].join(' '), number: d.number }; };
}

// ---- all forms ----------------------------------------------------------------------------

const WHAT_FOR = 'What was it for?';
const FORMS = [
    [String.raw`credit (.+?)%W`, (book, today, [, key, on]) => {
        const d = documentOf(book, key), n = d.number;
        if (!isSale(d) || isCredit(d)) fail(`${keyOf(d)} is no invoice of ours; only those are credited.`);
        return (b) => { const c = creditFor(b, findDocument(b, keyOf(d)), on ? dayOf(on, today) : today); return { said: `Credit note ${c.number} for all of ${n}.`, number: c.number }; };
    }],
    [String.raw`(.+?) (?:is|was) paid(?: with %S)?(?: (?:into|from) (.+?))?%W`, (book, today, [s, key, amount, through, on]) => {
        const d = documentOf(book, key), k = keyOf(d), day = on ? ` on ${on}` : '', account = cashOf(book, through, (a) => `${key} is paid${amount ? ` with ${amount}` : ''} into ${a}${day}`);
        return (b) => { const e = pay(b, { date: on ? dayOf(on, today, { past: true }) : today, account, amount: amount && decimalOf(amount), documents: [k] }); return { said: `${b.money(Math.abs(e.postings[0].amount), e.postings[0].currency)} on ${named(account)}. ${statusOf(b, findDocument(b, k)).sentence}`, number: k }; };
    }],
    [String.raw`(spent|paid|received|got) %S(?: ([A-Z]{3}))? (?:at|to|from) (.+?)(?: (?:on|for) (?!\d|today|yesterday)(.+?))?(?: (?:from|into) (.+?))?%W`, (book, today, [, verb, amount, currency, payee, what, through, on]) => {
        const out = /spent|paid/i.test(verb), sum = decimalOf(amount), said = (w, t) => `${verb} ${amount}${currency ? ` ${currency}` : ''} ${out ? 'at' : 'from'} ${payee}${w ? ` for ${w}` : ''}${t ? ` ${out ? 'from' : 'into'} ${t}` : ''}${on ? ` on ${on}` : ''}`;
        const roots = out ? ['Expenses', 'Assets', 'Liabilities'] : ['Income', 'Assets', 'Liabilities'], last = book.entries.filter((e) => !e.from && simple(e.payee) === simple(payee)).pop(), was = !what && last && last.postings.find((p) => !isCash(book, p.account));
        if (!what && !was) throw new Unsure(WHAT_FOR,book.accounts.filter((a) => rootOf(a.name) === roots[0]).map((a) => ({ label: a.name, sentence: said(a.name, through) })));
        const account = was ? was.account : accountOf(book, what, roots, (a) => said(a, through), true), cash = cashOf(book, through, (a) => said(what || account, a));
        return (b) => { if (!b.account(account)) b.declare(account, []); const e = b.add({ date: on ? dayOf(on, today, { past: true }) : today, payee, postings: [[account, out ? sum : `-${sum}`, currency ? currency.toUpperCase() : undefined], [cash]] }); return { said: `${b.money(Math.abs(e.postings[0].amount), e.postings[0].currency)} ${out ? 'from' : 'into'} ${named(cash)}, for ${named(account)}${was ? ' as the last time' : ''}, on ${e.date}.` }; };
    }],
    // Without a payee: 'spent 24.50 on stamps'. What it was for is an account, or something bought before, or is asked.
    [String.raw`(spent|paid|received|got) %S(?: ([A-Z]{3}))? (?:for|on) (?!\d|today|yesterday)(.+?)(?: (?:from|into) (.+?))?%W`, (book, today, [, verb, amount, currency, what, through, on]) => {
        const out = /spent|paid/i.test(verb), payee = capital(what), side = out ? 'at' : 'from', of = `${verb} ${amount}${currency ? ` ${currency}` : ''} ${side} ${payee}`, rest = `${through ? ` ${out ? 'from' : 'into'} ${through}` : ''}${on ? ` on ${on}` : ''}`;
        let account = null;
        try { account = accountOf(book, what, [out ? 'Expenses' : 'Income'], () => ''); } catch (e) { if (!(e instanceof Unsure)) throw e; }
        try { return understand(`${of}${account ? ` for ${account}` : ''}${rest}`, book, today); } catch (e) {
            if (e instanceof Unsure && e.message === WHAT_FOR) e.options.push(...fresh(out ? 'Expenses' : 'Income', payee, (a) => `${of} for ${a}${rest}`));
            throw e;
        }
    }],
    [String.raw`move %S(?: ([A-Z]{3}))? from (.+?) to (.+?)%W`, (book, today, [, amount, currency, a, z, on]) => {
        const said = (x, y) => `move ${amount}${currency ? ` ${currency}` : ''} from ${x} to ${y}${on ? ` on ${on}` : ''}`, held = ['Assets', 'Liabilities'], from = accountOf(book, a, held, (x) => said(x, z)), to = accountOf(book, z, held, (x) => said(from, x), true);
        if (from === to) fail('It is moved from one account to another.');
        return (b) => { if (!b.account(to)) b.declare(to, []); const e = b.add({ date: on ? dayOf(on, today, { past: true }) : today, payee: '', note: 'Transfer', postings: [[to, decimalOf(amount), currency ? currency.toUpperCase() : undefined], [from]] }); return { said: `${b.money(Math.abs(e.postings[0].amount), e.postings[0].currency)} moved from ${named(from)} to ${named(to)}, on ${e.date}.` }; };
    }],
    // The day stands for a number that was not told.
    [String.raw`bill from (.+?)(?: number (\S+))? %S(?: ([A-Z]{3}))?(?: for (.+?))?%W`, (book, today, [, who, number, amount, currency, what, on]) => {
        const said = (a) => `bill from ${who}${number ? ` number ${number}` : ''} ${amount}${currency ? ` ${currency}` : ''}${a ? ` for ${a}` : ''}${on ? ` on ${on}` : ''}`, date = on ? dayOf(on, today, { past: true }) : today, was = book.documents.filter((d) => d.kind === 'bill' && simple(d.party) === simple(who)).pop(), before = was && (was.lines[0].to || was.meta.to);
        if (!what && !before) throw new Unsure(WHAT_FOR, book.accounts.filter((a) => rootOf(a.name) === 'Expenses').map((a) => ({ label: a.name, sentence: said(a.name) })));
        const account = what ? accountOf(book, what, ['Expenses', 'Assets'], said, true) : before, n = number || date;
        return (b) => { if (!b.account(account)) b.declare(account, []); const d = putDocument(b, { kind: 'bill', date, number: n, party: who, meta: currency ? { currency: currency.toUpperCase() } : {}, lines: [{ quantity: '1', price: decimalOf(amount), text: named(account), to: account }] }), t = totalsOf(b, d); return { said: `You owe ${who} ${b.money(t.total, t.currency)}, for ${named(account)}.${number ? '' : ` The day stands for the bill's number.`} When it is settled, say “paid ${who}”.`, number: keyOf(d) }; };
    }],
    [String.raw`party ([^,]+?)(?:,\s*(.+))?`, (book, today, [, name, more = '']) => {
        const meta = {};
        for (const s of more.split(/,\s+/).filter(Boolean)) { const m = /^(address|postcode|city|country|email|phone|tax-id|reg-id|iban):?\s+(.+)$/i.exec(s) || fail(`'${s}' is not read; of a party there are address, postcode, city, country, email, phone, tax-id, reg-id and iban.`); meta[m[1].toLowerCase()] = m[2]; }
        return (b) => { const p = b.party(name); if (p) Object.assign(p.meta, meta); else b._add({ kind: 'party', name, meta }); return { said: `${name} is ${p ? 'changed' : 'in the book'}.` }; };
    }],
    [String.raw`(.+?) (?:always )?goes to %A`, (book, today, [, words, to]) => { const account = accountOf(book, to, ROOTS, (a) => `${words} goes to ${a}`); return (b) => { b._add({ kind: 'rule', account, words: simple(words) }); return { said: `What the bank calls '${simple(words)}' goes to ${account} from now on.` }; }; }],
    [String.raw`(?:new |add )?account %A`, (book, today, [, said]) => { const [, account, currency] = /^(.+?)(?: in ([A-Za-z]{3}))?$/.exec(said); return (b) => { b.declare(account, currency ? [currency.toUpperCase()] : []); return { said: `${account} is there.` }; }; }],
    [String.raw`budget %S (?:a|per|each) (month|quarter|year) for (.+?)(?: from %D)?`, (book, today, [, amount, every, what, from]) => { const said = (a) => `budget ${amount} a ${every} for ${a}${from ? ` from ${from}` : ''}`, account = accountOf(book, what, ['Expenses', 'Income'], said), date = from ? dayOf(from, today) : `${today.slice(0, 7)}-01`; return (b) => { const i = b.budget(date, account, decimalOf(amount), `${every.toLowerCase()}ly`); return { said: `The budget of ${account} is ${b.money(i.amount, i.currency)} a ${every.toLowerCase()} from ${date} on.` }; }; }],
    [String.raw`(.+?) (?:began|begins) with (-?)%S`, (book, today, [, what, minus, amount]) => { const account = accountOf(book, what, ['Assets', 'Liabilities'], (a) => `${a} began with ${minus}${amount}`), date = book.entries.map((e) => e.date).sort()[0] || today, sum = `${minus}${decimalOf(amount)}`; return (b) => { begins(b, date < today ? date : today, account, sum); return { said: `${named(account)} began with ${b.money(b.amount(sum))} on ${date < today ? date : today}.` }; }; }],
    [String.raw`(.+?) (?:holds|has) (-?)%S%W`, (book, today, [, what, minus, amount, on]) => { const account = accountOf(book, what, ['Assets', 'Liabilities'], (a) => `${a} holds ${minus}${amount}${on ? ` on ${on}` : ''}`), date = on ? dayOf(on, today, { past: true }) : today, sum = `${minus}${decimalOf(amount)}`; return (b) => { // Where the book has nothing on an account yet, this is what it begins with.
        if (+sum && !b.entries.some((e) => e.date <= date && e.postings.some((p) => p.account === account))) { begins(b, date, account, sum); return { said: `${named(account)} begins at ${b.money(b.amount(sum))} on ${date}.` }; }
        const it = b.assert(date, account, sum), a = b.assertions().find((x) => x.item === it); return { said: a.ok ? `${named(account)} holds ${b.money(a.said, it.currency)} at the end of ${date}, and the book agrees.` : `${named(account)} should hold ${b.money(a.said, it.currency)} at the end of ${date}; the book has ${b.money(a.have, it.currency)}.` }; }; }],
    [String.raw`close(?: the book)?(?: to| at)? %D`, (book, today, [, on]) => { const date = dayOf(on, today); return (b) => { b.close(date); return { said: `The book is closed to ${date}: what is changed before that is found and named.` }; }; }],
].map(([text, make]) => [form(text), make]);

/** What a sentence does, as a function of a book that gives { said, number }, `number` being the invoice or bill it was about; throws Unsure or a LedgerError. */
export function understand(sentence, book, today) {
    const s = sentence.trim().replace(/\s+/g, ' ').replace(/[.!]$/, ''), i = /^(?:make |write )?(?:an )?invoice(?: for| to)?\s+(.+)$/i.exec(s);
    if (i) return invoice(`invoice ${i[1]}`, i[1], book, today);
    for (const [re, make] of FORMS) { const m = re.exec(s); if (m) return make(book, today, m); }
    throw new Lost(sentence, 'Say what was spent, received or invoiced, and how much, as in “bought paint for 45”');
}
