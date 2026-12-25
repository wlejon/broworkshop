// apps/sheet/book.js — the workbook that is open: its sheets as a source for
// lib/grid, and every change to it as a step that can be undone.
//
// Values that are typed are undone cell by cell. Everything else (styles, merges,
// rows, sheets, pivots, sorting) is undone by rewinding the workbook to a mark.

import { History } from '/lib/kit/history.js';
import { readNumber, readValue } from '/lib/grid/index.js';
import { dressed, refusal, validationAt } from './rules.js';
import { cellName, colName, inRange, rangeName, readRange, refsIn, shift } from './refs.js';

// A row's id says its sheet too, so that undoing goes to the sheet it was on.
const SPAN = 2097152, PT = 13 / 11;
const isError = (v) => v !== null && typeof v === 'object' && !(v instanceof Date);
const LINES = { thin: 1, medium: 2, thick: 3, double: 3, dashed: 1, dotted: 1 };

const side = (b) => { if (!b) return null; const o = typeof b === 'object' ? b : { style: b === true ? 'thin' : b }; return { width: LINES[o.style] || 1, color: o.color || '#1a1d23', dash: /dash|dot/i.test(o.style || '') }; };
function bordersOf(b) {
    if (!b) return null;
    if (typeof b === 'object' && ('left' in b || 'right' in b || 'top' in b || 'bottom' in b)) return { left: side(b.left), right: side(b.right), top: side(b.top), bottom: side(b.bottom) };
    const s = side(b);
    return { left: s, right: s, top: s, bottom: s };
}

/** The sheet that is shown, as lib/grid asks for it. */
class SheetSource {
    constructor(doc) { this.doc = doc; this.heard = new Set(); this.columns = []; this.rowCount = 0; this.cells = new Map(); }
    on(fn) { this.heard.add(fn); return () => this.heard.delete(fn); }
    group() { return null; }
    idOf(row) { return this.doc.index * SPAN + row; }
    rowOf(id) { const i = Math.floor(id / SPAN); if (i !== this.doc.index) this.doc.show(i); return id % SPAN; }
    used() { const { sheet } = this.doc; return { row: Math.max(0, sheet.rowCount - 1), col: Math.max(0, sheet.columnCount - 1) }; }

    // Each cell is asked for once until something changes.
    cell(row, col) {
        const k = row * 16384 + col;
        let c = this.cells.get(k);
        if (!c) {
            if (this.cells.size > 60000) this.cells.clear();
            const s = this.doc.sheet, v = s.get(row + 1, col + 1);
            c = { v: isError(v) ? v.error || '#ERROR!' : v, error: isError(v), look: null };
            this.cells.set(k, c);
        }
        return c;
    }
    value(row, key) { return this.cell(row, this.doc.colOf(key)).v; }
    /** What a cell looks like: its style, under it what the conditional formats say. */
    look(row, col) {
        const c = this.cell(row, col);
        if (c.look) return c.look;
        const cell = this.doc.sheet.cell(row + 1, col + 1), s = cell.style || {}, r = dressed(this.doc.sheet, row, col, s), t = r.style;
        const l = c.look = { fill: t.fill || null, color: c.error ? '#c62828' : t.color || (cell.link ? '#1a5fb4' : null), bold: !!t.bold, italic: !!t.italic, underline: !!t.underline || !!cell.link, strike: !!t.strike, size: s.size && s.size !== 11 ? Math.round(s.size * PT) : 0, valign: s.valign || 'bottom', wrap: !!s.wrap, indent: s.indent || 0, border: bordersOf(t.border) };
        if (s.align) l.align = s.align === 'justify' ? 'left' : s.align;
        else if (c.error) l.align = 'center';
        if (r.bar) l.bar = r.bar; if (r.icon) l.icon = r.icon; if (r.only) l.only = true;
        if (c.v !== null) l.text = cell.text; if (!cell.format || /^general$/i.test(cell.format)) l.loose = true;
        return l;
    }
    /** What a cell holds, as it is written back: a formula, or its value. */
    at(id, key) { return this.doc.inputAt(Math.floor(id / SPAN), id % SPAN, this.doc.colOf(key)); }
    write(changes) {
        for (const { id, key, value } of changes) {
            const s = this.doc.book.sheet(Math.floor(id / SPAN)), ref = cellName(id % SPAN, this.doc.colOf(key)), typed = isError(value) && 'typed' in value ? value : null, v = typed ? typed.typed : value;
            s.set(ref, v);
            const format = typed ? typed.format : v instanceof Date ? 'date' : null;
            if (format) { const c = s.cell(ref); if (!c.format || /^general$/i.test(c.format)) c.format = format; }
        }
        this.doc.touched();
    }
    tell(what) { for (const f of [...this.heard]) f(what); }
}

