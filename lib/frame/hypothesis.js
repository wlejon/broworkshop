// lib/frame/hypothesis.js — tests, each with its effect and how sure that is.
//
// Samples are lists (arrays, typed arrays, columns), or a table and a formula:
// tTest(a, b), tTest(table, 'height ~ sex'). Missing values are left out. Every
// answer has `test`, `p`, the statistic by its name, `n`, `warnings` (what the
// test takes for granted and these data do not give) and `text`, one line.

import { Column, isTyped } from './column.js';
import { chiSquared, fDistribution, gammaShares, kolmogorovAbove, kolmogorovLimit, lchoose, mannWhitneyShares, normal, signedRankShares, smirnovAbove, studentT } from './distributions.js';
import { expr } from './expr.js';
import { evaluate } from './compile.js';
import { gather, groupRows } from './keys.js';
import { complete, describe, kendall as kendallTau, mean, median, pearson, present, ranked, sorted, spearman, sum, variance } from './summary.js';
import { frame } from './table.js';

const isList = (x) => x instanceof Column || isTyped(x) || Array.isArray(x);
const num = (x) => (Math.abs(x) >= 1e5 || (x && Math.abs(x) < 1e-3) ? x.toExponential(2) : String(Number(x.toPrecision(4))));
const pText = (p) => (p < 1e-15 ? 'p < 1e-15' : p < 1e-3 ? `p = ${p.toExponential(2)}` : `p = ${Number(p.toPrecision(3))}`);
const SIDES = ['two', 'greater', 'less'];
const sideOf = (side) => { if (!SIDES.includes(side)) throw new Error(`frame: side is 'two', 'greater' or 'less', not "${side}"`); return side; };
/** A p-value from a distribution's place, by the side asked. */
const tail = (d, x, side) => (side === 'greater' ? d.above(x) : side === 'less' ? d.below(x) : Math.min(1, 2 * d.above(Math.abs(x))));
/** An estimate's interval, open to one side for a one-sided test. */
const interval = (d, at, se, level, side) => { const q = d.beyond(side === 'two' ? (1 - level) / 2 : 1 - level); return [side === 'less' ? -Infinity : at - q * se, side === 'greater' ? Infinity : at + q * se]; };

/** The lists, their names and the options of a call. */
function samples(args, least = 1) {
    args = [...args];
    const last = args[args.length - 1], options = last && typeof last === 'object' && !isList(last) && args.length > 1 && typeof last.columnArray !== 'function' ? args.pop() : {};
    if (typeof args[1] === 'string') {
        const t = frame(args[0]).table(), m = /^([^~]+)~([^~]+)$/.exec(args[1]);
        if (!m) throw new Error(`frame: a formula is 'value ~ group', not "${args[1]}"`);
        const v = evaluate(expr(m[1].trim()), t.columns, t.rowCount).toFloat64(), by = evaluate(expr(m[2].trim()), t.columns, t.rowCount), g = groupRows([by], t.rowCount), { start, rows } = gather(g.codes, g.size);
        const all = Array.from({ length: g.size }, (_, k) => ({ name: by.get(g.first[k]), list: present(Float64Array.from(rows.subarray(start[k], start[k + 1]), (i) => v[i])) })).filter((x) => x.name !== null && x.list.length).sort((a, b) => (a.name < b.name ? -1 : 1));
        if (all.length < least) throw new Error(`frame: "${args[1]}" gives ${all.length} groups; this test needs ${least}`);
        return { lists: all.map((x) => x.list), names: all.map((x) => String(x.name)), options };
    }
    // One list of lists stands for its lists.
    if (args.length === 1 && Array.isArray(args[0]) && args[0].length && isList(args[0][0])) args = args[0];
    if (args.length < least) throw new Error(`frame: this test needs ${least} lists of numbers`);
    return { lists: args.map(present), names: args.map((_, i) => String.fromCharCode(97 + (i % 26))), options, raw: args };
}
const answer = (test, fields, text) => ({ test, ...fields, warnings: fields.warnings || [], text: `${test}: ${text}` });
/** Things to doubt in lists that ought to be near normal. */
function doubts(lists, names) {
    const out = [];
    lists.forEach((v, i) => {
        const d = describe(v);
        if (d.n < 30 && (Math.abs(d.skewness) > 1.5 || d.kurtosis > 4)) out.push(`${names[i]} is few (${d.n}) and far from normal (skewness ${num(d.skewness)}); mannWhitney or a bootstrap leans on less`);
    });
    return out;
}

