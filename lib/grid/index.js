// lib/grid — a table to look through and change: a million rows, sorted, filtered,
// grouped, chosen from, copied and edited. README.md has the whole of it.
//
//   import { grid } from '/lib/grid/index.js';
//   const g = grid(host, rows, { editable: true, totals: { price: 'sum' }, distributions: true });
//   g.sort([{ key: 'city' }, { key: 'price', desc: true }]); g.filter('price', { min: 10 });
//   g.on('edit', ({ changes }) => save(changes)); print(g.describe());

import { History } from '/lib/kit/history.js';
import { Axis } from './axis.js';
import { Editor } from './edit.js';
import { FilterPanel } from './filter.js';
import { editText, fromTSV, readValue, toHTML, toTSV, writerOf } from './format.js';
import { Input } from './input.js';
import { Mirror } from './mirror.js';
import { Selection } from './select.js';
import { filterText, isNumber, sourceOf } from './source.js';
import { dress, installStyle, themeOf } from './style.js';
import { View } from './view.js';

export { PagedSource, TableSource } from './source.js';
export { Choices } from './edit.js';
export { fromTSV, readNumber, readValue, toHTML, toTSV, writerOf } from './format.js';
export { THEMES } from './style.js';

const DEFAULTS = {
    theme: 'dark', fontSize: 13, fontFamily: 'system-ui, "Segoe UI", sans-serif', rowHeight: 25, columnWidth: 120, header: 'names', headerHeight: 0, rowNumbers: true, editable: false,
    distributions: false, frozenRows: 0, overflow: false, lines: true, label: '', mirror: true,
};
const MORE = ['headDetail', 'columns', 'look', 'rowLabel', 'merges', 'pinned', 'sort', 'filters', 'groupBy', 'totals', 'history', 'complete', 'read', 'onPoint', 'onKey', 'onCut', 'onFill', 'onPaste', 'onClear', 'mayEdit', 'editText', 'resizeRows', 'open'];
/** Cells that may be copied, cleared or filled at once. */
const MOST = 5e6;

/** A grid in `host`, over whatever lib/frame's `frame()` takes, or a source (source.js). */
export const grid = (host, data, options) => new Grid(host, data, options);

export class Grid {
    constructor(host, data, options = {}) {
        for (const k in options) if (!(k in DEFAULTS) && !MORE.includes(k)) throw new Error(`grid: no option "${k}"; there are ${[...Object.keys(DEFAULTS), ...MORE].join(', ')}`);
        this.options = { ...DEFAULTS, ...options };
        if (!this.options.headerHeight) this.options.headerHeight = this.options.headDetail ? 28 + this.options.headDetail.height : this.options.distributions ? 50 : 28;
        this.theme = themeOf(this.options.theme); this.heard = {}; this.filling = null; this.panel = null; this.handle = null; this.writers = new Map(); this.bins = new Map();
        installStyle();
        this.history = this.options.history || new History({ limit: 500 });
        this.X = new Axis(0, this.options.columnWidth); this.Y = new Axis(0, this.options.rowHeight); this.frozenCols = 0; this.frozenRows = this.options.frozenRows; this.cols = [];
        this.view = new View(this, host); this.selection = new Selection(this); this.editor = new Editor(this); this.mirror = new Mirror(this); this.input = new Input(this);
        dress(this.view.root, this.theme);
        this.setMerges(this.options.merges || []);
        this.setData(data, options);
    }

    // --- events ---
    /**
     * 'select' `{ row, col, ranges }`, 'edit' `{ changes }` (`[{ id, key, value, was }]`, also of undo and redo), 'sort',
     * 'filter', 'group', 'columns', 'scroll', 'context', 'click', 'hover', 'refused' (a cell that may not be changed),
     * 'invalid', 'failed' (of a paged source), 'editstart', 'editinput', 'editend', 'colsize', 'rowsize', 'copy',
     * 'paint' `{ ctx, view }`. Gives a function that ends it.
     */
    on(name, f) { (this.heard[name] ||= new Set()).add(f); return () => this.heard[name].delete(f); }
    emit(name, e) { for (const f of [...(this.heard[name] || [])]) f(e); }

