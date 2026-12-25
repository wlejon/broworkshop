// apps/sheet/panels.js — the panel at the right: find and replace, how a value
// came to be, what looks like a mistake, and the forms for conditional formats,
// charts and pivots.

import { rowKeys } from '/lib/kit/dom.js';
import { cellName, colName, quoteSheet, rangeName, readRange } from './refs.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const button = (text, fn) => { const b = el('button', '', text); b.type = 'button'; b.onclick = fn; return b; };
const row = (label, ...parts) => { const r = el('div', 'row'); if (label) r.append(el('label', '', label)); r.append(...parts); return r; };
const input = (label, value = '') => { const i = el('input'); i.type = 'text'; i.value = value; i.setAttribute('aria-label', label); return i; };
const select = (label, options, value) => { const s = el('select'); s.setAttribute('aria-label', label); for (const o of options) { const [v, t] = Array.isArray(o) ? o : [o, o]; const q = el('option', '', t); q.value = v; s.append(q); } if (value !== undefined) s.value = value; return s; };
const tick = (label) => { const l = el('label', 'tick'), i = el('input'); i.type = 'checkbox'; l.append(i, label); l.box = i; return l; };

const said = (v) => (v === null || v === undefined ? 'empty' : v instanceof Date ? v.toISOString().slice(0, 10) : Array.isArray(v) ? `${v.length} rows` : typeof v === 'object' ? v.error || '' : typeof v === 'number' ? String(Number(v.toPrecision(10))) : typeof v === 'string' ? `"${v.slice(0, 60)}"` : String(v).toUpperCase());

export class Panels {
    /** `app` has `doc`, `grid`, `go(index, range)`, `attempt(fn)` and `chosen()`. */
    constructor(host, app) { this.host = host; this.app = app; this.kind = null; rowKeys(host, '.go'); }

    open(kind) {
        if (this.kind === kind) { this.close(); return; }
        this.kind = kind; this.host.hidden = false; this.host.textContent = '';
        for (const b of document.querySelectorAll('[data-panel]')) b.classList.toggle('on', b.dataset.panel === kind);
        this[kind]();
        this.app.grid.view.invalidate();
    }
    close() { this.kind = null; this.host.hidden = true; for (const b of document.querySelectorAll('[data-panel]')) b.classList.remove('on'); this.app.grid.view.invalidate(); this.app.grid.focus(); }
    /** What a panel says of the chosen cell or of values is said anew. */
    renew(what) { if (this.kind === 'explain' || (this.kind === 'check' && what === 'values')) { this.host.textContent = ''; this[this.kind](); } }

    // --- find ---
    find() {
        const { doc } = this.app, what = input('Find'), by = input('Replace with'), formulas = tick('in formulas'), whole = tick('whole cells'), exact = tick('case counts'), out = el('div'), count = el('small');
        const { app } = this; let found = [], at = -1;
        const options = () => ({ formulas: formulas.box.checked, whole: whole.box.checked, exact: exact.box.checked });
        const mark = () => [...out.children].forEach((d, i) => d.classList.toggle('on', i === at));
        const to = (i) => { if (!found.length) return; at = (i + found.length) % found.length; const f = found[at]; app.go(f.index, { r0: f.row, c0: f.col, r1: f.row, c1: f.col }); mark(); };
        const look = () => {
            found = doc.find(what.value, options()); at = -1; out.textContent = '';
            count.textContent = !what.value ? '' : found.length ? `${found.length} ${found.length === 1 ? 'cell' : 'cells'}` : 'Nothing found';
            found.slice(0, 100).forEach((f, i) => { const d = el('div', 'go'), b = el('b', '', `${doc.book.sheets[f.index].name} ${cellName(f.row, f.col)} `); d.append(b, f.shown.slice(0, 80)); d.onclick = () => to(i); out.append(d); });
        };
        const swap = (list) => { const n = app.attempt(() => doc.replace(list, what.value, by.value, options())); if (n !== undefined) { look(); count.textContent = `${n} ${n === 1 ? 'cell' : 'cells'} changed`; } };
        what.oninput = look; for (const t of [formulas, whole, exact]) t.box.onchange = look;
        what.addEventListener('keydown', (e) => { if (e.key === 'Enter') to(at + (e.shiftKey ? -1 : 1)); });
        this.host.append(el('h2', '', 'Find and replace'), row('Find', what), row('Replace', by), formulas, whole, exact,
            row('', button('Previous', () => to(at - 1)), button('Next', () => to(at + 1)), button('Replace', () => { if (at < 0) to(0); else { const f = found[at], k = at; swap([f]); to(Math.min(k, found.length - 1)); } }), button('All', () => swap(found))), count, out);
        what.focus();
    }

