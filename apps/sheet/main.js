// apps/sheet — a spreadsheet: bro.sheet works it out, lib/grid shows it.
import { boot } from '/lib/kit/app.js';
import { grid as makeGrid } from '/lib/grid/index.js';
import { Doc } from './book.js';
import { Charts } from './charts.js';
import { EXAMPLES } from './examples.js';
import { Panels } from './panels.js';
import { printBook } from './print.js';
import { callAt, cellName, colName, completions, inRange, quoteSheet, rangeName, readRange, refsIn, turnFixed, wantsPlace } from './refs.js';
import { choicesOf, validationAt } from './rules.js';

const app = boot({ title: 'Sheet' }), $ = (id) => document.getElementById(id);
const INKS = ['#1a6ee6', '#c2410c', '#15803d', '#9333ea', '#be185d', '#0e7490'], PX = 96 / 72;
const doc = new Doc();
let copied = null, point = null, merges = [];

const grid = makeGrid($('grid'), doc.source, {
    theme: 'light', header: 'letters', editable: true, overflow: true, resizeRows: true, rowHeight: 21, columnWidth: 68, history: doc.history, label: 'Sheet', rowLabel: (row) => String(row + 1),
    look: (row, column) => doc.source.look(row, doc.colOf(column.key)),
    editText: (row, column) => doc.editText(row, doc.colOf(column.key)),
    read: (row, column, text) => doc.read(row, doc.colOf(column.key), text),
    complete: (text, caret, column, row) => offered(text, caret, row, doc.colOf(column.key)),
    onPoint: pointed, onKey: shortcut, onPaste: pasted,
    onCut: () => { if (copied) copied.moved = true; },
    onFill: (from, to) => { grid.edit(doc.filled(from, to), 'Fill'); return true; },
});
const charts = new Charts(grid, doc, attempt);

/** Runs a change; what goes wrong is said, not thrown. */
function attempt(fn) { try { const r = fn(); return r === undefined ? null : r; } catch (e) { app.status.error(e); return undefined; } }
const chosen = () => grid.selection.range;
/** Goes to a sheet and chooses a range on it. */
function go(index, r) {
    if (index < 0 || !grid.leave()) return;
    doc.show(index);
    const u = doc.source, c = (v, n) => Math.min(v, n - 1);
    grid.select({ row: c(r.r0, u.rowCount), col: c(r.c0, u.columns.length) }, { row: c(r.r1, u.rowCount), col: c(r.c1, u.columns.length) }); grid.reveal(c(r.r0, u.rowCount), c(r.c0, u.columns.length));
}
const panels = new Panels($('panel'), { doc, grid, go, attempt, chosen });

// --- the sheet as the grid has it -------------------------------------------------------------------
function shape() {
    const { sheet, source } = doc, used = source.used(), frozen = doc.freezeAt();
    source.columns.forEach((c, i) => { if (i > used.col + 1) return; const o = sheet.column(i + 1) || {}; c.hidden = !!o.hidden; if (o.width) c.width = Math.round(o.width * 7 + 5); });
    merges = sheet.merges.map(readRange).filter(Boolean).map(({ r0, c0, r1, c1 }) => ({ r0, c0, r1, c1 }));
    grid.arrange([]); grid.frozenCols = frozen.cols; grid.options.frozenRows = frozen.rows; grid.options.lines = sheet.gridLines !== false;
    grid.Y.clear();
    for (let r = 0; r <= Math.min(used.row, 20000); r++) { const o = sheet.row(r + 1); if (o && o.hidden) grid.Y.set(r, 0); else if (o && o.height) grid.Y.set(r, Math.round(o.height * PX)); }
    grid.refresh(); grid.setMerges(merges);
    charts.update(); tabs(); said(); panels.renew('values');
}
doc.on('sheet', shape);
doc.on('values', () => {
    const u = doc.source.used();
    // Room goes on past the last cell that is used.
    if (u.row + 50 > doc.source.rowCount || u.col + 2 > doc.source.columns.length) { doc.renew(); return; }
    charts.update(); said(); panels.renew('values');
});
grid.on('colsize', ({ i, size }) => attempt(() => { const r = chosen(), wide = i >= r.c0 && i <= r.c1 && r.r0 === 0 && r.r1 === grid.Y.count - 1 ? `${colName(r.c0)}:${colName(r.c1)}` : colName(i); doc.change('Column width', (book, sheet) => sheet.column(wide, { width: Math.max(1, (size - 5) / 7) })); }));
grid.on('rowsize', ({ i, size }) => attempt(() => doc.change('Row height', (book, sheet) => sheet.row(i + 1, { height: size / PX }))));

