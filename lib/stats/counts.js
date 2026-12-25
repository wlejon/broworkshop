// lib/stats/counts.js — does a kind go with a group? Chi-square where every
// cell expects enough, Fisher's exact test or dealing the rows out anew where not.

import { bar, figure } from '/lib/figure/index.js';
import { Random, chiSquare, fisher, proportion } from '/lib/frame/index.js';
import { Answer, SURE, granted, inWords, list, num, pText, percentOf, plural, refuse, sizeOf, span } from './answer.js';
import { noncentralChi2, shiftAbove0 } from './distributions.js';

const TESTS = ['auto', 'chi2', 'fisher', 'dealt'], MOST = 20;

/** The rows of two columns by both: `{ rows, columns, counts, codes, gone }`; what is missing in either is left out. */
export function crossed(by, value, n) {
    const names = (c) => { const m = new Map(); for (let i = 0; i < n && m.size <= MOST; i++) if (!c.isNull(i) && !by.isNull(i) && !value.isNull(i)) m.set(inWords(c.get(i)), c.get(i)); return [...m].sort((a, b) => (a[1] < b[1] ? -1 : 1)).map(([k]) => k); };
    const rows = names(by), columns = names(value), r = new Map(rows.map((k, i) => [k, i])), c = new Map(columns.map((k, i) => [k, i]));
    if (rows.length > MOST || columns.length > MOST) return { rows, columns, counts: null };
    const counts = rows.map(() => new Array(columns.length).fill(0)), a = [], b = [];
    let gone = 0;
    for (let i = 0; i < n; i++) { if (by.isNull(i) || value.isNull(i)) { gone++; continue; } const p = r.get(inWords(by.get(i))), q = c.get(inWords(value.get(i))); counts[p][q]++; a.push(p); b.push(q); }
    return { rows, columns, counts, codes: [a, b], gone };
}

