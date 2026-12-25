// lib/figure/data.js — data of any shape as named columns, and the numbers
// marks take from them (quantiles, densities, fits).
//
// A Table reads an array of objects, an array or typed array of values, an
// array of arrays, an object of columns, a bro.table (or a snapshot of one), a
// table or query of lib/frame and a bro.geo layer alike. Columns are read when
// asked for and kept.

import { large, quantiles, splat1, unit } from "./gpu.js";

export class Table {
    constructor(n, names, read, row, origin) {
        this.n = n; this.names = names; this._read = read; this._row = row; this.origin = origin;
        this._cols = new Map();
        // Columns of dates that have no time of day.
        this.days = null;
    }
    has(name) { return this.names.includes(name); }
    /** A column's values: an array or typed array, `n` long. */
    column(name) {
        let c = this._cols.get(name);
        if (!c) {
            if (!this.has(name)) throw new Error(`figure: no column "${name}"; there are ${this.names.join(', ') || 'none'}`);
            c = this._read(name);
            if (typeof BigInt64Array !== 'undefined' && (c instanceof BigInt64Array || c instanceof BigUint64Array)) c = Float64Array.from(c, Number);
            this._cols.set(name, c);
        }
        return c;
    }
    row(i) {
        if (this._row) return this._row(i);
        const o = {};
        for (const k of this.names) o[k] = this.column(k)[i];
        return o;
    }
    /** The rows at these places, in this order. */
    take(idx) {
        const t = new Table(idx.length, this.names, (k) => pick(this.column(k), idx), (i) => this.row(idx[i]), this.origin);
        t.source = this.source ? Int32Array.from(idx, (i) => this.source[i]) : Int32Array.from(idx);
        t.days = this.days; t._from = this; t._idx = idx;
        return t;
    }
    /** A list with a value for each row here, from one that has them for these rows or for those they were taken from. */
    align(list) { return list.length === this.n ? list : this._from ? ((v) => v && pick(v, this._idx))(this._from.align(list)) : null; }
    /** The place row `i` has in the data as given. */
    at(i) { return this.source ? this.source[i] : i; }
}

export const isTyped = (a) => ArrayBuffer.isView(a) && !(a instanceof DataView);
export const isList = (a) => Array.isArray(a) || isTyped(a);

export function pick(values, idx) {
    const out = isTyped(values) ? new values.constructor(idx.length) : new Array(idx.length);
    for (let i = 0; i < idx.length; i++) out[i] = values[idx[i]];
    return out;
}

/** Whether `d` can be a figure's data (and is not a set of options). */
export function isData(d) {
    if (d == null || typeof d !== 'object') return false;
    if (d instanceof Table || isList(d)) return true;
    return typeof d.columnArray === 'function' || (typeof d.column === 'function' && typeof d.toGeoJSON === 'function');
}

export function toTable(data) {
    if (data == null) return new Table(0, [], () => []);
    if (data instanceof Table) return data;
    if (typeof data.columnArray === 'function') {
        const t = new Table(data.rowCount, data.schema.map((c) => c.name), (k) => data.columnArray(k), null, data);
        // lib/frame knows which of its dates are days.
        if (data.columns instanceof Map) t.days = new Set([...data.columns].filter(([, c]) => c.day).map(([k]) => k));
        return t;
    }
    if (typeof data.column === 'function' && typeof data.toGeoJSON === 'function') {
        return new Table(data.length, data.columns.map((c) => c.name), (k) => data.column(k), (i) => data.properties(i), data);
    }
    if (isList(data)) {
        const n = data.length, first = n ? data[0] : null;
        const value = (i) => data[i];
        if (isTyped(data) || first === null || typeof first !== 'object' || first instanceof Date) {
            return new Table(n, ['value', 'index'], (k) => (k === 'value' ? data : Float64Array.from({ length: n }, (_, i) => i)), value, data);
        }
        if (isList(first)) {
            return new Table(n, Array.from(first, (_, j) => String(j)), (k) => data.map((r) => r[k]), value, data);
        }
        const names = new Set();
        for (let i = 0; i < Math.min(n, 100); i++) for (const k in data[i]) names.add(k);
        if (n > 100) for (const k in data[n - 1]) names.add(k);
        return new Table(n, [...names], (k) => data.map((r) => (r == null ? null : r[k])), value, data);
    }
    if (typeof data === 'object') {
        // A Map keeps the order of its columns; an object puts names like 2024 before all others.
        const of = data instanceof Map ? (k) => data.get(k) : (k) => data[k], names = [...(data instanceof Map ? data.keys() : Object.keys(data))].filter((k) => isList(of(k)));
        if (!names.length) throw new Error('figure: this data has no columns: give rows, columns, a bro.table or a bro.geo layer');
        const n = of(names[0]).length;
        for (const k of names) if (of(k).length !== n) throw new Error(`figure: column "${k}" has ${of(k).length} values and "${names[0]}" has ${n}`);
        return new Table(n, names, of, null, data);
    }
    throw new Error('figure: cannot read data of type ' + typeof data);
}

