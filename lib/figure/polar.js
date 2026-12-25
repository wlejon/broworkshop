// lib/figure/polar.js — other frames than x and y: radar, polar, ternary,
// parallel coordinates.

import { extent, groupBy } from "./data.js";
import { def } from "./marks.js";
import { Path } from "./list.js";
import { dotSize } from "./draw.js";
import { linearTicks, positionScale, say } from "./scales.js";
import { textWidth } from "./text.js";

const TAU = 2 * Math.PI;
const line = (p, pts, stroke, width, more) => p.add({ k: 'line', pts: Float64Array.from(pts), stroke, width, ...more }, 'grid');

/** A round frame: its middle, its radius with room for `names` round it. */
function dial(p, names, T) {
    const wide = Math.max(0, ...names.map((s) => textWidth(s, T))), r = Math.max(T * 2, Math.min(p.box.h / 2 - T * 1.7, p.box.w / 2 - wide - T));
    return { cx: p.box.x + p.box.w / 2, cy: p.box.y + p.box.h / 2, r };
}
function roundNames(p, d, names, angles, T) {
    names.forEach((s, i) => { const a = angles[i], x = Math.sin(a), y = -Math.cos(a); p.text(d.cx + (d.r + T * 0.6) * x, d.cy + (d.r + T * 0.75) * y, s, { role: 'axis', fill: p.theme.ink, anchor: Math.abs(x) < 0.2 ? 'middle' : x > 0 ? 'start' : 'end' }); });
}

/** radar({ axis, value, color, max }): each group's values on spokes from a common middle at zero. */
export const radar = def('radar', (env) => {
    const { o, t, theme: th } = env, axis = env.ch('axis', o.axis ?? o.x), v = env.ch('value', o.value ?? o.y);
    if (!axis || !v) throw new Error('figure: radar() needs "axis" and "value"');
    const names = [...new Set(axis.values)], groups = [...groupBy(t.n, env.color && env.color.values).values()], top = o.max || linearTop((extent(v.values) || [0, 1])[1]);
    if (names.length < 3) throw new Error('figure: radar() needs three axes or more');
    return [env.layer('own', t.n, { color: env.color, swatch: 'line', rows: env.source(), values: v.values, tip: [{ label: axis.label || 'axis', values: axis.values }, { label: v.label || 'value', values: v.values }, ...(env.color ? env.tips('color') : [])], draw(p, l) {
        const T = th.text, d = dial(p, names.map(String), T), at = (i, x) => { const a = (TAU * i) / names.length, q = d.r * Math.max(0, x / top); return [d.cx + q * Math.sin(a), d.cy - q * Math.cos(a)]; }, X = new Float64Array(t.n).fill(NaN), Y = X.slice(), ticks = linearTicks(0, top, 4).filter((x) => x > 0);
        for (const k of ticks) line(p, [...names.flatMap((_, i) => at(i, k)), ...at(0, k)], th.grid, th.line * 0.4);
        names.forEach((_, i) => line(p, [d.cx, d.cy, ...at(i, top)], th.grid, th.line * 0.4));
        for (const g of groups) {
            const pts = [], c = p.colorAt(l, g[0]);
            for (const i of g) { const k = names.indexOf(axis.values[i]); if (v.values[i] === v.values[i]) [X[i], Y[i]] = at(k, v.values[i]); }
            names.forEach((s) => { const i = g.find((j) => axis.values[j] === s); if (i !== undefined && X[i] === X[i]) pts.push(X[i], Y[i]); });
            if (pts.length < 4) continue;
            p.add({ k: 'path', d: new Path().poly(pts), fill: c, alpha: groups.length > 3 ? 0.06 : 0.14, layer: l });
            p.add({ k: 'path', d: new Path().poly(pts), stroke: c, width: th.line, layer: l });
        }
        const cols = p.colors(l);
        p.add({ k: 'dots', x: X, y: Y, r: th.size * 0.7, fill: cols, layer: l });
        p.targets.push({ k: 'points', layer: l, x: X, y: Y });
        roundNames(p, d, names.map(String), names.map((_, i) => (TAU * i) / names.length), T);
        ticks.forEach((k) => { const [x, y] = at(0, k); p.text(x + T * 0.3, y, say(k), { role: 'axis', size: T * 0.82, fill: th.muted, halo: th.bg }); });
    } })];
});
const linearTop = (v) => { const t = linearTicks(0, v || 1, 4), s = t[1] - t[0] || 1; return Math.ceil(v / s - 1e-9) * s || 1; };

