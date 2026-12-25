// lib/survey/read/choices.js: what choices tell. One model serves all three
// kinds: each thing on offer has a worth, and is chosen the more often the more its
// worth is above the others' (the logit; for pairs it is Bradley and Terry's).
// Errors are worked out by person, since one person's choices go together.

import { chiSquared, normal } from '/lib/frame/distributions.js';
import { NONE, count, fail, listed, percent, round, short, sum } from '../common.js';
import { questionOf } from '../ask/survey.js';
import { people } from './tables.js';

const Z = 1.959964;

/** The inverse of a symmetric positive matrix (rows), by elimination. */
function inverse(M) {
    const n = M.length, A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => +(i === j))]);
    for (let c = 0; c < n; c++) {
        let p = c;
        for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
        if (!(Math.abs(A[p][c]) > 1e-12)) fail('these choices do not settle the worth of everything on offer');
        [A[c], A[p]] = [A[p], A[c]];
        const d = A[c][c];
        for (let j = 0; j < 2 * n; j++) A[c][j] /= d;
        for (let r = 0; r < n; r++) if (r !== c && A[r][c]) { const f = A[r][c]; for (let j = c; j < 2 * n; j++) A[r][j] -= f * A[c][j]; }
    }
    return A.map((r) => r.slice(n));
}

/**
 * Fits the worths. A choice is `{ who, x: [one list of numbers for each thing on
 * offer], took, w }`. `{ beta, cov, hit, gain }`; `hit` is how often the model's
 * favourite was taken, `gain` how much better than chance it explains the choices.
 * A faint pull to 0 keeps a thing that everybody took from running off to infinity.
 */
export function fitChoices(choices, d, { pull = 0.01 } = {}) {
    let beta = new Array(d).fill(0), hessian = null, score = null;
    const zero = () => Array.from({ length: d }, () => new Array(d).fill(0)), stats = { hit: 0, log: 0, none: 0, all: 0 };
    const pass = (last) => {
        hessian = zero(); score = new Array(d).fill(0);
        const by = last ? new Map() : null;
        let value = 0;
        for (const { who, x, took, w } of choices) {
            const u = x.map((r) => sum(r.map((v, j) => v * beta[j]))), top = Math.max(...u), e = u.map((v) => Math.exp(v - top)), all = sum(e), p = e.map((v) => v / all), mean = new Array(d).fill(0);
            x.forEach((r, k) => { for (let j = 0; j < d; j++) mean[j] += p[k] * r[j]; });
            value += w * Math.log(p[took]);
            const g = x[took].map((v, j) => w * (v - mean[j]));
            for (let i = 0; i < d; i++) { score[i] += g[i]; for (let j = 0; j <= i; j++) { let h = 0; for (let k = 0; k < x.length; k++) h += p[k] * (x[k][i] - mean[i]) * (x[k][j] - mean[j]); hessian[i][j] += w * h; if (i !== j) hessian[j][i] += w * h; } }
            if (last) { const s = by.get(who) || new Array(d).fill(0); g.forEach((v, j) => { s[j] += v; }); by.set(who, s); stats.hit += w * +(u[took] === top); stats.log += w * Math.log(p[took]); stats.none -= w * Math.log(x.length); stats.all += w; }
        }
        for (let i = 0; i < d; i++) { score[i] -= pull * beta[i]; hessian[i][i] += pull; value -= (pull / 2) * beta[i] ** 2; }
        return { value, by };
    };
    let { value } = pass(false);
    for (let turn = 0; turn < 60; turn++) {
        const H = inverse(hessian), step = H.map((r) => sum(r.map((v, j) => v * score[j]))), from = beta;
        let size = 1, next = null;
        // The whole step, or as much of it as makes things better.
        for (; size > 1e-6; size /= 2) { beta = from.map((b, j) => b + size * step[j]); next = pass(false).value; if (next >= value - 1e-12) break; }
        const moved = Math.max(...step.map((v) => Math.abs(v * size)));
        value = next;
        if (moved < 1e-8) break;
    }
    const { by } = pass(true), H = inverse(hessian), meat = zero(), n = by.size;
    for (const s of by.values()) for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) meat[i][j] += s[i] * s[j];
    const mul = (A, B) => A.map((r) => B[0].map((_, j) => sum(r.map((v, k) => v * B[k][j])))), cov = mul(mul(H, meat), H).map((r) => r.map((v) => (v * n) / Math.max(1, n - 1)));
    return { beta, cov, people: n, hit: stats.hit / stats.all, gain: 1 - stats.log / stats.none };
}

