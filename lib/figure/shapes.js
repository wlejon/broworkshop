// lib/figure/shapes.js — candlestick, stream, quiver, waffle, calendar, pie.

import { groupBy, like, number, pick, reducer } from "./data.js";
import { area, def, halfGap } from "./marks.js";
import { Path } from "./list.js";
import { arrow } from "./draw.js";
import { floorTime, offsetAt } from "./time.js";
import { say } from "./scales.js";
import { textWidth } from "./text.js";

/** candlestick({ x, open, high, low, close }): a hollow body when the close is above the open, a filled one when below. */
export const candlestick = def('candlestick', (env) => {
    const { o, t, theme: th } = env, x = env.need('x'), c = {};
    for (const k of ['open', 'high', 'low', 'close']) c[k] = env.ch(k, o[k] ?? k);
    const h = halfGap(x.values) * 0.72, up = Array.from(c.close.values, (v, i) => v >= c.open.values[i]), ink = up.map((u) => (u ? o.up || th.mark : o.down || th.accent)), name = { label: o.label || 'price' };
    const tip = [{ label: x.label || 'x', values: x.values, axis: 'x' }, ...['open', 'high', 'low', 'close'].map((k) => ({ label: k, values: c[k].values, axis: 'y' }))];
    const body = x.kind === 'band' ? { x } : { x1: like(x, Float64Array.from(x.values, (v) => v - h)), x2: like(x, Float64Array.from(x.values, (v) => v + h)) };
    return [
        env.layer('wick', t.n, { x, y1: { ...c.low, ...name }, y2: { ...c.high, ...name }, quiet: true, draw(p, l) {
            const px = p.place('x', x), lo = p.place('y', c.low), hi = p.place('y', c.high);
            for (const side of [true, false]) { const d = new Path(); for (let i = 0; i < l.n; i++) if (up[i] === side && px[i] === px[i] && lo[i] === lo[i]) d.M(px[i], lo[i]).L(px[i], hi[i]); p.add({ k: 'path', d, stroke: side ? o.up || th.mark : o.down || th.accent, width: th.line * 0.6, layer: l }); }
        } }),
        env.layer('rect', t.n, { ...body, y1: { ...c.open, ...name }, y2: { ...c.close, ...name }, tip, rows: env.source(), note: ['Hollow bodies close above their open, filled ones below.'], style: { fill: up.map((u, i) => (u ? th.bg : ink[i])), stroke: ink, width: th.line * 0.6, opacity: 1, radius: 0 }, hints: { x: { tight: true } } }),
    ];
});

/** stream({ x, y, color }): stacked areas about a line that keeps their slopes small. */
export const stream = def('stream', (env) => { env.o.layout = env.o.layout || 'wiggle'; env.o.curve = env.o.curve || 'smooth'; return area({}).build(env); });

/** quiver({ x, y, dx, dy, color, scale }): an arrow from each place; the longest is as long as places are apart, times `scale`. */
export const quiver = def('quiver', (env) => {
    const { o, t, theme: th } = env, x = env.need('x'), y = env.need('y'), dx = env.need('dx'), dy = env.need('dy');
    const size = Float64Array.from(dx.values, (v, i) => Math.hypot(v, dy.values[i])), top = size.reduce((a, b) => (b > a ? b : a), 0) || 1;
    return [env.layer('quiver', t.n, { x, y, color: env.color, rows: env.source(), hints: { x: { pad: 0.05 }, y: { pad: 0.05 } }, note: [`The longest arrow is ${say(top)}.`],
        tip: [...env.tips('x', 'y'), { label: 'size', values: size }, ...(env.color ? env.tips('color') : [])],
        draw(p, l) {
            const px = p.place('x', x), py = p.place('y', y), reach = Math.sqrt((p.box.w * p.box.h) / Math.max(1, l.n)) * 0.95 * (o.scale || 1);
            for (let i = 0; i < l.n; i++) {
                const k = reach / top, u = dx.values[i] * k, v = -dy.values[i] * k, len = Math.hypot(u, v);
                if (len < 0.5) { p.add({ k: 'dots', x: [px[i]], y: [py[i]], r: th.line * 0.5, fill: p.colorAt(l, i), layer: l, i }); continue; }
                arrow(p, px[i] - u / 2, py[i] - v / 2, px[i] + u / 2, py[i] + v / 2, { stroke: p.colorAt(l, i), width: th.line * 0.65, head: Math.min(th.text * 0.45, len * 0.4), layer: l, i });
            }
            p.targets.push({ k: 'points', layer: l, x: px, y: py });
        } })];
});