    // --- data ---
    setData(data, { columns, sort, filters, groupBy, totals, open, pinned } = {}) {
        if (this.off) this.off();
        this.editor.cancel(); this.closeFilter();
        const s = this.source = sourceOf(data, columns);
        this.history.clear(); this.bins.clear();
        this.arrange(pinned);
        if (open !== undefined && s.toggle) s.open = open;
        if (totals && s.totalsBy) s.totalsBy(totals);
        if (groupBy) s.groupsBy([].concat(groupBy));
        if (sort) s.sortBy(this.sortsAs(sort));
        for (const k in filters || {}) s.filterBy(k, filters[k]);
        this.off = s.on((what) => this.heardOf(what));
        this.heardOf('rows');
        this.selection.set({ row: 0, col: 0 }, undefined, { quiet: true });
        this.view.scrollTo(0, 0);
        return this;
    }
    // The columns in their order, the pinned ones first, and how wide each is.
    arrange(pinned) {
        const { columns } = this.source, first = pinned ? [].concat(pinned) : columns.filter((c) => c.pinned).map((c) => c.key);
        for (const k of first) if (!columns.some((c) => c.key === k)) throw new Error(`grid: no column "${k}" to pin`);
        this.cols = first.length ? [...first.map((k) => columns.find((c) => c.key === k)), ...columns.filter((c) => !first.includes(c.key))] : columns;
        this.frozenCols = first.length; this.writers.clear();
        this.X.count = this.cols.length; this.X.clear();
        this.cols.forEach((c, i) => { if (c.hidden) this.X.set(i, 0); else if (c.width) this.X.set(i, c.width); });
    }
    heardOf(what) {
        if (what === 'failed') { this.emit('failed', { error: this.source.failed }); return; }
        this.count_();
        if (what === 'rows') { for (const b of this.bins.values()) b.stale = true; this.selection.clamp(); this.emit('rows', { rowCount: this.source.rowCount }); }
        this.touch();
    }
    count_() { this.Y.count = this.source.rowCount; this.X.count = this.cols.length; this.frozenRows = Math.min(this.options.frozenRows, this.Y.count); }
    // What the cells say has changed, for the drawing and for the elements beside it.
    touch() { this.stamp = (this.stamp || 0) + 1; this.view.invalidate(); }
    get rowCount() { return this.source.rowCount; }
    /** Draws again: after what `look` or a source of one's own says has changed. */
    refresh() { this.count_(); this.writers.clear(); this.selection.clamp(); this.touch(); }
    /** Sorts and filters again, so that what was edited finds its place. */
    settle() { if (this.source.refresh) this.source.refresh(true); }
    colOf(key) { const i = typeof key === 'number' ? key : this.cols.findIndex((c) => c.key === key); if (!this.cols[i]) throw new Error(`grid: no column "${key}"; there are ${this.cols.map((c) => c.key).join(', ')}`); return i; }

