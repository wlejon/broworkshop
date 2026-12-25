// apps/books/views.js: the page's parts, each drawn from the desk alone. `ui` is what is chosen
// on the page: { month, account, line, number, report, year, by, unsure }, and `act` what a
// button does (main.js).

import { forecastFigure, invoiceElement, openDocuments, reportPdf, saveSheets, statusOf } from '/lib/ledger/index.js';
import { count, plain } from '/lib/ledger/money.js';
import { isCredit, isSale, keyOf } from '/lib/ledger/documents.js';
import { pageElement } from '/lib/ledger/page.js';
import { ROOTS, rootOf } from '/lib/ledger/book.js';
import { clear, h } from '/lib/kit/dom.js';
import { EXAMPLES } from './words.js';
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
    const s = h('select', { 'aria-label': label, ...props }, h('option', { value: '' }, label), ROOTS.slice().reverse().flatMap((r) => book.accounts.filter((a) => rootOf(a.name) === r)).map((a) => h('option', { value: a.name }, a.name)));
    s.value = value || '';
    s.addEventListener('change', () => { if (s.value) onpick(s.value); });
    return s;
}

// ---- accounts and a month -------------------------------------------------------------------

export function drawAccounts(box, desk, ui, act) {
    const all = desk.accounts(ui.month), parts = [];
    for (const [title, roots] of [[`At the end of ${ui.month}`, ['Assets', 'Liabilities', 'Equity']], [`In ${ui.month}`, ['Income', 'Expenses']]]) {
        parts.push(h('h2', null, title));
        for (const a of all.filter((x) => roots.includes(x.root))) parts.push(h('button', { type: 'button', class: `${a.name === ui.account ? 'on' : ''} ${a.sums.length ? '' : 'none'}`, dataset: { key: a.name }, 'aria-pressed': String(a.name === ui.account), onclick: () => act.account(a.name === ui.account ? null : a.name) }, h('b', null, a.name), h('span.sum', null, a.sums.map(([c, v]) => h('div', null, c === desk.book.currency ? plain(v, c, desk.book.units) : desk.book.money(v, c))))));
    }
    redraw(box, parts);
}

export function drawMonth(box, desk, ui, act) {
    const { book, months } = desk, at = months.indexOf(ui.month), rows = desk.month(ui.month, ui.account), lineOf = (e) => (e.from || e).line, pick = h('select', { 'aria-label': 'Month', dataset: { key: 'pick' } }, months.map((m) => h('option', { value: m }, m)));
    pick.value = ui.month; pick.addEventListener('change', () => act.month(pick.value));
    const bar = h('div.bar', null, button('Earlier', () => act.month(months[at - 1]), { disabled: at <= 0, dataset: { key: 'earlier' } }), pick, button('Later', () => act.month(months[at + 1]), { disabled: at >= months.length - 1, dataset: { key: 'later' } }), h('b', null, ui.account || 'All entries'), ui.account && button('All entries', () => act.account(null)));
    if (!rows.length) { redraw(box, bar, h('div.empty', null, `Nothing ${ui.account ? `on ${ui.account} ` : ''}in ${ui.month}.`)); return; }
    const who = (r) => h('td', null, r.payee || r.note || 'without a name', r.payee && r.note && h('small', null, r.note)), choose = (e) => () => act.line(lineOf(e)), day = (r) => h('td.day', null, r.date);
    if (ui.account) {
        redraw(box, bar, table([['Day'], ['Who and what'], ['Against'], ['Amount', 1], ['Balance', 1]], rows.map((r) => row(lineOf(r.entry) + r.account, lineOf(r.entry) === ui.line, choose(r.entry), day(r), who(r), h('td', null, [...new Set(r.entry.postings.filter((p) => p.account !== r.account).map((p) => p.account))].join(', ')), h('td.n', null, book.money(r.amount, r.currency)), h('td.n', null, book.money(r.balance, r.currency))))));
        return;
    }
    redraw(box, bar, table([['Day'], ['Who and what'], ['To'], ['From'], ['Amount', 1]], rows.map((r) => {
        const sides = [1, -1].map((s) => r.entry.postings.filter((p) => p.amount * s > 0)), names = (l) => h('td', null, [...new Set(l.map((p) => p.account))].join(', ')), cur = sides[0].length ? sides[0][0].currency : book.currency;
        return row(lineOf(r.entry), lineOf(r.entry) === ui.line, choose(r.entry), day(r), who(r), names(sides[0]), names(sides[1]), h('td.n', null, book.money(sides[0].filter((p) => p.currency === cur).reduce((s, p) => s + p.amount, 0), cur)));
    })));
}

// ---- the bank -------------------------------------------------------------------------------

