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

/** A block by its values where they are few, else by its size. */
const blockSaid = (rows) => { const all = rows.flat(); return all.length <= 8 && all.every((v) => typeof v === 'number') ? all.map((v) => Number(v.toPrecision(10))).join(', ') : `${all.length} cells`; };
const said = (v) => (v === null || v === undefined ? 'empty' : v instanceof Date ? v.toISOString().slice(0, 10) : Array.isArray(v) ? blockSaid(v) : typeof v === 'object' ? v.error || '' : typeof v === 'number' ? String(Number(v.toPrecision(10))) : typeof v === 'string' ? `"${v.slice(0, 60)}"` : String(v).toUpperCase());

export class Panels {
    /** `app` has `doc`, `grid`, `go(index, range)`, `attempt(fn)` and `chosen()`. */
    constructor(host, app) { this.host = host; this.app = app; this.kind = null; rowKeys(host, '.go'); }

    open(kind) {
        if (this.kind === kind) { this.close(); return; }
        this.kind = kind; this.host.hidden = false; this.host.textContent = '';
                this.draw();
        this.app.grid.view.invalidate();
    }
    close() { this.kind = null; this.host.hidden = true; this.app.grid.view.invalidate(); this.app.grid.focus(); }
    /** What a panel says of the chosen cell or of values is said anew. */
    renew(what) { if (this.kind === 'explain' || (this.kind === 'check' && what === 'values')) this.draw(); }
    draw() { this.host.textContent = ''; this[this.kind](); const x = button('×', () => this.close()); x.className = 'shut'; x.setAttribute('aria-label', 'Close'); this.host.append(x); }

    // --- find ---
    find() {
        const { doc } = this.app, what = input('Find'), by = input('Replace with'), formulas = tick('In formulas'), whole = tick('Whole cells'), exact = tick('Match case'), out = el('div'), count = el('small');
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
        if (cell.formula) this.host.append(this.step(doc.sheet.explain(ref), 0)); else if (cell.value !== null) this.host.append(el('small', '', 'Typed in'));
        if (t.to.length) {
            this.host.append(el('h2', '', `Used by ${t.to.length} ${t.to.length === 1 ? 'formula' : 'formulas'}`));
            for (const q of t.to.slice(0, 30)) { const d = el('div', 'go'), name = cellName(q.row, q.col); d.append(el('b', '', name + ' '), doc.sheet.cell(q.row + 1, q.col + 1).formula); d.onclick = () => this.app.go(doc.index, { r0: q.row, c0: q.col, r1: q.row, c1: q.col }); this.host.append(d); }
        }
    }
    step(s, depth) {
        const box = el('div', depth ? 'step' : ''), line = el('div', s.at ? 'go' : ''), code = el('code', '', s.text || s.formula || s.at || '');
        // The place is said where the text does not say it already, and its sheet where that is another one.
        const own = quoteSheet(this.app.doc.sheet.name) + '!', at = s.at && (s.at.startsWith(own) ? s.at.slice(own.length) : s.at);
        if (at && s.text !== at) line.append(el('b', '', at + ' '));
        line.append(code, ` = ${said(s.value)}`);
        if (s.note) line.append(el('small', '', s.note));
        if (s.at) line.onclick = () => { const q = readRange(s.at), { doc } = this.app; if (q) this.app.go(q.sheet ? doc.indexOf(q.sheet) : doc.index, q); };
        box.append(line);
        // The first steps are laid open, the rest at a click.
        if (s.steps && s.steps.length) { const add = () => { for (const q of s.steps.slice(0, 40)) box.append(this.step(q, depth + 1)); }; if (depth < 3) add(); else { const more = button('More', () => { more.remove(); add(); }); box.append(more); } }
        return box;
    }

    // --- mistakes ---
    check() {
        const { doc } = this.app, list = doc.book.check();
        this.host.append(el('h2', '', list.length ? `${list.length} ${list.length === 1 ? 'thing' : 'things'} to look at` : 'No mistakes found'));
        for (const f of list) { const d = el('div', 'go'); d.append(el('b', '', `${f.sheet} ${f.range}`), el('small', '', f.message)); d.onclick = () => { const q = readRange(f.range); if (q) this.app.go(doc.indexOf(f.sheet), q); }; this.host.append(d); }
        const { report } = doc;
        if (report.circular.length) this.host.append(el('div', 'bad', `These need their own value: ${report.circular.slice(0, 8).join(', ')}`));
        if (report.unsupported.length) this.host.append(el('div', 'bad', `Not worked out here: ${report.unsupported.join(', ')}`));
    }