function tabs() {
    const box = $('tabs'); box.textContent = '';
    doc.book.sheets.forEach((s, i) => {
        if (s.state !== 'visible') return;
        const b = document.createElement('button');
        b.textContent = s.name; b.className = i === doc.index ? 'on' : ''; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(i === doc.index)); b.title = 'Double-click to rename';
        b.onclick = () => { if (i !== doc.index && grid.leave()) { doc.show(i); grid.select(0, 0); grid.focus(); } };
        b.ondblclick = () => rename(b, s.name);
        box.append(b);
    });
    const add = document.createElement('button'), del = document.createElement('button');
    add.textContent = '+'; add.id = 'add-sheet'; add.setAttribute('aria-label', 'Add a sheet'); add.onclick = () => attempt(() => { doc.change('Add a sheet', (book) => { let n = book.sheets.length + 1; while (book.has(`Sheet${n}`)) n++; book.add(`Sheet${n}`); doc.index = book.sheets.length - 1; }); grid.select(0, 0); });
    del.textContent = 'Remove'; del.id = 'remove-sheet'; del.disabled = doc.book.sheets.filter((s) => s.state === 'visible').length < 2; del.onclick = () => attempt(() => { doc.change('Remove a sheet', (book) => { book.remove(doc.index); doc.index = Math.max(0, doc.index - 1); }); });
    box.append(add, del);
}
function rename(b, was) {
    const i = document.createElement('input'); i.type = 'text'; i.value = was; i.setAttribute('aria-label', 'Name of the sheet'); b.replaceWith(i); i.focus(); i.select();
    let over = false; const end = (keep) => { if (over) return; over = true; const name = i.value.trim(); if (!keep || !name || name === was || attempt(() => doc.change('Rename', (book, sheet) => { if (name.toLowerCase() !== was.toLowerCase() && book.has(name)) throw new Error(`There is a sheet "${name}" already`); sheet.name = name; })) === undefined) tabs(); };
    i.onblur = () => end(true); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); });
}

