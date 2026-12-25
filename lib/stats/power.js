// lib/stats/power.js — how many are needed, or how likely a study is to see
// what is there. Of `n`, `power` and the effect the one left out is found.
//
//   power('means', { difference: 5, sd: 12, power: 0.8 }).sentence
//   power('shares', { from: 0.5, to: 0.75, n: 50 }).power

import { figure, line, rule } from '/lib/figure/index.js';
import { fDistribution, frame, normal, studentT } from '/lib/frame/index.js';
import { Answer, granted, num, percentOf, refuse } from './answer.js';
import { noncentralF, noncentralT, root } from './distributions.js';

const given = (o, names, what) => { for (const k of names) if (!(typeof o[k] === 'number' && Number.isFinite(o[k]))) refuse(`power('${what}') needs ${k}`); };
/** The effect as one number, whichever way it was said; undefined when it is what is asked. */
const inSds = (o) => { if (o.effect !== undefined) return Math.abs(o.effect); if (o.difference === undefined) return undefined; given(o, ['sd'], 'means'); if (!(o.sd > 0)) refuse('sd has to be above 0'); return Math.abs(o.difference / o.sd); };

/** Each kind: the effect from the options, the power of n and an effect, what n counts, and the effect in words. */
const KINDS = {
    means: { effect: inSds, of: 'in each of two groups', least: 2, most: 20,
        power: (n, d, a) => { const df = 2 * n - 2, q = studentT(df).beyond(a / 2), T = noncentralT(df, d * Math.sqrt(n / 2)); return T.above(q) + T.below(-q); },
        words: (d, o) => (o.sd > 0 ? `a difference of ${num(d * o.sd, 2)} where values spread by ${num(o.sd, 2)}` : `a difference of ${num(d, 2)} standard deviations`), method: "Student's t test of two groups of one size" },
    pairs: { effect: inSds, of: 'pairs', least: 2, most: 20,
        power: (n, d, a) => { const q = studentT(n - 1).beyond(a / 2), T = noncentralT(n - 1, d * Math.sqrt(n)); return T.above(q) + T.below(-q); },
        words: (d, o) => (o.sd > 0 ? `a difference of ${num(d * o.sd, 2)} where the differences spread by ${num(o.sd, 2)}` : `a difference of ${num(d, 2)} standard deviations of the differences`), method: 'the paired t test' },
    // The effect is Cohen's f: the spread of the groups' means over that within groups.
    groups: { effect: (o) => { given(o, ['groups'], 'groups'); if (o.groups < 2) refuse('groups are two or more'); if (o.means) { given(o, ['sd'], 'groups'); const m = o.means.reduce((s, x) => s + x, 0) / o.means.length; return Math.sqrt(o.means.reduce((s, x) => s + (x - m) ** 2, 0) / o.means.length) / o.sd; } return o.effect; }, of: (o) => `in each of ${o.groups} groups`, least: 2, most: 10,
        power: (n, f, a, o) => { const d = [o.groups - 1, o.groups * (n - 1)]; return noncentralF(d[0], d[1], f * f * n * o.groups).above(fDistribution(...d).beyond(a)); },
        words: (f) => `means that spread ${num(f, 2)} times as wide as the values within a group`, method: 'one-way analysis of variance with groups of one size' },
    shares: { effect: (o) => { given(o, ['from'], 'shares'); if (o.to === undefined) return undefined; given(o, ['to'], 'shares'); if (!(o.from > 0 && o.from < 1 && o.to > 0 && o.to < 1)) refuse('shares lie between 0 and 1'); return o.to - o.from; }, of: 'in each of two groups', least: 2, most: (o) => 1 - 1e-6 - o.from,
        power: (n, d, a, o) => { const p = o.from, r = p + d, m = (p + r) / 2; return normal().below((Math.sqrt(n) * Math.abs(d) - normal().beyond(a / 2) * Math.sqrt(2 * m * (1 - m))) / Math.sqrt(p * (1 - p) + r * (1 - r))); },
        words: (d, o) => `a share of ${num(100 * (o.from + d), 1)}% where the other is ${num(100 * o.from, 1)}%`, method: 'the test of two shares, by the normal curve' },
    correlation: { effect: (o) => { if (o.r === undefined) return o.effect; if (!(Math.abs(o.r) < 1)) refuse('a correlation lies between -1 and 1'); return Math.abs(o.r); }, of: 'rows', least: 4, most: 1 - 1e-9,
        power: (n, r, a) => { const z = Math.atanh(r) * Math.sqrt(n - 3), q = normal().beyond(a / 2); return normal().above(q - z) + normal().below(-q - z); },
        words: (r) => `a correlation of ${num(r, 2)}`, method: "Fisher's z of a correlation" },
};