// --- means ---------------------------------------------------------------------------------------------

/**
 * Student's test of a mean, or of two: tTest(a, { mu }), tTest(a, b), tTest(a,
 * b, { paired: true }). Variances are not taken for equal unless `equal`
 * (Welch's test). `difference` is the first less the second, `d` Cohen's.
 */
export function tTest(...args) {
    const { lists, names, options, raw } = samples(args), { mu = 0, paired = false, equal = false, side = 'two', level = 0.95 } = options;
    sideOf(side);
    if (lists.length > 2) throw new Error(`frame: a t test compares two groups, and there are ${lists.length} (${names.slice(0, 6).join(', ')}); use anova`);
    if (lists.length === 1 || paired) {
        if (paired && (!raw || lists.length < 2)) throw new Error('frame: a paired test needs two lists in the same order');
        const pair = paired && complete(raw[0], raw[1]).lists, v = pair ? pair[0].map((x, i) => x - pair[1][i]) : lists[0], n = v.length, m = mean(v), s = Math.sqrt(variance(v)), se = s / Math.sqrt(n), t = (m - mu) / se, dist = studentT(n - 1), [low, high] = interval(dist, m, se, level, side);
        const o = { t, df: n - 1, p: tail(dist, t, side), n, [paired ? 'difference' : 'mean']: m, low, high, d: (m - mu) / s, warnings: doubts([v], [paired ? 'the differences' : 'the sample']) };
        return answer(paired ? 'paired t test' : 'one-sample t test', o, `${paired ? 'mean difference' : 'mean'} ${num(m)} (${level * 100}% ${num(low)} to ${num(high)}), t = ${num(t)}, df = ${n - 1}, ${pText(o.p)}`);
    }
    const [a, b] = lists, na = a.length, nb = b.length, va = variance(a), vb = variance(b), diff = mean(a) - mean(b), pooled = ((na - 1) * va + (nb - 1) * vb) / (na + nb - 2);
    const se = Math.sqrt(equal ? pooled * (1 / na + 1 / nb) : va / na + vb / nb), df = equal ? na + nb - 2 : (va / na + vb / nb) ** 2 / ((va / na) ** 2 / (na - 1) + (vb / nb) ** 2 / (nb - 1));
    const t = (diff - mu) / se, dist = studentT(df), [low, high] = interval(dist, diff, se, level, side), p = tail(dist, t, side);
    return answer(equal ? 't test' : "Welch's t test", { t, df, p, n: [na, nb], means: [mean(a), mean(b)], groups: names, difference: diff, low, high, d: diff / Math.sqrt(pooled), warnings: doubts(lists, names) }, `${names[0]} less ${names[1]} = ${num(diff)} (${level * 100}% ${num(low)} to ${num(high)}), t = ${num(t)}, df = ${num(df)}, ${pText(p)}`);
}

/** Whether the means of several groups differ: anova(a, b, c) or anova(table, 'y ~ g'); `equal: false` is Welch's. */
export function anova(...args) {
    const { lists, names, options: { equal = true } } = samples(args, 2), k = lists.length, n = lists.reduce((s, v) => s + v.length, 0), means = lists.map(mean), vars = lists.map(variance);
    const all = lists.reduce((s, v) => s + sum(v), 0) / n, between = lists.reduce((s, v, i) => s + v.length * (means[i] - all) ** 2, 0), within = lists.reduce((s, v, i) => s + (v.length > 1 ? (v.length - 1) * vars[i] : 0), 0);
    let F, df = [k - 1, n - k];
    if (equal) F = between / (k - 1) / (within / (n - k));
    else {
        const w = lists.map((v, i) => v.length / vars[i]), W = w.reduce((a, b) => a + b, 0), m = means.reduce((s, x, i) => s + w[i] * x, 0) / W, h = lists.reduce((s, v, i) => s + (1 - w[i] / W) ** 2 / (v.length - 1), 0) / (k * k - 1);
        F = means.reduce((s, x, i) => s + w[i] * (x - m) ** 2, 0) / (k - 1) / (1 + 2 * (k - 2) * h);
        df = [k - 1, 1 / (3 * h)];
    }
    const p = fDistribution(...df).above(F), warnings = doubts(lists, names), spread = Math.max(...vars) / Math.min(...vars);
    if (equal && spread > 4) warnings.push(`the variances are ${num(spread)} times apart; equal: false does not take them for equal`);
    return answer(equal ? 'one-way ANOVA' : "Welch's ANOVA", { F, df, p, n: lists.map((v) => v.length), groups: names, means, eta2: between / (between + within), between, within, warnings }, `F = ${num(F)}, df = ${df.map(num).join(', ')}, ${pText(p)}; the groups account for ${num((100 * between) / (between + within))}% of the variance`);
}

