// apps/books/wishes.js: what one says of money without knowing how books are kept ("bought paint for 45", "Anna paid",
// "I have 1000 in the bank") put into the sentences of words.js. A sentence that is one of those already stays as it is.
//
//     readied('paid rent 800 yesterday', book, '2026-03-05')      // { text: 'paid 800 for Rent on 2026-03-04', took: '' }

import { findDocument, isCash, keyOf, openDocuments } from '/lib/ledger/index.js';
import { rootOf } from '/lib/ledger/book.js';
import { isSale } from '/lib/ledger/documents.js';
import { simple } from '/lib/ledger/money.js';
import { dayed, Lost, near, numbered } from '/lib/kit/plainly.js';
import { Unsure } from './words.js';

/** What a thing is usually put under, where the book has that account. */
const UNDER = {
    Food: 'food groceries grocery lunch dinner breakfast coffee tea snack snacks restaurant drinks cake sandwich sandwiches meal meals pizza',
    Travel: 'train taxi cab bus flight flights hotel petrol fuel diesel parking uber ticket tickets tram ferry toll travel mileage',
    Utilities: 'electricity water gas heating power electric utilities', 'Phone and internet': 'phone internet mobile broadband wifi telephone',
    Materials: 'paint wood timber nails screws brushes brush glue plaster bricks cement tiles fabric cloth yarn flour materials material varnish sandpaper',
    Supplies: 'paper pens pen ink stamps toner stationery envelopes printer supplies cleaning', Insurance: 'insurance', Rent: 'rent',
    'Bank fees': 'bank charges fees',
};
const stem = (s) => simple(s).split(' ').map((w) => w.replace(/(?!^)s$/, '')).join(' '), plain = (s) => s.trim().replace(/^(?:the|my|our|some|a|an|a bit of|more) /i, ''), capital = (s) => s[0].toUpperCase() + s.slice(1);
/** The account of a root some words are the name of, or that such a thing is usually put under; null where there is none. */
export function under(book, words, root = 'Expenses') {
    const w = stem(plain(words)), mine = book.accounts.map((a) => a.name).filter((a) => rootOf(a) === root), last = (a) => a.split(':').pop(), named = mine.filter((a) => stem(last(a)) === w);
    if (named.length === 1) return named[0];
    if (root !== 'Expenses') return null;
    const usual = Object.entries(UNDER).filter(([, list]) => list.split(' ').some((x) => stem(x) === w || w.split(' ').pop() === stem(x))).map(([n]) => n), fits = mine.filter((a) => usual.includes(last(a)));
    return fits.length === 1 ? fits[0] : null;
}

const MONEY = { $: 'USD', '€': 'EUR', '£': 'GBP', euro: 'EUR', euros: 'EUR', eur: 'EUR', dollar: 'USD', dollars: 'USD', usd: 'USD', pound: 'GBP', pounds: 'GBP', quid: 'GBP', gbp: 'GBP', bucks: null, chf: 'CHF', francs: 'CHF' };
/** A sum with the sign or name of its money: without it where it is the book's own, else as 45_USD. */
function sums(text, book) {
    const of = (n, word) => { const c = MONEY[word.toLowerCase()], own = c === null || c === undefined || c === book.currency || (c === 'USD' && /^(?:USD|CAD|AUD|NZD|SGD|HKD)$/.test(book.currency)); return own ? n : `${n}_${c}`; };
    return text.replace(/([$€£]) ?(\d[\d.,]*\d|\d)/g, (_, c, n) => of(n, c)).replace(/(\d[\d.,]*\d|\d) ?(€|£|\$|(?:euros?|eur|dollars?|usd|pounds?|quid|gbp|bucks|chf|francs)\b)/gi, (_, n, c) => of(n, c)).replace(/(\d)([kK])\b/g, '$1000');
}
const S = String.raw`(\d[\d.,]*(?:_[A-Z]{3})?)`;