/** compare() of a value that is a kind: options `test` 'auto', 'chi2', 'fisher', 'dealt', `level`, `anyway`, `seed`. */
export function counted(t, value, by, { test = 'auto', pair = null, level = 0.95, anyway = false, seed = 1 } = {}) {
    if (!TESTS.includes(test)) refuse(`there is no test '${test}' of kinds; there are ${TESTS.join(', ')}`);
    if (pair) refuse('kinds of pairs are not compared here; count how often each pair changed, and ask that of one column');
    const x = crossed(by.column, value.column, t.rowCount), y = value.name, g = by.name;
    if (!x.counts) refuse(`${x.rows.length > MOST ? g : y} has more than ${MOST} different values, too many for a table of counts`);
    if (x.rows.length < 2 || x.columns.length < 2) refuse(`${x.rows.length < 2 ? g : y} has ${x.rows.length && x.columns.length ? 'one value only' : 'no values'}, so there is nothing to compare`);
    const { rows, columns, counts } = x, n = x.codes[0].length, small = rows.length === 2 && columns.length === 2, r = chiSquare(counts), E = r.expected.flat(), few = E.filter((e) => e < 5).length, enough = few <= (small ? 0 : E.length / 5) && Math.min(...E) >= 1, cautions = [];
    if (test === 'fisher' && !small) refuse(`Fisher's test here is of two by two, and this is ${rows.length} by ${columns.length}; use test: 'dealt'`);
    if (test === 'chi2' && !enough && !anyway) refuse(`${num(few)} of ${num(E.length)} cells expect fewer than 5 rows (the least ${num(Math.min(...E), 1)}), too few for the chi-square curve; leave test out for one that is exact`);
    if (x.gone) cautions.push(`${plural(x.gone, 'row')} without ${y} or ${g} ${x.gone === 1 ? 'is' : 'are'} left out`);
    const kind = test !== 'auto' ? test : enough ? 'chi2' : small ? 'fisher' : 'dealt', dealt = kind === 'dealt' ? deal(x.codes, counts, r, seed) : null, p = kind === 'chi2' ? r.p : dealt ? dealt.p : fisher(counts).p, clear = p < SURE;
    const sums = counts.map((c) => c.reduce((a, b) => a + b, 0)), base = {
        kind: 'counts', y, by: g, n, level, p, cautions, counts, rows, columns, expected: r.expected, residuals: r.residuals, statistic: { chi2: r.chi2, df: r.df },
        method: { chi2: 'the chi-square test of independence', fisher: "Fisher's exact test", dealt: `the chi-square of the table, held against ${dealt ? num(dealt.times) : ''} tables with the rows dealt out anew` }[kind],
        assumptions: [granted('each row is another subject', null, ''), granted('enough rows expected in each cell', kind === 'chi2' ? enough : true, `the least expects ${num(Math.min(...E), 1)}${kind === 'chi2' ? '' : '; this test does not need them'}`)],
        table: [['', ...columns, 'rows'], ...rows.map((k, i) => [k, ...counts[i].map((c) => `${num(c)} (${num((100 * c) / sums[i])}%)`), num(sums[i])])].map((line) => '  ' + line.map((s, j) => (j ? String(s).padStart(12) : String(s).padEnd(16))).join(' ')).join('\n'),
        draw(o) { return figure({ group: rows.flatMap((k) => columns.map(() => k)), value: rows.flatMap(() => columns), rows: Float64Array.from(counts.flat()) }, { x: { value: 'rows', label: `share of ${g}` }, y: { value: 'group', label: g, domain: rows }, color: { value: 'value', label: y }, marks: [bar({ layout: 'normalize' })], height: Math.min(640, 130 + 40 * rows.length), ...o }); },
    };
    if (small) {
        // Of false and true, no and yes, the second in order is the one to tell of.
        const at = 1, share = counts.map((c, i) => proportion(c[at], sums[i], { level })), up = share[0].share >= share[1].share ? 0 : 1, A = share[up], B = share[1 - up], hi = rows[up], lo = rows[1 - up], d = A.share - B.share, low = d - Math.hypot(A.share - A.low, B.high - B.share), high = d + Math.hypot(A.high - A.share, B.share - B.low);
        const o = fisher([counts[up].slice().reverse(), counts[1 - up].slice().reverse()], { level }), pc = (s) => `${num(100 * s)}%`, shares = `${y} is ${columns[at]} for ${pc(A.share)} of ${hi} (${num(counts[up][at])} of ${num(sums[up])}), against ${pc(B.share)} of ${lo} (${num(counts[1 - up][at])} of ${num(sums[1 - up])})`;
        return new Answer({
            ...base, estimate: d, low, high, between: [hi, lo], odds: { value: o.odds, low: o.low, high: o.high },
            effect: { name: 'difference of shares', value: d, low, high, text: `Effect: ${num(100 * d)} percentage points (${span(100 * low, 100 * high, 0)}); the odds are ${Number.isFinite(o.odds) ? `${num(o.odds, 2)} times as great (${num(o.low, 2)} to ${num(o.high, 2)})` : 'without bound, as one cell is empty'}.` },
            sentence: clear ? `${shares}: ${num(100 * d)} percentage points more (${percentOf(level)} interval ${span(100 * low, 100 * high, 0)}, ${pText(p)}).` : `These data do not settle whether ${y} goes with ${g}: ${shares}, and the difference could be anything from ${span(100 * low, 100 * high, 0)} percentage points (${percentOf(level)} interval, ${pText(p)}).`,
        });
    }
    const m = Math.min(rows.length, columns.length) - 1, V = r.cramersV, [a, b] = shiftAbove0(r.chi2, (s) => noncentralChi2(r.df, s), level).map((s) => Math.min(1, Math.sqrt(s / (n * m)))), top = outstanding(x, r);
    return new Answer({
        ...base,
        effect: { name: "Cramér's V", value: V, low: a, high: b, text: `Effect: Cramér's V ${num(V, 2)} (${span(a, b, 2)}) on a scale from 0 to 1, ${sizeOf(V * Math.sqrt(m), [0.1, 0.3, 0.5])} by Cohen's rule of thumb.` },
        sentence: clear ? `${y} goes with ${g} (${pText(p)}): ${list(top.map((q) => `${y} ${q.column} makes up ${num(100 * q.share)}% of ${g} ${q.row}, where ${num(100 * q.expected)}% would be chance`))}.` : `These data do not settle whether ${y} goes with ${g} (${pText(p)}, ${num(n)} rows).`,
    });
}

/** The cells that stand out most above chance, two at the most. */
export function outstanding({ rows, columns, counts }, r) {
    const out = [];
    counts.forEach((c, i) => { const sum = c.reduce((a, b) => a + b, 0); c.forEach((k, j) => { if (r.residuals[i][j] > 0) out.push({ row: rows[i], column: columns[j], share: k / sum, expected: r.expected[i][j] / sum, residual: r.residuals[i][j] }); }); });
    out.sort((a, b) => b.residual - a.residual);
    return out.slice(0, 1).concat(out.slice(1, 2).filter((q) => q.residual > 0.6 * out[0].residual));
}

/** How often chance alone gives a table as uneven as this. */
function deal([a, b], counts, r, seed) {
    const n = a.length, R = counts.length, C = counts[0].length, times = Math.max(999, Math.min(9999, Math.floor(4e6 / n))), random = new Random(seed), codes = Int32Array.from(b), table = new Float64Array(R * C), E = r.expected.flat();
    let k = 1;
    for (let q = 0; q < times; q++) {
        random.shuffle(codes); table.fill(0);
        for (let i = 0; i < n; i++) table[a[i] * C + codes[i]]++;
        let s = 0;
        for (let i = 0; i < table.length; i++) s += (table[i] - E[i]) ** 2 / E[i];
        if (s >= r.chi2 * (1 - 1e-9)) k++;
    }
    return { p: k / (times + 1), times };
}
