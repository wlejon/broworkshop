// apps/books/asks.js: a question answered from the open book, in a line; nothing is changed.
//
//     asked('who owes me money?', book, '2026-02-01')     // { say: 'Mill Bakery owes 145.20 EUR', go: ['documents', 'open'] }

import { addDays, findDocument, isCash, keyOf, monthEnd, openDocuments, statusOf, yearOf } from '/lib/ledger/index.js';
import { isCredit, isSale } from '/lib/ledger/documents.js';
import { count, daysBetween, listed, monthStart, simple } from '/lib/ledger/money.js';
import { Lost } from '/lib/kit/plainly.js';
import { rootOf } from '/lib/ledger/book.js';
import { MONTHS } from './words.js';

/** What can be asked, for the field and for a question that was not understood. */
export const ASKS = ['who owes me money?', 'how much did I spend this year?', 'what do I spend most on?', 'how much is in the bank?', 'how much did I earn last month?', 'how am I doing?'];

const form = (text) => new RegExp(`^(?:${text})$`, 'i'), capital = (s) => s[0].toUpperCase() + s.slice(1);
const WHEN = String.raw`(?: (?:in |for |during |so far )?((?:this|last) (?:week|month|year)|today|yesterday|\d{4}|(?:${MONTHS.join('|')})[a-z]*(?: \d{4})?))?`;
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** The words of a name, one and many alike, so that 'tool' finds Tools. */
const stem = (s) => simple(s).split(' ').map((w) => w.replace(/(?!^)s$/, '')).join(' ');
const has = (name, words) => ` ${stem(name)} `.includes(` ${stem(words)} `);
const last = (account) => account.split(':').slice(1).join(' › ');
const sayDay = (d, today) => `${+d.slice(8)} ${LONG[+d.slice(5, 7) - 1]}${d.slice(0, 4) === today.slice(0, 4) ? '' : ` ${d.slice(0, 4)}`}`;

/** The days some words mean, this year when there are none: { from, to, say }. */
function spanOf(words, book, today) {
    const w = (words || 'this year').toLowerCase(), year = yearOf(today, book.year), month = (d, say) => ({ from: monthStart(d), to: monthEnd(d), say });
    if (w === 'today') return { from: today, to: today, say: 'today' };
    if (w === 'yesterday') return { from: addDays(today, -1), to: addDays(today, -1), say: w };
    if (/ week$/.test(w)) { const monday = addDays(today, -((new Date(`${today}T00:00Z`).getUTCDay() + 6) % 7) - (/^last/.test(w) ? 7 : 0)); return { from: monday, to: addDays(monday, 6), say: w }; }
    if (w === 'this month') return month(today, w);
    if (w === 'last month') return month(addDays(monthStart(today), -1), w);
    if (w === 'this year') return { ...year, say: w };
    if (w === 'last year') return { ...yearOf(addDays(year.from, -1), book.year), say: w };
    if (/^\d{4}$/.test(w)) return { ...yearOf(`${w}-${book.year}`, book.year), say: `in ${w}` };
    const at = MONTHS.indexOf(w.slice(0, 3)), y = (/\d{4}$/.exec(w) || [])[0], two = String(at + 1).padStart(2, '0'), own = y || (`${today.slice(0, 4)}-${two}` <= today.slice(0, 7) ? today.slice(0, 4) : String(today.slice(0, 4) - 1));
    return month(`${own}-${two}-01`, `in ${LONG[at]}${own === today.slice(0, 4) ? '' : ` ${own}`}`);
}

/** What came in ('Income') or went out ('Expenses') by account and by name, up to today, in the book's currency. */
function flow(book, root, { from, to }, today) {
    const accounts = new Map(), names = new Map(), add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
    let sum = 0;
    for (const e of book.entries) {
        if (e.date < from || e.date > to || e.date > today) continue;
        for (const p of e.postings) {
            if (rootOf(p.account) !== root) continue;
            const v = book.booked(p, e.date) * (root === 'Income' ? -1 : 1);
            sum += v; add(accounts, p.account, v); if (e.payee) add(names, e.payee, v);
        }
    }
    return { sum, accounts, names };
}
const most = (map) => [...map].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);

