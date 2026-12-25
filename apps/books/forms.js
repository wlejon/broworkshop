// apps/books/forms.js: what is new, filled in: an invoice with its lines and their total, money
// spent, received or moved, a payment, a customer, an account. Each form begins with what the
// book did the last time with the same name, and says what is wrong beside its button.
//
//     const does = await invoiceForm(desk);          // null when it was cancelled
//     if (does) desk.change(does);                   // (book) => the sentence that says so

import { findDocument, isCash, issue, keyOf, pay, putDocument, statusOf, totalsOf } from '/lib/ledger/index.js';
import { addDays, daysBetween, isDay, simple } from '/lib/ledger/money.js';
import { rootOf } from '/lib/ledger/book.js';
import { isCredit, isSale } from '/lib/ledger/documents.js';
import { CURRENCY_OF } from './desk.js';
import { h } from '/lib/kit/dom.js';
import { form as dialog } from '/lib/kit/float.js';

/** 'Van loan' of 'Liabilities:Van loan': the heading an account stands under says the rest. */
export const short = (account) => ({ 'Assets:Receivable': 'Owed to you', 'Liabilities:Payable': 'Owed by you' })[account] || account.split(':').slice(1).join(' › ') || account;
const amount = (s) => String(s).trim().replace(/\s/g, '').replace(/^(\d+),(\d{1,2})$/, '$1.$2').replace(/,(?=\d{3}(\D|$))/g, '');

const field = (id, props = {}) => h('input', { id, type: 'text', ...props });
const day = (id, value) => h('input', { id, type: 'date', value });
function choice(id, list, value) { const s = h('select', { id }, list.map(([v, t]) => h('option', { value: v }, t))); if (value !== undefined && value !== null) s.value = value; return s; }
const names = (id, list) => h('datalist', { id }, [...new Set(list)].sort().map((n) => h('option', { value: n })));
const wrong = (s) => { throw new Error(s); };
const sumOf = (el, what = 'the amount') => { const s = amount(el.value); if (!/^\d+(\.\d+)?$/.test(s) || !+s) { el.focus(); wrong(`Fill in ${what}`); } return s; };
const need = (el, what) => { const s = el.value.trim(); if (!s) { el.focus(); wrong(`Fill in ${what}`); } return s; };
const dateOf = (el) => (isDay(el.value) ? el.value : (el.focus(), wrong('Choose a date')));
const accountsOf = (book, roots) => book.accounts.map((a) => a.name).filter((a) => roots.includes(rootOf(a)));
const cashOf = (book) => book.accounts.map((a) => a.name).filter((a) => isCash(book, a));

/** What invoices and bills keep by themselves is no category for one's own hand. */
const kept = (book, a) => !!book.account(a)?.meta.for || /^(Assets:Receivable|Liabilities:Payable)$/.test(a);
/**
 * The category of something: the accounts of `roots`, the first of them what it mostly is, and
 * '+ New category', which asks its name in the same place. read() gives { account, declare(book) }.
 */
function categoryField(book, roots) {
    const cash = cashOf(book), list = roots.flatMap((r) => accountsOf(book, [r])).filter((a) => !cash.includes(a) && !kept(book, a));
    const pick = choice('f-what', [['', 'Choose'], ...list.map((a) => [a, rootOf(a) === roots[0] ? short(a) : `${short(a)} (${rootOf(a) === 'Assets' ? 'asset' : 'debt'})`]), ['+', '+ New category']]);
    const name = field('f-what-new', { placeholder: 'Its name', hidden: true, 'aria-label': 'Name of the new category' });
    pick.addEventListener('change', () => { name.hidden = pick.value !== '+'; if (!name.hidden) name.focus(); });
    return {
        el: h('div.category', null, pick, name), list,
        get value() { return pick.value; }, set value(v) { if (list.includes(v)) { pick.value = v; name.hidden = true; } },
        read() {
            if (pick.value !== '+') return { account: need(pick, 'the category'), declare() {} };
            const s = need(name, 'the name of the category').replace(/[:;]/g, ' ').replace(/\s+/g, ' '), account = `${roots[0]}:${s[0].toUpperCase()}${s.slice(1)}`;
            return { account, declare(b) { if (!b.account(account)) b.declare(account, []); } };
        },
    };
}