    // --- order ---
    get sorts() { return this.source.sorts || []; }
    get filters() { return this.source.filters || new Map(); }
    get canFilter() { return !!this.source.filterBy && this.options.header !== 'letters'; }
    sortsAs(list) { return [].concat(list || []).map((s) => { const o = typeof s === 'string' ? (/ desc$/i.test(s) ? { key: s.slice(0, -5), desc: true } : { key: s }) : s; this.colOf(o.key); return { key: o.key, desc: !!o.desc }; }); }
    /** 'price desc', { key, desc } or a list of them, the first the most important; nothing for the data's own order. */
    sort(list) { if (!this.source.sortBy) throw new Error('grid: this source does not sort'); if (!this.leave()) return this; const at = this.keep_(); this.source.sortBy(this.sortsAs(list)); at(); this.emit('sort', { sorts: this.sorts }); return this; }
    /** As a click on a heading does: rising, falling, not at all; `add` leaves the other columns' order. */
    turnSort(col, add) {
        if (!this.source.sortBy) return;
        const { key } = this.cols[col], s = this.sorts.find((q) => q.key === key), next = !s ? { key, desc: false } : !s.desc ? { key, desc: true } : null;
        if (!add) { this.sort(next ? [next] : []); return; }
        this.sort(s ? this.sorts.map((q) => (q === s ? next : q)).filter(Boolean) : [...this.sorts, next]);
    }
    /** `{ min, max }`, `{ in: [...] }`, `{ text }`, `{ empty }` or a function of the value; null for all rows. */
    filter(key, f) { this.colOf(key); if (!this.source.filterBy) throw new Error('grid: this source does not filter'); if (!this.leave()) return this; const at = this.keep_(); this.source.filterBy(key, f || null); at(); this.emit('filter', { key, filter: f || null }); return this; }
    clearFilters() { for (const k of [...this.filters.keys()]) this.filter(k, null); return this; }
    groupBy(...keys) { const list = keys.flat().filter((k) => k != null); if (!this.source.groupsBy) throw new Error('grid: this source does not group'); list.forEach((k) => this.colOf(k)); if (this.leave()) { this.source.groupsBy(list); this.emit('group', { keys: list }); } return this; }
    totals(t) { this.source.totalsBy(t); return this; }
    /** Opens or closes a group (`source.group(row)`), or all without one. */
    toggle(group, open) { if (this.leave()) this.source.toggle(group, open); return this; }
    // The chosen cell stays the same row wherever that has gone.
    keep_() {
        const { selection: s, source } = this, id = source.idOf(s.row), { col } = s;
        return () => { const row = id >= 0 && source.at ? source.rowOf(id) : -1; s.set({ row: Math.max(0, row), col }); if (row >= 0) this.view.reveal(row, col); else this.view.scrollTo(this.view.sx, 0); };
    }
    leave() { return !this.editor.on || this.editor.commit(); }

    openFilter(col) { if (!this.canFilter) return; const c = this.colOf(col); this.closeFilter(); this.view.reveal(this.selection.row, c); this.panel = new FilterPanel(this, c); return this.panel; }
    closeFilter() { if (this.panel) { this.panel.close(); this.panel = null; } }
    /** source.distribution() of a column, kept until something changes; null while a source is asked for it. */
    distributionOf(key) {
        const { bins, source, view } = this, had = bins.get(key);
        if (!source.distribution) return null;
        if (had && !had.stale) return had.d;
        // Of a long table few are counted in one frame; the others show what they had until their turn.
        if (view.counting > 8) { view.invalidate(); return had ? had.d : null; }
        const start = performance.now(), d = source.distribution(key), entry = { d: had ? had.d : null, stale: false };
        bins.set(key, entry);
        if (d && typeof d.then === 'function') d.then((r) => { entry.d = r; view.invalidate(); }, () => {}); else entry.d = d;
        view.counting += performance.now() - start;
        return entry.d;
    }