// --- ranks ------------------------------------------------------------------------------------------------

/**
 * Whether one of two samples tends to be the greater. `u` counts the pairs in
 * which the first is; `greater` is their share. Exact for small samples without
 * ties, else from a normal, corrected for ties and for steps.
 */
export function mannWhitney(...args) {
    const { lists, names, options: { side = 'two', exact } } = samples(args, 2);
    sideOf(side);
    if (lists.length !== 2) throw new Error(`frame: this test compares two groups, and there are ${lists.length}; use kruskal`);
    const [a, b] = lists, m = a.length, n = b.length, all = new Float64Array(m + n);
    all.set(a); all.set(b, m);
    const { ranks, ties } = ranked(all), u = ranks.subarray(0, m).reduce((s, x) => s + x, 0) - (m * (m + 1)) / 2, warnings = [];
    let p, z = null;
    if (exact && ties.length) warnings.push('there are ties, so that no exact answer is given');
    const how = !ties.length && (exact ?? (m < 50 && n < 50));
    if (how) { const c = mannWhitneyShares(m, n); let lo = 0, hi = 0; for (let i = 0; i <= m * n; i++) { if (i <= u) lo += c[i]; if (i >= u) hi += c[i]; } p = side === 'greater' ? hi : side === 'less' ? lo : Math.min(1, 2 * Math.min(lo, hi)); }
    else {
        const N = m + n, sd = Math.sqrt(((m * n) / 12) * (N + 1 - ties.reduce((s, t) => s + t ** 3 - t, 0) / (N * (N - 1)))), off = u - (m * n) / 2, step = side === 'two' ? Math.sign(off) * 0.5 : side === 'greater' ? 0.5 : -0.5;
        z = (off - step) / sd; p = tail(normal(), z, side);
    }
    const share = u / (m * n);
    return answer('Mann-Whitney test', { u, z, p, exact: how, n: [m, n], groups: names, medians: [median(a), median(b)], greater: share, effect: 2 * share - 1, warnings }, `${names[0]} is the greater in ${num(share * 100)}% of pairs, U = ${u}, ${pText(p)}`);
}
/** Whether the differences of pairs, or one list, lie about 0 (Wilcoxon's signed ranks). */
export function signedRank(...args) {
    const { options: { mu = 0, side = 'two' }, raw } = samples(args);
    sideOf(side);
    if (!raw) throw new Error('frame: signed ranks need one list of differences, or two lists in the same order, not a formula');
    const d = (raw.length > 1 ? (([x, y]) => x.map((v, i) => v - y[i]))(complete(raw[0], raw[1]).lists) : present(raw[0])).map((x) => x - mu).filter((x) => x !== 0), n = d.length, { ranks, ties } = ranked(d.map(Math.abs));
    let v = 0;
    for (let i = 0; i < n; i++) if (d[i] > 0) v += ranks[i];
    const zeros = (raw.length > 1 ? complete(raw[0], raw[1]).lists[0].length : present(raw[0]).length) - n, exact = !ties.length && !zeros && n < 50;
    let p, z = null;
    if (exact) { const c = signedRankShares(n); let lo = 0, hi = 0; c.forEach((x, i) => { if (i <= v) lo += x; if (i >= v) hi += x; }); p = side === 'greater' ? hi : side === 'less' ? lo : Math.min(1, 2 * Math.min(lo, hi)); }
    else { const off = v - (n * (n + 1)) / 4, sd = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24 - ties.reduce((s, t) => s + t ** 3 - t, 0) / 48); z = (off - (side === 'two' ? Math.sign(off) * 0.5 : side === 'greater' ? 0.5 : -0.5)) / sd; p = tail(normal(), z, side); }
    return answer('Wilcoxon signed rank test', { v, z, p, exact, n, zeros, median: median(d) + mu }, `V = ${v} of ${n} differences${zeros ? ` (${zeros} of 0 left out)` : ''}, ${pText(p)}`);
}
/** Whether several groups differ, by ranks. */
export function kruskal(...args) {
    const { lists, names } = samples(args, 2), n = lists.reduce((s, v) => s + v.length, 0), all = new Float64Array(n);
    let at = 0;
    for (const v of lists) { all.set(v, at); at += v.length; }
    const { ranks, ties } = ranked(all);
    let h = 0; at = 0;
    for (const v of lists) { let r = 0; for (let i = 0; i < v.length; i++) r += ranks[at++]; h += (r * r) / v.length; }
    h = ((12 / (n * (n + 1))) * h - 3 * (n + 1)) / (1 - ties.reduce((s, t) => s + t ** 3 - t, 0) / (n ** 3 - n));
    const df = lists.length - 1, p = chiSquared(df).above(h);
    return answer('Kruskal-Wallis test', { h, df, p, n: lists.map((v) => v.length), groups: names, medians: lists.map(median) }, `H = ${num(h)}, df = ${df}, ${pText(p)}`);
}

