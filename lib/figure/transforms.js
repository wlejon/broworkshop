// lib/figure/transforms.js — tables from tables: group, bin, stack, window,
// normalize, sort, filter, derive, fold. Each takes data of any shape
// (data.js) and gives a Table, which a figure, a mark or the next one takes.
//
//   bin(rows, { x: 'age', by: 'sex' })                 x0, x1, count, sex
//   group(rows, 'city', { mean: ['mean', 'rent'] })    city, mean
//   window(rows, { avg: ['mean', 'close'] }, { size: 7, order: 'date' })

import { Table, channel, extent, groupBy, pick, reducer, sorted, quantile, toTable } from "./data.js";
import { floorTime, localZone, nextTime, stepFor } from "./time.js";
import { natural, tickStep, transformOf } from "./scales.js";

const table = (n, cols) => new Table(n, Object.keys(cols), (k) => cols[k]);
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** Rows as plain objects, from any data. */
export function rows(data) { const t = toTable(data); return Array.from({ length: t.n }, (_, i) => t.row(i)); }

/** The rows a function of (row, i) says yes to. */
export function filter(data, test) {
    const t = toTable(data), idx = [];
    for (let i = 0; i < t.n; i++) if (test(t.row(i), i)) idx.push(i);
    return t.take(idx);
}

/** New columns beside the old: `derive(d, { ratio: (r) => r.a / r.b })`. */
export function derive(data, cols) {
    const t = toTable(data), made = {};
    for (const k in cols) made[k] = Array.isArray(cols[k]) ? cols[k] : Array.from({ length: t.n }, (_, i) => cols[k](t.row(i), i));
    const out = new Table(t.n, [...new Set([...t.names, ...Object.keys(made)])], (k) => made[k] || t.column(k));
    out.source = t.source;
    out.days = t.days && new Set([...t.days].filter((k) => !made[k]));
    return out;
}

/** Sorted by a column or a function of the row; '-name' is falling. */
export function sort(data, by) {
    const t = toTable(data), down = typeof by === 'string' && by[0] === '-' && !t.has(by);
    const v = channel(t, down ? by.slice(1) : by, true).values, idx = Array.from({ length: t.n }, (_, i) => i);
    const sign = down ? -1 : 1, none = (x) => x == null || x !== x;
    idx.sort((a, b) => (none(v[a]) || none(v[b]) ? none(v[a]) - none(v[b]) : sign * natural(v[a], v[b])) || a - b);
    return t.take(idx);
}

/**
 * One row for each distinct value of `by` (a column, or several), with a
 * column for each of `out`: `{ name: [reducer, column] }`, 'count', or a
 * function of the group's Table. A bro.table with only count, sum, min, max
 * and mean is grouped by its own compiled query.
 */
export function group(data, by, out = { count: 'count' }) {
    const keys = list(by), src = data && typeof data.columnArray === 'function' && typeof data.query === 'function' ? data : null;
    const AGG = { sum: 'sum', min: 'min', max: 'max', mean: 'avg' };
    const plain = Object.values(out).every((r) => r === 'count' || (Array.isArray(r) && AGG[r[0]] && typeof r[1] === 'string'));
    if (src && plain && keys.length && keys.every((k) => typeof k === 'string')) {
        const q = bro.table, agg = {};
        for (const k in out) agg[k] = out[k] === 'count' ? q.count() : q[AGG[out[k][0]]](out[k][1]);
        return toTable(src.query().groupBy(...keys).agg(agg).toArray());
    }
    const t = toTable(data), chans = keys.map((k) => channel(t, k)), cols = {};
    const groups = [...groupBy(t.n, ...chans.map((c) => c.values)).values()];
    keys.forEach((k, j) => {
        const v = pick(chans[j].values, groups.map((g) => g[0]));
        cols[typeof k === 'string' ? k : 'key' + (j || '')] = chans[j].kind === 'time' ? Array.from(v, (ms) => new Date(ms)) : v;
    });
    for (const k in out) {
        const r = out[k];
        if (typeof r === 'function') { cols[k] = groups.map((g) => r(t.take(g))); continue; }
        const [name, ref] = Array.isArray(r) ? r : [r, null];
        const f = reducer(name), v = ref == null ? null : channel(t, ref).values;
        cols[k] = Float64Array.from(groups, (g) => (v ? f(pick(v, g)) : g.length));
    }
    const made = table(groups.length, cols);
    made.days = new Set(keys.filter((k, j) => typeof k === 'string' && chans[j].dayOnly));
    return made;
}

