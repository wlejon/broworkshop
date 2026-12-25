// lib/grid/source.js — where a grid's rows come from. A TableSource holds them
// all and sorts, filters and groups them itself; a PagedSource asks for them a
// page at a time. Any object with the same members is a source too:
//
//   rowCount                    rows as they are now seen
//   columns                     [{ key, label, type, ... }]
//   value(row, key)             a value, null when missing, undefined when not there yet
//   idOf(row), rowOf(id)        what a row is called however the rows are ordered
//   at(id, key)                 the value by what the row is called; only where that is not its place
//   write([{ id, key, value }]) puts values in; without it nothing can be edited
//   group(row)                  the group whose heading a row is, or null
//   on(fn)                      calls fn when something of it changed; gives what ends it
//   sortBy, filterBy, groupsBy, totalsBy, distribution, total    what a grid offers when they are there

import { Column, Table, col, frame } from '/lib/frame/index.js';
import { DictBuilder } from '/lib/frame/column.js';
import { NUMBERS, decimalsOf, typeOf } from './format.js';

const WORDS = (key) => { const s = String(key).replace(/_/g, ' '); return s[0].toUpperCase() + s.slice(1); };
export const TOTALS = ['sum', 'mean', 'min', 'max', 'count', 'distinct'];

class Source {
    constructor() { this.heard = new Set(); }
    on(fn) { this.heard.add(fn); return () => this.heard.delete(fn); }
    changed(what = 'rows') { for (const f of [...this.heard]) f(what); }
    idOf(row) { return row; }
    rowOf(id) { return id; }
    group() { return null; }
}

// --- filters ----------------------------------------------------------------------------------------

const ms = (v) => (v instanceof Date ? +v : v);

/**
 * What says whether the ith value of a column is let through. A filter is
 * `{ min, max }`, `{ in: [values] }` (null among them for missing ones), `{ text }`
 * (is in it, whatever the case), `{ empty: true | false }`, or `{ test: (value) => boolean }`.
 */
export function testOf(c, f) {
    if (typeof f === 'function' || f.test) { const t = f.test || f; return (i) => !!t(c.get(i)); }
    const d = c.data;
    if (f.empty !== undefined) return (i) => c.isNull(i) === f.empty;
    if (f.in) {
        const none = f.in.some((v) => v === null);
        if (c.type === 'string') { const want = new Set(f.in), ok = Uint8Array.from(c.dict, (s) => +want.has(s)); return (i) => (d[i] < 0 ? none : ok[d[i]] === 1); }
        const want = new Set(f.in.filter((v) => v !== null).map((v) => Number(ms(v))));
        return (i) => (c.isNull(i) ? none : want.has(d[i]));
    }
    if (f.text !== undefined) {
        const s = String(f.text).toLowerCase();
        if (c.type === 'string') { const ok = Uint8Array.from(c.dict, (t) => +t.toLowerCase().includes(s)); return (i) => d[i] >= 0 && ok[d[i]] === 1; }
        return (i) => { const v = c.get(i); return v !== null && (v instanceof Date ? v.toISOString() : String(v)).toLowerCase().includes(s); };
    }
    if (c.type === 'string') throw new Error('grid: a column of text is filtered with { in }, { text } or { empty }');
    const lo = f.min === undefined || f.min === null ? -Infinity : Number(ms(f.min)), hi = f.max === undefined || f.max === null ? Infinity : Number(ms(f.max));
    return (i) => !c.isNull(i) && d[i] >= lo && d[i] <= hi;
}

/** A filter in words. */
export function filterText(f, write = String) {
    if (typeof f === 'function' || f.test) return 'a test';
    if (f.empty !== undefined) return f.empty ? 'is empty' : 'is not empty';
    if (f.in) return f.in.length > 3 ? `is one of ${f.in.length}` : `is ${f.in.map((v) => (v === null ? 'empty' : write(v))).join(' or ')}`;
    if (f.text !== undefined) return `has "${f.text}"`;
    const a = f.min ?? null, b = f.max ?? null;
    return a === null ? `up to ${write(b)}` : b === null ? `from ${write(a)}` : `${write(a)} to ${write(b)}`;
}

// --- a table ----------------------------------------------------------------------------------------------

