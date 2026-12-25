// apps/books: a book of lib/ledger kept on a page: how it stands at a glance, its transactions,
// the bank's file with only what is unsure asked, invoices, reports as pages and PDF. Every step
// can be undone. What the page does is done by desk.js; views.js draws it, forms.js asks.

import { boot } from '/lib/kit/app.js';
import { tabs as makeTabs } from '/lib/kit/ui.js';
import { menu } from '/lib/kit/float.js';
import { told } from '/lib/kit/plainly.js';
import { wordsBox } from '/lib/kit/words.js';
import { recentFiles, startScreen } from '/lib/kit/start.js';
import { codeEditor } from '/lib/code/index.js';
import { findDocument, invoicePdf, keyOf, toUbl } from '/lib/ledger/index.js';
import { Desk, EXAMPLE_BOOKS } from './desk.js';
import { ASKS } from './asks.js';
import { Unsure } from './words.js';
import { accountForm, billForm, customerForm, invoiceForm, moneyForm, moveForm, openingForm, ownerForm, payForm } from './forms.js';
import { drawAccounts, drawBank, drawDocuments, drawMonth, drawOverview, drawReports, drawSide, drawUnsure, saveReport } from './views.js';
import { agentOf } from './agent.js';

const app = boot({ title: 'Books' }), $ = (id) => document.getElementById(id), path = require('path');
const editor = codeEditor('#code', { value: '', language: 'text', theme: 'dark', minimap: false });
/** What is chosen on the page. */
const ui = { month: '', account: null, line: null, number: null, kind: 'open', report: 'income', year: '', by: 'quarter', unsure: null, always: [] };
const recent = recentFiles('books');
let timer = 0, quiet = 0, tabs = null, still = 1;

const desk = new Desk({ onChange: (what) => { settleUi(what); draw(); } });

/** Runs something; what goes wrong is said, not thrown, and what is left open is asked. */
async function attempt(fn) {
    try { return await fn(); } catch (e) {
        if (e instanceof Unsure) { ui.unsure = e; drawUnsure(ui, act); } else app.status.error(e);
        return undefined;
    }
}

// ---- drawing --------------------------------------------------------------------------------

/** After a step the lines of the text are others; the month and the account stay where they can. */
function settleUi(what) {
    clearTimeout(timer); timer = 0;
    ui.unsure = null;
    if (what !== 'saved') ui.line = null;
    const { months, years, book } = desk;
    if (!months.includes(ui.month)) ui.month = months[months.length - 1];
    if (!years.includes(ui.year)) ui.year = years[years.length - 1];
    if (ui.account && !book.account(ui.account)) ui.account = null;
    if (ui.number && !findDocument(book, ui.number)) ui.number = null;
    const open = new Set(desk.bank ? desk.bank.asks.map((a) => a.id) : []);
    ui.always = ui.always.filter((id) => open.has(id));
    if (what === 'push') app.status.ok(desk.now.said);
}
const PANES = { overview: drawOverview, month: drawMonth, bank: drawBank, documents: drawDocuments, reports: drawReports };
function pane() { const f = PANES[tabs.current]; if (f) f($(tabs.current), desk, ui, act); else code(); }
function draw() {
    const none = desk.at < 0;
    document.body.classList.toggle('starting', none); $('start').hidden = !none;
    if (none) { begun(); return; }
    const { now, bank } = desk, asks = bank ? bank.asks.filter((a) => !a.said).length : 0;
    $('undo').disabled = desk.at <= 0; $('redo').disabled = desk.at >= desk.states.length - 1;
    $('title').textContent = `${desk.book.title || 'Untitled'}${desk.dirty ? ' •' : ''}`; $('file').title = `${now.path || 'Not saved yet'}`;
    $('bank-tab').textContent = asks ? `Bank import (${asks})` : 'Bank import';
    document.body.classList.toggle('listed', tabs.current === 'month');
    drawAccounts($('accounts'), desk, ui, act); pane(); drawSide($('side'), desk, ui, act); drawUnsure(ui, act);
}
/** Before a book is open: a new one, the last ones, and examples. */
function begun() {
    startScreen('#start', {
        begin: [['New books', () => did(() => begin(() => desk.sample('empty')))], ['Open…', open]], recent: recent.files, open: (f) => did(() => begin(() => opened(f))),
        examples: EXAMPLES_SHOWN.map(([name, title]) => [title, () => did(() => begin(() => desk.sample(name)))]),
    });
}
/** The text in its editor, with what is wrong with it marked. */
function code() {
    const { text } = desk.now;
    if (editor.value !== text) { quiet++; editor.value = text; quiet--; }
    const starts = [0];
    for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
    editor.setMarks('problems', desk.book.problems.filter((p) => p.line).map((p) => ({ from: starts[p.line - 1], to: Math.max(starts[p.line - 1] + 1, (starts[p.line] ?? text.length + 1) - 1), underline: 'error', ruler: 'error', message: p.what })));
}
editor.on('change', () => {
    if (quiet) return;
    clearTimeout(timer);
    timer = setTimeout(() => { timer = 0; attempt(() => desk.set(editor.value)); }, 700);
});
/** What was typed a moment ago is a step of its own before the next one. */
function typed() { if (timer) { clearTimeout(timer); timer = 0; desk.set(editor.value); } }