// --- the bar above the sheet, and what stands below it ---------------------------------------------
const bar = $('formula');
function said() {
    const { row, col } = grid.selection, r = chosen(), { report } = doc;
    if (document.activeElement !== $('place')) $('place').value = grid.selection.count > 1 ? rangeName(doc.cut(r)) : cellName(row, col);
    if (!grid.editor.on) { const t = doc.editText(row, col); if (bar.value !== t) bar.value = t; hint(); }
    $('name').textContent = doc.name + (doc.dirty ? ', not saved' : '');
    const s = grid.selection.count > 1 && grid.selection.count < 1e6 ? grid.summary() : null, f = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 4 });
    $('sum').textContent = s && s.numbers ? `sum ${f(s.sum)}   mean ${f(s.mean)}   ${s.numbers} numbers` : s && s.filled ? `${s.filled} filled` : '';
    if (report && report.circular.length) app.status.error(`${report.circular[0]} needs its own value`); else app.status.ok(report && report.errors ? `${report.errors} ${report.errors === 1 ? 'formula ends' : 'formulas end'} in an error` : 'Ready');
    const st = doc.sheet.cell(row + 1, col + 1).style || {}; for (const b of document.querySelectorAll('[data-style]')) b.classList.toggle('on', !!st[b.dataset.style]);
}
/** What a formula comes to while it is written, '' as long as it is none; one that takes long is not tried at each key. */
let heavy = 0;
function comesTo(text) {
    if (heavy > 1 ||text[0] !== '=' || text.length < 2) return '';
    const t0 = performance.now(), one = (v) => (v === null ? 'empty' : typeof v === 'number' ? String(Number(v.toPrecision(10))) : typeof v === 'object' ? v.error : typeof v === 'boolean' ? String(v).toUpperCase() : `"${v.slice(0, 60)}"`);
    try { const v = doc.sheet.evaluate(text, cellName(grid.editor.row, grid.editor.col)); return Array.isArray(v) ? `${v.length} by ${v[0].length} cells, first ${one(v[0][0])}` : one(v); } catch { return ''; } finally { if (performance.now() - t0 > 40) heavy++; }
}
function hint(text = '') {
    const box = $('hint'), { row, col } = grid.selection; box.textContent = '';
    if (grid.editor.on) {
        const f = callAt(text, bar === document.activeElement ? bar.selectionStart : grid.editor.area.selectionStart), so = comesTo(text);
        if (so) { const e = document.createElement('b'); e.className = 'so'; e.textContent = `= ${so}`; box.append(e); }
        if (!f) return;
        const parts = f.args.slice(1, -1).split(', ');
        box.append(f.name + '(');
        parts.forEach((p, i) => { const on = i === f.at || (f.at >= parts.length && i === parts.length - 1), e = document.createElement(on ? 'b' : 'span'); e.textContent = p; if (i) box.append(', '); box.append(e); });
        box.append(')');
        return;
    }
    const c = doc.source.cell(row, col), rule = validationAt(doc.sheet, row, col);
    if (c.error) { const e = document.createElement('span'); e.className = 'bad'; e.textContent = `${c.v}: Explain shows where it begins`; box.append(e); } else if (rule && (rule.prompt || rule.message)) box.textContent = rule.prompt || rule.message;
}
grid.on('select', () => { point = null; said(); panels.renew('cell'); });
grid.on('editstart', ({ row, col }) => { heavy = 0; grid.editor.friend = bar; $('place').value = cellName(row, col); });
grid.on('editinput', ({ text, caret }) => { if (point && !point.busy) point = null; if (bar.value !== text) { bar.value = text; if (document.activeElement === bar) bar.setSelectionRange(caret, caret); } hint(text); grid.view.invalidate(); });
grid.on('editend', () => { point = null; said(); });
grid.on('invalid', (e) => app.status.error(e.error));
grid.on('refused', (e) => { if (e.reason) app.status.error(e.reason); });

bar.addEventListener('focus', () => { if (!grid.editor.on) { const at = bar.selectionStart; if (grid.editor.begin({ text: doc.editText(grid.selection.row, grid.selection.col), focus: false })) bar.setSelectionRange(at, at); } });
bar.addEventListener('input', () => { if (grid.editor.on) grid.editor.setText(bar.value, bar.selectionStart); });
bar.addEventListener('keydown', (e) => {
    const { editor } = grid, { choices } = editor, k = e.key;
    if (choices.on && (k === 'ArrowDown' || k === 'ArrowUp')) { choices.move(k === 'ArrowDown' ? 1 : -1); e.preventDefault(); return; }
    if ((k === 'Tab' || k === 'Enter') && choices.chosen && choices.chosen.stay) { editor.take(choices.chosen); e.preventDefault(); return; }
    if (k === 'F4') { fix(bar.selectionStart); e.preventDefault(); return; }
    if (k === 'Enter' || k === 'Tab') { e.preventDefault(); if (editor.commit(k === 'Enter' ? 1 : 0, k === 'Tab' ? 1 : 0)) grid.focus(); } else if (k === 'Escape') { e.preventDefault(); editor.cancel(); grid.focus(); }
});
bar.addEventListener('blur', () => setTimeout(() => { const to = document.activeElement; if (grid.editor.on && to !== bar && to !== grid.editor.area && !grid.editor.commit()) grid.editor.cancel(); }, 0));
$('place').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') grid.focus();
    if (e.key !== 'Enter') return;
    const text = $('place').value.trim(), name = Object.keys(doc.book.names).find((n) => n.toLowerCase() === text.toLowerCase()), r = readRange(name ? String(doc.book.names[name]).replace(/^=/, '') : text);
    if (!r) { app.status.error(`"${text}" is no cell and no name`); return; }
    go(r.sheet ? doc.indexOf(r.sheet) : doc.index, r); grid.focus();
});