export class Doc {
    constructor() { this.heard = {}; this.history = new History({ limit: 200 }); this.source = new SheetSource(this); this.take(bro.sheet.create()); }
    /** 'sheet' (another one, or another shape of it), 'values', 'dirty'. */
    on(name, f) { (this.heard[name] ||= []).push(f); }
    emit(name, e) { for (const f of this.heard[name] || []) f(e); }

    /** Another workbook in place of this one. */
    take(book, { path = null, name = 'Untitled' } = {}) {
        if (!book.sheets.length) book.add('Sheet1');
        this.fitted = new Map(); this.book = book; this.path = path; this.name = name; this.history.clear(); this.dirty = false;
        const shown = book.sheets.findIndex((s) => book.active && s.name === book.active.name);
        this.index = Math.max(0, shown);
        this.renew(false);
    }
    get sheet() { return this.kept || (this.kept = this.book.sheet(this.index)); }
    colOf(key) { return bro.sheet.columnNumber(key) - 1; }
    /** Where a sheet stands, by its name. */
    indexOf(name) { return this.book.sheets.findIndex((s) => s.name.toLowerCase() === String(name).toLowerCase()); }

    show(i) { if (i === this.index || !this.book.sheets[i]) return; this.index = i; this.book.active = this.book.sheet(i); this.renew(false); }
    // Values changed: what was asked of cells is asked again.
    touched() {
        this.stale(); this.report = this.book.calculate(); this.pivots_();
        this.dirty = true; this.source.tell('values'); this.emit('values');
    }
    pivots_() { if (this.book.sheets.some((s) => s.pivots.length)) this.book.refreshPivots(); }
    stale() { this.source.cells.clear(); this.told = null; }
    renew(dirty = true) {
        this.kept = null; this.index = Math.min(this.index, this.book.sheets.length - 1); this.stale(); this.report = this.book.calculate();
        const u = this.source.used();
        // Past what is used there is always room to go on.
        this.source.columns = Array.from({ length: Math.min(16384, Math.max(26, u.col + 6, this.across || 0)) }, (_, i) => ({ key: colName(i), label: colName(i), type: 'text' }));
        this.source.rowCount = Math.min(1048576, Math.max(200, u.row + 101));
        if (dirty) this.dirty = true;
        this.emit('sheet');
    }

    /** One step that changes anything at all: `fn(book, sheet)`. When it throws, nothing has changed. */
    change(label, fn) {
        const { book, dirty } = this, before = book.mark(), from = this.index, put = (mark, i) => { book.rewind(mark); this.index = i; this.renew(); };
        let made;
        try { made = fn(book, this.sheet); this.pivots_(); } catch (e) { put(before, from); this.dirty = dirty; throw e; }
        this.renew();
        const after = book.mark(), to = this.index;
        this.history.record(label, () => put(after, to), () => put(before, from));
        return made;
    }
    /** Rows, columns or cells put in before a block, as many as it has, or the block's own taken out: `what` is 'rows', 'columns' or 'cells'. */
    lines(what, r, out = false) {
        const n = r.r1 - r.r0 + 1, w = r.c1 - r.c0 + 1;
        this.change(`${out ? 'Delete' : 'Insert'} ${what}`, (book, sheet) => {
            if (what === 'rows') sheet[out ? 'deleteRows' : 'insertRows'](r.r0 + 1, n);
            else if (what === 'columns') sheet[out ? 'deleteColumns' : 'insertColumns'](r.c0 + 1, w);
            else if (out) sheet.deleteCells(rangeName(r), 'up'); else sheet.insertCells(rangeName(r), 'down');
        });
    }

