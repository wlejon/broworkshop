// lib/report/lines.js — questions about how one number goes with another: with
// time, or with a second number, others taken into account.

import { addSpan, correlation, linear, parseSpan, studentT, trunc } from '/lib/frame/index.js';
import { dot, figure, hexbin, line, ribbon } from '/lib/figure/index.js';
import { Finding, caution, missing } from './context.js';
import { Writer, decimals, list, low, num, plural, withUnit, was } from './words.js';

const DAY = 86400000, FIT = '#b34700', MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The p-value and the 95% interval of an estimate whose error is `se`. */
function sure(estimate, se, df) {
    if (!(se > 0)) return { p: estimate ? 0 : 1, low: estimate, high: estimate };
    const t = studentT(df), q = t.beyond(0.025);
    return { p: Math.min(1, 2 * t.above(Math.abs(estimate / se))), low: estimate - q * se, high: estimate + q * se };
}

// --- time -------------------------------------------------------------------------------------

const SEASONS = { month: (t) => new Date(t).getUTCMonth(), weekday: (t) => new Date(t).getUTCDay(), hour: (t) => new Date(t).getUTCHours() };

/** The series a question is about: one value for each time, in order. */
function seriesOf(ctx, q) {
    const T = ctx.table.column(q.over), n = ctx.table.rowCount, reduce = q.reduce || 'mean', counted = reduce === 'count' && q.value == null, y = counted ? null : ctx.numbers(q.value), notes = [];
    if (T.type === 'string' || T.type === 'bool') throw new Error(`report: "${q.over}" holds no times; cast it first, as table.cast({ ${JSON.stringify(q.over)}: 'date' })`);
    if (!['mean', 'sum', 'count'].includes(reduce)) throw new Error(`report: trend() reduces by 'mean', 'sum' or 'count', not "${reduce}"`);
    const t = T.toFloat64(), dated = T.type === 'date', span = q.every ? parseSpan(q.every) : null, by = new Map();
    if (span && !dated) throw new Error(`report: \`every\` needs dates, and "${q.over}" has numbers`);
    let from = Infinity, to = -Infinity, dropped = 0;
    for (let i = 0; i < n; i++) {
        if (!Number.isFinite(t[i]) || (y && !Number.isFinite(y[i]))) { dropped++; continue; }
        const k = span ? trunc(t[i], span) : t[i];
        if (!by.has(k)) by.set(k, { sum: 0, n: 0 });
        const g = by.get(k);
        g.sum += y ? y[i] : 1; g.n++;
        from = Math.min(from, t[i]); to = Math.max(to, t[i]);
    }
    let times = [...by.keys()].sort((a, b) => a - b);
    if (span && reduce !== 'mean' && times.length > 2) {
        // A sum over a part of a month is no month's; a span without rows has a sum of 0.
        const cut = (k) => { const end = addSpan(k, span), slack = (end - k) * 0.1; return from - k > slack && k === times[0] || end - to > Math.max(slack, DAY) && k === times[times.length - 1]; }, short = times.filter(cut);
        if (short.length) { times = times.filter((k) => !short.includes(k)); notes.push(`The ${short.length === 1 ? 'span at one end is' : 'spans at both ends are'} incomplete and left out.`); }
        const all = [];
        for (let k = times[0]; k <= times[times.length - 1] && all.length < 100000; k = addSpan(k, span)) all.push(k);
        times = all;
    }
    return { times, values: times.map((k) => { const g = by.get(k); return !g ? 0 : reduce === 'mean' ? g.sum / g.n : g.sum; }), dropped, dated, notes, rows: n - dropped, several: !span && by.size < n - dropped };
}

/** How a time is named, by how far apart the times are. */
function timeName(ms, step) {
    const d = new Date(ms), y = d.getUTCFullYear(), m = MONTHS[d.getUTCMonth()];
    return step > 300 * DAY ? String(y) : step > 25 * DAY ? `${m} ${y}` : `${d.getUTCDate()} ${m} ${y}`;
}

