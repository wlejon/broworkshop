// lib/survey/read/tables.js: one question read: how many said what, how sure
// that is, and how it differs between groups. Groups too small to be shown of an
// anonymous questionnaire are named and left empty.

import { chiSquared, studentT } from '/lib/frame/distributions.js';
import { chiSquare, proportion } from '/lib/frame/hypothesis.js';
import { quantile } from '/lib/frame/summary.js';
import { NONE, OTHER, count, fail, isObject, listed, percent, round, short, sum } from '../common.js';
import { pathOf, questionOf } from '../ask/survey.js';
import { hiddenGroups } from '../give/anonymity.js';
import { effective } from '../sample/weights.js';

const LEVEL = 0.95;
const paths = new WeakMap();
const askedOf = (s, row) => { let set = paths.get(row); if (!set) paths.set(row, (set = new Set(pathOf(s, row.answers).asked.map((q) => q.id)))); return set; };

/** The rows, their weights and how far the population is used up; refuses to show fewer than an anonymous questionnaire allows. */
export function people(answers, weights = null) {
    const { rows, survey: s } = answers, least = s.anonymous?.least ?? 0, w = weights?.weights ?? weights ?? rows.map(() => 1), n = rows.length;
    if (!n) fail('nobody has answered yet');
    if (n < least) fail(`only ${count(n, 'person has', 'people have')} answered; the questionnaire promised that nothing is shown of fewer than ${least}`);
    if (w.length !== n) fail(`there are ${w.length} weights for ${n} people; make the weights anew after answers came`);
    // Of a list of everybody, or a chance sample of it, what is left to chance shrinks as it is used up.
    const left = answers.population && answers.how !== 'open' ? Math.max(0, (answers.population - n) / Math.max(1, answers.population - 1)) : 1;
    return { rows, w, s, least, left };
}

/** A share of the people in `hold` (their weights), with its interval: `{ share, low, high }`. */
export function shareOf(yes, w, left = 1) {
    const all = sum(w), share = all ? w.reduce((t, x, i) => t + (yes[i] ? x : 0), 0) / all : NaN;
    if (left <= 0 || share !== share) return { share, low: share, high: share };
    const n = effective(w) / left, { low, high } = proportion(share * n, n, { level: LEVEL });
    return { share, low, high };
}

/** A mean with its interval: `{ mean, low, high, se, sd }`. */
export function meanOf(x, w, left = 1) {
    const n = x.length, all = sum(w), mean = sum(x.map((v, i) => v * w[i])) / all, dev = x.map((v) => (v - mean) ** 2), sd = Math.sqrt(sum(dev.map((d, i) => d * w[i])) / all);
    if (n < 2) return { mean, low: NaN, high: NaN, se: NaN, sd };
    const se = Math.sqrt((sum(dev.map((d, i) => d * w[i] * w[i])) / (all * all)) * (n / (n - 1)) * left), t = studentT(Math.max(1, effective(w) - 1)).at(0.975);
    return { mean, low: mean - t * se, high: mean + t * se, se, sd };
}

/** The answers to a scale's rows as one number each, reversed rows turned round. */
export const turned = (q, i, v) => (v === NONE || v === undefined ? NaN : q.items[i].reversed ? q.scale.from + q.scale.to - v : v);
/** A person's mean over a grid; NaN when less than half was answered. */
export function scoreOf(q, a) {
    const v = q.items.map((_, i) => turned(q, i, a?.[i])).filter((x) => x === x);
    return v.length * 2 >= q.items.length ? sum(v) / v.length : NaN;
}

const name = (a) => (isObject(a) ? OTHER : a);
const labelOf = (q, v) => (v === NONE ? q.scale?.none || q.none : v === OTHER ? q.other : q.scale ? q.scale.labels[v - q.scale.from] || String(v) : String(v));

/** Who is in which group of a question: `{ names, of: [group or null] }`. */
export function groupsBy(q, rows) {
    if (!['choice', 'scale'].includes(q.kind)) fail(`people are parted by a question with one answer of several, and "${q.id}" is not one`);
    const all = q.kind === 'choice' ? [...q.options, ...(q.other ? [OTHER] : [])] : [...q.scale.labels.map((_, i) => q.scale.from + i), NONE], of = rows.map((r) => (r.answers[q.id] === undefined ? null : name(r.answers[q.id])));
    return { names: all.filter((g) => of.includes(g)), of, label: (g) => labelOf(q, g) };
}

