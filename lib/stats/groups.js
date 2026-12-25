// lib/stats/groups.js — does a number, or a kind, differ between groups?
//
//   compare(t, 'mpg ~ am')                          Welch's t test, or ranks where few values lean far
//   compare(t, 'mpg ~ cyl', { test: 'anova' })      with Tukey's intervals for each two
//   compare(t, 'extra ~ drug', { pair: 'subject' })
//   compare(t, 'smoker ~ sex')                      a kind: counts.js

import { ecdf, errorbar, figure, box, line, strip, violin } from '/lib/figure/index.js';
import { adjust, anova, describe, kruskal, ksTest, mannWhitney, meanInterval, median, normal, ranked, shapiro, signedRank, tTest } from '/lib/frame/index.js';
import { Answer, SURE, decimals, granted, inWords, isNumbers, list, num, pText, percentOf, plural, refuse, sizeOf, span, twoSides } from './answer.js';
import { counted } from './counts.js';
import { noncentralF, shiftAbove0, shiftOfT, studentizedRange } from './distributions.js';

const TESTS = ['auto', 'welch', 'student', 'anova', 'ranks', 'ks'], TWO = [0.2, 0.5, 0.8], MANY = [0.01, 0.06, 0.14];
const leans = (g) => g.n < 30 && (Math.abs(g.skewness) > 1.5 || g.kurtosis > 4);

/**
 * Levene's test of equal spread, by distances from the medians (Brown and Forsythe):
 * `{ F, df, p }` of lists of numbers.
 */
export function levene(lists) {
    const far = lists.map((v) => { const m = median(v); return v.map((x) => Math.abs(x - m)); });
    if (far.every((v) => describe(v).sd === 0)) return { F: NaN, df: [lists.length - 1, 0], p: NaN };
    const { F, df, p } = anova(far);
    return { F, df, p };
}

/** What differs between groups: options `test` (above), `pair` a column that says which rows belong together, `level`, `anyway`. */
export function compare(data, formula, options = {}) {
    const { test = 'auto', pair = null, level = 0.95, anyway = false } = options, { t, value, by } = twoSides(data, formula), V = value.column, B = by.column;
    if (V.type === 'string' || V.type === 'bool') return counted(t, value, by, options);
    if (!TESTS.includes(test)) refuse(`there is no test '${test}' of a number; there are ${TESTS.join(', ')}`);
    if (!isNumbers(V)) refuse(`${value.name} holds dates; compare a number, such as the days since one of them`);
    const v = V.toFloat64(), parts = new Map();
    let gone = 0;
    for (let i = 0; i < v.length; i++) {
        if (v[i] !== v[i] || B.isNull(i)) { gone++; continue; }
        const k = B.get(i), id = inWords(k);
        if (!parts.has(id)) { if (parts.size >= 30) refuse(`${by.name} has more than 30 different values, too many for groups; put them in classes, or ask what goes with ${value.name} by regress()`); parts.set(id, { name: id, key: k, rows: [] }); }
        parts.get(id).rows.push(i);
    }
    const all = [...parts.values()].sort((a, b) => (a.key < b.key ? -1 : 1)).map((g) => { const x = Float64Array.from(g.rows, (i) => v[i]), d = describe(x); return { ...g, list: x, ...d }; }), cautions = [];
    if (gone) cautions.push(`${plural(gone, 'row')} without ${value.name} or ${by.name} ${gone === 1 ? 'is' : 'are'} left out`);
    const alone = all.filter((g) => g.n < 2), groups = all.filter((g) => g.n >= 2);
    if (alone.length) cautions.push(`${list(alone.map((g) => g.name))} ${alone.length === 1 ? 'has' : 'have'} one value only and ${alone.length === 1 ? 'is' : 'are'} left out`);
    if (groups.length < 2) refuse(`${by.name} gives ${plural(groups.length, 'group')} with two values of ${value.name} or more, and a comparison needs two`);
    if (groups.every((g) => g.sd === 0)) refuse(`${value.name} is the same all through each group, so there is no spread to judge a difference by`);
    const ctx = { t, value, by, groups, cautions, level, test, anyway, y: value.name };
    if (pair) return paired(ctx, pair);
    for (const g of groups) if (g.n < 5) cautions.push(`${g.name} has only ${g.n} values`);
    if (test === 'ks') return shapes(ctx);
    if (test === 'student' && groups.length > 2) refuse(`Student's test compares two groups and ${by.name} has ${groups.length}; use test: 'anova'`);
    // Welch's analysis of three groups and more weighs each by its spread, and has no weight for one without any.
    const flat = groups.length > 2 ? groups.filter((g) => g.sd === 0) : [];
    if (test === 'welch' && flat.length) refuse(`${list(flat.map((g) => g.name))} ${flat.length === 1 ? 'has' : 'have'} the same value in every row, and this test weighs each group by its spread; use test: 'ranks'`);
    const lean = groups.filter((g) => leans(g) || flat.includes(g));
    return test === 'ranks' || (test === 'auto' && lean.length) ? byRanks(ctx, lean) : byMeans(ctx, lean);
}