const SPANS = { mo: 'month', q: 'quarter', y: 'year', w: 'week', d: 'day', h: 'hour', m: 'minute', min: 'minute' };
/** '1mo' as "month", '2w' as "2 weeks". */
function spanName(every) {
    const [, n, u] = /^\s*(\d*)\s*([a-z]+?)\s*$/i.exec(String(every)) || [null, '', String(every)], name = SPANS[u] || u;
    return n && n !== '1' ? `${n} ${name}s` : name;
}

/**
 * trend('sales', 'day', { every: '1mo', reduce: 'mean' | 'sum' | 'count', season: 'month' | 'weekday' | 'hour' | steps })
 */
export function trendFinding(ctx, q) {
    const s = seriesOf(ctx, q), { times, values: y } = s, n = times.length, counted = q.value == null, O = ctx.column(q.over);
    if (n < 5) throw new Error(`report: a trend needs 5 times or more, and "${q.over}" has ${n}${q.every ? ` by ${q.every}` : ''}`);
    const V = counted ? { name: 'count', label: q.label || 'Rows', said: q.label ? low(q.label) : 'rows', unit: null, axis: q.label || 'Rows', better: null, more: [], less: [], words: [] } : ctx.column(q.value), w = new Writer(V.unit);
    const length = times[n - 1] - times[0], step = length / (n - 1), [unit, long] = !s.dated ? [O.unit || O.said, 1] : length > 730 * DAY ? ['year', 365.25 * DAY] : length > 60 * DAY ? ['month', 30.4375 * DAY] : length > 2 * DAY ? ['day', DAY] : ['hour', DAY / 24];
    const t = Float64Array.from(times, (k) => (k - times[0]) / long), mid = t.reduce((a, b) => a + b, 0) / n, mean = y.reduce((a, b) => a + b, 0) / n, cautions = [missing(s.dropped, ctx.table.rowCount)], method = [...s.notes];

    let season = null;
    if (q.season) {
        const of = typeof q.season === 'number' ? (_, i) => i % q.season : SEASONS[q.season];
        if (!of || (typeof q.season === 'string' && !s.dated)) throw new Error(`report: season is ${Object.keys(SEASONS).join(', ')} (of dates), or how many times make a round`);
        season = times.map((k, i) => 's' + of(k, i));
        const seen = new Map();
        for (const k of season) seen.set(k, (seen.get(k) || 0) + 1);
        if (n < 2 * seen.size) throw new Error(`report: a season of ${seen.size} needs ${2 * seen.size} times or more, and there are ${n}`);
        method.push('What comes back with the season was taken out before the trend was measured.');
    }
    const table = { y: Float64Array.from(y), t, u: t.map((v) => (v - mid) ** 2), ...(season ? { s: season } : {}) }, rest = season ? ' + s' : '';
    const m = linear(table, `y ~ t${rest}`), slope = m.coefficient('t'), e = m.residuals;
    // Neighbours in time are alike: n of them say as much as fewer that are not.
    let a = 0, b = 0;
    for (let i = 0; i < n; i++) { b += e[i] * e[i]; if (i) a += e[i] * e[i - 1]; }
    const r1 = b > 0 ? Math.min(0.95, Math.max(0, a / b)) : 0, wide = Math.sqrt((1 + r1) / (1 - r1)), df = Math.max(2, m.df[1] / wide ** 2), se = slope.se * wide, made = sure(slope.estimate, se, df), sigma = Math.sqrt(b / m.df[1]);
    method.push(`A straight line by least squares over ${plural(n, 'time')}${q.every ? ` (${s.rows === n ? '' : `each the ${q.reduce || 'mean'} of its rows, `}by ${spanName(q.every)})` : s.several ? ' (rows of one time averaged)' : ''}${r1 > 0.05 ? `; its interval is ${num(wide, 1)} times as wide as usual, since neighbouring times are alike (r = ${num(r1, 2)})` : ''}.`);
    if (n < 12) cautions.push(caution('few-rows', 'warning', `There are only ${n} times to judge a trend by.`));
    if (n > 7 + (season ? 12 : 0)) {
        const bent = linear(table, `y ~ t + u${rest}`).coefficient('u');
        if (bent.estimate === bent.estimate && sure(bent.estimate, bent.se * wide, df).p < 0.01) cautions.push(caution('bent', 'warning', 'The change was not steady: a straight line gives its mean pace and hides the turn.'));
    }
    const span = t[n - 1], start = mean - slope.estimate * mid, whole = slope.estimate * span, per = s.dated ? `a ${unit}` : `for each ${unit}`, first = s.dated ? timeName(times[0], step) : num(times[0]).replace(/,/g, ''), last = s.dated ? timeName(times[n - 1], step) : num(times[n - 1]).replace(/,/g, '');
    const fit = times.map((k, i) => { const h = studentT(df).beyond(0.025) * Math.hypot((sigma * wide) / Math.sqrt(n), se * (t[i] - mid)), v = mean + slope.estimate * (t[i] - mid); return [v, v - h, v + h]; });

    return new Finding('trend', q, {
        question: `Did ${V.said} change over time?`, value: V, by: O, n, p: made.p, estimate: slope.estimate, low: made.low, high: made.high, writer: w, cautions, method,
        years: s.dated ? [new Date(times[0]).getUTCFullYear(), new Date(times[n - 1]).getUTCFullYear()] : [Math.floor(times[0]), Math.ceil(times[n - 1])],
        tell(f) {
            const d = decimals((made.high - made.low) / 2), up = slope.estimate > 0, dw = decimals(((made.high - made.low) / 2) * span);
            w.keep(n); w.keep(span);
            if (!s.dated) { w.keep(times[0]); w.keep(times[n - 1]); }
            if (f.clear) {
                const size = w.diff(Math.abs(slope.estimate), d), [lo, hi] = up ? [made.low, made.high] : [-made.high, -made.low], part = start > 0 && start > sigma / 2 ? whole / start : null;
                return { headline: `${V.label} ${up ? 'rose' : 'fell'} by ${size} ${per}`,
                    sentence: `From ${first} to ${last} the straight line through ${V.said} ${up ? 'rises' : 'falls'} by ${size} ${per} (95% interval ${w.rangeDiff(lo, hi, d)}), ${w.diff(Math.abs(whole), dw)} in all${part !== null && Math.abs(part) < 10 ? `, or ${w.relative(part)} of where it began` : ''}.` };
            }
            return { headline: `No clear trend in ${V.said} from ${first} to ${last}`, sentence: `The straight line through ${plural(n, 'time')} changes by ${w.diff(slope.estimate, d)} ${per}, and anything from ${w.rangeDiff(made.low, made.high, d)} fits the data (95% interval).` };
        },
        lay: (w) => {
            // Counts are whole; their mean is not.
            const fine = decimals(sigma), d = y.every(Number.isInteger) ? 0 : fine, at = (i) => (s.dated ? timeName(times[i], step) : num(times[i]).replace(/,/g, '')), order = Array.from(y.keys()).sort((i, j) => y[i] - y[j]);
            return { columns: ['', O.label, V.axis], rows: [['First', at(0), w.v(y[0], d)], ['Last', at(n - 1), w.v(y[n - 1], d)], ['Lowest', at(order[0]), w.v(y[order[0]], d)], ['Highest', at(order[n - 1]), w.v(y[order[n - 1]], d)], ['Mean', plural(n, 'time'), w.v(mean, fine)]] };
        },
        caption: `${V.label}${q.every ? ` by ${spanName(q.every)}` : ''}. Orange: the straight line and its 95% interval${season ? ', without the season' : ''}.`,
        draw(options) {
            return figure({ time: s.dated ? times.map((k) => new Date(k)) : Float64Array.from(times), value: Float64Array.from(y), fit: Float64Array.from(fit, (f) => f[0]), low: Float64Array.from(fit, (f) => f[1]), high: Float64Array.from(fit, (f) => f[2]) }, {
                x: { value: 'time', label: O.axis, ...(s.dated ? { zone: 'UTC' } : {}) }, y: { value: 'value', label: V.axis }, marks: [ribbon({ y1: 'low', y2: 'high', color: FIT, opacity: 0.18, quiet: true }), line(), line({ y: 'fit', color: FIT, quiet: true })], alt: this.sentence, ...options,
            });
        },
    });
}