// --- counts ----------------------------------------------------------------------------------------------------

/**
 * Chi-square: of a table of counts [[...], [...]]; of a table's two columns,
 * chiSquare(table, 'smoker', 'sex'); or of one list of counts against `expected`
 * shares (even ones when none are given).
 */
export function chiSquare(first, ...rest) {
    let counts = first, labels = null, options = rest[0] || {};
    if (typeof rest[0] === 'string') {
        const t = frame(first).table(), [a, b] = [t.column(rest[0]), t.column(rest[1])], ga = groupRows([a], t.rowCount), gb = groupRows([b], t.rowCount), order = (c, g) => Array.from({ length: g.size }, (_, k) => k).filter((k) => !c.isNull(g.first[k])).sort((x, y) => (c.get(g.first[x]) < c.get(g.first[y]) ? -1 : 1)), oa = order(a, ga), ob = order(b, gb);
        const all = Array.from({ length: ga.size }, () => new Array(gb.size).fill(0));
        for (let i = 0; i < t.rowCount; i++) all[ga.codes[i]][gb.codes[i]]++;
        counts = oa.map((i) => ob.map((j) => all[i][j]));
        labels = { rows: oa.map((k) => a.get(ga.first[k])), columns: ob.map((k) => b.get(gb.first[k])) };
        options = rest[2] || {};
    }
    const warnings = [], few = (e) => { const k = e.filter((x) => x < 5).length; if (k > e.length / 5) warnings.push(`${k} of ${e.length} expected counts are under 5, too few for the chi-square curve; ${e.length === 4 ? 'use fisher' : 'join some groups'}`); };
    if (!isList(counts[0])) {
        const o = Array.from(counts, Number), n = sum(o), given = options.expected ? Array.from(options.expected, Number) : o.map(() => 1), of = sum(given), e = given.map((x) => (x / of) * n), chi2 = o.reduce((s, x, i) => s + (x - e[i]) ** 2 / e[i], 0), df = o.length - 1 - (options.fitted || 0), p = chiSquared(df).above(chi2);
        few(e);
        return answer('chi-square test of fit', { chi2, df, p, n, expected: e, residuals: o.map((x, i) => (x - e[i]) / Math.sqrt(e[i])), warnings }, `χ² = ${num(chi2)}, df = ${df}, ${pText(p)}`);
    }
    const O = Array.from(counts, (r) => Array.from(r, Number)), R = O.map(sum), C = O[0].map((_, j) => sum(O.map((r) => r[j]))), n = sum(R), E = O.map((_, i) => C.map((c) => (R[i] * c) / n));
    if (R.some((x) => !x) || C.some((x) => !x)) throw new Error('frame: a row or column of these counts is all 0; leave it out');
    // Yates's step of a half, on two by two, only where it is asked for.
    const step = options.yates && O.length === 2 && C.length === 2 ? Math.min(0.5, Math.abs(O[0][0] - E[0][0])) : 0;
    let chi2 = 0;
    O.forEach((r, i) => r.forEach((x, j) => { chi2 += (Math.abs(x - E[i][j]) - step) ** 2 / E[i][j]; }));
    const df = (R.length - 1) * (C.length - 1), p = chiSquared(df).above(chi2), v = Math.sqrt(chi2 / (n * Math.min(R.length - 1, C.length - 1)));
    few(E.flat());
    return answer('chi-square test of independence', { chi2, df, p, n, cramersV: v, counts: O, ...(labels ? { labels } : {}), expected: E, residuals: O.map((r, i) => r.map((x, j) => (x - E[i][j]) / Math.sqrt(E[i][j]))), warnings }, `χ² = ${num(chi2)}, df = ${df}, ${pText(p)}, Cramér's V = ${num(v)}`);
}
/** Fisher's exact test of two by two counts; `odds` is their own ratio, its interval from the logs. */
export function fisher([[a, b], [c, d]], { side = 'two', level = 0.95 } = {}) {
    sideOf(side);
    const m = a + b, n = c + d, k = a + c, lo = Math.max(0, k - n), hi = Math.min(k, m), f = (x) => Math.exp(lchoose(m, x) + lchoose(n, k - x) - lchoose(m + n, k)), here = f(a);
    let p = 0;
    for (let x = lo; x <= hi; x++) { const q = f(x); if (side === 'greater' ? x >= a : side === 'less' ? x <= a : q <= here * (1 + 1e-7)) p += q; }
    p = Math.min(1, p);
    const odds = (a * d) / (b * c), gap = normal().beyond((1 - level) / 2) * Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d), low = odds * Math.exp(-gap), high = odds * Math.exp(gap);
    return answer("Fisher's exact test", { p, odds, low: low === low ? low : 0, high: high === high ? high : Infinity, n: m + n }, `odds ratio ${num(odds)}, ${pText(p)}`);
}
/** A share of `n` and its interval (Wilson's). */
export function proportion(k, n, { level = 0.95 } = {}) {
    const z = normal().beyond((1 - level) / 2), p = k / n, d = 1 + (z * z) / n, mid = (p + (z * z) / (2 * n)) / d, half = (z / d) * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
    return { share: p, low: Math.max(0, mid - half), high: Math.min(1, mid + half), n, level };
}

