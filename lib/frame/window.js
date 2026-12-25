// lib/frame/window.js — values that rows take from those about them: ranks,
// lags, running and rolling sums, filled gaps, and their group's aggregates.
// Rows keep the order they had; `by` parts them and `order` lines them up.

import { Column } from './column.js';
import { evaluate } from './compile.js';
import { parseSpan } from './dates.js';
import { has, rewrite, show } from './expr.js';
import { broadcast } from './group.js';
import { gather, groupRows, iota, sortKey, sortRows } from './keys.js';
import { quantileSorted } from './summary.js';

/** Where each row's rolling window begins in its part: the last `size` rows, or a span of time such as '7d', (t - span, t]. */
function windowStarts(size, a, b, t, starts) {
    if (typeof size === 'number') { for (let i = a; i < b; i++) starts[i] = Math.max(a, i - size + 1); return; }
    const span = parseSpan(size);
    if (!span.ms) throw new Error(`frame: a rolling window of "${size}": give days or hours, months differ in length`);
    if (!t) throw new Error(`frame: a rolling window of "${size}" needs one date column as the window's order`);
    for (let i = a, j = a; i < b; i++) { while (t[j] <= t[i] - span.ms) j++; starts[i] = j; }
}

/** A rolling aggregate of v[a..b), its window from starts[i] to i; missing values are left out, and fewer than `least` give none. */
const rolling = {
    sum: (v, a, b, starts, least, out, mode) => {
        // Added and taken away with what rounding lost carried along, so it does not drift.
        let s = 0, c = 0, n = 0, j = a;
        const add = (y) => { const t = s + y; c += Math.abs(s) >= Math.abs(y) ? s - t + y : y - t + s; s = t; };
        for (let i = a; i < b; i++) {
            if (v[i] === v[i]) { add(v[i]); n++; }
            for (; j < starts[i]; j++) if (v[j] === v[j]) { add(-v[j]); n--; }
            if (!n) s = c = 0;
            out[i] = mode === 'count' ? n : n < least ? NaN : mode === 'mean' ? (s + c) / n : s + c;
        }
    },
    sd: (v, a, b, starts, least, out) => {
        let m = 0, q = 0, n = 0, j = a;
        for (let i = a; i < b; i++) {
            if (v[i] === v[i]) { n++; const d = v[i] - m; m += d / n; q += d * (v[i] - m); }
            for (; j < starts[i]; j++) if (v[j] === v[j]) { if (--n === 0) { m = q = 0; continue; } const d = v[j] - m; m -= d / n; q -= d * (v[j] - m); }
            out[i] = n < Math.max(2, least) ? NaN : Math.sqrt(Math.max(0, q) / (n - 1));
        }
    },
    extreme: (v, a, b, starts, least, out, sign) => {
        const held = new Int32Array(b - a);
        let head = 0, tail = 0, n = 0, j = a;
        for (let i = a; i < b; i++) {
            if (v[i] === v[i]) { n++; while (tail > head && sign * (v[held[tail - 1]] - v[i]) >= 0) tail--; held[tail++] = i; }
            for (; j < starts[i]; j++) if (v[j] === v[j]) n--;
            while (head < tail && held[head] < starts[i]) head++;
            out[i] = n < least || head === tail ? NaN : v[held[head]];
        }
    },
    median: (v, a, b, starts, least, out) => {
        const held = new Float64Array(b - a);
        let n = 0, j = a;
        const place = (x) => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (held[m] < x) lo = m + 1; else hi = m; } return lo; };
        for (let i = a; i < b; i++) {
            if (v[i] === v[i]) { const p = place(v[i]); held.copyWithin(p + 1, p, n); held[p] = v[i]; n++; }
            for (; j < starts[i]; j++) if (v[j] === v[j]) { const p = place(v[j]); held.copyWithin(p, p + 1, n); n--; }
            out[i] = n < least ? NaN : quantileSorted(held.subarray(0, n), 0.5);
        }
    },
};