    // --- what is typed ---
    inputAt(index, row, col) {
        const c = this.book.sheet(index).cell(row + 1, col + 1), { formula } = c;
        if (formula) return formula;
        const v = c.value;
        return typeof v === 'string' && v[0] === '=' ? { text: v } : v;
    }
    /** What is put into the field to be changed. */
    editText(row, col) {
        const v = this.inputAt(this.index, row, col), c = this.sheet.cell(row + 1, col + 1);
        if (v === null) return '';
        if (v instanceof Date) { const s = v.toISOString(); return s.endsWith('T00:00:00.000Z') ? s.slice(0, 10) : s.slice(0, 19).replace('T', ' '); }
        if (typeof v === 'number') return /%/.test(c.format || '') ? `${Number((v * 100).toPrecision(12))}%` : String(v);
        if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
        if (typeof v === 'object') return v.text !== undefined ? `'${v.text}` : v.error;
        // A text that would be read as something else is marked as text.
        return typeof this.valueOf_(v).typed !== 'string' || v[0] === "'" ? `'${v}` : v;
    }
    valueOf_(text) {
        const s = text.trim();
        if (s === '') return { typed: null };
        if (text[0] === "'") return { typed: { text: text.slice(1) } };
        const n = readNumber(s);
        if (n === n) return { typed: n, format: /%$/.test(s) ? (/\./.test(s) ? '0.00%' : '0%') : /[$\u20ac\u00a3]/.test(s) ? 'currency' : null };
        if (/^(true|false)$/i.test(s)) return { typed: s.toLowerCase() === 'true' };
        if (/\d/.test(s) && /^[\d./:\-\sTZ]+$/.test(s)) { const d = readValue(s, { type: 'datetime', label: '' }); if (!d.error) return { typed: d.value, format: /:/.test(s) ? 'datetime' : 'date' }; }
        return { typed: text };
    }
    /** What a text means in a cell: `{ value }`, or `{ error }` that says why it may not stand there. */
    read(row, col, text) {
        if (text === this.editText(row, col)) return { value: this.inputAt(this.index, row, col), same: true };
        if (text[0] === '=' && text.length > 1) {
            try { this.sheet.evaluate(text.replace(/\s+$/, ''), cellName(row, col)); } catch (e) { return { error: String(e.reason || e.message || e) }; }
            return { value: text, same: false };
        }
        const asText = this.sheet.cell(row + 1, col + 1).format === '@', v = asText && text !== '' ? { typed: { text } } : this.valueOf_(text), rule = validationAt(this.sheet, row, col), held = v.typed && v.typed.text !== undefined ? v.typed.text : v.typed;
        const why = rule && (rule.severity || 'stop') === 'stop' ? refusal(this.book, this.sheet, rule, held, row, col) : null;
        // An empty cell is written as null, which has no `typed` to be told by.
        return why ? { error: why } : { value: v.typed === null ? null : v, same: false };
    }

    // --- blocks of cells ---
    cut(r) { const u = this.source.used(); return { r0: r.r0, c0: r.c0, r1: Math.max(r.r0, Math.min(r.r1, u.row)), c1: Math.max(r.c0, Math.min(r.c1, u.col)) }; }
    /** A block as it can be put elsewhere: what is typed in it, and its styles. */
    lift(range) {
        const r = this.cut(range), cells = [];
        for (let row = r.r0; row <= r.r1; row++) { const line = []; for (let col = r.c0; col <= r.c1; col++) line.push({ input: this.inputAt(this.index, row, col), style: this.sheet.cell(row + 1, col + 1).style }); cells.push(line); }
        return { index: this.index, range: r, cells };
    }
    /** Puts a lifted block at a place, repeated where that is larger and it goes in whole; `moved` empties where it was. */
    drop(block, to, { moved = false } = {}) {
        const h = block.cells.length, w = block.cells[0].length, H = (to.r1 - to.r0 + 1) % h === 0 ? to.r1 - to.r0 + 1 : h, W = (to.c1 - to.c0 + 1) % w === 0 ? to.c1 - to.c0 + 1 : w;
        this.change(moved ? 'Move' : 'Paste', (book, sheet) => {
            if (moved) book.sheet(block.index).clear(rangeName(block.range));
            for (let i = 0; i < H; i++) for (let k = 0; k < W; k++) {
                const row = to.r0 + i, col = to.c0 + k, { input, style } = block.cells[i % h][k % w], f = typeof input === 'string' && input[0] === '=';
                // A formula that is moved goes on speaking of the same cells; a copy of it speaks of those beside it.
                sheet.set(cellName(row, col), f && !moved ? shift(input, row - block.range.r0 - (i % h), col - block.range.c0 - (k % w)) : input, style);
            }
        });
        return { r0: to.r0, c0: to.c0, r1: to.r0 + H - 1, c1: to.c0 + W - 1 };
    }
    /** What filling `to` from `from` writes: formulas move along, numbers and dates go on in their steps, all else is repeated. */
    filled(from, to) {
        const down = to.r0 !== from.r0 || to.r1 !== from.r1, n = down ? from.r1 - from.r0 + 1 : from.c1 - from.c0 + 1, base = down ? from.r0 : from.c0, out = [], lines = new Map();
        const line = (q) => {
            if (!lines.has(q)) {
                const v = Array.from({ length: n }, (_, i) => (down ? this.inputAt(this.index, base + i, q) : this.inputAt(this.index, q, base + i))), same = n > 1 && (v.every((x) => typeof x === 'number') || v.every((x) => x instanceof Date)), d = same ? +v[1] - +v[0] : NaN;
                lines.set(q, { v, d: same && v.every((x, i) => !i || Math.abs(+x - +v[i - 1] - d) <= Math.abs(d) * 1e-9 + 1e-12) ? d : null });
            }
            return lines.get(q);
        };
        for (let row = to.r0; row <= to.r1; row++) for (let col = to.c0; col <= to.c1; col++) {
            const i = (down ? row : col) - base;
            if (i >= 0 && i < n) continue;
            const { v, d } = line(down ? col : row), k = ((i % n) + n) % n, x = v[k];
            let value = x;
            if (d !== null) { const s = Number((+v[0] + d * i).toPrecision(14)); value = x instanceof Date ? new Date(s) : s; } else if (typeof x === 'string' && x[0] === '=') value = shift(x, down ? i - k : 0, down ? 0 : i - k);
            out.push({ row, key: colName(col), value });
        }
        return out;
    }