// --- writing formulas ------------------------------------------------------------------------------
function offered(text, caret, row, col) {
    if (text[0] === '=') return completions(text, caret, [...Object.keys(doc.book.names), ...doc.book.sheets.flatMap((s) => s.tables.map((t) => t.name))]);
    const all = choicesOf(doc.book, doc.sheet, validationAt(doc.sheet, row, col));
    if (!all) return [];
    const s = text.toLowerCase();
    return (s === '' || all.some((c) => c.toLowerCase() === s) ? all : all.filter((c) => c.toLowerCase().startsWith(s))).slice(0, 200);
}
/** A cell clicked, or gone to by an arrow, while a formula waits for one. */
function pointed(e) {
    const { editor } = grid;
    if (e.done) return true;
    const text = editor.text, caret = document.activeElement === bar ? bar.selectionStart : editor.area.selectionStart;
    if (!point) {
        if (!wantsPlace(text, caret)) return false;
        point = { at: caret, end: caret, from: { row: editor.row, col: editor.col }, to: { row: editor.row, col: editor.col } };
    }
    if (e.step) { const [dr, dc] = e.step, row = Math.max(0, point.to.row + dr), col = Math.max(0, Math.min(grid.X.count - 1, point.to.col + dc)); point.from = point.to = { row, col }; grid.reveal(row, col); } else { point.from = { row: e.from.row, col: e.from.col }; point.to = { row: e.to.row, col: e.to.col }; }
    const { from: a, to: b } = point, r = grid.whole({ r0: Math.min(a.row, b.row), r1: Math.max(a.row, b.row), c0: Math.min(a.col, b.col), c1: Math.max(a.col, b.col) }), m = grid.mergeAt(r.r0, r.c0), name = m && m.r1 === r.r1 && m.c1 === r.c1 ? cellName(r.r0, r.c0) : rangeName(r);
    const now = text.slice(0, point.at) + name + text.slice(point.end);
    point.end = point.at + name.length; point.busy = true; editor.setText(now, point.end); point.busy = false;
    if (document.activeElement === bar) bar.setSelectionRange(point.end, point.end);
    return true;
}
function fix(caret) { const t = turnFixed(grid.editor.text, caret); if (t) { grid.editor.setText(t.text, t.caret); if (document.activeElement === bar) bar.setSelectionRange(t.caret, t.caret); } }

// The cells a formula speaks of are framed while it is written; with Explain open arrows go from and to the chosen one.
grid.on('paint', ({ ctx, view }) => {
    const body = (fn) => view.clipped(view.gutter, view.head, view.right - view.gutter, view.bottom - view.head, fn), here = doc.sheet.name.toLowerCase();
    if (grid.editor.on) {
        const refs = refsIn(grid.editor.text), inks = new Map();
        body(() => refs.forEach((r) => {
            if (!inks.has(r.text)) inks.set(r.text, INKS[inks.size % INKS.length]);
            if (r.sheet !== null && r.sheet.toLowerCase() !== here) return;
            const b = view.outline({ r0: r.r0, c0: r.c0, r1: Math.min(r.r1, grid.Y.count - 1), c1: Math.min(r.c1, grid.X.count - 1) });
            ctx.strokeStyle = ctx.fillStyle = inks.get(r.text); ctx.lineWidth = 2; ctx.strokeRect(b.x, b.y, b.w - 1, b.h - 1); ctx.globalAlpha = 0.08; ctx.fillRect(b.x, b.y, b.w, b.h); ctx.globalAlpha = 1;
        }));
        return;
    }
    if (panels.kind !== 'explain') return;
    const { row, col } = grid.selection, t = doc.trace(row, col), mid = (r) => { const b = view.outline(r); return [b.x + Math.min(b.w, 60) / 2, b.y + b.h / 2]; }, own = { r0: row, c0: col, r1: row, c1: col };
    const arrow = ([x0, y0], [x1, y1], ink) => {
        const a = Math.atan2(y1 - y0, x1 - x0); if (Math.hypot(x1 - x0, y1 - y0) < 4) return;
        ctx.strokeStyle = ctx.fillStyle = ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.beginPath(); ctx.arc(x0, y0, 3, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - 9 * Math.cos(a - 0.4), y1 - 9 * Math.sin(a - 0.4)); ctx.lineTo(x1 - 9 * Math.cos(a + 0.4), y1 - 9 * Math.sin(a + 0.4)); ctx.fill();
    };
    body(() => {
        for (const r of t.from) { const b = view.outline(r), wrong = r.r0 === r.r1 && r.c0 === r.c1 && doc.source.cell(r.r0, r.c0).error; ctx.strokeStyle = wrong ? '#c62828' : INKS[0]; ctx.lineWidth = 1; ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 2, b.h - 2); arrow(mid(r), mid(own), wrong ? '#c62828' : INKS[0]); }
        for (const q of t.to.slice(0, 60)) arrow(mid(own), mid({ r0: q.row, c0: q.col, r1: q.row, c1: q.col }), INKS[1]);
    });
});

