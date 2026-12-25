// lib/figure/draw.js — a layer (marks.js) on a panel's scales becomes items of
// the display list (list.js), and targets a pointer can find.

import { fade, inkOn } from "./color.js";
import { Path, symbol } from "./list.js";
import { decimate, dotCloud, gridImage, paintOf } from "./raster.js";
import { clip, placeLabels, textCorners, boxOf, textHeight, textWidth } from "./text.js";
import { formatter, say } from "./scales.js";

/** What layers draw on: a box with scales `x` and `y` (or neither), collecting items, targets and notes. */
export class Panel {
    constructor(box, theme, scales) {
        this.box = box; this.theme = theme; this.scales = scales; this.x = scales.x; this.y = scales.y;
        this.items = []; this.targets = []; this.labels = []; this.ends = []; this.notes = []; this.solid = []; this.over = [];
    }
    add(item, role = 'mark') { item.role = item.role || role; this.items.push(item); return item; }
    text(x, y, text, o = {}) { return this.add({ k: 'text', x, y, text: String(text), size: this.theme.text, fill: this.theme.ink, base: 'middle', ...o }, o.role || 'label'); }
    /** A shape the pointer can be in; `at` is where its tooltip points. */
    shape(layer, i, d, o, at) {
        this.add({ k: 'path', d, ...o, layer, i });
        let t = this.targets[this.targets.length - 1];
        if (!t || t.k !== 'shapes' || t.layer !== layer) this.targets.push(t = { k: 'shapes', layer, d: [], i: [], at: [] });
        t.d.push(d); t.i.push(i); t.at.push(at || null);
    }
    note(kind, more) { this.notes.push({ kind, ...more }); }
    /** The colour of row `i` of a layer, from the scale its channel is on. */
    colorAt(layer, i) {
        const s = this.scaleOf(layer);
        return s ? s.map(layer.color.values[i]) : layer.style.paint || (layer.fit ? this.theme.accent : this.theme.mark);
    }
    scaleOf(layer) { return layer.color ? (this.scales.color && (layer.color.kind === 'band' || !this.scales.heat) ? this.scales.color : this.scales.heat) : null; }
    /** One colour, or a list of them, for a layer. */
    colors(layer) {
        const s = this.scaleOf(layer);
        if (!s) return this.colorAt(layer, 0);
        const v = layer.color.values, seen = new Map();
        return Array.from(v, (x) => { let c = seen.get(x); if (!c) seen.set(x, c = s.map(x)); return c; });
    }
    /** Pixels for a channel; bands give their middle, moved by a dodge. */
    place(a, ch, layer, jitter = 0) {
        const s = this[a], v = ch.values, n = v.length, out = new Float64Array(n);
        const room = s.bandwidth, d = layer && layer.dodge && room ? layer.dodge : null, w = d ? room / d.n : room;
        for (let i = 0; i < n; i++) out[i] = s.map(v[i]) + (d ? (d.i[i] - (d.n - 1) / 2) * w * (s.dir || 1) : 0) + (jitter && room ? (scatter(i) - 0.5) * w * jitter : 0);
        return out;
    }
    /** From and to in pixels for a layer along one axis. */
    span(a, layer) {
        const s = this[a], n = layer.n, one = layer[a], lo = layer[a + '1'], hi = layer[a + '2'];
        if (lo || hi) {
            const p = lo ? this.place(a, lo, layer) : new Float64Array(n).fill(s.range[0]), q = hi ? this.place(a, hi, layer) : new Float64Array(n).fill(s.range[1]);
            return [p, q];
        }
        if (!one) return [new Float64Array(n).fill(a === 'x' ? this.box.x : this.box.y), new Float64Array(n).fill(a === 'x' ? this.box.x + this.box.w : this.box.y + this.box.h)];
        const c = this.place(a, one, layer), h = (s.bandwidth || 6) / (layer.dodge ? layer.dodge.n : 1) / 2;
        return [c.map((v) => v - h), c.map((v) => v + h)];
    }
}

/** An even scatter that is the same each time: the golden ratio's multiples. */
const scatter = (i) => ((i + 1) * 0.6180339887498949) % 1;

const opacityFor = (n) => (n < 60 ? 0.95 : n < 400 ? 0.8 : n < 3000 ? 0.6 : 0.4);

/** The radius of a dot when nothing says: smaller for many. */
export const dotSize = (theme, n) => theme.size * Math.max(0.45, Math.min(1, (400 / Math.max(1, n)) ** 0.22));