// --- shapes --------------------------------------------------------------------------------------------------------

/**
 * Kolmogorov and Smirnov's test: of two samples, or of one and a distribution
 * (its `below`, or a function): ksTest(x, normal(0, 1)).
 */
export function ksTest(x, other) {
    const a = sorted(x), m = a.length, warnings = [];
    if (isList(other)) {
        const b = sorted(other), n = b.length;
        let i = 0, j = 0, d = 0, tied = false;
        while (i < m && j < n) { const v = Math.min(a[i], b[j]), i0 = i, j0 = j; while (i < m && a[i] === v) i++; while (j < n && b[j] === v) j++; if (i > i0 && j > j0) tied = true; d = Math.max(d, Math.abs(i / m - j / n)); }
        const exact = !tied && m * n < 10000, p = exact ? smirnovAbove(m, n, d) : kolmogorovLimit(Math.sqrt((m * n) / (m + n)) * d);
        if (tied) warnings.push('values shared by both samples make p a little too great');
        return answer('two-sample Kolmogorov-Smirnov test', { D: d, p, exact, n: [m, n], warnings }, `D = ${num(d)}, ${pText(p)}`);
    }
    const f = typeof other === 'function' ? other : other && other.below;
    if (!f) throw new Error('frame: ksTest needs a second sample or a distribution, such as normal(0, 1)');
    let d = 0;
    for (let i = 0; i < m; i++) { const q = f(a[i]); d = Math.max(d, q - i / m, (i + 1) / m - q); }
    const p = kolmogorovAbove(m, d);
    warnings.push('p holds for a distribution named beforehand; for one fitted to these data it is too great');
    return answer('Kolmogorov-Smirnov test', { D: d, p, n: m, warnings }, `D = ${num(d)}, ${pText(p)}`);
}

