// lib/survey/sample/sample.js: how many people are needed for what is to be
// known, how sure a number of answers makes it, and who is to be asked.

import { normal } from '/lib/frame/distributions.js';
import { Random } from '/lib/frame/random.js';
import { count, fail, percent, round, sum } from '../common.js';

const z = (level) => normal().beyond((1 - level) / 2);
const points = (x) => `${round(x * 100, x < 0.02 ? 1 : 0)} ${round(x * 100, x < 0.02 ? 1 : 0) === 1 ? 'point' : 'points'}`;

/**
 * How far a share can be off by chance with `n` answers: `{ margin, sentence }`.
 * `population` makes it less when many of all people answered, `design` (1 or more,
 * as `rake` gives) makes it more; `share` 0.5 is the widest.
 */
export function marginOf(n, { share = 0.5, level = 0.95, population = null, design = 1 } = {}) {
    if (!(n > 0)) fail('a margin needs one answer at least');
    if (population !== null && n > population) fail(`${n} answers of ${population} people cannot be`);
    const left = population ? (population - n) / Math.max(1, population - 1) : 1, margin = z(level) * Math.sqrt((share * (1 - share) * design * left) / n);
    return { n, margin, level, sentence: margin ? `With ${count(n, 'answer')}${population ? ` of ${population} people` : ''}, a share near ${percent(share)} is known to within about ${points(margin)} either way (${percent(level)} of such samples come that near), if the people were drawn by chance and nothing else goes wrong.` : `All ${population} answered, so chance has no part in it.` };
}

/**
 * How many must answer, and how many be asked: `{ answers, invite, sentence }`.
 * @param {{ margin?: number, share?: number, level?: number, population?: number, rate?: number, groups?: number, design?: number }} [want]
 *   `rate` is the share of those asked that will answer; `groups` how many groups
 *   are each to be known to that margin; `design` as in marginOf.
 */
export function howMany({ margin = 0.05, share = 0.5, level = 0.95, population = null, rate = 0.3, groups = 1, design = 1 } = {}) {
    if (!(margin > 0 && margin < 0.5)) fail(`a margin is between 0 and 0.5 (5 points are 0.05), not ${margin}`);
    if (!(rate > 0 && rate <= 1)) fail(`the share that answers is between 0 and 1, not ${rate}`);
    const each = population ? population / groups : null, free = (z(level) ** 2 * share * (1 - share) * design) / margin ** 2, one = Math.ceil(each ? free / (1 + (free - 1) / each) : free), answers = Math.min(one * groups, population ?? Infinity), invite = Math.min(Math.ceil(answers / rate), population ?? Infinity), short = population !== null && answers / rate > population;
    return {
        answers, invite, each: one, enough: !short,
        sentence: `To know a share to within ${points(margin)} either way${groups > 1 ? ` in each of ${groups} groups, ${one} answers a group` : ''}, ${answers} answers are needed${rate < 1 ? `; if ${percent(rate)} of those asked answer, ask ${short ? `all ${population}, which is still too few: raise the share that answers, or live with a wider margin` : invite}` : ''}.`,
    };
}

/** How many in each of two groups show a difference between two shares: `{ each, sentence }`. */
export function forDifference(a, b, { level = 0.95, power = 0.8 } = {}) {
    if (!(a > 0 && a < 1 && b > 0 && b < 1) || a === b) fail('give two different shares between 0 and 1');
    const each = Math.ceil(((z(level) + normal().at(power)) ** 2 * (a * (1 - a) + b * (1 - b))) / (a - b) ** 2);
    return { each, sentence: `To tell ${percent(a)} from ${percent(b)}, ${each} answers in each group are needed; then a difference of that size is found ${percent(power)} of the time.` };
}

/**
 * How many people a question of cards, bests or pairs needs, by the rule that
 * each value is to be seen about 500 times by all people together: `{ people, sentence }`.
 */
export function forChoices(q) {
    const seen = q.kind === 'cards' ? (q.times * q.size) / Math.max(...q.attributes.map((a) => a.levels.length)) : q.kind === 'best' ? (q.times * q.size) / q.items.length : q.kind === 'pairs' ? (q.times * 2) / q.items.length : fail(`"${q.id}" is not a question of cards, bests or pairs`);
    const people = Math.max(q.kind === 'cards' ? 100 : 60, Math.ceil(500 / seen));
    return { people, sentence: `Each person sees each ${q.kind === 'cards' ? 'value' : 'item'} about ${round(seen, 1)} times, so about ${people} people are needed (a rule of thumb: 500 looks at each).` };
}

/**
 * Who to ask, drawn by chance: `n` of `people` (a list, or how many there are; then
 * their places from 0 are given). `by(person)` names a group; each group then
 * gets its share of the places, which makes the sample like the whole in that.
 */
export function draw(people, n, { seed = 1, by = null } = {}) {
    const all = typeof people === 'number' ? Array.from({ length: people }, (_, i) => i) : [...people], dice = new Random(seed);
    if (!(n >= 1 && n <= all.length)) fail(`${n} of ${all.length} people cannot be drawn`);
    if (!by) return dice.shuffle(all).slice(0, n);
    const groups = new Map();
    for (const p of all) { const k = by(p); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
    // Whole places first, then the rest to the greatest remainders.
    const want = [...groups.values()].map((g) => { const w = (g.length / all.length) * n; return { g, whole: Math.floor(w), rest: w % 1 }; });
    let left = n - sum(want.map((w) => w.whole));
    for (const w of [...want].sort((a, b) => b.rest - a.rest)) if (left > 0 && w.whole < w.g.length) { w.whole++; left--; }
    return dice.shuffle(want.flatMap((w) => dice.shuffle(w.g).slice(0, w.whole)));
}