// --- means -------------------------------------------------------------------------------------------------------

/** Whether means may be trusted to lie about the truth as a normal has it: by shape for few values, by number for many. */
function nearNormal(g) {
    const lean = `skewness ${num(g.skewness, 1)}`;
    if (g.n >= 30) return Math.abs(g.skewness) < 3 ? null : `${g.name}: ${lean}`;
    if (g.n < 3 || g.sd === 0) return null;
    const { p } = shapiro(g.list);
    return p < SURE ? `${g.name}: ${lean}, Shapiro-Wilk ${pText(p)}` : null;
}
function takenByMeans(groups, equal) {
    const lists = groups.map((g) => g.list), odd = groups.map(nearNormal).filter(Boolean), L = levene(lists), far = Math.max(...groups.map((g) => g.sd)) / Math.min(...groups.map((g) => g.sd)), uneven = L.p < SURE;
    return [
        granted('each row is another subject', null, 'give pair, or use mixed(), when several rows are of one'),
        granted('values near normal, or many of them', !odd.length, odd.length ? odd.join('; ') : `${num(Math.min(...groups.map((g) => g.n)))} or more in each group, none leaning far`),
        granted('groups spread alike', equal ? !uneven : true, `${equal ? '' : 'not needed by this test; '}Levene ${L.p >= 0 ? pText(L.p) : 'not to be had'}, the widest ${Number.isFinite(far) ? num(far, 1) : 'many'} times the narrowest`),
    ];
}