const KINDS = {
    dot(l, p) {
        const n = l.n, st = l.style, places = () => [p.place('x', l.x, l, st.jitter), p.place('y', l.y, l, st.jitter && !p.x.bandwidth ? st.jitter : 0)];
        if (n > st.raster) {
            // The places of a million dots are worked out only if something asks: the GPU has the columns.
            const s = p.scaleOf(l), lazy = () => made || (made = places()), axis = (a, k) => ({ scale: p[a].k && !st.jitter && !l.dodge ? p[a] : null, values: l[a].values, px: () => lazy()[k] });
            let made = null;
            if (s && l.paint_of !== s) { l.paint_of = s; l.painted = paintOf(l.color.values, s.map); }
            p.add(dotCloud(l, p.box, axis('x', 0), axis('y', 1), s ? l.painted : null, st.paint || p.theme.mark, p.theme));
            p.targets.push({ k: 'points', layer: l, get x() { return lazy()[0]; }, get y() { return lazy()[1]; }, far: 12 });
            l.asCloud = true;
            return;
        }
        const [x, y] = places(), cols = p.colors(l), one = st.r ?? dotSize(p.theme, n), r = l.r ? Float64Array.from(l.r.values, p.scales.r.map) : one;
        let idx = null;
        // Large ones first, so that none hides a smaller.
        if (l.r) idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => r[b] - r[a]);
        const get = (v) => (idx && typeof v === 'object' && v ? (ArrayBuffer.isView(v) ? Float64Array.from(idx, (i) => v[i]) : idx.map((i) => v[i])) : v);
        const hollow = st.hollow, fill = st.fill || cols, sym = l.symbol ? Array.from(l.symbol.values, p.scales.symbol.map) : null;
        p.add({ k: 'dots', idx, x: get(x), y: get(y), r: get(r), symbol: get(sym), fill: hollow ? null : get(fill), stroke: hollow ? get(st.stroke || cols) : st.stroke || (l.r ? p.theme.bg : null), width: hollow ? p.theme.line * 0.7 : p.theme.line * 0.4, alpha: st.opacity ?? (l.r ? 0.75 : opacityFor(n)), layer: l });
        p.targets.push({ k: 'points', layer: l, x, y, r });
        if (n <= 1500) for (let i = 0; i < n; i++) { const q = l.r ? r[i] : one; if (x[i] === x[i] && y[i] === y[i]) p.solid.push([x[i] - q, y[i] - q, x[i] + q, y[i] + q]); }
    },

    line(l, p) {
        const x = p.place('x', l.x, l), y = p.place('y', l.y, l), s = p.scaleOf(l), st = l.style, heat = s && s.type !== 'ordinal';
        for (const [key, idx] of l.z) {
            if (!idx.length) continue;
            const stroke = st.stroke || p.colorAt(l, idx[0]), dash = l.dashBy ? p.scales.dash.map(l.dashBy.values[idx[0]]) : st.dash, base = { stroke, width: st.width ?? p.theme.line, dash, alpha: st.opacity ?? 1, layer: l, key };
            if (heat) { for (const [c, pts] of runs(x, y, idx, (i) => s.map(l.color.values[i]))) p.add({ k: 'line', pts, ...base, stroke: c, cap: 'round' }); continue; }
            drawLine(p, edge(x, y, idx, p.box), st.curve, base);
            let e = idx.length - 1;
            while (e > 0 && !(y[idx[e]] === y[idx[e]])) e--;
            if (!l.quiet) p.ends.push({ value: l.color ? l.color.values[idx[0]] : null, x: x[idx[e]], y: y[idx[e]], color: stroke, layer: l });
            // A point with nothing on either side has no line to be seen by, nor have several on one spot.
            const alone = whole(idx, (i) => x[i] === x[i] && y[i] === y[i]).filter((r) => r.every((i) => x[i] === x[r[0]] && y[i] === y[r[0]])).map(([i]) => i);
            if (alone.length) p.add({ k: 'dots', x: alone.map((i) => x[i]), y: alone.map((i) => y[i]), r: p.theme.size, fill: stroke, layer: l, key });
        }
        if (!l.quiet) p.targets.push({ k: 'points', layer: l, x, y, line: true });
    },

    area(l, p) {
        const x = p.place('x', l.x, l), a = p.place('y', l.y1, l), b = p.place('y', l.y2, l), st = l.style;
        for (const [key, idx] of l.z) {
            if (!idx.length) continue;
            const c = st.fill || p.colorAt(l, idx[0]), d = new Path(), runs = [];
            for (const run of whole(idx, (i) => x[i] === x[i] && a[i] === a[i] && b[i] === b[i])) {
                const top = edge(x, b, run, p.box), bottom = edge(x, a, run, p.box);
                trail(d, top, st.curve, true); trail(d, reversed(bottom), back(st.curve), false); d.Z(); runs.push([top, bottom]);
            }
            // `edges` gives the upper and lower one of each run as points, for a transition (tween.js).
            const flat = (q) => { const e = new Path(); trail(e, q, st.curve, true); return e.rings()[0]; };
            if (st.opacity !== 0) p.add({ k: 'path', d, edges: () => runs.map((r) => r.map(flat)), fill: c, stroke: st.seam ? p.theme.bg : null, width: p.theme.line * 0.35, alpha: st.opacity, layer: l, key });
            if (st.top) drawLine(p, edge(x, b, idx, p.box), st.curve, { stroke: st.stroke || c, width: st.width ?? p.theme.line, layer: l, key });
            const e = idx[idx.length - 1];
            if (!l.quiet) p.ends.push({ value: l.color ? l.color.values[idx[0]] : null, x: x[e], y: st.top ? b[e] : (a[e] + b[e]) / 2, color: c, layer: l, thick: Math.abs(a[e] - b[e]) });
        }
        if (!l.quiet) p.targets.push({ k: 'points', layer: l, x, y: l.layout && l.layout !== 'overlay' ? a.map((v, i) => (v + b[i]) / 2) : b, line: true });
    },

    rect(l, p) {
        const [x0, x1] = p.span('x', l), [y0, y1] = p.span('y', l), cols = p.colors(l), st = l.style, n = l.n, V = l.bar;
        const T = { k: 'rects', layer: l, x: new Float64Array(n), y: new Float64Array(n), w: new Float64Array(n), h: new Float64Array(n) };
        const alpha = st.opacity ?? (l.cell || l.bar ? 1 : 0.8), grow = l.cell && !st.inset ? 0.25 : 0, stroke = st.stroke || (st.seam ? p.theme.bg : null);
        for (let i = 0; i < n; i++) {
            let x = Math.min(x0[i], x1[i]), y = Math.min(y0[i], y1[i]), w = Math.abs(x1[i] - x0[i]), h = Math.abs(y1[i] - y0[i]);
            if (!(w >= 0 && h >= 0)) { T.x[i] = NaN; continue; }
            // The gap between bars is taken along the categories only: a value's length stays true.
            const g = Math.min(st.inset || 0, (V === 'y' ? w : V === 'x' ? h : Math.min(w, h)) * 0.2);
            if (V !== 'x') { x += g; w -= 2 * g; }
            if (V !== 'y') { y += g; h -= 2 * g; }
            T.x[i] = x; T.y[i] = y; T.w[i] = w; T.h[i] = h;
            if ((V === 'y' && h === 0) || (V === 'x' && w === 0)) continue;
            const pickOf = (c) => (Array.isArray(c) ? c[i] : c), look = { fill: pickOf(st.fill || cols), stroke: pickOf(stroke), width: st.width ?? p.theme.line * 0.4, alpha, layer: l, i };
            const r = l.layout === 'stack' || l.layout === 'normalize' ? 0 : Math.min(st.radius || 0, w / 2, h / 2);
            if (r > 0.3 && V) { const up = V === 'y' ? y1[i] <= y0[i] : x1[i] >= x0[i]; p.add({ k: 'path', d: capped(x, y, w, h, r, V, up), bar: { x, y, w, h, r, V, up }, ...look }); }
            else p.add({ k: 'rect', x: x - grow, y: y - grow, w: w + 2 * grow, h: h + 2 * grow, r: V ? 0 : r, ...look });
        }
        p.targets.push(T);
    },

    barlabel(l, p) {
        const [x0, x1] = p.span('x', l), [y0, y1] = p.span('y', l), V = l.bar, cols = p.colors(l), size = p.theme.text * 0.9, pad = size * 0.35;
        const f = l.style.format ? formatter(l.style.format) : l.layout === 'normalize' ? formatter('%') : (v) => p[V].options.format ? p[V].text(v) : say(v);
        const shown = l.layout === 'normalize' ? l[V + '2'].values.map((v, i) => v - l[V + '1'].values[i]) : l.values, inside = l.layout === 'stack' || l.layout === 'normalize';
        let left = 0;
        for (let i = 0; i < l.n; i++) {
            const t = f(shown[i]), w = textWidth(t, size), cx = (x0[i] + x1[i]) / 2, cy = (y0[i] + y1[i]) / 2, bw = Math.abs(x1[i] - x0[i]), bh = Math.abs(y1[i] - y0[i]);
            if (!(bw >= 0 && bh >= 0)) continue;
            const own = { layer: l, i, size };
            if (inside) { if (w + 2 * pad > bw || size * 1.15 > bh) { left++; continue; } p.text(cx, cy, t, { ...own, anchor: 'middle', fill: inkOn(typeof cols === 'string' ? cols : cols[i]) }); continue; }
            if (V === 'y' ? w > bw * 1.25 : size > bh * 1.2) { left++; continue; }
            const up = V === 'y' ? y1[i] <= y0[i] : x1[i] >= x0[i];
            if (V === 'y') p.text(cx, y1[i] + (up ? -pad : pad), t, { ...own, anchor: 'middle', base: up ? 'bottom' : 'top' });
            else p.text(x1[i] + (up ? pad : -pad), cy, t, { ...own, anchor: up ? 'start' : 'end' });
        }
        if (left) p.note('labels', { left, of: l.n, why: 'their bars are too small' });
    },

    rule(l, p) {
        const b = p.box, along = l.x && !l.y ? 'x' : l.y && !l.x ? 'y' : null, cols = p.colors(l), st = l.style;
        const a = l.x ? p.place('x', l.x, l) : null, c = l.y ? p.place('y', l.y, l) : null;
        const [x0, x1] = along === 'y' ? p.span('x', { ...l, y: null }) : [a, a], [y0, y1] = along === 'x' ? p.span('y', { ...l, x: null }) : [c, c];
        for (let i = 0; i < l.n; i++) {
            const stroke = st.stroke || (l.reference && !st.paint ? p.theme.ink : typeof cols === 'string' ? cols : cols[i]);
            p.add({ k: 'line', pts: Float64Array.of(x0[i], y0[i], x1[i], y1[i]), stroke, width: st.width ?? p.theme.line * (l.reference ? 0.6 : 0.8), dash: st.dash, alpha: st.opacity, layer: l });
            if (!l.label) continue;
            // Written along the top of a rule across, or beside the head of one going up.
            const t = Array.isArray(l.label) ? l.label[i] : l.label, size = p.theme.text * 0.92, w = textWidth(t, size), g = size * 0.35;
            if (along === 'y') p.over.push({ x: b.x + b.w - g, y: c[i] - g, text: t, size, anchor: 'end', base: 'bottom', fill: stroke, halo: p.theme.bg });
            else { const right = a[i] + g + w <= b.x + b.w; p.over.push({ x: a[i] + (right ? g : -g), y: b.y + g, text: t, size, anchor: right ? 'start' : 'end', base: 'top', fill: stroke, halo: p.theme.bg }); }
        }
        if (l.tip.length) p.targets.push({ k: 'points', layer: l, x: Float64Array.from(x0, (v, i) => (v + x1[i]) / 2), y: Float64Array.from(y0, (v, i) => (v + y1[i]) / 2) });
    },

    tick(l, p) {
        const x = p.place('x', l.x, l), y = p.place('y', l.y, l), h = ((p.y.bandwidth || 20) * l.style.length) / 2, cols = p.colors(l);
        for (const [c, idx] of byColor(cols, l.n)) {
            const d = new Path();
            for (const i of idx) if (x[i] === x[i] && y[i] === y[i]) d.M(x[i], y[i] - h).L(x[i], y[i] + h);
            p.add({ k: 'path', d, stroke: c, width: l.style.width ?? p.theme.line * 0.6, alpha: l.style.opacity ?? opacityFor(l.n), layer: l });
        }
        p.targets.push({ k: 'points', layer: l, x, y });
    },

    link(l, p) {
        const x0 = p.place('x', l.x1), y0 = p.place('y', l.y1), x1 = p.place('x', l.x2), y1 = p.place('y', l.y2), st = l.style;
        for (let i = 0; i < l.n; i++) {
            const stroke = st.stroke || (l.color || st.paint || !st.head ? p.colorAt(l, i) : p.theme.ink), width = st.width ?? p.theme.line * 0.8;
            arrow(p, x0[i], y0[i], x1[i], y1[i], { stroke, width, alpha: st.opacity, dash: st.dash, bend: st.bend, head: st.head ? p.theme.text * 0.55 * st.head : 0, gap: st.gap || 0, layer: l, i });
        }
        if (!l.quiet) p.targets.push({ k: 'points', layer: l, x: x0.map((v, i) => (v + x1[i]) / 2), y: y0.map((v, i) => (v + y1[i]) / 2) });
    },

    errorbar(l, p) {
        const A = l.x ? 'x' : 'y', V = A === 'x' ? 'y' : 'x', c = p.place(A, l[A], l), a = p.place(V, l[V + '1'], l), b = p.place(V, l[V + '2'], l), cap = p.theme.size * 1.2 * l.style.cap;
        for (let i = 0; i < l.n; i++) {
            const d = new Path(), pt = (u, v) => (A === 'x' ? [u, v] : [v, u]);
            if (!(c[i] === c[i] && a[i] === a[i] && b[i] === b[i])) continue;
            d.M(...pt(c[i], a[i])).L(...pt(c[i], b[i]));
            if (cap) d.M(...pt(c[i] - cap, a[i])).L(...pt(c[i] + cap, a[i])).M(...pt(c[i] - cap, b[i])).L(...pt(c[i] + cap, b[i]));
            p.add({ k: 'path', d, stroke: l.style.stroke || p.colorAt(l, i), width: l.style.width ?? p.theme.line * 0.7, layer: l, i });
        }
        if (l.tip.length) p.targets.push({ k: 'points', layer: l, x: A === 'x' ? c : a, y: A === 'x' ? a : c });
    },

    box(l, p) {
        const { V, q } = l, A = V === 'y' ? 'x' : 'y', c = p.place(A, l[A], l), half = (p[A].bandwidth / (l.dodge ? l.dodge.n : 1)) * 0.36, m = (v) => p[V].map(v), th = p.theme;
        for (let i = 0; i < l.n; i++) {
            const col = p.colorAt(l, i), pt = (u, v) => (A === 'x' ? [u, v] : [v, u]), a = m(q.q1[i]), b = m(q.q3[i]), k = m(q.med[i]);
            if (a !== a) continue;
            p.add({ k: 'path', d: new Path().M(...pt(c[i], m(q.lo[i]))).L(...pt(c[i], a)).M(...pt(c[i], b)).L(...pt(c[i], m(q.hi[i]))), stroke: col, width: th.line * 0.7, layer: l, i });
            const [x, y] = pt(c[i] - half, Math.min(a, b)), w = A === 'x' ? 2 * half : Math.abs(a - b), h = A === 'x' ? Math.abs(a - b) : 2 * half;
            p.shape(l, i, new Path().poly([x, y, x + w, y, x + w, y + h, x, y + h]), { fill: fade(col, th.dark ? 0.35 : 0.25), stroke: col, width: th.line * 0.7 }, [x + w / 2, y]);
            p.add({ k: 'path', d: new Path().M(...pt(c[i] - half, k)).L(...pt(c[i] + half, k)), stroke: th.ink, width: th.line * 1.1, layer: l, i });
        }
    },

    profile(l, p) {
        const { V, q } = l, A = V === 'y' ? 'x' : 'y', c = p.place(A, l[A], l), room = p[A].bandwidth / (l.dodge ? l.dodge.n : 1), th = p.theme, up = l.mode === 'up';
        const order = Array.from({ length: l.n }, (_, i) => i);
        // Ridges further up lie behind those below them.
        if (up) order.sort((a, b) => c[a] - c[b]);
        for (const i of order) {
            const { v, w } = l.profiles[i], col = p.colorAt(l, i), base = up ? c[i] + p.y.step / 2 : c[i], h = up ? p.y.step * l.overlap : room * 0.46, d = new Path(), side = [], n = v.length;
            const px = Array.from(v, (t) => p[V].map(t));
            for (let k = 0; k < n; k++) { const u = up ? base - w[k] * h : base - w[k] * h; side.push(...(A === 'x' ? [u, px[k]] : [px[k], u])); }
            if (up) side.push(px[n - 1], base, px[0], base);
            else for (let k = n - 1; k >= 0; k--) { const u = base + w[k] * h; side.push(...(A === 'x' ? [u, px[k]] : [px[k], u])); }
            d.poly(side);
            p.shape(l, i, d, up ? { fill: col, stroke: th.bg, width: th.line, alpha: l.style.opacity } : { fill: fade(col, th.dark ? 0.45 : 0.35), stroke: col, width: th.line * 0.6 });
            if (!q) continue;
            const pt = (u, t) => (A === 'x' ? [u, t] : [t, u]), m = (t) => p[V].map(t);
            p.add({ k: 'path', d: new Path().M(...pt(c[i], m(q.q1[i]))).L(...pt(c[i], m(q.q3[i]))), stroke: th.ink, width: th.line * 2.2, cap: 'round', layer: l, i });
            const [mx, my] = pt(c[i], m(q.med[i]));
            p.add({ k: 'dots', x: [mx], y: [my], r: th.size * 0.75, fill: th.bg, stroke: th.ink, width: th.line * 0.6, layer: l, i });
        }
    },

    hex(l, p) {
        const x = p.place('x', l.x), y = p.place('y', l.y), { du, dv, share } = l.hex, cols = p.colors(l);
        const w = (Math.abs(p.x.k * du) / 2) * 1.02, h = Math.abs(p.y.k * dv) * 1.02;
        for (let i = 0; i < l.n; i++) {
            const s = share ? Math.max(0.15, share[i]) : 1, a = w * s, b = h * s;
            p.add({ k: 'path', d: new Path().poly([x[i], y[i] - b, x[i] + a, y[i] - b / 2, x[i] + a, y[i] + b / 2, x[i], y[i] + b, x[i] - a, y[i] + b / 2, x[i] - a, y[i] - b / 2]), fill: typeof cols === 'string' ? cols : cols[i], layer: l, i });
        }
        p.targets.push({ k: 'points', layer: l, x, y, far: w * 1.1 });
    },

    polys(l, p) {
        for (let f = 0; f < l.n; f++) {
            const d = new Path(), col = p.colorAt(l, f);
            for (const ring of l.polys[f]) { const q = new Float64Array(ring.pts.length); for (let i = 0; i < q.length; i += 2) { q[i] = p.x.map(ring.pts[i]); q[i + 1] = p.y.map(ring.pts[i + 1]); } if (q.length > 2) d.poly(q, ring.closed); }
            if (l.filled) p.shape(l, f, d, { fill: l.style.fill || col, stroke: col, width: 0.3, alpha: l.style.opacity }); else p.add({ k: 'path', d, stroke: l.style.stroke || col, width: l.style.width, alpha: l.style.opacity, layer: l, i: f });
        }
    },

    raster(l, p) {
        const g = l.grid, x0 = p.x.map(g.x[0]), x1 = p.x.map(g.x[1]), y0 = p.y.map(g.y[0]), y1 = p.y.map(g.y[1]);
        p.add(gridImage(g, p.scales.heat, { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0), flipX: x1 < x0, flipY: y1 > y0 }, l.style.smooth));
        p.targets.push({ k: 'grid', layer: l, x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0), flipX: x1 < x0, flipY: y1 > y0 });
    },

    text(l, p) {
        const x = p.place('x', l.x, l), y = p.place('y', l.y, l), st = l.style, size = st.size || p.theme.text * 0.92, th = p.theme;
        const f = st.format ? formatter(st.format) : (v) => (typeof v === 'number' ? say(v) : v == null ? '' : String(v)), heat = l.over && p.scales.heat;
        for (let i = 0; i < l.n; i++) {
            const t = f(l.text.values[i]);
            if (!t || x[i] !== x[i] || y[i] !== y[i]) continue;
            if (l.over) {
                // In its cell, when the cell has room for it.
                const s = l.over.kind === 'band' ? p.scales.color : heat;
                if (textWidth(t, size) > p.x.bandwidth * 0.95 || size > p.y.bandwidth) { p.crowded = (p.crowded || 0) + 1; continue; }
                p.over.push({ x: x[i], y: y[i], text: t, size, anchor: 'middle', base: 'middle', fill: inkOn(s ? s.map(l.over.values[i]) : th.mark) });
                continue;
            }
            const fill = l.color || st.paint ? p.colorAt(l, i) : st.fill || th.ink, o = { x: x[i], y: y[i], text: t, size, weight: st.weight, fill, halo: st.halo ? th.bg : null, rotate: st.rotate };
            if (st.away) {
                // An arrow's note stands at its tail, on the side the arrow leaves.
                const dx = p.x.map(st.away[0].values[i]) - x[i], dy = p.y.map(st.away[1].values[i]) - y[i], flat = Math.abs(dx) > Math.abs(dy);
                p.over.push({ ...o, x: x[i] + (flat ? -Math.sign(dx) * 3 : 0), y: y[i] + (flat ? 0 : -Math.sign(dy) * 3), anchor: flat ? (dx > 0 ? 'end' : 'start') : 'middle', base: flat ? 'middle' : dy > 0 ? 'bottom' : 'top' });
            } else if (st.free) p.over.push({ ...o, x: x[i] + st.dx, y: y[i] + st.dy, anchor: st.anchor || 'middle', base: 'middle' });
            else p.labels.push({ ...o, radius: th.size * 1.3, priority: l.priority ? l.priority.values[i] : 0 });
        }
        if (p.crowded) { p.note('labels', { left: p.crowded, of: l.n, why: 'their cells are too small' }); p.crowded = 0; }
    },
};