export class TableSource extends Source {
    /** `data` is what lib/frame's `frame()` takes; `columns` change what is said of its columns, by name. */
    constructor(data, columns = null) {
        super();
        const t = frame(data).table();
        this.map = new Map(t.columns); this.size = t.rowCount; this.own = new Set();
        this.columns = this.columnsAs(columns);
        this.sorts = []; this.filters = new Map(); this.groups = []; this.totals = {};
        this.open = true; this.turned = new Set();   // groups that are not as `open` says
        this.sorted = null; this.refresh();
    }

    /** The columns as a list; `given` is a list of names or of `{ key, ... }`, or `{ name: { ... } }` over all. */
    columnsAs(given) {
        const make = (key, more = {}) => {
            const c = this.map.get(key);
            if (!c) throw new Error(`grid: no column "${key}"; there are ${[...this.map.keys()].join(', ')}`);
            const type = more.type || typeOf(c), out = { key, label: WORDS(key), type, ...more };
            // Numbers that only happen to be whole so far may be given a fraction.
            if (type === 'int' && !more.type) out.loose = true;
            if (type === 'number' && out.decimals === undefined) out.decimals = decimalsOf(c.data.subarray(0, 2000));
            return out;
        };
        if (Array.isArray(given)) return given.map((g) => (typeof g === 'string' ? make(g) : make(g.key, g)));
        for (const k in given || {}) make(k);
        return [...this.map.keys()].map((k) => make(k, given ? given[k] : {}));
    }

    /** The rows as they are now, with what was changed, as a table of lib/frame. `seen` keeps to those that pass the filters, in their order. */
    table({ seen = false } = {}) { return new Table(new Map([...this.map].map(([k, c]) => [k, seen ? c.take(this.order, false) : c])), seen ? this.order.length : this.size); }

    column_(key) { const c = this.map.get(key); if (!c) throw new Error(`grid: no column "${key}"; there are ${[...this.map.keys()].join(', ')}`); return c; }

    // --- order ---
    /** [{ key, desc }], the first the most important. */
    sortBy(sorts) { for (const s of sorts) this.column_(s.key); this.sorts = sorts; this.sorted = null; this.refresh(); }
    /** null takes a column's filter away. */
    filterBy(key, filter) { const c = this.column_(key); if (filter) testOf(c, filter); if (filter) this.filters.set(key, filter); else this.filters.delete(key); this.refresh(); }
    groupsBy(keys) { keys.forEach((k) => this.column_(k)); this.groups = keys; this.turned.clear(); this.sorted = null; this.refresh(); }
    /** { price: 'sum' }: under each group's heading and at the foot. */
    totalsBy(totals) { for (const k in totals) { this.column_(k); if (!TOTALS.includes(totals[k])) throw new Error(`grid: no total "${totals[k]}"; there are ${TOTALS.join(', ')}`); } this.totals = totals; this.sums = new Map(); this.changed('totals'); }

    /** Sorts, filters and groups again: what was edited meanwhile finds its place. */
    refresh(resort = false) {
        if (resort) this.sorted = null;
        if (!this.sorted) this.sorted = this.sort_();
        const tests = [...this.filters].map(([k, f]) => testOf(this.column_(k), f)), all = this.sorted;
        if (!tests.length) this.order = all;
        else {
            const out = new Int32Array(all.length);
            let n = 0;
            for (let i = 0; i < all.length; i++) { const r = all[i]; let ok = true; for (let t = 0; ok && t < tests.length; t++) ok = tests[t](r); if (ok) out[n++] = r; }
            this.order = out.subarray(0, n);
        }
        this.inverse = null; this.sums = new Map();
        this.tree = this.groups.length ? this.group_(0, 0, this.order.length, '') : null;
        this.lay();
        this.changed('rows');
    }

    sort_() {
        const plain = Int32Array.from({ length: this.size }, (_, i) => i);
        // Groups come first in the order, each the way it is sorted if it is.
        const keys = [...this.groups.map((k) => this.sorts.find((s) => s.key === k) || { key: k }), ...this.sorts.filter((s) => !this.groups.includes(s.key))];
        if (!keys.length) return plain;
        const names = keys.map((_, i) => 'k' + i), t = new Table(new Map([...keys.map((s, i) => [names[i], this.map.get(s.key)]), ['row', new Column('i32', plain, { nulls: 0 })]]), this.size);
        return t.sort(...keys.map((s, i) => ({ by: col(names[i]), desc: !!s.desc }))).column('row').data;
    }