/**
 * `kind` is 'means' (`effect` in standard deviations, or `difference` and `sd`), 'pairs' (the same, of the
 * differences), 'groups' (`groups`, `effect` as Cohen's f, or `means` and `sd`), 'shares' (`from`, `to`) or
 * 'correlation' (`r`). `alpha` is 0.05. The answer has `n` (as found, `needed` rounded up), `power` and `value`.
 */
export function power(kind, options = {}) {
    const K = KINDS[kind], o = { alpha: 0.05, ...options }, a = o.alpha;
    if (!K) refuse(`there is no power of '${kind}'; there are ${Object.keys(KINDS).join(', ')}`);
    if (!(a > 0 && a < 1)) refuse('alpha lies between 0 and 1');
    if (o.means && o.groups === undefined) o.groups = o.means.length;
    let n = o.n, e = K.effect(o), w = o.power;
    if ([n, e, w].filter((x) => x === undefined).length !== 1) refuse('give two of n, power and the effect; the third is worked out');
    if (n !== undefined && !(n >= K.least)) refuse(`n has to be ${K.least} or more`);
    if (w !== undefined && !(w > a && w < 1)) refuse('power lies between alpha and 1');
    if (e !== undefined && !(e !== 0 && Number.isFinite(e))) refuse('where there is no effect there is nothing to see, however many rows');
    const at = (m, x) => Math.min(1, K.power(m, x, a, o)), said = w === undefined ? 'power' : n === undefined ? 'n' : 'effect';
    if (said === 'power') w = at(n, e);
    else if (said === 'n') {
        let hi = K.least;
        while (at(hi, e) < w) { hi *= 2; if (hi > 1e9) refuse('more than a billion would be needed'); }
        n = hi === K.least ? hi : root((m) => at(m, e) - w, Math.max(K.least, hi / 2), hi);
    } else {
        const most = typeof K.most === 'function' ? K.most(o) : K.most;
        if (at(n, most) < w) refuse(`with ${num(n)} ${typeof K.of === 'function' ? K.of(o) : K.of} no effect is seen that often`);
        e = root((x) => at(n, x) - w, most * 1e-9, most);
    }
    const needed = Math.ceil(n - 1e-9), of = typeof K.of === 'function' ? K.of(o) : K.of, words = K.words(e, o), pc = `${num(100 * w)}%`;
    const sentence = said === 'n' ? `${num(needed)} ${of} are needed to see ${words} with a chance of ${pc}.` : said === 'power' ? `${num(n)} ${of} would see ${words} with a chance of ${pc}${w < 0.8 ? ', less than the 80% that is usually asked' : ''}.` : `${num(n)} ${of} see ${words}, or more, with a chance of ${pc}; what is smaller will often be missed.`;
    return new Answer({
        kind: 'power', n, needed, power: w, value: e, alpha: a, p: null, clear: true, sentence, method: `${K.method}, two-sided at ${percentOf(a)}`,
        assumptions: [granted('the effect is what was said', null, 'a guess from a small study is as a rule too great'), granted('each is another subject', null, '')],
        draw(q) {
            const top = Math.max(10, 2 * n), x = Float64Array.from({ length: 60 }, (_, i) => K.least + ((top - K.least) * i) / 59);
            return figure(frame({ n: x, power: x.map((m) => at(m, e)) }).table(), { x: { value: 'n', label: `number ${of}` }, y: { value: 'power', label: `chance to see ${words}`, format: '%', domain: [0, 1] }, marks: [line(), rule({ y: w }), rule({ x: n, label: `${num(needed)}` })], ...q });
        },
    });
}