/** What a question comes to for some of the people: counts, or a mean, or both. */
function sumUp(q, a, w, left) {
    const n = a.length, out = { n, effective: n ? effective(w) : 0, rows: [] };
    if (!n) return out;
    if (q.options) {
        const all = [...q.options, ...(q.other ? [OTHER] : [])];
        out.rows = all.map((o) => { const yes = a.map((v) => (q.kind === 'many' ? v.some((x) => name(x) === o) : name(v) === o)); return { answer: labelOf(q, o), n: yes.filter(Boolean).length, ...shareOf(yes, w, left) }; });
    } else if (q.kind === 'scale') {
        const some = a.map((v, i) => i).filter((i) => a[i] !== NONE), x = some.map((i) => a[i]), wx = some.map((i) => w[i]), middle = (q.scale.from + q.scale.to) / 2;
        out.rows = q.scale.labels.map((_, i) => { const at = q.scale.from + i, yes = x.map((v) => v === at); return { answer: labelOf(q, at), value: at, n: yes.filter(Boolean).length, ...shareOf(yes, wx, left) }; });
        out.none = a.length - x.length; out.n = x.length;
        if (x.length) { out.mean = meanOf(x, wx, left); out.upper = shareOf(x.map((v) => v > middle), wx, left); out.lower = shareOf(x.map((v) => v < middle), wx, left); }
    } else if (q.kind === 'number') {
        const some = a.map((v, i) => i).filter((i) => a[i] !== NONE), x = some.map((i) => a[i]);
        out.none = a.length - x.length; out.n = x.length;
        if (x.length) { out.mean = meanOf(x, some.map((i) => w[i]), left); const [low, median, high] = quantile(x, [0.25, 0.5, 0.75]); out.middle = { low, median, high }; }
    } else if (q.kind === 'grid') {
        out.rows = q.items.map((t, i) => { const some = a.map((v, k) => k).filter((k) => a[k][i] !== undefined && a[k][i] !== NONE), x = some.map((k) => a[k][i]), wx = some.map((k) => w[k]), m = x.length ? meanOf(x, wx, left) : { mean: NaN, low: NaN, high: NaN }; return { answer: t.text, reversed: t.reversed, n: x.length, mean: m.mean, low: m.low, high: m.high, upper: x.length ? shareOf(x.map((v) => v > (q.scale.from + q.scale.to) / 2), wx, left).share : NaN }; });
        const some = a.map((v, k) => [scoreOf(q, v), w[k]]).filter(([v]) => v === v);
        if (some.length) out.mean = meanOf(some.map(([v]) => v), some.map(([, v]) => v), left);
    } else if (q.kind === 'rank') {
        out.rows = q.items.map((t, i) => { const at = a.map((v) => v.indexOf(i)); return { answer: t.text, n: at.filter((p) => p >= 0).length, ...shareOf(at.map((p) => p === 0), w, left), named: shareOf(at.map((p) => p >= 0), w, left).share, place: meanOf(at.map((p) => (p >= 0 ? p + 1 : (q.top + 1 + q.items.length) / 2)), w, left).mean }; });
    }
    return out;
}

// Whether groups differ in a mean: how far the means lie from the common one, in their own errors.
function meansDiffer(groups) {
    const some = groups.filter((g) => g.mean?.se > 0);
    if (some.length < 2) return null;
    const v = some.map((g) => 1 / g.mean.se ** 2), all = sum(some.map((g, i) => g.mean.mean * v[i])) / sum(v), chi = sum(some.map((g, i) => (g.mean.mean - all) ** 2 * v[i]));
    return { p: chiSquared(some.length - 1).above(chi), kind: 'means' };
}
function sharesDiffer(q, groups) {
    const lists = q.kind === 'many' ? q.options.map((_, k) => [k]) : [q.options.map((_, k) => k).concat(q.other ? [q.options.length] : [])], ps = [];
    for (const keep of lists) {
        // Weighted counts, brought down to as many people as they tell of.
        let table = groups.map((g) => { const c = keep.map((k) => g.rows[k].share * g.effective); return q.kind === 'many' ? [c[0], g.effective - c[0]] : c; });
        const used = table[0].map((_, j) => table.some((r) => r[j] > 0));
        table = table.map((r) => r.filter((_, j) => used[j])).filter((r) => sum(r) > 0);
        if (table.length > 1 && table[0].length > 1) ps.push(chiSquare(table).p);
    }
    return ps.length ? { p: Math.min(1, Math.min(...ps) * ps.length), kind: 'shares' } : null;
}

