// lib/frame/reshape.js — tables turned: long to wide and back, one row per span
// of time, rows drawn at random, rows that differ, tables end to end.
// All take and give { columns: a Map of name to Column, n }.

import { Column, DictBuilder, arrayFor, concatColumns, nullFor } from './column.js';
import { addSpan, formatDate, parseSpan, trunc } from './dates.js';
import { noColumn } from './expr.js';
import { gather, groupRows, iota, sortKey, sortPlaces, sortRows } from './keys.js';
import { Random } from './random.js';

const pickColumn = (t, name) => { const c = t.columns.get(name); if (!c) throw noColumn(name, [...t.columns.keys()]); return c; };
export const takeRows = (t, idx, gaps = false) => ({ columns: new Map([...t.columns].map(([k, c]) => [k, c.take(idx, gaps)])), n: idx.length });

/** What a value is called when it becomes a column's name. */
const nameOf = (c, i) => { const v = c.get(i); return v === null ? 'missing' : c.type === 'date' ? formatDate(+v, c.day) : String(v); };

/**
 * A column for each value of `names`, from rows already one for each index and
 * name: `values` spread over them, `index` kept. Cells no row had are missing,
 * or `fill`.
 */
export function spread(t, index, names, values, fill) {
    const rows = groupRows(index.map((k) => pickColumn(t, k)), t.n), nc = pickColumn(t, names), cols = groupRows([nc], t.n);
    const out = new Map(index.map((k) => [k, t.columns.get(k).take(rows.first, false)]));
    const order = sortPlaces(sortKey(nc.take(cols.first, false))) || iota(cols.size);
    const cell = new Int32Array(rows.size * cols.size).fill(-1);
    for (let i = 0; i < t.n; i++) cell[cols.codes[i] * rows.size + rows.codes[i]] = i;
    for (const v of values) for (const c of order) {
        const base = nameOf(nc, cols.first[c]), name = values.length > 1 ? `${v}_${base}` : base;
        let got = pickColumn(t, v).take(cell.subarray(c * rows.size, (c + 1) * rows.size));
        if (fill !== undefined && got.nullCount) got = fillWith(got, fill);
        out.set(out.has(name) ? `${name}_value` : name, got);
    }
    return { columns: out, n: rows.size };
}

/** Missing values as a value of the column's kind. */
export function fillWith(c, value) {
    if (c.type === 'string') { const b = new DictBuilder(c.dict.slice()), k = b.code(String(value)); return new Column('string', c.data.map((x) => (x < 0 ? k : x)), { dict: b.dict, nulls: 0 }); }
    const v = Number(value);
    if (c.type === 'i32' && !Number.isInteger(v)) return fillWith(c.cast('f64'), v);
    const none = nullFor(c.type);
    return new Column(c.type, c.data.map((x) => (x !== x || x === none ? v : x)), { day: c.day });
}

/** Columns laid end to end as two: their name and their value; the others are repeated beside them. */
export function unpivot(t, { columns, keep, names = 'name', values = 'value', dropMissing = false }) {
    const all = [...t.columns.keys()], over = columns || all.filter((k) => !(keep || []).includes(k)), ids = keep || all.filter((k) => !over.includes(k));
    for (const k of [...over, ...ids]) pickColumn(t, k);
    if (!over.length) throw new Error('frame: unpivot: no columns to lay end to end');
    const n = t.n * over.length, at = new Int32Array(n), out = new Map();
    for (let i = 0; i < n; i++) at[i] = i % t.n;
    for (const k of ids) out.set(k, t.columns.get(k).take(at, false));
    const label = new Int32Array(n);
    for (let i = 0; i < n; i++) label[i] = Math.floor(i / t.n);
    out.set(names, new Column('string', label, { dict: [...over], nulls: 0 }));
    const v = concatColumns(over.map((k) => t.columns.get(k)));
    out.set(values, v);
    const r = { columns: out, n };
    if (!dropMissing || !v.nullCount) return r;
    return takeRows(r, iota(n).filter((i) => !v.isNull(i)));
}