// ---- what the buttons do ---------------------------------------------------------------------

/** Changes what is chosen, and draws; nothing of the book. */
const choose = (more, tab) => { Object.assign(ui, more); if (tab && tabs.current !== tab) { still++; tabs.select(tab); still--; } draw(); };
const did = (fn) => attempt(() => { typed(); return fn(); });
/** Asks for a path to write to; `name` is what it would be called. */
async function where(filter, name) { const [to] = [].concat((await showSaveFileDialogAsync(filter, name.replace(/[^\p{L}\p{N} ._-]+/gu, '-'))) || []); return to; }

const act = {
    account: (account) => choose({ account, line: null }, 'month'),
    entry: (e) => choose({ month: e.date.slice(0, 7), account: null, line: (e.from || e).line }, 'month'),
    documents: (kind) => choose({ kind, number: null }, 'documents'),
    showReport: (report) => choose({ report }, 'reports'),
    everyFault: () => choose({ everyFault: true }), everyAccount: () => choose({ everyAccount: !ui.everyAccount }),
    unsure: (e) => { ui.unsure = e; drawUnsure(ui, act); },
    month: (month) => { if (month) choose({ month, line: null, ...(tabs.current === 'month' ? {} : { account: null }) }, 'month'); },
    line: (line) => choose({ line: ui.line === line ? null : line }),
    number: (number) => choose({ number }, 'documents'),
    report: (more) => choose(more),
    say: (sentence) => did(() => {
        act.unsure(null);   // what was asked or answered before is done with
        const out = desk.hear(sentence);
        if (out.say) { app.status.ok(out.took); act.unsure({ message: out.say, go: out.go, options: [] }); return out; }
        if (out.number) act.number(out.number);
        app.status.ok(told(out.took, out.said));
        return out;
    }),
    /** Something new, by its form: 'invoice', 'bill', 'owner', 'spent', 'received', 'move', 'customer', 'account' or 'opening'. */
    make: (what) => did(async () => {
        const does = await { invoice: invoiceForm, bill: billForm, owner: ownerForm, spent: (d) => moneyForm(d, true), received: (d) => moneyForm(d, false), move: moveForm, opening: openingForm, customer: customerForm, account: accountForm }[what](desk);
        if (!does) return;
        desk.change(does);
        if (does.number) act.number(does.number);
    }),
    pay: (doc) => did(async () => { const does = await payForm(desk, doc); if (does) desk.change(does); }),
    customer: (name) => did(async () => { const does = await customerForm(desk, name); if (does) desk.change(does); }),
    read: () => did(async () => { const [file] = [].concat((await showOpenFileDialogAsync('Files of a bank|csv;txt;tsv;ofx;qfx;xml;sta;mt940;940')) || []); if (file) { desk.drop(path.basename(file), require('fs').readFileSync(file)); tabs.select('bank'); draw(); } }),
    move: (line, from, to) => did(() => desk.move(line, from, to)),
    flag: (line, flag) => did(() => desk.flag(line, flag)),
    remove: (line) => did(() => desk.remove(line)),
    offered: () => did(() => { const { name, source } = desk.now.offered; desk.drop(name, source); choose({}, 'bank'); }),
    answer: (id, value, always) => did(() => desk.answer(id, value, { always: always && !!value && value !== 'leave' })),
    always: (id, on) => { ui.always = on ? [...ui.always, id] : ui.always.filter((x) => x !== id); },
    enter: () => did(() => desk.enter()),
    leave: () => did(() => desk.leave()),
    /** Goes to where a fault is: its entry in its month, or its line in the text. */
    fault(f) {
        const it = f.item && (f.item.from || f.item);
        if (it && it.lines && it.number && !it.faults.length) { act.number(keyOf(it)); return; }
        if (it && it.date && it.kind && !it.faults.length) choose({ month: it.date.slice(0, 7), account: null, line: it.line }, 'month');
        else if (f.line) { choose({}, 'text'); editor.goTo(f.line); }
    },
    paper: (doc, kind) => attempt(async () => {
        const xml = kind === 'xml' ? toUbl(desk.book, doc) : null, to = await where(kind === 'xml' ? 'UBL|xml' : 'PDF|pdf', `${doc.number}.${kind}`);
        if (!to) return;
        if (xml) require('fs').writeFileSync(to, xml); else invoicePdf(desk.book, doc, { path: to, on: desk.today });
        app.status.ok(`Saved ${to}.`);
    }),
    saveReport: (kind) => attempt(async () => { const to = await where(kind === 'pdf' ? 'PDF|pdf' : 'Workbook|xlsx', `${ui.report} ${ui.year}.${kind}`); if (to) app.status.ok(saveReport(desk, ui.report, to, { year: ui.year, by: ui.by || undefined })); }),
};
function step(by) { const was = timer; typed(); if (was && by > 0) return; const said = by < 0 ? desk.undo() : desk.redo(); if (said) app.status.ok(`${by < 0 ? 'Undone' : 'Done again'}: ${said}`); }