/** Wide to long: the named columns become rows of `key` and `value`, the others repeated. */
export function fold(data, names, { key = 'key', value = 'value' } = {}) {
    const t = toTable(data), k = names.length, rest = t.names.filter((c) => !names.includes(c)), cols = {};
    for (const c of rest) { const v = t.column(c); cols[c] = Array.from({ length: t.n * k }, (_, i) => v[Math.floor(i / k)]); }
    const vs = names.map((c) => t.column(c));
    cols[key] = Array.from({ length: t.n * k }, (_, i) => names[i % k]);
    cols[value] = Array.from({ length: t.n * k }, (_, i) => vs[i % k][Math.floor(i / k)]);
    const out = table(t.n * k, cols);
    out.days = t.days && new Set([...t.days].filter((c) => rest.includes(c)));
    return out;
}

// --- bins -----------------------------------------------------------------------------

/**
 * Edges for a channel's values: `bins` is about how many, 'auto'
 * (Freedman-Diaconis, 5 to 80), or the edges; `width` is a bin's width, or
 * for times a unit ('day', 'week', 'month', 'year', 'h'). `scale` bins evenly
 * on a log or other axis.
 */
export function edges(ch, { bins = 'auto', width, domain, zone, scale, constant, exponent } = {}) {
    if (Array.isArray(bins)) return Float64Array.from(bins, Number);
    const ext = domain ? domain.map(Number) : extent(scale === 'log' ? Array.from(ch.values).filter((v) => v > 0) : ch.values);
    if (!ext) return Float64Array.from([0, 1]);
    let [lo, hi] = ext, n = bins;
    if (bins === 'auto') {
        const s = sorted(ch.values), h = (2 * (quantile(s, 0.75) - quantile(s, 0.25))) / Math.cbrt(s.length || 1);
        n = Math.max(5, Math.min(80, h > 0 && !scale ? Math.ceil((hi - lo) / h) : Math.ceil(Math.log2(s.length + 1)) + 1));
    }
    const out = [];
    if (ch.kind === 'time') {
        const z = zone || (ch.dayOnly ? 'UTC' : localZone());
        const [unit, every] = typeof width === 'string' ? [width, 1] : stepFor(lo, Math.max(hi, lo + 1), n);
        let e = floorTime(lo, unit, z, every);
        out.push(e);
        while (e <= hi && out.length < 5000) out.push(e = nextTime(e, unit, z, every));
        return Float64Array.from(out);
    }
    if (scale && scale !== 'linear') {
        const t = transformOf(scale, { constant, exponent }), a = t.fwd(lo), b = t.fwd(hi);
        return Float64Array.from({ length: n + 1 }, (_, i) => t.inv(a + ((b - a) * i) / n));
    }
    if (lo === hi) { lo -= 0.5; hi += 0.5; }
    const w = width || (domain ? (hi - lo) / n : tickStep(lo, hi, n)), k0 = domain ? 0 : Math.floor(lo / w + 1e-9), base = domain ? lo : 0;
    const count = Math.max(1, Math.min(5000, Math.ceil((hi - base) / w - k0 - 1e-9)));
    for (let i = 0; i <= count; i++) out.push(Number((base + (k0 + i) * w).toPrecision(12)));
    // The top edge belongs to the last bin; a value on it needs no bin of its own.
    return Float64Array.from(out);
}

/** The bin of each value, -1 outside. Even edges are found by arithmetic. */
export function binOf(values, e) {
    const n = e.length - 1, out = new Int32Array(values.length), lo = e[0], hi = e[n], w = (hi - lo) / n;
    let even = true;
    for (let i = 1; i <= n && even; i++) even = Math.abs(e[i] - lo - i * w) < 1e-6 * w;
    for (let i = 0; i < values.length; i++) {
        const v = values[i];
        if (!(v >= lo && v <= hi)) { out[i] = -1; continue; }
        let k;
        if (even) { k = Math.min(n - 1, Math.floor((v - lo) / w)); if (v < e[k]) k--; else if (k < n - 1 && v >= e[k + 1]) k++; } else {
            let a = 0, b = n;
            while (b - a > 1) { const m = (a + b) >> 1; if (e[m] <= v) a = m; else b = m; }
            k = a;
        }
        out[i] = k;
    }
    return out;
}

