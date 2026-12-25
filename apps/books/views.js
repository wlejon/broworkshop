// apps/books/views.js: the page's parts, each drawn from the desk alone. `ui` is what is chosen
// on the page: { month, account, line, number, side, report, year, by, unsure }, and `act` what a
// button does (main.js).

import { forecastFigure, invoiceElement, isCash, openDocuments, reportPdf, saveSheets, statusOf } from '/lib/ledger/index.js';
import { addMonths, count, monthEnd, plain } from '/lib/ledger/money.js';
import { isCredit, isSale, keyOf } from '/lib/ledger/documents.js';
import { pageElement } from '/lib/ledger/page.js';
import { ROOTS, rootOf } from '/lib/ledger/book.js';
import { clear, h } from '/lib/kit/dom.js';
import { found } from '/lib/kit/ui.js';
import { short } from './forms.js';
import { REPORTS } from './desk.js';

/** Draws a part anew where it stands: as far down as it was, and with the same thing in focus. */
export function redraw(box, ...parts) {
    const { scrollTop } = box, on = document.activeElement, key = on && box.contains(on) ? on.dataset.key : null;
    clear(box);
    for (const p of parts.flat(3)) if (p) box.append(p);
    box.scrollTop = scrollTop;
    const again = key && [...box.querySelectorAll('[data-key]')].find((e) => e.dataset.key === key);
    if (again) again.focus();
}
const button = (label, onclick, props = {}) => h('button', { type: 'button', onclick, ...props }, label);
/** A row of a table that can be chosen, by the keyboard too. */
const row = (key, on, choose, ...cells) => h('tr', { class: on ? 'on' : '', tabIndex: 0, dataset: { key }, onclick: choose, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } } }, ...cells);
const table = (heads, rows, plainly = false) => h(`table.rows${plainly ? '.plain' : ''}`, null, h('thead', null, h('tr', null, heads.map(([label, n]) => h(`th${n ? '.n' : ''}`, null, label)))), h('tbody', null, rows));
/** A list of accounts to choose from. */
function accountList(book, label, value, onpick, props = {}) {
    const s = h('select', { 'aria-label': label, ...props }, h('option', { value: '' }, label), ROOTS.slice().reverse().map((r) => h('optgroup', { label: r }, book.accounts.filter((a) => rootOf(a.name) === r).map((a) => h('option', { value: a.name }, short(a.name))))));
    s.value = value || '';
    s.addEventListener('change', () => { if (s.value) onpick(s.value); });
    return s;
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (m, year = true) => `${MONTHS[+m.slice(5, 7) - 1]}${year ? ` ${m.slice(0, 4)}` : ''}`;
/** '12 Dec' of '2026-12-12', with the year where it is not `year`. */
const dayName = (d, year) => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1].slice(0, 3)}${d.slice(0, 4) === String(year) ? '' : ` ${d.slice(0, 4)}`}`;

// ---- the overview ---------------------------------------------------------------------------

/** A fault of the book as a row: an open invoice by who owes it, the rest by its sentence. */
function faultRow(desk, f, act) {
    const doc = f.item && (f.item.lines ? f.item : f.item.from), s = doc && doc.lines && f.fault !== 'unusable' && /due /.test(f.what) ? statusOf(desk.book, doc, desk.today) : null, go = () => act.fault(f);
    if (s && s.open > 0) return found({ what: doc.party, detail: doc.number, value: desk.book.money(s.open, s.currency), badge: s.days ? `${count(s.days, 'day')} late` : `due ${dayName(s.due, desk.today.slice(0, 4))}`, tone: s.days > 30 ? 'err' : s.days ? 'warn' : '', why: f.what, go });
    // An account that goes below nothing mostly began with more than the book was told.
    const low = f.fault === 'below-nothing' && /^(.+?) is at (.+?) at the end of (\S+), /.exec(f.what), begun = low && desk.book.entries.some((e) => e.postings.some((p) => p.account === low[1]) && e.postings.some((p) => rootOf(p.account) === 'Equity'));
    if (low) return found({ what: `${short(low[1])} goes below zero`, detail: begun ? dayName(low[3], desk.today.slice(0, 4)) : 'Set its opening balance', value: low[2], badge: 'Check', tone: 'warn', why: f.what, go: begun ? go : () => act.make('opening') });
    return found({ what: f.what, badge: { error: 'Error', warning: 'Check' }[f.severity] || 'Note', tone: { error: 'err', warning: 'warn' }[f.severity] || '', why: f.what, go });
}

/** Twelve months of what came in and went out, side by side. */
function bars(desk, act) {
    const { book, months } = desk, cur = book.currency, some = months.slice(-12), all = some.map((m) => {
        const sums = { Income: 0, Expenses: 0 };
        for (const [name, by] of book.balances({ from: `${m}-01`, to: monthEnd(`${m}-01`) })) if (rootOf(name) in sums) sums[rootOf(name)] += (by[cur] || 0) * (rootOf(name) === 'Income' ? -1 : 1);
        return { m, ...sums };
    }), most = Math.max(1, ...all.flatMap((a) => [a.Income, a.Expenses])), say = (v) => plain(Math.round(v / 100) * 100, cur, book.units).replace(/\.00$/, '');
    return h('section.card.chart', null, h('h2', null, 'Income and expenses', h('span.k-legend', null, h('span', null, h('i.in'), 'Income'), h('span', null, h('i.out'), 'Expenses'))),
        h('div.bars', null, all.map((a) => h('button.bar2', { type: 'button', title: `${monthName(a.m)}\nIncome ${say(a.Income)}\nExpenses ${say(a.Expenses)}`, 'aria-label': `${monthName(a.m)}: income ${say(a.Income)}, expenses ${say(a.Expenses)}`, onclick: () => act.month(a.m) },
            h('span.pair', null, h('i.in', { style: { height: `${Math.max(0, a.Income) / most * 100}%` } }), h('i.out', { style: { height: `${Math.max(0, a.Expenses) / most * 100}%` } })), h('small', null, MONTHS[+a.m.slice(5, 7) - 1].slice(0, 3))))));
}

export function drawOverview(box, desk, ui, act) {
    const { book, today, faults, now } = desk, cur = book.currency, year = today.slice(0, 4);
    if (!book.entries.length && !book.documents.length) {
        redraw(box, h('div.start', null, h('h2', null, 'Start your books'), h('div.answers', null, button('Import from bank', () => act.read(), { class: 'main' }), button('New invoice', () => act.make('invoice')), button('Money spent', () => act.make('spent')), button('Money received', () => act.make('received')))));
        return;
    }
    const end = book.balances({ to: today }), held = [...end].filter(([name]) => isCash(book, name)).map(([name, by]) => [name, by[cur] || 0]), has = held.reduce((s, [, v]) => s + v, 0);
    const owed = (side) => { const all = openDocuments(book, { on: today, side }).filter((s) => s.open > 0 && s.currency === cur && !isCredit(s.doc)), late = all.filter((s) => s.days); return { sum: all.reduce((s, d) => s + d.open, 0), n: all.length, late: late.length, lateSum: late.reduce((s, d) => s + d.open, 0) }; };
    const us = owed('sales'), them = owed('purchases'), m = today.slice(0, 7), in0 = desk.accounts(m).filter((a) => a.root === 'Income' || a.root === 'Expenses').reduce((s, a) => s + (a.root === 'Income' ? 1 : -1) * ((a.sums.find(([c]) => c === cur) || [0, 0])[1]), 0);
    const card = (label, sum, under, go, tone = '') => h('button.card.figure', { type: 'button', onclick: go }, h('span', null, label), h('b', null, book.money(sum, cur)), h(`small${tone ? `.${tone}` : ''}`, null, under || ' '));
    const list = [...faults.filter((f) => f.severity !== 'note'), ...faults.filter((f) => f.severity === 'note')], all = ui.everyFault ? list : list.slice(0, 6), waits = now.offered && !now.bank;
    const recent = book.entries.filter((e) => e.date <= today).slice(-6).reverse();
    redraw(box, h('div.home', null,
        h('div.figures', null,
            card('Money', has, held.filter(([, v]) => v).length > 1 ? `in ${count(held.filter(([, v]) => v).length, 'account')}` : held[0] ? short(held[0][0]) : '', () => act.account(held.sort((a, b) => b[1] - a[1])[0]?.[0] || null)),
            card('Owed to you', us.sum, us.late ? `${us.late} late, ${book.money(us.lateSum, cur)}` : us.n ? count(us.n, 'invoice') : 'Nothing open', () => act.documents('open'), us.late ? 'err' : ''),
            card('You owe', them.sum, them.late ? `${them.late} late` : them.n ? count(them.n, 'bill') : 'Nothing open', () => act.documents('bills'), them.late ? 'err' : ''),
            card(`${in0 < 0 ? 'Loss' : 'Profit'} in ${monthName(m, false)}`, Math.abs(in0), '', () => act.showReport('income'), '')),
        bars(desk, act),
        h('section.card', null, h('h2', null, 'Needs attention', list.length > 0 && h('span.k-badge', null, String(list.length))),
            waits && found({ what: `${now.offered.name} from the bank`, badge: 'Import', tone: 'ok', go: () => act.offered() }),
            all.map((f) => faultRow(desk, f, act)), !list.length && !waits && h('p.dim', null, 'All in order'), list.length > all.length && button(`Show all ${list.length}`, () => act.everyFault(), { class: 'k-link' })),
        h('section.card', null, h('h2', null, 'Latest', button('All transactions', () => act.account(null), { class: 'k-link' })), recent.map((e) => { const p = e.postings.find((x) => isCash(book, x.account)) || e.postings[0]; return found({ what: e.payee || e.note || 'No name', detail: `${dayName(e.date, year)} · ${e.from ? `${KINDS[e.from.kind] || ''} ${e.from.number || ''}` : e.meta?.pays ? `Payment of ${e.meta.pays}` : short((e.postings.find((x) => !isCash(book, x.account)) || p).account)}`, value: book.money(p.amount, p.currency), go: () => act.entry(e) }); }))));
}

// ---- accounts and a month -------------------------------------------------------------------

const HEADS = { Assets: 'Money and property', Liabilities: 'Debts', Equity: 'Own capital', Income: 'Income', Expenses: 'Expenses' };
export function drawAccounts(box, desk, ui, act) {
    const all = desk.accounts(ui.month), empty = all.filter((a) => !a.sums.length && a.name !== ui.account), parts = [button('All transactions', () => act.account(null), { class: ui.account ? '' : 'on', dataset: { key: 'all' } })];
    for (const root of ['Assets', 'Liabilities', 'Equity', 'Income', 'Expenses']) {
        const mine = all.filter((x) => x.root === root && (ui.everyAccount || x.sums.length || x.name === ui.account));
        if (!mine.length) continue;
        parts.push(h('h2', null, HEADS[root]));
        for (const a of mine) parts.push(h('button', { type: 'button', class: `${a.name === ui.account ? 'on' : ''} ${a.sums.length ? '' : 'none'}`, dataset: { key: a.name }, 'aria-pressed': String(a.name === ui.account), onclick: () => act.account(a.name === ui.account ? null : a.name) }, h('b', null, short(a.name)), h('span.sum', null, a.sums.map(([c, v]) => h('div', null, c === desk.book.currency ? plain(v, c, desk.book.units) : desk.book.money(v, c))))));
    }
    if (empty.length) parts.push(button(ui.everyAccount ? 'Hide unused' : `Show ${empty.length} unused`, () => act.everyAccount(), { class: 'more', dataset: { key: 'more' } }));
    redraw(box, parts);
}

export function drawMonth(box, desk, ui, act) {
    const { book, months } = desk, at = months.indexOf(ui.month), rows = desk.month(ui.month, ui.account), lineOf = (e) => (e.from || e).line, pick = h('select', { 'aria-label': 'Month', dataset: { key: 'pick' } }, months.map((m) => h('option', { value: m }, monthName(m)))), year = ui.month.slice(0, 4);
    pick.value = ui.month; pick.addEventListener('change', () => act.month(pick.value));
    const bar = h('div.bar', null, button('‹', () => act.month(months[at - 1]), { disabled: at <= 0, title: 'Month before', 'aria-label': 'Month before', dataset: { key: 'earlier' } }), pick, button('›', () => act.month(months[at + 1]), { disabled: at >= months.length - 1, title: 'Month after', 'aria-label': 'Month after', dataset: { key: 'later' } }), h('b', null, ui.account ? short(ui.account) : 'All transactions'));
    if (!rows.length) { redraw(box, bar, h('div.empty', null, 'Nothing this month')); return; }
    const who = (r) => h('td', null, r.payee || r.note || 'No name', r.payee && r.note && h('small', null, r.note), r.entry.flag === '!' && h('small.warn', null, 'In question')), choose = (e) => () => act.line(lineOf(e)), day = (r) => h('td.day', null, dayName(r.date, year)), list = (l) => [...new Set(l.map((p) => short(p.account)))].join(', ');
    if (ui.account) {
        redraw(box, bar, table([['Date'], ['Description'], ['Category'], ['Amount', 1], ['Balance', 1]], rows.map((r) => row(lineOf(r.entry) + r.account, lineOf(r.entry) === ui.line, choose(r.entry), day(r), who(r), h('td', null, list(r.entry.postings.filter((p) => p.account !== r.account))), h(`td.n${r.amount > 0 && rootOf(ui.account) === 'Assets' ? '.plus' : ''}`, null, book.money(r.amount, r.currency)), h('td.n', null, book.money(r.balance, r.currency))))));
        return;
    }
    redraw(box, bar, table([['Date'], ['Description'], ['From'], ['To'], ['Amount', 1]], rows.map((r) => {
        const sides = [1, -1].map((s) => r.entry.postings.filter((p) => p.amount * s > 0)), names = (l) => h('td', null, list(l)), cur = sides[0].length ? sides[0][0].currency : book.currency;
        return row(lineOf(r.entry), lineOf(r.entry) === ui.line, choose(r.entry), day(r), who(r), names(sides[1]), names(sides[0]), h('td.n', null, book.money(sides[0].filter((p) => p.currency === cur).reduce((s, p) => s + p.amount, 0), cur)));
    })));
}

// ---- the bank -------------------------------------------------------------------------------

export function drawBank(box, desk, ui, act) {
    const { bank, book } = desk, { offered } = desk.now, year = desk.today.slice(0, 4), offer = offered && (!bank || bank.name !== offered.name) && button(`Import ${offered.name}`, () => act.offered(), { id: 'offered' });
    if (!bank) { redraw(box, h('div.start.drop', null, h('h2', null, 'Drop a bank file here'), h('p.dim', null, 'CSV, OFX, QFX, CAMT.053, MT940'), h('div.answers', null, button('Choose file', () => act.read(), { class: 'main' }), offer))); return; }
    const bar = (...more) => h('div.bar', null, h('b', null, bank.name), ...more, h('span.k-spacer'), offer, button('Discard', () => act.leave()));
    if (bank.error) { redraw(box, bar(), h('p.err', null, bank.error)); return; }
    const problems = bank.statements.flatMap((s) => s.problems.map((p) => h('p.warn', null, p))), how = bank.statements.flatMap((s) => s.how);
    const always = new Set(ui.always), asks = bank.asks.map((a) => {
        const answer = (v) => act.answer(a.id, v, always.has(a.id)), l = a.step && a.step.line, name = (o) => (book.account(o.means) ? short(o.means) : { leave: 'Skip' }[o.answer] || o.means);
        return h(`div.ask${a.said ? '.said' : ''}`, { dataset: { ask: a.id } },
            l ? h('div.line', { title: a.step.reason }, h('span.day', null, dayName(l.date, year)), h('span', null, l.payee || l.text || 'No name', l.text && l.text !== l.payee && h('small', null, l.text)), h('span.sum', null, book.money(l.amount, l.currency))) : h('p', null, a.question),
            h('div.answers', null,
                a.options.filter((o) => o.answer !== 'new').map((o) => button(name(o), () => answer(a.said === o.answer ? '' : o.answer), { class: a.said === o.answer ? 'active' : '', 'aria-pressed': String(a.said === o.answer), dataset: { key: `${a.id} ${o.answer}` } })),
                l && accountList(book, 'Category', a.options.some((o) => o.answer === a.said) ? '' : a.said, answer, { dataset: { key: `${a.id} account` } }),
                l && h('label', null, h('input', { type: 'checkbox', checked: always.has(a.id), onchange: (e) => act.always(a.id, e.target.checked) }), 'Always')));
    });
    const steps = bank.plan ? bank.plan.steps : [], sure = steps.filter((s) => !['ask', 'seen'].includes(s.does)), seen = steps.length - sure.length - bank.asks.length, said = bank.asks.filter((a) => a.said && a.said !== 'leave').length, ready = sure.length + said;
    const what = (s) => (s.does === 'pay' ? `Pays ${s.documents.map(keyOf).join(', ')}` : s.does === 'new' ? short(s.account) : s.does === 'transfer' ? `Transfer, ${short(s.account || s.other.account)}` : s.does === 'match' ? 'Already entered' : 'Transfer');
    redraw(box, bar(bank.plan && button(ready ? `Add ${count(ready, 'transaction')}` : 'Nothing to add', () => act.enter(), { id: 'enter', class: 'main', disabled: !ready })), problems,
        bank.asks.length > 0 && h('h3', null, bank.plan ? 'Choose a category' : 'About this file', h('span.k-badge', null, bank.plan ? `${bank.asks.filter((a) => a.said).length} of ${bank.asks.length}` : String(bank.asks.length))), asks,
        sure.length > 0 && [h('h3', { title: how.join('\n') }, 'Recognised', h('span.k-badge.ok', null, String(sure.length))), table([['Date'], ['Description'], ['Category'], ['Amount', 1]], sure.map((s) => h('tr', { title: `${s.reason[0].toUpperCase()}${s.reason.slice(1)}` }, h('td.day', null, dayName(s.line.date, year)), h('td', null, s.line.payee || s.line.text, s.line.payee && s.line.text !== s.line.payee && h('small', null, s.line.text)), h('td', null, what(s)), h('td.n', null, book.money(s.line.amount, s.line.currency)))), true)],
        seen > 0 && h('p.dim', null, `${count(seen, 'line')} imported before`));
}

// ---- invoices and bills ---------------------------------------------------------------------

const sheet = (el) => h('div.sheet', null, el);
const KINDS = { invoice: 'Invoice', credit: 'Credit note', bill: 'Bill', 'bill-credit': 'Supplier credit' };
/** How a document stands, as a badge. */
const badge = (s, year) => (s.open > 0 && s.days ? h(`span.k-badge.${s.days > 30 ? 'err' : 'warn'}`, null, `${count(s.days, 'day')} late`) : s.open > 0 ? h('span.k-badge', null, s.paid ? 'Part paid' : `Due ${dayName(s.due, year)}`) : s.open < 0 ? h('span.k-badge.warn', null, isCredit(s.doc) ? 'To refund' : 'Overpaid') : h('span.k-badge.ok', null, 'Paid'));

export function drawDocuments(box, desk, ui, act) {
    const { book, today } = desk, year = today.slice(0, 4), all = book.documents.filter((d) => !(d.faults && d.faults.length)), doc = ui.number && all.find((d) => keyOf(d) === ui.number);
    if (doc) {
        const s = statusOf(book, doc, today), bill = !isSale(doc), to = !bill && !(book.party(doc.party)?.meta.address);
        redraw(box, h('div.bar', null, button('‹ All', () => act.number(null), { id: 'all-documents' }), h('b', null, `${KINDS[doc.kind]} ${doc.number}`), h('span', { title: s.sentence }, badge(s, year)), h('span.k-spacer'), !bill && !book.owner && button('Your details', () => act.make('owner'), { id: 'own-details' }), to && button('Add address', () => act.customer(doc.party)), !bill && !isCredit(doc) && button('Credit', () => act.say(`credit ${doc.number}`)), !bill && button('Save as e-invoice', () => act.paper(doc, 'xml')), !bill && button('Save as PDF', () => act.paper(doc, 'pdf'), { id: 'paper' }), s.open > 0 && !isCredit(doc) && button('Record payment', () => act.pay(doc), { id: 'paid', class: 'main' })),
            bill ? billCard(book, doc, s, year) : sheet(invoiceElement(book, doc, { on: today })));
        return;
    }
    const kinds = { open: ['Open', (d) => open.has(d)], invoices: ['Invoices', isSale], bills: ['Bills', (d) => !isSale(d)], all: ['All', () => true] }, open = new Set(openDocuments(book, { on: today }).map((s) => s.doc)), shown = ui.kind === 'open' ? openDocuments(book, { on: today }).map((s) => s.doc) : all.filter(kinds[ui.kind][1]).sort((a, b) => open.has(b) - open.has(a) || (a.date < b.date ? 1 : a.date > b.date ? -1 : a.number < b.number ? 1 : -1));
    redraw(box, h('div.bar', null, Object.entries(kinds).map(([k, [t, f]]) => button(t, () => act.documents(k), { class: k === ui.kind ? 'active' : '', 'aria-pressed': String(k === ui.kind), dataset: { key: k } })), h('span.k-spacer'), button('New invoice', () => act.make('invoice'))),
        shown.length ? table([['Number'], ['Name'], ['Date'], [''], ['Amount', 1], ['Open', 1]], shown.map((d) => { const s = statusOf(book, d, today); return row(keyOf(d), false, () => act.number(keyOf(d)), h('td', null, d.number, d.kind !== 'invoice' && h('small', null, KINDS[d.kind])), h('td', null, d.party), h('td.day', null, dayName(d.date, year)), h('td', null, badge(s, year)), h('td.n', null, book.money(s.total, s.currency)), h('td.n', null, s.open ? book.money(s.open, s.currency) : '')); })) : h('div.empty', null, 'Nothing here'));
}
function billCard(book, doc, s, year) {
    return h('section.card.bill', null, h('h2', null, doc.party), h('p.dim', null, `${dayName(doc.date, year)}, due ${dayName(s.due, year)}`), h('table.split', null, doc.lines.map((l) => h('tr', null, h('td', null, l.text || 'Item', h('small', null, `${l.quantity} ${l.unit} × ${l.price}`)), h('td', null, short(l.to || doc.meta.to || '')))), h('tr', null, h('td', null, h('b', null, 'Total')), h('td.n', null, h('b', null, book.money(s.total, s.currency)))), s.paid > 0 && h('tr', null, h('td', null, 'Paid'), h('td.n', null, book.money(s.paid, s.currency)))));
}

// ---- reports --------------------------------------------------------------------------------

/** What cash will do, which is no Report, as a page. */
function forecastPage(f, book) {
    const say = (v) => plain(v, f.currency, book.units), el = pageElement('');
    el.append(h('h1', null, 'Cash ahead'), h('p.dim', null, `From ${f.on}, in ${f.currency}`), h('figure'), h('table', null, h('thead', null, h('tr', null, h('th', null, 'Month'), ['Low', 'Most likely', 'High'].map((t) => h('th.n', null, t)))), h('tbody', null, f.rows.map((r) => h('tr', null, h('td', null, r.month), [r.low, r.middle, r.high].map((v) => h('td.n', null, say(v))))))), ...f.notes.map((n) => h('p.small.dim', { style: 'margin-top:8px' }, n)));
    return el;
}
/** Writes a report as .pdf, .xlsx or .txt; gives the sentence that says so. */
export function saveReport(desk, kind, path, options) {
    const r = desk.report(kind, options), type = path.split('.').pop().toLowerCase();
    if (kind !== 'forecast') r.save(path);
    else if (type === 'pdf') { const el = forecastPage(r, desk.book); el.querySelector('figure').remove(); reportPdf([], { path, title: 'Cash ahead', more: [el, forecastFigure(r, { under: true })] }); } else if (type === 'xlsx') saveSheets(desk.book, [], path, { forecast: r }); else require('fs').writeFileSync(path, `${r.text}\n`);
    return `Saved ${path}.`;
}

export function drawReports(box, desk, ui, act) {
    const { years } = desk, choice = (label, options, value, pick) => { const s = h('select', { 'aria-label': label, dataset: { key: label } }, options.map(([v, t]) => h('option', { value: v }, t))); s.value = value; s.addEventListener('change', () => pick(s.value)); return s; };
    const bar = h('div.bar', null, Object.entries(REPORTS).map(([k, t]) => button(t, () => act.report({ report: k }), { class: k === ui.report ? 'active' : '', 'aria-pressed': String(k === ui.report), dataset: { key: k, report: k } })));
    const under = h('div.bar', null, choice('Year', years.map((y) => [y, y]), ui.year, (year) => act.report({ year })), ['income', 'cash'].includes(ui.report) && choice('Columns', [['', 'Whole year'], ['quarter', 'By quarter'], ['month', 'By month']], ui.by, (by) => act.report({ by })), h('span.k-spacer'), button('Save as PDF', () => act.saveReport('pdf'), { id: 'report-pdf' }), button('Save as Excel', () => act.saveReport('xlsx')));
    let page;
    try {
        const r = desk.report(ui.report, { year: ui.year, by: ui.by || undefined });
        if (ui.report === 'forecast') { page = forecastPage(r, desk.book); page.querySelector('figure').append(forecastFigure(r, { under: true }).element); } else page = r.element;
        page = sheet(page);
    } catch (e) { if (e.name !== 'LedgerError') throw e; page = h('div.empty', null, e.message); }
    redraw(box, bar, under, page);
}

// ---- what is chosen, at the right -------------------------------------------------------------

export function drawSide(box, desk, ui, act) {
    const { book } = desk, it = ui.line && book.items.find((i) => i.line === ui.line);
    box.hidden = !it;
    if (!it) { clear(box); return; }
    const why = desk.fixed(it), e = it.postings ? it : book.entries.find((x) => x.from === it) || null, all = e ? e.postings : [], closed = why && 'Closed period';
    redraw(box, h('div.head', null, h('h2', null, it.payee || it.party || it.note || it.kind), button('×', () => act.line(null), { class: 'x', title: 'Close', 'aria-label': 'Close' })),
        h('p.dim', null, [dayName(it.date || '', desk.today.slice(0, 4)), it.payee && it.note, it.number].filter(Boolean).join(' · '), it.flag === '!' && h('span.k-badge.warn', null, 'In question'), closed && h('span.k-badge', { title: why }, closed)),
        [['From', -1], ['To', 1]].map(([t, sign]) => h('table.split', null, h('tr', null, h('th', null, t)), all.filter((p) => p.amount * sign > 0).map((p) => h('tr', null, h('td', null, short(p.account), h('small', null, HEADS[rootOf(p.account)])), h('td.n', null, book.money(Math.abs(p.amount), p.currency)))))),
        !why && it.postings && it.postings.filter((p) => ['Income', 'Expenses'].includes(rootOf(p.account))).map((p) => h('label', null, 'Category', accountList(book, 'Category', p.account, (to) => to !== p.account && act.move(it.line, p.account, to), { dataset: { move: p.account } }))),
        h('div.answers', null, it.lines && button('Open', () => act.number(keyOf(it))), !why && it.flag && button(it.flag === '!' ? 'Mark as checked' : 'Mark in question', () => act.flag(it.line, it.flag === '!' ? '*' : '!')), !why && button('Delete', () => act.remove(it.line), { id: 'remove', class: 'danger' })));
}

/** What a sentence left open, with an answer to each button, or the answer to a question with the way to where it stands, under the box it was said in. */
export function drawUnsure(ui, act) {
    document.getElementById('unsure')?.remove();
    if (!ui.unsure) return;
    const box = h('div#unsure.k-words', { role: 'dialog', 'aria-label': ui.unsure.message }, h('p', null, ui.unsure.message), h('div.answers', null, ui.unsure.options.map((o) => button(short(o.label), () => act.say(o.sentence))), ui.unsure.go ? button('Show', () => { const [what, of] = ui.unsure.go; act.unsure(null); act[what](of); }) : button('Cancel', () => act.unsure(null)))), r = document.getElementById('words').getBoundingClientRect();
    box.style.top = `${Math.round(r.bottom + 6)}px`; box.style.right = `${Math.round(innerWidth - r.right)}px`;
    document.body.append(box);
}