const along = (fit, g) => { const v = sum(g.map((a, i) => a * fit.beta[i])), se = Math.sqrt(Math.max(0, sum(g.map((a, i) => sum(g.map((b, j) => a * b * fit.cov[i][j])))))); return { v, se, low: v - Z * se, high: v + Z * se }; };
// Things whose worths sum to 0 need one number fewer; the last is what the others leave.
const coded = (n, i) => Array.from({ length: n - 1 }, (_, j) => (i === n - 1 ? -1 : +(i === j)));
const beyond = (z) => 2 * normal().above(Math.abs(z));

function gather(answers, id, kinds, weights) {
    const { rows, w, s, least } = people(answers, weights), q = questionOf(s, id);
    if (!kinds.includes(q.kind)) fail(`"${id}" is of the kind "${q.kind}", not ${listed(kinds.map((k) => `"${k}"`), 'or')}`);
    const some = rows.map((r, who) => ({ who, a: r.answers[id], w: w[who] })).filter(({ a }) => a && a !== NONE && a.picks.some((p) => p !== null));
    if (some.length < Math.max(10, least)) fail(`${count(some.length, 'person', 'people')} answered "${id}"; at least ${Math.max(10, least)} are needed`);
    return { q, some };
}

/**
 * The order that a question of pairs or of bests and worsts gives:
 * `{ items, groups, side, circles, fit, sentence, cautions }`, items best first, each
 * `{ item, worth, share, low, high, sure }`. `share` is how often it would be taken from
 * among all of them; shares sum to 1. `sure` is whether it is told from the next one.
 */
export function ranking(answers, id, { weights = null } = {}) {
    const { q, some } = gather(answers, id, ['pairs', 'best'], weights), n = q.items.length, pairs = q.kind === 'pairs', d = n - 1 + (pairs ? 1 : 0), choices = [], cautions = [], won = new Map();
    for (const { who, a, w } of some) a.picks.forEach((p, k) => {
        if (p === null) return;
        const set = q.design[a.version][k];
        if (pairs) {
            choices.push({ who, w, took: p, x: set.map((i, side) => [...coded(n, i), side ? 0 : 1]) });
            const [lo, hi] = [...set].sort((x, y) => x - y), key = `${lo} ${hi}`, c = won.get(key) || { lo, hi, n: 0, k: 0 };
            c.n += w; c.k += w * +(set[p] === lo); won.set(key, c);
        } else {
            choices.push({ who, w, took: p[0], x: set.map((i) => coded(n, i)) });
            const rest = set.map((_, at) => at).filter((at) => at !== p[0]);
            choices.push({ who, w, took: rest.indexOf(p[1]), x: rest.map((at) => coded(n, set[at]).map((v) => -v)) });
        }
    });
    const fit = fitChoices(choices, d), pad = (g) => (pairs ? [...g, 0] : g), worth = q.items.map((_, i) => along(fit, pad(coded(n, i)))), e = worth.map((x) => Math.exp(x.v)), all = sum(e), share = e.map((x) => x / all);
    const items = q.items.map((t, i) => {
        // How the logit of the share moves with the worths gives an interval that stays between 0 and 1.
        const g = pad(coded(n, i).map((v, j) => v - sum(share.map((s, k) => s * coded(n, k)[j])))), { se } = along(fit, g.map((v) => v / (1 - share[i]))), l = Math.log(share[i] / (1 - share[i])), back = (x) => 1 / (1 + Math.exp(-x));
        return { i, item: t.text, worth: worth[i].v, share: share[i], low: back(l - Z * se), high: back(l + Z * se), sure: true };
    }).sort((a, b) => b.worth - a.worth);
    items.forEach((a, k) => { const b = items[k + 1]; if (b) { const t = along(fit, pad(coded(n, a.i).map((v, j) => v - coded(n, b.i)[j]))); a.sure = beyond(t.v / t.se) < 0.05; } });
    // Runs of items that are not told from their neighbour.
    const groups = [];
    items.forEach((t, k) => { if (k && !items[k - 1].sure) groups[groups.length - 1].push(t.item); else groups.push([t.item]); });
    let side = null, circles = null;
    if (pairs) {
        const s = along(fit, [...new Array(n - 1).fill(0), 1]), p = beyond(s.v / s.se);
        side = { share: 1 / (1 + Math.exp(-s.v)), p };
        if (p < 0.01 && Math.abs(side.share - 0.5) > 0.03) cautions.push(`Of two equal things the first shown is taken ${percent(side.share)} of the time; the order given here allows for that.`);
        const chi = sum([...won.values()].map(({ lo, hi, n: m, k }) => { const at = 1 / (1 + Math.exp(worth[hi].v - worth[lo].v)); return (k - m * at) ** 2 / (m * at * (1 - at)); })), df = won.size - (n - 1);
        if (df > 0) { circles = { p: chiSquared(df).above(chi), df }; if (circles.p < 0.01) cautions.push('The choices go in circles more than one order allows: which wins depends on what it stands beside.'); }
    }
    if (some.length < 60) cautions.push(`Only ${some.length} people chose; the middle of the order may still change.`);
    const top = groups[0].length > 1 ? `${listed(groups[0].map((t) => `"${short(t)}"`))} lead and cannot be told apart` : `"${short(items[0].item)}" leads: of all ${n} it would be taken ${percent(items[0].share)} of the time (${percent(items[0].low)} to ${percent(items[0].high)})`;
    return { id, kind: q.kind, text: q.text, n: some.length, items: items.map(({ i, ...t }) => t), groups, side, circles, fit: { hit: fit.hit, gain: fit.gain }, cautions, sentence: `${top}; last is "${short(items[n - 1].item)}" with ${percent(items[n - 1].share)}. If all were alike, each would have ${percent(1 / n)}.` };
}