export function invoiceForm(desk) {
    const { book, today } = desk, sales = book.documents.filter((d) => isSale(d) && !isCredit(d)), income = accountsOf(book, ['Income']), taxes = book.taxes.filter((t) => t.meta.sales), last = sales.filter((d) => d.meta.due).pop();
    if (!income.length) return Promise.reject(new Error('Add an income account first: New, Account.'));
    const known = sales.flatMap((d) => d.lines.map((l) => ({ ...l, to: l.to || d.meta.to, tax: l.tax || '' }))).reverse();
    const party = field('f-party', { list: 'f-parties', placeholder: 'Name' }), date = day('f-date', today), days = h('input', { id: 'f-days', type: 'number', min: 0, max: 365, value: String(last ? daysBetween(last.date, last.meta.due) : 14) }), total = h('b#f-total');
    const body = h('tbody'), rows = [];
    const read = (r) => ({ quantity: amount(r.quantity.value) || '1', unit: r.unit.value.trim(), price: amount(r.price.value), text: r.text.value.trim(), ...(r.tax && r.tax.value ? { tax: r.tax.value } : {}), to: r.to.value });
    const used = () => rows.filter((r) => r.text.value.trim() || r.price.value.trim());
    const tell = () => {
        try { const t = totalsOf(book, { kind: 'invoice', date: today, number: '0', party: '', meta: {}, lines: used().filter((r) => /^\d+(\.\d+)?$/.test(amount(r.price.value))).map(read) }); total.textContent = book.money(t.total, t.currency); } catch (_) { total.textContent = ''; }
    };
    function line() {
        const label = (el, name) => { el.setAttribute('aria-label', name); return el; };
        const r = { text: label(field('', { list: 'f-things', placeholder: 'What' }), 'What'), quantity: label(field('', { value: '1', class: 'n' }), 'Quantity'), unit: label(field('', { list: 'f-units', class: 'u' }), 'Unit'), price: label(field('', { class: 'n', placeholder: '0.00' }), 'Price'), tax: taxes.length ? label(choice('', [...taxes.map((t) => [t.name, `${t.rate}%`]), ['', 'None']], known.length ? known[0].tax : taxes[0].name), 'Tax') : null, to: label(choice('', income.map((a) => [a, short(a)]), known.length ? known[0].to : income[0]), 'Category') };
        // A thing that was sold before has the price and the tax it had.
        r.text.addEventListener('change', () => { const was = known.find((k) => simple(k.text) === simple(r.text.value)); if (was) { if (!r.price.value) r.price.value = was.price; if (!r.unit.value) r.unit.value = was.unit || ''; if (r.tax) r.tax.value = was.tax; if (was.to) r.to.value = was.to; tell(); } });
        r.el = h('tr', null, [r.text, r.quantity, r.unit, r.price, r.tax, r.to].filter(Boolean).map((el) => h('td', null, el)), h('td', null, h('button.x', { type: 'button', title: 'Remove', 'aria-label': 'Remove this line', onclick: () => { if (rows.length > 1) { rows.splice(rows.indexOf(r), 1); r.el.remove(); tell(); } } }, '×')));
        r.el.addEventListener('input', tell);
        rows.push(r); body.append(r.el); return r;
    }
    line(); tell();
    const lines = h('div.lines', null, h('table', null, h('thead', null, h('tr', null, ['Item', 'Qty', 'Unit', 'Price', ...(taxes.length ? ['Tax'] : []), 'Category', ''].map((t) => h('th', null, t)))), body), h('div.under', null, h('button', { type: 'button', id: 'f-add', onclick: () => line().text.focus() }, '+ Line'), h('span.k-spacer'), h('span', null, 'Total '), total),
        names('f-parties', [...book.items.filter((i) => i.kind === 'party').map((i) => i.name), ...sales.map((d) => d.party)]), names('f-things', known.map((k) => k.text)), names('f-units', ['h', 'day', 'kg', 'km', 'month', ...known.map((k) => k.unit).filter(Boolean)]));
    return dialog('New invoice', 'Create invoice', [['Customer', party], ['Date', date], ['Due in days', days], [null, lines]], () => {
        const name = need(party, 'the customer'), on = dateOf(date), all = used();
        if (!all.length) { rows[0].text.focus(); wrong('Add an item'); }
        const items = all.map((r) => { need(r.text, 'what it is'); sumOf(r.price, 'the price'); return read(r); }), due = days.value === '' ? null : +days.value;
        const make = (b) => { const d = issue(b, { date: on, party: name, days: due, meta: {}, lines: items }), t = totalsOf(b, d); make.number = d.number; return `Invoice ${d.number} created: ${b.money(t.total, t.currency)}`; };
        return make;
    }, { wide: true });
}