// --- two numbers ---------------------------------------------------------------------------------

/** 1, 2 or 5 of a power of ten, near `v`: a step a reader can picture. */
function round(v) {
    if (!(v > 0)) return 1;
    const p = 10 ** Math.floor(Math.log10(v)), u = v / p;
    return (u < 1.5 ? 1 : u < 3.5 ? 2 : u < 7.5 ? 5 : 10) * p;
}

/** relate('price', 'area', { given: ['city', 'age'], step }) */
export function relateFinding(ctx, q) {
    const Y = ctx.column(q.value), X = ctx.column(q.with), G = (q.given || []).map((k) => ctx.column(k)), all = ctx.table.rowCount, ys = ctx.numbers(q.value), xs = ctx.numbers(q.with), w = new Writer(Y.unit), at = [];
    for (let i = 0; i < all; i++) if (Number.isFinite(ys[i]) && Number.isFinite(xs[i]) && G.every((g) => !g.column.isNull(i))) at.push(i);
    const n = at.length;
    if (n < 8) throw new Error(`report: ${plural(n, 'row')} have both "${q.value}" and "${q.with}"; a relation needs 8 or more`);
    const x = Float64Array.from(at, (i) => xs[i]), y = Float64Array.from(at, (i) => ys[i]), table = { y, x };
    G.forEach((g, i) => { if (g.type === 'date') throw new Error(`report: \`given\` cannot be a date ("${g.name}")`); table['g' + i] = g.column.take(Int32Array.from(at)); });
    const r = correlation(x, y), mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n, sx = Math.sqrt(x.reduce((a, v) => a + (v - mx) ** 2, 0) / (n - 1));
    if (!(sx > 0)) throw new Error(`report: "${q.with}" is the same in every row; nothing can go with it`);
    const rest = G.map((_, i) => ` + g${i}`).join(''), m = linear(table, `y ~ x${rest}`, { errors: 'HC3' }), slope = m.coefficient('x'), plain = G.length ? linear(table, 'y ~ x', { errors: 'HC3' }).coefficient('x') : slope;
    if (!Number.isFinite(slope.estimate)) throw new Error(`report: "${q.with}" can be made from the columns in \`given\`, so nothing is left to relate`);
    const cautions = [missing(all - n, all), ctx.repeats(at)], step = q.step || round(sx), b = slope.estimate * step, ends = [slope.low * step, slope.high * step].sort((p, z) => p - z);
    const centre = x.map((v) => (v - mx) ** 2), bent = linear({ ...table, u: centre }, `y ~ x + u${rest}`, { errors: 'HC3' }).coefficient('u');
    if (n > 12 && bent.p < 0.01) cautions.push(caution('bent', 'warning', 'The relation is not straight: the line gives its mean slope, and it is steeper at one end than at the other.'));
    // Of one leaving, few-row fits move; of 1,000 rows none does.
    if (m.cooks.some((c) => c > 1)) cautions.push(caution('few-carry', 'warning', 'A single row moves the line far; look at it before trusting the slope.'));
    const moved = G.length && Math.abs(plain.estimate - slope.estimate) > 0.25 * Math.max(Math.abs(plain.estimate), Math.abs(slope.estimate));
    if (n < 20) cautions.push(caution('few-rows', 'warning', `There are only ${n} rows.`));
    const others = list(G.map((g) => g.said)), t = studentT(Math.max(1, m.df[1])).beyond(0.025);

    return new Finding('relate', q, {
        question: `Is there a link between ${Y.said} and ${X.said}${G.length ? `, ${others} being equal` : ''}?`, value: Y, by: X, given: G, n, p: slope.p >= 0 ? slope.p : 1, estimate: b, low: ends[0], high: ends[1], step, r: r.r, writer: w, cautions,
        method: [`Least squares${G.length ? ` with ${others} beside ${X.said}` : ''}; the intervals hold where the spread is uneven (HC3).`],
        tell(f) {
            const d = decimals((ends[1] - ends[0]) / 2), up = b > 0, by = withUnit(num(step, Math.max(0, -Math.floor(Math.log10(step) + 1e-9))), X.unit), more = X.unit ? `each further ${by} of ${X.said}` : `each step of ${by} in ${X.said}`, lead = G.length ? `Among rows alike in ${others}, ` : '';
            w.keep(n); w.keep(step);
            const share = r.r * r.r, before = G.length ? ` Without ${others} taken into account it would be ${w.diff(plain.estimate * step, d)}.` : '';
            if (moved) cautions2(f, `Taking ${others} into account changes the answer much; what was not measured could change it again.`);
            if (f.clear) {
                const size = w.diff(Math.abs(b), d), [lo, hi] = up ? ends : [-ends[1], -ends[0]];
                return { headline: `${Y.label} ${was(Y.label)} ${size} ${up ? 'higher' : 'lower'} with ${more}`, sentence: `${lead}${lead ? 'the' : 'The'} line through ${ctx.count(n, w)} goes ${up ? 'up' : 'down'} by ${size} of ${Y.said} with ${more} (95% interval ${w.rangeDiff(lo, hi, d)}).${before || ` ${X.label} accounts for ${w.share(share, share < 0.1 ? 1 : 0)} of the spread in ${Y.said}.`}` };
            }
            return { headline: `No clear relation between ${Y.said} and ${X.said}`, sentence: `${lead}${lead ? 'the' : 'The'} line through ${ctx.count(n, w)} changes by ${w.diff(b, d)} of ${Y.said} with ${more}, and anything from ${w.rangeDiff(ends[0], ends[1], d)} fits the data (95% interval).${before}` };
        },
        lay: (w) => {
            const d = decimals((ends[1] - ends[0]) / 2), rows = [[`${Y.label}, for ${withUnit(num(step, Math.max(0, -Math.floor(Math.log10(step) + 1e-9))), X.unit)} more ${X.unit ? 'of' : 'in'} ${X.said}`, w.diff(b, d), w.rangeDiff(ends[0], ends[1], d)]];
            if (G.length) rows.push([`The same, ${others} not taken into account`, w.diff(plain.estimate * step, d), w.rangeDiff(Math.min(plain.low, plain.high) * step, Math.max(plain.low, plain.high) * step, d)]);
            w.keep(r.r); w.keep(r.low); w.keep(r.high);
            rows.push(['Correlation (r)', num(r.r, 2), `${num(r.low, 2)} to ${num(r.high, 2)}`]);
            return { columns: ['', 'Value', '95% interval'], rows };
        },
        caption: `${Y.label} against ${X.said}${G.length ? `, each value moved by what ${others} would account for` : ''}. Orange: the line and its 95% interval.`,
        draw(options) {
            // What the line and the other columns leave over, laid on the line: the picture then shows the slope that is told.
            const lo = Math.min(...x), hi = Math.max(...x), on = (v) => my + slope.estimate * (v - mx), shown = G.length ? x.map((v, i) => on(v) + m.residuals[i]) : y;
            const rows = Array.from({ length: 41 }, (_, i) => { const v = lo + ((hi - lo) * i) / 40, h = t * Math.hypot(m.sigma / Math.sqrt(n), slope.se * (v - mx)); return { x: v, fit: on(v), low: on(v) - h, high: on(v) + h }; });
            return figure({ x, y: shown }, {
                x: { value: 'x', label: X.axis }, y: { value: 'y', label: G.length ? `${Y.axis}, ${others} evened out` : Y.axis },
                marks: [n > 2500 ? hexbin() : dot({ opacity: n > 300 ? 0.45 : 0.7, r: n > 800 ? 1.6 : undefined }), ribbon(rows, { x: 'x', y1: 'low', y2: 'high', color: FIT, opacity: 0.25, quiet: true }), line(rows, { x: 'x', y: 'fit', color: FIT, quiet: true })], alt: this.sentence, ...options,
            });
        },
    });
}
const cautions2 = (f, text) => { if (!f.cautions.some((c) => c.fault === 'confounded')) f.cautions.push(caution('confounded', 'warning', text)); };