function byMeans(ctx, lean) {
    const { groups, y, by, level, test, cautions, anyway } = ctx, equal = test === 'student' || test === 'anova', lists = groups.map((g) => g.list), assumptions = takenByMeans(groups, equal), k = groups.length;
    const ratio = Math.max(...groups.map((g) => g.sd ** 2)) / Math.min(...groups.map((g) => g.sd ** 2)), size = Math.max(...groups.map((g) => g.n)) / Math.min(...groups.map((g) => g.n));
    if (equal && ratio > 4 && size > 1.5 && !anyway) refuse(`this test takes the groups to be spread alike; their variances are ${num(ratio, 1)} times apart and their sizes ${num(size, 1)} times, which makes its p wrong. Leave test out: Welch's does not need it`);
    for (const g of lean) if (g.sd > 0) cautions.push(`${g.name} has ${g.n} values that lean far to one side: its mean hangs on a few of them; test: 'ranks' leans on less`);
    for (const g of groups) { const m = meanInterval(g.list, { level }); g.low = m.low; g.high = m.high; }
    const order = [...groups].sort((a, b) => b.mean - a.mean), hi = order[0], lo = order[k - 1], n = groups.reduce((s, g) => s + g.n, 0);
    const base = { kind: 'means', y, by: by.name, groups, n, level, cautions, assumptions, draw: (o) => pictured(ctx, o, 'mean') };
    if (k === 2) {
        const r = tTest(hi.list, lo.list, { equal, level }), df = n - 2, pooled = Math.sqrt(((hi.n - 1) * hi.sd ** 2 + (lo.n - 1) * lo.sd ** 2) / df), root = Math.sqrt(1 / hi.n + 1 / lo.n), J = 1 - 3 / (4 * df - 1), g = (J * r.difference) / pooled, [a, b] = shiftOfT(r.difference / pooled / root, df, level).map((s) => J * s * root), d = decimals((r.high - r.low) / 2), clear = r.p < SURE;
        return new Answer({
            ...base, p: r.p, estimate: r.difference, low: r.low, high: r.high, statistic: { t: r.t, df: r.df }, between: [hi.name, lo.name],
            effect: { name: "Hedges' g", value: g, low: a, high: b, text: `Effect: ${num(g, 2)} standard deviations (Hedges' g, ${span(a, b, 2)}), ${sizeOf(g, TWO)} by Cohen's rule of thumb.` },
            sentence: clear ? `${y} is ${num(r.difference, d)} higher for ${hi.name} than for ${lo.name}: ${num(hi.mean, d)} against ${num(lo.mean, d)} on average (${percentOf(level)} interval of the difference ${span(r.low, r.high, d)}, ${pText(r.p)}).`
                : `These data do not settle whether ${y} differs between ${hi.name} and ${lo.name}: ${num(hi.mean, d)} against ${num(lo.mean, d)} on average, and the difference could be anything from ${span(r.low, r.high, d)} (${percentOf(level)} interval, ${pText(r.p)}).`,
            method: equal ? "Student's t test, which takes the groups to be spread alike" : "Welch's t test, which does not take the groups to be spread alike",
        });
    }
    const r = anova(lists, { equal }), pairs = equal ? tukey(groups, r, level) : gamesHowell(groups, level), eta = r.eta2, N = n, all = groups.reduce((s, g) => s + g.n * g.mean, 0) / n;
    // The share of variance is told of the plain table; its interval by F's own shift.
    const F = r.between / (k - 1) / (r.within / (n - k)), [la, lb] = shiftAbove0(F, (s) => noncentralF(k - 1, n - k, s), level), omega = Math.max(0, (r.between - (k - 1) * (r.within / (n - k))) / (r.between + r.within + r.within / (n - k)));
    return new Answer({
        ...base, p: r.p, statistic: { F: r.F, df: r.df }, pairs, mean: all,
        effect: { name: 'eta squared', value: eta, low: la / (la + N), high: lb / (lb + N), omega2: omega, text: `Effect: ${by.name} accounts for ${num(100 * eta)}% of the variance (eta squared, ${num((100 * la) / (la + N))}% to ${num((100 * lb) / (lb + N))}%; ${num(100 * omega)}% once chance is taken off), ${sizeOf(eta, MANY)} by Cohen's rule of thumb.` },
        sentence: severally(ctx, r.p, pairs, hi, lo, (g, d) => num(g.mean, d), 'average'),
        table: pairTable(pairs), method: equal ? "one-way analysis of variance, then Tukey and Kramer's intervals for each two groups" : "Welch's analysis of variance, then Games and Howell's intervals for each two groups; neither takes them to be spread alike",
    });
}

