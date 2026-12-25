// lib/figure/view.js — a figure as an element: hover, brush, zoom, keys.
//
// The pointer finds the nearest point (or the bar or shape it is in) and a
// tooltip says its values. Dragging brushes, shift-dragging pans, the wheel
// zooms once the figure has focus, a double click or Escape goes back. With
// the keyboard: arrows go from point to point, + and - zoom. A figure in three
// dimensions is turned by dragging and by the arrows; there shift-dragging
// brushes and shift with an arrow goes from point to point.

import { fade } from "./color.js";
import { paint } from "./list.js";
import { say } from "./scales.js";
import { dotCloud } from "./raster.js";
import { partOf } from "./plot.js";
import { rowOf, rowsOf } from "./rows.js";

export { rowOf, rowsOf };

/** Where mark `i` of a target is, in px. */
export function spotOf(t, i) {
    if (t.k === 'points') return [t.x[i], t.y[i]];
    if (t.k === 'rects') return [t.x[i] + t.w[i] / 2, t.layer.bar === 'y' ? t.y[i] : t.y[i] + t.h[i] / 2];
    if (t.k === 'shapes') { if (t.at[i]) return t.at[i]; const [x, y, w, h] = t.d[i].box(); return [x + w / 2, y + h / 2]; }
    return [t.x + t.w / 2, t.y + t.h / 2];
}

/** What is under or nearest to a place: `{ panel, target, i, x, y, d }` or null. */
export function find(panels, px, py) {
    let best = null;
    for (const panel of panels) {
        const b = panel.box;
        if (px < b.x - 12 || px > b.x + b.w + 12 || py < b.y - 12 || py > b.y + b.h + 12) continue;
        const take = (target, i, d, x, y) => { if (!best || d < best.d) best = { panel, target, i, d, x, y }; };
        for (const t of panel.targets) {
            if (!t.layer.tip.length && t.k !== 'grid') continue;
            if (t.k === 'points') {
                let d = Infinity, k = -1;
                const squash = t.line ? 0.12 : 1;
                for (let i = 0; i < t.x.length; i++) { const u = t.x[i] - px, v = t.y[i] - py, q = u * u + v * v * squash; if (q < d) { d = q; k = i; } }
                d = Math.sqrt(d);
                const r = t.r ? (typeof t.r === 'number' ? t.r : t.r[k]) : 0;
                if (k >= 0 && d < (t.far || (t.line ? 60 : 26)) + r) take(t, k, Math.max(0, d - r), t.x[k], t.y[k]);
            } else if (t.k === 'rects') {
                for (let i = t.x.length - 1; i >= 0; i--) if (px >= t.x[i] - 1 && px <= t.x[i] + t.w[i] + 1 && py >= t.y[i] - 1 && py <= t.y[i] + t.h[i] + 1) { const [x, y] = spotOf(t, i); take(t, i, 7, x, y); break; }
            } else if (t.k === 'shapes') {
                for (let i = t.d.length - 1; i >= 0; i--) if (t.d[i].contains(px, py)) { const [x, y] = spotOf(t, i); take(t, i, 6, x, y); break; }
            } else if (px >= t.x && px < t.x + t.w && py >= t.y && py < t.y + t.h) {
                const g = t.layer.grid, u = (px - t.x) / t.w, v = (py - t.y) / t.h, c = Math.floor((t.flipX ? 1 - u : u) * g.width), r = Math.floor((t.flipY ? 1 - v : v) * g.height);
                take(t, Math.min(g.height - 1, r) * g.width + Math.min(g.width - 1, c), 8, px, py);
            }
        }
    }
    return best;
}

/** The tooltip of what `find` found, as `[label, text, colour]` lines; a line without a label is a heading. */
export function lines({ panel, target, i }) {
    const l = target.layer, P = panel.P, out = [], sc = P.scales;
    if (target.k === 'grid') { const g = l.grid, u = (i % g.width + 0.5) / g.width, v = (Math.floor(i / g.width) + 0.5) / g.height; return [['x', say(g.x[0] + (g.x[1] - g.x[0]) * u)], ['y', say(g.y[1] - (g.y[1] - g.y[0]) * v)], [l.color.label || 'value', say(g.values[i])]]; }
    const k = target.i ? target.i[i] : i;
    for (const t of l.tip) {
        const v = t.values[k], s = t.axis === 'color' ? panel.p.scaleOf(l) : t.axis ? panel[t.axis] : null;
        if (v == null || (typeof v === 'number' && v !== v)) continue;
        const timed = s && s.type === 'time' || s && s.type === 'band' && s.zone, text = s && (timed || s.options.format || t.axis === 'color') ? s.text(v) : v instanceof Date ? v.toLocaleDateString() : typeof v === 'number' ? say(v, 4) : String(v);
        const label = t.axis === 'color' && P.axes.color && P.axes.color.label || (t.axis === 'x' || t.axis === 'y') && P.axes[t.axis] && P.axes[t.axis].label && t === l.tip.find((q) => q.axis === t.axis) ? P.axes[t.axis].label : t.label;
        out.push([label, text, t.axis === 'color' && s ? s.map(v) : null]);
    }
    if (!out.some((q) => q[2]) && l.color && sc.color && l.color.kind === 'band' && l.color.values.length > k) out[0] && (out[0][2] = panel.p.colorAt(l, k));
    return out;
}