// --- channels ---------------------------------------------------------------------

const ISO = /^\d{4}-\d\d(-\d\d)?([T ]\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)?)?$/;

/**
 * One channel of a mark: `{ values, kind, label }`. `ref` is a column's name, a
 * function of (row, i), a list, a constant, or `{ value: ref, label }`. `kind`
 * is 'number', 'time' (values in milliseconds) or 'band'. Texts that are ISO
 * dates are times where `dates` is true.
 */
export function channel(t, ref, dates = false) {
    if (ref == null) return null;
    let label = null, values;
    if (typeof ref.toView === 'function') ref = ref.toView();
    if (typeof ref === 'object' && !isList(ref) && !(ref instanceof Date)) {
        if (ref.values && ref.kind) return ref;
        const c = channel(t, ref.value, dates);
        if (c && ref.label != null) c.label = ref.label;
        return c;
    }
    if (typeof ref === 'function') {
        values = new Array(t.n);
        for (let i = 0; i < t.n; i++) values[i] = ref(t.row(i), i);
    } else if (typeof ref === 'string') { values = t.column(ref); label = ref; }
    else if (isList(ref)) {
        values = t.align(ref);
        if (!values) throw new Error(`figure: a channel has ${ref.length} values for ${t.n} rows`);
    } else values = new Array(t.n).fill(ref);
    const c = Object.assign(typed(values, dates), { label });
    if (c.kind === 'time' && t.days && typeof ref === 'string' && t.days.has(ref)) c.dayOnly = true;
    return c;
}

/** Values with what kind they are; dates become milliseconds. */
export function typed(values, dates = false) {
    if (isTyped(values)) return { values, kind: 'number' };
    let i = 0;
    while (i < values.length && values[i] == null) i++;
    const v = values[i];
    if (v instanceof Date) return { values: Float64Array.from(values, (d) => (d == null ? NaN : +d)), kind: 'time' };
    if (typeof v === 'number') return { values: Float64Array.from(values, (x) => (x == null || typeof x === 'string' ? NaN : +x)), kind: 'number' };
    if (typeof v === 'bigint') return { values: Float64Array.from(values, Number), kind: 'number' };
    if (typeof v === 'string' && dates && ISO.test(v)) {
        const ms = Float64Array.from(values, (s) => (s == null ? NaN : Date.parse(s)));
        if (values.every((s, k) => s == null || !Number.isNaN(ms[k]))) return { values: ms, kind: 'time', dayOnly: v.length <= 10 };
    }
    if (v === undefined) return { values: new Float64Array(values.length).fill(NaN), kind: 'number' };
    return { values: values.map((x) => (x == null ? null : typeof x === 'object' ? String(x) : x)), kind: 'band' };
}

export const number = (values, label = null) => ({ values: isTyped(values) ? values : Float64Array.from(values), kind: 'number', label });
export const band = (values, label = null) => ({ values, kind: 'band', label });
export const like = (ch, values) => ({ values, kind: ch.kind, label: ch.label, dayOnly: ch.dayOnly });

/** The places of each distinct value, in the order they are first met: Map(value -> Int32Array). */
export function groupBy(n, ...lists) {
    const cols = lists.filter(Boolean), m = new Map();
    if (!cols.length) { m.set(null, Int32Array.from({ length: n }, (_, i) => i)); return m; }
    for (let i = 0; i < n; i++) {
        const k = cols.length === 1 ? cols[0][i] : cols.map((c) => c[i]).join('\u0001');
        let g = m.get(k);
        if (!g) m.set(k, g = []);
        g.push(i);
    }
    for (const [k, g] of m) m.set(k, Int32Array.from(g));
    return m;
}

// --- numbers ----------------------------------------------------------------------

export function extent(values) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < values.length; i++) { const v = values[i]; if (v < lo && v > -Infinity) lo = v; if (v > hi && v < Infinity) hi = v; }
    return lo <= hi ? [lo, hi] : null;
}

/** The finite ones, rising. */
export function sorted(values) { return Float64Array.from(values).filter((v) => v > -Infinity && v < Infinity).sort(); }

/** The quantile `p` (0-1) of rising values, between the two nearest. */
export function quantile(s, p) {
    if (!s.length) return NaN;
    const u = (s.length - 1) * p, k = Math.floor(u);
    return k + 1 < s.length ? s[k] + (s[k + 1] - s[k]) * (u - k) : s[k];
}

