// lib/survey/sample/weights.js: making those who answered count as the people
// they stand for. `rake` finds a weight for each person so that the shares of
// several groupings all come out as they are known to be; `nonresponse` says what
// those who did not answer may do to a result, which no weight can mend.

import { chiSquared } from '/lib/frame/distributions.js';
import { count, fail, isObject, listed, percent, round, sum } from '../common.js';

/** How many people drawn evenly would tell as much as these weighted ones (Kish). */
export const effective = (weights) => { const s = sum(weights); return s ? (s * s) / sum(weights.map((w) => w * w)) : 0; };

const groupOf = (a) => (a === undefined ? null : isObject(a) ? '(other)' : Array.isArray(a) ? null : String(a));

/**
 * Weights by raking. `targets` is `{ question: { answer: share } }`, or a list of
 * `{ name, of(answers), shares }` for groupings of your own. Shares are made to
 * sum to 1. Who left a question out keeps their weight as far as that question goes.
 * No weight goes beyond `most` times the average, or under its inverse.
 * `{ weights, effective, design, rounds, settled, off, cautions, sentence }`: weights
 * average 1; `design` is by how much they widen variances; `off` is the most a share
 * is still away from what it should be.
 */
export function rake(answers, targets, { most = 5, rounds = 200, close = 1e-6 } = {}) {
    const rows = answers.rows || answers, n = rows.length, cautions = [], faults = [];
    if (!n) fail('nobody has answered yet, so there is nothing to weight');
    const sides = (Array.isArray(targets) ? targets : Object.entries(targets).map(([name, shares]) => ({ name, shares, of: (a) => groupOf(a[name]) }))).map(({ name, of, shares }) => {
        const total = sum(Object.values(shares)), names = Object.keys(shares), at = rows.map((r) => { const g = of(r.answers || r); return g === null || g === undefined ? -1 : names.indexOf(String(g)); }), size = names.map((_, i) => at.filter((k) => k === i).length);
        const lost = rows.filter((r, i) => { const g = of(r.answers || r); return at[i] < 0 && g !== null && g !== undefined; });
        if (!(total > 0) || Object.values(shares).some((v) => !(v >= 0))) faults.push(`the shares of "${name}" are not numbers from 0 up`);
        if (lost.length) faults.push(`${count(lost.length, 'person', 'people')} answered "${name}" with "${of(lost[0].answers || lost[0])}", for which no share is given`);
        names.forEach((k, i) => {
            if (!size[i] && shares[k] > 0) faults.push(`nobody of "${name}" ${k} answered, and no weight can stand in for them: join that group with another`);
            else if (size[i] && size[i] < 10) cautions.push(`Only ${count(size[i], 'person stands', 'people stand')} for "${name}" ${k}; each of them counts for many.`);
        });
        return { name, names, at, size, shares: names.map((k) => shares[k] / total) };
    });
    if (faults.length) fail(faults.join('; '), faults);
    let w = new Array(n).fill(1), turn = 0, off = Infinity;
    const sharesOf = (side) => { const by = new Array(side.names.length).fill(0); let all = 0; side.at.forEach((g, i) => { if (g >= 0) { by[g] += w[i]; all += w[i]; } }); return { by, all }; };
    const furthest = () => Math.max(...sides.map((side) => { const { by, all } = sharesOf(side); return Math.max(...side.shares.map((s, g) => Math.abs(by[g] / all - s))); }));
    for (; turn < rounds && off > close; turn++) {
        for (const side of sides) { const { by, all } = sharesOf(side); w = w.map((x, i) => { const g = side.at[i]; return g < 0 ? x : by[g] ? (x * side.shares[g] * all) / by[g] : x; }); }
        const mean = sum(w) / n;
        w = w.map((x) => (x === 0 ? 0 : Math.min(most, Math.max(1 / most, x / mean))));
        off = furthest();
    }
    const mean = sum(w) / n;
    w = w.map((x) => x / mean);
    const eff = effective(w), design = n / eff;
    if (off > 0.005) cautions.push(`The shares still miss by up to ${percent(off, 1)}: ${sides.length > 1 ? 'the groupings pull against each other, or ' : ''}some weights would have to go beyond ${most}.`);
    if (design > 1.5) cautions.push(`The weights differ so much that ${n} answers tell no more than ${Math.round(eff)} would.`);
    return { weights: w, n, effective: eff, design, rounds: turn, settled: off <= 0.005, off, by: sides.map((x) => x.name), cautions, sentence: `Weighted by ${listed(sides.map((x) => x.name))}: weights go from ${round(Math.min(...w), 2)} to ${round(Math.max(...w), 2)}, and ${n} answers tell as much as ${Math.round(eff)} drawn evenly. This mends who answered, not why they did.` };
}

/**
 * What those who did not answer may do to a result.
 * `asked` is how many were asked, or `{ group: number }` with `answered` alike;
 * `share` is a result to be held against it. `{ rate, uneven, p, low, high, cautions, sentence }`:
 * between `low` and `high` the share lies whatever the others would have said.
 */
export function nonresponse(asked, answered, { share = null, gap = 0.1 } = {}) {
    const groups = isObject(asked), a = groups ? sum(Object.values(asked)) : asked, b = groups ? sum(Object.values(answered)) : answered, cautions = [];
    if (!(a > 0 && b >= 0 && b <= a)) fail(`${b} answers of ${a} asked cannot be`);
    const rate = b / a, out = { asked: a, answered: b, rate, uneven: null, p: null, low: null, high: null, cautions };
    let text = `${b} of ${a} answered (${percent(rate)}).`;
    if (groups) {
        const rates = Object.keys(asked).map((k) => ({ group: k, asked: asked[k], answered: answered[k] || 0, rate: (answered[k] || 0) / asked[k] })).sort((x, y) => x.rate - y.rate);
        const chi = rate > 0 && rate < 1 ? sum(rates.map((r) => (r.answered - r.asked * rate) ** 2 / (r.asked * rate * (1 - rate)))) : 0, p = rates.length > 1 ? chiSquared(rates.length - 1).above(chi) : 1, lo = rates[0], hi = rates[rates.length - 1];
        Object.assign(out, { rates, p, uneven: p < 0.05 });
        text += p < 0.05 ? ` Not all alike: ${percent(lo.rate)} of ${lo.group}, but ${percent(hi.rate)} of ${hi.group}. Weight by it.` : ' The groups answered about equally often, as far as can be told.';
    }
    if (share !== null) {
        out.low = share * rate; out.high = share * rate + (1 - rate);
        const drift = (1 - rate) * gap;
        text += ` The ${percent(share)} found is of those who answered. Of everybody it is somewhere from ${percent(out.low)} to ${percent(out.high)}, whatever the others think; if they differ by ${round(gap * 100)} points, it is off by ${round(drift * 100, 1)}.`;
    }
    if (rate < 0.2) cautions.push('Under a fifth answered. Those who do are often the ones who care most, for or against.');
    else if (rate < 0.5) cautions.push('Most of those asked did not answer; whether they think alike cannot be seen in the answers.');
    return { ...out, sentence: text };
}