/** Draws one layer on a panel. */
export function drawLayer(l, p) {
    // A layer may bring its own way to be drawn.
    const f = l.draw ? (q, r) => q.draw(r, q) : KINDS[l.kind];
    if (!f) throw new Error(`figure: no way to draw a layer of kind "${l.kind}"`);
    f(l, p);
}

/** Labels that wait for all the marks: placed where they lie on nothing. */
export function settleLabels(p) {
    const { box: b, theme: th } = p, bounds = [b.x, b.y, b.x + b.w, b.y + b.h];
    const at = p.over.map((o) => p.add({ k: 'text', role: 'label', ...o }));
    if (!p.labels.length) return;
    const boxes = at.map((o) => { const [x, y, w, h] = boxOf(textCorners(o)); return [x, y, x + w, y + h]; });
    // A label keeps off its own dot, however large that is.
    const dots = new Map(p.solid.map((q) => [`${((q[0] + q[2]) / 2).toFixed(1)} ${((q[1] + q[3]) / 2).toFixed(1)}`, (q[2] - q[0]) / 2]));
    for (const l of p.labels) { const r = dots.get(`${l.x.toFixed(1)} ${l.y.toFixed(1)}`); if (r !== undefined) l.radius = r + 2; }
    const { placed, dropped } = placeLabels(p.labels, { bounds, avoid: [...boxes, ...p.solid], spots: ['right', 'left', 'top', 'bottom', 'topRight', 'topLeft', 'bottomRight', 'bottomLeft'] });
    for (const q of placed) { const l = p.labels[q.i]; if (q.lead) p.add({ k: 'line', role: 'label', pts: Float64Array.of(...q.lead[0], ...q.lead[1]), stroke: th.muted, width: th.line * 0.4 }); p.add({ k: 'text', role: 'label', x: q.x, y: q.y, text: l.text, size: l.size, weight: l.weight, fill: l.fill, halo: l.halo && th.bg, anchor: 'middle', base: 'middle' }); }
    if (dropped) p.note('labels', { left: dropped, of: p.labels.length, why: 'there was no room beside their points' });
}