// --- copying ---------------------------------------------------------------------------------------
const plain = (s) => s.replace(/\r\n?/g, '\n').replace(/\n$/, '');
grid.on('copy', ({ text, range, cut }) => { copied = { text: plain(text), block: doc.lift(range), moved: cut }; });
function pasted({ text, range }) {
    // What this sheet copied is put in with its formulas and styles; what came from elsewhere as text.
    if (!copied || copied.text !== plain(text)) return false;
    const r = attempt(() => doc.drop(copied.block, range, { moved: copied.moved }));
    if (r) { if (copied.moved) copied = null; grid.select({ row: r.r0, col: r.c0 }, { row: r.r1, col: Math.min(r.c1, grid.X.count - 1) }); }
    return true;
}

// --- styles and shape ------------------------------------------------------------------------------
/** The chosen ranges by their names: whole columns and rows as such. */
const names = () => grid.selection.ranges.map((r) => (r.r0 === 0 && r.r1 === grid.Y.count - 1 ? `${colName(r.c0)}:${colName(r.c1)}` : r.c0 === 0 && r.c1 === grid.X.count - 1 ? `${r.r0 + 1}:${r.r1 + 1}` : rangeName(r)));
function style(patch) { if (!grid.leave()) return; const at = names(); attempt(() => doc.change('Style', (book, sheet) => { for (const n of at) sheet.style(n, patch); })); grid.focus(); }
const flip = (k) => style({ [k]: !(doc.sheet.cell(grid.selection.row + 1, grid.selection.col + 1).style || {})[k] });
for (const b of document.querySelectorAll('[data-style]')) b.onclick = () => flip(b.dataset.style);
for (const b of document.querySelectorAll('[data-align]')) b.onclick = () => style({ align: b.dataset.align });
$('color').onchange = () => style({ color: $('color').value }); $('fill').onchange = () => style({ fill: $('fill').value }); $('no-fill').onclick = () => style({ fill: null });
$('format').onchange = () => { const v = $('format').value; $('format').value = ''; if (v) style({ format: v }); };
$('border').onchange = () => { const v = $('border').value; $('border').value = ''; if (v) style({ border: v === 'all' ? 'thin' : v === 'none' ? null : { [v]: 'thin' } }); };
$('merge').onclick = () => { const r = doc.cut(chosen()), has = merges.some((m) => inRange(r, m.r0, m.c0)); if (!has && r.r0 === r.r1 && r.c0 === r.c1) return; attempt(() => doc.change(has ? 'Unmerge' : 'Merge', (book, sheet) => (has ? sheet.unmerge(rangeName(r)) : sheet.merge(rangeName(chosen()))))); };
$('freeze').onclick = () => { const { row, col } = grid.selection, on = !doc.sheet.frozen && (row || col); attempt(() => doc.change(on ? 'Freeze' : 'Unfreeze', (book, sheet) => sheet.freeze(on ? cellName(row, col) : null))); };
/** Puts rows, columns or cells in or takes them out; without `what` those that are chosen as a whole, else cells. */
function lines(what, out) {
    const r = chosen(), down = r.r0 === 0 && r.r1 === grid.Y.count - 1, across = r.c0 === 0 && r.c1 === grid.X.count - 1, kind = what || (down ? 'columns' : across ? 'rows' : 'cells');
    if (!grid.leave()) return;
    if (kind === 'columns' ? across : down) { app.status.error(kind === 'columns' ? 'Choose the columns: whole rows are chosen now' : 'Choose the rows: whole columns are chosen now'); return; }
    // What was cut lies elsewhere now.
    copied = null; attempt(() => doc.lines(kind, r, out)); grid.focus();
}
$('lines').onchange = () => { const [what, out] = $('lines').value.split(' '); $('lines').value = ''; if (what) lines(what, !!out); };
const order = (desc) => { const { row, col } = grid.selection, r = chosen(); if (grid.leave()) attempt(() => doc.sort(r.r0 === r.r1 ? doc.region(row, col) : doc.cut(r), col, desc)); };
$('up').onclick = () => order(false); $('down').onclick = () => order(true);
$('undo').onclick = () => grid.undo(); $('redo').onclick = () => grid.redo();
// A step is recorded after the sheet has shown it, so the buttons go by the record.
doc.history.on('change', () => { $('undo').disabled = !doc.history.canUndo(); $('redo').disabled = !doc.history.canRedo(); });
for (const b of document.querySelectorAll('[data-panel]')) b.onclick = () => { if (grid.leave()) panels.open(b.dataset.panel); };

