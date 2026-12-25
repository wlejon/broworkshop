// lib/report/groups.js — questions about groups: does a number differ between
// them, does a share, and how one number is spread.

import { adjust, anova, bootstrap, chiSquare, describe, fisher, kruskal, mannWhitney, meanInterval, median, permutationTest, proportion, quantile, tTest } from '/lib/frame/index.js';
import { box, errorbar, figure, histogram, rule, strip, violin } from '/lib/figure/index.js';
import { Finding, caution, missing } from './context.js';
import { Writer, cap, decimals, list, num, pText, plural, shareDecimals, was } from './words.js';

const INK = '#16181d', SURE = 0.05;
const tall = (k) => Math.min(640, 96 + 44 * Math.max(2, k));

/** The middle value and its 95% interval, from the ranks alone. */
function middle(x) {
    const s = Float64Array.from(x).sort(), n = s.length, half = (1.959964 * Math.sqrt(n)) / 2;
    return { value: quantile(s, 0.5), low: s[Math.max(0, Math.floor(n / 2 - half) - 1)], high: s[Math.min(n - 1, Math.ceil(n / 2 + half))] };
}

/** Each two groups with what lies between them, the p-values adjusted together. */
function pairsOf(groups, test) {
    const out = [], m = (groups.length * (groups.length - 1)) / 2;
    for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) out.push({ a: groups[i].name, b: groups[j].name, ...test(groups[i], groups[j], 1 - SURE / m) });
    // A test that cannot be made settles nothing.
    for (const q of out) if (!(q.p >= 0)) q.p = 1;
    adjust(out.map((q) => q.p), 'holm').forEach((p, i) => { out[i].p = p; });
    return out;
}

/** The groups whose values lie furthest apart, the greater first. */
const ends = (groups) => { const s = [...groups].sort((a, b) => b.value - a.value); return [s[0], s[s.length - 1]]; };

/** "for Merrowan"; of a yes or no "where rain is no", and then `after` it "where it is yes". */
const at = (g, after) => { const m = /^(.*): (yes|no)$/.exec(g.name); return m ? `where ${after ? 'it' : m[1]} is ${m[2]}` : `for ${g.name}`; };

/** Numbers that claims about any two groups may give, beside those that are written. */
function keepPairs(w, f, kind) {
    for (const q of f.pairs) {
        const a = f.groups.find((g) => g.name === q.a), b = f.groups.find((g) => g.name === q.b), k = kind === 'points' ? 100 : 1;
        for (const v of [q.value, q.low, q.high]) w.keep(k * v, kind, [q.a, q.b]);
        if (a.value > 0 && b.value > 0) { w.keep(100 * (a.value / b.value - 1), 'relative', [q.a, q.b, 'than']); w.keep(100 * (b.value / a.value - 1), 'relative', [q.b, q.a, 'than']); }
    }
}

// --- a number by group ----------------------------------------------------------------------