// --- strokes ------------------------------------------------------------------------------

function* byColor(cols, n) {
    if (typeof cols === 'string') { yield [cols, Array.from({ length: n }, (_, i) => i)]; return; }
    const m = new Map();
    for (let i = 0; i < n; i++) { if (!m.has(cols[i])) m.set(cols[i], []); m.get(cols[i]).push(i); }
    yield* m;
}

/** The points of a line, thinned to what the box's pixels can show; NaN parts it. */
function edge(x, y, idx, box) {
    if (idx.length > box.w * 4) return decimate(x, y, idx, box);
    const out = new Float64Array(idx.length * 2);
    for (let i = 0; i < idx.length; i++) { out[2 * i] = x[idx[i]]; out[2 * i + 1] = y[idx[i]]; }
    return out;
}
function reversed(p) { const n = p.length, out = new Float64Array(n); for (let i = 0; i < n; i += 2) { out[i] = p[n - 2 - i]; out[i + 1] = p[n - 1 - i]; } return out; }
const back = (c) => (c === 'step-after' ? 'step-before' : c === 'step-before' ? 'step-after' : c);

function whole(idx, ok) {
    const out = [];
    let run = null;
    for (const i of idx) if (ok(i)) { if (!run) out.push(run = []); run.push(i); } else run = null;
    return out;
}