// ---- files ----------------------------------------------------------------------------------

const EXAMPLES_SHOWN = Object.entries(EXAMPLE_BOOKS).filter(([name]) => name !== 'empty').map(([name, { title }]) => [name, title]);
const opened = (file) => { const said = desk.open(file); recent.add(file); return said; };
/** Opens a book, or reads a bank's file onto the open one: whichever it is. */
function take(file) {
    const fs = require('fs');
    if (/\.(book|ledger)$/i.test(file)) return opened(file);
    if (desk.at < 0) desk.sample('empty');
    const said = desk.drop(path.basename(file), fs.readFileSync(file));
    tabs.select('bank');
    return said;
}
const open = () => did(async () => { const [file] = [].concat((await showOpenFileDialogAsync('Books|book;ledger;txt')) || []); if (file && leave()) begin(() => opened(file)); });
/** Another book than the one that is open, seen from its overview. */
const begin = (fn) => { fn(); choose({ number: null, account: null }, 'overview'); };
const leave = () => desk.at < 0 || !desk.now.path || !desk.dirty || confirm('Leave the changes that are not saved?');
const saveAs = async () => { const to = await where('Books|book', path.basename(desk.now.path || `${desk.book.title || 'My books'}.book`)); if (to) { app.status.ok(desk.save(to)); recent.add(to); } };
const save = () => did(() => (desk.at < 0 ? undefined : desk.now.path ? app.status.ok(desk.save()) : saveAs()));
$('file').onclick = () => menu($('file'), [
    { title: 'New book', run: () => did(() => { if (leave()) begin(() => desk.sample('empty')); }) }, { title: 'Open…', key: 'Ctrl+O', run: open }, null,
    { title: 'Save', key: 'Ctrl+S', run: save, off: desk.at < 0 }, { title: 'Save as…', run: () => did(saveAs), off: desk.at < 0 }, null, { title: 'Your details…', run: () => act.make('owner'), off: desk.at < 0 }, null,
    ...EXAMPLES_SHOWN.map(([name, title]) => ({ title: `Example: ${title}`, run: () => did(() => { if (leave()) begin(() => desk.sample(name)); }) })),
]);
$('new').onclick = () => menu($('new'), [['Invoice', 'invoice'], ['Bill', 'bill'], ['Money spent', 'spent'], ['Money received', 'received'], ['Transfer', 'move'], null, ['Customer', 'customer'], ['Account', 'account'], ['Opening balance', 'opening']].map((e) => e && { title: e[0], run: () => act.make(e[1]) }));
$('read').onclick = () => act.read();
document.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('over'); });
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('over'); });
document.addEventListener('drop', (e) => {
    document.body.classList.remove('over');
    const files = e.dataTransfer ? [...e.dataTransfer.files].map((f) => f.path).filter(Boolean) : [];
    if (!files.length) return;
    e.preventDefault();
    did(() => { if (files.length > 1) throw new Error('Drop one file at a time: what one asks may be answered by another'); return take(files[0]); });
});
window.addEventListener('beforeunload', (e) => { typed(); if (desk.dirty && !confirm('The book has changes that are not saved. Leave them?')) e.preventDefault(); });

wordsBox('#words', { suggest: [['Invoice', 'invoice Mill Bakery 12 hours at 60', 'invoice '], ['Expense', 'bought paint for 45', 'bought '], ['Income', 'received 50 from Aunt Mary', 'received '], ['Budget', 'budget 200 a month for tools', 'budget '], ['Close a period', 'close to 31 December', 'close to '], ...ASKS], run: async (s) => { const out = await act.say(s); if (!out && !ui.unsure) throw new Error('not done'); } });
// A question or an answer goes with Escape, an answer also with a press elsewhere.
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.unsure) act.unsure(null); }, true);
document.addEventListener('mousedown', (e) => { if (ui.unsure?.go && !e.target.closest('#unsure')) act.unsure(null); });
$('undo').onclick = () => step(-1); $('redo').onclick = () => step(1);
document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === 's' || key === 'o') { e.preventDefault(); if (key === 's') save(); else open(); return; }
    // The text and the field have an undo of their own.
    if (editor.focused || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) return;
    const by = key === 'z' && !e.shiftKey ? -1 : key === 'y' || (key === 'z' && e.shiftKey) ? 1 : 0;
    if (by) { e.preventDefault(); step(by); }
});
/** The page for whoever drives it from outside (agent.js). */
globalThis.books = agentOf(desk);
/** For the tests, which drive the page as a person does. */
globalThis.__books = { desk, ui, editor, act, take, get tabs() { return tabs; } };

tabs = makeTabs('#tabs', { onChange: () => { if (!still) draw(); } });
still = 0;
const given = (bro.app.argv || []).find((a) => a && !a.startsWith('-') && /\.(book|ledger|txt)$/i.test(a));
if (given) attempt(() => opened(path.resolve(bro.app.cwd || '.', given)));
if (desk.at < 0) draw();