/** A sentence for three groups and more, from the pairs that are clearly apart. */
function severally({ y, by, groups, level }, p, pairs, hi, lo, show, noun) {
    const k = groups.length, apart = pairs.filter((q) => q.p < SURE), top = pairs.find((q) => (q.a === hi.name && q.b === lo.name) || (q.a === lo.name && q.b === hi.name)), half = top.low === undefined ? hi.sd / 10 : (top.high - top.low) / 2, d = decimals(half), away = top.a === hi.name ? 1 : -1;
    const ends = `the ${noun} runs from ${show(lo, d)} for ${lo.name} to ${show(hi, d)} for ${hi.name}`;
    if (!(p < SURE)) return `These data do not settle whether ${y} differs between the ${num(k)} groups of ${by.name}: ${ends} (${pText(p)}).`;
    const by2 = top.p < SURE && top.low !== undefined ? `, ${num(away * top.difference, d)} apart (${percentOf(level)} interval ${away > 0 ? span(top.low, top.high, d) : span(-top.high, -top.low, d)})` : '';
    const told = !apart.length ? 'yet no two groups are clearly apart by themselves' : apart.length === pairs.length ? `all ${num(pairs.length)} pairs are clearly apart` : `clearly apart ${apart.length === 1 ? 'is' : 'are'} ${list(apart.slice(0, 6).map((q) => `${q.a} from ${q.b}`))}${apart.length > 6 ? ` and ${num(apart.length - 6)} more of ${num(pairs.length)} pairs` : ''}`;
    return `${y} differs between the ${num(k)} groups of ${by.name} (${pText(p)}): ${ends}${by2}; ${told}.`;
}
const pairTable = (pairs) => pairs.map((q) => `  ${q.a} less ${q.b}: ${q.low === undefined ? `z = ${num(q.z, 2)}` : `${num(q.difference, decimals((q.high - q.low) / 2))} (${span(q.low, q.high)})`}, ${pText(q.p)}`).join('\n');
const twos = (groups, f) => groups.flatMap((a, i) => groups.slice(i + 1).map((b) => ({ a: a.name, b: b.name, ...f(a, b) })));

/** Tukey's honest differences: every two groups at once, `level` for all intervals together. */
function tukey(groups, r, level) {
    const [, df] = r.df, s2 = r.within / df, Q = studentizedRange(groups.length, df), q = Q.beyond(1 - level);
    return twos(groups, (a, b) => { const difference = a.mean - b.mean, se = Math.sqrt((s2 / 2) * (1 / a.n + 1 / b.n)); return { difference, low: difference - q * se, high: difference + q * se, p: Q.above(Math.abs(difference) / se) }; });
}
/** The same by each pair's own spread. */
function gamesHowell(groups, level) {
    return twos(groups, (a, b) => {
        const va = a.sd ** 2 / a.n, vb = b.sd ** 2 / b.n, difference = a.mean - b.mean, se = Math.sqrt((va + vb) / 2);
        if (!(se > 0)) return { difference, low: difference, high: difference, p: difference ? 0 : 1 };
        const Q = studentizedRange(groups.length, (va + vb) ** 2 / (va ** 2 / (a.n - 1) + vb ** 2 / (b.n - 1))), q = Q.beyond(1 - level);
        return { difference, low: difference - q * se, high: difference + q * se, p: Q.above(Math.abs(difference) / se) };
    });
}

// --- ranks ----------------------------------------------------------------------------------------------------------

/** The middle of all differences between two lists, with its interval from the ranks (Hodges and Lehmann); null for very long lists. */
function shiftBetween(a, b, level) {
    const m = a.length, n = b.length;
    if (m * n > 4e6) return null;
    const d = new Float64Array(m * n);
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) d[i * n + j] = a[i] - b[j];
    d.sort();
    const k = Math.max(0, Math.round((m * n) / 2 - normal().beyond((1 - level) / 2) * Math.sqrt((m * n * (m + n + 1)) / 12)) - 1);
    return { value: median(d), low: d[k], high: d[d.length - 1 - k] };
}

