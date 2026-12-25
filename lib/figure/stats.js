// lib/figure/stats.js — marks that sum rows up before they are drawn:
// histogram, density, box, violin, ridgeline, regression, ecdf, qq, heatmap,
// hexbin, contour. Densities and hexagons of very many rows are counted on the
// GPU (gpu.js); histograms and heatmaps never are, as a value on a bin's edge
// has to go to the right side of it.

import { band, extent, groupBy, kde, like, loess, normalQuantile, number, pick, polyfit, quantile, reducer, sorted, spreadsOut } from "./data.js";
import { hexes, large, splat2, unit } from "./gpu.js";
import { def } from "./marks.js";
import { binOf, edges, stackValues } from "./transforms.js";
import { say, tickStep } from "./scales.js";

/** One group for each distinct value of the colour (when it is of categories), as [value, places]. */
const series = (env) => [...groupBy(env.t.n, env.ordinal ? env.color.values : null)];
const colorAs = (env, values) => (env.ordinal ? like(env.color, values) : null);

/**
 * histogram({ x, bins, width, color, value: 'count' | 'share' | 'density', layout, cumulative })
 * With `y` in place of `x` its bars lie flat. A colour's bars are overlaid
 * for up to three groups and stacked for more, unless `layout` says.
 */
export const histogram = def('histogram', (env) => {
    const { o, t } = env, side = o.x == null, [A, V] = side ? ['y', 'x'] : ['x', 'y'], ch = env.need(A);
    if (ch.kind === 'band') throw new Error(`figure: histogram() needs numbers or times, and "${ch.label || A}" has text; bar() counts categories`);
    const ax = env.axis(A), e = edges(env.whole(A), { bins: o.bins, width: o.width, zone: ax.zone, scale: ax.type === 'time' ? null : ax.type, constant: ax.constant, exponent: ax.exponent });
    const k = binOf(ch.values, e), nb = e.length - 1, value = o.value || 'count', groups = series(env);
    const a = [], b = [], v = [], c = [], kinds = env.ordinal ? env.names().length : 1;
    for (const [key, idx] of groups) {
        const count = new Float64Array(nb);
        let all = 0;
        for (let i = 0; i < idx.length; i++) if (k[idx[i]] >= 0) { count[k[idx[i]]]++; all++; }
        if (o.cumulative) for (let i = 1; i < nb; i++) count[i] += count[i - 1];
        for (let i = 0; i < nb; i++) { a.push(e[i]); b.push(e[i + 1]); c.push(key); v.push(value === 'count' ? count[i] : value === 'share' ? count[i] / (all || 1) : count[i] / (all || 1) / (e[i + 1] - e[i])); }
    }
    const n = v.length, layout = o.layout || (kinds > 3 ? 'stack' : 'overlay');
    let y1 = new Float64Array(n), y2 = Float64Array.from(v);
    if (layout === 'stack') [y1, y2] = stackValues(a, c, v, { names: env.ordinal ? env.names() : [] });
    if (value === 'share') env.fig.suggest(V, { format: '%' });
    const l = { color: colorAs(env, c), bar: V, layout, bins: true, values: y2 };
    l[A + '1'] = like(ch, Float64Array.from(a)); l[A + '2'] = like(ch, Float64Array.from(b));
    l[V + '1'] = number(y1, value); l[V + '2'] = number(y2, value);
    const tip = [{ label: ch.label || A, values: a, axis: A }, { label: 'to', values: b, axis: A }, { label: value, values: v, axis: V }];
    if (l.color) tip.push({ label: env.color.label, values: c, axis: 'color' });
    const many = layout === 'overlay' && kinds > 1, members = env.behindEach(n, (put) => groups.forEach(([, idx], j) => { for (const i of idx) if (k[i] >= 0) put(j * nb + k[i], i); }));
    return [env.layer('rect', n, { ...l, tip, members, style: { inset: 0.5, radius: 0, opacity: o.opacity ?? (many ? 0.5 : 1) }, hints: { [A]: { tight: true } }, note: [`${nb} bins.`] })];
});