/** The values summed for each category, in the order met: `{ names, values, total }`. */
function shares(env, ref, value) {
    const cat = env.ch('color', ref), v = value != null ? env.ch('value', value) : null, g = [...groupBy(env.t.n, cat.values)];
    const values = g.map(([, idx]) => (v ? reducer('sum')(pick(v.values, idx)) : idx.length));
    if (values.some((q) => q < 0)) throw new Error(`figure: ${env.type}() shows shares, and some values are below zero`);
    return { cat: { ...cat, kind: 'band', values: g.map(([k]) => k) }, values, members: env.behind(g.map((q) => q[1])), total: values.reduce((a, b) => a + b, 0) || 1 };
}

/** waffle({ color: category, value, units: 100, columns: 10 }): the whole as small squares, each a hundredth of it unless `units` says. */
export const waffle = def('waffle', (env) => {
    const { o, theme: th } = env, s = shares(env, o.color ?? o.x, o.value ?? o.y), units = o.units || 100, columns = o.columns || 10;
    // Largest remainders, so the squares are always `units` in all.
    const exact = s.values.map((v) => (v / s.total) * units), count = exact.map(Math.floor), order = exact.map((v, i) => i).sort((a, b) => exact[b] - count[b] - (exact[a] - count[a]));
    for (let k = units - count.reduce((a, b) => a + b, 0), j = 0; k > 0; k--, j++) count[order[j % order.length]]++;
    return [env.layer('own', s.values.length, { color: s.cat, members: s.members, tip: [{ label: s.cat.label || 'category', values: s.cat.values, axis: 'color' }, { label: 'value', values: s.values }, { label: 'share', values: s.values.map((v) => say((100 * v) / s.total) + '%') }], values: s.values,
        note: [`Each square is ${say(s.total / units)} of ${say(s.total)}.`],
        draw(p, l) {
            const rows = Math.ceil(units / columns), q = Math.min(p.box.w / columns, p.box.h / rows), x0 = p.box.x, gap = q * 0.12;
            let k = 0;
            count.forEach((n, i) => {
                const d = new Path();
                for (let j = 0; j < n; j++, k++) { const x = x0 + (k % columns) * q, y = p.box.y + Math.floor(k / columns) * q; d.poly([x, y, x + q - gap, y, x + q - gap, y + q - gap, x, y + q - gap]); }
                if (n) p.shape(l, i, d, { fill: p.colorAt(l, i) });
            });
            const x = x0 + columns * q + th.text;
            // Room beside it says each share in words.
            if (p.box.x + p.box.w - x > th.text * 9) s.values.forEach((v, i) => { const y = p.box.y + th.text * (0.9 + i * 1.7); if (y < p.box.y + p.box.h) p.text(x, y, `${say((100 * v) / s.total, 2)}% ${s.cat.values[i]}`, { fill: th.ink }); });
        } })];
});

/** pie({ color: category, value, hole: 0.55 }): shares round a ring, named where they lie. Bars compare better past four or so. */
export const pie = def('pie', (env) => {
    const { o, theme: th } = env, s = shares(env, o.color ?? o.x, o.value ?? o.y), T = th.text;
    return [env.layer('own', s.values.length, { color: s.cat, members: s.members, legend: false, values: s.values, tip: [{ label: s.cat.label || 'category', values: s.cat.values, axis: 'color' }, { label: 'value', values: s.values }, { label: 'share', values: s.values.map((v) => say((100 * v) / s.total) + '%') }],
        draw(p, l) {
            const names = s.values.map((v, i) => `${s.cat.values[i]} ${say((100 * v) / s.total, 2)}%`), side = Math.max(...names.map((n) => textWidth(n, T))), cx = p.box.x + p.box.w / 2, cy = p.box.y + p.box.h / 2;
            const r = Math.max(T * 2, Math.min(p.box.h / 2 - T * 1.2, p.box.w / 2 - side - T)), r0 = r * (o.hole ?? 0.55);
            let a = 0;
            s.values.forEach((v, i) => {
                const b = a + (2 * Math.PI * v) / s.total, m = (a + b) / 2, right = Math.sin(m) >= 0;
                p.shape(l, i, new Path().sector(cx, cy, r0, r, a, b), { fill: p.colorAt(l, i), stroke: th.bg, width: th.line * 0.7 }, [cx + ((r + r0) / 2) * Math.sin(m), cy - ((r + r0) / 2) * Math.cos(m)]);
                p.text(cx + (r + T * 0.7) * Math.sin(m), cy - (r + T * 0.7) * Math.cos(m), names[i], { anchor: Math.abs(Math.sin(m)) < 0.15 ? 'middle' : right ? 'start' : 'end' });
                a = b;
            });
        } })];
});