function byRanks(ctx, lean) {
    const { groups, y, by, level, cautions } = ctx, k = groups.length, lists = groups.map((g) => g.list), n = lists.reduce((s, v) => s + v.length, 0), order = [...groups].sort((a, b) => b.median - a.median || b.mean - a.mean), hi = order[0], lo = order[k - 1];
    const why = ctx.test === 'auto' ? `; chosen because ${list(lean.map((g) => (g.sd === 0 ? `${g.name} is all one value` : `the few values of ${g.name} lean far`)))}` : '';
    const assumptions = [granted('each row is another subject', null, 'give pair when several rows are of one'), granted('any shape of values', true, 'ranks need none; only a shift between groups of one shape is a difference of medians')];
    const base = { kind: 'ranks', y, by: by.name, groups, n, level, cautions, assumptions, draw: (o) => pictured(ctx, o, 'median') };
    if (k === 2) {
        const r = mannWhitney(hi.list, lo.list), s = shiftBetween(hi.list, lo.list, level), d = s ? decimals((s.high - s.low) / 2) : 2, clear = r.p < SURE;
        const first = r.greater >= 0.5 ? hi : lo, other = first === hi ? lo : hi, share = Math.max(r.greater, 1 - r.greater), pairs = `a value from ${first.name} is the greater in ${num(100 * share)}% of pairs with one from ${other.name}`;
        return new Answer({
            ...base, p: r.p, estimate: s ? s.value : hi.median - lo.median, low: s ? s.low : null, high: s ? s.high : null, statistic: { U: r.u, z: r.z, exact: r.exact }, between: [hi.name, lo.name],
            effect: { name: 'share of pairs', value: r.greater, text: `Effect: ${pairs} (50% is no difference), ${sizeOf(r.effect, [0.11, 0.28, 0.43])} by Vargha and Delaney's rule of thumb.` },
            sentence: clear ? `${y} is higher for ${first.name} than for ${other.name}: ${pairs} (medians ${num(first.median, d)} and ${num(other.median, d)}, ${pText(r.p)}${s ? `; the usual difference is ${num(Math.abs(s.value), d)}, ${percentOf(level)} interval ${first === hi ? span(s.low, s.high, d) : span(-s.high, -s.low, d)}` : ''}).`
                : `These data do not settle whether ${y} differs between ${hi.name} and ${lo.name}: the medians are ${num(hi.median, d)} and ${num(lo.median, d)}${s ? `, and the usual difference could be anything from ${span(s.low, s.high, d)}` : ''} (${s ? `${percentOf(level)} interval, ` : ''}${pText(r.p)}).`,
            method: `the Mann-Whitney test of ranks${r.exact ? ', worked out exactly' : ''}${why}`,
        });
    }
    const r = kruskal(lists), pairs = dunn(groups), e2 = Math.max(0, (r.h - k + 1) / (n - k));
    return new Answer({
        ...base, p: r.p, statistic: { H: r.h, df: r.df }, pairs,
        effect: { name: 'epsilon squared', value: e2, text: `Effect: ${by.name} accounts for ${num(100 * e2)}% of the variance of the ranks, ${sizeOf(e2, MANY)} by Cohen's rule of thumb.` },
        sentence: severally(ctx, r.p, pairs, hi, lo, (g, d) => num(g.median, d), 'median'), table: pairTable(pairs), method: `the Kruskal-Wallis test of ranks, then Dunn's test for each two groups, adjusted by Holm's method${why}`,
    });
}
function dunn(groups) {
    const all = Float64Array.from(groups.flatMap((g) => Array.from(g.list))), N = all.length, { ranks, ties } = ranked(all), z = normal(), means = new Map(), v = (N * (N + 1)) / 12 - ties.reduce((s, t) => s + t ** 3 - t, 0) / (12 * (N - 1));
    let at = 0;
    for (const g of groups) { let s = 0; for (let i = 0; i < g.n; i++) s += ranks[at++]; means.set(g, s / g.n); }
    const out = twos(groups, (a, b) => { const q = (means.get(a) - means.get(b)) / Math.sqrt(v * (1 / a.n + 1 / b.n)); return { z: q, p: Math.min(1, 2 * z.above(Math.abs(q))) }; });
    adjust(out.map((q) => q.p)).forEach((p, i) => { out[i].p = p; });
    return out;
}

// --- pairs ------------------------------------------------------------------------------------------------------------