/** density({ x, color, bandwidth, fill }): a smooth curve in place of a histogram, each group's area 1. */
export const density = def('density', (env) => {
    const { o } = env, side = o.x == null, A = side ? 'y' : 'x', V = side ? 'x' : 'y', ch = env.need(A);
    const xs = [], ys = [], cs = [], z = new Map(), f = env.transform(A), bw = [], groups = series(env);
    for (const [key, idx] of groups) {
        const d = kde(Float64Array.from(idx, (i) => f.fwd(ch.values[i])), { bandwidth: o.bandwidth }), places = [];
        for (let i = 0; i < d.x.length; i++) { places.push(xs.length); xs.push(f.inv(d.x[i])); ys.push(d.y[i]); cs.push(key); }
        z.set(key, Int32Array.from(places)); bw.push(d.bandwidth);
    }
    const n = xs.length, color = colorAs(env, cs), cx = like(ch, Float64Array.from(xs));
    const tip = [{ label: ch.label || A, values: xs, axis: A }, { label: 'density', values: ys, axis: V }, ...(color ? [{ label: color.label, values: cs, axis: 'color' }] : [])];
    const hints = { [A]: { tight: true } }, note = [`Smoothed with a bandwidth of ${say(bw[0])}.`], members = alongCurve(env, n, groups, ch.values, xs, z);
    if (side) return [env.layer('line', n, { x: number(ys, 'density'), y: cx, color, z, tip, hints, note, members })];
    return [env.layer('area', n, { x: cx, members, y1: number(new Float64Array(n)), y2: number(ys, 'density'), color, z, tip, hints, note, layout: 'overlay', style: { opacity: o.fill === false ? 0 : o.opacity ?? 0.25, top: true, dash: null } })];
});

/** A curve's rows: each is at the first point of its group's curve that is not below its value. */
const alongCurve = (env, n, groups, values, xs, z) => env.behindEach(n, (put) => {
    for (const [key, idx] of groups) {
        const p = z.get(key);
        if (!p || !p.length) continue;
        for (const i of idx) {
            if (!(values[i] > -Infinity && values[i] < Infinity)) continue;
            let a = 0, b = p.length - 1;
            while (a < b) { const m = (a + b) >> 1; if (xs[p[m]] >= values[i]) b = m; else a = m + 1; }
            put(p[a], i);
        }
    }
});

/** ecdf({ x, color }): the share of the rows at or below each value. */
export const ecdf = def('ecdf', (env) => {
    const ch = env.need('x'), xs = [], ys = [], cs = [], z = new Map(), groups = series(env);
    for (const [key, idx] of groups) {
        const s = sorted(pick(ch.values, idx)), step = Math.max(1, Math.floor(s.length / 2000)), places = [];
        for (let i = 0; i < s.length; i += step) { places.push(xs.length); xs.push(s[i]); ys.push((i + 1) / s.length); cs.push(key); }
        if (s.length) { places.push(xs.length); xs.push(s[s.length - 1]); ys.push(1); cs.push(key); }
        z.set(key, Int32Array.from(places));
    }
    env.fig.suggest('y', { format: '%', domain: [0, 1] });
    const color = colorAs(env, cs);
    return [env.layer('line', xs.length, { x: like(ch, Float64Array.from(xs)), y: number(ys, 'share at or below'), color, z, members: alongCurve(env, xs.length, groups, ch.values, xs, z), style: { curve: 'step-after' }, tip: [{ label: ch.label || 'x', values: xs, axis: 'x' }, { label: 'at or below', values: ys, axis: 'y' }], hints: { x: { tight: true }, y: { tight: true } } })];
});

/**
 * qq({ y, color, band }): the values of `y` against where a normal distribution
 * has them. Points on the line, which goes through the quartiles, are as a
 * normal distribution's; the band holds 95% of them where only chance differs.
 */
export const qq = def('qq', (env) => {
    const { o } = env, v = env.ch('y') || env.need('x'), xs = [], ys = [], cs = [], at = [], lx = [], ly = [], lo = [], hi = [], lc = [], z = new Map(), V = v.values;
    if (v.kind === 'band') throw new Error(`figure: qq() needs numbers, and "${v.label || 'y'}" has text`);
    for (const [key, idx] of series(env)) {
        const rank = Array.from(idx).filter((i) => Number.isFinite(V[i])).sort((a, b) => V[a] - V[b]), n = rank.length, s = pick(V, rank), places = [];
        if (!n) continue;
        rank.forEach((i, k) => { xs.push(normalQuantile((k + 0.5) / n)); ys.push(s[k]); cs.push(key); at.push(i); });
        const q1 = quantile(s, 0.25), q3 = quantile(s, 0.75), slope = (q3 - q1) / 1.3489795, mid = (q1 + q3) / 2, end = 0.5 / n;
        for (let j = 0; j <= 60; j++) {
            const p = end + ((1 - 2 * end) * (1 - Math.cos((Math.PI * j) / 60))) / 2, u = normalQuantile(p), m = mid + slope * u, e = (1.959964 * slope * Math.sqrt((p * (1 - p)) / n)) / (Math.exp(-0.5 * u * u) / Math.sqrt(2 * Math.PI));
            places.push(lx.length); lx.push(u); ly.push(m); lo.push(m - e); hi.push(m + e); lc.push(key);
        }
        z.set(key, Int32Array.from(places));
    }
    const X = 'normal quantile', color = colorAs(env, cs), curve = { x: number(lx, X), color: colorAs(env, lc), z, quiet: true, hints: {} }, hints = { x: { pad: 0.03 }, y: { pad: 0.03 } }, out = [];
    if (o.band !== false) out.push(env.layer('area', lx.length, { ...curve, y1: number(lo, v.label), y2: number(hi, v.label), style: { opacity: 0.14, dash: null }, note: ['The band holds 95% of the points of a normal distribution.'] }));
    out.push(env.layer('line', lx.length, { ...curve, y: number(ly, v.label), style: { width: env.theme.line * 0.7 } }));
    // Its dots stand in a row, each after the one below it: that they touch hides nothing (check.js).
    out.push(env.layer('dot', xs.length, { ordered: true, x: number(xs, X), y: { ...like(v, Float64Array.from(ys)) }, color, rows: env.linked ? Int32Array.from(at, (i) => env.t.at(i)) : null, hints, style: { raster: o.raster ?? 20000, r: typeof o.r === 'number' ? o.r : null },
        tip: [{ label: v.label || 'y', values: ys, axis: 'y' }, { label: X, values: xs, axis: 'x' }, ...colorTip(color)] }));
    return out;
});