    // --- columns ---
    /** A width in px, 0 to hide, null for the common one. `live` is a drag still going on. */
    setWidth(key, w, live = false) { const i = this.colOf(key); this.X.set(i, w); this.cols[i].hidden = w === 0; if (w !== 0) this.cols[i].width = w; this.view.scrollTo(this.view.sx, this.view.sy); this.touch(); if (!live) this.emit('columns'); return this; }
    setRowHeight(row, h) { this.Y.set(row, h); this.touch(); return this; }
    /** The width that fits what is in a column: of all rows in small tables, of those near in large ones. */
    autoWidth(key) {
        const i = this.colOf(key), c = this.cols[i], { view } = this, font = view.font(), n = this.source.rowCount, from = n > 2000 ? Math.max(0, this.Y.at(view.sy) - 200) : 0;
        let w = view.measure(c.label, view.font(true)) + (this.canFilter ? 30 : 0);
        for (let r = from; r < Math.min(n, from + 2000); r++) { if (!this.source.group(r) && !this.mergeAt(r, i)) w = Math.max(w, view.measure(this.textOf(r, i).slice(0, 200), font)); }
        const size = Math.ceil(Math.min(520, Math.max(36, w + 16)));
        this.setWidth(i, size); this.emit('colsize', { i, size });
        return this;
    }
    hide(...keys) { for (const k of keys.flat()) { const i = this.colOf(k); this.cols[i].hidden = true; this.X.set(i, 0); } this.touch(); this.emit('columns'); return this; }
    show(...keys) { for (const k of keys.flat()) { const i = this.colOf(k); this.cols[i].hidden = false; this.X.set(i, this.cols[i].width || null); } this.touch(); this.emit('columns'); return this; }
    /** Which columns stay at the left; none for no names. */
    pin(...keys) { const list = keys.flat(); list.forEach((k) => this.colOf(k)); if (this.leave()) { this.arrange(list); this.selection.clamp(); this.view.scrollTo(this.view.sx, this.view.sy); this.touch(); this.emit('columns'); } return this; }
    /** Puts a column where another is. Pinned columns stay among themselves. */
    moveColumn(from, to) {
        if (from === to || (from < this.frozenCols) !== (to < this.frozenCols) || !this.cols[to]) return this;
        const pinned = this.cols.slice(0, this.frozenCols).map((c) => c.key), list = [...this.cols], [c] = list.splice(from, 1);
        list.splice(to, 0, c); this.source.columns = list;
        this.arrange(from < this.frozenCols ? list.slice(0, pinned.length).map((x) => x.key) : pinned);
        this.selection.set({ row: this.selection.row, col: to }); this.touch(); this.emit('columns');
        return this;
    }

    /** Cells joined to one: `[{ r0, c0, r1, c1 }]`. */
    setMerges(list) { this.merges = list; this.merged = new Map(); for (const m of list) for (let r = m.r0; r <= m.r1 && r - m.r0 < 5000; r++) for (let c = m.c0; c <= m.c1; c++) this.merged.set(r * 16384 + c, m); this.touch(); }
    mergeAt(row, col) { return this.merged.size ? this.merged.get(row * 16384 + col) || null : null; }
    /** A range made large enough to cut through no joined cells. */
    whole(r) {
        for (let again = this.merges.length > 0; again;) {
            again = false;
            for (const m of this.merges) if (m.r0 <= r.r1 && m.r1 >= r.r0 && m.c0 <= r.c1 && m.c1 >= r.c0 && (m.r0 < r.r0 || m.r1 > r.r1 || m.c0 < r.c0 || m.c1 > r.c1)) { r = { r0: Math.min(r.r0, m.r0), r1: Math.max(r.r1, m.r1), c0: Math.min(r.c0, m.c0), c1: Math.max(r.c1, m.c1) }; again = true; }
        }
        return r;
    }