function paired(ctx, pair) {
    const { t, groups, y, by, level, test, cautions } = ctx, id = t.column(pair);
    if (groups.length !== 2) refuse(`pairs are of two groups, and ${by.name} has ${groups.length}; for more use mixed(data, '${y} ~ ${by.name} + (1 | ${pair})')`);
    if (test === 'ks' || test === 'anova') refuse(`there is no paired '${test}' test; leave test out, or use 'ranks'`);
    const v = ctx.value.column.toFloat64(), of = groups.map((g) => { const m = new Map(); for (const i of g.rows) { const k = id.get(i); if (k === null) continue; if (m.has(+k === k ? k : inWords(k))) refuse(`${pair} ${inWords(k)} is twice in ${g.name}, so its rows make no pairs; use mixed(data, '${y} ~ ${by.name} + (1 | ${pair})')`); m.set(+k === k ? k : inWords(k), v[i]); } return m; });
    const ids = [...of[0].keys()].filter((k) => of[1].has(k)), lost = of[0].size + of[1].size - 2 * ids.length;
    if (ids.length < 3) refuse(`only ${ids.length} of ${pair} ${ids.length === 1 ? 'is' : 'are'} in both groups; pairs need three or more`);
    if (lost) cautions.push(`${plural(lost, 'row')} without a partner ${lost === 1 ? 'is' : 'are'} left out`);
    const lists = of.map((m) => Float64Array.from(ids, (k) => m.get(k))), up = describe(lists[0]).mean >= describe(lists[1]).mean ? 0 : 1, hi = groups[up], lo = groups[1 - up], A = lists[up], B = lists[1 - up], diff = A.map((x, i) => x - B[i]), D = describe(diff);
    if (D.sd === 0) refuse(`the difference is the same for every ${pair}, so there is no spread to judge it by`);
    const ranks = test === 'ranks' || (test === 'auto' && leans(D)), r = ranks ? signedRank(A, B) : tTest(A, B, { paired: true, level }), n = ids.length, shape = nearNormal({ ...D, name: 'the differences', list: diff }), se = 1 / Math.sqrt(n), J = 1 - 3 / (4 * (n - 1) - 1), g = (J * D.mean) / D.sd, [a, b] = shiftOfT(D.mean / D.sd / se, n - 1, level).map((s) => J * s * se), more = diff.filter((x) => x > 0).length, m = meanInterval(diff, { level }), d = decimals((m.high - m.low) / 2), clear = r.p < SURE;
    return new Answer({
        kind: 'pairs', y, by: by.name, n, level, cautions, p: r.p, estimate: D.mean, low: m.low, high: m.high, between: [hi.name, lo.name], differences: diff, groups, statistic: ranks ? { V: r.v, z: r.z, exact: r.exact } : { t: r.t, df: r.df },
        effect: { name: "Hedges' g of the differences", value: g, low: a, high: b, text: `Effect: ${num(g, 2)} standard deviations of the differences (${span(a, b, 2)}), ${sizeOf(g, TWO)} by Cohen's rule of thumb; higher for ${hi.name} in ${num(more)} of ${num(n)}.` },
        sentence: clear ? `For the same ${pair}, ${y} is ${num(D.mean, d)} higher on average with ${hi.name} than with ${lo.name} (${percentOf(level)} interval ${span(m.low, m.high, d)}, ${pText(r.p)}, ${num(n)} pairs).` : `These ${num(n)} pairs do not settle whether ${y} differs between ${hi.name} and ${lo.name}: ${num(D.mean, d)} on average for the same ${pair}, and it could be anything from ${span(m.low, m.high, d)} (${percentOf(level)} interval, ${pText(r.p)}).`,
        method: ranks ? "Wilcoxon's signed ranks of the differences; the interval is of their mean, by Student's t" : "the paired t test: Student's test of the differences",
        assumptions: [granted(`each ${pair} is another subject`, null, ''), ranks ? granted('differences spread evenly about their middle', Math.abs(D.skewness) < 1, `skewness ${num(D.skewness, 1)}`) : granted('differences near normal, or many of them', !shape, shape || `${num(n)} pairs, not leaning far`)],
        draw(o) {
            const rows = ids.flatMap((k, i) => [{ who: String(k), group: hi.name, value: A[i] }, { who: String(k), group: lo.name, value: B[i] }]);
            return figure(rows, { x: { value: 'group', label: by.name, domain: [lo.name, hi.name] }, y: { value: 'value', label: y }, marks: [line({ z: 'who', opacity: 0.45, points: true }), errorbar({ color: o.theme === 'dark' ? '#ffffff' : '#16181d' })], ...o });
        },
    });
}