// --- distributions side by side ----------------------------------------------------------------

/** Which axis has the categories: [A, V, the category channel, the value channel, groups]. */
function sideBySide(env) {
    const cx = env.ch('x'), cy = env.ch('y');
    const side = env.o.horizontal ?? (cx && cy ? cx.kind === 'number' && cy.kind === 'band' : !!cx && !cy);
    const [A, V] = side ? ['y', 'x'] : ['x', 'y'], val = side ? cx : cy, cat = (side ? cy : cx) || band(new Array(env.t.n).fill(''));
    if (!val || val.kind === 'band') throw new Error(`figure: ${env.type}() needs numbers on one axis`);
    const groups = [...groupBy(env.t.n, cat.values, env.ordinal ? env.color.values : null).values()], first = groups.map((g) => g[0]);
    const cats = like(cat, pick(cat.values, first)), color = env.color && like(env.color, pick(env.color.values, first));
    const dodge = env.parted(A, cats.values, groups.length) ? env.dodge(color.values) : null;
    return { A, V, cat, val, groups, cats, color, dodge, hints: { [A]: { band: true }, [V]: { pad: 0.03 } } };
}

const colorTip = (color) => (color ? [{ label: color.label, values: color.values, axis: 'color' }] : []);

/**
 * box({ x, y, color, points }): the median, the middle half, whiskers to the
 * furthest row within 1.5 of its length, and what lies beyond as dots.
 * `points: true` lays every row over it.
 */
export const box = def('box', (env) => {
    const { A, V, val, groups, cats, color, dodge, hints } = sideBySide(env), { o } = env, n = groups.length;
    const q = { lo: [], q1: [], med: [], q3: [], hi: [], n: [] }, far = [];
    groups.forEach((g, j) => {
        const s = sorted(pick(val.values, g)), q1 = quantile(s, 0.25), q3 = quantile(s, 0.75), reach = 1.5 * (q3 - q1);
        let lo = q1, hi = q3;
        for (const v of s) { if (v >= q1 - reach) { lo = Math.min(v, q1); break; } }
        for (let i = s.length - 1; i >= 0; i--) if (s[i] <= q3 + reach) { hi = Math.max(s[i], q3); break; }
        for (const i of g) if (val.values[i] < lo || val.values[i] > hi) far.push([i, j]);
        q.lo.push(lo); q.q1.push(q1); q.med.push(quantile(s, 0.5)); q.q3.push(q3); q.hi.push(hi); q.n.push(s.length);
    });
    const tip = [{ label: cats.label || A, values: cats.values, axis: A }, ...colorTip(dodge && color), { label: 'median', values: q.med, axis: V }, { label: 'middle half', values: q.q1, axis: V }, { label: 'to', values: q.q3, axis: V }, { label: 'rows', values: q.n }];
    const out = [env.layer('box', n, { [A]: cats, [V + '1']: number(q.lo, val.label), [V + '2']: number(q.hi, val.label), q, V, color, dodge, members: env.behind(groups), tip, hints, note: ['Boxes hold the middle half of the rows, whiskers what lies within 1.5 box lengths.'] })];
    const pts = o.points ? groups.flatMap((g, j) => Array.from(g, (i) => [i, j])) : o.outliers === false ? [] : far;
    if (pts.length) out.push(dotsOver(env, pts, { A, V, val, cats, color, dodge, hints }, o.points ? 0.5 : 0));
    return out;
});