/** Which way a brush goes over a panel: along x for lines and upright bars and boxes, along y for lying ones and ridges, else both. */
function brushWay(p) {
    const on = (V) => p.targets.some((t) => t.layer.bar === V || t.layer.V === V);
    return p.p.space ? 'xy' : p.targets.some((t) => t.line) || on('y') ? 'x' : on('x') ? 'y' : 'xy';
}
const dotOf = (t, th) => (i) => (t.r ? (typeof t.r === 'number' ? t.r : t.r[i]) : th.size * 0.8);

/** Puts a figure on the page. `fit` lets it take its host's width; `enlarge(times)` shows the same figure larger, as sharp. */
export class View {
    times = 1;
    constructor(fig, { fit = false } = {}) {
        this.fig = fig; this.view = null; this.hit = null; this.brush = null; this.chosen = null; this.fit = fit;
        const mk = (tag, css) => { const e = document.createElement(tag); e.style.cssText = css; return e; };
        const el = this.element = mk('div', 'position:relative;display:block;');
        el.className = 'figure'; el.tabIndex = 0; el.setAttribute('role', 'img');
        this.base = mk('canvas', 'position:absolute;left:0;top:0;'); this.top = mk('canvas', 'position:absolute;left:0;top:0;');
        this.tip = mk('div', 'position:absolute;left:0;top:0;display:none;pointer-events:none;white-space:nowrap;'); this.live = mk('div', 'position:absolute;width:1px;height:1px;overflow:hidden;opacity:0;');
        this.live.setAttribute('aria-live', 'polite');
        el.append(this.base, this.top, this.tip, this.live);
        el.addEventListener('pointermove', (e) => this.move(e)); el.addEventListener('pointerleave', () => { if (!this.drag) this.show(null); });
        el.addEventListener('pointerdown', (e) => this.down(e)); el.addEventListener('pointerup', (e) => this.up(e)); el.addEventListener('pointercancel', () => { this.drag = null; });
        el.addEventListener('dblclick', () => this.reset()); el.addEventListener('keydown', (e) => this.key(e));
        el.addEventListener('wheel', (e) => { if (document.activeElement !== el && !e.ctrlKey) return; const [x, y] = this.at(e); if (this.zoom(Math.exp(Math.max(-1, Math.min(1, e.deltaY / 240)) * 0.45), x, y)) e.preventDefault(); }, { passive: false });
        if (fit) { this.seen = new ResizeObserver(() => { const w = Math.round(el.clientWidth); if (w > 40 && w !== this.w) this.draw(); }); this.seen.observe(el); }
        this.draw();
    }
    destroy() { if (this.seen) this.seen.disconnect(); this.element.remove(); }
    at(e) { const r = this.element.getBoundingClientRect(); return [(e.clientX - r.left) / this.times, (e.clientY - r.top) / this.times]; }
    enlarge(times) { if (times === this.times || !(times > 0)) return; this.times = times; this.draw(); }