/** Functions of a column in order: f(v, a, b, out, extra) fills out[a..b) from v[a..b). */
const running = {
    cumsum: (v, a, b, out) => { let s = 0; for (let i = a; i < b; i++) { if (v[i] === v[i]) s += v[i]; out[i] = v[i] === v[i] ? s : NaN; } },
    cummean: (v, a, b, out) => { let s = 0, n = 0; for (let i = a; i < b; i++) { if (v[i] === v[i]) { s += v[i]; n++; } out[i] = n ? s / n : NaN; } },
    cummin: (v, a, b, out) => { let m = NaN; for (let i = a; i < b; i++) { if (!(v[i] >= m) && v[i] === v[i]) m = v[i]; out[i] = m; } },
    cummax: (v, a, b, out) => { let m = NaN; for (let i = a; i < b; i++) { if (!(v[i] <= m) && v[i] === v[i]) m = v[i]; out[i] = m; } },
    diff: (v, a, b, out, k) => { for (let i = a; i < b; i++) out[i] = i - k >= a && i - k < b ? v[i] - v[i - k] : NaN; },
    pct_change: (v, a, b, out, k) => { for (let i = a; i < b; i++) out[i] = i - k >= a && i - k < b && v[i - k] ? v[i] / v[i - k] - 1 : NaN; },
    /** Weights falling by 1 - alpha a row, those before the beginning left out of the sum (as pandas' adjust=True). */
    ewm: (v, a, b, out, alpha) => { let s = 0, w = 0; for (let i = a; i < b; i++) { s *= 1 - alpha; w *= 1 - alpha; if (v[i] === v[i]) { s += v[i]; w += 1; } out[i] = w > 0 ? s / w : NaN; } },
};

/**
 * Adds columns to rows: `specs` are [name, expression with window functions and
 * aggregates], `by` and `order` as [{ e, desc }]. Gives a Map of the new ones.
 */