function dotsOver(env, pts, { A, V, val, cats, color, dodge, hints }, jitter) {
    return env.layer('dot', pts.length, {
        [A]: like(cats, pts.map((p) => cats.values[p[1]])), [V]: number(pts.map((p) => val.values[p[0]]), val.label), color: color && like(color, pts.map((p) => color.values[p[1]])),
        dodge: dodge && { n: dodge.n, i: Int32Array.from(pts, (p) => dodge.i[p[1]]) }, rows: env.linked ? Int32Array.from(pts, (p) => env.t.at(p[0])) : null, quiet: true, hints,
        style: { r: env.theme.size * 0.6, jitter, opacity: 0.6 }, tip: [{ label: val.label || V, values: pts.map((p) => val.values[p[0]]), axis: V }],
    });
}

/** Densities of groups on one scale: each `{ v, w }`, w from 0 to 1 (1 the tallest of all, or of its own with `scale: 'width'`). */
function profiles(env, val, groups, cut) {
    const all = groups.map((g) => { const s = pick(val.values, g), e = extent(s) || [0, 1]; return kde(s, { steps: 120, bandwidth: env.o.bandwidth, cut, ...(cut === 0 ? { domain: e[0] === e[1] ? [e[0] - 0.5, e[1] + 0.5] : e } : {}) }); });
    const top = Math.max(...all.map((d) => (extent(d.y) || [0, 1])[1]));
    return all.map((d) => { const m = env.o.scale === 'width' ? (extent(d.y) || [0, 1])[1] : top; return { v: d.x, w: d.y.map((y) => y / (m || 1)) }; });
}

/** violin({ x, y, color, bandwidth, inner }): each group's density, mirrored, over its box (`inner: 'box'`, 'points' or null). */
export const violin = def('violin', (env) => {
    const s = sideBySide(env), { A, V, val, groups, cats, color, dodge, hints } = s, inner = env.o.inner === undefined ? 'box' : env.o.inner;
    const p = profiles(env, val, groups, 0), sums = groups.map((g) => sorted(pick(val.values, g)));
    const q = { med: sums.map((v) => quantile(v, 0.5)), q1: sums.map((v) => quantile(v, 0.25)), q3: sums.map((v) => quantile(v, 0.75)), n: sums.map((v) => v.length) };
    const tip = [{ label: cats.label || A, values: cats.values, axis: A }, ...colorTip(dodge && color), { label: 'median', values: q.med, axis: V }, { label: 'middle half', values: q.q1, axis: V }, { label: 'to', values: q.q3, axis: V }, { label: 'rows', values: q.n }];
    const ends = (k) => number(p.map((d) => d.v[k ? d.v.length - 1 : 0]), val.label);
    const out = [env.layer('profile', groups.length, { [A]: cats, [V + '1']: ends(0), [V + '2']: ends(1), profiles: p, V, mode: 'both', q: inner === 'box' ? q : null, color, dodge, members: env.behind(groups), tip, hints, note: ['Each shape is as wide as its rows are dense there.'] })];
    if (inner === 'points') out.push(dotsOver(env, groups.flatMap((g, j) => Array.from(g, (i) => [i, j])), s, 0.25));
    return out;
});

/** ridgeline({ x, y, color, overlap: 1.6 }): a density of `x` for each category of `y`, one behind the other. */
export const ridgeline = def('ridgeline', (env) => {
    const val = env.need('x'), cat = env.need('y'), m = [...groupBy(env.t.n, cat.values)], groups = m.map((g) => g[1]), cats = like(cat, m.map((g) => g[0]));
    const p = profiles(env, val, groups, 3), med = groups.map((g) => quantile(sorted(pick(val.values, g)), 0.5));
    const color = env.color && (env.ordinal ? like(env.color, groups.map((g) => env.color.values[g[0]])) : number(groups.map((g) => reducer('mean')(pick(env.color.values, g))), env.color.label));
    env.fig.suggest('y', { padding: 0 });
    return [env.layer('profile', groups.length, { y: cats, x1: number(p.map((d) => d.v[0]), val.label), x2: number(p.map((d) => d.v[d.v.length - 1]), val.label), profiles: p, V: 'x', mode: 'up', overlap: env.o.overlap ?? 1.6, color, members: env.behind(groups), style: { opacity: env.o.opacity ?? 0.85 },
        tip: [{ label: cat.label || 'y', values: cats.values, axis: 'y' }, { label: `median ${val.label || 'x'}`, values: med, axis: 'x' }, { label: 'rows', values: groups.map((g) => g.length) }], hints: { y: { band: true }, x: { tight: true } } })];
});

// --- fits ------------------------------------------------------------------------------------------