const poly = (c, x) => c.reduceRight((s, k) => s * x + k, 0);
/** Shapiro and Wilk's test for a normal distribution (Royston 1995), of 3 to 5000 values. */
export function shapiro(x) {
    const v = sorted(x), n = v.length;
    if (n < 3 || n > 5000) throw new Error(`frame: the Shapiro-Wilk test takes 3 to 5000 values, not ${n}`);
    if (v[0] === v[n - 1]) throw new Error('frame: all values are the same');
    const half = Math.floor(n / 2), z = normal(), m = Array.from({ length: half }, (_, i) => -z.at((i + 1 - 0.375) / (n + 0.25))), a = new Float64Array(half);
    if (n === 3) a[0] = Math.SQRT1_2;
    else {
        const all = 2 * m.reduce((s, q) => s + q * q, 0), size = Math.sqrt(all), r = 1 / Math.sqrt(n), a1 = poly([0, 0.221157, -0.147981, -2.07119, 4.434685, -2.706056], r) + m[0] / size;
        let from = 1, by;
        a[0] = a1;
        if (n > 5) { a[1] = poly([0, 0.042981, -0.293762, -1.752461, 5.682633, -3.582633], r) + m[1] / size; from = 2; by = Math.sqrt((all - 2 * m[0] ** 2 - 2 * m[1] ** 2) / (1 - 2 * a1 ** 2 - 2 * a[1] ** 2)); } else by = Math.sqrt((all - 2 * m[0] ** 2) / (1 - 2 * a1 ** 2));
        for (let i = from; i < half; i++) a[i] = m[i] / by;
    }
    let b = 0;
    for (let i = 0; i < half; i++) b += a[i] * (v[n - 1 - i] - v[i]);
    const W = Math.min(1, (b * b) / ((n - 1) * variance(v))), y = Math.log(1 - W), l = Math.log(n);
    let p;
    if (n === 3) p = Math.max(0, (6 / Math.PI) * (Math.asin(Math.sqrt(W)) - Math.asin(Math.sqrt(0.75))));
    else if (n <= 11) { const g = poly([-2.273, 0.459], n); p = y >= g ? 1e-99 : normal(poly([0.544, -0.39978, 0.025054, -6.714e-4], n), Math.exp(poly([1.3822, -0.77857, 0.062767, -0.0020322], n))).above(-Math.log(g - y)); }
    else p = normal(poly([-1.5861, -0.31082, -0.083751, 0.0038915], l), Math.exp(poly([-0.4803, -0.082676, 0.0030302], l))).above(y);
    return answer('Shapiro-Wilk test', { W, p, n, warnings: n > 500 ? ['with this many values even a harmless bend is "significant"; look at the skewness and at a figure'] : [] }, `W = ${num(W)}, ${pText(p)}`);
}

// --- together ----------------------------------------------------------------------------------------------------------