    // --- how a value came to be ---
    explain() {
        const { doc, grid } = this.app, { row: r, col: c } = grid.selection, ref = cellName(r, c), cell = doc.sheet.cell(r + 1, c + 1), t = doc.trace(r, c);
        this.host.append(el('h2', '', `${ref} is ${cell.text || 'empty'}`));
        if (cell.formula) this.host.append(this.step(doc.sheet.explain(ref), 0)); else this.host.append(el('small', '', cell.value === null ? 'Nothing is in this cell.' : 'It was typed in; no formula made it.'));
        if (t.to.length) {
            this.host.append(el('h2', '', `Used by ${t.to.length} ${t.to.length === 1 ? 'formula' : 'formulas'} on this sheet`));
            for (const q of t.to.slice(0, 30)) { const d = el('div', 'go'), name = cellName(q.row, q.col); d.append(el('b', '', name + ' '), doc.sheet.cell(q.row + 1, q.col + 1).formula); d.onclick = () => this.app.go(doc.index, { r0: q.row, c0: q.col, r1: q.row, c1: q.col }); this.host.append(d); }
        }
    }
    step(s, depth) {
        const box = el('div', depth ? 'step' : ''), line = el('div', s.at ? 'go' : ''), code = el('code', '', s.text || s.formula || s.at || '');
        if (s.at && s.text !== s.at) line.append(el('b', '', s.at + ' '));
        line.append(code, ` = ${said(s.value)}`);
        if (s.note) line.append(el('small', '', s.note));
        if (s.at) line.onclick = () => { const q = readRange(s.at), { doc } = this.app; if (q) this.app.go(q.sheet ? doc.indexOf(q.sheet) : doc.index, q); };
        box.append(line);
        // The first steps are laid open, the rest at a click.
        if (s.steps && s.steps.length) { const add = () => { for (const q of s.steps.slice(0, 40)) box.append(this.step(q, depth + 1)); }; if (depth < 3) add(); else { const more = button('Further', () => { more.remove(); add(); }); box.append(more); } }
        return box;
    }

    // --- mistakes ---
    check() {
        const { doc } = this.app, list = doc.book.check();
        this.host.append(el('h2', '', list.length ? `${list.length} ${list.length === 1 ? 'thing' : 'things'} to look at` : 'Nothing looks like a mistake'));
        for (const f of list) { const d = el('div', 'go'); d.append(el('b', '', `${f.sheet} ${f.range}`), el('small', '', f.message)); d.onclick = () => { const q = readRange(f.range); if (q) this.app.go(doc.indexOf(f.sheet), q); }; this.host.append(d); }
        const { report } = doc;
        if (report.circular.length) this.host.append(el('div', 'bad', `These need their own value: ${report.circular.slice(0, 8).join(', ')}`));
        if (report.unsupported.length) this.host.append(el('div', 'bad', `Not worked out here: ${report.unsupported.join(', ')}`));
    }

    // --- forms ---
    form(title, range, make) {
        const said_ = el('div', 'bad');
        this.host.append(el('h2', '', title));
        return { said: said_, add: (...parts) => this.host.append(...parts), end: (label) => this.host.append(button(label, () => { said_.textContent = ''; try { make(); this.app.grid.focus(); } catch (e) { said_.textContent = String(e.message || e); } }), said_) };
    }
    range(value) { const r = readRange(value.trim()); if (!r) throw new Error(`"${value}" is no range; write A1:C9`); return r; }