export function drawBank(box, desk, ui, act) {
    const { bank, book } = desk, { offered } = desk.now, offer = offered && (!bank || bank.name !== offered.name) && button(`Read the example's ${offered.name}`, () => act.offered(), { id: 'offered' });
    if (!bank) { redraw(box, h('div.empty', null, 'Drop a file from the bank here: CSV, OFX, QFX, CAMT.053 or MT940. Nothing is booked by reading it.'), offer); return; }
    const bar = (...more) => h('div.bar', null, h('b', null, bank.name), ...more, button('Put it away', () => act.leave()), offer);
    if (bank.error) { redraw(box, bar(), h('p.err', null, bank.error)); return; }
    const how = bank.statements.flatMap((s) => [...s.problems.map((p) => h('p.warn', null, p)), ...s.how.map((t) => h('p.dim', null, t))]);
    const always = new Set(ui.always), asks = bank.asks.map((a) => {
        const answer = (v) => act.answer(a.id, v, always.has(a.id)), l = a.step && a.step.line;
        return h(`div.ask${a.said ? '.said' : ''}`, { dataset: { ask: a.id } },
            l ? [h('div.line', null, h('span.day', null, l.date), h('span', null, l.payee || l.text || 'without a name'), h('span.sum', null, book.money(l.amount, l.currency))), h('p', null, l.text && l.text !== l.payee && h('small', null, l.text), h('small', null, `${a.step.reason[0].toUpperCase()}${a.step.reason.slice(1)}.`))] : h('p', null, a.question),
            h('div.answers', null,
                a.options.filter((o) => o.answer !== 'new').map((o) => button(o.means, () => answer(a.said === o.answer ? '' : o.answer), { class: a.said === o.answer ? 'active' : '', dataset: { key: `${a.id} ${o.answer}` } })),
                l && accountList(book, 'Another account', a.options.some((o) => o.answer === a.said) ? '' : a.said, answer, { dataset: { key: `${a.id} account` } }),
                l && h('label', null, h('input', { type: 'checkbox', checked: always.has(a.id), onchange: (e) => act.always(a.id, e.target.checked) }), 'from now on')));
    });
    const steps = bank.plan ? bank.plan.steps : [], sure = steps.filter((s) => !['ask', 'seen'].includes(s.does)), seen = steps.length - sure.length - bank.asks.length, said = bank.asks.filter((a) => a.said && a.said !== 'leave').length, ready = sure.length + said;
    const does = { match: 'is there already', transfer: 'moved to', half: 'moved', pay: 'pays', new: 'to' }, what = (s) => (s.does === 'pay' ? `pays ${s.documents.map(keyOf).join(', ')}` : s.does === 'new' || s.does === 'transfer' ? `${does[s.does]} ${s.account || s.other.account}` : does[s.does]);
    redraw(box, bar(bank.plan && button(ready ? `Book ${count(ready, 'line')}` : 'Nothing to book', () => act.enter(), { id: 'enter', class: 'primary', disabled: !ready })), how,
        bank.asks.length && h('h3', null, bank.plan ? `${count(bank.asks.length, 'question')}, ${said} answered` : 'Before the lines can be read'), asks,
        sure.length && [h('h3', null, `${count(sure.length, 'line')} sorted, and why`), table([['Day'], ['Who and what'], ['What it is'], ['Amount', 1]], sure.map((s) => h('tr', null, h('td.day', null, s.line.date), h('td', null, s.line.payee || s.line.text, s.line.text !== s.line.payee && h('small', null, s.line.text)), h('td', null, what(s), h('small', null, `${s.reason}.`)), h('td.n', null, book.money(s.line.amount, s.line.currency)))), true)],
        seen > 0 && h('p.dim', null, `${count(seen, 'line')} read before.`));
}

// ---- invoices and bills ---------------------------------------------------------------------

const sheet = (el) => h('div.sheet', null, el);