/** Whether some words are a name rather than a thing: known to the book, or written as one. */
function isName(book, words) {
    const w = simple(words);
    return book.items.some((i) => i.kind === 'party' && simple(i.name) === w) || book.documents.some((d) => simple(d.party) === w) || book.entries.some((e) => simple(e.payee || '') === w && !under(book, words)) || (/^\p{Lu}\p{L}+/u.test(words) && !under(book, words));
}
/** What is still open with somebody. */
function openWith(book, words, side, today) {
    const w = simple(words).split(' ');
    return openDocuments(book, { on: today, side }).filter((s) => s.open > 0 && w.every((k) => simple(s.doc.party).split(' ').includes(k)));
}
const invoiceOf = (s, book) => ({ label: `${s.doc.number}, ${book.money(s.open, s.currency)}`, key: isSale(s.doc) ? s.doc.number : keyOf(s.doc) });

/** The sentence that says that somebody's invoice, or ours from somebody, is paid. */
function paid(book, who, amount, side, today, tail) {
    const open = openWith(book, who, side, today), value = amount && Math.round(parseFloat(amount.replace(/,(?=\d{3})/g, '').replace(',', '.')) * 100), same = value ? open.filter((s) => s.open === value) : open, one = same.length === 1 ? same : open.length === 1 ? open : null;
    const said = (s) => `${invoiceOf(s, book).key} is paid${amount && s.open !== value ? ` with ${amount}` : ''}${tail}`;
    if (one) return said(one[0]);
    if (open.length) throw new Unsure('Which one is paid?', open.map((s) => ({ label: invoiceOf(s, book).label, sentence: said(s) })));
    return null;
}

/** What cannot be done in a sentence, or at all. */
const CANNOT = [
    [/\b(?:every|each) (?:month|week|year|day)\b|\bmonthly\b|\brecurring\b/i, 'Nothing is entered by itself here; say each payment when it is made. A budget can be monthly: “budget 200 a month for food”'],
    [/^(?:send|e-?mail|mail|print)\b.*\b(?:invoice|bill|it)$/i, 'An invoice is kept as a PDF, to be sent or printed: open it under “Invoices and bills”'],
    [/\b(?:remind|reminder)\b/i, 'There are no reminders; “who is late?” says what is open too long'],
];

/**
 * A sentence in the words of words.js: { text, took }, or { undo: true } or { again: text }, where the last one is to be said anew.
 * `topic` is the number of the invoice or bill spoken of last, `last` the sentence that was done last.
 */