/** Counts of `x` in bins: x0, x1, x (the middle), count, share, density, and `by`'s columns. */
export function bin(data, { x, by, weight, ...o }) {
    const t = toTable(data), ch = channel(t, x, true), e = edges(ch, o), k = binOf(ch.values, e), n = e.length - 1;
    const keys = list(by), chans = keys.map((c) => channel(t, c)), w = weight == null ? null : channel(t, weight).values;
    const cols = { x0: [], x1: [], x: [], count: [], share: [], density: [] };
    for (const c of keys) cols[c] = [];
    for (const g of groupBy(t.n, ...chans.map((c) => c.values)).values()) {
        const c = new Float64Array(n);
        let all = 0;
        for (const i of g) if (k[i] >= 0) { const a = w ? w[i] : 1; c[k[i]] += a; all += a; }
        for (let i = 0; i < n; i++) {
            cols.x0.push(e[i]); cols.x1.push(e[i + 1]); cols.x.push((e[i] + e[i + 1]) / 2);
            cols.count.push(c[i]); cols.share.push(all ? c[i] / all : 0); cols.density.push(all ? c[i] / all / (e[i + 1] - e[i]) : 0);
            keys.forEach((name, j) => cols[name].push(chans[j].values[g[0]]));
        }
    }
    if (ch.kind === 'time') for (const c of ['x0', 'x1', 'x']) cols[c] = cols[c].map((v) => new Date(v));
    return table(cols.count.length, cols);
}

// --- stacks ---------------------------------------------------------------------------

/**
 * Each value on top of those before it at the same place: `[y1, y2]` as
 * Float64Arrays. `offset`: 'zero' (below zero stacks down), 'normalize' (to
 * 1), 'center', 'wiggle' (a stream's: least slope). `order` of the series:
 * 'given', 'sum' (largest first), 'inside-out'. `names` gives the order the
 * series have when these values are only some of them.
 */
export function stackValues(place, series, values, { offset = 'zero', order = 'given', names: first = [] } = {}) {
    const n = values.length, y1 = new Float64Array(n), y2 = new Float64Array(n);
    const at = groupBy(n, place), names = [...new Set([...first, ...(series || [null])])];
    const sums = new Map(names.map((s) => [s, 0]));
    for (let i = 0; i < n; i++) { const s = series ? series[i] : null; sums.set(s, sums.get(s) + (values[i] || 0)); }
    let ranked = names;
    if (order === 'sum' || order === 'inside-out') ranked = names.slice().sort((a, b) => sums.get(b) - sums.get(a));
    if (order === 'inside-out') {
        const up = [], down = [];
        let a = 0, b = 0;
        for (const s of ranked) if (a <= b) { up.push(s); a += sums.get(s); } else { down.push(s); b += sums.get(s); }
        ranked = [...down.reverse(), ...up];
    }
    const rank = new Map(ranked.map((s, i) => [s, i]));
    let places = [...at.keys()];
    if (offset === 'wiggle') places = places.sort(natural);
    let base = 0, before = null;
    for (const p of places) {
        const idx = Array.from(at.get(p)).sort((a, b) => (series ? rank.get(series[a]) - rank.get(series[b]) : a - b));
        let total = 0;
        for (const i of idx) total += Math.abs(values[i] || 0);
        let up = 0, down = 0;
        if (offset === 'center') up = -total / 2;
        if (offset === 'wiggle') {
            const now = new Map(idx.map((i) => [series ? series[i] : null, values[i] || 0]));
            if (!before) base = -total / 2;
            else if (total) {
                let s1 = 0, below = 0;
                for (const s of ranked) { const v = now.get(s) || 0, d = v - (before.get(s) || 0); s1 += (below + d / 2) * v; below += d; }
                base -= s1 / total;
            }
            before = now; up = base;
        }
        for (const i of idx) {
            const v = (values[i] || 0) / (offset === 'normalize' && total ? total : 1);
            if (v < 0 && (offset === 'zero' || offset === 'normalize')) { y1[i] = down; down += v; y2[i] = down; } else { y1[i] = up; up += v; y2[i] = up; }
        }
    }
    return [y1, y2];
}