/** How two lists go together: `{ r, p, low, high, n }`; `method` 'pearson', 'spearman' or 'kendall'. */
export function correlation(x, y, { method = 'pearson', level = 0.95 } = {}) {
    const { lists: [a, b] } = complete(x, y), n = a.length, warnings = [];
    if (method === 'kendall') {
        const { tau, s, tiesX, tiesY } = kendallTau(a, b), t = (l, f) => l.reduce((q, k) => q + f(k), 0), g = (k) => k * (k - 1) * (2 * k + 5), v0 = n * (n - 1) * (2 * n + 5);
        const v = (v0 - t(tiesX, g) - t(tiesY, g)) / 18 + (t(tiesX, (k) => k * (k - 1)) * t(tiesY, (k) => k * (k - 1))) / (2 * n * (n - 1)) + (t(tiesX, (k) => k * (k - 1) * (k - 2)) * t(tiesY, (k) => k * (k - 1) * (k - 2))) / (9 * n * (n - 1) * (n - 2)), z = s / Math.sqrt(v), p = tail(normal(), z, 'two');
        return answer("Kendall's tau-b", { r: tau, z, p, n }, `τ = ${num(tau)}, n = ${n}, ${pText(p)}`);
    }
    if (method !== 'pearson' && method !== 'spearman') throw new Error(`frame: no correlation "${method}"; there are pearson, spearman and kendall`);
    const r = method === 'pearson' ? pearson(a, b) : spearman(a, b), t = r * Math.sqrt((n - 2) / (1 - r * r)), p = tail(studentT(n - 2), t, 'two');
    // Fisher's z; ranks spread a little wider (Bonett and Wright).
    const gap = normal().beyond((1 - level) / 2) * Math.sqrt((method === 'pearson' ? 1 : 1 + (r * r) / 2) / (n - 3)), low = Math.tanh(Math.atanh(r) - gap), high = Math.tanh(Math.atanh(r) + gap);
    if (method === 'pearson' && n > 5) { const s = spearman(a, b); if (Math.abs(s - r) > 0.2) warnings.push(`by ranks it is ${num(s)}: the relation is bent, or a few points make it`); }
    return answer(method === 'pearson' ? "Pearson's correlation" : "Spearman's correlation", { r, t, df: n - 2, p, low, high, n, warnings }, `r = ${num(r)} (${level * 100}% ${num(low)} to ${num(high)}), n = ${n}, ${pText(p)}`);
}
/** Every pair of a table's number columns: `{ names, r, n }`, r a list of rows. Each pair uses the rows that have both. */
export function correlations(data, { columns, method = 'pearson' } = {}) {
    const t = frame(data).table(), names = columns || t.schema.filter((c) => ['f64', 'f32', 'i32', 'bool'].includes(c.type)).map((c) => c.name), v = names.map((k) => t.column(k).toFloat64()), f = { pearson, spearman, kendall: (a, b) => kendallTau(a, b).tau }[method];
    if (!f) throw new Error(`frame: no correlation "${method}"; there are pearson, spearman and kendall`);
    const r = names.map(() => new Array(names.length).fill(1)), n = r.map((x) => [...x]);
    for (let i = 0; i < names.length; i++) for (let j = 0; j <= i; j++) { r[i][j] = r[j][i] = i === j ? 1 : f(v[i], v[j]); n[i][j] = n[j][i] = complete(v[i], v[j]).rows.length; }
    return { names, r, n };
}

/** P-values made to hold together when many were taken: 'holm', 'bonferroni', or 'bh' for the share of false finds. */
export function adjust(ps, method = 'holm') {
    const p = Array.from(ps), n = p.length, order = p.map((_, i) => i).sort((a, b) => p[a] - p[b]), out = new Array(n);
    if (method === 'bonferroni') return p.map((x) => Math.min(1, x * n));
    if (method === 'holm') { let top = 0; order.forEach((i, k) => { top = Math.max(top, Math.min(1, p[i] * (n - k))); out[i] = top; }); return out; }
    if (method === 'bh') { let least = 1; for (let k = n - 1; k >= 0; k--) { least = Math.min(least, (p[order[k]] * n) / (k + 1)); out[order[k]] = least; } return out; }
    throw new Error(`frame: no way "${method}" to adjust; there are holm, bonferroni and bh`);
}
/** Each two of several groups by Welch's t test (or `test`), the p-values adjusted together. */
export function pairwise(...args) {
    const { lists, names, options: { test = tTest, method = 'holm' } } = samples(args, 2), out = [];
    for (let i = 0; i < lists.length; i++) for (let j = i + 1; j < lists.length; j++) { const r = test(lists[i], lists[j]); out.push({ a: names[i], b: names[j], ...(r.difference === undefined ? {} : { difference: r.difference }), p: r.p }); }
    adjust(out.map((o) => o.p), method).forEach((p, i) => { out[i].adjusted = p; });
    return out;
}

/** Whether a series is more than noise up to `lags` (Ljung and Box). */
export function ljungBox(x, lags = 10, fitted = 0) {
    const v = present(x), n = v.length, m = mean(v), all = v.reduce((s, a) => s + (a - m) ** 2, 0);
    let q = 0;
    for (let k = 1; k <= lags; k++) { let s = 0; for (let i = k; i < n; i++) s += (v[i] - m) * (v[i - k] - m); q += (s / all) ** 2 / (n - k); }
    q *= n * (n + 2);
    const df = lags - fitted, p = gammaShares(df / 2, q / 2)[1];
    return answer('Ljung-Box test', { q, df, p, n }, `Q = ${num(q)}, df = ${df}, ${pText(p)}`);
}