/**
 * polar({ theta, r, color, mark: 'bar' | 'line' | 'dot', period }): values
 * round a dial from the top, clockwise. `theta` is a number out of `period`
 * (360) or a category; bars at one angle are stacked, areas true (`r` goes as
 * the square root) unless `area: false`.
 */
export const polar = def('polar', (env) => {
    const { o, t, theme: th } = env, th0 = env.ch('theta', o.theta ?? o.x), r = env.ch('r', o.r ?? o.y), kind = o.mark || (th0 && th0.kind === 'band' ? 'bar' : 'line');
    if (!th0) throw new Error('figure: polar() needs "theta"');
    const cats = th0.kind === 'band' ? [...new Set(th0.values)] : null, period = o.period || 360, places = cats || [...new Set(th0.values)].filter((x) => x === x).sort((a, b) => a - b), rv = r ? r.values : new Float64Array(t.n).fill(1);
    const angle = (x) => (cats ? (TAU * cats.indexOf(x)) / cats.length : (TAU * x) / period), wide = cats ? (TAU / cats.length) * 0.9 : Math.min(...places.map((x, i) => (i ? angle(x) - angle(places[i - 1]) : Infinity)), TAU / 4) * 0.9;
    const base = new Float64Array(t.n), sum = new Map(), series = env.color && env.ordinal ? env.color.values : null;
    let top = 0;
    if (kind === 'bar') {
        const rank = series ? [...new Set(series)] : null, idx = Array.from({ length: t.n }, (_, i) => i);
        if (rank) idx.sort((a, b) => rank.indexOf(series[a]) - rank.indexOf(series[b]) || a - b);
        for (const i of idx) { const k = th0.values[i], s = sum.get(k) || 0; base[i] = s; sum.set(k, s + (rv[i] || 0)); }
        for (const s of sum.values()) top = Math.max(top, s);
    } else top = (extent(rv) || [0, 1])[1];
    top = o.max || linearTop(top);
    const root = kind === 'bar' && o.area !== false;
    return [env.layer('own', t.n, { color: env.color, swatch: kind === 'bar' ? 'square' : kind, rows: env.source(), values: rv, note: root ? ['Areas, not lengths, go as the values.'] : [], tip: [{ label: th0.label || 'angle', values: th0.values }, { label: (r && r.label) || 'value', values: rv }, ...(env.color ? env.tips('color') : [])], draw(p, l) {
        const T = th.text, marks = cats ? cats.map(String) : o.names || linearTicks(0, period, 8).filter((x) => x < period).map((x) => say(x) + (period === 360 ? '\u00b0' : '')), angles = marks.map((_, i) => (TAU * i) / marks.length), d = dial(p, marks, T);
        const q = (x) => d.r * (root ? Math.sqrt(Math.max(0, x) / top) : Math.max(0, x) / top), at = (a, x) => [d.cx + q(x) * Math.sin(a), d.cy - q(x) * Math.cos(a)], ticks = linearTicks(0, top, 4).filter((x) => x > 0), X = new Float64Array(t.n), Y = new Float64Array(t.n);
        for (const k of ticks) p.add({ k: 'path', d: new Path().circle(d.cx, d.cy, q(k)), stroke: th.grid, width: th.line * 0.4 }, 'grid');
        for (const a of angles) line(p, [d.cx, d.cy, d.cx + d.r * Math.sin(a), d.cy - d.r * Math.cos(a)], th.grid, th.line * 0.4);
        if (kind === 'bar') {
            for (let i = 0; i < t.n; i++) { const a = angle(th0.values[i]); if (rv[i] > 0) p.shape(l, i, new Path().sector(d.cx, d.cy, q(base[i]), q(base[i] + rv[i]), a - wide / 2, a + wide / 2), { fill: p.colorAt(l, i), stroke: th.bg, width: th.line * 0.3 }, at(a, base[i] + rv[i] / 2)); }
        } else {
            for (let i = 0; i < t.n; i++) [X[i], Y[i]] = at(angle(th0.values[i]), rv[i]);
            if (kind === 'line') for (const g of groupBy(t.n, series).values()) {
                const idx = Array.from(g).sort((a, b) => (cats ? cats.indexOf(th0.values[a]) - cats.indexOf(th0.values[b]) : th0.values[a] - th0.values[b])), pts = idx.flatMap((i) => [X[i], Y[i]]);
                p.add({ k: 'path', d: new Path().poly(pts, o.close ?? true), stroke: p.colorAt(l, idx[0]), width: th.line, layer: l });
            } else p.add({ k: 'dots', x: X, y: Y, r: dotSize(th, t.n), fill: p.colors(l), alpha: 0.8, layer: l });
            p.targets.push({ k: 'points', layer: l, x: X, y: Y });
        }
        roundNames(p, d, marks, angles, T);
        ticks.forEach((k) => p.text(d.cx + q(k) * Math.sin(Math.PI / 8), d.cy - q(k) * Math.cos(Math.PI / 8), say(k), { role: 'axis', size: T * 0.82, fill: th.muted, halo: th.bg, anchor: 'middle' }));
    } })];
});