/**
 * regression({ x, y, color, method: 'linear' | 'quadratic' | 'cubic' | 'loess', span, band, label })
 * A fit for each category of the colour, with the 95% band of its mean, made
 * on the axes as drawn: a power law is straight on log axes.
 */
export const regression = def('regression', (env) => {
    const { o } = env, x = env.need('x'), y = env.need('y'), fx = env.transform('x'), fy = env.transform('y'), method = o.method || 'linear';
    const degree = { linear: 1, quadratic: 2, cubic: 3 }[method];
    if (!degree && method !== 'loess') throw new Error(`figure: no method "${method}"; there are linear, quadratic, cubic, loess`);
    const xs = [], ys = [], lo = [], hi = [], cs = [], z = new Map(), note = [], labels = [], steps = 80;
    for (const [key, idx] of series(env)) {
        const u = Float64Array.from(idx, (i) => fx.fwd(x.values[i])), v = Float64Array.from(idx, (i) => fy.fwd(y.values[i])), e = extent(u.filter((_, i) => Number.isFinite(v[i])));
        if (!e || e[0] === e[1]) continue;
        const at = Float64Array.from({ length: steps }, (_, i) => e[0] + ((e[1] - e[0]) * i) / (steps - 1));
        const fit = degree ? polyfit(u, v, degree) : null, smooth = degree ? null : loess(u, v, at, o.span || 0.5), places = [];
        if (degree && !fit) continue;
        for (let i = 0; i < steps; i++) {
            const m = fit ? fit.at(at[i]) : smooth[i], b = fit ? fit.band(at[i]) : 0;
            places.push(xs.length); xs.push(fx.inv(at[i])); ys.push(fy.inv(m)); lo.push(fy.inv(m - b)); hi.push(fy.inv(m + b)); cs.push(key);
        }
        z.set(key, Int32Array.from(places));
        const name = key == null ? '' : `${key}: `;
        if (fit) {
            const flat = !env.axis('x').type && !env.axis('y').type && x.kind === 'number';
            note.push(name + (degree === 1 && flat ? `${y.label || 'y'} = ${say(fit.slope)} \u00d7 ${x.label || 'x'} ${fit.intercept < 0 ? '\u2212' : '+'} ${say(Math.abs(fit.intercept))}, ` : `${method} fit, `) + `R\u00b2 = ${say(fit.r2, 2)}, n = ${say(fit.n)}.`);
            labels.push(`${name}R\u00b2 = ${say(fit.r2, 2)}`);
        } else note.push(name + `loess over ${say((o.span || 0.5) * 100)}% of the rows.`);
    }
    const n = xs.length, cx = like(x, Float64Array.from(xs)), color = colorAs(env, cs), hints = { x: { tight: true } }, out = [];
    if (o.band !== false && degree) out.push(env.layer('area', n, { x: cx, y1: number(lo), y2: number(hi), color, z, quiet: true, style: { opacity: 0.18, dash: null }, hints: {} }));
    out.push(env.layer('line', n, { x: cx, y: number(ys, y.label), color, z, note, fit: true, quiet: true, hints: {}, style: { width: o.width ?? env.theme.line * 1.1 } }));
    if (o.label && n) out.push(env.layer('text', labels.length, { x: like(x, Float64Array.from([...z.values()], (p) => xs[p[p.length - 1]])), y: number([...z.values()].map((p) => ys[p[p.length - 1]])), text: { values: labels }, color: color && like(color, [...z.keys()]), quiet: true, style: { halo: true }, hints }));
    return out;
});

// --- two dimensions ----------------------------------------------------------------------------------

/**
 * heatmap({ x, y, color, reduce, bins }): rows counted (or `color` reduced) in
 * a grid of cells; or a grid as given: { values, width, height, x: [x0, x1],
 * y: [y0, y1] }, its first row at the top.
 */