/** Rows put in for the spans of time that have none, from each group's first to its last. */
export function fillGaps(t, time, every, by, fill) {
    const span = parseSpan(every), g = groupRows(by.map((k) => pickColumn(t, k)), t.n), tc = pickColumn(t, time), order = sortRows([{ v: tc.data }], t.n), { start, rows } = gather(g.codes, g.size, order), at = [], when = [], group = [];
    for (let p = 0; p < g.size; p++) {
        let next = NaN;
        for (let i = start[p]; i < start[p + 1]; i++) {
            const x = tc.data[rows[i]];
            if (x !== x) continue;
            while (next < x) { at.push(-1); when.push(next); group.push(g.first[p]); next = trunc(addSpan(next, span), span); if (at.length > 2e7) throw new Error(`frame: more than 20 million spans of ${every} between the first and last ${time}`); }
            at.push(rows[i]); when.push(x); group.push(g.first[p]);
            next = trunc(addSpan(x, span), span);
        }
    }
    const idx = Int32Array.from(at), n = idx.length, out = new Map(), ends = Int32Array.from(group);
    for (const [k, c] of t.columns) {
        if (k === time) { out.set(k, new Column('date', Float64Array.from(when), { day: tc.day, nulls: 0 })); continue; }
        if (by.includes(k)) { out.set(k, c.take(ends, false)); continue; }
        let v = c.take(idx);
        if (v.nullCount && fill !== null && fill !== undefined && fill !== 'missing') v = fillAlong(v, ends, when, fill, idx);
        out.set(k, v);
    }
    return { columns: out, n };
}

/** The cells of rows put in, from the rows about them: 'ffill', 'bfill', 'interpolate', or a value. */
function fillAlong(c, ends, when, how, idx) {
    // A number is no text and no date.
    if (typeof how === 'number' && (c.type === 'string' || c.type === 'date')) return c;
    if (!['ffill', 'bfill', 'interpolate'].includes(how)) { const n = c.length, f = fillWith(c, how), out = arrayFor(f.type, n), none = nullFor(f.type); for (let i = 0; i < n; i++) out[i] = idx[i] < 0 || !c.isNull(i) ? f.data[i] : none; return new Column(f.type, out, { dict: f.dict, day: f.day }); }
    const n = c.length, before = new Int32Array(n), after = new Int32Array(n);
    for (let i = 0, last = -1; i < n; i++) { if (i && ends[i] !== ends[i - 1]) last = -1; if (!c.isNull(i)) last = i; before[i] = last; }
    for (let i = n - 1, next = -1; i >= 0; i--) { if (i < n - 1 && ends[i] !== ends[i + 1]) next = -1; if (!c.isNull(i)) next = i; after[i] = next; }
    if (how !== 'interpolate' || c.type === 'string' || c.type === 'bool') return c.take(how === 'bfill' ? after : before);
    const v = c.toFloat64(), out = new Float64Array(n);
    for (let i = 0; i < n; i++) { const a = before[i], b = after[i]; out[i] = a === i ? v[i] : a < 0 || b < 0 ? NaN : v[a] + ((v[b] - v[a]) * (when[i] - when[a])) / (when[b] - when[a]); }
    return new Column(c.type === 'date' ? 'date' : 'f64', out);
}

/** Rows drawn at random, in the order they stand (drawn with `replace`, as they come). `by` draws as many from each group. */
export function sampleRows(t, { n, fraction, seed = 1, replace = false, by = [] }) {
    if ((n === undefined) === (fraction === undefined)) throw new Error('frame: sample: give n or fraction');
    const r = new Random(seed), picked = [], names = typeof by === 'string' ? [by] : by;
    const draw = (from, to, row) => {
        const size = to - from, want = n !== undefined ? n : Math.round(fraction * size);
        if (replace) { if (size) for (let i = 0; i < want; i++) picked.push(row(from + r.int(size))); return; }
        // Each row taken with the chance that fills what is still wanted: a pass, and the order stays.
        let left = Math.min(want, size);
        for (let i = from; left > 0; i++) if (r.uniform() * (to - i) < left) { picked.push(row(i)); left--; }
    };
    if (!names.length) draw(0, t.n, (i) => i);
    else { const g = groupRows(names.map((k) => pickColumn(t, k)), t.n), { start, rows } = gather(g.codes, g.size); for (let p = 0; p < g.size; p++) draw(start[p], start[p + 1], (i) => rows[i]); if (!replace) picked.sort((a, b) => a - b); }
    return takeRows(t, Int32Array.from(picked));
}

/** The first row of each that are alike in `on` (in every column without it). */
export function distinctRows(t, on) {
    const g = groupRows((on || [...t.columns.keys()]).map((k) => pickColumn(t, k)), t.n);
    return g.size === t.n ? t : takeRows(t, g.first);
}

/** Tables one under another, columns matched by name; one a table lacks is missing in its rows. */
export function stackTables(tables) {
    const names = new Set(), out = new Map();
    for (const t of tables) for (const k of t.columns.keys()) names.add(k);
    for (const k of names) out.set(k, concatColumns(tables.filter((t) => t.n).map((t) => t.columns.get(k) || { missing: t.n })));
    return { columns: out, n: tables.reduce((s, t) => s + t.n, 0) };
}