    // --- what cells say ---
    write(column, v) { let w = this.writers.get(column); if (!w) this.writers.set(column, w = writerOf(column)); return w(v); }
    /** What a cell shows. */
    textOf(row, col) {
        const g = this.source.group(row), c = this.cols[col];
        if (!c) return '';
        if (g) return col === 0 ? `${this.groupText(g)} (${g.count})` : this.totalText(g, c);
        const v = this.source.value(row, c.key), l = this.options.look ? this.options.look(row, c, v) : null;
        return l && l.text !== undefined ? l.text : v === undefined ? '' : this.write(c, v);
    }
    groupText(g) { const c = this.source.columns.find((x) => x.key === g.key) || { key: g.key, label: g.key, type: 'text' }; return g.value === null ? `No ${c.label.toLowerCase()}` : this.write(c, g.value) || '\u201c\u201d'; }
    get hasFooter() { return !!this.source.totals && Object.keys(this.source.totals).length > 0; }
    /** A column's total over a group, or over all rows for null; `named` says which kind it is when it is no sum. */
    totalText(group, column, named = false) {
        const kind = this.source.totals && this.source.totals[column.key];
        if (!kind) return '';
        const v = this.source.total(group, column.key), n = kind === 'count' || kind === 'distinct';
        const t = v === null ? '' : n ? v.toLocaleString('en-US') : kind === 'mean' && column.type === 'int' && !column.format ? v.toFixed(2) : this.write(column, v);
        return named && t && kind !== 'sum' ? `${kind} ${t}` : t;
    }
    rowLabel(row) { if (this.options.rowLabel) return this.options.rowLabel(row); const id = this.source.idOf(row); return id < 0 ? '' : String(id + 1); }
    cellName(row, col) { const c = this.cols[col]; return !c ? '' : this.options.header === 'letters' ? `${c.label}${row + 1}` : `${c.label}, row ${this.rowLabel(row) || row + 1}`; }

    // --- choosing ---
    /** g.select(3, 'price'), or a range: g.select({ row, col }, { row, col }). */
    select(a, b, options) { const p = (x) => ({ row: x.row, col: this.colOf(x.col) }); if (typeof a === 'number') this.selection.set({ row: a, col: this.colOf(b ?? 0) }); else this.selection.set(p(a), b ? p(b) : undefined, options); this.reveal(this.selection.to.row, this.selection.to.col); return this; }
    selected() { const s = this.selection; this.view.invalidate(); this.emit('select', { row: s.row, col: s.col, ranges: s.ranges }); }
    reveal(row, col) { this.view.reveal(row, col); return this; }
    focus() { this.view.area.focus(); return this; }
    /** The last row and column with something in them. */
    used() { return this.source.used ? this.source.used() : { row: Math.max(0, this.Y.count - 1), col: Math.max(0, this.X.count - 1) }; }
    /** One cell on, or with `jump` to the end of what is filled; `extend` keeps where the range began. */
    move(dr, dc, { extend = false, jump = false } = {}) {
        const { selection: s, X, Y } = this;
        let { row, col } = extend ? s.to : s;
        const m = extend ? null : this.mergeAt(row, col), go = (axis, at, d, far) => { const k = axis.next(d > 0 && far !== undefined ? far : at, Math.sign(d)); return k < 0 ? at : k; };
        if (jump) [row, col] = this.edge(row, col, dr, dc);
        else { if (dr) row = go(Y, row, dr, m ? m.r1 : undefined); if (dc) col = go(X, col, dc, m ? m.c1 : undefined); }
        if (extend) s.extend({ row, col }); else s.set({ row, col });
        this.view.reveal(row, col);
        return this;
    }
    /** On as Tab goes, or with `down` as Enter: within what is chosen, else to the next cell; Enter after a run of Tabs goes under where the run began. */
    onward(down, back) {
        const { selection: s } = this, { run } = this, on = run && run.row === s.row && run.at === s.col;
        this.run = null;
        if (s.step(down, back)) return;
        const first = on ? run.first : s.col;
        if (down) { if (on && !back) s.set({ row: s.row, col: first }, undefined, { quiet: true }); this.move(back ? -1 : 1, 0); } else { this.move(0, back ? -1 : 1); this.run = { row: s.row, first: Math.min(first, s.col), at: s.col }; }
    }
    // From inside a filled run to its end, from its end or an empty cell to the next that is filled.
    edge(row, col, dr, dc) {
        const axis = dr ? this.Y : this.X, d = dr || dc, get = (i) => (dr ? this.source.value(i, this.cols[col].key) : this.source.value(row, this.cols[i].key)), full = (i) => { const v = get(i); return v !== null; };
        let at = dr ? row : col;
        const last = d > 0 ? axis.count - 1 : 0, end = (i) => (dr ? [i, col] : [row, i]);
        if (at === last) return [row, col];
        if (get(at) === undefined || this.source.page) return end(last);
        const inside = full(at) && full(at + d);
        at += d;
        while (at !== last && (inside ? full(at + d) : !full(at))) at += d;
        return end(at);
    }