export function mean(values) { let s = 0, n = 0; for (const v of values) if (Number.isFinite(v)) { s += v; n++; } return n ? s / n : NaN; }

export function deviation(values) {
    const m = mean(values); let s = 0, n = 0;
    for (const v of values) if (Number.isFinite(v)) { s += (v - m) ** 2; n++; }
    return n > 1 ? Math.sqrt(s / (n - 1)) : 0;
}

export const REDUCERS = {
    count: (v) => v.length,
    sum: (v) => { let s = 0; for (const x of v) if (Number.isFinite(x)) s += x; return s; },
    mean, min: (v) => (extent(v) || [NaN])[0], max: (v) => (extent(v) || [0, NaN])[1],
    median: (v) => quantile(sorted(v), 0.5), deviation,
    first: (v) => v[0], last: (v) => v[v.length - 1],
    distinct: (v) => new Set(v).size,
};
export function reducer(r) {
    if (typeof r === 'function') return r;
    if (/^p\d+$/.test(r)) return (v) => quantile(sorted(v), Number(r.slice(1)) / 100);
    if (!REDUCERS[r]) throw new Error(`figure: no reducer "${r}"; there are ${Object.keys(REDUCERS).join(', ')} and p0 to p100`);
    return REDUCERS[r];
}

/** What a bandwidth is told from: `{ n, lo, hi, q1, q3, sd }`, with the values `sorted`, or for very many as the GPU's `unit` column. */
export function spreadsOut(values) {
    if (large(values.length)) { const u = unit(values), [q1, q3] = u.n ? quantiles(u, [0.25, 0.75]) : [NaN, NaN]; return { n: u.n, lo: u.lo, hi: u.hi, q1, q3, sd: u.sd, unit: u }; }
    const s = sorted(values);
    return { n: s.length, lo: s[0], hi: s[s.length - 1], q1: quantile(s, 0.25), q3: quantile(s, 0.75), sd: deviation(s), sorted: s };
}

/** Where the standard normal has the share `p` (0 to 1) below it (Acklam's fit, good to nine figures). */
export function normalQuantile(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    const tail = (q) => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    if (p < 0.02425) return tail(Math.sqrt(-2 * Math.log(p)));
    if (p > 0.97575) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
    const q = p - 0.5, r = q * q;
    return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/**
 * A Gaussian density of values at `steps` even places: `{ x, y, bandwidth }`,
 * its area 1. Binned first, so a million values cost as few do.
 */
export function kde(values, { steps = 200, bandwidth, domain, cut = 3 } = {}) {
    const u = spreadsOut(values), n = u.n;
    if (!n) return { x: new Float64Array(0), y: new Float64Array(0), bandwidth: 0 };
    const iqr = (u.q3 - u.q1) / 1.34, h = bandwidth || 0.9 * (Math.min(u.sd, iqr) || u.sd || Math.abs(u.lo) * 0.1 || 1) * Math.pow(n, -0.2);
    const [lo, hi] = domain || [u.lo - cut * h, u.hi + cut * h], d = (hi - lo) / (steps - 1) || 1;
    const bins = u.unit ? splat1(u.unit, steps, lo, d) : new Float64Array(steps), x = new Float64Array(steps), y = new Float64Array(steps);
    if (!u.unit) for (const v of u.sorted) {
        const u = (v - lo) / d, k = Math.floor(u), f = u - k;
        if (k >= 0 && k < steps) bins[k] += 1 - f;
        if (k + 1 >= 0 && k + 1 < steps) bins[k + 1] += f;
    }
    const reach = Math.min(steps, Math.max(1, Math.ceil((4 * h) / d))), g = new Float64Array(reach + 1);
    for (let i = 0; i <= reach; i++) g[i] = Math.exp(-0.5 * ((i * d) / h) ** 2) / (h * Math.sqrt(2 * Math.PI) * n);
    for (let i = 0; i < steps; i++) {
        x[i] = lo + i * d;
        let sum = 0;
        for (let k = Math.max(0, i - reach); k <= Math.min(steps - 1, i + reach); k++) sum += bins[k] * g[Math.abs(k - i)];
        y[i] = sum;
    }
    return { x, y, bandwidth: h };
}

/** A least-squares polynomial: `{ at(x), band(x), r2, coef, n }`; `band` is half the 95% interval of the mean. */
export function polyfit(xs, ys, degree = 1) {
    const p = degree + 1, xm = mean(xs), xs0 = deviation(xs) || 1;
    const A = Array.from({ length: p }, () => new Float64Array(p)), b = new Float64Array(p);
    let n = 0, sy = 0;
    const basis = (x) => { const u = (x - xm) / xs0, r = new Float64Array(p); r[0] = 1; for (let k = 1; k < p; k++) r[k] = r[k - 1] * u; return r; };
    for (let i = 0; i < xs.length; i++) {
        if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) continue;
        const f = basis(xs[i]); n++; sy += ys[i];
        for (let r = 0; r < p; r++) { b[r] += f[r] * ys[i]; for (let c = 0; c < p; c++) A[r][c] += f[r] * f[c]; }
    }
    const inv = invert(A);
    if (!inv || n <= p) return null;
    const coef = inv.map((row) => row.reduce((s, v, k) => s + v * b[k], 0));
    const at = (x) => { const f = basis(x); return coef.reduce((s, c, k) => s + c * f[k], 0); };
    let rss = 0, tss = 0;
    for (let i = 0; i < xs.length; i++) if (Number.isFinite(xs[i]) && Number.isFinite(ys[i])) { rss += (ys[i] - at(xs[i])) ** 2; tss += (ys[i] - sy / n) ** 2; }
    const s2 = rss / (n - p), t = tValue(n - p);
    const band95 = (x) => { const f = basis(x); let v = 0; for (let r = 0; r < p; r++) for (let c = 0; c < p; c++) v += f[r] * inv[r][c] * f[c]; return t * Math.sqrt(Math.max(0, v * s2)); };
    return { at, band: band95, r2: tss ? 1 - rss / tss : 1, coef, n, slope: degree === 1 ? coef[1] / xs0 : null, intercept: degree === 1 ? coef[0] - (coef[1] * xm) / xs0 : null };
}