    group_(level, from, to, path) {
        const key = this.groups[level], c = this.map.get(key), d = c.data, o = this.order, out = [];
        for (let i = from; i < to;) {
            const v = d[o[i]], none = c.isNull(o[i]);
            let k = i + 1;
            while (k < to && (d[o[k]] === v || (none && c.isNull(o[k])))) k++;
            const g = { key, level, value: c.get(o[i]), path: `${path}\u0000${none ? '' : v}`, from: i, to: k, count: k - i };
            if (level + 1 < this.groups.length) g.groups = this.group_(level + 1, i, k, g.path);
            out.push(g);
            i = k;
        }
        return out;
    }

    isOpen(g) { return this.open !== this.turned.has(g.path); }
    /** Opens or closes a group; without one all of them. */
    toggle(g, open) {
        if (!g) { this.open = open; this.turned.clear(); } else if (open === undefined || this.isOpen(g) !== open) { if (!this.turned.delete(g.path)) this.turned.add(g.path); }
        this.lay();
        this.changed('rows');
    }

    // The headings and runs of rows from top to bottom, and the row each begins at.
    lay() {
        this.parts = null;
        if (!this.tree) { this.rowCount = this.order.length; return; }
        const parts = [], tops = [];
        let top = 0;
        const walk = (list) => {
            for (const g of list) {
                parts.push(g); tops.push(top++); g.top = top - 1;
                if (!this.isOpen(g)) continue;
                if (g.groups) walk(g.groups); else { parts.push({ run: g.from, count: g.count }); tops.push(top); top += g.count; }
            }
        };
        walk(this.tree);
        this.parts = parts; this.tops = Float64Array.from(tops); this.rowCount = top;
    }
    part_(row) { let a = 0, b = this.parts.length - 1; while (a < b) { const m = Math.ceil((a + b) / 2); if (this.tops[m] <= row) a = m; else b = m - 1; } return a; }

    group(row) { if (!this.parts || row < 0 || row >= this.rowCount) return null; const p = this.parts[this.part_(row)]; return p.run === undefined ? p : null; }
    /** The place of a row in the data; -1 for a heading. */
    idOf(row) {
        if (row < 0 || row >= this.rowCount) return -1;
        if (!this.parts) return this.order[row];
        const k = this.part_(row), p = this.parts[k];
        return p.run === undefined ? -1 : this.order[p.run + row - this.tops[k]];
    }
    /** Where a row of the data is seen, or -1. */
    rowOf(id) {
        if (!this.inverse) { this.inverse = new Int32Array(this.size).fill(-1); for (let i = 0; i < this.order.length; i++) this.inverse[this.order[i]] = i; }
        const at = this.inverse[id] ?? -1;
        if (at < 0 || !this.parts) return at;
        for (let list = this.tree; list;) {
            const g = list.find((x) => at >= x.from && at < x.to);
            if (!g || !this.isOpen(g)) return -1;
            if (!g.groups) return g.top + 1 + at - g.from;
            list = g.groups;
        }
        return -1;
    }

    // --- values ---
    value(row, key) { const id = this.idOf(row); return id < 0 ? null : this.map.get(key).get(id); }
    at(id, key) { return this.map.get(key).get(id); }

    write(changes) {
        for (const { id, key, value } of changes) {
            const c = this.mine(key, value), d = c.data;
            c._nulls = -1;
            // What was typed is shown with all its digits.
            const said = typeof value === 'number' && this.columns.find((x) => x.key === key), more = said ? decimalsOf([value]) : 0;
            if (said && NUMBERS.has(said.type) && more > (said.decimals || 0)) { said.decimals = more; said.type = 'number'; }
            if (c.type === 'string') d[id] = value === null ? -1 : c.words.code(String(value));
            else if (c.type === 'bool') d[id] = value === null ? 255 : +!!value;
            else if (c.type === 'i32') d[id] = value === null ? -2147483648 : value;
            else d[id] = value === null ? NaN : Number(value);
        }
        this.sums = new Map();
        this.changed('values');
    }
    // Columns are not changed once made: the first edit makes one of the grid's own.
    mine(key, value) {
        let c = this.column_(key);
        const wide = c.type === 'i32' && typeof value === 'number' && (!Number.isInteger(value) || Math.abs(value) > 2147483647);
        if (this.own.has(key) && !wide) return c;
        c = wide ? new Column('f64', c.toFloat64().slice()) : new Column(c.type, c.data.slice(), { dict: c.dict && c.dict.slice(), day: c.day });
        if (c.type === 'string') c.words = new DictBuilder(c.dict);
        this.map.set(key, c); this.own.add(key);
        return c;
    }