    draw() {
        // A drawing ends what was on its way to one.
        this.playing = null; this.top.style.visibility = '';
        const P = this.fig.prepared, el = this.element;
        this.out = this.next();
        this.sized(this.out.width, this.out.height);
        this.paint(this.out.items, P.theme.bg);
        const th = P.theme;
        this.tip.style.cssText += `background:${th.dark ? '#262a33' : '#ffffff'};color:${th.ink};border:1px solid ${th.frame};border-radius:5px;padding:5px 8px;font:12px/1.45 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,0.18);z-index:2;`;
        if (this.said_of !== P) { this.said_of = P; el.setAttribute('aria-label', this.fig.spec.alt || this.fig.describe().short); }
        this.forget();
        this.mark();
    }
    /** Nothing is pointed at any more; linked figures hear of it. */
    forget() {
        const had = this.hit;
        this.hit = null; this.tip.style.display = 'none';
        if (had) this.fig.emit('hover', null);
    }
    /** The figure as it now is, at the element's width and in its view. */
    next() {
        const { size } = this.fig.prepared, el = this.element, w = this.fit && el.clientWidth > 40 ? Math.round(el.clientWidth) : size.width;
        return this.fig.compose(w, size.height, this.drag && this.drag.space ? { ...this.view, draft: true } : this.view);
    }
    sized(w, h) {
        const d = this.dots, t = this.times, el = this.element;
        this.w = w; this.h = h;
        if (!this.fit) el.style.width = w * t + 'px';
        el.style.height = h * t + 'px';
        for (const c of [this.base, this.top]) { c.width = Math.round(w * d); c.height = Math.round(h * d); c.style.width = w * t + 'px'; c.style.height = h * t + 'px'; }
    }
    /** Dots of the screen to one of the figure's px. */
    get dots() { return (globalThis.devicePixelRatio || 1) * this.times; }
    paint(items, bg) {
        const d = this.dots, g = this.base.getContext('2d');
        g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = bg; g.fillRect(0, 0, this.w, this.h);
        paint(g, items, d);
    }
    later() { if (this.waiting) return; this.waiting = true; requestAnimationFrame(() => { this.waiting = false; if (!this.playing) this.draw(); }); }

    /** Plays a transition (tween.js) that ends in the figure as it now is; resolves when it is over, or another has begun. */
    play(change, ms) {
        const mine = this.playing = {}, still = globalThis.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
        this.forget(); this.brush = null; this.top.style.visibility = 'hidden';
        // What comes next starts from where this one ends.
        this.out = change.b;
        if (change.width !== this.w || change.height !== this.h) this.sized(change.width, change.height);
        return new Promise((done) => {
            let from = null;
            const step = (now) => {
                if (this.playing !== mine) { done(false); return; }
                if (from === null) from = now;
                const u = ms > 0 && !still ? Math.min(1, (now - from) / ms) : 1;
                if (u < 1) { const f = change.at(u); this.paint(f.items, f.background); requestAnimationFrame(step); return; }
                this.draw();
                done(true);
            };
            requestAnimationFrame(step);
        });
    }