/** Money spent (`out`) or received. */
export function moneyForm(desk, out) {
    const { book, today } = desk, cash = cashOf(book), roots = out ? ['Expenses', 'Assets', 'Liabilities'] : ['Income', 'Assets', 'Liabilities'], before = book.entries.filter((e) => !e.from && e.payee);
    const sum = field('f-sum', { placeholder: `0.00 ${book.currency}` }), payee = field('f-payee', { list: 'f-payees', placeholder: out ? 'Shop or person' : 'Person or firm' }), what = categoryField(book, roots), through = choice('f-through', cash.map((a) => [a, short(a)])), date = day('f-date', today);
    payee.addEventListener('change', () => { const was = before.filter((e) => simple(e.payee) === simple(payee.value)).pop(), p = was && was.postings.find((x) => what.list.includes(x.account)); if (p && !what.value) what.value = p.account; });
    return dialog(out ? 'Money spent' : 'Money received', 'Add', [['Amount', sum], [out ? 'Paid to' : 'From', payee], ['Category', what.el], [out ? 'From account' : 'Into account', through], ['Date', date], [null, names('f-payees', before.map((e) => e.payee))]], () => {
        const s = sumOf(sum), name = need(payee, out ? 'who was paid' : 'who it is from'), { account, declare } = what.read(), on = dateOf(date), held = need(through, 'the account');
        return (b) => { declare(b); const e = b.add({ date: on, payee: name, postings: [[account, out ? s : `-${s}`], [held]] }); return `${b.money(Math.abs(e.postings[0].amount), e.postings[0].currency)} ${out ? 'to' : 'from'} ${name} added`; };
    });
}

export function moveForm(desk) {
    const { book, today } = desk, held = accountsOf(book, ['Assets', 'Liabilities', 'Equity']), cash = cashOf(book), list = held.map((a) => [a, short(a)]);
    const sum = field('f-sum', { placeholder: `0.00 ${book.currency}` }), from = choice('f-from', list, cash[0]), to = choice('f-to', list, cash[1] || held[0]), date = day('f-date', today);
    return dialog('Transfer', 'Transfer', [['Amount', sum], ['From', from], ['To', to], ['Date', date]], () => {
        const s = sumOf(sum), a = from.value, z = to.value, on = dateOf(date);
        if (a === z) wrong('Choose two accounts');
        return (b) => { const e = b.add({ date: on, payee: '', note: 'Transfer', postings: [[z, s], [a]] }); return `${b.money(Math.abs(e.postings[0].amount), e.postings[0].currency)} moved to ${short(z)}`; };
    });
}

/** What an account held before the first of its entries, or what is owed on it. */
export function openingForm(desk) {
    const { book, today } = desk, list = accountsOf(book, ['Assets', 'Liabilities']).filter((a) => !kept(book, a)), first = book.entries.map((e) => e.date).sort()[0];
    const account = choice('f-account', list.map((a) => [a, short(a)]), cashOf(book)[0]), sum = field('f-sum', { placeholder: `0.00 ${book.currency}` }), date = day('f-date', first && first < today ? first : today);
    return dialog('Opening balance', 'Save', [['Account', account], ['Balance', sum], ['On', date]], () => {
        const a = need(account, 'the account'), s = sumOf(sum, 'the balance'), on = dateOf(date), owed = rootOf(a) === 'Liabilities';
        return (b) => { if (!b.account('Equity:Start')) b.declare('Equity:Start', []); b.add({ date: on, payee: 'Opening balance', postings: [[a, owed ? `-${s}` : s], ['Equity:Start']] }); return `${short(a)} begins at ${b.money(b.amount(s))}`; };
    });
}

/** What was paid of an invoice or a bill. */
export function payForm(desk, doc) {
    const { book, today } = desk, s = statusOf(book, doc, today), cash = cashOf(book), k = keyOf(doc), sum = field('f-sum', { value: book.money(s.open, s.currency).replace(/[^\d.]/g, '') }), through = choice('f-through', cash.map((a) => [a, short(a)])), date = day('f-date', today);
    return dialog(`${isSale(doc) ? 'Payment from' : 'Payment to'} ${doc.party}`, 'Record payment', [['Amount', sum], [isSale(doc) ? 'Into account' : 'From account', through], ['Date', date]], () => {
        const amountPaid = sumOf(sum), on = dateOf(date), account = need(through, 'the account');
        return (b) => { pay(b, { date: on, account, amount: amountPaid, documents: [k] }); const now = statusOf(b, findDocument(b, k)); return now.open > 0 ? `${b.money(now.open, now.currency)} of ${doc.number} still open` : `${doc.number} is paid`; };
    });
}