    // --- sums ---
    /** The total of a column over a group, or over all that is seen. */
    total(group, key) {
        const kind = this.totals[key];
        if (!kind) return null;
        const name = `${group ? group.path : ''}|${key}|${kind}`;
        if (!this.sums.has(name)) this.sums.set(name, this.reduce(kind, key, group ? group.from : 0, group ? group.to : this.order.length));
        return this.sums.get(name);
    }
    reduce(kind, key, from, to) {
        const c = this.map.get(key), d = c.data, o = this.order;
        let n = 0, s = 0, lo = Infinity, hi = -Infinity;
        if (kind === 'distinct') { const seen = new Set(); for (let i = from; i < to; i++) if (!c.isNull(o[i])) seen.add(d[o[i]]); return seen.size; }
        if (c.type === 'string' && kind !== 'count') return null;
        for (let i = from; i < to; i++) { const r = o[i]; if (c.isNull(r)) continue; const v = d[r]; n++; s += v; if (v < lo) lo = v; if (v > hi) hi = v; }
        if (kind === 'count') return n;
        if (!n) return null;
        const v = kind === 'sum' ? s : kind === 'mean' ? s / n : kind === 'min' ? lo : hi;
        return c.type === 'date' ? (kind === 'sum' ? null : new Date(v)) : v;
    }

    /**
     * How a column's values lie: `{ kind: 'bins', bins: [{ from, to, all, left }], min, max,
     * missing }` for numbers and dates, `{ kind: 'values', values: [{ value, all, left }], missing }`
     * for texts and booleans, the commonest first. `left` counts what the other columns' filters leave.
     */
    distribution(key, n = 24) {
        const c = this.column_(key), d = c.data, others = [...this.filters].filter(([k]) => k !== key).map(([k, f]) => testOf(this.map.get(k), f));
        const passes = others.length ? (i) => others.every((t) => t(i)) : () => true;
        let missing = 0;
        if (c.type === 'string' || c.type === 'bool') {
            const m = c.type === 'bool' ? 2 : c.dict.length, all = new Int32Array(m), left = new Int32Array(m);
            for (let i = 0; i < d.length; i++) { if (c.isNull(i)) { missing++; continue; } all[d[i]]++; if (passes(i)) left[d[i]]++; }
            const values = [];
            for (let i = 0; i < m; i++) if (all[i]) values.push({ value: c.type === 'bool' ? i === 1 : c.dict[i], all: all[i], left: left[i] });
            return { kind: 'values', values: values.sort((a, b) => b.all - a.all), missing };
        }
        let min = Infinity, max = -Infinity, whole = true;
        for (let i = 0; i < d.length; i++) { if (c.isNull(i) || !Number.isFinite(d[i])) { missing++; continue; } if (d[i] < min) min = d[i]; if (d[i] > max) max = d[i]; if (d[i] !== Math.trunc(d[i])) whole = false; }
        if (min > max) return { kind: 'bins', bins: [], min: null, max: null, missing };
        // Whole numbers in a small range have a bin each: 1 and 2 are never joined and 3 left alone.
        const step = whole && c.type !== 'date' ? Math.max(1, Math.ceil((max - min + 1) / n)) : (max - min) / n || 1, m = Math.max(1, whole && c.type !== 'date' ? Math.ceil((max - min + 1) / step) : n);
        const all = new Int32Array(m), left = new Int32Array(m);
        for (let i = 0; i < d.length; i++) { if (c.isNull(i) || !Number.isFinite(d[i])) continue; const b = Math.min(m - 1, Math.floor((d[i] - min) / step)); all[b]++; if (passes(i)) left[b]++; }
        return { kind: 'bins', bins: Array.from(all, (a, i) => ({ from: min + i * step, to: min + (i + 1) * step, all: a, left: left[i] })), min, max, missing, whole: whole && c.type !== 'date' };
    }
}