/** What was spent or earned, all of it or with one thing or name. */
function moved(book, today, root, words, when) {
    const span = spanOf(when, book, today), f = flow(book, root, span, today), out = root === 'Expenses', verb = out ? 'spent' : 'earned', go = ['showReport', 'income'];
    if (!words) return { say: f.sum ? `You ${verb} ${book.money(f.sum)} ${span.say}` : `Nothing ${verb} ${span.say}`, go };
    const mine = book.accounts.map((a) => a.name).filter((a) => rootOf(a) === root && has(last(a), words)), total = (map, fits) => [...map].reduce((s, [k, v]) => s + (fits(k) ? v : 0), 0);
    if (mine.length) { const v = total(f.accounts, (k) => mine.includes(k)), name = listed(mine.map(last)); return { say: v ? `You ${verb} ${book.money(v)} ${out ? 'on' : 'with'} ${name} ${span.say}` : `Nothing ${verb} ${out ? 'on' : 'with'} ${name} ${span.say}`, go: ['account', mine[0]] }; }
    const who = [...new Set(book.entries.map((e) => e.payee).filter((n) => n && has(n, words)))];
    if (!who.length) throw new Error(`Nothing in the book is called '${words}'`);
    const v = total(f.names, (k) => who.includes(k));
    return { say: v ? `You ${verb} ${book.money(v)} ${out ? 'at' : 'from'} ${listed(who, 3)} ${span.say}` : `Nothing ${verb} ${out ? 'at' : 'from'} ${listed(who, 3)} ${span.say}`, go };
}

/** What is open, by name, the most first. */
function open(book, today, side, late) {
    const list = openDocuments(book, { on: today, side }).filter((s) => s.open > 0 && !isCredit(s.doc) && (!late || s.days)), by = new Map();
    for (const s of list) { const k = `${s.doc.party}\n${s.currency}`; by.set(k, (by.get(k) || 0) + s.open); }
    const go = ['documents', side === 'sales' ? 'open' : 'bills'], each = [...by].sort((a, b) => b[1] - a[1]).map(([k, v]) => { const [name, c] = k.split('\n'); return [name, book.money(v, c)]; });
    if (!each.length) return { say: late ? 'Nothing is late' : side === 'sales' ? 'Nobody owes you anything' : 'You owe nothing', go };
    if (late) return { say: `Late: ${listed(list.map((s) => `${s.doc.party} ${book.money(s.open, s.currency)}, ${count(s.days, 'day')}`), 4)}`, go };
    if (side === 'sales') return { say: listed(each.map(([name, v], i) => `${name}${i ? '' : ' owes'} ${v}`), 5), go };
    return { say: `You owe ${listed(each.map(([name, v]) => `${name} ${v}`), 5)}`, go };
}

function documents(book, today, words) {
    const s = words.replace(/^(?:the |my )?(?:last |open )?(?:invoices?|bills?)(?: from| to| of| for)?(?: |$)/i, '').trim(), one = s && findDocument(book, s), all = book.documents.filter((d) => !isCredit(d) && !(d.faults || []).length);
    if (one) return [statusOf(book, one, today)];
    const some = all.filter((d) => (s ? has(d.party, s) : isSale(d) === !/bill/i.test(words))).map((d) => statusOf(book, d, today)), still = some.filter((d) => d.open > 0);
    if (!some.length) throw new Error(s ? `There is no invoice or bill of '${s}'` : 'There is no invoice or bill yet');
    return still.length ? still : some.slice(-1);
}
function paid(book, today, words) {
    const list = documents(book, today, words), one = (s) => `${s.doc.number} ${s.open <= 0 ? 'is paid' : `is ${s.paid ? `open for ${book.money(s.open, s.currency)}, ` : ''}${s.days ? `${count(s.days, 'day')} late` : daysBetween(today, s.due) ? `due ${sayDay(s.due, today)}` : 'due today'}`}`;
    return { say: listed(list.map(one), 4), go: list.length === 1 ? ['number', keyOf(list[0].doc)] : ['documents', isSale(list[0].doc) ? 'open' : 'bills'] };
}