    // --- forms ---
    form(title, range, make) {
        const said_ = el('div', 'bad');
        this.host.append(el('h2', '', title));
        return { said: said_, add: (...parts) => this.host.append(...parts), end: (label, once) => { const b = button(label, () => { said_.textContent = ''; try { make(); if (once) this.close(); else this.app.grid.focus(); } catch (e) { said_.textContent = String(e.message || e); } }); b.className = 'main'; this.host.append(b, said_); } };
    }
    range(value) { const r = readRange(value.trim()); if (!r) throw new Error(`"${value}" is not a range like A1:C9`); return r; }

    rules() {
        const { doc } = this.app, over = input('Cells', rangeName(doc.cut(this.app.chosen())));
        const kind = select('Kind', [['>', 'more than'], ['<', 'less than'], ['=', 'is'], ['between', 'between'], ['contains', 'contains'], ['duplicate', 'duplicates'], ['top', 'highest'], ['bottom', 'lowest'], ['above', 'above average'], ['below', 'below average'], ['blank', 'empty'], ['formula', 'formula is true'], ['scale', 'colour scale'], ['bars', 'bars'], ['icons', 'icons']]);
        const a = input('Value'), b = input('And'), fill = el('input'), icons = select('Icons', ['3Arrows', '3TrafficLights1', '4Arrows', '5Arrows']);
        fill.type = 'color'; fill.value = '#ffe08a'; fill.setAttribute('aria-label', 'Colour');
        const f = this.form('Highlight cells', over, () => {
            const v = (s) => { if (s.trim() === '') throw new Error('Fill in the value'); return s[0] === '=' ? s : Number.isNaN(Number(s)) ? s : Number(s); }, k = kind.value, style = { fill: fill.value }, ref = rangeName(this.range(over.value));
            const rule = k === 'scale' ? { scale: ['#f4b6ae', '#fff3c4', '#b7dfb9'] } : k === 'bars' ? { bars: fill.value } : k === 'icons' ? { icons: icons.value } : k === 'top' || k === 'bottom' ? { [k]: Number(v(a.value)), style } : k === 'above' || k === 'below' ? { average: k, style } : k === 'formula' ? { formula: a.value[0] === '=' ? a.value : '=' + a.value, style } : k === 'duplicate' || k === 'blank' ? { when: k, style } : k === 'between' ? { when: k, value: [v(a.value), v(b.value)], style } : { when: k, value: v(a.value), style };
            doc.change('Highlight', (book, sheet) => sheet.highlight(ref, rule)); this.open('rules'); this.open('rules');
        }), rowA = row('Value', a), rowB = row('And', b), rowF = row('Colour', fill), rowI = row('Icons', icons);
        const fit = () => { const k = kind.value; rowA.style.display = ['duplicate', 'above', 'below', 'blank', 'scale', 'bars', 'icons'].includes(k) ? 'none' : ''; rowB.style.display = k === 'between' ? '' : 'none'; rowF.style.display = k === 'scale' || k === 'icons' ? 'none' : ''; rowI.style.display = k === 'icons' ? '' : 'none'; };
        kind.onchange = fit; f.add(row('Cells', over), row('When', kind), rowA, rowB, rowF, rowI); f.end('Highlight'); fit();
        const all = doc.sheet.highlights;
        if (all.length) this.host.append(el('h2', '', 'On this sheet'));
        for (const r of all) { const d = el('div', 'go'); d.append(el('b', '', r.ref + ' '), this.ruleText(r)); d.onclick = () => { const q = readRange(String(r.ref).split(/[\s,]/)[0]); if (q) this.app.go(doc.index, q); }; this.host.append(d); }
        if (all.length) this.host.append(button('Clear from selection', () => this.app.attempt(() => { doc.change('Clear highlights', (book, sheet) => sheet.clearHighlights(rangeName(this.app.chosen()))); this.open('rules'); this.open('rules'); })));
    }
    ruleText(r) { return r.scale ? 'colour scale' : r.bars ? 'bars' : r.icons ? r.icons : r.formula ? r.formula : r.top ? `the highest ${r.top}${r.percent ? '%' : ''}` : r.bottom ? `the lowest ${r.bottom}${r.percent ? '%' : ''}` : r.average ? `${r.average} the mean` : r.date ? r.date : `${r.when} ${Array.isArray(r.value) ? r.value.join(' and ') : r.value ?? ''}`; }