const DAY = 86400000, DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** calendar({ x: day, color: value, reduce: 'sum' }): a square for each day, weeks across and a band for each year. */
export const calendar = def('calendar', (env) => {
    const { o, t, theme: th, color } = env, x = env.need('x'), zone = env.axis('x').zone || (x.dayOnly ? 'UTC' : undefined), T = th.text;
    if (x.kind !== 'time') throw new Error('figure: calendar() needs dates on "x"');
    const day = Array.from(x.values, (v) => { if (v !== v) return null; const d = zone ? floorTime(v, 'day', zone, 1) : +new Date(new Date(v).setHours(0, 0, 0, 0)); return Math.floor((d + (zone ? offsetAt(d, zone) : -new Date(d).getTimezoneOffset() * 60000)) / DAY); });
    const g = [...groupBy(t.n, day)].filter(([d]) => d !== null).sort((a, b) => a[0] - b[0]), f = reducer(o.reduce || (color ? 'sum' : 'count'));
    const days = g.map(([d]) => d), v = Float64Array.from(g, ([, idx]) => (color ? f(pick(color.values, idx)) : idx.length)), dates = days.map((d) => new Date(d * DAY)), years = [...new Set(dates.map((d) => d.getUTCFullYear()))];
    return [env.layer('own', days.length, { color: number(v, color ? color.label : 'count'), members: env.behind(g.map((q) => q[1])), tip: [{ label: 'day', values: dates.map((d) => `${DAYS[(d.getUTCDay() + 6) % 7]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`) }, { label: (color && color.label) || 'count', values: v, axis: 'color' }],
        draw(p, l) {
            const left = T * 2.6, q = Math.min((p.box.w - left) / 54, (p.box.h / years.length - T * 2.4) / 7), cells = new Map(days.map((d, i) => [d, i])), high = q * 7 + T * 2.4, R = { k: 'rects', layer: l, x: new Float64Array(l.n), y: new Float64Array(l.n), w: new Float64Array(l.n).fill(q), h: new Float64Array(l.n).fill(q) };
            years.forEach((yr, j) => {
                const first = Date.UTC(yr, 0, 1) / DAY, end = Date.UTC(yr + 1, 0, 1) / DAY, lead = (new Date(first * DAY).getUTCDay() + 6) % 7, y0 = p.box.y + j * high + T * 1.6, x0 = p.box.x + left, at = (d) => { const k = d - first + lead; return [x0 + Math.floor(k / 7) * q, y0 + (k % 7) * q]; };
                p.text(p.box.x, y0 - T * 0.8, yr, { weight: 600 });
                for (const k of [0, 2, 4]) if (q * 2 > T * 1.1) p.text(x0 - T * 0.4, y0 + (k + 0.5) * q, DAYS[k], { size: T * 0.85, fill: th.muted, anchor: 'end' });
                for (let d = first; d < end; d++) {
                    const [x1, y1] = at(d), i = cells.get(d);
                    p.add({ k: 'rect', x: x1, y: y1, w: q * 0.9, h: q * 0.9, fill: i === undefined ? th.grid : p.colorAt(l, i), layer: l, i });
                    if (i !== undefined) { R.x[i] = x1; R.y[i] = y1; }
                }
                let last = -Infinity;
                for (let m = 0; m < 12; m++) { const [mx] = at(Date.UTC(yr, m, 1) / DAY + 6); if (mx - last > T * 2.4) { p.text(mx, y0 - T * 0.8, MONTHS[m], { size: T * 0.85, fill: th.muted }); last = mx; } }
            });
            p.targets.push(R);
        } })];
});