    /** `{ count, filled, numbers, sum, mean, min, max }` of what is chosen, as a status line has it; null when that is too much to add up. */
    summary() {
        const { selection: s, source } = this;
        if (s.count > MOST) return null;
        let filled = 0, numbers = 0, sum = 0, min = Infinity, max = -Infinity;
        for (const r of s.ranges) for (let c = r.c0; c <= r.c1; c++) { const { key } = this.cols[c]; for (let i = r.r0; i <= r.r1; i++) { const v = source.value(i, key); if (v === null || v === undefined) continue; filled++; if (typeof v !== 'number') continue; numbers++; sum += v; if (v < min) min = v; if (v > max) max = v; } }
        return { count: s.count, filled, numbers, sum: numbers ? sum : null, mean: numbers ? sum / numbers : null, min: numbers ? min : null, max: numbers ? max : null };
    }

    // --- the clipboard ---
    /** The range last chosen, or another, as `{ rows, text, html, range }`; `header` puts the columns' names above. */
    block({ range = this.selection.range, header = false } = {}) {
        const cols = [], { source } = this;
        for (let c = range.c0; c <= range.c1; c++) if (this.X.get(c) > 0) cols.push(c);
        if ((range.r1 - range.r0 + 1) * cols.length > MOST) { this.emit('refused', { reason: `More than ${MOST.toLocaleString('en-US')} cells are too many to copy` }); return null; }
        const rows = [], html = [];
        if (header) { rows.push(cols.map((c) => this.cols[c].label)); html.push(rows[0]); }
        for (let r = range.r0; r <= range.r1; r++) {
            if (!this.Y.get(r)) continue;
            const line = cols.map((c) => this.textOf(r, c));
            rows.push(line); html.push(line.map((text, k) => ({ text, right: isNumber(this.cols[cols[k]]), bold: !!source.group(r) })));
        }
        return { rows, text: toTSV(rows), html: toHTML(html, header ? 1 : 0), range };
    }
    /** Copies what is chosen, as text and as HTML; needs the grid's focus, which it takes. */
    copy() { this.focus(); this.input.ready(); return document.execCommand('copy'); }
    cut() { this.focus(); this.input.ready(); return document.execCommand('cut'); }
    /** Puts tab-separated text in from the chosen cell on. One value fills all that is chosen, a block is repeated where it goes in whole. */
    paste(text) {
        const rows = fromTSV(text), r = this.selection.range, h = rows.length, w = Math.max(...rows.map((l) => l.length));
        if (this.options.onPaste && this.options.onPaste({ text, rows, range: r })) return [];
        const tall = r.r1 - r.r0 + 1, wide = r.c1 - r.c0 + 1, H = tall % h === 0 ? tall : h, W = wide % w === 0 ? wide : w, changes = [], faults = [];
        if (H * W > MOST) { this.emit('refused', { reason: 'Too many cells to paste into' }); return []; }
        for (let i = 0; i < H; i++) for (let k = 0; k < W; k++) {
            const row = r.r0 + i, col = r.c0 + k, s = rows[i % h][k % w];
            if (s === undefined || row >= this.Y.count || col >= this.X.count || !this.mayEdit(row, col)) continue;
            const v = this.read(row, this.cols[col], s);
            if (v.error) faults.push({ row, col, text: s, error: v.error }); else changes.push({ row, key: this.cols[col].key, value: v.value });
        }
        this.edit(changes, 'Paste');
        if (!changes.length && !faults.length) { this.emit('refused', { row: r.r0, col: r.c0 }); return faults; }
        if (faults.length) this.emit('invalid', { ...faults[0], faults, error: faults.length > 1 ? `${faults.length} cells were left as they were: ${faults[0].error}` : faults[0].error });
        this.selection.set({ row: r.r0, col: r.c0 }, { row: Math.min(this.Y.count - 1, r.r0 + H - 1), col: Math.min(this.X.count - 1, r.c0 + W - 1) });
        return faults;
    }