    /** The chosen block, or the one round the chosen cell. */
    block() { const { doc, grid } = this.app, r = this.app.chosen(); return r.r0 === r.r1 && r.c0 === r.c1 ? doc.table(grid.selection.row, grid.selection.col) : doc.cut(r); }

    /** The cell at or under `row` where so large a chart lies on no other. */
    free(row, col, width, height) {
        const { doc, grid: { X, Y } } = this.app, x = X.offset(col), taken = doc.sheet.charts.map((c) => { const q = readRange(String(c.at || 'A1').split(':')[0]); return { x: X.offset(q.c0) + (c.dx || 0), y: Y.offset(q.r0) + (c.dy || 0), w: c.width, h: c.height }; });
        for (let hit; (hit = taken.find((t) => t.x < x + width && x < t.x + t.w && t.y < Y.offset(row) + height && Y.offset(row) < t.y + t.h));) row = Y.at(hit.y + hit.h) + 1;
        return cellName(row, col);
    }

    chart() {
        const { doc } = this.app, r = this.block(), data = input('Data', rangeName(r)), type = select('Kind', [['column', 'Columns'], ['bar', 'Bars'], ['line', 'Line'], ['area', 'Area'], ['scatter', 'Points'], ['pie', 'Pie'], ['doughnut', 'Ring']]), title = input('Title'), stacked = tick('Stacked'), at = input('At', this.free(r.r0, doc.region(r.r0, r.c0).c1 + 2, 460, 290)), whole = data.value;
        // What is chosen out of a table keeps its names: the heading over its columns, and the table's first column.
        const all = doc.table(r.r0, r.c0), head = doc.hasHeader(all) ? all.r0 : -1, rowNames = r.c0 === all.c0 && r.c1 > r.c0 && r.r0 > head && typeof doc.source.cell(r.r0, r.c0).v === 'string', first = r.c0 + (rowNames ? 1 : 0);
        const named = head >= 0 && first > all.c0 && r.r1 > r.r0, from = Math.max(r.r0, head + 1), ref = (c) => rangeName({ r0: from, c0: c, r1: r.r1, c1: c });
        const series = () => Array.from({ length: r.c1 - first + 1 }, (_, i) => ({ name: String(doc.source.cell(head, first + i).v ?? ''), values: ref(first + i), categories: ref(all.c0) }));
        if (named && first === r.c1) title.value = series()[0].name;
        const f = this.form('Chart', data, () => { this.range(data.value); this.range(at.value); doc.change('Chart', (book, sheet) => sheet.chart({ type: type.value, ...(named && data.value === whole ? { series: series() } : { data: data.value.trim() }), title: title.value, at: at.value.trim(), width: 460, height: 290, ...(stacked.box.checked ? { stacked: true } : {}) })); });
        f.add(row('Data', data), row('Kind', type), row('Title', title), stacked, row('At', at)); f.end('Insert chart', true);
    }

    pivot() {
        const { app } = this, { doc } = app, r = this.block(), from = doc.index, names = [];
        for (let c = r.c0; c <= r.c1; c++) { const v = doc.source.cell(r.r0, c).v; if (v !== null && v !== '') names.push(String(v)); else { this.host.append(el('h2', '', 'Pivot table'), el('small', '', `Column ${colName(c)} has no heading`)); return; } }
        const numbers = names.filter((_, i) => typeof doc.source.cell(r.r0 + 1, r.c0 + i).v === 'number');
        const rows = select('Rows', names), cols = select('Columns', [['', 'none'], ...names]), value = select('Values', names, numbers[0] || names[0]), as = select('As', ['sum', 'count', 'average', 'max', 'min']), show = select('Shown', [['', 'as numbers'], ['percentOfTotal', '% of total'], ['percentOfRow', '% of row'], ['percentOfColumn', '% of column']]);
        const f = this.form(`Pivot table of ${rangeName(r)}`, null, () => {
            const source = `${quoteSheet(doc.book.sheets[from].name)}!${rangeName(r)}`;
            doc.change('Pivot', (book) => { let name = 'Pivot', n = 2; while (book.has(name)) name = `Pivot ${n++}`; const s = book.add(name); s.pivot('A3', { source, rows: rows.value, ...(cols.value ? { columns: cols.value } : {}), values: { field: value.value, as: as.value, ...(show.value ? { show: show.value } : {}) } }); s.column('A', 18); s.column('B:Z', 13); doc.index = book.sheets.length - 1; });
        });
        f.add(row('Rows', rows), row('Columns', cols), row('Values', value), row('As', as), row('Show', show)); f.end('Create', true);
    }
}