export function windowColumns(columns, n, specs, by, order) {
    const value = (e) => evaluate(e, columns, n);
    const g = groupRows(by.map(value), n), sortColumns = order.map((o) => value(o.e)), keys = sortColumns.map((c, i) => ({ v: sortKey(c), desc: order[i].desc }));
    const inOrder = keys.length ? sortRows(keys, n) : iota(n), { start, rows } = by.length || n === 0 ? gather(g.codes, g.size, inOrder) : { start: Int32Array.of(0, n), rows: inOrder };
    const G = start.length - 1, made = new Map(columns), timeColumn = order.length === 1 && !order[0].desc && sortColumns[0].type !== 'string' ? keys[0].v : null;
    let time = null;
    const lined = (v) => { const out = new Float64Array(n); for (let i = 0; i < n; i++) out[i] = v[rows[i]]; return out; };
    const back = (v, type = 'f64', day = false) => { const out = new Float64Array(n); for (let i = 0; i < n; i++) out[rows[i]] = v[i]; return new Column(type, out, { day }); };
    const whole = (v) => { const out = new Int32Array(n); for (let i = 0; i < n; i++) out[rows[i]] = v[i]; return new Column('i32', out, { nulls: 0 }); };
    // Whether the row at place i stands level with the one before it.
    const even = (i) => { for (const k of keys) { const a = k.v[rows[i]], b = k.v[rows[i - 1]]; if (a !== b && (a === a || b === b)) return false; } return true; };

    const compute = (x) => {
        const { fn, args } = x, constant = (i, none) => { const a = args[i]; if (!a) return none; if (a.op !== 'lit') throw new Error(`frame: ${show(x)}: its ${i + 1}. argument is written out, not a column`); return a.value; };
        if (['row_number', 'rank', 'dense_rank', 'percent_rank', 'ntile'].includes(fn)) {
            if (!keys.length && fn !== 'row_number') throw new Error(`frame: ${fn}() needs the window's order`);
            const out = new Float64Array(n), parts = constant(0, 4);
            for (let p = 0; p < G; p++) {
                const a = start[p], b = start[p + 1];
                let rank = 1, dense = 1;
                for (let i = a; i < b; i++) {
                    if (i > a && fn !== 'row_number' && !even(i)) { rank = i - a + 1; dense++; }
                    out[i] = fn === 'row_number' ? i - a + 1 : fn === 'rank' ? rank : fn === 'dense_rank' ? dense : fn === 'percent_rank' ? (b - a > 1 ? (rank - 1) / (b - a - 1) : 0)
                        : tile(i - a, b - a, parts);
                }
            }
            return fn === 'percent_rank' ? back(out) : whole(out);
        }
        if (!args.length) throw new Error(`frame: ${fn}() needs a column`);
        const c = value(args[0]);
        // These carry a row's value to another, whatever its type.
        if (['lag', 'lead', 'ffill', 'bfill', 'first_value', 'last_value'].includes(fn)) {
            const from = new Int32Array(n), k = (fn === 'lead' ? -1 : 1) * (fn === 'lag' || fn === 'lead' ? constant(1, 1) : 0);
            for (let p = 0; p < G; p++) {
                const a = start[p], b = start[p + 1];
                if (fn === 'ffill') { let last = -1; for (let i = a; i < b; i++) { if (!c.isNull(rows[i])) last = rows[i]; from[rows[i]] = last; } }
                else if (fn === 'bfill') { let next = -1; for (let i = b - 1; i >= a; i--) { if (!c.isNull(rows[i])) next = rows[i]; from[rows[i]] = next; } }
                else for (let i = a; i < b; i++) { const j = fn === 'first_value' ? a : fn === 'last_value' ? b - 1 : i - k; from[rows[i]] = j >= a && j < b ? rows[j] : -1; }
            }
            return c.take(from);
        }
        if (c.type === 'string') throw new Error(`frame: ${show(x)} wants numbers, and its column is text`);
        const v = lined(c.toFloat64()), out = new Float64Array(n), dates = c.type === 'date';
        if (fn === 'interpolate') {
            // Between the values either side, by the order's own distance where it is a number or a date.
            if (timeColumn && !time) time = lined(timeColumn);
            for (let p = 0; p < G; p++) {
                let last = -1;
                for (let i = start[p]; i < start[p + 1]; i++) {
                    out[i] = v[i];
                    if (v[i] !== v[i]) continue;
                    if (last >= 0) for (let j = last + 1; j < i; j++) { const f = time ? (time[j] - time[last]) / (time[i] - time[last]) : (j - last) / (i - last); out[j] = v[last] + (v[i] - v[last]) * f; }
                    last = i;
                }
            }
            return back(out, dates ? 'date' : 'f64');
        }
        if (fn.startsWith('rolling_')) {
            const size = constant(1), kind = fn.slice(8), starts = new Int32Array(n);
            if (!(typeof size === 'string' || (Number.isInteger(size) && size > 0))) throw new Error(`frame: ${show(x)}: say how many rows, or a span such as '7d': ${fn}(x, 7)`);
            if (typeof size === 'string' && timeColumn && !time) time = lined(timeColumn);
            const least = constant(2, typeof size === 'string' ? 1 : size);
            for (let p = 0; p < G; p++) {
                const a = start[p], b = start[p + 1];
                windowStarts(size, a, b, time, starts);
                if (kind === 'sum' || kind === 'mean' || kind === 'count') rolling.sum(v, a, b, starts, least, out, kind);
                else if (kind === 'min' || kind === 'max') rolling.extreme(v, a, b, starts, least, out, kind === 'min' ? 1 : -1);
                else rolling[kind](v, a, b, starts, least, out);
            }
            return kind === 'count' ? whole(out) : back(out, dates && kind !== 'sd' && kind !== 'sum' ? 'date' : 'f64');
        }
        const extra = fn === 'ewm' ? constant(1, 0.3) : constant(1, 1);
        if (fn === 'ewm' && !(extra > 0 && extra <= 1)) throw new Error(`frame: ewm(x, alpha) wants alpha above 0 and up to 1, not ${extra}`);
        for (let p = 0; p < G; p++) running[fn](v, start[p], start[p + 1], out, extra);
        return back(out, dates && fn.startsWith('cum') && fn !== 'cumsum' ? 'date' : 'f64');
    };

    const out = new Map();
    let count = 0;
    for (const [name, e] of specs) {
        // Inner ones first: cumsum(diff(x)) is a window over a window's column.
        const settle = (x) => rewrite(x, (y) => {
            if (y.op !== 'win' && y.op !== 'agg') return null;
            const args = y.args.map((a) => (has(a, 'win') || has(a, 'agg') ? settle(a) : a)), z = { ...y, args }, id = `#w${count++}`;
            made.set(id, evaluateIn(z));
            return { op: 'col', name: id };
        });
        const evaluateIn = (z) => {
            const before = columns;
            columns = made;
            try { return z.op === 'win' ? compute(z) : broadcast(z, z.args.map((a) => (a.op === 'lit' ? null : value(a))), g.codes, g.size, start, rows); } finally { columns = before; }
        };
        const c = evaluate(settle(e), made, n);
        out.set(name, c); made.set(name, c);
    }
    return out;
}

/** The part of `parts` even ones that place `i` of `n` falls in, from 1; the first ones take what is left over. */
function tile(i, n, parts) {
    const size = Math.floor(n / parts), more = n % parts, cut = more * (size + 1);
    return i < cut ? Math.floor(i / (size + 1)) + 1 : more + Math.floor((i - cut) / Math.max(1, size)) + 1;
}
