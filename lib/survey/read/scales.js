// lib/survey/read/scales.js: whether the rows of a grid measure one thing, so
// that their mean may stand for it, and which rows do not fit the rest.

import { fDistribution } from '/lib/frame/distributions.js';
import { eigenSymmetric } from '/lib/frame/linalg.js';
import { pearson } from '/lib/frame/summary.js';
import { count, fail, percent, round, short, sum } from '../common.js';
import { questionOf } from '../ask/survey.js';
import { people, turned } from './tables.js';

const variance = (x) => { const m = sum(x) / x.length; return sum(x.map((v) => (v - m) ** 2)) / (x.length - 1); };

/** Cronbach's alpha of columns. */
function alphaOf(columns) {
    const k = columns.length, whole = variance(columns[0].map((_, i) => sum(columns.map((c) => c[i]))));
    return whole > 0 ? (k / (k - 1)) * (1 - sum(columns.map(variance)) / whole) : NaN;
}

/**
 * How far the rows of a grid hold together:
 * `{ n, alpha, low, high, items, things, straight, verdict, sentence, cautions, remedy }`.
 * An item is `{ text, reversed, fits, together, without, why }`: `together` is its
 * correlation with the mean of the others, `without` the alpha when it is left out.
 * `things` is how many different things the rows seem to measure; `straight` how many
 * people gave the same answer in every row. Rows marked reversed are turned round first.
 */
export function reliability(answers, id) {
    const { rows, s, least } = people(answers), q = questionOf(s, id);
    if (q.kind !== 'grid') fail(`"${id}" is no grid; rows on one scale are needed`);
    if (q.items.length < 3) fail(`"${id}" has ${q.items.length} rows; three are needed to say which one does not fit`);
    const full = rows.map((r) => r.answers[id]).filter((a) => a && q.items.every((_, i) => { const v = turned(q, i, a[i]); return v === v; })), n = full.length;
    if (n < Math.max(20, least)) fail(`${count(n, 'person', 'people')} answered every row of "${id}"; 20 at least are needed to judge it`);
    const columns = q.items.map((_, i) => full.map((a) => turned(q, i, a[i]))), k = columns.length, cautions = [];
    const flat = columns.map((c, i) => i).filter((i) => !(variance(columns[i]) > 0));
    if (flat.length) fail(`everybody gave the same answer to "${short(q.items[flat[0]].text)}", so nothing can be told of how it fits`);
    const alpha = alphaOf(columns), f = fDistribution(n - 1, (n - 1) * (k - 1)), low = 1 - (1 - alpha) * f.at(0.975), high = 1 - (1 - alpha) * f.at(0.025);
    const r = columns.map((a) => columns.map((b) => pearson(a, b))), { values } = eigenSymmetric(r), chance = 1 + Math.sqrt((k - 1) / (n - 1)), things = Math.max(1, [...values].filter((v) => v > Math.max(1, chance)).length);
    const items = q.items.map((t, i) => {
        const others = columns.filter((_, j) => j !== i), rest = full.map((_, p) => sum(others.map((c) => c[p]))), together = pearson(columns[i], rest), without = alphaOf(others);
        const why = together < -0.1 ? `goes against the others${t.reversed ? ': is it really reversed?' : ': should it be marked "reversed"?'}` : together < 0.2 ? 'has hardly to do with the others' : together < 0.3 && without > alpha + 0.01 ? 'goes only a little with the others' : null;
        return { text: t.text, reversed: t.reversed, fits: !why, together, without, why };
    });
    const mixed = q.items.some((t) => t.reversed), straight = full.filter((a) => q.items.every((_, i) => a[i] === a[0])).length, odd = items.filter((t) => !t.fits);
    if (mixed && straight / n > 0.05) cautions.push(`${percent(straight / n)} ticked one column all the way down, though some rows are turned round: they were not reading.`);
    if (!mixed) cautions.push('All rows point one way, so people who agree with everything make the scale look better than it is.');
    if (n < 100) cautions.push(`With ${n} people this is a first impression.`);
    if (things > 1) cautions.push(`The rows seem to measure ${things} things rather than one.`);
    if (alpha > 0.95) cautions.push('The rows are so alike that some of them ask the same thing twice.');
    const verdict = alpha >= 0.8 ? 'good' : alpha >= 0.7 ? 'fair' : alpha >= 0.6 ? 'weak' : 'poor', best = odd.length === 1 && odd[0].without > alpha ? odd[0] : null;
    return {
        id, text: q.text, n, alpha, low, high, items, things, straight, verdict, cautions,
        sentence: `The rows hold together ${{ good: 'well', fair: 'fairly', weak: 'weakly', poor: 'poorly' }[verdict]} (alpha ${round(alpha, 2)}, ${round(low, 2)} to ${round(high, 2)}, of ${n} people)${verdict === 'poor' ? '; their mean should not be used as one number' : verdict === 'weak' ? '; their mean is a rough measure, good for groups and not for single people' : '; their mean may stand for one thing'}. ${odd.length ? odd.map((t) => `"${short(t.text)}" ${t.why}`).join('; ') + '.' : 'Every row fits the others.'}`,
        remedy: best ? `Without "${short(best.text)}" alpha would be ${round(best.without, 2)}.` : odd.length ? 'Look at the wording of those rows before leaving them out.' : null,
    };
}