export function readied(sentence, book, today, { topic = null, last = null } = {}) {
    if (/\?$/.test(sentence)) return { text: sentence, took: '' };
    for (const [re, hint] of CANNOT) if (re.test(sentence) && !/^budget\b/i.test(sentence)) throw new Error(hint);
    if (/^(?:undo(?: (?:that|it|this))?|take (?:that|it) back|(?:delete|remove|cancel|forget)(?: (?:that|it|this|the last (?:one|entry|transaction|payment)))|that was wrong|go back)$/i.test(sentence)) return { undo: true };
    const took = [];
    let t = sums(numbered(sentence), book).replace(/^(?:i|we)(?:'ve| have)? (?:just |also |already )?(?=(?:spent|paid|received|got|earned|sold|bought|purchased|ordered|gave|sent|withdrew|took|deposited|moved|transferred|put)\b)/i, '');
    // When it was and how it was paid stand at the end, wherever they were said.
    const ahead = /^(?:invoice|bill|budget|close|charge|account|party)\b/i.test(t);
    if (ahead) t = dayed(t.replace(/\b(?:due|by|until|from|close(?: to)?)\b.*$/i, (s) => dayed(s, today)), today, { past: true });
    else {
        t = dayed(t, today, { past: true });
        const day = /(?:^|,? )(?:on )?(\d{4}-\d{2}-\d{2})(?=$|,? )/.exec(t);
        if (day && !/^(?:.* )?(?:due|from|to)$/i.test(t.slice(0, day.index))) t = `${`${t.slice(0, day.index)} ${t.slice(day.index + day[0].length)}`.replace(/^[ ,]+|[ ,]+$/g, '').replace(/ {2,}/g, ' ').replace(/^(?:i|we)(?:'ve| have)? /i, '')} on ${day[1]}`;
    }
    const on = / on \d{4}-\d{2}-\d{2}$/.exec(t);
    let tail = '', m;
    if (on && !ahead) { t = t.slice(0, on.index); tail = on[0]; }
    const is = (form) => (m = new RegExp(`^(?:${form})$`, 'i').exec(t)), out = (text) => ({ text: `${text}${tail}`.replace(/_(?=[A-Z]{3}\b)/g, ' '), took: took.join(' ') });

    // The last one was said wrong: another sum, another day.
    if (last && is(`(?:no,? |sorry,? |wait,? )*(?:(?:it|that) (?:was|is|cost|should (?:be|have been))|make it|i meant)(?: actually| really)? ${S}(?:,? (?:and )?not ${S})?`)) { const again = last.replace(/\d[\d.,]*(?= [A-Z]{3}\b)|\d+(?:[.,]\d+)*(?![-\d]| (?:hours?|h|days?|x)\b)/, m[1]); if (again !== last) return { again }; }
    if (last && tail && is('(?:no,? )?(?:it|that) was|i meant')) return { again: `${last.replace(/ on \d{4}-\d{2}-\d{2}$/, '')}${tail}` };

    const cash = /(?:,? (?:in|with|by|from))?,? (?:my )?(cash|card|debit card|bank transfer|transfer)$/i.exec(t);
    if (cash && !/\b(?:to|into|holds|has|have|on|for|in the|is|account)$/i.test(t.slice(0, cash.index)) && /^(?:spent|paid|bought|purchased|ordered|gave|received|got|sold|earned)\b/i.test(t)) {
        const all = book.accounts.map((a) => a.name).filter((a) => isCash(book, a)), mine = all.filter((a) => (/cash/i.test(cash[1]) ? /cash|till/i.test(a) : !/cash|till/i.test(a)));
        if (mine.length === 1) { t = t.slice(0, cash.index); tail = ` ${/^(?:received|got|sold|earned)/i.test(t) ? 'into' : 'from'} ${mine[0]}${tail}`; }
    }
    const spent = (sum, what, who) => { const account = under(book, what), w = capital(plain(what)); return out(who ? `spent ${sum} at ${who} for ${account || plain(what)}` : account ? `spent ${sum} at ${w} for ${account}` : `spent ${sum} on ${plain(what)}`); };
    const income = book.accounts.map((a) => a.name).filter((a) => rootOf(a) === 'Income');
    const received = (sum, who, what) => { const a = (what && under(book, what, 'Income')) || (income.length === 1 ? income[0] : null); return out(`received ${sum} from ${who || capital(plain(what))}${a ? ` for ${a}` : ''}`); };

    // ---- bought and paid ----
    if (is(`(?:buy|bought|purchased|ordered) (.+?),? (?:for |costing )?${S}(?: (?:at|from) (.+))?`)) return spent(m[2], m[1].replace(/ at$/i, ''), m[3]);
    if (is(`(?:bought|purchased|ordered) (.+?) (?:at|from) (.+?) for ${S}`)) return spent(m[3], m[1], m[2]);
    if (is(`(?:spent|paid) ${S} (?:on|for) (.+?) (?:at|to) (.+)`)) return spent(m[1], m[2], m[3]);
    if (is(`(?:spent|paid) ${S} (?:at|to) (.+?) (?:on|for) (.+)`) && !m[3].includes(':') && under(book, m[3])) return spent(m[1], m[3], m[2]);
    if (is(`(?:spent|paid) ${S} (?!at |to |from |for |on |in |into |with )(.+)`)) return spent(m[1], m[2].replace(/^(?:of|worth of) /i, ''));
    if (is(`(?:spent|paid) ${S} (?:on|for) (.+)`) && under(book, m[2]) && !book.entries.some((e) => simple(e.payee || '') === simple(m[2]))) return spent(m[1], m[2]);
    if (is(`(?:paid|gave|sent) (.+?),? ${S}(?: (?:for|on) (.+))?`)) {
        const who = plain(m[1]).replace(/ (?:bill|invoice)$/i, '');
        if (!under(book, who) && (isName(book, who) || m[3] || /^(?:the|my|our) /i.test(m[1]))) { const done = paid(book, who, m[2], 'purchases', today, tail); if (done) return { text: done, took: '' }; return out(`paid ${m[2]} to ${/^\p{Ll}/u.test(who) ? capital(who) : who}${m[3] ? ` for ${under(book, m[3]) || plain(m[3])}` : ''}`); }
        return spent(m[2], who);
    }
    if (is('paid (?:the |my )?(?:bill (?:from|of|to) )?(.+?)(?:\'s)?(?: bill| invoice)?') && !/\d/.test(m[1])) { const done = paid(book, m[1], null, 'purchases', today, tail); if (done) return { text: done, took: '' }; throw new Error(`Say how much: “paid ${plain(m[1])} 50”`); }
    if (is('(?:bought|spent|purchased|ordered) (?:some |the |a )?([^\\d]+)')) throw new Error(`Say how much: “bought ${plain(m[1]).replace(/^on /i, '')} for 45”`);
    if (is(`(.+?) (?:cost|costs|came to)(?: me| us)? ${S}`)) return spent(m[2], m[1]);
    if (is(`(.+?) (?:was|were|is) ${S}`) && under(book, m[1])) return spent(m[2], m[1]);

    // ---- earned, and what others paid ----
    if (is(`sold (.+?) to (.+?) for ${S}`)) return received(m[3], m[2], m[1]);
    if (is(`sold (.+?),? (?:for )?${S}(?: to (.+))?`)) return received(m[2], m[3], m[1]);
    if (is(`(?:earned|made|got|received) ${S} (?:from|with|for|by) (?:selling )?(.+)`) && !/ (?:for|into) /i.test(m[2])) {
        const from = !/ (?:for|with) \S/i.test(` ${t.slice(0, t.length - m[2].length).trim()} x`), done = from && paid(book, m[2], m[1], 'sales', today, tail);
        return done ? { text: done, took: '' } : received(m[1], from ? m[2] : null, m[2]);
    }
    if (is(`(?:got|received|was) (?:a )?(?:payment|paid)(?: of)? ${S} (?:by|from) (.+)`) || is(`(?:payment|money)(?: of)? ${S} from (.+)`)) { const done = paid(book, m[2], m[1], 'sales', today, tail); return done ? { text: done, took: '' } : received(m[1], m[2]); }
    if (is(`(.+?) (?:has |just |finally )*(?:paid|gave|sent)(?: me| us)? ${S}(?: for (.+))?`) && !/^(?:i|we)$/i.test(m[1])) { const done = /^(?:it|he|she|they)$/i.test(m[1]) ? topic && `${topic} is paid with ${m[2]}${tail}` : paid(book, m[1], m[2], 'sales', today, tail); return done ? { text: done, took: '' } : received(m[2], capital(m[1]), m[3]); }
    if (is('(?:mark |set )?(.+?)(?: (?:has|is|was|as|now|just|finally|already|have|been|to))* paid(?: me| us| up)?(?: (?:the|her|his|their|its) (?:bill|invoice))?(?: now| today)?') || is('(?:got (?:the |a )?(?:money|payment)|payment|paid) (?:from|by) (.+)')) {
        const who = m[1].replace(/^(?:invoice|bill) /i, '').replace(/'s (?:invoice|bill)$/i, '').replace(/^(?:the )?(?:invoice|bill) (?:to|from|of|for) /i, '');
        if (/^(?:it|that|this|he|she|they|the (?:invoice|bill|last one))$/i.test(who)) { if (topic) return { text: `${topic} is paid${tail}`, took: '' }; throw new Error('Say whose invoice is paid: “Anna paid”'); }
        if (findDocument(book, who)) return { text: `${who} is paid${tail}`, took: '' };
        const done = paid(book, who, null, 'sales', today, tail) || paid(book, who, null, 'purchases', today, tail);
        if (done) return { text: done, took: '' };
        if (!/\d/.test(who)) throw new Error(`Nothing is open with ${capital(who)}. If money came in, say how much: “received 50 from ${capital(who)}”`);
    }
    if (is(`(.+?) owes(?: me| us)? ${S}(?: for (.+))?`)) throw new Unsure(`Is ${capital(m[1])} to have an invoice for it?`, [{ label: `Invoice ${capital(m[1])}`, sentence: `invoice ${capital(m[1])} ${m[2]}${m[3] ? ` for ${m[3]}` : ''}` }]);
    if (is(`(?:i|we) (?:still )?owe (.+?) ${S}(?: for (.+))?`)) return out(`bill from ${capital(m[1])} ${m[2]}${m[3] ? ` for ${under(book, m[3]) || m[3]}` : ''}`);
    if (is(`(?:got |received )(?:a )?bill (?:from|of) (.+?),? (?:of |for |over )?${S}(?: for (.+))?`) || is(`(?:add (?:a )?)?bill from (.+?),? (?:of |for |over )${S}(?: for (.+))?`)) return out(`bill from ${m[1]} ${m[2]}${m[3] ? ` for ${under(book, m[3]) || m[3]}` : ''}`);

    // ---- what there is, and from one account to another ----
    const place = (w) => { const p = plain(w).replace(/ account$/i, '').replace(/^bank account$/i, 'bank'); return /^(?:wallet|pocket|purse|hand|drawer)$/i.test(p) ? 'Cash' : p; };
    // Said of an account the book knows spending of, but not what it began with, it may be what is there now.
    const holds = (where, sum) => {
        const w = simple(place(where)), mine = book.accounts.map((a) => a.name).filter((a) => isCash(book, a) && simple(a.split(':').pop()) === w), a = mine.length === 1 && !tail && !sum.includes('_') ? mine[0] : null;
        if (!a || !book.entries.some((e) => e.postings.some((p) => p.account === a)) || book.entries.some((e) => e.payee === 'Opening balance' && e.postings.some((p) => p.account === a)) || book.assertions().some((x) => x.item.account === a)) return out(`${place(where)} holds ${sum}`);
        const have = Number((book.balances({ to: today }).get(a) || {})[book.currency] || 0), now = book.amount(sum.replace(/,(?=\d{3})/g, '')), began = now - have, name = a.split(':').pop();
        if (!began) return out(`${name} holds ${sum}`);
        throw new Unsure(`By the book ${name} is at ${book.money(have)}. Did it begin with ${book.money(began)}?`, [{ label: 'Yes', sentence: `${a} began with ${book.money(began).replace(/[^\d.-]/g, '')}` }, { label: 'No, keep it as a check', sentence: `${a} holds ${sum} on ${today}` }]);
    };
    if (is(`(?:i|we)(?: have|'ve)(?: got)? ${S} (?:in|on|at) (.+)`) || is(`there (?:is|are) ${S} (?:in|on) (.+)`)) return holds(m[2], m[1]);
    if (is(`(?:i|we)(?: have|'ve)(?: got)? ${S}(?: in)? cash`)) return holds('Cash', m[1]);
    if (is(`(?:the |my )?(?:balance (?:of|on|in) )?(.+?)(?: account)?(?: balance)?(?: is| has| holds| is at| stands at| contains)(?: now)? ${S}`) && book.accounts.some((a) => isCash(book, a.name) && simple(a.name.split(':').pop()) === simple(place(m[1])))) return / holds /i.test(t) ? out(`${place(m[1])} holds ${m[2]}`) : holds(m[1], m[2]);
    if (is(`(?:i |we )?(?:(?:have|start|begin|started) (?:with )?)${S}`)) throw new Unsure('Where is it?', book.accounts.filter((a) => isCash(book, a.name)).map((a) => ({ label: a.name.split(':').pop(), sentence: `${a.name} holds ${m[1]}${tail}` })));
    const held = (re) => book.accounts.map((a) => a.name).filter((a) => isCash(book, a) && re.test(a)), till = held(/cash|till/i), bank = held(/^(?!.*(?:cash|till))/i);
    if (is(`(?:withdrew|withdraw|took out|take out|got out|drew) ${S}(?: (?:in |of )?cash)?(?: (?:from|at|out of) .+)?`) && till.length === 1 && bank.length === 1) return out(`move ${m[1]} from ${bank[0]} to ${till[0]}`);
    if (is(`(?:deposited|deposit|paid in|pay in) ${S}(?: (?:in |of )?cash)?(?: (?:in|into|at|to|on) .+)?`) && till.length === 1 && bank.length === 1) return out(`move ${m[1]} from ${till[0]} to ${bank[0]}`);
    if (is(`(?:move|moved|transfer|transferred|put|shift|shifted) ${S}(?: from (.+?))? (?:to|into|in) (.+)`)) { const to = place(m[3]), from = m[2] ? place(m[2]) : simple(to) === 'cash' && bank.length === 1 ? bank[0] : bank.length === 1 && simple(bank[0].split(':').pop()) !== simple(to) ? bank[0] : till[0]; if (from) return out(`move ${m[1]} from ${from} to ${to}`); }
    if (is(`(?:move|moved|transfer|transferred) ${S} (?:to|into) (.+?) from (.+)`)) return out(`move ${m[1]} from ${place(m[3])} to ${place(m[2])}`);

    // ---- an invoice, a customer, a category, a budget ----
    let i = t.replace(/^(?:send|write|make|create|draw up|prepare|new) (?:an? |the )?(?:new )?invoice (?:to |for )?/i, 'invoice ').replace(/^(?:send|write|make) (.+?) (?:an )?invoice\b(?: (?:of|for|over))?/i, 'invoice $1').replace(/^(?:bill(?! from)|charge) /i, 'invoice ');
    if (/^invoice (?!.*:)/i.test(i)) {
        i = i.replace(/^invoice (?:to |for )/i, 'invoice ');
        if ((m = new RegExp(`^invoice ([^\\d,:]+?),? (?:for |of |over )?${S}(?: for ([^\\d,:]+?))?((?:,| due| within| in| on) .+)?$`, 'i').exec(i)) && !/ (?:at|for)$| at /i.test(m[1])) {
            const parts = / for (.+)$/i.exec(m[1]), who = parts ? m[1].slice(0, parts.index) : m[1], what = m[3] || (parts && parts[1]);
            if (!what) took.push(`“Work” stands on it; to say what it was, “invoice ${capital(who)} ${m[2]} for painting”.`);
            return { text: `invoice ${capital(who)}: ${what || 'Work'} at ${m[2]}${m[4] || ''}`, took: took.join(' ') };
        }
        if ((m = /^invoice ([^\d,:]+)$/i.exec(i))) throw new Error(`Say how much, and for what: “invoice ${capital(m[1])} 300 for painting”`);
        t = i;
    }
    if (is('(?:add |new |create )(?:an? )?(?:new )?(?:customer|client|supplier|contact)(?: called| named|:)? (.+)')) return out(`party ${m[1]}`);
    if (is('(?:add |new |create )(?:an? )?(?:new )?(?:(expense|income|spending) )?(?:category|expense|account)(?: called| named| for|:)? ([^:]+)')) return out(`account ${/income/i.test(m[1] || '') ? 'Income' : 'Expenses'}:${capital(m[2])}`);
    if (is(`(?:set (?:a |the )?)?budget (?:of )?${S} for (.+)`) || is(`(?:set (?:a |the )?)?budget (?:for )?([^\\d]+?),? (?:to |of |is )?${S}`)) { const [sum, what] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]]; took.push('It was taken for a month.'); return out(`budget ${sum} a month for ${under(book, what) || plain(what)}`); }
    if (is(`(?:set (?:a |the )?)?budget (?:for )?([^\\d]+?),? (?:to |of |is )?${S} (?:a|per|each) (month|quarter|year)`)) return out(`budget ${m[2]} a ${m[3]} for ${under(book, m[1]) || plain(m[1])}`);

    // ---- a thing and a sum: one of the two ways ----
    if ((is(`([\\p{L} '&-]+?),? ${S}`.replace('\\p{L}', 'a-zA-Z\u00c0-\u024f')) || is(`${S},? (?:for |on )?([a-zA-Z\u00c0-\u024f '&-]+)`)) && !/^(?:invoice|bill|spent|paid|received|got|budget|close|credit|party|account|move|add|new|delete|remove|make|set)\b| (?:holds|has|is|was|goes|at|to|from|with) ?/i.test(t)) {
        const [sum, what] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
        // A verb with a letter wrong is no thing.
        if (['bought', 'spent', 'paid', 'received', 'earned', 'sold', 'ordered', 'invoice', 'withdrew'].some((v) => near(what.split(' ')[0].toLowerCase(), v))) throw new Lost(sentence);
        if (under(book, what)) return spent(sum, what);
        if (/^(?:my )?(?:salary|wages?|pay|tips?|refund|interest|bonus|pension|commission)$/i.test(what)) return received(sum, null, what);
        if (what.split(' ').length <= 3) throw new Unsure(`${capital(what)} ${sum.replace('_', ' ')}: was that spent or received?`, [{ label: 'Spent', sentence: `spent ${sum.replace('_', ' ')} on ${what}${tail}` }, { label: 'Received', sentence: received(sum, null, what).text }]);
    }
    return out(t);
}