    /** The block of filled cells round a cell, as sorting, charts and pivots take it. */
    region(row, col) {
        const full = (r, c) => r >= 0 && c >= 0 && this.source.cell(r, c).v !== null, u = this.source.used(), o = { r0: row, c0: col, r1: row, c1: col };
        for (let grew = true; grew;) {
            grew = false;
            const across = (r) => { for (let c = Math.max(0, o.c0 - 1); c <= o.c1 + 1; c++) if (full(r, c)) return true; return false; }, along = (c) => { for (let r = Math.max(0, o.r0 - 1); r <= o.r1 + 1; r++) if (full(r, c)) return true; return false; };
            if (o.r0 > 0 && across(o.r0 - 1)) { o.r0--; grew = true; } if (o.r1 < u.row && across(o.r1 + 1)) { o.r1++; grew = true; }
            if (o.c0 > 0 && along(o.c0 - 1)) { o.c0--; grew = true; } if (o.c1 < u.col && along(o.c1 + 1)) { o.c1++; grew = true; }
        }
        // An empty cell beside the block is where one stands, and no part of it.
        const rowOf = (r) => { for (let c = o.c0; c <= o.c1; c++) if (full(r, c)) return true; return false; }, colOf = (c) => { for (let r = o.r0; r <= o.r1; r++) if (full(r, c)) return true; return false; };
        while (o.r1 > o.r0 && !rowOf(o.r1)) o.r1--; while (o.r1 > o.r0 && !rowOf(o.r0)) o.r0++;
        while (o.c1 > o.c0 && !colOf(o.c1)) o.c1--; while (o.c1 > o.c0 && !colOf(o.c0)) o.c0++;
        return o;
    }
    /** The block round a cell without its totals: what begins at a sum of the column over it is no row of the table. */
    table(row, col) {
        const r = this.region(row, col), sums = (y, x) => { const f = this.sheet.cell(y + 1, x + 1).formula, m = f && /^=(?:SUM|SUBTOTAL|AVERAGE|COUNT|COUNTA)\((?:\d+,)?([^(),!]+)\)$/i.exec(f), q = m && readRange(m[1]); return q && q.c0 === x && q.c1 === x && q.r0 >= r.r0 && q.r1 === y - 1 && q.r1 > q.r0; };
        for (let y = r.r0 + 2; y <= Math.min(r.r1, r.r0 + 20000); y++) for (let x = r.c0; x <= r.c1; x++) if (sums(y, x)) return y > row ? { ...r, r1: y - 1 } : r;
        return r;
    }
    /** Where a sum in a cell would take its numbers from: the run over it, else the one left of it. */
    above(row, col) {
        const num = (r, c) => typeof this.source.cell(r, c).v === 'number', full = (r, c) => this.source.cell(r, c).v !== null;
        let r = row - 1; while (r > 0 && !full(r, col)) r--;
        if (r >= 0 && num(r, col)) { let top = r; while (top > 0 && num(top - 1, col)) top--; return { r0: top, c0: col, r1: row - 1, c1: col }; }
        let c = col - 1; while (c > 0 && !full(row, c)) c--;
        if (c >= 0 && num(row, c)) { let from = c; while (from > 0 && num(row, from - 1)) from--; return { r0: row, c0: from, r1: row, c1: col - 1 }; }
        return null;
    }
    /** Whether a block's first row names its columns: texts over something that is not all text. */
    hasHeader(r) {
        const at = (row, col) => this.source.cell(row, col).v;
        let texts = 0, unlike = false;
        for (let c = r.c0; c <= r.c1; c++) { const h = at(r.r0, c); if (typeof h === 'string') texts++; else if (h !== null) return false; if (r.r1 > r.r0) { const v = at(r.r0 + 1, c); if (v !== null && typeof v !== 'string') unlike = true; } }
        return texts > 0 && r.r1 > r.r0 && (unlike || !!this.sheet.cell(r.r0 + 1, r.c0 + 1).style.bold);
    }
    /** Sorts the rows of a block by one of its columns; formulas go with their row. */
    sort(r, col, desc) {
        const top = r.r0 + (this.hasHeader(r) ? 1 : 0), body = { ...r, r0: top }, block = this.lift(body), kind = (v) => (v === null ? 3 : typeof v === 'string' ? 1 : typeof v === 'boolean' ? 2 : 0), keys = block.cells.map((_, i) => this.source.cell(top + i, col).v);
        const order = keys.map((_, i) => i).sort((a, b) => { const x = keys[a], y = keys[b], d = kind(x) - kind(y); if (d) return kind(x) === 3 || kind(y) === 3 ? d : desc ? -d : d; const c = kind(x) === 1 ? x.localeCompare(y) : x - y; return (desc ? -c : c) || a - b; });
        this.change('Sort', (book, sheet) => {
            // Styles are only ever added to, so the old ones go first.
            sheet.clear(rangeName(block.range));
            order.forEach((from, to) => block.cells[from].forEach(({ input, style }, k) => sheet.set(cellName(top + to, r.c0 + k), typeof input === 'string' && input[0] === '=' ? shift(input, to - from, 0) : input, style)));
        });
    }