const pText = (p) => (p < 0.001 ? 'less than 1 in 1,000' : p < 0.01 ? `about ${round(p * 1000)} in 1,000` : `about ${round(p * 100)} in 100`);
const span = (r) => `${percent(r.low)} to ${percent(r.high)}`;
const num = (x) => String(round(x, Math.abs(x) < 10 ? 2 : 1));

function sayTotal(q, r) {
    if (!r.n) return 'Nobody answered this.';
    if (q.kind === 'number') return `On average ${num(r.mean.mean)}${q.unit ? ` ${q.unit}` : ''} (${num(r.mean.low)} to ${num(r.mean.high)}); half the answers lie between ${num(r.middle.low)} and ${num(r.middle.high)}.`;
    if (q.kind === 'scale') return `${percent(r.upper.share)} (${span(r.upper)}) chose the upper side, "${labelOf(q, q.scale.to)}" being the top, and ${percent(r.lower.share)} the lower; the mean is ${num(r.mean.mean)} on ${q.scale.from} to ${q.scale.to}.`;
    if (q.kind === 'grid') { const order = r.rows.filter((x) => x.mean === x.mean).sort((a, b) => b.mean - a.mean); return order.length ? `Highest is "${short(order[0].answer)}" (mean ${num(order[0].mean)}), lowest "${short(order[order.length - 1].answer)}" (${num(order[order.length - 1].mean)}), on ${q.scale.from} to ${q.scale.to}.` : 'Nobody answered this.'; }
    const order = [...r.rows].sort((a, b) => b.share - a.share), [a, b] = order, tied = b && b.high > a.low && b.share > 0;
    const first = q.kind === 'rank' ? `"${short(a.answer)}" is put first most often, by ${percent(a.share)} (${span(a)})` : `Most often: "${short(a.answer)}", ${percent(a.share)} (${span(a)})`;
    return `${first}${b ? `, then "${short(b.answer)}", ${percent(b.share)} (${span(b)})${tied ? '; which of the two is really ahead is not sure' : ''}` : ''}.`;
}

/**
 * One question read.
 * @param {Answers} answers
 * @param {string} id - the question: any but own words (open.js), pairs, bests and cards (choices.js)
 * @param {{ weights?: Object, by?: string }} [options] - `weights` of `rake`; `by` a question whose answers part people into groups
 * @returns {{ id, kind, text, asked, n, left, none, rows, mean, groups, test, sentence, cautions }} each row
 *   `{ answer, n, share, low, high }`, a grid's `{ answer, n, mean, low, high, upper }`; `left` were asked and
 *   gave nothing; a group is `{ name, n, hidden, rows, mean }`, with nothing but its name when hidden
 */