// --- pages ------------------------------------------------------------------------------------------------

/**
 * Rows asked for a page at a time:
 *
 *   new PagedSource({
 *       columns: [{ key: 'id', type: 'int' }, ...],
 *       page: async ({ from, count, sort, filters }) => ({ rows: [{ id: 1 }, ...], rowCount: 81234 }),
 *       write: async (changes) => {},             // [{ row, key, value }] in what was asked; may be left out
 *       distribution: async (key) => ({ ... }),   // as TableSource's; may be left out
 *   })
 *
 * `rowCount` may be left out of all but the first answer. A page that fails is
 * asked for again when it is next seen, and `failed` says why.
 */
export class PagedSource extends Source {
    constructor({ columns, page, write, distribution, size = 200, keep = 200, rowCount = 0 }) {
        super();
        if (typeof page !== 'function') throw new Error('grid: a paged source needs `page`, a function that answers { rows, rowCount }');
        this.columns = columns.map((c) => (typeof c === 'string' ? { key: c } : c)).map((c) => ({ label: WORDS(c.key), type: 'text', ...c }));
        this.page = page; this.size = size; this.keep = keep; this.rowCount = rowCount; this.sorts = []; this.filters = new Map(); this.failed = null;
        if (write) this.write = (changes) => {
            for (const { id, key, value } of changes) { const p = this.pages.get(Math.floor(id / size)); if (p && p.rows && p.rows[id % size]) p.rows[id % size][key] = value; }
            this.changed('values');
            Promise.resolve(write(changes.map(({ id, key, value }) => ({ row: this.row(id), key, value })))).catch((e) => { this.failed = e; this.reset(); });
        };
        if (distribution) this.distribution = distribution;
        this.reset();
    }
    reset() { this.pages = new Map(); this.turn = (this.turn || 0) + 1; this.ask(0); this.changed('rows'); }
    refresh() { this.reset(); }
    sortBy(sorts) { this.sorts = sorts; this.reset(); }
    filterBy(key, filter) { if (filter) this.filters.set(key, filter); else this.filters.delete(key); this.reset(); }

    row(i) { const p = this.pages.get(Math.floor(i / this.size)); return p && p.rows ? p.rows[i % this.size] : undefined; }
    value(row, key) {
        const k = Math.floor(row / this.size), p = this.pages.get(k);
        if (!p) { this.ask(k); return undefined; }
        // Pages last looked at are kept the longest.
        if (p.rows) p.seen = this.clock = (this.clock || 0) + 1;
        const r = p.rows && p.rows[row % this.size];
        return r ? r[key] ?? null : undefined;
    }
    ask(k) {
        const { turn } = this, p = { rows: null, seen: 0 };
        this.pages.set(k, p);
        p.asked = Promise.resolve().then(() => (this.turn === turn ? this.page({ from: k * this.size, count: this.size, sort: this.sorts, filters: Object.fromEntries(this.filters) }) : null)).then((r) => {
            if (!r || this.turn !== turn) return;
            p.rows = r.rows; p.seen = this.clock = (this.clock || 0) + 1; this.failed = null;
            const n = r.rowCount ?? Math.max(this.rowCount, k * this.size + r.rows.length);
            if (this.pages.size > this.keep) for (const [q] of [...this.pages].filter((x) => x[1].rows).sort((a, b) => a[1].seen - b[1].seen).slice(0, this.pages.size - this.keep)) this.pages.delete(q);
            const grew = n !== this.rowCount;
            this.rowCount = n;
            this.changed(grew ? 'rows' : 'values');
        }).catch((e) => { if (this.turn !== turn) return; this.failed = e; this.pages.delete(k); this.changed('failed'); });
        return p.asked;
    }
    /** Resolves when every page asked for is there. */
    async settled() { for (;;) { const wait = [...this.pages.values()].filter((p) => !p.rows); if (!wait.length) return; await Promise.all(wait.map((p) => p.asked)); } }
}

/** What a grid is given as a source: one as it is, or the table made of it. */
export const sourceOf = (data, columns) => (data && typeof data.value === 'function' && data.columns ? data : new TableSource(data, columns));
export const isNumber = (c) => NUMBERS.has(c.type);