function drawLine(p, pts, curve, look) {
    if (!curve || curve === 'linear') { p.add({ k: 'line', pts, ...look }); return; }
    const d = new Path();
    let from = 0;
    for (let i = 0; i <= pts.length; i += 2) if (i === pts.length || pts[i] !== pts[i] || pts[i + 1] !== pts[i + 1]) { if (i > from) trail(d, pts.subarray(from, i), curve, true); from = i + 2; }
    p.add({ k: 'path', d, ...look });
}

/** Points onto a path as a curve; `start` lifts the pen first. */
function trail(d, q, curve, start) {
    const n = q.length / 2;
    if (!n) return;
    if (start) d.M(q[0], q[1]); else d.L(q[0], q[1]);
    if (curve === 'smooth' && n > 2) {
        // Slopes as Fritsch and Carlson limit them: the curve stays between its points.
        const m = new Float64Array(n), s = new Float64Array(n - 1), h = new Float64Array(n - 1);
        for (let i = 0; i < n - 1; i++) { h[i] = q[2 * i + 2] - q[2 * i] || 1e-9; s[i] = (q[2 * i + 3] - q[2 * i + 1]) / h[i]; }
        for (let i = 1; i < n - 1; i++) m[i] = s[i - 1] * s[i] <= 0 ? 0 : (3 * (h[i - 1] + h[i])) / ((2 * h[i] + h[i - 1]) / s[i - 1] + (h[i] + 2 * h[i - 1]) / s[i]);
        m[0] = (3 * s[0] - m[1]) / 2; m[n - 1] = (3 * s[n - 2] - m[n - 2]) / 2;
        if (m[0] * s[0] <= 0) m[0] = 0;
        if (m[n - 1] * s[n - 2] <= 0) m[n - 1] = 0;
        for (let i = 0; i < n - 1; i++) { const k = h[i] / 3; d.C(q[2 * i] + k, q[2 * i + 1] + k * m[i], q[2 * i + 2] - k, q[2 * i + 3] - k * m[i + 1], q[2 * i + 2], q[2 * i + 3]); }
        return;
    }
    for (let i = 1; i < n; i++) {
        const x = q[2 * i], y = q[2 * i + 1], x0 = q[2 * i - 2], y0 = q[2 * i - 1];
        if (curve === 'step-after') d.L(x, y0); else if (curve === 'step-before') d.L(x0, y); else if (curve === 'step') d.L((x + x0) / 2, y0).L((x + x0) / 2, y);
        d.L(x, y);
    }
}

