// lib/stats/resample.js — any statistic with its interval, by drawing the rows again.
//
//   resample(t, 'income', median)            the median of a column
//   resample(t, 'income ~ city', median)     how far the medians of two groups lie apart

import { figure, histogram, rule } from '/lib/figure/index.js';
import { Random, bootstrap, frame, mean, permutationTest, quantile, sd } from '/lib/frame/index.js';
import { Answer, SURE, columnOf, decimals, granted, inWords, isNumbers, num, pText, percentOf, plural, refuse, span, twoSides } from './answer.js';

/** `statistic` takes a list of numbers; options `name` (of the statistic), `times`, `level`, `seed`. */
export function resample(data, what, statistic = mean, { name = statistic.name || 'statistic', times = 4000, level = 0.95, seed = 1 } = {}) {
    const two = /~/.test(what), { t, value, by } = two ? twoSides(data, what) : { t: frame(data).table() }, V = two ? value : columnOf(t, what), y = V.name;
    if (!isNumbers(V.column) && V.column.type !== 'bool') refuse(`${y} is no number`);
    const v = V.column.toFloat64(), base = { kind: 'resample', y, level, method: `the rows drawn again ${num(times)} times`, assumptions: [granted('each row is another subject', null, ''), granted('rows enough to stand for the rest', true, '')] };
    const drawn = (draws, x, r, o) => figure({ draws: Float64Array.from(draws).filter(Number.isFinite) }, { x: { value: 'draws', label: x }, marks: [histogram(), rule({ x: [r.low, r.high] }), rule({ x: r.value, label: 'found' })], ...o });
    if (!two) {
        const list = v.filter((x) => x === x), n = list.length;
        if (n < 5) refuse(`${y} has ${plural(n, 'value')}; drawing again needs five or more`);
        if (!(sd(list) > 0)) refuse(`${y} is the same in every row`);
        const r = bootstrap(list, statistic, { times, level, seed }), d = decimals((r.high - r.low) / 2);
        base.assumptions[1] = granted('rows enough to stand for the rest', n >= 20, `${num(n)}`);
        return new Answer({ ...base, n, p: null, clear: true, estimate: r.value, low: r.low, high: r.high, se: r.se, draws: r.draws, cautions: r.warnings, sentence: `The ${name} of ${y} is ${num(r.value, d)} (${percentOf(level)} interval ${span(r.low, r.high, d)}, ${plural(n, 'row')}).`, method: `${base.method}, put right for lean and changing spread (BCa)`, draw: (o) => drawn(r.draws, `${name} of ${y}`, r, o) });
    }
    const parts = new Map();
    for (let i = 0; i < v.length; i++) { if (v[i] !== v[i] || by.column.isNull(i)) continue; const k = inWords(by.column.get(i)); if (!parts.has(k)) parts.set(k, []); parts.get(k).push(v[i]); if (parts.size > 2) refuse(`${by.name} has more than two groups; drawing again compares two`); }
    const groups = [...parts].map(([k, x]) => ({ name: k, list: Float64Array.from(x), n: x.length }));
    if (groups.length < 2 || groups.some((g) => g.n < 5)) refuse('drawing again compares two groups with five values or more in each');
    for (const g of groups) g.value = statistic(g.list);
    const [hi, lo] = groups.sort((a, b) => b.value - a.value), r = new Random(seed), draw = (g, to) => { for (let i = 0; i < g.n; i++) to[i] = g.list[r.int(g.n)]; return statistic(to); }, A = new Float64Array(hi.n), B = new Float64Array(lo.n), draws = Float64Array.from({ length: times }, () => draw(hi, A) - draw(lo, B)), a = (1 - level) / 2, [low, high] = quantile(draws, [a, 1 - a]), found = hi.value - lo.value, p = permutationTest(hi.list, lo.list, statistic, { times, seed }).p, d = decimals((high - low) / 2);
    base.assumptions[1] = granted('rows enough to stand for the rest', Math.min(hi.n, lo.n) >= 20, `${num(hi.n)} and ${num(lo.n)}`);
    return new Answer({
        ...base, by: by.name, groups, n: hi.n + lo.n, p, estimate: found, low, high, between: [hi.name, lo.name], draws,
        sentence: p < SURE ? `The ${name} of ${y} is ${num(found, d)} higher for ${hi.name} than for ${lo.name}: ${num(hi.value, d)} against ${num(lo.value, d)} (${percentOf(level)} interval ${span(low, high, d)}, ${pText(p)}).` : `These data do not settle whether the ${name} of ${y} differs between ${hi.name} and ${lo.name}: ${num(hi.value, d)} against ${num(lo.value, d)}, and the difference could be anything from ${span(low, high, d)} (${percentOf(level)} interval, ${pText(p)}).`,
        method: `${base.method} within each group; p by dealing the values out to the groups anew`, draw: (o) => drawn(draws, `difference of the ${name} of ${y}`, { value: found, low, high }, o),
    });
}