export function drawDocuments(box, desk, ui, act) {
    const { book, today } = desk, all = book.documents.filter((d) => !(d.faults && d.faults.length)), doc = ui.number && all.find((d) => keyOf(d) === ui.number);
    if (doc) {
        const s = statusOf(book, doc, today), bill = !isSale(doc);
        redraw(box, h('div.bar', null, button('All', () => act.number(null), { id: 'all-documents' }), h('b', null, keyOf(doc)), !bill && button('Save as PDF', () => act.paper(doc, 'pdf'), { id: 'paper' }), !bill && button('Save as UBL', () => act.paper(doc, 'xml')), s.open > 0 && !isCredit(doc) && button('It is paid', () => act.say(`${keyOf(doc)} is paid`), { id: 'paid' }), !bill && !isCredit(doc) && button('Credit it', () => act.say(`credit ${doc.number}`)), h('span.dim', null, s.sentence)),
            bill ? h('pre', null, book.say(doc)) : sheet(invoiceElement(book, doc, { on: today })));
        return;
    }
    if (!all.length) { redraw(box, h('div.empty', null, 'No invoice and no bill yet. Say one at the top.')); return; }
    const open = new Set(openDocuments(book, { on: today }).map((s) => s.doc)), kinds = { invoice: 'Invoice', credit: 'Credit note', bill: 'Bill', 'bill-credit': 'Credit from a supplier' };
    redraw(box, table([['Number'], ['Day'], ['Who'], ['What'], ['How it stands'], ['Amount', 1]], all.slice().sort((a, b) => open.has(b) - open.has(a) || (a.date < b.date ? 1 : a.date > b.date ? -1 : a.number < b.number ? 1 : -1)).map((d) => { const s = statusOf(book, d, today); return row(keyOf(d), false, () => act.number(keyOf(d)), h('td', null, d.number), h('td.day', null, d.date), h('td', null, d.party), h('td', null, kinds[d.kind]), h(`td${s.days && s.open ? '.late' : ''}`, null, s.open > 0 && s.days ? `overdue ${count(s.days, 'day')}` : s.open > 0 ? `${s.state}, due ${s.due}` : s.state), h('td.n', null, book.money(s.total, s.currency))); })));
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
    else if (type === 'pdf') { const el = forecastPage(r, desk.book); el.querySelector('figure').remove(); reportPdf([], { path, title: 'Cash ahead', more: [el, forecastFigure(r)] }); } else if (type === 'xlsx') saveSheets(desk.book, [], path, { forecast: r }); else require('fs').writeFileSync(path, `${r.text}\n`);
    return `Saved ${path}.`;
}

export function drawReports(box, desk, ui, act) {
    const { years } = desk, choice = (label, options, value, pick) => { const s = h('select', { 'aria-label': label, dataset: { key: label } }, options.map(([v, t]) => h('option', { value: v }, t))); s.value = value; s.addEventListener('change', () => pick(s.value)); return s; };
    const bar = h('div.bar', null, Object.entries(REPORTS).map(([k, t]) => button(t, () => act.report({ report: k }), { class: k === ui.report ? 'active' : '', dataset: { key: k, report: k } })), choice('Year', years.map((y) => [y, y]), ui.year, (year) => act.report({ year })), ['income', 'cash'].includes(ui.report) && choice('Columns', [['', 'the whole year'], ['quarter', 'by quarter'], ['month', 'by month']], ui.by, (by) => act.report({ by })), button('Save as PDF', () => act.saveReport('pdf'), { id: 'report-pdf' }), button('Save as workbook', () => act.saveReport('xlsx')));
    let page;
    try {
        const r = desk.report(ui.report, { year: ui.year, by: ui.by || undefined });
        if (ui.report === 'forecast') { page = forecastPage(r, desk.book); page.querySelector('figure').append(forecastFigure(r).element); } else page = r.element;
        page = sheet(page);
    } catch (e) { if (e.name !== 'LedgerError') throw e; page = h('div.empty', null, e.message); }
    redraw(box, bar, page);
}

// ---- what to know, at the right ---------------------------------------------------------------

export function drawSide(box, desk, ui, act) {
    const { book, faults, now } = desk, parts = [], put = (title, ...list) => parts.push(h('h2', null, title), ...list);
    if (ui.unsure) put(ui.unsure.message, h('div.answers', { id: 'unsure' }, ui.unsure.options.map((o) => button(o.label, () => act.say(o.sentence)))));
    if (now.said) put('Last step', h('p.done', null, now.said));
    const it = ui.line && book.items.find((i) => i.line === ui.line);
    if (it) {
        const why = desk.fixed(it), mine = it.postings || [];
        put('Chosen', h('pre', null, book.say(it)), h('div.answers', null,
            it.lines && button('Show it', () => act.number(keyOf(it))),
            !why && mine.filter((p) => ['Income', 'Expenses'].includes(rootOf(p.account))).map((p) => accountList(book, `Move ${p.account} to`, '', (to) => act.move(it.line, p.account, to), { dataset: { move: p.account } })),
            !why && it.flag && button(it.flag === '!' ? 'It is settled' : 'Put in question', () => act.flag(it.line, it.flag === '!' ? '*' : '!')),
            !why && button('Take it out', () => act.remove(it.line), { id: 'remove' })), why && h('p.dim', null, why));
    }
    const worth = faults.filter((f) => f.severity !== 'note'), list = [...worth, ...faults.filter((f) => f.severity === 'note')];
    put('To look into', list.length ? list.slice(0, 12).map((f) => button(f.what, () => act.fault(f), { class: `fault ${f.severity}` })) : h('p', null, 'Nothing is amiss.'), list.length > 12 && h('p.dim', null, `and ${list.length - 12} more`));
    put('What can be said', EXAMPLES.map((e) => button(e, () => act.example(e), { class: 'example' })));
    redraw(box, parts);
}