export const heatmap = def('heatmap', (env) => {
    const { o, t } = env;
    if (o.values) return [grid(env, o)];
    const x = env.need('x'), y = env.need('y');
    if (x.kind === 'band' || y.kind === 'band') throw new Error('figure: heatmap() needs numbers or times on both axes; cell() is for categories');
    const nb = Array.isArray(o.bins) ? o.bins : [o.bins || 40, o.bins || Math.round((40 * env.dims.h) / env.dims.w)];
    const ex = edgesOn(env, env.whole('x'), 'x', nb[0]), ey = edgesOn(env, env.whole('y'), 'y', nb[1]), kx = binOf(x.values, ex), ky = binOf(y.values, ey), w = ex.length - 1, h = ey.length - 1;
    const where = (i) => (kx[i] < 0 || ky[i] < 0 ? -1 : ky[i] * w + kx[i]), v = tallied(env, w * h, where), keep = [];
    for (let i = 0; i < w * h; i++) if (v.n[i]) keep.push(i);
    const get = (e, f) => Float64Array.from(keep, (i) => e[f(i)]), c = number(pick(v.v, keep), v.label);
    const l = { x1: like(x, get(ex, (i) => i % w)), x2: like(x, get(ex, (i) => (i % w) + 1)), y1: like(y, get(ey, (i) => Math.floor(i / w))), y2: like(y, get(ey, (i) => Math.floor(i / w) + 1)), color: c };
    return [env.layer('rect', keep.length, { ...l, cell: true, members: inKept(env, w * h, keep, where), style: { inset: 0, radius: 0, opacity: 1 }, hints: { x: { tight: true }, y: { tight: true } }, note: [`${t.n} rows in ${w} by ${h} cells.`],
        tip: [{ label: x.label || 'x', values: l.x1.values, axis: 'x' }, { label: 'to', values: l.x2.values, axis: 'x' }, { label: y.label || 'y', values: l.y1.values, axis: 'y' }, { label: 'to', values: l.y2.values, axis: 'y' }, { label: v.label, values: c.values, axis: 'color' }] })];
});

const edgesOn = (env, ch, a, bins) => { const ax = env.axis(a); return edges(ch, { bins, zone: ax.zone, scale: ax.type === 'time' ? null : ax.type, constant: ax.constant, exponent: ax.exponent }); };

// The rows behind the bins that are drawn, `keep` of `size`.
const inKept = (env, size, keep, where) => env.behindEach(keep.length, (put) => {
    const at = new Int32Array(size).fill(-1);
    keep.forEach((k, i) => { at[k] = i; });
    for (let i = 0; i < env.t.n; i++) { const k = where(i); if (k >= 0 && at[k] >= 0) put(at[k], i); }
});

// Rows counted, or the colour's values reduced, in bins told by `where(i)`.
function tallied(env, size, where) {
    const { o, t, color } = env, n = new Float64Array(size), r = o.reduce || (color ? 'mean' : 'count'), v = new Float64Array(size);
    if (!color || r === 'count') { for (let i = 0; i < t.n; i++) { const k = where(i); if (k >= 0) n[k]++; } return { n, v: n, label: 'count' }; }
    const c = color.values, label = `${color.label || 'value'} (${r})`;
    if (r === 'mean' || r === 'sum') {
        for (let i = 0; i < t.n; i++) { const k = where(i); if (k >= 0 && c[i] === c[i]) { n[k]++; v[k] += c[i]; } }
        if (r === 'mean') for (let k = 0; k < size; k++) if (n[k]) v[k] /= n[k];
        return { n, v, label };
    }
    const lists = new Map(), f = reducer(r);
    for (let i = 0; i < t.n; i++) { const k = where(i); if (k >= 0) { if (!lists.has(k)) lists.set(k, []); lists.get(k).push(c[i]); } }
    for (const [k, l] of lists) { n[k] = l.length; v[k] = f(l); }
    return { n, v, label };
}

function grid(env, o) {
    const { values, width, height } = o, [x0, x1] = o.x || [0, width], [y0, y1] = o.y || [0, height];
    if (values.length !== width * height) throw new Error(`figure: a grid of ${width} by ${height} needs ${width * height} values, not ${values.length}`);
    return env.layer('raster', 4, { x: number([x0, x1, x1, x0], o.xLabel || null), y: number([y0, y0, y1, y1], o.yLabel || null), color: number(values, o.label || 'value'), grid: { values, width, height, x: [x0, x1], y: [y0, y1] }, style: { smooth: o.smooth }, hints: { x: { tight: true }, y: { tight: true } } });
}