    // --- changing ---
    mayEdit(row, col) {
        const c = this.cols[col];
        if (!c || !this.source.write || this.source.group(row) || row >= this.Y.count) return false;
        if (this.options.mayEdit) return this.options.mayEdit(row, c);
        return c.editable ?? !!this.options.editable;
    }
    get canFill() { return !!this.source.write && !!this.options.editable; }
    read(row, column, text) { return this.options.read ? this.options.read(row, column, text) : readValue(text, column); }
    /** `[{ row, key, value }]` as one step that can be undone. */
    edit(list, label = 'Edit') {
        const { source } = this, changes = [];
        if (!source.write) throw new Error('grid: this source cannot be written to');
        for (const { row, key, value } of list) { const id = source.idOf(row); if (id >= 0) changes.push({ id, key, value, was: (source.at ? source.at(id, key) : source.value(row, key)) ?? null }); }
        if (!changes.length) return this;
        const put = (back) => {
            source.write(changes.map((c) => ({ id: c.id, key: c.key, value: back ? c.was : c.value })));
            for (const c of changes) { const b = this.bins.get(c.key); if (b) b.stale = true; }
            this.emit('edit', { changes: back ? changes.map((c) => ({ ...c, value: c.was, was: c.value })) : changes, label });
        };
        const show = () => { const row = source.rowOf(changes[0].id); if (row >= 0) this.select({ row, col: changes[0].key }); };
        put(false);
        this.history.record(label, () => { put(false); show(); }, () => { put(true); show(); });
        return this;
    }
    each(range, fn) { if ((range.r1 - range.r0 + 1) * (range.c1 - range.c0 + 1) > MOST) return false; for (let r = range.r0; r <= range.r1; r++) for (let c = range.c0; c <= range.c1; c++) if (this.mayEdit(r, c)) fn(r, c); return true; }
    /** Empties what is chosen. */
    clear(label = 'Clear') {
        if (this.options.onClear && this.options.onClear(this.selection.ranges, label)) return this;
        const out = [];
        for (const r of this.selection.ranges) this.each(r, (row, col) => { const { key } = this.cols[col]; if (this.source.value(row, key) !== null) out.push({ row, key, value: null }); });
        if (!out.length && !this.mayEdit(this.selection.row, this.selection.col)) this.emit('refused', { row: this.selection.row, col: this.selection.col });
        return this.edit(out, label);
    }
    /** Fills `to`, a larger range, from `from`: two numbers or dates and more go on in their steps, all else is repeated. */
    fill(from, to) {
        if (this.options.onFill && this.options.onFill(from, to)) { this.selection.set({ row: to.r0, col: to.c0 }, { row: to.r1, col: to.c1 }); return this; }
        const down = to.r0 !== from.r0 || to.r1 !== from.r1, n = down ? from.r1 - from.r0 + 1 : from.c1 - from.c0 + 1, base = down ? from.r0 : from.c0, out = [];
        const get = (line, i) => (down ? this.source.value(base + i, this.cols[line].key) : this.source.value(line, this.cols[base + i].key)), steps = new Map();
        const stepOf = (line) => {
            if (!steps.has(line)) {
                const v = Array.from({ length: n }, (_, i) => get(line, i)), kind = v.every((x) => typeof x === 'number') ? 'n' : v.every((x) => x instanceof Date) ? 'd' : '', d = kind && n > 1 ? +v[1] - +v[0] : NaN;
                steps.set(line, d === d && v.every((x, i) => i === 0 || Math.abs(+x - +v[i - 1] - d) <= Math.abs(d) * 1e-9 + 1e-12) ? { kind, d, first: +v[0] } : null);
            }
            return steps.get(line);
        };
        this.each(to, (row, col) => {
            const line = down ? col : row, i = (down ? row : col) - base;
            if (i >= 0 && i < n) return;
            const s = stepOf(line), v = s ? Number((s.first + s.d * i).toPrecision(12)) : get(line, ((i % n) + n) % n);
            out.push({ row, key: this.cols[col].key, value: s && s.kind === 'd' ? new Date(v) : v });
        });
        this.edit(out, 'Fill');
        this.selection.set({ row: to.r0, col: to.c0 }, { row: to.r1, col: to.c1 });
        return this;
    }
    /** The first row of what is chosen into the others; of one row, the row above into it. */
    fillDown() { const r = this.selection.range, up = r.r0 === r.r1 && r.r0 > 0 ? 1 : 0; return r.r1 > r.r0 || up ? this.fill({ ...r, r0: r.r0 - up, r1: r.r0 - up }, { ...r, r0: r.r0 - up }) : this; }
    fillRight() { const r = this.selection.range, up = r.c0 === r.c1 && r.c0 > 0 ? 1 : 0; return r.c1 > r.c0 || up ? this.fill({ ...r, c0: r.c0 - up, c1: r.c0 - up }, { ...r, c0: r.c0 - up }) : this; }
    /** Opens the chosen cell with what is in it, or with `text`. */
    beginEdit(text) {
        const { row, col } = this.selection, c = this.cols[col];
        if (!c) return false;
        const g = this.source.group(row);
        if (g) { this.toggle(g); return false; }
        return this.editor.begin({ text: text ?? (this.options.editText ? this.options.editText(row, c) : editText(this.source.value(row, c.key), c)) });
    }
    undo() { this.editor.cancel(); return this.history.undo(); }
    redo() { this.editor.cancel(); return this.history.redo(); }