    // --- pointer ---
    move(e) {
        if (this.playing) return;
        const [x, y] = this.at(e), D = this.drag;
        if (!D) { this.show(find(this.out.panels, x, y)); return; }
        if (D.pan) { this.pan(D.panel, x - D.x, y - D.y, D.view); return; }
        if (Math.hypot(x - D.x, y - D.y) < 4 && !D.moved) return;
        if (!D.moved) this.forget();
        D.moved = true;
        if (D.space) { this.turn(D.space.turn - (x - D.x) * 0.4, D.space.tilt + (y - D.y) * 0.3); return; }
        const b = D.panel.box, way = brushWay(D.panel), c = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), X = way.includes('x'), Y = way.includes('y');
        this.brush = { panel: D.panel, way, box: [X ? c(Math.min(D.x, x), b.x, b.x + b.w) : b.x, Y ? c(Math.min(D.y, y), b.y, b.y + b.h) : b.y, X ? c(Math.max(D.x, x), b.x, b.x + b.w) : b.x + b.w, Y ? c(Math.max(D.y, y), b.y, b.y + b.h) : b.y + b.h] };
        this.select();
    }
    down(e) {
        if (e.button || this.playing) return;
        const [x, y] = this.at(e), panel = this.out.panels.find(({ box: b }) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
        this.element.focus();
        if (!panel) return;
        const space = panel.p.space;
        this.drag = { panel, x, y, pan: e.shiftKey && !space, space: space && !e.shiftKey ? { turn: space.turn, tilt: space.tilt } : null, view: this.domains(panel) };
        if (this.element.setPointerCapture) this.element.setPointerCapture(e.pointerId);
        e.preventDefault();
    }
    up(e) {
        const D = this.drag;
        this.drag = null;
        // Drawn finely again now that it stands still.
        if (D && D.space && D.moved) this.later();
        if (!D || D.pan || D.moved) return;
        if (this.brush) { this.brush = null; this.fig.choose(null); }
        const [x, y] = this.at(e), h = find(this.out.panels, x, y);
        if (h) this.fig.emit('click', this.said(h));
    }
    /** Which way a panel's reader moves: along x for lines and bars, both ways for dots. */
    along(p) { return p.targets.some((t) => t.line || t.layer.bar === 'y') ? 'x' : 'xy'; }

    select() {
        const { panel, way, box: [x0, y0, x1, y1] } = this.brush, rows = new Set(), X = way.includes('x'), Y = way.includes('y');
        let marks = 0;
        for (const t of panel.targets) {
            if (t.k === 'grid') continue;
            const n = t.k === 'shapes' ? t.d.length : t.x.length, one = t.layer.rows != null;
            for (let i = 0; i < n; i++) {
                const [x, y] = t.k === 'points' ? [t.x[i], t.y[i]] : spotOf(t, i);
                if (!((!X || (x >= x0 && x <= x1)) && (!Y || (y >= y0 && y <= y1)))) continue;
                marks++;
                if (one) { const r = rowOf(t, i); if (r >= 0) rows.add(r); } else for (const r of rowsOf(t, i)) if (r >= 0) rows.add(r);
            }
        }
        const span = (a, on, p, q) => (on && a && a.type !== 'band' && a.k ? [a.invert(p), a.invert(q)].sort((u, v) => u - v) : null);
        this.brush.n = rows.size || marks;
        this.fig.choose(rows, { x: span(panel.x, X, x0, x1), y: span(panel.y, Y, y0, y1) });
        const T = this.tip;
        T.textContent = `${say(this.brush.n)} selected`; T.style.display = 'block'; this.put(x1, y0);
    }

    // --- what is pointed at ---
    said(h) { return { row: rowOf(h.target, h.i), rows: Array.from(rowsOf(h.target, h.i)).filter((r) => r >= 0), values: Object.fromEntries(lines(h).map(([k, v], j) => [k ?? `label${j || ''}`, v])), type: h.target.layer.type, x: h.x, y: h.y }; }
    show(h, quiet) {
        const same = h && this.hit && h.target === this.hit.target && h.i === this.hit.i;
        if (same && h.target.k !== 'grid') return;
        if (!h && !this.hit) return;
        this.hit = h;
        if (!h) this.tip.style.display = this.brush ? 'block' : 'none';
        else {
            this.tip.textContent = '';
            const text = [];
            for (const [label, value, color] of lines(h)) {
                const row = document.createElement('div');
                if (color) { const s = document.createElement('span'); s.style.cssText = `display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px;background:${color};`; row.append(s); }
                if (label) { const s = document.createElement('span'); s.style.cssText = 'opacity:0.7;margin-right:8px;'; s.textContent = label; row.append(s); }
                const b = document.createElement('span'); b.style.fontWeight = '600'; b.textContent = value; row.append(b);
                this.tip.append(row); text.push(label ? `${label} ${value}` : value);
            }
            this.tip.style.display = 'block'; this.put(h.x, h.y);
            if (h.keyed) this.live.textContent = text.join(', ');
        }
        this.mark();
        if (!quiet) this.fig.emit('hover', h ? this.said(h) : null);
    }
    put(x, y) {
        const w = this.tip.offsetWidth, h = this.tip.offsetHeight, t = this.times;
        x *= t; y *= t;
        this.tip.style.left = Math.max(0, x + 14 + w > this.w * t ? x - w - 14 : x + 14) + 'px';
        this.tip.style.top = Math.max(0, Math.min(this.h * t - h, y - h - 8 < 0 ? y + 14 : y - h - 8)) + 'px';
    }
    /** Shows the rows other figures point at or chose: a Set of rows, or null. */
    point(rows) { this.pointed = rows; this.mark(); }

    mark() {
        const d = this.dots, g = this.top.getContext('2d'), th = this.fig.prepared.theme;
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.top.width, this.top.height); g.setTransform(d, 0, 0, d, 0, 0);
        const chosen = this.fig.chosen;
        if (chosen) {
            // What is not chosen goes behind a veil; what is, is drawn again over it.
            for (const p of this.out.panels) if (p.targets.some((t) => t.layer.rows != null || t.layer.members)) {
                const b = p.box;
                g.fillStyle = fade(th.bg, 0.65); g.fillRect(b.x, b.y, b.w, b.h);
                g.save(); g.beginPath(); g.rect(b.x - 8, b.y - 8, b.w + 16, b.h + 16); g.clip();
                this.again(g, p, chosen, d);
                g.restore();
            }
        }
        if (this.brush) { const [a, b, c, e] = this.brush.box; g.fillStyle = fade(th.ink, 0.07); g.fillRect(a, b, c - a, e - b); g.strokeStyle = th.muted; g.lineWidth = 1; g.setLineDash([]); g.strokeRect(a + 0.5, b + 0.5, c - a, e - b); }
        if (this.pointed) for (const p of this.out.panels) this.ring(g, p, this.pointed, d);
        const h = this.hit;
        if (!h) return;
        g.setLineDash([]); g.strokeStyle = th.ink; g.lineWidth = 1.5;
        if (h.target.k === 'points') {
            if (h.target.line) { const b = h.panel.box; g.save(); g.lineWidth = 1; g.strokeStyle = th.axis; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(h.x, b.y); g.lineTo(h.x, b.y + b.h); g.stroke(); g.restore(); }
            const r = h.target.r ? (typeof h.target.r === 'number' ? h.target.r : h.target.r[h.i]) : th.size;
            g.beginPath(); g.arc(h.x, h.y, r + 2.5, 0, 2 * Math.PI); g.stroke();
        } else if (h.target.k === 'rects') g.strokeRect(h.target.x[h.i], h.target.y[h.i], h.target.w[h.i], h.target.h[h.i]);
        else if (h.target.k === 'shapes') paint(g, [{ k: 'path', d: h.target.d[h.i], stroke: th.ink, width: 1.5 }], d);
    }
    /** The chosen rows' marks over the veil: single ones as they were, those that sum rows up made again from the chosen ones alone. */
    again(g, panel, set, d) {
        const part = partOf(panel, set), th = this.fig.prepared.theme;
        paint(g, part.items, d);
        for (const l of panel.cell.layers) {
            if (part.layers.has(l) || (l.rows == null && !l.members)) continue;
            const own = panel.p.drawn.filter((it) => it.layer === l && it.i != null);
            if (own.length) {
                // A mark that lays itself out keeps its place, and is as strong as the share of its rows that is chosen.
                const share = l.members && l.members.count(set);
                paint(g, own.filter((it) => (share ? share[it.i] > 0 : set.has(l.rows === 'all' ? it.i : l.rows[it.i]))).map((it) => (share ? { ...it, alpha: (it.alpha ?? 1) * (0.25 + (0.75 * share[it.i]) / l.members.of(it.i).length) } : it)), d);
                continue;
            }
            for (const t of panel.targets) if (t.layer === l && t.k === 'points') {
                const at = [];
                for (let i = 0; i < t.x.length; i++) if (set.has(rowOf(t, i)) && t.x[i] === t.x[i]) at.push(i);
                if (l.asCloud) {
                    const some = (v) => ({ scale: null, values: at, px: () => at.map((i) => v[i]) }), whole = l.color && l.painted;
                    if (at.length) paint(g, [dotCloud({}, panel.box, some(t.x), some(t.y), whole ? { codes: Int32Array.from(at, (i) => whole.codes[i]), rgb: whole.rgb } : null, l.style.paint || th.mark, th)], d);
                    continue;
                }
                const small = dotOf(t, th);
                for (const i of at) { g.fillStyle = panel.p.colorAt(l, t.i ? t.i[i] : i); g.beginPath(); g.arc(t.x[i], t.y[i], small(i), 0, 2 * Math.PI); g.fill(); }
            }
        }
    }
    /** Rings round the marks that have any of these rows. */
    ring(g, panel, set, d) {
        const th = this.fig.prepared.theme;
        g.setLineDash([]); g.strokeStyle = th.ink; g.lineWidth = 1.5;
        for (const t of panel.targets) {
            const l = t.layer;
            if (t.k === 'grid' || (l.rows == null && !l.members)) continue;
            const share = l.rows == null ? l.members.count(set) : null, r = dotOf(t, th), n = t.k === 'shapes' ? t.d.length : t.x.length;
            for (let i = 0, drawn = 0; i < n && drawn < 5000; i++) {
                if (share ? !share[t.i ? t.i[i] : i] : !set.has(rowOf(t, i))) continue;
                drawn++;
                if (t.k === 'shapes') paint(g, [{ k: 'path', d: t.d[i], stroke: th.ink, width: 1.5 }], d);
                else if (t.k === 'rects') { if (t.x[i] === t.x[i]) g.strokeRect(t.x[i], t.y[i], t.w[i], t.h[i]); }
                else if (t.x[i] === t.x[i]) { g.beginPath(); g.arc(t.x[i], t.y[i], r(i) + 2.5, 0, 2 * Math.PI); g.stroke(); }
            }
        }
    }

    // --- zoom ---
    domains(p) { const get = (s) => (s && s.type !== 'band' && s.k ? [s.fwd(s.domain[0]), s.fwd(s.domain[1])] : null); return { x: get(p.x), y: get(p.y) }; }
    /** Shows `k` times as much about a place in px; false where nothing zooms. */
    zoom(k, x, y) {
        const p = this.out.panels.find(({ box: b }) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
        if (p && p.p.space) { this.go({ near: Math.max(0.5, Math.min(20, p.p.space.near / k)) }); return true; }
        if (!p || !(p.x || p.y)) return false;
        const v = this.domains(p), next = {}, way = this.along(p);
        for (const a of ['x', 'y']) if (v[a] && way.includes(a)) { const s = p[a], m = ((a === 'x' ? x : y) - s.b) / s.k; next[a] = v[a].map((u) => s.inv(m + (u - m) * k)); }
        if (!Object.keys(next).length) return false;
        this.go(next);
        return true;
    }
    pan(p, dx, dy, from) {
        const next = {}, way = this.along(p);
        for (const [a, d] of [['x', dx], ['y', dy]]) if (from[a] && way.includes(a)) next[a] = from[a].map((u) => p[a].inv(u - d / p[a].k));
        this.go(next);
    }
    /** Looks at a figure in three dimensions from other angles, in degrees. */
    turn(turn, tilt) { this.go({ turn: ((turn % 360) + 360) % 360, tilt: Math.max(5, Math.min(85, tilt)) }); }
    /** Shows these domains, `{ x: [lo, hi], y: [lo, hi] }` (or in 3D `{ turn, tilt, near }`), or everything for null. */
    go(view, quiet) {
        this.view = view && Object.keys(view).length ? { ...this.view, ...view } : null;
        this.brush = null;
        this.later();
        if (!quiet) this.fig.emit('view', this.view);
    }
    reset() { this.brush = null; this.fig.choose(null); if (this.view) this.go(null); else { this.forget(); this.mark(); } }

    // --- keys ---
    key(e) {
        if (this.playing) return;
        const ways = { ArrowRight: 1, ArrowLeft: -1 }, turn = { ArrowDown: 1, ArrowUp: -1 }, solid = this.out.panels.find((p) => p.p.space);
        if (solid && !e.shiftKey && (ways[e.key] || turn[e.key])) { const s = solid.p.space; this.turn(s.turn - (ways[e.key] || 0) * 8, s.tilt + (turn[e.key] || 0) * 5); } else if (e.key === 'Escape') { this.show(null); this.reset(); } else if (e.key === '+' || e.key === '=' || e.key === '-') {
            const b = this.out.panels[0] && this.out.panels[0].box, h = this.hit;
            if (b) this.zoom(e.key === '-' ? 1.4 : 1 / 1.4, h ? h.x : b.x + b.w / 2, h ? h.y : b.y + b.h / 2);
        } else if (ways[e.key] || turn[e.key]) {
            const all = this.out.panels.flatMap((panel) => panel.targets.filter((t) => t.k !== 'grid' && t.layer.tip.length).map((target) => ({ panel, target })));
            if (!all.length) return;
            let k = Math.max(0, all.findIndex((q) => this.hit && q.target === this.hit.target));
            if (turn[e.key]) k = (k + turn[e.key] + all.length) % all.length;
            const { panel, target } = all[k], order = this.order(target);
            if (!order.length) return;
            const now = this.hit && this.hit.target === target ? order.indexOf(this.hit.i) : -1, i = order[now < 0 ? 0 : Math.max(0, Math.min(order.length - 1, now + (ways[e.key] || 0) * (e.shiftKey && !solid ? 10 : 1)))], [x, y] = spotOf(target, i);
            this.show({ panel, target, i, x, y, keyed: true });
        } else return;
        e.preventDefault();
    }
    // Marks from left to right; those of one line after another's.
    order(t) {
        if (t.order) return t.order;
        const n = t.k === 'shapes' ? t.d.length : t.x.length, z = t.layer.z, idx = z && !t.i ? [...z.values()].flatMap((g) => Array.from(g)) : Array.from({ length: n }, (_, i) => i);
        const ok = idx.filter((i) => { const [x, y] = spotOf(t, i); return x === x && y === y; });
        if (!z && t.k !== 'shapes') ok.sort((a, b) => t.x[a] - t.x[b] || t.y[a] - t.y[b]);
        return (t.order = ok);
    }
}