/** ternary({ a, b, c, color, r }): three parts of a whole, each largest at its own corner (a on top, b at the left, c at the right). */
export const ternary = def('ternary', (env) => {
    const { o, t, theme: th } = env, abc = ['a', 'b', 'c'].map((k) => env.need(k)), n = t.n, u = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    let bad = 0;
    for (let i = 0; i < n; i++) { const s = abc.reduce((q, c) => q + c.values[i], 0), ok = s > 0 && abc.every((c) => c.values[i] >= 0); if (!ok) bad++; abc.forEach((c, k) => { u[k][i] = ok ? c.values[i] / s : NaN; }); }
    const names = abc.map((c, k) => c.label || 'abc'[k]);
    return [env.layer('own', n, { color: env.color, swatch: 'dot', rows: env.source(), tip: [...names.map((s, k) => ({ label: s, values: Array.from(u[k], (v) => say(v * 100) + '%') })), ...(env.color ? env.tips('color') : [])], note: bad ? [`${bad} rows are not parts of a whole and are left out.`] : [], draw(p, l) {
        const T = th.text, side = Math.min(p.box.w - T * 6, ((p.box.h - T * 4) * 2) / Math.sqrt(3)), hh = (side * Math.sqrt(3)) / 2, x0 = p.box.x + (p.box.w - side) / 2, y0 = p.box.y + T * 1.7 + hh, at = (a, b, c) => [x0 + side * (c + a / 2), y0 - hh * a];
        for (let k = 1; k < 5; k++) {
            const s = k / 5, f = 1 - s, lab = { role: 'axis', size: T * 0.82, fill: th.muted }, pct = `${k * 20}%`;
            line(p, [...at(s, f, 0), ...at(s, 0, f)], th.grid, th.line * 0.4); line(p, [...at(f, s, 0), ...at(0, s, f)], th.grid, th.line * 0.4); line(p, [...at(f, 0, s), ...at(0, f, s)], th.grid, th.line * 0.4);
            const A = at(s, 0, f), B = at(f, s, 0), C = at(0, f, s);
            p.text(A[0] + T * 0.4, A[1], pct, lab); p.text(B[0] - T * 0.4, B[1], pct, { ...lab, anchor: 'end' }); p.text(C[0], C[1] + T * 0.8, pct, { ...lab, anchor: 'middle' });
        }
        p.add({ k: 'path', d: new Path().poly([...at(1, 0, 0), ...at(0, 1, 0), ...at(0, 0, 1)]), stroke: th.axis, width: th.line * 0.6 }, 'axis');
        const X = new Float64Array(n), Y = new Float64Array(n);
        for (let i = 0; i < n; i++) [X[i], Y[i]] = at(u[0][i], u[1][i], u[2][i]);
        p.add({ k: 'dots', x: X, y: Y, r: typeof o.r === 'number' ? o.r : dotSize(th, n), fill: p.colors(l), alpha: n > 300 ? 0.6 : 0.85, layer: l });
        p.targets.push({ k: 'points', layer: l, x: X, y: Y });
        const top = at(1, 0, 0), left = at(0, 1, 0), right = at(0, 0, 1), bold = { role: 'axis', weight: 600 };
        p.text(top[0], top[1] - T * 0.9, names[0], { ...bold, anchor: 'middle' }); p.text(left[0], left[1] + T * 2, names[1], { ...bold, anchor: 'middle' }); p.text(right[0], right[1] + T * 2, names[2], { ...bold, anchor: 'middle' });
    } })];
});