/** A supplier's bill, by the total that stands on it; its tax is taken out of that. */
export function billForm(desk) {
    const { book, today } = desk, before = book.documents.filter((d) => d.kind === 'bill'), taxes = book.taxes.filter((t) => t.meta.purchases);
    const party = field('f-party', { list: 'f-parties', placeholder: 'Supplier' }), number = field('f-number', { placeholder: 'As on the bill' }), sum = field('f-sum', { placeholder: `0.00 ${book.currency}` }), tax = choice('f-tax', [...taxes.map((t) => [t.name, `${t.rate}% included`]), ['', 'None']]), what = categoryField(book, ['Expenses', 'Assets']), date = day('f-date', today), due = day('f-due', addDays(today, 30));
    party.addEventListener('change', () => { const was = before.filter((d) => simple(d.party) === simple(party.value)).pop(); if (was && !what.value) { what.value = was.lines[0].to || was.meta.to || ''; tax.value = was.lines[0].tax || ''; } });
    return dialog('New bill', 'Add bill', [['From', party], ['Number', number], ['Total', sum], ...(taxes.length ? [['Tax', tax]] : []), ['Category', what.el], ['Date', date], ['Due', due], [null, names('f-parties', before.map((d) => d.party))]], () => {
        const who = need(party, 'the supplier'), n = need(number, 'the number').replace(/\s+/g, '-'), price = sumOf(sum, 'the total'), { account: to, declare } = what.read(), on = dateOf(date), by = dateOf(due);
        const make = (b) => { declare(b); const d = putDocument(b, { kind: 'bill', date: on, number: n, party: who, meta: { due: by, ...(tax.value ? { prices: 'with tax' } : {}) }, lines: [{ quantity: '1', price, text: short(to), ...(tax.value ? { tax: tax.value } : {}), to }] }); make.number = keyOf(d); return `Bill ${n} from ${who} added`; };
        return make;
    });
}

/** Whose books these are: what stands at the head of an invoice. */
export function ownerForm(desk) {
    const { owner, title } = desk.book, fields = [['name', 'Name'], ['address', 'Street'], ['postcode', 'Postcode'], ['city', 'City'], ['country', 'Country'], ['email', 'Email'], ['iban', 'IBAN'], ['tax-id', 'Tax number']].map(([k, label]) => [k, label, field(`f-${k}`, { value: k === 'name' ? (owner ? owner.name : '') : (owner && owner.meta[k]) || '' })]), book = field('f-title', { value: title });
    // Amounts that are written down are of the currency they were written in.
    const currency = field('f-currency', { value: desk.book.currency, list: 'f-currencies', maxlength: 3, disabled: !!(desk.book.entries.length || desk.book.documents.length) });
    return dialog('Your details', 'Save', [['Book', book], ['Currency', currency], ...fields.map(([, label, el]) => [label, el]), [null, names('f-currencies', [...new Set(Object.values(CURRENCY_OF)), 'EUR'])]], () => {
        const money = currency.value.trim().toUpperCase();
        if (!/^[A-Z]{3}$/.test(money)) { currency.focus(); wrong('A currency has three letters, as USD or EUR'); }
        const called = need(book, 'the name of the book'), name = need(fields[0][2], 'your name'), meta = Object.fromEntries(fields.slice(1).map(([k, , el]) => [k, el.value.trim()]));
        return (b) => { b.head.title = called; if (money !== b.currency) { for (const a of b.accounts) a.currencies = a.currencies.map((c) => (c === b.currency ? money : c)); b.head.currency = money; } const full = Object.fromEntries(Object.entries(meta).filter(([, v]) => v)), o = b.owner; if (o) { o.name = name; for (const k of Object.keys(meta)) delete o.meta[k]; Object.assign(o.meta, full); } else b._add({ kind: 'owner', name, meta: full }); return 'Your details are saved'; };
    });
}

export function customerForm(desk, name = '') {
    const { book } = desk, had = name ? book.party(name) : null, fields = [['name', 'Name'], ['address', 'Street'], ['postcode', 'Postcode'], ['city', 'City'], ['country', 'Country'], ['email', 'Email'], ['tax-id', 'Tax number']].map(([k, label]) => [k, label, field(`f-${k}`, { value: k === 'name' ? name : (had && had.meta[k]) || '' })]);
    return dialog(had ? name : 'New customer', 'Save', fields.map(([, label, el]) => [label, el]), () => {
        const who = need(fields[0][2], 'the name'), meta = Object.fromEntries(fields.slice(1).map(([k, , el]) => [k, el.value.trim()]));
        return (b) => { const p = b.party(who), full = Object.fromEntries(Object.entries(meta).filter(([, v]) => v)); if (p) { for (const k of Object.keys(meta)) delete p.meta[k]; Object.assign(p.meta, full); } else b._add({ kind: 'party', name: who, meta: full }); return `${who} saved`; };
    });
}

export function accountForm(desk) {
    const kind = choice('f-kind', [['Expenses', 'Expense'], ['Income', 'Income'], ['Assets:Bank', 'Bank account'], ['Assets', 'Something owned'], ['Liabilities', 'Debt']]), name = field('f-name', { placeholder: 'Garden' });
    return dialog('New account', 'Add', [['Name', name], ['Kind', kind]], () => {
        const s = need(name, 'the name').replace(/[:;]/g, ' ').trim(), full = `${kind.value}:${s[0].toUpperCase()}${s.slice(1)}`;
        if (desk.book.account(full)) wrong(`There is a ${s} already`);
        return (b) => { b.declare(full, []); return `${short(full)} added`; };
    });
}