/** hexbin({ x, y, color, reduce, bins: 30, size: true }): rows counted in hexagons, `bins` across; `size` scales each by its count. */
export const hexbin = def('hexbin', (env) => {
    const { o, t } = env, x = env.need('x'), y = env.need('y'), fx = env.transform('x'), fy = env.transform('y');
    // Every panel, and the rows chosen of it, has the same hexagons.
    const reach = (name, f) => (env.entire ? null : extent(Float64Array.from(env.whole(name).values, f.fwd))), au = reach('x', fx), av = reach('y', fy), big = large(t.n);
    const u = big ? unit(x.values, fx.fwd, au) : Float64Array.from(x.values, fx.fwd), v = big ? unit(y.values, fy.fwd, av) : Float64Array.from(y.values, fy.fwd), eu = big ? [u.lo, u.hi] : au || extent(u) || [0, 1], ev = big ? [v.lo, v.hi] : av || extent(v) || [0, 1];
    // Binned on the frame as it will be, near enough, so the hexagons are regular.
    const bins = o.bins || 30, W = env.dims.w, H = env.dims.h, dx = W / bins, r = dx / Math.sqrt(3), dy = 1.5 * r;
    const kx = W / (eu[1] - eu[0] || 1), ky = H / (ev[1] - ev[0] || 1), cols = bins + 2, rows = Math.ceil(H / dy) + 2;
    const hex = (i) => {
        const px = (u[i] - eu[0]) * kx, py = (v[i] - ev[0]) * ky;
        if (px !== px || py !== py) return -1;
        let j = Math.round(py / dy), c = Math.round(px / dx - (j & 1) / 2);
        const ex = px - (c + (j & 1) / 2) * dx, ey = py - j * dy;
        if (Math.abs(ey) * 3 > dy) {
            const j2 = j + (ey < 0 ? -1 : 1), c2 = Math.round(px / dx - (j2 & 1) / 2), fx2 = px - (c2 + (j2 & 1) / 2) * dx, fy2 = py - j2 * dy;
            if (fx2 * fx2 + fy2 * fy2 < ex * ex + ey * ey) { j = j2; c = c2; }
        }
        return (j + 1) * (cols + 1) + c + 1;
    };
    const size = (rows + 2) * (cols + 1), got = big ? hexes(u, v, { wide: W, high: H, dx, dy, cols, size }) : null, where = got ? (i) => got.codes[i] : hex;
    const tally = got && (!env.color || o.reduce === 'count') ? { n: got.count, v: got.count, label: 'count' } : tallied(env, size, where), keep = [];
    for (let k = 0; k < tally.n.length; k++) if (tally.n[k]) keep.push(k);
    const at = (k) => { const j = Math.floor(k / (cols + 1)) - 1, c = (k % (cols + 1)) - 1; return [(c + (j & 1) / 2) * dx, j * dy]; };
    const cx = Float64Array.from(keep, (k) => fx.inv(eu[0] + at(k)[0] / kx)), cy = Float64Array.from(keep, (k) => fy.inv(ev[0] + at(k)[1] / ky)), c = number(pick(tally.v, keep), tally.label), ns = pick(tally.n, keep);
    return [env.layer('hex', keep.length, { x: like(x, cx), y: like(y, cy), color: c, members: inKept(env, size, keep, where), hex: { du: dx / kx, dv: r / ky, share: o.size ? Float64Array.from(ns, (n) => Math.sqrt(n / Math.max(...ns))) : null }, hints: { x: { pad: 0.02 }, y: { pad: 0.02 } }, note: [`${say(t.n)} rows in ${keep.length} hexagons.`],
        tip: [{ label: x.label || 'x', values: cx, axis: 'x' }, { label: y.label || 'y', values: cy, axis: 'y' }, { label: tally.label, values: c.values, axis: 'color' }] })];
});

/**
 * contour({ x, y, levels, fill }): lines (or, with `fill`, bands) of equal
 * density of the rows; or of a grid ({ values, width, height, x, y }), or of a
 * function ({ f: (x, y) => z, x: [x0, x1], y: [y0, y1] }).
 */
export const contour = def('contour', (env) => {
    const { o } = env;
    let g, label = o.label || 'value', x = null, y = null;
    if (o.f) {
        const w = o.steps || 160, h = Math.round((w * env.dims.h) / env.dims.w), values = new Float64Array(w * h), [x0, x1] = o.x, [y0, y1] = o.y;
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) values[j * w + i] = o.f(x0 + ((x1 - x0) * i) / (w - 1), y1 - ((y1 - y0) * j) / (h - 1));
        g = { values, width: w, height: h, bounds: [x0, y0, x1, y1] };
    } else if (o.values) {
        const [x0, x1] = o.x || [0, o.width], [y0, y1] = o.y || [0, o.height];
        g = { values: o.values, width: o.width, height: o.height, bounds: [x0, y0, x1, y1] };
    } else { x = env.need('x'); y = env.need('y'); g = density2d(x.values, y.values, env.dims, o.bandwidth); label = 'density'; }
    // Bands lie between levels, so filled ones start below the least and end above the greatest; a density's ground stays bare.
    let levels = o.levels || 8;
    if (!Array.isArray(levels)) {
        const [lo, hi] = extent(g.values) || [0, 1], step = hi > lo ? tickStep(lo, hi, levels) : 1, k0 = Math.floor(lo / step + 1e-9), k1 = Math.ceil(hi / step - 1e-9);
        levels = Array.from({ length: k1 - k0 + 1 }, (_, i) => Number(((k0 + i) * step).toPrecision(12))).filter((v) => (o.fill ? !(x && v <= 0) : v > lo && v < hi));
    }
    const made = bro.geo.contours(g, { levels, bands: !!o.fill, crs: 0 }), a = made.arrays(), n = made.length, polys = [];
    for (let f = 0; f < n; f++) {
        const rings = [];
        for (let p = a.features[f]; p < a.features[f + 1]; p++) rings.push({ pts: a.xy.subarray(a.parts[p] * 2, a.parts[p + 1] * 2), closed: a.kinds[p] >= 2 });
        polys.push(rings);
    }
    const v = Float64Array.from({ length: n }, (_, f) => made.get(f, o.fill ? 'from' : 'value')), [x0, y0, x1, y1] = g.bounds;
    return [env.layer('polys', n, {
        x: { ...number([x0, x1]), kind: x ? x.kind : 'number', label: x ? x.label : o.xLabel || null, dayOnly: x && x.dayOnly }, y: { ...number([y0, y1]), kind: y ? y.kind : 'number', label: y ? y.label : o.yLabel || null },
        polys, filled: !!o.fill, color: env.paint ? null : number(v, label), corners: true, style: { width: o.width ?? env.theme.line * 0.7, fill: typeof o.fill === 'string' ? o.fill : null },
        tip: [{ label: o.fill ? `${label}, from` : label, values: v, axis: 'color' }], hints: { x: { tight: true }, y: { tight: true } }, note: [`${n} levels of ${label}.`],
    })];
});