    // --- in words ---
    /** What the grid shows, to be read: its rows, order, filters and the first cells. */
    describe(n = 8) {
        const { source } = this, said = (k) => source.columns.find((c) => c.key === k), out = [`${source.rowCount.toLocaleString('en-US')} rows, ${this.cols.filter((c) => !c.hidden).length} columns`];
        if (this.sorts.length) out.push(`sorted by ${this.sorts.map((s) => `${said(s.key).label}${s.desc ? ' falling' : ''}`).join(', ')}`);
        for (const [k, f] of this.filters) out.push(`${said(k).label} ${filterText(f, (v) => this.write(said(k), typeof v === 'number' && /date/.test(said(k).type) ? new Date(v) : v))}`);
        if (source.groups && source.groups.length) out.push(`grouped by ${source.groups.map((k) => said(k).label).join(', ')}`);
        const cols = this.cols.map((_, i) => i).filter((i) => this.X.get(i) > 0).slice(0, 12), rows = [cols.map((i) => this.cols[i].label)];
        for (let r = 0; r < Math.min(n, source.rowCount); r++) rows.push(cols.map((i) => this.textOf(r, i)));
        const s = this.selection;
        out.push(`chosen: ${this.cellName(s.row, s.col)}${s.count > 1 ? ` and ${s.count - 1} more` : ''}`);
        return `${out.join('; ')}\n${rows.map((r) => r.join(' | ')).join('\n')}`;
    }

    setTheme(t) { this.options.theme = t; this.theme = themeOf(t); dress(this.view.root, this.theme); this.closeFilter(); this.view.invalidate(); return this; }
    dispose() { if (this.off) this.off(); this.closeFilter(); this.input.dispose(); this.mirror.dispose(); this.view.dispose(); }
}
