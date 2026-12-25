// lib/frame/table.js — tables and the queries made of them.
//
// Every verb gives a Query: a source and steps, not yet done. Reading anything
// of it (rows, a column, how many) carries it out once and keeps the answer, so
// a Query can be used wherever a Table can. lib/figure takes either as it is.

import { numberColumn } from './bytes.js';
import { BOOL_NULL, Column, fromBigInts, isTyped } from './column.js';
import { formatDate, parseSpan } from './dates.js';
import { Expr, columnsOf, expr, noColumn, show } from './expr.js';
import { explain, namesAfter, plan, run } from './execute.js';
import { JOINS, keyPairs } from './join.js';
import { profile } from './profile.js';

const list = (x) => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]);
const isGiven = (x) => x instanceof Column || isTyped(x) || Array.isArray(x);

/** 'price desc', '-price', { by, desc } or an expression as { e, desc }. */
function sortKeyOf(k) {
    if (k && typeof k === 'object' && !(k instanceof Expr) && k.by !== undefined) return { e: expr(k.by), desc: !!k.desc };
    if (typeof k !== 'string') return { e: expr(k), desc: false };
    const m = /^(.*\S)\s+(asc|desc)$/i.exec(k);
    if (m) return { e: named(m[1]), desc: m[2].toLowerCase() === 'desc' };
    return /^-[\p{L}_`]/u.test(k) ? { e: named(k.slice(1)), desc: true } : { e: named(k), desc: false };
}
/** A name as it stands when it has only spaces to trip on ("Unit Price"), else an expression. */
const named = (s) => (/^[\p{L}_$][\p{L}\p{N}_$. ]*$/u.test(s) && s.includes(' ') && !/\s(and|or|in|is|like|not|between)\s/i.test(s) ? { op: 'col', name: s } : expr(s));
/** 'city', ['city', 'year'] or { year: 'year(day)' } as [name, expression]. */
const keysOf = (keys) => keys.flatMap((k) => (typeof k === 'string' ? [[bare(k), named(k)]] : k instanceof Expr ? [[bare(show(k.node)), k.node]] : Object.entries(k).map(([n, e]) => [n, expr(e)])));
const bare = (s) => s.replace(/^`|`$/g, '');

/** What tables and queries have alike. */
export class Frame {
    // --- verbs ---------------------------------------------------------------------------

    /** Rows for which an expression is true (a missing answer is not), or a function of the row and its place. */
    filter(...tests) { return tests.reduce((q, t) => (typeof t === 'function' ? q.then_({ kind: 'rows', f: t }) : q.then_({ kind: 'filter', expr: expr(t) })), this); }

    /** Adds or replaces columns: { total: 'price * qty' }; a function of the row, or a list of values, will do too. Later ones see earlier ones. */
    derive(columns) {
        let q = this, exprs = [];
        const flush = () => { if (exprs.length) q = q.then_({ kind: 'derive', exprs }); exprs = []; };
        for (const [name, v] of Object.entries(columns)) {
            if (typeof v === 'function') { flush(); q = q.then_({ kind: 'apply', name, f: v }); } else if (isGiven(v)) { flush(); q = q.then_({ kind: 'attach', name, column: Column.from(v) }); } else exprs.push([name, expr(v)]);
        }
        flush();
        return q;
    }

    /** Only these columns, in this order; { new: 'old' } renames, { new: 'an + expression' } computes. */
    select(...columns) {
        const pairs = [], made = {};
        for (const c of columns.flat()) {
            if (typeof c === 'string') { pairs.push([bare(c), bare(c)]); continue; }
            for (const [to, e] of Object.entries(c)) { const n = typeof e === 'string' && this.names && this.names.includes(e) ? { op: 'col', name: e } : expr(e); if (n.op === 'col') pairs.push([to, n.name]); else { made['=' + to] = new Expr(n); pairs.push([to, '=' + to]); } }
        }
        return (Object.keys(made).length ? this.derive(made) : this).then_({ kind: 'select', pairs });
    }
    drop(...columns) { const out = new Set(columns.flat()); for (const c of out) this.need_(c); return this.then_({ kind: 'select', pairs: this.sure_().filter((k) => !out.has(k)).map((k) => [k, k]) }); }
    /** rename({ old: 'new' }). */
    rename(map) { for (const k in map) this.need_(k); return this.then_({ kind: 'select', pairs: this.sure_().map((k) => [map[k] ?? k, k]) }); }

    /** groupBy('city', { year: 'year(day)' }).agg({ n: 'count()', mean: 'mean(price)', perUnit: 'sum(price) / sum(qty)' }) */
    groupBy(...keys) { return new Grouped(this, keysOf(keys.flat())); }
    /** Every row summed up in one. */
    agg(aggs) { return new Grouped(this, []).agg(aggs); }
    /** How many rows there are of each. */
    countBy(...keys) { return this.groupBy(...keys).agg({ n: 'count()' }).sort('n desc'); }

    /**
     * Columns whose rows look at others: window({ before: 'lag(price)', share:
     * 'price / sum(price)', week: "rolling_mean(price, '7d')" }, { by: 'city', order: 'day' }).
     */
    window(columns, { by, order } = {}) { return this.then_({ kind: 'window', specs: Object.entries(columns).map(([k, e]) => [k, expr(e)]), by: keysOf(list(by)).map((k) => k[1]), order: list(order).map(sortKeyOf) }); }

    /** sort('city', 'price desc'); missing values come last either way. */
    sort(...keys) { return this.then_({ kind: 'sort', keys: keys.flat().map(sortKeyOf) }); }
    /** Rows from `from` up to `to`; negative counts from the end. */
    slice(from, to) { return this.then_({ kind: 'slice', from, to }); }
    head(n = 10) { return this.slice(0, n); }
    tail(n = 10) { return this.slice(-n); }
    /** The first row of each that are alike in these columns, or in all. */
    distinct(...on) { return this.then_({ kind: 'distinct', on: on.length ? on.flat() : null }); }
    /** sample({ n } or { fraction }, with seed, replace, by). */
    sample(options) { return this.then_({ kind: 'sample', options: typeof options === 'number' ? { n: options } : options }); }

    /**
     * join(other, { on: 'id' | ['a', 'b'] | { left: 'right' }, how: 'inner' | 'left' | 'right' |
     * 'outer' | 'semi' | 'anti' | 'cross' | 'asof', suffix, validate: 'many-to-one' });
     * asof also takes by, direction and tolerance. `notes.joins` of the answer says what matched.
     */
    join(other, options = {}) {
        if (typeof options === 'string' || Array.isArray(options)) options = { on: options };
        const how = options.how || 'inner';
        if (!JOINS.includes(how)) throw new Error(`frame: no join "${how}"; there are ${JOINS.join(', ')}`);
        const right = frame(other), on = keyPairs(options.on), by = how === 'asof' ? keyPairs(options.by) : [];
        for (const [a, b] of [...on, ...by]) { this.need_(a); right.need_(b); }
        return this.then_({ kind: 'join', right, on, by, suffix: options.suffix || '_right', options: { ...options, how } });
    }

    /** A column for each value of `columns`: pivot({ index: 'city', columns: 'year', values: 'sales', agg: 'sum', fill: 0 }). */
    pivot({ index, columns, values, agg = 'sum', fill }) { for (const k of [...list(index), columns, ...list(values)]) this.need_(k); return this.then_({ kind: 'pivot', index: list(index), columns, values: list(values), agg, fill }); }
    /** Columns end to end as name and value: unpivot({ keep: 'id' }) or unpivot({ columns: ['q1', 'q2'], names: 'quarter', values: 'sales' }). */
    unpivot(options = {}) { return this.then_({ kind: 'unpivot', options: { ...options, columns: options.columns && list(options.columns), keep: options.keep && list(options.keep) } }); }

    /**
     * A row per span of time: resample({ time: 'day', every: '1w', by: 'city', agg: { sales: 'sum(sales)' }, fill: 0 }).
     * With `fill` ('missing', a value, 'ffill', 'bfill', 'interpolate') the spans without rows are put in.
     */
    resample({ time, every, by, agg, fill }) {
        parseSpan(every);
        const ks = list(by), q = this.groupBy(...ks, { [time]: new Expr({ op: 'call', fn: 'date_trunc', args: [{ op: 'col', name: time }, { op: 'lit', value: every }] }) }).agg(agg).sort(...ks, time);
        return fill === undefined ? q : q.then_({ kind: 'gaps', time, every, by: ks, fill });
    }

    /** This one's rows, then those of the others; columns are matched by name. */
    concat(...others) { return this.then_({ kind: 'stack', tables: others.flat().map(frame) }); }
    /** Rows with nothing missing in these columns, or in any. */
    dropMissing(...columns) { const names = columns.length ? columns.flat() : this.sure_(); return this.filter(...names.map((name) => new Expr({ op: 'not', a: { op: 'call', fn: 'is_null', args: [{ op: 'col', name }] } }))); }
    /** fillMissing({ qty: 0, city: 'unknown' }). */
    fillMissing(values) { return this.derive(Object.fromEntries(Object.entries(values).map(([k, v]) => [k, new Expr({ op: 'call', fn: 'coalesce', args: [{ op: 'col', name: k }, v instanceof Expr ? v.node : v instanceof Date ? { op: 'lit', value: +v, date: true } : { op: 'lit', value: v }] })]))); }
    /** Columns as other types: cast({ zip: 'string', when: 'date' }); what cannot be read becomes missing. */
    cast(types) { const t = this.table(); return new Table(new Map([...t.columns].map(([k, c]) => [k, types[k] ? c.cast(types[k]) : c])), t.rowCount, t.notes); }

    // --- reading ---------------------------------------------------------------------------

    get rowCount() { return this.table().size_; }
    get columns() { return this.table().map_; }
    /** [{ name, type }] */
    get schema() { return [...this.columns].map(([name, c]) => ({ name, type: c.type })); }
    column(name) { const c = this.columns.get(name); if (!c) throw noColumn(name, [...this.columns.keys()]); return c; }
    /** A column's values as lib/figure and other code want them: typed arrays for numbers, NaN where missing; arrays of texts, booleans and Dates. */
    columnArray(name) { return this.column(name).toView(); }
    get(i, name) { return this.column(name).get(i); }
    row(i) { const o = {}; for (const [k, c] of this.columns) o[k] = c.get(i); return o; }
    /** All rows as objects, or the first `n`. */
    rows(n = Infinity) { const m = Math.min(n, this.rowCount), out = new Array(m); for (let i = 0; i < m; i++) out[i] = this.row(i); return out; }
    *[Symbol.iterator]() { for (let i = 0; i < this.rowCount; i++) yield this.row(i); }
    toJSON() { return this.rows(); }

    /** What to know before trusting these data (profile.js): `{ rows, columns, warnings, text }`. */
    profile(options) { return profile(this.table(), options); }

    /** The first rows laid out as text. */
    text(n = 10, width = 28) {
        const t = this.table(), names = [...t.columns.keys()], m = Math.min(n, t.rowCount), cut = (s) => (s.length > width ? s.slice(0, width - 1) + '…' : s);
        const cell = (c, i) => { const v = c.get(i); if (v === null) return '·'; if (c.type === 'date') return formatDate(+v, c.day); if (typeof v !== 'number' || Number.isInteger(v)) return cut(String(v)); return Math.abs(v) >= 1e6 || Math.abs(v) < 1e-4 ? v.toExponential(4) : String(Number(v.toPrecision(7))); };
        const cols = names.map((k) => { const c = t.columns.get(k), body = [cut(k), c.type]; for (let i = 0; i < m; i++) body.push(cell(c, i)); const w = Math.max(...body.map((s) => s.length)), left = c.type === 'string' || c.type === 'date'; return body.map((s) => (left ? s.padEnd(w) : s.padStart(w))); });
        const lines = Array.from({ length: m + 2 }, (_, i) => cols.map((c) => c[i]).join('  ').trimEnd());
        return `${lines.join('\n')}\n${t.rowCount} rows, ${names.length} columns`;
    }
    toString() { return this.text(); }

    // --- inside ---------------------------------------------------------------------------

    /** One more step, its columns looked for at once where the names are known. */
    then_(op) {
        const names = this.names;
        if (names) {
            const seen = new Set(names), check = (e) => { if (e && e.op) for (const c of columnsOf(e)) if (!seen.has(c)) throw noColumn(c, [...seen]); };
            if (op.kind === 'filter') check(op.expr);
            else if (op.kind === 'derive') for (const [k, e] of op.exprs) { check(e); seen.add(k); }
            else if (op.kind === 'select') op.pairs.forEach((p) => check({ op: 'col', name: p[1] }));
            else if (op.kind === 'group') { op.keys.forEach((k) => check(k[1])); op.aggs.forEach((a) => check(a[1])); }
            else if (op.kind === 'window') { op.by.forEach(check); op.order.forEach((o) => check(o.e)); for (const [k, e] of op.specs) { check(e); seen.add(k); } }
            else if (op.kind === 'sort') op.keys.forEach((k) => check(k.e));
            else if (op.kind === 'distinct' && op.on) op.on.forEach((k) => check({ op: 'col', name: k }));
        }
        return new Query(this.source_, [...this.ops_, op], namesAfter(op, names));
    }
    need_(name) { const names = this.names; if (names && !names.includes(name)) throw noColumn(name, names); }
    /** The names, carrying the query out if there is no other way to know them. */
    sure_() { return this.names || [...this.columns.keys()]; }
}

/** Columns held in memory. `notes` say where they came from and what was made of them. */
export class Table extends Frame {
    constructor(columns = new Map(), n, notes = {}) {
        super();
        const map = columns instanceof Map ? columns : new Map(Object.entries(columns).map(([k, v]) => [k, Column.from(v)]));
        this.map_ = map; this.size_ = n ?? (map.size ? map.values().next().value.length : 0); this.notes = notes;
        for (const [k, c] of map) if (c.length !== this.size_) throw new Error(`frame: column "${k}" has ${c.length} values, and the table ${this.size_} rows`);
    }
    get names() { return [...this.map_.keys()]; }
    get source_() { return { names: this.names, load: () => this, title: `a table of ${this.size_} rows` }; }
    get ops_() { return []; }
    table() { return this; }
}

/** A source and the steps to be done to it. */
export class Query extends Frame {
    constructor(source, ops, names) { super(); this.source_ = source; this.ops_ = ops; this.names_ = names; this.done_ = null; }
    get names() { return this.done_ ? this.done_.names : this.names_; }
    get notes() { return this.table().notes; }

    /** Carries the steps out, once. `need` (a Set) asks for only some columns, and is not kept. */
    table(need = null) {
        if (this.done_) return this.done_;
        const s = this.begin_(need);
        return this.end_(s, run(s.ops, s.from, s.notes, made));
    }

    /** The same without holding up the page: `await q.collect({ workers: 6 })`. */
    async collect({ workers = Math.max(1, Math.min(8, (globalThis.navigator?.hardwareConcurrency || 4) - 1)), need = null } = {}) {
        if (this.done_) return this.done_;
        const { runParallel } = await import('./parallel.js'), s = this.begin_(need);
        return this.end_(s, await runParallel(s.ops, s.from, s.notes, made, workers));
    }
    begin_(need) {
        const some = need && this.names_, ops = some ? [...this.ops_, { kind: 'select', pairs: this.names_.filter((k) => need.has(k)).map((k) => [k, k]) }] : this.ops_;
        const p = plan(ops, this.source_.names), from = this.source_.load(p.need);
        return { ops: p.ops, from: only(from, p.need), notes: { ...from.notes }, all: !some };
    }
    end_({ notes, all }, r) { const t = new Table(r.columns, r.n, notes); if (all) this.done_ = t; return t; }

    /** The plan in words: what is read, what is done, and which steps share a loop. */
    explain() { return explain(this.ops_, this.source_.names, this.source_.title); }
}
const made = (columns, n) => new Table(columns, n);
const only = (t, need) => ({ columns: need ? new Map([...t.columns].filter(([k]) => need.has(k))) : t.columns, n: t.rowCount });

class Grouped {
    constructor(from, keys) { this.from = from; this.keys = keys; }
    /** { name: 'mean(price)' }: aggregates, sums of them, or a function given each group as a table. */
    agg(aggs) { return this.from.then_({ kind: 'group', keys: this.keys, aggs: Object.entries(aggs).map(([k, e]) => [k, typeof e === 'function' ? e : expr(e)]) }); }
    count() { return this.agg({ n: 'count()' }); }
}

/** A column as bro.table's columnData() gives it: typed values, and beside them which are missing. */
function ofBroTable(type, { values, missing, names }) {
    // The code of a missing text is all ones, which read with a sign is -1.
    if (names) return new Column('string', new Int32Array(values.buffer, values.byteOffset, values.length), { dict: names });
    if (type === 'date' || type === 'timestamp') return new Column('date', values, { day: type === 'date' });
    if (type === 'f64' || type === 'f32') return new Column(type, values);
    if (type === 'bool') { if (missing) for (let i = 0; i < values.length; i++) if (missing[i]) values[i] = BOOL_NULL; return new Column('bool', values); }
    if (type === 'i64' || type === 'u64') return fromBigInts(values, missing);
    return numberColumn(Float64Array.from(values), missing);
}

/**
 * Anything with rows as a Table or Query: rows as objects, `{ name: values }`,
 * a Map of the same (an object puts names like 2024 before all others), a Table, a bro.table or a snapshot of one, a bro.geo layer.
 */
export function frame(data, types = {}) {
    if (data instanceof Frame) return data;
    if (data === null || typeof data !== 'object') throw new Error('frame: a table is made of rows, of { name: values }, or of a bro.table');
    if (typeof data.columnData === 'function') return new Table(new Map(data.schema.map((c) => [c.name, Column.from(ofBroTable(c.type, data.columnData(c.name)), types[c.name])])), data.rowCount);
    if (typeof data.column === 'function' && typeof data.toGeoJSON === 'function') return new Table(new Map(data.columns.map((c) => [c.name, Column.from(data.column(c.name), types[c.name])])), data.length);
    if (Array.isArray(data)) {
        if (data.length && isTyped(data[0])) throw new Error('frame: a list of typed arrays has no names; give { name: values }');
        const names = new Set();
        for (const r of data) for (const k in r) names.add(k);
        return new Table(new Map([...names].map((k) => [k, Column.from(data.map((r) => (r === null || r === undefined ? null : r[k])), types[k])])), data.length);
    }
    return new Table(new Map([...(data instanceof Map ? data : Object.entries(data))].map(([k, v]) => [k, Column.from(v, types[k])])));
}