/** compare('wait', 'clinic', { of: 'mean' | 'median', order, question, headline, id }) */
export function compareFinding(ctx, q) {
    const V = ctx.column(q.value), B = ctx.column(q.by), v = ctx.numbers(q.value), of = q.of || 'mean', w = new Writer(V.unit), all = ctx.table.rowCount;
    if (of !== 'mean' && of !== 'median') throw new Error(`report: compare() is of the 'mean' or the 'median', not "${of}"`);
    const parts = ctx.split(q.by, (i) => Number.isFinite(v[i]), q.order), cautions = [missing(parts.dropped, all)], method = [];
    let groups = parts.groups.map((g) => ({ name: g.name, list: Float64Array.from(g.at, (i) => v[i]), at: g.at }));

    // Rows of one subject are one: their mean stands for them.
    if (ctx.subject) {
        const s = ctx.table.column(ctx.subject), who = ctx.column(ctx.subject).said;
        const met = new Map();
        let joined = 0;
        groups = groups.map((g) => {
            const by = new Map();
            for (const i of g.at) { const k = s.get(i); if (!by.has(k)) by.set(k, []); by.get(k).push(v[i]); }
            for (const k of by.keys()) met.set(k, (met.get(k) || 0) + 1);
            joined += g.at.length - by.size;
            return { ...g, list: Float64Array.from(by.values(), (l) => l.reduce((a, b) => a + b, 0) / l.length) };
        });
        if (joined) method.push(`Rows of the same ${who} were averaged first, so that each counts once.`);
        const twice = [...met.values()].filter((k) => k > 1).length;
        if (twice) cautions.push(caution('paired', 'warning', `${plural(twice, who)} ${twice === 1 ? 'is' : 'are'} in more than one group; the test takes the groups for different ones.`));
    }
    const small = groups.filter((g) => g.list.length < 3);
    if (small.length) { groups = groups.filter((g) => g.list.length >= 3); cautions.push(caution('few-rows', 'warning', `${list(small.map((g) => g.name))} had fewer than 3 values and ${small.length === 1 ? 'is' : 'are'} left out.`)); }
    if (groups.length < 2) throw new Error(`report: only ${groups.length} group of "${q.by}" has three values of "${q.value}" or more`);
    for (const g of groups) {
        const d = describe(g.list), m = of === 'mean' ? meanInterval(g.list) : null, e = m ? { value: m.mean, low: m.low, high: m.high } : middle(g.list);
        Object.assign(g, e, { n: g.list.length, sd: d.sd });
        if (g.n < 10) cautions.push(caution('few-rows', 'warning', `${g.name} has only ${g.n} values.`));
        else if (of === 'mean' && g.n < 30 && Math.abs(d.skewness) > 1.5) cautions.push(caution('skewed', 'warning', `${g.name} has ${g.n} values that lean far to one side, so its mean hangs on a few; \`of: 'median'\` leans on less.`));
    }
    const m = (groups.length * (groups.length - 1)) / 2;
    const pairs = pairsOf(groups, (a, b, level) => {
        if (of === 'mean') { const t = tTest(a.list, b.list, { level }); return { value: t.difference, low: t.low, high: t.high, p: t.p }; }
        // Drawn again row by row, each with its group.
        const x = Float64Array.from([...a.list, ...b.list]), code = Float64Array.from(x, (_, i) => +(i >= a.n)), part = (l, c, k) => median(l.filter((_, i) => c[i] === k));
        const s = bootstrap([x, code], (l, c) => part(l, c, 0) - part(l, c, 1), { level, times: 1000, method: 'percentile' });
        return { value: a.value - b.value, low: s.low, high: s.high, p: permutationTest(a.list, b.list, median, { times: 1999 }).p };
    });
    const lists = groups.map((g) => g.list), whole = m === 1 ? null : of === 'mean' ? anova(...lists, { equal: false }) : kruskal(...lists), p = whole ? (whole.p >= 0 ? whole.p : 1) : pairs[0].p;
    const n = groups.reduce((s, g) => s + g.n, 0), [hi, lo] = ends(groups), noun = of === 'mean' ? 'mean' : 'median';
    method.push(of === 'mean' ? `${m === 1 ? "Welch's t test of two means" : "Welch's analysis of variance, then Welch's t test for each two groups, adjusted together by Holm's method"}; it does not take the groups to be spread alike.`
        : `${m === 1 ? 'Two medians compared by dealing the values out anew 1,999 times' : 'The Kruskal-Wallis test, then each two medians by dealing the values out anew 1,999 times, adjusted by Holm\'s method'}; intervals by drawing the rows again 1,000 times.`);

    const f = new Finding('compare', q, {
        question: `Is there a difference in ${V.said} by ${B.said}?`, value: V, by: B, n, p, groups, pairs, cautions, method, writer: w, of,
        tell(f) {
            const gap = f.between(hi.name, lo.name), d = decimals((gap.high - gap.low) / 2), two = [hi.name, lo.name], total = ctx.subject ? num(n) : ctx.count(n, w);
            w.keep(n); w.keep(groups.length); w.keep(m);
            keepPairs(w, f, w.kind(w.apart));
            f.estimate = gap.value; f.low = gap.low; f.high = gap.high;
            const wide = m > 1 ? `, widened for the ${num(m)} pairs` : '', span = w.rangeDiff(gap.low, gap.high, d, two), size = w.diff(gap.value, d, two), A = w.v(hi.value, d, hi.name), Z = w.v(lo.value, d, lo.name), apart = f.pairs.filter((q) => q.p < SURE).length;
            if (f.clear && gap.clear) {
                const more = m > 1 ? ` ${apart === m ? `All ${num(m)} pairs are clearly apart.` : `${num(apart)} of the ${num(m)} pairs ${apart === 1 ? 'is' : 'are'} clearly apart.`}` : '';
                w.keep(apart);
                return { headline: `${V.label} ${was(V.label)} ${size} higher ${at(hi)} than ${at(lo, hi)}`,
                    sentence: `The ${noun} was ${A} ${at(hi)} and ${Z} ${at(lo, hi)}, ${m > 1 ? 'the two ends of ' + num(groups.length) + ' groups, ' : ''}a difference of ${size} (95% interval ${span}${wide}).${more}` };
            }
            if (f.clear) return { headline: `${V.label} differed by ${B.said}, but no two groups are clearly apart`, sentence: `Taken together the ${num(groups.length)} groups differ (${pText(f.adjusted)}), yet no pair does by itself: the ${noun}s run from ${Z} ${at(lo, hi)} to ${A} ${at(hi)}, ${size} apart (95% interval ${span}${wide}).` };
            return { headline: m === 1 && at(hi) === `for ${hi.name}` ? `No clear difference in ${V.said} between ${hi.name} and ${lo.name}` : `No clear difference in ${V.said} by ${B.said}`,
                sentence: `The ${noun} was ${A} ${at(hi)} and ${Z} ${at(lo, hi)}. The difference, ${size}, could be anything from ${span} (95% interval${wide}), so ${total === num(n) ? `these ${total} values` : `these ${total}`} do not settle it.` };
        },
        lay: (w) => ({ columns: [B.label, 'Number', cap1(noun), '95% interval', 'Standard deviation'], rows: groups.map((g) => { const d = decimals((g.high - g.low) / 2); return [g.name, w.n(g.n), w.v(g.value, d, g.name), w.range(g.low, g.high, d, g.name), w.v(g.sd, d, g.name, w.apart)]; }) }),
        caption: of === 'median' ? `${V.label} by ${B.said}. Boxes hold the middle half of the values, with the median as a line.` : `${V.label} by ${B.said}. Black: the mean and its 95% interval. Blue: ${n / groups.length > 60 ? 'where the values lie' : 'each value'}.`,
        draw(options) {
            const names = [], values = [];
            for (const g of groups) for (const x of g.list) { names.push(g.name); values.push(x); }
            const spec = { x: { value: 'value', label: V.axis }, y: { value: 'group', label: B.label, domain: groups.map((g) => g.name) }, alt: this.sentence, ...options };
            if (options.size && options.size.width === 672) spec.height = tall(groups.length);
            spec.marks = of === 'median' ? [box()] : [n / groups.length > 60 ? violin({ inner: null }) : strip(), errorbar({ color: INK })];
            return figure({ value: Float64Array.from(values), group: names }, spec);
        },
        /** How often a value of `a` is above one of `b`: averages say little of single ones. */
        above(a, b) { const list = (k) => groups.find((g) => g.name === k).list; return mannWhitney(list(a), list(b)).greater; },
    });
    return f;
}
const cap1 = (s) => s[0].toUpperCase() + s.slice(1);