// A line whose colour goes along it, as runs of one colour.
function runs(x, y, idx, color) {
    const out = [];
    let last = null, pts = null;
    for (let k = 1; k < idx.length; k++) {
        const a = idx[k - 1], b = idx[k], c = color(b);
        if (c !== last) { out.push([c, pts = [x[a], y[a]]]); last = c; }
        pts.push(x[b], y[b]);
    }
    return out;
}

// A bar with its value's end rounded and its foot square.
export function capped(x, y, w, h, r, V, up) {
    const d = new Path(), k = r * 0.45, X = x + w, Y = y + h;
    if (V === 'y' && up) d.M(x, Y).L(x, y + r).C(x, y + k, x + k, y, x + r, y).L(X - r, y).C(X - k, y, X, y + k, X, y + r).L(X, Y);
    else if (V === 'y') d.M(x, y).L(x, Y - r).C(x, Y - k, x + k, Y, x + r, Y).L(X - r, Y).C(X - k, Y, X, Y - k, X, Y - r).L(X, y);
    else if (up) d.M(x, y).L(X - r, y).C(X - k, y, X, y + k, X, y + r).L(X, Y - r).C(X, Y - k, X - k, Y, X - r, Y).L(x, Y);
    else d.M(X, y).L(x + r, y).C(x + k, y, x, y + k, x, y + r).L(x, Y - r).C(x, Y - k, x + k, Y, x + r, Y).L(X, Y);
    return d.Z();
}

