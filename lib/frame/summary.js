// lib/frame/summary.js — what one list of numbers, or a pair of them, comes to.
// Lists are columns, arrays or typed arrays; missing values (null, NaN) are left out.

import { Column, isTyped } from './column.js';
import { iota, sortPlaces } from './keys.js';

/** Any list as numbers, NaN where a value is missing. */
export function numbers(x) {
    if (x instanceof Column) return x.toFloat64();
    if (x instanceof Float64Array) return x;
    if (isTyped(x)) return Float64Array.from(x, Number);
    if (!x || typeof x === 'string' || typeof x[Symbol.iterator] !== 'function') throw new Error('frame: expected a column or a list of numbers');
    return Float64Array.from(x, (v) => (v === null || v === undefined ? NaN : Number(v)));
}
/** The numbers there are. */
export function present(x) {
    const v = numbers(x);
    let n = 0;
    for (let i = 0; i < v.length; i++) if (v[i] === v[i]) n++;
    if (n === v.length) return v;
    const out = new Float64Array(n);
    for (let i = 0, k = 0; i < v.length; i++) if (v[i] === v[i]) out[k++] = v[i];
    return out;
}
/** The rows of several lists where none is missing: { lists, rows }. */
export function complete(...lists) {
    const v = lists.map(numbers), n = v[0].length, rows = [];
    for (const x of v) if (x.length !== n) throw new Error(`frame: lists of ${n} and ${x.length} values cannot be paired`);
    for (let i = 0; i < n; i++) { let ok = true; for (const x of v) if (x[i] !== x[i]) { ok = false; break; } if (ok) rows.push(i); }
    return { lists: rows.length === n ? v : v.map((x) => Float64Array.from(rows, (i) => x[i])), rows };
}
export const sorted = (x) => Float64Array.from(present(x)).sort();

/** The quantile `p` of rising values, between the two nearest (R's type 7). */
export function quantileSorted(s, p) {
    if (!s.length) return NaN;
    const u = (s.length - 1) * p, k = Math.floor(u), f = u - k;
    return f && k + 1 < s.length ? s[k] + (s[k + 1] - s[k]) * f : s[k];
}
/** One quantile, or a list of them for a list of shares. */
export function quantile(x, p = 0.5) { const s = sorted(x); return typeof p === 'number' ? quantileSorted(s, p) : Array.from(p, (q) => quantileSorted(s, q)); }
export const median = (x) => quantile(x, 0.5);

/** Added with what each step lost carried along (Neumaier), so that a long sum keeps its digits. */
export function sum(x) {
    const v = present(x);
    let s = 0, c = 0;
    for (let i = 0; i < v.length; i++) { const y = v[i], t = s + y; c += Math.abs(s) >= Math.abs(y) ? s - t + y : y - t + s; s = t; }
    return s + (c === c ? c : 0);
}
export function mean(x) { const v = present(x); return v.length ? sum(v) / v.length : NaN; }
export function variance(x) {
    const v = present(x), n = v.length, m = mean(v);
    let s = 0, c = 0;
    for (let i = 0; i < n; i++) { const d = v[i] - m; s += d * d; c += d; }
    return n > 1 ? (s - (c * c) / n) / (n - 1) : NaN;
}
export const sd = (x) => Math.sqrt(variance(x));

/** `{ n, missing, mean, sd, se, min, q1, median, q3, max, skewness, kurtosis }`; skewness and kurtosis are the moments' own, kurtosis 0 for a normal. */
export function describe(x) {
    const v = numbers(x), s = sorted(v), n = s.length, m = mean(s), d = sd(s);
    let a = 0, b = 0, c = 0;
    for (let i = 0; i < n; i++) { const e = s[i] - m; a += e * e; b += e ** 3; c += e ** 4; }
    a /= n;
    return { n, missing: v.length - n, mean: m, sd: d, se: d / Math.sqrt(n), min: n ? s[0] : NaN, q1: quantileSorted(s, 0.25), median: quantileSorted(s, 0.5), q3: quantileSorted(s, 0.75), max: n ? s[n - 1] : NaN, skewness: a > 0 ? b / n / a ** 1.5 : NaN, kurtosis: a > 0 ? c / n / (a * a) - 3 : NaN };
}

/** Ranks from 1, those alike sharing their mean: { ranks, ties }, ties the size of each set of equals. */
export function ranked(v) {
    const n = v.length, order = sortPlaces(v) || iota(n), ranks = new Float64Array(n), ties = [];
    for (let i = 0; i < n;) {
        let j = i + 1;
        while (j < n && v[order[j]] === v[order[i]]) j++;
        for (let k = i; k < j; k++) ranks[order[k]] = (i + j + 1) / 2;
        if (j - i > 1) ties.push(j - i);
        i = j;
    }
    return { ranks, ties };
}

export function covariance(x, y) {
    const { lists: [a, b] } = complete(x, y), n = a.length, ma = mean(a), mb = mean(b);
    let s = 0;
    for (let i = 0; i < n; i++) s += (a[i] - ma) * (b[i] - mb);
    return n > 1 ? s / (n - 1) : NaN;
}
export function pearson(x, y) {
    const { lists: [a, b] } = complete(x, y), ma = mean(a), mb = mean(b);
    let sab = 0, saa = 0, sbb = 0;
    for (let i = 0; i < a.length; i++) { const p = a[i] - ma, q = b[i] - mb; sab += p * q; saa += p * p; sbb += q * q; }
    return saa > 0 && sbb > 0 ? Math.max(-1, Math.min(1, sab / Math.sqrt(saa * sbb))) : NaN;
}
export function spearman(x, y) { const { lists: [a, b] } = complete(x, y); return pearson(ranked(a).ranks, ranked(b).ranks); }

/** Kendall's tau-b, in n log n: `{ tau, s, n, tiesX, tiesY }`, s the pairs that agree less those that do not. */
export function kendall(x, y) {
    const { lists: [a, b] } = complete(x, y), n = a.length, order = Array.from({ length: n }, (_, i) => i).sort((i, j) => a[i] - a[j] || b[i] - b[j]);
    const pairs = (t) => t.reduce((s, k) => s + (k * (k - 1)) / 2, 0), tiesX = ranked(a).ties, tiesY = ranked(b).ties;
    let both = 0;
    for (let i = 0; i < n;) { let j = i + 1; while (j < n && a[order[j]] === a[order[i]] && b[order[j]] === b[order[i]]) j++; both += ((j - i) * (j - i - 1)) / 2; i = j; }
    // The pairs out of order are the swaps a merge sort of y makes once x is in order.
    let v = Float64Array.from(order, (i) => b[i]), w = new Float64Array(n), swaps = 0;
    for (let step = 1; step < n; step *= 2) {
        for (let lo = 0; lo < n; lo += 2 * step) {
            const mid = Math.min(lo + step, n), hi = Math.min(lo + 2 * step, n);
            let i = lo, j = mid, k = lo;
            while (i < mid && j < hi) if (v[j] < v[i]) { swaps += mid - i; w[k++] = v[j++]; } else w[k++] = v[i++];
            while (i < mid) w[k++] = v[i++];
            while (j < hi) w[k++] = v[j++];
        }
        [v, w] = [w, v];
    }
    const all = (n * (n - 1)) / 2, tx = pairs(tiesX), ty = pairs(tiesY), s = all - tx - ty + both - 2 * swaps;
    return { tau: s / Math.sqrt((all - tx) * (all - ty)), s, n, tiesX, tiesY };
}