// --- a share, by group or not -----------------------------------------------------------------

/** share('came', { by: 'arm', is, said: 'came to their appointment', order }) */
export function shareFinding(ctx, q) {
    const V = ctx.column(q.value), c = V.column, all = ctx.table.rowCount, w = new Writer('%');
    let is = q.is;
    if (is === undefined) {
        if (c.type === 'bool') is = true;
        else {
            const seen = new Set();
            for (let i = 0; i < c.length && seen.size < 4; i++) if (!c.isNull(i)) seen.add(c.get(i));
            if (seen.size === 2 && seen.has(0) && seen.has(1)) is = 1;
            else throw new Error(`report: say which value of "${q.value}" to count, as share('${q.value}', { is: ${JSON.stringify([...seen][0] ?? '')} })`);
        }
    }
    const yes = (i) => c.get(i) === is, said = q.said || (is === true || is === 1 ? `had ${V.said}` : `had ${V.said} ${is}`);
    const tally = (at) => { let k = 0; for (const i of at) if (yes(i)) k++; const e = proportion(k, at.length); return { k, n: at.length, value: e.share, low: e.low, high: e.high }; };
    const base = { value: { ...V, said: `the share that ${said}` }, writer: w, said };
    if (q.by == null) {
        const at = Array.from({ length: all }, (_, i) => i).filter((i) => !c.isNull(i));
        if (!at.length) throw new Error(`report: "${q.value}" has no values`);
        const one = tally(at), d = shareDecimals((one.high - one.low) / 2);
        return new Finding('share', q, {
            ...base, question: `How many ${said}?`, n: one.n, estimate: one.value, low: one.low, high: one.high, groups: [], cautions: [missing(all - at.length, all), ctx.repeats(at)], method: ["Wilson's interval for a share."],
            tell: () => ({ headline: `${w.share(one.value, d)} ${said}`, sentence: `${w.n(one.k)} of ${ctx.count(one.n, w)} ${said}: ${w.share(one.value, d)} (95% interval ${w.share(one.low, d)} to ${w.share(one.high, d)}).` }),
            lay: () => ({ columns: ['', 'Number', 'Share'], rows: [[cap1(said), num(one.k), w.share(one.value, d)], ['The others', w.n(one.n - one.k), w.share(1 - one.value, d)]] }),
            caption: `The share that ${said}, with its 95% interval.`,
            draw(options) { return figure([{ what: 'all', share: one.value, low: one.low, high: one.high }], { x: { value: 'share', label: `Share that ${said}`, format: '%', domain: [0, 1] }, y: { value: 'what', label: 'Rows' }, marks: [errorbar({ x1: 'low', x2: 'high' })], alt: this.sentence, ...options, ...(options.size && options.size.width === 672 ? { height: 130 } : {}) }); },
        });
    }
    const B = ctx.column(q.by), parts = ctx.split(q.by, (i) => !c.isNull(i), q.order), groups = parts.groups.map((g) => ({ name: g.name, ...tally(g.at) })), n = groups.reduce((s, g) => s + g.n, 0), m = (groups.length * (groups.length - 1)) / 2;
    const cautions = [missing(parts.dropped, all), ctx.repeats(parts.groups.flatMap((g) => g.at)), ...groups.filter((g) => g.n < 10).map((g) => caution('few-rows', 'warning', `${g.name} has only ${plural(g.n, 'row')}.`))];
    let exact = false;
    const pairs = pairsOf(groups, (a, b, level) => {
        // Newcombe's interval: from how far each share could be out by itself.
        const A = proportion(a.k, a.n, { level }), Z = proportion(b.k, b.n, { level }), d = a.value - b.value, cells = [[a.k, a.n - a.k], [b.k, b.n - b.k]], sum = a.k + b.k, off = a.n + b.n - sum;
        const least = (Math.min(a.n, b.n) * Math.min(sum, off)) / (a.n + b.n);
        if (sum && off && least < 5) exact = true;
        return { value: d, low: d - Math.hypot(A.share - A.low, Z.high - Z.share), high: d + Math.hypot(A.high - A.share, Z.share - Z.low), p: !sum || !off ? 1 : least < 5 ? fisher(cells).p : chiSquare(cells).p };
    });
    const some = groups.reduce((s, g) => s + g.k, 0), whole = m === 1 ? pairs[0].p : !some || some === n ? 1 : chiSquare(groups.map((g) => [g.k, g.n - g.k])).p, [hi, lo] = ends(groups);
    return new Finding('share', q, {
        ...base, by: B, question: `Does the share that ${said} differ by ${B.said}?`, n, p: whole, groups, pairs, cautions,
        method: [`${m === 1 ? (exact ? "Fisher's exact test" : 'A chi-square test') : `A chi-square test of all groups, then of each two${exact ? " (Fisher's exact test where few are expected)" : ''}, adjusted by Holm's method`}; Wilson's intervals for the shares and Newcombe's for their difference.`],
        tell(f) {
            const gap = f.between(hi.name, lo.name), two = [hi.name, lo.name], d = shareDecimals((gap.high - gap.low) / 2);
            f.estimate = gap.value; f.low = gap.low; f.high = gap.high;
            w.keep(n); w.keep(groups.length); w.keep(m);
            keepPairs(w, f, 'points');
            const size = w.points(gap.value, d, two), wide = m > 1 ? `, widened for the ${num(m)} pairs` : '', span = `${num(100 * gap.low, d)} to ${num(100 * gap.high, d)}`, A = w.share(hi.value, d, hi.name), Z = w.share(lo.value, d, lo.name);
            const start = `The share that ${said} was ${A} ${at(hi)} (${w.n(hi.k)} of ${w.n(hi.n)}) and ${Z} ${at(lo, hi)} (${w.n(lo.k)} of ${w.n(lo.n)})`;
            if (f.clear && gap.clear) return { headline: `The share that ${said} was ${size} higher ${at(hi)} than ${at(lo, hi)}`, sentence: `${start}: a difference of ${size} (95% interval ${span}${wide}).` };
            if (f.clear) return { headline: `The share that ${said} differed by ${B.said}, but no two groups are clearly apart`, sentence: `${start}, ${size} apart (95% interval ${span}${wide}). Taken together the ${num(groups.length)} groups differ (${pText(f.adjusted)}), yet no pair does by itself.` };
            return { headline: `No clear difference in the share that ${said} ${m === 1 && at(hi) === `for ${hi.name}` ? `between ${hi.name} and ${lo.name}` : `by ${B.said}`}`, sentence: `${start}. The difference could be anything from ${span} percentage points (95% interval${wide}), so these ${num(n)} do not settle it.` };
        },
        lay: (w) => ({ columns: [B.label, 'Number', cap1(said), 'Share', '95% interval'], rows: groups.map((g) => { const d = shareDecimals((g.high - g.low) / 2); return [g.name, w.n(g.n), w.n(g.k), w.share(g.value, d, g.name), `${w.share(g.low, d, g.name)} to ${w.share(g.high, d, g.name)}`]; }) }),
        caption: `The share that ${said}, by ${B.said}, with 95% intervals.`,
        draw(options) {
            return figure(groups.map((g) => ({ group: g.name, share: g.value, low: g.low, high: g.high })), {
                x: { value: 'share', label: `Share that ${said}`, format: '%', domain: [0, null] }, y: { value: 'group', label: B.label, domain: groups.map((g) => g.name) }, marks: [errorbar({ x1: 'low', x2: 'high' })], alt: this.sentence, ...options, ...(options.size && options.size.width === 672 ? { height: tall(groups.length) } : {}),
            });
        },
    });
}

// --- one number ---------------------------------------------------------------------------------

/** spread('wait') */
export function spreadFinding(ctx, q) {
    const V = ctx.column(q.value), v = ctx.numbers(q.value), at = [], w = new Writer(V.unit);
    for (let i = 0; i < v.length; i++) if (Number.isFinite(v[i])) at.push(i);
    if (at.length < 3) throw new Error(`report: "${q.value}" has ${plural(at.length, 'value')}; a spread needs three or more`);
    const x = Float64Array.from(at, (i) => v[i]), s = describe(x), mid = middle(x), d = decimals(Math.max((mid.high - mid.low) / 2, (s.q3 - s.q1) / 20) || s.sd / 10);
    return new Finding('spread', q, {
        question: `How are the values of ${V.said} spread?`, value: V, n: s.n, estimate: s.median, low: mid.low, high: mid.high, writer: w,
        cautions: [missing(v.length - at.length, v.length), ctx.repeats(at), s.n < 10 ? caution('few-rows', 'warning', `There are only ${s.n} values.`) : null],
        method: ['The interval of the median comes from the ranks of the values and takes no shape for granted.'],
        tell() {
            const lean = Math.abs(s.skewness) > 1 ? ` The mean, ${w.v(s.mean, d)}, lies ${s.mean > s.median ? 'above' : 'under'} it, drawn there by a long tail.` : '';
            return { headline: `${V.label}: half of all values lie between ${w.v(s.q1, d)} and ${w.v(s.q3, d)}`, sentence: `The middle one of ${w.n(s.n, 'value')} is ${w.v(s.median, d)} (95% interval ${w.range(mid.low, mid.high, d)}); half lie between ${w.v(s.q1, d)} and ${w.v(s.q3, d)}, and all between ${w.v(s.min, d)} and ${w.v(s.max, d)}.${lean}` };
        },
        lay: (w) => ({ columns: ['Number', 'Least', 'Lower quarter', 'Median', 'Upper quarter', 'Greatest', 'Mean'], rows: [[w.n(s.n), ...[s.min, s.q1, s.median, s.q3, s.max, s.mean].map((x) => w.v(x, d))]] }),
        caption: `How many rows have each value of ${V.said}; the dashed line is the median.`,
        draw(options) { return figure({ value: x }, { x: { value: 'value', label: V.axis }, y: { label: cap(ctx.rowName) + 's' }, marks: [histogram(), rule({ x: s.median, label: 'median' })], alt: this.sentence, ...options }); },
    });
}