/** A stroke with a head at its end, bent by `bend` of its length, standing off both ends by `gap`. */
export function arrow(p, x0, y0, x1, y1, { stroke, width = 1, head = 0, bend = 0, gap = 0, alpha, dash, layer, i }) {
    const L = Math.hypot(x1 - x0, y1 - y0);
    if (!(L > 0)) return;
    const ux = (x1 - x0) / L, uy = (y1 - y0) / L, g = Math.min(gap, L * 0.2), ax = x0 + ux * g, ay = y0 + uy * g, bx = x1 - ux * g, by = y1 - uy * g;
    const mx = (ax + bx) / 2 - uy * L * bend, my = (ay + by) / 2 + ux * L * bend, tl = Math.hypot(bx - mx, by - my) || 1, tx = bend ? (bx - mx) / tl : ux, ty = bend ? (by - my) / tl : uy, h = Math.min(head, L * 0.5);
    const ex = bx - tx * h * 0.7, ey = by - ty * h * 0.7, d = new Path().M(ax, ay);
    if (bend) d.C(ax + (2 / 3) * (mx - ax), ay + (2 / 3) * (my - ay), ex + (2 / 3) * (mx - ex), ey + (2 / 3) * (my - ey), ex, ey); else d.L(ex, ey);
    p.add({ k: 'path', d, stroke, width, alpha, dash, layer, i });
    if (h) p.add({ k: 'path', d: new Path().poly([bx, by, bx - tx * h - ty * h * 0.42, by - ty * h + tx * h * 0.42, bx - tx * h + ty * h * 0.42, by - ty * h - tx * h * 0.42]), fill: stroke, alpha, layer, i });
}

// --- for marks that lay themselves out ------------------------------------------------------

/** Text in a box when it fits, cut when only some of it does; false when there is no room. */
export function textIn(p, text, x, y, w, h, o = {}) {
    const size = o.size || p.theme.text * 0.92;
    if (h < textHeight('x', size) || w < size * 2) return false;
    const t = clip(text, w, size, o.weight);
    if (t.length < Math.min(4, text.length)) return false;
    p.text(x, y, t, { ...o, size });
    return true;
}
export { symbol };