/** A smoothed density of points on a grid, as bro.geo.contours takes it. */
export function density2d(xs, ys, dims, bandwidth) {
    const w = 128, h = Math.max(16, Math.round((128 * dims.h) / dims.w)), n = xs.length, sx = spreadsOut(xs), sy = spreadsOut(ys), ex = sx.n ? [sx.lo, sx.hi] : [0, 1], ey = sy.n ? [sy.lo, sy.hi] : [0, 1];
    const bw = (s) => 1.06 * Math.min(s.sd, (s.q3 - s.q1) / 1.34 || Infinity) * Math.pow(s.n || 1, -1 / 6) || 1;
    const hx = bandwidth ? (Array.isArray(bandwidth) ? bandwidth[0] : bandwidth) : bw(sx), hy = bandwidth ? (Array.isArray(bandwidth) ? bandwidth[1] : bandwidth) : bw(sy);
    const x0 = ex[0] - 3 * hx, x1 = ex[1] + 3 * hx, y0 = ey[0] - 3 * hy, y1 = ey[1] + 3 * hy, dx = (x1 - x0) / (w - 1), dy = (y1 - y0) / (h - 1);
    let g = sx.unit ? splat2(sx.unit, sy.unit, w, h, x0, dx, y1, dy) : new Float64Array(w * h);
    if (!sx.unit) for (let i = 0; i < n; i++) {
        const u = (xs[i] - x0) / dx, v = (y1 - ys[i]) / dy, a = Math.floor(u), b = Math.floor(v), f = u - a, q = v - b;
        if (!(a >= 0 && b >= 0 && a < w - 1 && b < h - 1)) continue;
        const k = b * w + a;
        g[k] += (1 - f) * (1 - q); g[k + 1] += f * (1 - q); g[k + w] += (1 - f) * q; g[k + w + 1] += f * q;
    }
    g = blur(blur(g, w, h, hx / dx, 1, w), w, h, hy / dy, w, 1);
    for (let k = 0; k < g.length; k++) g[k] /= n * dx * dy;
    return { values: g, width: w, height: h, bounds: [x0, y0, x1, y1] };
}

function blur(g, w, h, sigma, step) {
    const reach = Math.max(1, Math.ceil(3.5 * sigma)), k = Float64Array.from({ length: reach + 1 }, (_, i) => Math.exp(-0.5 * (i / Math.max(sigma, 1e-6)) ** 2)), out = new Float64Array(g.length);
    let sum = k[0];
    for (let i = 1; i <= reach; i++) sum += 2 * k[i];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const at = step === 1 ? i : j, end = step === 1 ? w : h, p = j * w + i;
        let s = 0;
        for (let d = -reach; d <= reach; d++) if (at + d >= 0 && at + d < end) s += g[p + d * step] * k[Math.abs(d)];
        out[p] = s / sum;
    }
    return out;
}

/** strip({ x, y, color }): every row as a dot beside its category, scattered across it so that they part. */
export const strip = def('strip', (env) => {
    const { A, V, val, groups, cats, color, dodge, hints } = sideBySide(env), pts = groups.flatMap((g, j) => Array.from(g, (i) => [i, j]));
    const l = dotsOver(env, pts, { A, V, val, cats, color, dodge, hints }, 0.6);
    l.quiet = false; l.style.r = typeof env.o.r === 'number' ? env.o.r : env.theme.size * 0.8;
    l.tip.unshift({ label: cats.label || A, values: l[A].values, axis: A });
    return [l];
});