const amount = (level) => { const m = /-?\d+(?:[.,]\d+)?/.exec(level.replace(/(\d),(?=\d{3}\b)/g, '$1')); return m ? Number(m[0].replace(',', '.')) : NaN; };

/**
 * What a question of cards tells of each property.
 * @param {{ weights?: Object, money?: string }} [options] - `money` is a property whose values are
 *   amounts; the others are then also told in it
 * @returns {{ attributes, neither, fit, worthOf(offer), would(offers), sentence, cautions }} an attribute is
 *   `{ name, importance, p, levels: [{ level, worth, low, high, inMoney }] }`: worths of one attribute sum to
 *   0, `importance` is its share of all the difference the properties make
 */
export function offers(answers, id, { weights = null, money = null } = {}) {
    const { q, some } = gather(answers, id, ['cards'], weights), cautions = [], cash = money === null ? -1 : q.attributes.findIndex((a) => a.name.toLowerCase() === money.toLowerCase());
    if (money !== null && cash < 0) fail(`"${id}" has no property "${money}"; it has ${listed(q.attributes.map((a) => a.name))}`);
    const amounts = cash < 0 ? null : q.attributes[cash].levels.map(amount);
    if (amounts?.some((v) => v !== v)) fail(`the values of "${money}" are not all amounts`);
    const model = (straight) => {
        const start = [], width = q.attributes.map((a, k) => (straight && k === cash ? 1 : a.levels.length - 1));
        let d = 0;
        for (const v of width) { start.push(d); d += v; }
        const none = q.neither ? d++ : -1, code = (card) => { const x = new Array(d).fill(0); card.forEach((l, k) => { if (straight && k === cash) x[start[k]] = amounts[l]; else coded(q.attributes[k].levels.length, l).forEach((v, j) => { x[start[k] + j] = v; }); }); return x; };
        const alone = new Array(d).fill(0);
        if (none >= 0) alone[none] = 1;
        const choices = some.flatMap(({ who, a, w }) => a.picks.flatMap((p, k) => (p === null ? [] : [{ who, w, took: p, x: [...q.design[a.version][k].map(code), ...(none >= 0 ? [alone] : [])] }])));
        return { fit: fitChoices(choices, d), start, d, none, code, alone, level: (k, l) => { const g = new Array(d).fill(0); coded(q.attributes[k].levels.length, l).forEach((v, j) => { g[start[k] + j] = v; }); return g; } };
    };
    const m = model(false), line = cash < 0 ? null : model(true), slope = line && along(line.fit, Array.from({ length: line.d }, (_, j) => +(j === line.start[cash]))), usable = slope && Math.abs(slope.v / slope.se) > 3;
    if (line && !usable) cautions.push(`"${money}" moved the choices too little to measure the others in it.`);
    const attributes = q.attributes.map((a, k) => {
        const n = a.levels.length, base = line && usable && k !== cash ? line.level(k, 0) : null;
        const levels = a.levels.map((level, l) => {
            const t = along(m.fit, m.level(k, l)), out = { level, worth: t.v, low: t.low, high: t.high };
            if (base) {
                // Against the first value: how much more (or less) may be asked for this one.
                const g = line.level(k, l).map((v, j) => v - base[j]), diff = along(line.fit, g), ratio = -diff.v / slope.v, u = g.map((v, j) => -v / slope.v + (j === line.start[cash] ? diff.v / slope.v ** 2 : 0)), { se } = along(line.fit, u);
                out.inMoney = l ? { value: ratio, low: ratio - Z * se, high: ratio + Z * se } : { value: 0, low: 0, high: 0 };
            }
            return out;
        });
        // Whether the property matters at all: its worths against their errors, together.
        const at = Array.from({ length: n - 1 }, (_, j) => m.start[k] + j), C = inverse(at.map((i) => at.map((j) => m.fit.cov[i][j]))), chi = sum(at.map((i, r) => sum(at.map((j, c) => m.fit.beta[i] * C[r][c] * m.fit.beta[j]))));
        return { name: a.name, p: chiSquared(n - 1).above(chi), range: Math.max(...levels.map((x) => x.worth)) - Math.min(...levels.map((x) => x.worth)), levels };
    });
    const all = sum(attributes.map((a) => a.range)) || 1, worthOf = (offer) => m.code(q.attributes.map((a) => { const want = offer[a.name], l = a.levels.findIndex((x) => x.toLowerCase() === String(want).toLowerCase()); return l < 0 ? fail(`"${a.name}" of an offer is ${listed(a.levels.map((x) => `"${x}"`), 'or')}, not "${want}"`) : l; }));
    for (const a of attributes) a.importance = a.range / all;
    if (some.length < 100) cautions.push(`Only ${some.length} people chose; for offers a hundred is little.`);
    if (m.fit.hit < 1 / q.size + 0.05) cautions.push('The properties hardly explain the choices: people chose nearly at random, or by something that is not on the cards.');
    const order = [...attributes].sort((a, b) => b.importance - a.importance), best = (a) => a.levels.reduce((x, y) => (y.worth > x.worth ? y : x));
    return {
        id, text: q.text, n: some.length, attributes, neither: m.none < 0 ? null : along(m.fit, m.alone).v, fit: { hit: m.fit.hit, gain: m.fit.gain }, cautions,
        /** The worth of one offer, `{ property: value }`. */
        worthOf: (offer) => sum(worthOf(offer).map((v, j) => v * m.fit.beta[j])),
        /** How the choices would be shared among offers (and none of them, when that could be chosen): `[{ offer, share }]`. */
        would(list) {
            const x = [...list.map(worthOf), ...(m.none >= 0 ? [m.alone] : [])], u = x.map((r) => sum(r.map((v, j) => v * m.fit.beta[j]))), top = Math.max(...u), e = u.map((v) => Math.exp(v - top)), s = sum(e);
            return e.map((v, k) => ({ offer: list[k] ?? null, name: list[k] ? Object.values(list[k]).join(', ') : q.neither, share: v / s }));
        },
        sentence: `${order[0].name} matters most (${percent(order[0].importance)} of all the difference made), then ${order.slice(1).map((a) => `${a.name} (${percent(a.importance)})`).join(', ')}. ${order.filter((a) => a.p < 0.05).map((a) => `Of ${a.name}, "${best(a).level}" is liked best`).join('; ') || 'No property is sure to matter'}.${order.some((a) => a.p >= 0.05) ? ` ${listed(order.filter((a) => a.p >= 0.05).map((a) => a.name))} may not matter at all.` : ''}${usable ? ` In ${money}: ${attributes.filter((a, k) => k !== cash).flatMap((a) => a.levels.slice(1).map((l) => `"${l.level}" rather than "${a.levels[0].level}" is worth ${round(l.inMoney.value, 1)} (${round(l.inMoney.low, 1)} to ${round(l.inMoney.high, 1)})`)).join('; ')}.` : ''}`,
    };
}