/** parallel({ dims: ['a', 'b', ...], color }): each row a line across an upright axis for each column, every axis on its own scale. */
export const parallel = def('parallel', (env) => {
    const { o, t, theme: th } = env, dims = o.dims || t.names.filter((k) => { const c = env.ch('dim', k); return c.kind !== 'band'; }), ch = dims.map((d) => env.ch('dim', d));
    if (dims.length < 2) throw new Error('figure: parallel() needs two columns or more in "dims"');
    const names = ch.map((c, i) => c.label || String(dims[i])), pts = [];
    return [env.layer('own', t.n, { color: env.color, swatch: 'line', rows: env.source(), tip: [...ch.map((c, i) => ({ label: names[i], values: c.values })), ...(env.color && !names.includes(env.color.label) ? env.tips('color') : [])], draw(p, l) {
        const T = th.text, size = T * 0.88, top = p.box.y + T * 1.9, bottom = p.box.y + p.box.h - T * 0.6, scales = ch.map((c) => positionScale([c], {}, c.kind === 'band' ? { band: true } : {}).setRange(bottom, top)), ticks = scales.map((s) => s.ticks(5)), wide = Math.max(...ticks[0].labels.map((q) => textWidth(q, size)), textWidth(names[0], T, 600) / 2) + T * 0.6, right = textWidth(names[names.length - 1], T, 600) / 2, step = (p.box.w - wide - right) / (dims.length - 1), x = (k) => p.box.x + wide + k * step;
        const cols = p.colors(l), alpha = o.opacity ?? Math.max(0.12, Math.min(0.85, 14 / Math.sqrt(t.n * 4))), at = scales.map((s, k) => Float64Array.from(ch[k].values, s.center));
        // One path for each colour: a thousand rows are drawn as a few items.
        const by = new Map();
        for (let i = 0; i < t.n; i++) { const c = typeof cols === 'string' ? cols : cols[i]; if (!by.has(c)) by.set(c, []); by.get(c).push(i); }
        for (const [c, idx] of by) for (const i of idx) p.add({ k: 'line', pts: Float64Array.from({ length: 2 * dims.length }, (_, j) => (j % 2 ? at[j >> 1][i] : x(j >> 1))), stroke: c, width: th.line * 0.7, alpha, layer: l, i });
        dims.forEach((_, k) => {
            line(p, [x(k), top, x(k), bottom], th.axis, th.line * 0.6, { role: 'axis' });
            p.text(x(k), p.box.y + T * 0.7, names[k], { role: 'axis', weight: 600, anchor: 'middle' });
            ticks[k].ticks.forEach((v, j) => p.text(x(k) - T * 0.4, scales[k].center(v), ticks[k].labels[j].replace('\n', ' '), { role: 'axis', size, fill: th.muted, anchor: 'end', halo: th.bg }));
        });
        const n = t.n * dims.length, X = new Float64Array(n), Y = new Float64Array(n), I = new Int32Array(n);
        for (let i = 0; i < t.n; i++) for (let k = 0; k < dims.length; k++) { const q = i * dims.length + k; X[q] = x(k); Y[q] = at[k][i]; I[q] = i; }
        p.targets.push({ k: 'points', layer: l, x: X, y: Y, i: I });
    } })];
});
