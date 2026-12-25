// lib/frame/bootstrap.js — how sure an answer is, found by drawing the data
// again and again; and tests that shuffle instead of trusting a curve.

import { Column, isTyped } from './column.js';
import { normal, studentT } from './distributions.js';
import { Random } from './random.js';
import { complete, mean, present, quantileSorted, sd } from './summary.js';

const isList = (x) => x instanceof Column || isTyped(x) || Array.isArray(x);

/** A mean with its interval by Student's t: `{ mean, low, high, se, n }`. */
export function meanInterval(x, { level = 0.95 } = {}) {
    const v = present(x), n = v.length, m = mean(v), se = sd(v) / Math.sqrt(n), q = studentT(n - 1).beyond((1 - level) / 2);
    return { mean: m, low: m - q * se, high: m + q * se, se, n, level };
}

/**
 * Any statistic with its interval: bootstrap(x, median). Lists whose rows
 * belong together go in one list and are drawn together: bootstrap([x, y],
 * pearson). `method` is 'bca' (put right for lean and changing spread) or
 * 'percentile'. The seed makes it the same each time.
 */
export function bootstrap(x, statistic = mean, { times = 2000, level = 0.95, method = 'bca', seed = 1 } = {}) {
    const many = Array.isArray(x) && x.length && isList(x[0]), lists = many ? complete(...x).lists : [present(x)], n = lists[0].length, r = new Random(seed), drawn = lists.map(() => new Float64Array(n)), of = () => statistic(...drawn);
    if (n < 2) throw new Error(`frame: ${n} values are too few to draw from`);
    const value = statistic(...lists), all = new Float64Array(times);
    for (let k = 0; k < times; k++) { for (let i = 0; i < n; i++) { const j = r.int(n); for (let l = 0; l < lists.length; l++) drawn[l][i] = lists[l][j]; } all[k] = of(); }
    const good = present(all).slice().sort(), a = (1 - level) / 2, warnings = [];
    if (good.length < times) warnings.push(`${times - good.length} of ${times} draws gave no number`);
    let lo = a, hi = 1 - a;
    if (method === 'bca') {
        const z = normal();
        let less = 0;
        for (const v of good) less += v < value ? 1 : v === value ? 0.5 : 0;
        // How the statistic moves as each row is left out; of long lists a thousandth is left out at a time.
        const blocks = Math.min(n, 1000), left = [];
        for (let b = 0; b < blocks; b++) { const from = Math.floor((b * n) / blocks), to = Math.floor(((b + 1) * n) / blocks); left.push(statistic(...lists.map((l) => { const o = new Float64Array(n - (to - from)); o.set(l.subarray(0, from)); o.set(l.subarray(to), from); return o; }))); }
        const m = mean(left);
        let s2 = 0, s3 = 0;
        for (const v of left) { s2 += (m - v) ** 2; s3 += (m - v) ** 3; }
        const z0 = z.at(Math.min(1 - 1e-9, Math.max(1e-9, less / good.length))), lean = s2 > 0 ? s3 / (6 * s2 ** 1.5) : 0, shift = (q) => { const w = z0 + z.at(q); return z.below(z0 + w / (1 - lean * w)); };
        lo = shift(a); hi = shift(1 - a);
    } else if (method !== 'percentile') throw new Error(`frame: a bootstrap's method is 'bca' or 'percentile', not "${method}"`);
    return { value, low: quantileSorted(good, lo), high: quantileSorted(good, hi), se: sd(good), bias: mean(good) - value, n, times, level, method, warnings, draws: all };
}

/**
 * Whether two samples differ in any statistic, by dealing their values out anew:
 * `{ value, p, times }`, value the first's less the second's. With `paired` the
 * two of a pair change places instead.
 */
export function permutationTest(x, y, statistic = mean, { times = 9999, side = 'two', paired = false, seed = 1 } = {}) {
    if (!['two', 'greater', 'less'].includes(side)) throw new Error(`frame: side is 'two', 'greater' or 'less', not "${side}"`);
    const r = new Random(seed), [a, b] = paired ? complete(x, y).lists : [present(x), present(y)], m = a.length, value = statistic(a) - statistic(b), pool = new Float64Array(m + b.length);
    pool.set(a); pool.set(b, m);
    const p = pool.subarray(0, m), q = pool.subarray(m), edge = 1e-12 * Math.abs(value);
    let k = 1;
    for (let t = 0; t < times; t++) {
        if (paired) { for (let i = 0; i < m; i++) if (r.next() & 1) { const h = p[i]; p[i] = q[i]; q[i] = h; } } else r.shuffle(pool);
        const v = statistic(p) - statistic(q);
        if (side === 'greater' ? v >= value - edge : side === 'less' ? v <= value + edge : Math.abs(v) >= Math.abs(value) - edge) k++;
    }
    // The data as they are count as one of the deals, so p is never 0.
    return { value, p: k / (times + 1), times, n: [m, b.length] };
}

/** Rows of a table's columns shared out at random: `split(table, 0.8)` is `[train, test]`. */
export function split(table, share = 0.8, { seed = 1 } = {}) {
    const n = table.rowCount, r = new Random(seed), mark = new Float64Array(n), order = r.shuffle(Array.from({ length: n }, (_, i) => i)), k = Math.round(n * share);
    for (let i = 0; i < k; i++) mark[order[i]] = 1;
    return [table.table().filter((_, i) => mark[i] === 1).table(), table.table().filter((_, i) => mark[i] === 0).table()];
}