function answer(q, book, today) {
    let m;
    if ((m = form(`(?:what|how much)(?: money)? (?:does|do|did) (.+?) (?:still )?owe(?: (?:me|us))?`).exec(q)) && !/^(?:i|we)$/i.test(m[1])) {
        const list = openDocuments(book, { on: today, side: 'sales' }).filter((s) => s.open > 0 && !isCredit(s.doc) && has(s.doc.party, m[1])), by = new Map();
        for (const s of list) by.set(s.currency, (by.get(s.currency) || 0) + s.open);
        return { say: list.length ? `${listed([...new Set(list.map((s) => s.doc.party))])} owes ${listed([...by].map(([c, v]) => book.money(v, c)))}` : `${capital(m[1])} owes you nothing`, go: ['documents', 'open'] };
    }
    if (form('(?:am i|are we) (?:making|losing) (?:a |any )?(?:money|profit|loss)|(?:am i|are we) (?:in profit|profitable|broke)').test(q)) return answer('how am i doing', book, today);
    if (form('how many (?:open |unpaid )?(invoices|bills)(?: are)?(?: there| open| unpaid| not paid| do (?:i|we) have)*').test(q)) {
        const bills = /bills/i.test(q), all = book.documents.filter((d) => isSale(d) === !bills && !isCredit(d)).length, still = openDocuments(book, { on: today, side: bills ? 'purchases' : 'sales' }).filter((s) => s.open > 0 && !isCredit(s.doc)).length;
        return { say: `${count(all, bills ? 'bill' : 'invoice')}, ${still} of them open`, go: ['documents', bills ? 'bills' : 'open'] };
    }
    if (form(`how much (?:tax|vat)(?: do (?:i|we) (?:owe|have to pay)| is (?:due|owed))?${WHEN}`).test(q)) return { say: 'The tax of each period stands in the report', go: ['showReport', 'taxes'] };
    if (form('(?:what|how much)(?: money)? (?:do|have) (?:i|we)(?: have| got)* left|how much(?: money)? is left|(?:what|how) (?:is|are) (?:my|our|the) (?:balances?|money)').test(q)) return cash(book, today);
    if ((m = form(`what (?:did|have) (?:i|we) (?:buy|bought|spend (?:my |our |the )?money on|spent (?:my |our |the )?money on|pay for)${WHEN}`).exec(q))) return answer(`what did i spend most on${m[1] ? ` ${m[1]}` : ''}`, book, today);
    if ((m = form(`how much (?!money |profit )(\\w[\\w ]*?) (?:did|have) (?:i|we) (?:buy|bought|pay|paid)${WHEN}|how much (?:did|was|were|is) (?!i |we |my |our |the |it |owed|left)(.+?)(?: cost)?${WHEN}`).exec(q))) return moved(book, today, 'Expenses', m[1] || m[3], m[2] || m[4]);
    if (form('who (?:still )?(?:owes|has to pay)(?: me| us)?(?: (?:any |some )?money)?|who (?:has|have) ?n(?:o|\')t (?:yet )?paid(?: me| us)?(?: yet)?|(?:what|how much)(?: money)? (?:am i|are we|is) (?:still )?owed(?: to (?:me|us))?').test(q)) return open(book, today, 'sales');
    if (form('(?:what|who|whom|how much) do (?:i|we) (?:still )?(?:owe|have to pay)(?: money)?(?: to)?').test(q)) return open(book, today, 'purchases');
    if (form('(?:who|what|which|which invoices?|is anything|is anybody|are any invoices)(?: is| are)? (?:late|overdue)').test(q)) return open(book, today, 'sales', true);
    if ((m = form(`(?:what|where) (?:do|did) (?:i|we) spend (?:the )?most(?: money)?(?: on)?${WHEN}|what (?:is|are|was|were) (?:my|our|the) (?:biggest|largest) (?:expense|cost)s?${WHEN}`).exec(q))) {
        const span = spanOf(m[1] || m[2], book, today), top = most(flow(book, 'Expenses', span, today).accounts);
        return { say: top.length ? `Most ${span.say}: ${top.slice(0, 3).map(([a, v]) => `${last(a)} ${book.money(v)}`).join(', ')}` : `Nothing spent ${span.say}`, go: ['showReport', 'income'] };
    }
    if ((m = form(`who (?:is|are|was|were) (?:my|our|the) (?:best|biggest|largest) customers?${WHEN}`).exec(q))) {
        const span = spanOf(m[1], book, today), top = most(flow(book, 'Income', span, today).names);
        return { say: top.length ? `Most ${span.say}: ${top.slice(0, 3).map(([n, v]) => `${n} ${book.money(v)}`).join(', ')}` : `Nothing earned ${span.say}`, go: ['showReport', 'income'] };
    }
    if ((m = form(`how (?:am i|are we|is it|is business) (?:doing|going)${WHEN}|(?:what|how much|how big) (?:is|was) (?:my|our|the) (?:profit|loss|result)${WHEN}|(?:did|do) (?:i|we) make (?:a |any )?(?:profit|loss)${WHEN}|how much profit did (?:i|we) make${WHEN}`).exec(q))) {
        const span = spanOf(m.slice(1).find(Boolean), book, today), came = flow(book, 'Income', span, today).sum, went = flow(book, 'Expenses', span, today).sum, left = came - went;
        return { say: `${left < 0 ? 'A loss' : 'A profit'} of ${book.money(Math.abs(left))} ${span.say}: ${book.money(came)} in, ${book.money(went)} out`, go: ['showReport', 'income'] };
    }
    if ((m = form(`(?:what|how much)(?: money)? (?:did|do|have) (?:i|we) (?:spend|spent|pay|paid)(?: (?:on|at|for|to) (.+?))?${WHEN}|what did (.+?) cost(?: me| us)?${WHEN}`).exec(q))) return moved(book, today, 'Expenses', m[1] || m[3], m[2] || m[4]);
    if ((m = form(`(?:what|how much)(?: money)? (?:did|do|have) (?:i|we) (?:earn|earned|make|made|receive|received|get|sell|sold|invoice|invoiced)(?: (?:from|with|for|on|to) (.+?))?${WHEN}|how much (?:came|has come) in${WHEN}`).exec(q))) return moved(book, today, 'Income', m[1], m[2] || m[3]);
    if (form('(?:what|how much)(?: money)? (?:do|have) (?:i|we)(?: have| got)*|how much money is there').test(q)) return cash(book, today);
    if ((m = form('(?:what|how much)(?: money)? (?:is|do (?:i|we) have) (?:in|on|at) (?:the |my |our )?(.+?)(?: account)?|what is (?:the |my |our )?(.+?) balance').exec(q))) return cash(book, today, m[1] || m[2]);
    if ((m = form('when (?:is|are|does|do|must|should) (.+?) (?:due|(?:have to |has to )?(?:pay|be paid))|(?:is|are|was|has|have) (.+?) (?:been )?paid(?: yet)?|(?:has|did) (.+?) (?:paid|pay)(?: me| us)?(?: yet)?|(.+?) is paid').exec(q))) return paid(book, today, m[1] || m[2] || m[3] || m[4]);
    return null;
}