    // --- who speaks of whom ---
    /** The formulas of the sheet, `[{ row, col, formula, refs }]`, until something changes. */
    get formulas() {
        if (this.told) return this.told;
        const u = this.source.used(), out = [];
        if ((u.row + 1) * (u.col + 1) <= 400000) for (let r = 0; r <= u.row; r++) for (let c = 0; c <= u.col; c++) { const { formula } = this.sheet.cell(r + 1, c + 1); if (formula) out.push({ row: r, col: c, formula, refs: refsIn(formula) }); }
        return (this.told = out);
    }
    /** The ranges on this sheet that a cell's formula takes from, and the cells whose formulas take from it. */
    trace(row, col) {
        const here = (r) => r.sheet === null || r.sheet.toLowerCase() === this.sheet.name.toLowerCase(), { formula } = this.sheet.cell(row + 1, col + 1);
        return { from: refsIn(formula || '').filter(here).map((r) => this.cut(r)), to: this.formulas.filter((f) => f.refs.some((r) => here(r) && inRange(r, row, col))).map(({ row: r, col: c }) => ({ row: r, col: c })) };
    }

    /** Cells whose text or formula has `text` in it, over all sheets: `[{ index, row, col, shown }]`. */
    find(text, { formulas = false, whole = false, exact = false } = {}) {
        const out = [], norm = (s) => (exact ? s : s.toLowerCase()), want = norm(text);
        if (!text) return out;
        this.book.sheets.forEach((s, index) => {
            for (let r = 1; r <= s.rowCount; r++) for (let c = 1; c <= s.columnCount; c++) {
                const cell = s.cell(r, c), shown = (formulas && cell.formula) || cell.text;
                if (shown && (whole ? norm(shown) === want : norm(shown).includes(want))) out.push({ index, row: r - 1, col: c - 1, shown });
                if (out.length >= 5000) return;
            }
        });
        return out;
    }
    /** Puts `by` in place of `text` in what is typed into the cells found, never in a formula's value; gives how many changed. */
    replace(found, text, by, { exact = false } = {}) {
        const plain = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), exact ? 'g' : 'gi'), out = [];
        for (const f of found) {
            const was = this.inputAt(f.index, f.row, f.col);
            if (was === null || was instanceof Date || typeof was === 'boolean') continue;
            const s = typeof was === 'object' ? was.text : String(was);
            if (s === undefined) continue;
            const now = s.replace(plain, () => by);
            if (now === s) continue;
            out.push([f, typeof was === 'object' ? { text: now } : typeof was === 'number' ? this.valueOf_(now).typed : now]);
        }
        if (out.length) this.change('Replace', (book) => { for (const [f, v] of out) book.sheet(f.index).set(cellName(f.row, f.col), v); });
        return out.length;
    }

    freezeAt() { const f = this.sheet.frozen, r = f ? readRange(String(f)) : null; return r ? { rows: r.r0, cols: r.c0 } : { rows: 0, cols: 0 }; }
}