/** Student's t for a 95% interval, two-sided. */
export function tValue(df) {
    if (df <= 1) return 12.706;
    if (df === 2) return 4.303;
    const z = 1.959964, g = (z ** 3 + z) / 4, h = (5 * z ** 5 + 16 * z ** 3 + 3 * z) / 96;
    return z + g / df + h / (df * df) + (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * df ** 3);
}

function invert(A) {
    const n = A.length, M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
    for (let c = 0; c < n; c++) {
        let p = c;
        for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
        if (Math.abs(M[p][c]) < 1e-12) return null;
        [M[c], M[p]] = [M[p], M[c]];
        const d = M[c][c];
        for (let k = 0; k < 2 * n; k++) M[c][k] /= d;
        for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f) for (let k = 0; k < 2 * n; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map((r) => r.slice(n));
}

/** Loess: a straight line fitted about each of `at`, from the nearest `span` of the points. */
export function loess(xs, ys, at, span = 0.5) {
    let idx = Array.from({ length: xs.length }, (_, i) => i).filter((i) => Number.isFinite(xs[i]) && Number.isFinite(ys[i])).sort((a, b) => xs[a] - xs[b]);
    if (idx.length > 4000) idx = idx.filter((_, i) => i % Math.ceil(idx.length / 4000) === 0);
    const n = idx.length, k = Math.max(2, Math.min(n, Math.ceil(span * n))), out = new Float64Array(at.length);
    let lo = 0;
    for (let j = 0; j < at.length; j++) {
        const x = at[j];
        while (lo + k < n && x - xs[idx[lo]] > xs[idx[lo + k]] - x) lo++;
        const d = Math.max(x - xs[idx[lo]], xs[idx[Math.min(n - 1, lo + k - 1)]] - x) || 1;
        let w = 0, wx = 0, wy = 0, wxx = 0, wxy = 0;
        for (let i = lo; i < Math.min(n, lo + k); i++) {
            const dx = xs[idx[i]] - x, u = Math.min(1, Math.abs(dx) / (d * 1.0001)), g = (1 - u ** 3) ** 3, y = ys[idx[i]];
            w += g; wx += g * dx; wy += g * y; wxx += g * dx * dx; wxy += g * dx * y;
        }
        const det = w * wxx - wx * wx;
        out[j] = Math.abs(det) > 1e-12 * w * wxx ? (wxx * wy - wx * wxy) / det : wy / w;
    }
    return out;
}

/** Pearson's r of the pairs where both are numbers. */
export function correlation(xs, ys) {
    let n = 0, mx = 0, my = 0, sxx = 0, syy = 0, sxy = 0;
    for (let i = 0; i < xs.length; i++) {
        const x = xs[i], y = ys[i];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        n++;
        const dx = x - mx, dy = y - my;
        mx += dx / n; my += dy / n;
        sxx += dx * (x - mx); syy += dy * (y - my); sxy += dx * (y - my);
    }
    return n > 2 && sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN;
}