export function table(answers, id, { weights = null, by = null } = {}) {
    const { rows, w, s, least, left } = people(answers, weights), q = questionOf(s, id);
    if (!['choice', 'many', 'scale', 'grid', 'number', 'rank'].includes(q.kind)) fail(`"${id}" is of the kind "${q.kind}"; read it with ${q.kind === 'text' ? 'themes()' : q.kind === 'note' ? 'nothing, it asks nothing' : `${q.kind === 'cards' ? 'offers' : 'ranking'}()`}`);
    const asked = rows.filter((r) => askedOf(s, r).has(id)).length, at = rows.map((r, i) => i).filter((i) => rows[i].answers[id] !== undefined), total = sumUp(q, at.map((i) => rows[i].answers[id]), at.map((i) => w[i]), left), cautions = [];
    if (least && at.length && at.length < least) fail(`only ${count(at.length, 'person', 'people')} answered "${id}"; of fewer than ${least} nothing is shown`);
    const out = { id, kind: q.kind, text: q.text, asked, left: asked - at.length, none: 0, ...total, weighted: !!weights, by, groups: null, test: null, sentence: '', cautions };
    if (total.n && total.n < 30) cautions.push(`Only ${count(total.n, 'person', 'people')} answered this; read the range, not the number.`);
    if (asked && out.left / asked > 0.15) cautions.push(`${percent(out.left / asked)} of those asked left it out.`);
    if (total.none && total.none / at.length > 0.15) cautions.push(`${percent(total.none / at.length)} said "${q.scale?.none || q.none}"; the rest is of those with an opinion.`);
    let more = '';
    if (by) {
        const g = groupsBy(questionOf(s, by), rows), sizes = new Map(g.names.map((k) => [k, at.filter((i) => g.of[i] === k).length])), hidden = hiddenGroups(sizes, least);
        out.groups = g.names.map((k) => { const mine = at.filter((i) => g.of[i] === k), head = { name: g.label(k), hidden: hidden.has(k) }; return head.hidden ? { ...head, n: null, rows: [], mean: null } : { ...head, ...sumUp(q, mine.map((i) => rows[i].answers[id]), mine.map((i) => w[i]), left) }; });
        const shown = out.groups.filter((x) => !x.hidden && x.n), away = out.groups.filter((x) => x.hidden);
        if (away.length) cautions.push(`${listed(away.map((x) => x.name))} ${away.length === 1 ? 'is' : 'are'} not shown: too few people, or few enough to be worked out from the rest.`);
        out.test = shown.length > 1 ? (q.options ? sharesDiffer(q, shown) : q.kind === 'rank' ? null : meansDiffer(shown)) : null;
        if (least) for (const x of shown) for (const r of q.options ? x.rows : []) if (r.n === x.n && x.n) cautions.push(`Everybody of ${x.name} said "${short(r.answer)}": the table tells what each of them answered. Think before passing it on.`);
        if (out.test) {
            const key = (x) => (q.options ? null : x.mean?.mean), order = q.options ? null : [...shown].filter((x) => x.mean).sort((a, b) => key(b) - key(a));
            let where = '';
            if (order) where = `${order[0].name} is highest (${num(order[0].mean.mean)}) and ${order[order.length - 1].name} lowest (${num(order[order.length - 1].mean.mean)})`;
            else { let most = 0; total.rows.forEach((r, k) => { const v = shown.map((x) => x.rows[k].share), hi = Math.max(...v), lo = Math.min(...v); if (hi - lo > most) { most = hi - lo; where = `"${short(r.answer)}" is said by ${percent(hi)} of ${shown[v.indexOf(hi)].name} and ${percent(lo)} of ${shown[v.indexOf(lo)].name}`; } }); }
            more = where ? out.test.p < 0.05 ? ` The groups differ: ${where}; if they were alike, so great a difference would come by chance ${pText(out.test.p)} times.` : ` Between the groups no difference is sure: ${where}, but as much comes by chance ${pText(out.test.p)} times.` : '';
        }
    }
    out.sentence = `${sayTotal(q, total)}${more}`;
    return out;
}

/** The table as rows of text and numbers, for a sheet or a figure. */
export function flat(t) {
    const one = (r, group) => ({ ...(t.groups ? { group } : {}), answer: r.answer, n: r.n, ...(r.share !== undefined ? { share: r.share } : {}), ...(r.mean !== undefined ? { mean: r.mean } : {}), low: r.low, high: r.high });
    if (t.rows.length) return t.groups ? t.groups.filter((g) => !g.hidden).flatMap((g) => g.rows.map((r) => one(r, g.name))) : t.rows.map((r) => one(r));
    return (t.groups ? t.groups.filter((g) => !g.hidden && g.mean) : [t]).filter((g) => g.mean).map((g) => ({ ...(t.groups ? { group: g.name } : {}), answer: 'Mean', n: g.n, mean: g.mean.mean, low: g.mean.low, high: g.mean.high }));
}