/** The data with columns y1 and y2, each row stacked on those before it at its `x`. */
export function stack(data, { x, y, by, ...o }) {
    const t = toTable(data), [y1, y2] = stackValues(channel(t, x).values, by == null ? null : channel(t, by).values, channel(t, y).values, o);
    return derive(t, { y1: Array.from(y1), y2: Array.from(y2) });
}

// --- along and across ------------------------------------------------------------------

/**
 * New columns from each row's neighbours: `{ name: [reducer, column] }` over
 * `size` rows ending at it (`anchor` 'end', 'middle' or 'start'), or
 * 'cumsum', 'delta', 'change' (as a share), 'rank', 'lag' of a column. In
 * `order`, within `by`. Rows without a full window have NaN unless `partial`.
 */
export function window(data, cols, { size = 7, order, by, anchor = 'end', partial = false } = {}) {
    const t = order == null ? toTable(data) : sort(data, order), n = t.n, out = {};
    const groups = [...groupBy(n, ...list(by).map((k) => channel(t, k).values)).values()];
    const before = anchor === 'end' ? size - 1 : anchor === 'start' ? 0 : Math.floor((size - 1) / 2);
    for (const name in cols) {
        const [op, ref] = cols[name], v = channel(t, ref).values, o = out[name] = new Array(n).fill(NaN);
        for (const g of groups) {
            if (op === 'cumsum') { let s = 0; for (const i of g) o[i] = s += v[i] || 0; }
            else if (op === 'delta') { for (let j = 1; j < g.length; j++) o[g[j]] = v[g[j]] - v[g[j - 1]]; }
            else if (op === 'change') { for (let j = 1; j < g.length; j++) o[g[j]] = v[g[j]] / v[g[j - 1]] - 1; }
            else if (op === 'lag') { for (let j = size; j < g.length; j++) o[g[j]] = v[g[j - size]]; }
            else if (op === 'rank') { Array.from(g).sort((a, b) => v[b] - v[a]).forEach((i, j) => { o[i] = j + 1; }); }
            else if (op === 'mean' || op === 'sum') {
                // Kept running, so a long window costs what a short one does.
                let s = 0, c = 0;
                for (let j = 0, a = 0, b = 0; j < g.length; j++) {
                    const lo = Math.max(0, j - before), hi = Math.min(g.length, j - before + size);
                    while (b < hi) { const x = v[g[b++]]; if (Number.isFinite(x)) { s += x; c++; } }
                    while (a < lo) { const x = v[g[a++]]; if (Number.isFinite(x)) { s -= x; c--; } }
                    if (partial || hi - lo === size) o[g[j]] = op === 'sum' ? s : c ? s / c : NaN;
                }
            } else {
                const f = reducer(op);
                for (let j = 0; j < g.length; j++) {
                    const lo = Math.max(0, j - before), hi = Math.min(g.length, j - before + size);
                    if (partial || hi - lo === size) o[g[j]] = f(pick(v, g.subarray(lo, hi)));
                }
            }
        }
    }
    return derive(t, out);
}

/** A column divided by its group's 'first', 'max', 'sum', 'mean' or any reducer, or 'z' (deviations from the mean), or 'range' (0 to 1). */
export function normalize(data, col, { by, basis = 'first', as = col } = {}) {
    const t = toTable(data), v = channel(t, col).values, out = new Array(t.n);
    for (const g of groupBy(t.n, ...list(by).map((k) => channel(t, k).values)).values()) {
        const w = pick(v, g);
        let a = 0, b;
        if (basis === 'z') { a = reducer('mean')(w); b = reducer('deviation')(w); } else if (basis === 'range') { const e = extent(w) || [0, 1]; a = e[0]; b = e[1] - e[0]; } else b = reducer(basis)(w);
        for (const i of g) out[i] = b ? (v[i] - a) / b : NaN;
    }
    return derive(t, { [as]: out });
}