// --- whole shapes --------------------------------------------------------------------------------------------------------

function shapes(ctx) {
    const { groups, y, by, level, cautions } = ctx;
    if (groups.length !== 2) refuse(`the Kolmogorov-Smirnov test compares two groups, and ${by.name} has ${groups.length}`);
    const [a, b] = groups, r = ksTest(a.list, b.list), s = Float64Array.from(new Set([...a.list, ...b.list])).sort(), under = (v, x) => { let lo = 0, hi = v.length; while (lo < hi) { const m = (lo + hi) >> 1; if (v[m] <= x) lo = m + 1; else hi = m; } return lo / v.length; }, A = Float64Array.from(a.list).sort(), B = Float64Array.from(b.list).sort();
    let at = s[0], gap = 0;
    for (const x of s) { const d = Math.abs(under(A, x) - under(B, x)); if (d > gap + 1e-12) { gap = d; at = x; } }
    const [p1, p2] = [under(A, at), under(B, at)], d = decimals((s[s.length - 1] - s[0]) / 50), where = `${num(100 * p1)}% of ${a.name} and ${num(100 * p2)}% of ${b.name} are at ${num(at, d)} or below`;
    if (r.warnings.length) cautions.push(...r.warnings);
    return new Answer({
        kind: 'shapes', y, by: by.name, groups, n: a.n + b.n, level, cautions, p: r.p, statistic: { D: r.D, exact: r.exact }, at,
        effect: { name: 'D', value: r.D, text: `Effect: at their widest the shares lie ${num(100 * r.D)} percentage points apart.` },
        sentence: r.p < SURE ? `${y} is spread differently for ${a.name} and ${b.name}: ${where} (${pText(r.p)}).` : `These data do not settle whether ${y} is spread differently for ${a.name} and ${b.name}: at the widest gap ${where} (${pText(r.p)}).`,
        method: `the two-sample Kolmogorov-Smirnov test, which hears any difference of shape, and shifts less well than the others${r.exact ? '; worked out exactly' : ''}`,
        assumptions: [granted('each row is another subject', null, ''), granted('values that do not repeat', !r.warnings.length, r.warnings.length ? 'some are in both groups' : 'none is in both groups')],
        draw: (o) => figure(tableOf(groups), { x: { value: 'value', label: y }, color: { value: 'group', label: by.name }, marks: [ecdf()], ...o }),
    });
}

const tableOf = (groups) => ({ value: Float64Array.from(groups.flatMap((g) => Array.from(g.list))), group: groups.flatMap((g) => Array.from(g.list, () => g.name)) });
function pictured({ groups, y, by }, options, what) {
    const many = groups.reduce((s, g) => s + g.n, 0) / groups.length > 60, spec = { x: { value: 'value', label: y }, y: { value: 'group', label: by.name, domain: groups.map((g) => g.name) }, height: Math.min(640, 110 + 44 * Math.max(2, groups.length)) };
    spec.marks = what === 'median' ? [box({ points: !many })] : [many ? violin({ inner: null }) : strip(), errorbar({ color: options.theme === 'dark' ? '#ffffff' : '#16181d' })];
    return figure(tableOf(groups), { ...spec, ...options });
}