function cash(book, today, words) {
    const end = book.balances({ to: today }), held = book.accounts.map((a) => a.name).filter((a) => (words ? ['Assets', 'Liabilities'].includes(rootOf(a)) && has(last(a), words) : isCash(book, a)));
    if (!held.length) throw new Error(words ? `No account is called '${words}'` : 'No account holds money yet');
    const said = held.map((a) => [a, Object.entries(end.get(a) || {}).filter(([, v]) => v).map(([c, v]) => book.money(v, c)).join(' and ')]), some = said.filter(([, v]) => v);
    return { say: some.length ? listed(some.map(([a, v]) => `${last(a)} holds ${v}`), 4) : `${listed(held.map(last))} ${held.length > 1 ? 'hold' : 'holds'} nothing yet`, go: ['account', (some[0] || said[0])[0]] };
}

/**
 * The answer to a question, { say, go } with `go` the page's step to where it stands, or null for a
 * sentence that asks nothing. Throws an Error that says what can be asked for a question that is not understood.
 */
export function asked(sentence, book, today) {
    const text = sentence.trim().replace(/\s+/g, ' ');
    if (!/\?$/.test(text) && !/^(?:who|whom|what|when|where|which|how|is|are|did|does|do|has|have)(?:'s)? /i.test(text)) return null;
    const found = answer(text.replace(/[?.! ]+$/, '').replace(/^(what|who|when|how)'s /i, '$1 is '), book, today);
    if (!found) throw new Lost(sentence, 'Ask who owes you, what you spent on something, or how much is in the bank');
    return { ...found, say: capital(found.say) };
}