/** Keys that are the app's own, before the grid has them. */
function shortcut(e) {
    const { editor } = grid, k = e.key.toLowerCase();
    if (editor.on) { if (e.key === 'F4') { fix(editor.area.selectionStart); return true; } return false; }
    if (e.altKey && e.key === 'ArrowDown') { grid.beginEdit(); return true; }
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return false;
    const does = { b: () => flip('bold'), i: () => flip('italic'), u: () => flip('underline'), f: () => { panels.close(); panels.open('find'); }, h: () => { panels.close(); panels.open('find'); }, s: () => save(e.shiftKey), o: () => open(), '+': () => lines('', false), '=': () => lines('', false), '-': () => lines('', true) }[k];
    if (does) does();
    return !!does;
}

// --- files -----------------------------------------------------------------------------------------
const KINDS = 'Workbooks|xlsx;ods;csv;tsv;xlsm;xls', base = (p) => p.split(/[\\/]/).pop();
function take(book, more) { grid.editor.cancel(); copied = null; doc.take(book, more); grid.select(0, 0); grid.view.scrollTo(0, 0); said(); }
async function open() {
    const [path] = [].concat((await showOpenFileDialogAsync(KINDS)) || []);
    if (path && mayLeave()) attempt(() => { take(bro.sheet.open(path), { path, name: base(path) }); });
}
const mayLeave = () => !doc.dirty || confirm(`"${doc.name}" has changes that are not saved. Leave them?`);
function write(path) { doc.book.active = doc.sheet; doc.book.save(path); doc.path = path; doc.name = base(path); doc.dirty = false; said(); app.status.ok(/\.(csv|tsv)$/i.test(path) && doc.book.sheets.length > 1 ? `Saved ${path}: this sheet alone, as its values` : `Saved ${path}`); }
async function save(ask) {
    if (!grid.leave()) return;
    // An old .xls is read, not written.
    let path = !ask && doc.path && !/\.xls$/i.test(doc.path) ? doc.path : null;
    if (!path) [path] = [].concat((await showSaveFileDialogAsync('Workbooks|xlsx;ods;csv;tsv',`${doc.name.replace(/\.\w+$/, '')}.xlsx`)) || []);
    if (path) attempt(() => write(path));
}
$('open').onclick = open; $('save').onclick = () => save(false); $('save-as').onclick = () => save(true);
$('print').onclick = async () => { if (!grid.leave()) return; const [path] = [].concat((await showSaveFileDialogAsync('PDF|pdf', `${doc.name.replace(/\.\w+$/, '')}.pdf`)) || []); if (path) attempt(() => { printBook(doc.book, { path, title: doc.name }); app.status.ok(`Saved ${path}`); }); };
for (const ex of EXAMPLES) { const o = document.createElement('option'); o.value = ex.id; o.textContent = ex.title; $('examples').append(o); }
const example = (id) => { const ex = EXAMPLES.find((x) => x.id === id); attempt(() => { take(ex.make(), { name: ex.title }); }); };
$('examples').onchange = () => { const id = $('examples').value; $('examples').value = ''; if (id && grid.leave() && mayLeave()) example(id); };

example('budget'); grid.focus();
/** For the tests, which drive the page as a person does. */
globalThis.__sheet = { doc, grid, panels, charts, example, go, take, write, quoteSheet };