    rules() {
        const { doc } = this.app, over = input('Cells', rangeName(doc.cut(this.app.chosen())));
        const kind = select('Kind', [['>', 'more than'], ['<', 'less than'], ['=', 'is'], ['between', 'between'], ['contains', 'has the text'], ['duplicate', 'more than once'], ['top', 'the highest'], ['bottom', 'the lowest'], ['above', 'above the mean'], ['below', 'below the mean'], ['blank', 'empty'], ['formula', 'a formula holds'], ['scale', 'colour scale'], ['bars', 'bars'], ['icons', 'icons']]);
        const a = input('Value'), b = input('And'), fill = el('input'), icons = select('Icons', ['3Arrows', '3TrafficLights1', '4Arrows', '5Arrows']);
        fill.type = 'color'; fill.value = '#ffe08a'; fill.setAttribute('aria-label', 'Colour');
        const f = this.form('Highlight cells', over, () => {
            const v = (s) => { if (s.trim() === '') throw new Error('Say what it is compared with'); return s[0] === '=' ? s : Number.isNaN(Number(s)) ? s : Number(s); }, k = kind.value, style = { fill: fill.value }, ref = rangeName(this.range(over.value));
            const rule = k === 'scale' ? { scale: ['#f4b6ae', '#fff3c4', '#b7dfb9'] } : k === 'bars' ? { bars: fill.value } : k === 'icons' ? { icons: icons.value } : k === 'top' || k === 'bottom' ? { [k]: Number(v(a.value)), style } : k === 'above' || k === 'below' ? { average: k, style } : k === 'formula' ? { formula: a.value[0] === '=' ? a.value : '=' + a.value, style } : k === 'duplicate' || k === 'blank' ? { when: k, style } : k === 'between' ? { when: k, value: [v(a.value), v(b.value)], style } : { when: k, value: v(a.value), style };
            doc.change('Highlight', (book, sheet) => sheet.highlight(ref, rule)); this.open('rules'); this.open('rules');
        }), rowA = row('Value', a), rowB = row('And', b), rowF = row('Colour', fill), rowI = row('Icons', icons);
        const fit = () => { const k = kind.value; rowA.style.display = ['duplicate', 'above', 'below', 'blank', 'scale', 'bars', 'icons'].includes(k) ? 'none' : ''; rowB.style.display = k === 'between' ? '' : 'none'; rowF.style.display = k === 'scale' || k === 'icons' ? 'none' : ''; rowI.style.display = k === 'icons' ? '' : 'none'; };
        kind.onchange = fit; f.add(row('Cells', over), row('Where', kind), rowA, rowB, rowF, rowI); f.end('Highlight'); fit();
        const all = doc.sheet.highlights;
        if (all.length) this.host.append(el('h2', '', 'On this sheet'));
        for (const r of all) { const d = el('div', 'go'); d.append(el('b', '', r.ref + ' '), this.ruleText(r)); d.onclick = () => { const q = readRange(String(r.ref).split(/[\s,]/)[0]); if (q) this.app.go(doc.index, q); }; this.host.append(d); }
        if (all.length) this.host.append(button('Take them off the chosen cells', () => this.app.attempt(() => { doc.change('Clear highlights', (book, sheet) => sheet.clearHighlights(rangeName(this.app.chosen()))); this.open('rules'); this.open('rules'); })));
    }
    ruleText(r) { return r.scale ? 'colour scale' : r.bars ? 'bars' : r.icons ? r.icons : r.formula ? r.formula : r.top ? `the highest ${r.top}${r.percent ? '%' : ''}` : r.bottom ? `the lowest ${r.bottom}${r.percent ? '%' : ''}` : r.average ? `${r.average} the mean` : r.date ? r.date : `${r.when} ${Array.isArray(r.value) ? r.value.join(' and ') : r.value ?? ''}`; }

    /** The chosen block, or the one round the chosen cell. */
    block() { const { doc, grid } = this.app, r = this.app.chosen(); return r.r0 === r.r1 && r.c0 === r.c1 ? doc.region(grid.selection.row, grid.selection.col) : doc.cut(r); }

    chart() {
        const { doc } = this.app, r = this.block(), data = input('Data', rangeName(r)), type = select('Kind', ['column', 'bar', 'line', 'area', 'scatter', 'pie', 'doughnut']), title = input('Title'), stacked = tick('stacked'), at = input('At', cellName(r.r0, r.c1 + 2));
        const f = this.form('Chart', data, () => { this.range(data.value); this.range(at.value); doc.change('Chart', (book, sheet) => sheet.chart({ type: type.value, data: data.value.trim(), title: title.value, at: at.value.trim(), width: 460, height: 290, ...(stacked.box.checked ? { stacked: true } : {}) })); });
        f.add(row('Data', data), el('small', '', 'Names of the series in its first row, categories (or x) in its first column.'), row('Kind', type), row('Title', title), stacked, row('At', at)); f.end('Put it on the sheet');
        this.host.append(el('small', '', 'On the sheet it is dragged where it is wanted, made larger at its corner, and taken away with Delete.'));
    }

    pivot() {
        const { app } = this, { doc } = app, r = this.block(), from = doc.index, names = [];
        for (let c = r.c0; c <= r.c1; c++) { const v = doc.source.cell(r.r0, c).v; if (v !== null && v !== '') names.push(String(v)); else { this.host.append(el('h2', '', 'Pivot'), el('small', '', `Choose a table whose first row names every column; ${colName(c)} has no name.`)); return; } }
        const numbers = names.filter((_, i) => typeof doc.source.cell(r.r0 + 1, r.c0 + i).v === 'number');
        const rows = select('Rows', names), cols = select('Columns', [['', 'none'], ...names]), value = select('Values', names, numbers[0] || names[0]), as = select('As', ['sum', 'count', 'average', 'max', 'min']), show = select('Shown', [['', 'as they are'], ['percentOfTotal', '% of all'], ['percentOfRow', '% of the row'], ['percentOfColumn', '% of the column']]);
        const f = this.form(`Pivot of ${rangeName(r)}`, null, () => {
            const source = `${quoteSheet(doc.book.sheets[from].name)}!${rangeName(r)}`;
            doc.change('Pivot', (book) => { let name = 'Pivot', n = 2; while (book.has(name)) name = `Pivot ${n++}`; const s = book.add(name); s.pivot('A3', { source, rows: rows.value, ...(cols.value ? { columns: cols.value } : {}), values: { field: value.value, as: as.value, ...(show.value ? { show: show.value } : {}) } }); doc.index = book.sheets.length - 1; });
        });
        f.add(row('Rows', rows), row('Columns', cols), row('Values', value), row('As', as), row('Shown', show)); f.end('Make it on a sheet of its own');
    }
}
